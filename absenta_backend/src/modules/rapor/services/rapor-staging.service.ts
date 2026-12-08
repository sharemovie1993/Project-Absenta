import { randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { prisma } from '@/utils/prisma';
import { appLogger } from '@/utils/app-logger';
import { GoogleSheetRaporParserService, ParsedRaporClassData, MasterReferenceData } from './google-sheet-rapor-parser.service';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { activityLogService } from '@/modules/activity/services/activity-log.service';
import { RaporService } from './rapor.service';

export interface BackfillWalasPreviewItem {
  kelasNama: string;
  walasNama: string;
  walasNip: string;
  tahunPelajaran: string;
  konsentrasiKeahlian?: string;
  programKeahlian?: string;
  matchedKelas: {
    id: string;
    nama_kelas: string;
    jurusan?: { id: string; nama: string; kode?: string | null; singkatan?: string | null } | null;
  } | null;
  matchedGuru: { id: string; nama_guru: string; nip: string | null; user_id: string } | null;
  status: 'READY' | 'GURU_NOT_FOUND' | 'KELAS_NOT_FOUND' | 'BOTH_NOT_FOUND';
  ambiguityNote?: string;
}

export interface MasterBackfillPreviewResult {
  sourceUrl: string;
  tabName: string;
  detectedTahunPelajaran: string;
  matchedTahunPelajaran: { id: string; tahun: string } | null;
  availableTahunPelajaran: Array<{
    id: string;
    tahun: string;
    is_active: boolean;
    existingWalasCount?: number;
    hasExistingSettings?: boolean;
  }>;
  existingWalasAssignments?: Array<{
    kelasId: string;
    tahunPelajaranId: string | null;
    userId: string;
    guruNama: string;
    guruNip?: string | null;
  }>;
  availableGurus: Array<{ id: string; nama_guru: string; nip: string | null; user_id: string }>;
  availableClasses: Array<{
    id: string;
    nama_kelas: string;
    tingkat: number;
    jurusanNama?: string | null;
    jurusanKode?: string | null;
  }>;
  schoolProfile: {
    namaSekolah: string;
    alamat: string;
    namaKepsek: string;
    nipKepsek: string;
    titimangsaGanjil: string;
    titimangsaGenap: string;
    titimangsaGanjilIso: string;
    titimangsaGenapIso: string;
    tempatTerbit: string;
  };
  walasPloting: BackfillWalasPreviewItem[];
  summary: {
    totalWalas: number;
    readyCount: number;
    guruNotFoundCount: number;
    kelasNotFoundCount: number;
  };
}

export interface ExecuteMasterBackfillPayload {
  url: string;
  tahun_pelajaran_id?: string;
  update_rapor_settings?: boolean;
  update_walas_assignments?: boolean;
  custom_settings?: {
    nama_kepsek?: string;
    nip_kepsek?: string;
    tempat_terbit?: string;
    tanggal_rapor_ganjil?: string;
    tanggal_rapor_genap?: string;
  };
  manual_walas_assignments?: Array<{
    kelasNama: string;
    kelas_id: string;
    guru_user_id: string;
    walasNama?: string;
    walasNip?: string;
  }>;
}

// Rapor Staging Hub Service - Maps to rapor_staging_sheets PostgreSQL table
export interface StagingFilter {
  tahunPelajaran?: string;
  semester?: string;
  kelas?: string;
}

interface BatchSyncPrefetchedContext {
  allTp: Array<{ id: string; tahun: string; is_active: boolean }>;
  allSemesters: Array<{
    id: string;
    nama_semester: string;
    tahun_pelajaran_id: string;
    is_active?: boolean;
    TahunPelajaran?: { id: string; tahun: string };
  }>;
  allClasses: Array<{
    id: string;
    nama_kelas: string;
    tingkat: number | null;
    Jurusan: { id: string; nama: string; kode: string | null; singkatan: string | null } | null;
  }>;
  mapelList: Array<{ id: string; nama_mapel: string; kode_mapel: string | null }>;
  activeTp: { id: string; tahun: string } | null;
  sekolahInfo: { jenjang: string | null; durasi_smk: string | null } | null;
  globalSumberCfg: { value: string } | null;
  tpSumberConfigsMap: Map<string, string>;
  siswaRole: { id: string } | null;
}

export class RaporStagingService {
  /**
   * Mengambil dan memproses Google Sheet dari URL, lalu menyimpannya ke tabel staging.
   * Mendukung opsi `classMappings` untuk memetakan file rapor ke kelas spesifik di database
   * (misalnya jika ada perbedaan nama seperti XII AKL 1 di sumber sheet vs XII AK 1 di database).
   */
  static async fetchAndStageSheets(
    tenantId: string,
    urls: string[],
    options?: {
      classMappings?: Record<string, string>;
    }
  ): Promise<{
    results: any[];
    errors: Array<{ url: string; error: string }>;
    meta?: { total: number; created: number; updated: number };
  }> {
    const results: any[] = [];
    const errors: Array<{ url: string; error: string }> = [];

    // 1. Pra-ekspansi: deteksi tautan Google Drive Folder dan saring hanya berkas Google Sheet
    const resolvedQueue: Array<{ url: string; originFolder?: string }> = [];

    for (const rawUrl of urls) {
      const trimmed = rawUrl.trim();
      if (!trimmed) continue;

      if (GoogleSheetRaporParserService.isFolderUrl(trimmed)) {
        try {
          appLogger.info({ url: trimmed, tenantId }, 'Mendeteksi folder Google Drive, mengekstrak daftar Google Sheet di dalamnya...');
          const sheetsInFolder = await GoogleSheetRaporParserService.extractGoogleSheetUrlsFromFolder(trimmed);
          sheetsInFolder.forEach((s) => {
            resolvedQueue.push({ url: s.url, originFolder: trimmed });
          });
        } catch (folderErr: any) {
          appLogger.error({ err: folderErr, url: trimmed }, 'Gagal mengekstrak berkas dari folder Google Drive');
          errors.push({
            url: trimmed,
            error: folderErr.message || 'Gagal memindai folder Google Drive',
          });
        }
      } else {
        resolvedQueue.push({ url: trimmed });
      }
    }

    // 1b. Deduplikasi antrean berdasarkan Google Spreadsheet ID agar tidak ada pemrosesan ganda
    const uniqueResolvedQueue: Array<{ url: string; originFolder?: string }> = [];
    const seenSpreadsheetIds = new Set<string>();

    for (const item of resolvedQueue) {
      let sId = item.url;
      try {
        sId = GoogleSheetRaporParserService.extractSpreadsheetId(item.url) || item.url;
      } catch {
        sId = item.url;
      }
      if (!seenSpreadsheetIds.has(sId)) {
        seenSpreadsheetIds.add(sId);
        uniqueResolvedQueue.push(item);
      }
    }

    // 2. Proses ekstraksi setiap berkas Google Sheet kelas secara paralel ber-batch (concurrency = 3)
    // agar waktu tunggu terpangkas 3x lipat tanpa terkena rate-limit
    const CHUNK_SIZE = 3;
    for (let i = 0; i < uniqueResolvedQueue.length; i += CHUNK_SIZE) {
      const chunk = uniqueResolvedQueue.slice(i, i + CHUNK_SIZE);
      await Promise.all(
        chunk.map(async (item) => {
          const url = item.url;
          try {
            appLogger.info({ url, tenantId, originFolder: item.originFolder }, 'Memulai ekstraksi Google Sheet Rapor');
            const parsed: ParsedRaporClassData = await GoogleSheetRaporParserService.parseGoogleSheet(url);

            const tahunPelajaranNama = parsed.metadata.tahunPelajaran.replace(/\s+/g, ' ').trim() || '2024 / 2025';
            const semesterNama = parsed.metadata.semester.trim() || 'Ganjil';
            let namaKelas = parsed.metadata.kelas.trim() || 'Kelas Belum Ditentukan';

            // Ekstrak spreadsheet ID untuk pencocokan idempoten berbasis ID dokumen fisik
            let spreadsheetId = '';
            try {
              spreadsheetId = GoogleSheetRaporParserService.extractSpreadsheetId(url);
            } catch {
              // Abaikan jika bukan format URL spreadsheet standar
            }

            // Cek apakah ada pemetaan kelas eksplisit dari frontend sebelum penarikan
            const targetKelasId =
              options?.classMappings?.[url] ||
              (spreadsheetId ? options?.classMappings?.[spreadsheetId] : undefined) ||
              Object.entries(options?.classMappings || {}).find(([k]) =>
                k.includes(spreadsheetId) || url.includes(k)
              )?.[1];

            let matchedKelas: any = null;

            if (targetKelasId) {
              const explicitKelas = await prisma.kelas.findFirst({
                where: {
                  id: targetKelasId,
                  tenant_id: tenantId,
                },
                include: {
                  Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
                },
              });
              if (explicitKelas) {
                matchedKelas = explicitKelas;
                namaKelas = explicitKelas.nama_kelas;
                appLogger.info(
                  { url, originalKelas: parsed.metadata.kelas, mappedKelas: explicitKelas.nama_kelas, targetKelasId },
                  'Memetakan berkas rapor ke kelas target pilihan pengguna'
                );
              }
            }

            // Auto-match master IDs jika belum dipetakan secara eksplisit
            const matchedTp = await RaporStagingService.resolveTahunPelajaran(tenantId, tahunPelajaranNama);
            const matchedSem = await RaporStagingService.resolveSemester(tenantId, matchedTp?.id, semesterNama);

            if (!matchedKelas) {
              const candidateClasses = await prisma.kelas.findMany({
                where: {
                  tenant_id: tenantId,
                  nama_kelas: { equals: namaKelas, mode: 'insensitive' },
                },
                include: {
                  Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
                },
              });

              matchedKelas = RaporStagingService.resolveKelasWithJurusan(
                candidateClasses,
                parsed.metadata.konsentrasiKeahlian,
                parsed.metadata.programKeahlian
              );
            }

            // Cek apakah sheet dengan Google Spreadsheet ID yang sama ATAU kombinasi kelas + TP + semester sudah ada di staging (Idempotensi Kuat)
            const existing = await prisma.raporStagingSheet.findFirst({
              where: {
                tenant_id: tenantId,
                OR: [
                  ...(spreadsheetId ? [{ source_url: { contains: spreadsheetId } }] : [{ source_url: url }]),
                  {
                    nama_kelas: { equals: namaKelas, mode: 'insensitive' },
                    tahun_pelajaran_nama: { equals: tahunPelajaranNama, mode: 'insensitive' },
                    semester: { equals: semesterNama, mode: 'insensitive' },
                  },
                ],
              },
            });

            const stagingData = {
              tenant_id: tenantId,
              source_url: url,
              file_title: `RAPOR ${tahunPelajaranNama} ${semesterNama} ${namaKelas}`,
              tahun_pelajaran_id: matchedTp?.id || null,
              tahun_pelajaran_nama: tahunPelajaranNama,
              semester: semesterNama,
              kelas_id: matchedKelas?.id || null,
              nama_kelas: namaKelas,
              wali_kelas_nama: parsed.metadata.walas || null,
              jurusan_nama:
                matchedKelas?.Jurusan?.nama ||
                parsed.metadata.konsentrasiKeahlian ||
                parsed.metadata.programKeahlian ||
                null,
              total_siswa: parsed.totalSiswa,
              total_mapel: parsed.detectedSubjects.length,
              metadata_json: parsed.metadata as any,
              sumatif_sheet_data: parsed.sumatifStudents as any,
              cp_sheet_data: parsed.cpStudents as any,
              status: 'READY',
              sync_logs: {
                detectedSubjects: parsed.detectedSubjects,
                originalFileKelas: parsed.metadata.kelas,
                isExplicitlyMapped: !!targetKelasId,
                matchedMaster: {
                  tp: matchedTp ? matchedTp.tahun : null,
                  semester: matchedSem ? matchedSem.nama_semester : null,
                  kelas: matchedKelas ? matchedKelas.nama_kelas : null,
                },
              } as any,
            };

            let savedRecord;
            let isUpdated = false;
            if (existing) {
              isUpdated = true;
              savedRecord = await prisma.raporStagingSheet.update({
                where: { id: existing.id },
                data: stagingData,
              });
            } else {
              savedRecord = await prisma.raporStagingSheet.create({
                data: stagingData,
              });
            }

            results.push({
              id: savedRecord.id,
              is_updated: isUpdated,
              nama_kelas: savedRecord.nama_kelas,
              tahun_pelajaran: savedRecord.tahun_pelajaran_nama,
              semester: savedRecord.semester,
              wali_kelas: savedRecord.wali_kelas_nama,
              total_siswa: savedRecord.total_siswa,
              total_mapel: savedRecord.total_mapel,
              status: savedRecord.status,
              source_url: savedRecord.source_url,
            });
          } catch (err: any) {
            appLogger.error({ err, url }, 'Gagal mengimpor Google Sheet');
            errors.push({
              url,
              error: err.message || 'Gagal memproses file Google Sheet',
            });
          }
        })
      );
    }

    const totalCreated = results.filter((r) => !r.is_updated).length;
    const totalUpdated = results.filter((r) => r.is_updated).length;

    return {
      results,
      errors,
      meta: {
        total: results.length,
        created: totalCreated,
        updated: totalUpdated,
      },
    };
  }

  /**
   * Mengambil daftar lembar staging untuk tenant tertentu
   */
  static async getStagedSheets(tenantId: string, filter?: StagingFilter) {
    const where: any = { tenant_id: tenantId };

    if (filter?.tahunPelajaran) {
      where.tahun_pelajaran_nama = { contains: filter.tahunPelajaran, mode: 'insensitive' };
    }
    if (filter?.semester) {
      where.semester = { equals: filter.semester, mode: 'insensitive' };
    }
    if (filter?.kelas) {
      where.nama_kelas = { contains: filter.kelas, mode: 'insensitive' };
    }

    return await prisma.raporStagingSheet.findMany({
      where,
      orderBy: [{ tahun_pelajaran_nama: 'desc' }, { nama_kelas: 'asc' }],
      select: {
        id: true,
        file_title: true,
        source_url: true,
        tahun_pelajaran_nama: true,
        semester: true,
        nama_kelas: true,
        wali_kelas_nama: true,
        jurusan_nama: true,
        total_siswa: true,
        total_mapel: true,
        status: true,
        last_synced_at: true,
        created_at: true,
        updated_at: true,
        sync_logs: true,
      },
    });
  }

  /**
   * Mengambil detail lengkap isi staging sheet (untuk preview interaktif di UI)
   */
  static async getStagedSheetDetail(tenantId: string, id: string) {
    const sheet = await prisma.raporStagingSheet.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!sheet) {
      throw new Error('Data staging tidak ditemukan');
    }

    return sheet;
  }

  private static getJurusanAliases(detectedJurusan: string): string[] {
    if (!detectedJurusan) return [];
    const upper = detectedJurusan.toUpperCase().trim();
    const aliasGroups: Record<string, string[]> = {
      AK: ['AK', 'AKL'],
      AKL: ['AKL', 'AK'],
      PHT: ['PHT', 'PH', 'HTL'],
      PH: ['PH', 'PHT', 'HTL'],
      HTL: ['HTL', 'PHT', 'PH'],
      KUL: ['KUL', 'KLN', 'TBG', 'BG'],
      KLN: ['KLN', 'KUL', 'TBG'],
      TBG: ['TBG', 'KUL', 'KLN'],
      TKJ: ['TKJ', 'TJKT'],
      TJKT: ['TJKT', 'TKJ'],
      RPL: ['RPL', 'PPLG'],
      PPLG: ['PPLG', 'RPL'],
      TM: ['TM', 'TP', 'TPM'],
      TP: ['TP', 'TM', 'TPM'],
      TPM: ['TPM', 'TP', 'TM'],
      TAV: ['TAV', 'TE'],
      TOI: ['TOI', 'TE', 'TITL'],
      TITL: ['TITL', 'TOI', 'TE'],
      TE: ['TE', 'TOI', 'TAV'],
      TKR: ['TKR', 'TKRO', 'TO'],
      TKRO: ['TKRO', 'TKR', 'TO'],
      TSM: ['TSM', 'TBSM', 'TO'],
      TBSM: ['TBSM', 'TSM', 'TO'],
      TO: ['TO', 'TSM', 'TKR', 'TKRO', 'TBSM'],
      DKV: ['DKV', 'MM'],
      MM: ['MM', 'DKV'],
      MPLB: ['MPLB', 'OTKP', 'MP'],
      OTKP: ['OTKP', 'MPLB', 'MP'],
      BDP: ['BDP', 'PM', 'BR'],
      PM: ['PM', 'BDP', 'BR'],
      ULW: ['ULW', 'UPW'],
      UPW: ['UPW', 'ULW'],
    };
    const aliases = aliasGroups[upper] || [upper];
    return Array.from(new Set([upper, ...aliases]));
  }

  /**
   * Helper pencocokan cerdas mata pelajaran berdasarkan nama spreadsheet, data master sekolah, dan rombel kejuruan
   */
  /**
   * Menerjemahkan teks Konsentrasi/Program Keahlian dari Sheet Setting (mis. "Teknik Audio Video")
   * menjadi kode jurusan kanonik (mis. "TAV"). Dipakai untuk menyelesaikan rombel ambigu seperti "X TE 3"
   * yang pada periode tertentu bisa jatuh ke TAV atau TOI.
   */
  static resolveJurusanCodeFromHints(...hints: Array<string | null | undefined>): string {
    const keywordMap: Array<{ code: string; regex: RegExp }> = [
      { code: 'TAV', regex: /audio|video|\btav\b/i },
      { code: 'TOI', regex: /otomasi|instrumentasi|\btoi\b|\btitl\b/i },
      { code: 'TJKT', regex: /jaringan|telekomunikasi|\btkj\b|\btjkt\b/i },
      { code: 'RPL', regex: /perangkat\s*lunak|\brpl\b|\bpplg\b/i },
      { code: 'TKR', regex: /kendaraan\s*ringan|\btkr\b|\btkro\b/i },
      { code: 'TSM', regex: /sepeda\s*motor|\btsm\b|\btbsm\b/i },
      { code: 'TP', regex: /pemesinan|teknik\s*mesin|\btp\b|\btm\b/i },
      { code: 'AKL', regex: /akuntansi|\bakl\b|\bak\b/i },
      { code: 'PHT', regex: /perhotelan|hotel|\bpht\b|\bhtl\b/i },
      { code: 'KUL', regex: /kuliner|tata\s*boga|\bkul\b|\bkln\b/i },
      { code: 'DKV', regex: /desain\s*komunikasi|multimedia|\bdkv\b/i },
      { code: 'MPLB', regex: /manajemen\s*perkantoran|otomatisasi\s*tata|\bmplb\b|\botkp\b/i },
      { code: 'BDP', regex: /bisnis\s*daring|pemasaran|\bbdp\b/i },
    ];
    for (const hint of hints) {
      const text = (hint || '').trim();
      if (!text) continue;
      for (const { code, regex } of keywordMap) {
        if (regex.test(text)) return code;
      }
    }
    return '';
  }

  /** Hint jurusan dari Sheet Setting (metadata) lebih utama daripada tebakan nama kelas. */
  static getSheetJurusanCode(sheet: {
    metadata_json?: any;
    jurusan_nama?: string | null;
  }): string {
    const meta = (sheet.metadata_json || {}) as { konsentrasiKeahlian?: string; programKeahlian?: string };
    return RaporStagingService.resolveJurusanCodeFromHints(
      meta.konsentrasiKeahlian,
      meta.programKeahlian,
      sheet.jurusan_nama
    );
  }

  static resolveMapelForClass(
    rawName: string,
    mapelList: Array<{ id: string; nama_mapel: string; kode_mapel?: string | null }>,
    namaKelas: string,
    jurusanHint?: string | null
  ): { id: string; nama_mapel: string; kode_mapel?: string | null } | null {
    const clean = rawName.trim().replace(/\s+/g, ' ').toLowerCase();

    // 1. Direct match (nama_mapel atau kode_mapel)
    for (const m of mapelList) {
      if (
        m.nama_mapel.trim().toLowerCase() === clean ||
        (m.kode_mapel && m.kode_mapel.trim().toLowerCase() === clean)
      ) {
        return m;
      }
    }

    // Ekstraksi jurusan dari nama kelas (urutan token terpanjang lebih dulu agar tidak terpotong)
    const classJurusanMatch = (namaKelas || '').match(
      /\b(TJKT|PPLG|TKRO|TBSM|MPLB|OTKP|TITL|AKL|PHT|HTL|KUL|KLN|TBG|TAV|TKJ|TKR|TOI|TSM|TPM|RPL|DKV|BDP|ULW|UPW|AK|PH|TP|TM|TE|TO|MM|PM)\b/i
    );
    const classJurusan = classJurusanMatch ? classJurusanMatch[1].toUpperCase() : '';
    // Prioritas: kode jurusan hasil validasi Sheet Setting > tebakan dari nama kelas
    const hintedJurusan = (jurusanHint || '').trim().toUpperCase();
    const detectedJurusan = hintedJurusan || classJurusan;
    const altJurusans = RaporStagingService.getJurusanAliases(detectedJurusan);

    // 2. Pencocokan Cerdas & Kontekstual per Mapel
    // A. PAI / Agama / Budi Pekerti
    if (clean === 'pai' || clean.includes('agama') || clean.includes('budi pekerti')) {
      const found = mapelList.find(
        (m) =>
          m.nama_mapel.toLowerCase().includes('agama') ||
          m.nama_mapel.toLowerCase().includes('budi pekerti') ||
          (m.kode_mapel && m.kode_mapel.toLowerCase().startsWith('pai'))
      );
      if (found) return found;
    }

    // B. PJOK / Olahraga / Penjas
    if (clean === 'pjok' || clean.includes('jasmani') || clean.includes('olahraga') || clean.includes('penjas')) {
      const found = mapelList.find(
        (m) =>
          m.nama_mapel.toLowerCase().includes('jasmani') ||
          m.nama_mapel.toLowerCase().includes('pjok') ||
          (m.kode_mapel && m.kode_mapel.toLowerCase().includes('pjok'))
      );
      if (found) return found;
    }

    // C. IPAS / Projek IPAS
    if (clean.includes('ipas') || clean.includes('ilmu pengetahuan alam dan sosial')) {
      const found = mapelList.find(
        (m) =>
          m.nama_mapel.toLowerCase().includes('ipas') ||
          (m.kode_mapel && m.kode_mapel.toLowerCase().includes('ipas'))
      );
      if (found) return found;
    }

    // D. KK / Konsentrasi Keahlian (Contextual by Jurusan)
    if (
      clean === 'kk' ||
      /^kk([.\s_-]|$)/.test(clean) ||
      /kons\.?\s*keahlian/.test(clean) ||
      clean.includes('konsentrasi keahlian') ||
      clean === 'konsentrasi'
    ) {
      if (altJurusans.length > 0) {
        for (const j of altJurusans) {
          const kkWordRegex = new RegExp(`(^|[^A-Z0-9])KK[\\s._-]*${j}([^A-Z0-9]|$)`);
          const konsWordRegex = new RegExp(`KONS(?:\\.|ENTRASI)?\\s*KEAHLIAN[\\s._-]*${j}([^A-Z0-9]|$)`);
          const found = mapelList.find((m) => {
            const nm = m.nama_mapel.toUpperCase().trim();
            const kd = (m.kode_mapel || '').toUpperCase().trim();
            return (
              nm === `KK ${j}` ||
              kd === `KK${j}` ||
              kd === `KK-${j}` ||
              kd === `KK_${j}` ||
              kkWordRegex.test(nm) ||
              kkWordRegex.test(kd) ||
              konsWordRegex.test(nm)
            );
          });
          if (found) return found;
        }
      }
    }

    // E. Mapel Pilihan / MPP (Contextual by Jurusan)
    if (clean.includes('pilihan') || clean.startsWith('mpp')) {
      if (altJurusans.length > 0) {
        for (const j of altJurusans) {
          const mppRegex = new RegExp(`(^|[^A-Z0-9])(MPP|PILIHAN)[\\s._-]*${j}([^A-Z0-9]|$)`);
          const found = mapelList.find((m) => {
            const nm = m.nama_mapel.toUpperCase().trim();
            const kd = (m.kode_mapel || '').toUpperCase().trim();
            return (
              nm === `MPP ${j}` ||
              kd === `MPP${j}` ||
              kd === `MPP-${j}` ||
              kd === `MPP_${j}` ||
              mppRegex.test(nm) ||
              mppRegex.test(kd)
            );
          });
          if (found) return found;
        }
      }
    }

    // F. DDPK (Contextual by Jurusan)
    if (
      clean.startsWith('ddpk') ||
      clean.includes('dasar program keahlian') ||
      clean.includes('dasar-dasar program keahlian')
    ) {
      if (altJurusans.length > 0) {
        for (const j of altJurusans) {
          const ddpkRegex = new RegExp(`(^|[^A-Z0-9])DDPK[\\s._-]*${j}([^A-Z0-9]|$)`);
          const found = mapelList.find((m) => {
            const nm = m.nama_mapel.toUpperCase().trim();
            const kd = (m.kode_mapel || '').toUpperCase().trim();
            return (
              nm === `DDPK ${j}` ||
              kd === `DDPK${j}` ||
              kd === `DDPK-${j}` ||
              kd === `DDPK_${j}` ||
              ddpkRegex.test(nm) ||
              ddpkRegex.test(kd)
            );
          });
          if (found) return found;
        }
      }

      // Fallback mapel generic DDPK
      const genericFound = mapelList.find(
        (m) =>
          m.nama_mapel.toLowerCase().includes('dasar-dasar program keahlian') ||
          m.nama_mapel.toLowerCase().includes('dasar program keahlian') ||
          (m.kode_mapel && m.kode_mapel.toLowerCase().startsWith('ddpk'))
      );
      if (genericFound) return genericFound;
    }

    // G. PKK / Kewirausahaan
    if (clean === 'pkk' || clean.includes('kewirausahaan') || clean.includes('kreatif')) {
      const found = mapelList.find((m) => {
        const nm = m.nama_mapel.toLowerCase();
        const kd = (m.kode_mapel || '').toLowerCase().trim();
        return (
          nm.includes('kewirausahaan') ||
          nm.includes('kreatif') ||
          /(^|[^a-z])pkk([^a-z]|$)/.test(nm) ||
          kd === 'pkk' ||
          /^pkk\d/.test(kd) ||
          /^pkk[-_]/.test(kd)
        );
      });
      if (found) return found;
    }

    // H. PKN / Pancasila / Kewarganegaraan
    if (
      clean === 'pkn' ||
      clean === 'ppkn' ||
      clean.includes('pancasila') ||
      clean.includes('kewarganegaraan') ||
      clean === 'pp'
    ) {
      // 1. Utamakan pencocokan nama mapel
      const foundByName = mapelList.find((m) => {
        const nm = m.nama_mapel.toLowerCase();
        return nm.includes('pancasila') || nm.includes('kewarganegaraan') || nm === 'pkn' || nm === 'ppkn';
      });
      if (foundByName) return foundByName;

      // 2. Pencocokan kode mapel (harus presisi kode PP / PKN, BUKAN MPP atau PPLG)
      const foundByCode = mapelList.find((m) => {
        if (!m.kode_mapel) return false;
        const kd = m.kode_mapel.toLowerCase().trim();
        return (
          kd === 'pp' ||
          kd === 'pkn' ||
          kd === 'ppkn' ||
          kd.startsWith('pp-') ||
          kd.startsWith('pp_') ||
          kd.startsWith('pkn-') ||
          kd.startsWith('pkn_')
        );
      });
      if (foundByCode) return foundByCode;
    }

    // I. Bahasa Indonesia
    if (clean.includes('indonesia') || clean === 'b. indo' || clean === 'b. indonesia') {
      const found = mapelList.find((m) => m.nama_mapel.toLowerCase().includes('indonesia'));
      if (found) return found;
    }

    // J. Bahasa Inggris
    if (clean.includes('inggris') || clean === 'b. inggris' || clean === 'bing') {
      const found = mapelList.find((m) => m.nama_mapel.toLowerCase().includes('inggris'));
      if (found) return found;
    }

    // K. Matematika / MTK
    if (clean.includes('matematika') || clean === 'mtk') {
      const found = mapelList.find((m) => m.nama_mapel.toLowerCase().includes('matematika'));
      if (found) return found;
    }

    // L. Bahasa Sunda
    if (clean.includes('sunda')) {
      const found = mapelList.find((m) => m.nama_mapel.toLowerCase().includes('sunda'));
      if (found) return found;
    }

    // M. Sejarah
    if (clean.includes('sejarah')) {
      const found = mapelList.find((m) => m.nama_mapel.toLowerCase().includes('sejarah'));
      if (found) return found;
    }

    // N. Seni Budaya
    if (clean.includes('seni')) {
      const found = mapelList.find((m) => m.nama_mapel.toLowerCase().includes('seni'));
      if (found) return found;
    }

    // O. Informatika
    if (clean.includes('informatika') || clean.includes('komputer') || clean === 'tik') {
      const found = mapelList.find((m) => m.nama_mapel.toLowerCase().includes('informatika'));
      if (found) return found;
    }

    return null;
  }

  /**
   * ── RESOLVER CERDAS KELAS DENGAN FILTER JURUSAN / KONSENTRASI KEAHLIAN ──
   * Mengatasi kasus rombel dengan nama kelas identik (misal: 'X TE 3')
   * yang di tahun ajaran tertentu masuk TOI dan di tahun lain masuk TAV.
   */
  static resolveKelasWithJurusan<
    T extends {
      id: string;
      nama_kelas: string;
      Jurusan?: { id?: string; nama?: string; kode?: string | null; singkatan?: string | null } | null;
    }
  >(
    candidates: T[],
    konsentrasiHint?: string | null,
    programHint?: string | null
  ): T | null {
    if (!candidates || candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];

    const rawHint = `${konsentrasiHint || ''} ${programHint || ''}`.toLowerCase().trim();
    if (!rawHint) return candidates[0];

    // Pemetaan alias jurusan SMK populer (TOI, TAV, TSM, TKR, dll.)
    const jurusanKeywords: Record<string, string[]> = {
      toi: ['otomasi', 'industri', 'toi'],
      tav: ['audio', 'video', 'tav'],
      tkj: ['jaringan', 'komputer', 'tkj', 'tjkt'],
      rpl: ['perangkat lunak', 'rpl', 'pplg', 'rekayasa perangkat'],
      tkr: ['kendaraan ringan', 'tkr', 'otomotif'],
      tsm: ['sepeda motor', 'tsm', 'tbsm', 'motor'],
      tp: ['mesin', 'pemesinan', 'tp', 'tm'],
      akl: ['akuntansi', 'keuangan', 'akl', 'ak'],
      pht: ['perhotelan', 'hotel', 'pht', 'htl'],
      kul: ['kuliner', 'tata boga', 'kul', 'boga'],
    };

    // 1. Coba pencocokan presisi nama jurusan, kode, atau singkatan
    for (const c of candidates) {
      const jName = (c.Jurusan?.nama || '').toLowerCase().trim();
      const jKode = (c.Jurusan?.kode || '').toLowerCase().trim();
      const jSing = (c.Jurusan?.singkatan || '').toLowerCase().trim();

      if (
        (jName && (rawHint.includes(jName) || jName.includes(rawHint))) ||
        (jKode && rawHint.includes(jKode)) ||
        (jSing && rawHint.includes(jSing))
      ) {
        return c;
      }
    }

    // 2. Coba pencocokan via kata kunci tematik
    for (const c of candidates) {
      const jKode = (c.Jurusan?.kode || c.Jurusan?.singkatan || '').toLowerCase();
      const jName = (c.Jurusan?.nama || '').toLowerCase();

      for (const [key, keywords] of Object.entries(jurusanKeywords)) {
        const isMatchKey = jKode === key || jName.includes(key);
        if (isMatchKey) {
          const matchesHint = keywords.some((kw) => rawHint.includes(kw));
          if (matchesHint) return c;
        }
      }
    }

    return candidates[0];
  }

  /**
   * ── RESOLVER CERDAS TAHUN PELAJARAN ──
   * Mencocokkan string tahun ajaran seperti "2024 / 2025" atau "2023/2024"
   * secara presisi tanpa tertukar dengan tahun ajaran bersebelahan.
   */
  static async resolveTahunPelajaran(
    tenantId: string,
    rawTpName?: string | null,
    prefetchedAllTp?: Array<{ id: string; tahun: string; is_active: boolean }>
  ) {
    if (!rawTpName) return null;
    const cleanTp = rawTpName.replace(/\s+/g, '').trim().toLowerCase(); // e.g. "2024/2025"

    const allTp =
      prefetchedAllTp ||
      (await prisma.tahunPelajaran.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, tahun: true, is_active: true },
      }));

    if (!allTp.length) return null;

    // 1. Exact match (bersih dari spasi)
    const exact = allTp.find((tp) => tp.tahun.replace(/\s+/g, '').toLowerCase() === cleanTp);
    if (exact) return exact;

    // 2. Jika mengandung dua 4-digit tahun (misal [2024, 2025])
    const years = cleanTp.match(/\d{4}/g);
    if (years && years.length >= 2) {
      const y1 = years[0];
      const y2 = years[1];
      const matched = allTp.find((tp) => {
        const clean = tp.tahun.replace(/\s+/g, '');
        return clean.includes(y1) && clean.includes(y2);
      });
      if (matched) return matched;
    }

    // 3. Fallback: jika hanya 1 angka 4-digit (misal "2024")
    if (years && years.length === 1) {
      const y = years[0];
      const matched = allTp.find((tp) => tp.tahun.includes(y));
      if (matched) return matched;
    }

    return null;
  }

  /**
   * ── RESOLVER CERDAS SEMESTER DENGAN RELASI TAHUN PELAJARAN (ZERO SALAH KAMAR) ──
   * Memastikan semester yang dipilih BENAR-BENAR MENGINDUK ke Tahun Pelajaran yang dituju.
   * DILARANG KERAS mencari atau mengambil fallback semester dari Tahun Pelajaran lain,
   * karena nama semester antar-tapel sama-sama hanya 'Ganjil' dan 'Genap'.
   */
  static async resolveSemester(
    tenantId: string,
    tpId: string | null | undefined,
    rawSemName?: string | null,
    prefetchedSemesters?: Array<{
      id: string;
      nama_semester: string;
      tahun_pelajaran_id: string;
      is_active?: boolean;
      TahunPelajaran?: { id: string; tahun: string };
    }>
  ) {
    if (!rawSemName || !tpId) return null;

    const cleanSem = rawSemName.trim().toLowerCase();
    const isGenap =
      cleanSem.includes('genap') ||
      cleanSem === '2' ||
      cleanSem.includes('semester 2') ||
      cleanSem.includes('semester ii') ||
      cleanSem === 'ii';
    const targetSemKeyword = isGenap ? 'Genap' : 'Ganjil';

    // Ambil seluruh semester yang terikat resmi HANYA pada Tahun Pelajaran terpilih
    const semestersInTp = prefetchedSemesters
      ? prefetchedSemesters.filter((s) => s.tahun_pelajaran_id === tpId)
      : await prisma.semester.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tpId,
          },
          include: {
            TahunPelajaran: {
              select: { id: true, tahun: true },
            },
          },
        });

    if (!semestersInTp || semestersInTp.length === 0) {
      return null;
    }

    // 1. Exact match (case insensitive)
    const exact = semestersInTp.find((s) => s.nama_semester.trim().toLowerCase() === cleanSem);
    if (exact) return exact;

    // 2. Keyword match berdasarkan klasifikasi Ganjil / Genap
    const keywordMatch = semestersInTp.find((s) => {
      const sName = s.nama_semester.trim().toLowerCase();
      if (isGenap) {
        return (
          sName.includes('genap') ||
          sName === '2' ||
          sName.includes('semester 2') ||
          sName.includes('semester ii') ||
          sName === 'ii'
        );
      }
      return (
        sName.includes('ganjil') ||
        sName === '1' ||
        sName.includes('semester 1') ||
        sName.includes('semester i') ||
        sName === 'i'
      );
    });
    if (keywordMatch) return keywordMatch;

    // 3. Fallback partial contains terhadap 'Genap' atau 'Ganjil'
    const partialMatch = semestersInTp.find((s) =>
      s.nama_semester.toLowerCase().includes(targetSemKeyword.toLowerCase())
    );
    if (partialMatch) return partialMatch;

    // 4. TIDAK ADA FALLBACK GLOBAL: Jika tidak ada di tpId, kembalikan null (Cegah Salah Kamar)
    return null;
  }

  private static extractActiveSubjectsFromSheet(sheet: any): string[] {
    const sumatifStudents = (sheet.sumatif_sheet_data as any[]) || [];
    const cpStudents = (sheet.cp_sheet_data as any[]) || [];
    const activeSubjectsSet = new Set<string>();

    for (const s of sumatifStudents) {
      if (s.scores && typeof s.scores === 'object') {
        for (const [subName, sc] of Object.entries(s.scores as Record<string, any>)) {
          if (
            sc &&
            (sc.rata_rata !== null ||
              sc.nilai_akhir !== null ||
              sc.sumatif_1 !== null ||
              sc.sumatif_2 !== null ||
              sc.sumatif_3 !== null ||
              sc.sumatif_4 !== null)
          ) {
            activeSubjectsSet.add(subName);
          }
        }
      }
    }

    for (const c of cpStudents) {
      const grades = c.mapelGrades || c.scores || {};
      if (grades && typeof grades === 'object') {
        for (const [subName, g] of Object.entries(grades as Record<string, any>)) {
          if (g && (g.nilai_rapor !== null || (g.capaian_kompetensi && g.capaian_kompetensi.trim() !== ''))) {
            activeSubjectsSet.add(subName);
          }
        }
      }
    }

    return activeSubjectsSet.size > 0
      ? Array.from(activeSubjectsSet)
      : ((sheet.sync_logs as any)?.detectedSubjects || []);
  }

  /**
   * ── PRE-SYNC CHECK: PEMERIKSAAN KESIAPAN SLOT ──
   * Memvalidasi ketersediaan slot Tahun Pelajaran, Semester, Kelas, Siswa, dan Mapel
   * sebelum sinkronisasi permanen dieksekusi ke database produksi.
   */
  static async checkPreSyncReadiness(tenantId: string, stagingId: string) {
    const sheet = await prisma.raporStagingSheet.findFirst({
      where: { id: stagingId, tenant_id: tenantId },
    });

    if (!sheet) {
      throw new Error('Data staging tidak ditemukan');
    }

    // 1. Cek Slot Tahun Pelajaran Cerdas & Presisi
    const tpRaw = sheet.tahun_pelajaran_nama;
    const tp = await RaporStagingService.resolveTahunPelajaran(tenantId, tpRaw);

    // 2. Cek Slot Semester Terikat pada Tahun Pelajaran
    const semRaw = sheet.semester;
    const sem = await RaporStagingService.resolveSemester(tenantId, tp?.id, semRaw);

    // 3. Cek Slot Kelas Cerdas Berbasis Nama & Konsentrasi Keahlian / Jurusan
    const kelasRaw = sheet.nama_kelas;
    const candidateClasses = await prisma.kelas.findMany({
      where: {
        tenant_id: tenantId,
        nama_kelas: { equals: kelasRaw, mode: 'insensitive' },
      },
      include: {
        Jurusan: {
          select: { id: true, nama: true, kode: true, singkatan: true },
        },
      },
    });

    const konsentrasiHint = (sheet.metadata_json as any)?.konsentrasiKeahlian || sheet.jurusan_nama;
    const programHint = (sheet.metadata_json as any)?.programKeahlian;
    const matchedKelas = RaporStagingService.resolveKelasWithJurusan(
      candidateClasses,
      konsentrasiHint,
      programHint
    );

    // 4. Kumpulkan Seluruh Siswa di Lembar Staging (abaikan baris placeholder & sanitasi error rumus)
    const sumatifStudents = (sheet.sumatif_sheet_data as any[]) || [];
    const cpStudents = (sheet.cp_sheet_data as any[]) || [];
    const mergedStudents = new Map<string, { nis: string; nama: string; nisn: string }>();

    for (const s of sumatifStudents) {
      const nama = (s.nama || '').trim();
      if (RaporStagingService.isPlaceholderStudentName(nama)) continue;
      const nis = RaporStagingService.sanitizeIdentifier(s.nis);
      const nisn = RaporStagingService.sanitizeIdentifier(s.nisn);
      const key = (nis || nama).toLowerCase();
      if (key) mergedStudents.set(key, { nis, nama, nisn });
    }
    for (const c of cpStudents) {
      const nama = (c.nama || '').trim();
      if (RaporStagingService.isPlaceholderStudentName(nama)) continue;
      const nis = RaporStagingService.sanitizeIdentifier(c.nis);
      const nisn = RaporStagingService.sanitizeIdentifier(c.nisn);
      const key = (nis || nama).toLowerCase();
      if (key && !mergedStudents.has(key)) {
        mergedStudents.set(key, { nis, nama, nisn });
      }
    }

    // Cek Siswa terhadap Master Siswa Tenant secara tertarget berbasis index (NIS, NISN, LOWER(TRIM(nama_siswa)))
    const siswaList = await RaporStagingService.fetchTargetedSiswaForSheet(tenantId, mergedStudents.values());

    const studentMatcher = RaporStagingService.buildStudentMatcher(siswaList);

    const matchedStudents: Array<{ nis: string; nama: string; nisn?: string }> = [];
    const unmatchedStudents: Array<{ nis: string; nama: string; nisn?: string }> = [];

    for (const [, item] of mergedStudents) {
      const matchRes = studentMatcher.match(item);

      if (matchRes) {
        matchedStudents.push(item);
      } else {
        unmatchedStudents.push(item);
      }
    }

    // 5. Cek Pemetaan Mata Pelajaran (Semua master mapel sekolah)
    const mapelList = await prisma.mapel.findMany({
      where: { tenant_id: tenantId },
      select: { id: true, nama_mapel: true, kode_mapel: true },
      orderBy: { nama_mapel: 'asc' },
    });
    // Kumpulkan hanya mata pelajaran yang nyata memiliki nilai / CP pada data siswa di sheet ini
    const detectedSubjects: string[] = RaporStagingService.extractActiveSubjectsFromSheet(sheet);
    const matchedSubjects: Array<{ raw: string; matchedName: string; matchedId: string }> = [];
    const unmatchedSubjects: string[] = [];
    const suggestedMapping: Record<string, string> = {};

    for (const sub of detectedSubjects) {
      const matched = RaporStagingService.resolveMapelForClass(
        sub,
        mapelList,
        sheet.nama_kelas,
        RaporStagingService.getSheetJurusanCode(sheet)
      );
      if (matched) {
        matchedSubjects.push({ raw: sub, matchedName: matched.nama_mapel, matchedId: matched.id });
        suggestedMapping[sub] = matched.id;
      } else {
        unmatchedSubjects.push(sub);
      }
    }

    const canSync = !!tp && !!sem && !!matchedKelas;

    // 6. Cek Pengaturan Sumber Nilai Rapor (Formula Sumatif vs Murni CP Manual) & Target Status Auto-Provision
    const [tpSumberCfg, globalSumberCfg, activeTp, sekolahInfo] = await Promise.all([
      tp?.id ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `RAPOR_SUMBER_NILAI_${tp.id}` } }) : null,
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'RAPOR_SUMBER_NILAI' } }),
      prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true, tahun: true } }),
      prisma.sekolah.findFirst({ where: { tenant_id: tenantId }, select: { jenjang: true, durasi_smk: true } }),
    ]);
    const startYear = parseInt(sheet.tahun_pelajaran_nama.split('/')[0].trim(), 10) || 2024;
    const activeStartYear = parseInt((activeTp?.tahun || '').split('/')[0].trim(), 10) || 0;
    const isPastAcademicYear = Boolean(
      tp && !tp.is_active && (activeStartYear === 0 || startYear < activeStartYear)
    );
    const tingkatMax = RaporStagingService.resolveTingkatMax(sekolahInfo);
    const kelasTingkat = RaporStagingService.resolveKelasTingkatNumber(matchedKelas?.tingkat, sheet.nama_kelas);
    const provisionTargetStatus = RaporStagingService.resolveProvisionedSiswaStatus({
      isPastAcademicYear,
      isInactiveSemester: Boolean(sem && sem.is_active === false),
      startYear,
      activeStartYear,
      kelasTingkat,
      tingkatMax,
    });
    const defaultMode = startYear <= 2023 ? 'MURNI_CP_MANUAL' : 'FORMULA_SUMATIF';
    const resolvedSumberNilai = (tpSumberCfg?.value || globalSumberCfg?.value || defaultMode) as 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';

    return {
      stagingId,
      namaKelas: sheet.nama_kelas,
      tahunPelajaranNama: sheet.tahun_pelajaran_nama,
      semester: sheet.semester,
      academicSlots: {
        tahunPelajaran: { raw: tpRaw, isReady: !!tp, matchedName: tp?.tahun || null, id: tp?.id || null },
        semester: {
          raw: semRaw,
          isReady: !!sem && !!tp && sem.tahun_pelajaran_id === tp.id,
          matchedName: sem?.nama_semester || null,
          id: sem?.id || null,
          parentTahunPelajaran: (sem as any)?.TahunPelajaran?.tahun || tp?.tahun || null,
          tahunPelajaranId: sem?.tahun_pelajaran_id || null,
          reason: !tp
            ? `Tahun Pelajaran '${tpRaw}' belum terdaftar di platform master sekolah`
            : !sem
            ? `Slot Semester '${semRaw}' belum terdaftar pada Tahun Pelajaran ${tp.tahun}`
            : null,
        },
        kelas: {
          raw: kelasRaw,
          isReady: !!matchedKelas,
          matchedName: matchedKelas ? matchedKelas.nama_kelas : null,
          jurusanNama: matchedKelas?.Jurusan?.nama || null,
          jurusanKode: matchedKelas?.Jurusan?.kode || matchedKelas?.Jurusan?.singkatan || null,
          id: matchedKelas?.id || null,
          candidateClasses: candidateClasses.map((c) => ({
            id: c.id,
            nama_kelas: c.nama_kelas,
            jurusanNama: c.Jurusan?.nama || null,
            jurusanKode: c.Jurusan?.kode || c.Jurusan?.singkatan || null,
          })),
        },
      },
      studentSlots: {
        totalInSheet: mergedStudents.size,
        matchedCount: matchedStudents.length,
        unmatchedCount: unmatchedStudents.length,
        matched: matchedStudents,
        unmatched: unmatchedStudents,
      },
      subjectSlots: {
        totalInSheet: detectedSubjects.length,
        matchedCount: matchedSubjects.length,
        unmatchedCount: unmatchedSubjects.length,
        matched: matchedSubjects,
        unmatched: unmatchedSubjects,
      },
      allTenantSubjects: mapelList,
      suggestedMapping,
      canSync,
      sumberNilaiRapor: resolvedSumberNilai,
      provisionTargetStatus,
      readinessStatus: !canSync
        ? 'BLOCKED_ACADEMIC'
        : unmatchedStudents.length > 0
        ? 'NEED_STUDENT_PROVISION'
        : 'READY_TO_SYNC',
    };
  }

  static resolveTingkatMax(sekolah?: { jenjang?: string | null; durasi_smk?: string | null } | null): number {
    const jenjang = (sekolah?.jenjang || 'SMK').toUpperCase();
    if (jenjang === 'SD' || jenjang === 'MI') return 6;
    if (jenjang === 'SMP' || jenjang === 'MTS') return 9;
    if ((jenjang === 'SMK' || jenjang === 'MAK') && sekolah?.durasi_smk === '4_TAHUN') return 13;
    return 12;
  }

  static resolveKelasTingkatNumber(tingkat: number | null | undefined, namaKelas: string): number {
    if (typeof tingkat === 'number' && Number.isFinite(tingkat) && tingkat > 0) return tingkat;
    const clean = (namaKelas || '').trim();
    if (/^XIII\b/i.test(clean) || /^13\b/.test(clean)) return 13;
    if (/^XII\b/i.test(clean) || /^12\b/.test(clean)) return 12;
    if (/^XI\b/i.test(clean) || /^11\b/.test(clean)) return 11;
    if (/^IX\b/i.test(clean) || /^9\b/.test(clean)) return 9;
    if (/^VIII\b/i.test(clean) || /^8\b/.test(clean)) return 8;
    if (/^VII\b/i.test(clean) || /^7\b/.test(clean)) return 7;
    return 10;
  }

  /**
   * Membersihkan NIS/NISN dari error rumus spreadsheet (#N/A, #REF!, dll) atau teks placeholder ('-', 'KOSONG').
   */
  private static sanitizeIdentifier(val?: string | null): string {
    const v = (val || '').trim();
    if (!v) return '';
    if (/^#[A-Z0-9/!?]+$/i.test(v)) return '';
    const upper = v.toUpperCase();
    if (
      upper === '-' ||
      upper === '--' ||
      upper === '---' ||
      upper === 'N/A' ||
      upper === 'NA' ||
      upper === 'NULL' ||
      upper === 'NONE' ||
      upper === 'KOSONG' ||
      upper === 'KOSONGKAN' ||
      upper === 'DIKOSONGKAN' ||
      upper === '0'
    ) {
      return '';
    }
    return v;
  }

  /**
   * Lookup siswa tertarget berbasis composite index:
   * - ("tenant_id", "nis") via Siswa_tenant_id_nis_key
   * - ("tenant_id", "nisn") via idx_siswa_tenant_nisn
   * - ("tenant_id", LOWER(TRIM("nama_siswa"))) via idx_siswa_tenant_lower_nama
   */
  private static async fetchTargetedSiswaForSheet(
    tenantId: string,
    items: Iterable<{ nis?: string | null; nisn?: string | null; nama?: string | null }>
  ): Promise<
    Array<{ id: string; nama_siswa: string; nis: string; nisn: string | null; user_id: string | null; status: string }>
  > {
    const nisSet = new Set<string>();
    const nisnSet = new Set<string>();
    const namaLowerSet = new Set<string>();

    for (const item of items) {
      const nis = RaporStagingService.sanitizeIdentifier(item.nis);
      const nisn = RaporStagingService.sanitizeIdentifier(item.nisn);
      const namaLower = (item.nama || '').trim().toLowerCase();
      if (nis) nisSet.add(nis);
      if (nisn) nisnSet.add(nisn);
      if (namaLower) namaLowerSet.add(namaLower);
    }

    const conditions: Prisma.Sql[] = [];
    if (nisSet.size > 0) {
      conditions.push(Prisma.sql`"nis" = ANY(${Array.from(nisSet)}::text[])`);
    }
    if (nisnSet.size > 0) {
      conditions.push(Prisma.sql`("nisn" IS NOT NULL AND "nisn" = ANY(${Array.from(nisnSet)}::text[]))`);
    }
    if (namaLowerSet.size > 0) {
      conditions.push(Prisma.sql`LOWER(TRIM("nama_siswa")) = ANY(${Array.from(namaLowerSet)}::text[])`);
    }

    if (conditions.length === 0) return [];

    return await prisma.$queryRaw<
      Array<{ id: string; nama_siswa: string; nis: string; nisn: string | null; user_id: string | null; status: string }>
    >(Prisma.sql`
      SELECT "id", "nama_siswa", "nis", "nisn", "user_id", "status"
      FROM "Siswa"
      WHERE "tenant_id" = ${tenantId}
        AND (${Prisma.join(conditions, ' OR ')})
    `);
  }

  /**
   * Mendeteksi baris siswa placeholder/dummy dari template Google Sheet (mis. 'KOSONGKAN', '-', '#N/A').
   */
  private static isPlaceholderStudentName(nama?: string | null): boolean {
    const v = (nama || '').trim().toUpperCase();
    if (!v) return true;
    if (/^#[A-Z0-9/!?]+$/.test(v)) return true;
    return (
      v === '-' ||
      v === '--' ||
      v === '---' ||
      v === 'KOSONG' ||
      v === 'KOSONGKAN' ||
      v === 'DIKOSONGKAN' ||
      v === 'N/A' ||
      v === 'NA' ||
      v === 'NULL' ||
      v === 'NONE' ||
      v === 'EMPTY' ||
      v === 'TIDAK ADA' ||
      v === 'NIHIL' ||
      v === 'BELUM ADA'
    );
  }

  /**
   * Pencocokan siswa ketat berbasis NIS -> NISN -> Nama (anti salah cocok nama kembar beda angkatan).
   * Fallback nama hanya diizinkan bila tidak ada konflik NIS/NISN antara sheet dan data master,
   * serta hanya terdapat tepat 1 kandidat yang kompatibel.
   */
  private static buildStudentMatcher<
    T extends { id: string; nama_siswa: string; nis: string | null; nisn: string | null; status?: string | null; user_id?: string | null },
  >(siswaList: T[]) {
    const byNis = new Map<string, T>();
    const byNisn = new Map<string, T>();
    const byNamaList = new Map<string, T[]>();

    const isRealNis = (val?: string | null) => {
      const v = RaporStagingService.sanitizeIdentifier(val);
      return Boolean(v && !v.toUpperCase().startsWith('AUTO-'));
    };

    const register = (s: T) => {
      const nis = RaporStagingService.sanitizeIdentifier(s.nis);
      const nisn = RaporStagingService.sanitizeIdentifier(s.nisn);
      const nama = (s.nama_siswa || '').trim().toLowerCase();
      if (isRealNis(nis) && !byNis.has(nis)) byNis.set(nis, s);
      if (nisn && !byNisn.has(nisn)) byNisn.set(nisn, s);
      if (nama) {
        const arr = byNamaList.get(nama) || [];
        if (!arr.some((x) => x.id === s.id)) {
          arr.push(s);
          byNamaList.set(nama, arr);
        }
      }
    };

    for (const s of siswaList) register(s);

    const match = (item: {
      nis?: string | null;
      nisn?: string | null;
      nama?: string | null;
    }): { student: T; matchedBy: 'NIS' | 'NISN' | 'NAMA' } | null => {
      const sheetNis = RaporStagingService.sanitizeIdentifier(item.nis);
      const sheetNisn = RaporStagingService.sanitizeIdentifier(item.nisn);
      const sheetNama = (item.nama || '').trim().toLowerCase();

      // 1. Cocokkan ketat via NIS
      if (isRealNis(sheetNis)) {
        const hit = byNis.get(sheetNis);
        if (hit) return { student: hit, matchedBy: 'NIS' };
      }

      // 2. Cocokkan ketat via NISN
      if (sheetNisn) {
        const hit = byNisn.get(sheetNisn);
        if (hit) return { student: hit, matchedBy: 'NISN' };
      }

      // 3. Fallback Nama HANYA jika tidak ada konflik NIS/NISN dan kandidat unik
      if (sheetNama) {
        const candidates = byNamaList.get(sheetNama) || [];
        const compatible = candidates.filter((cand) => {
          const candNis = RaporStagingService.sanitizeIdentifier(cand.nis);
          const candNisn = RaporStagingService.sanitizeIdentifier(cand.nisn);
          // Tolak jika keduanya punya NIS asli namun berbeda (nama kembar beda angkatan!)
          if (isRealNis(sheetNis) && isRealNis(candNis) && candNis !== sheetNis) return false;
          // Tolak jika keduanya punya NISN namun berbeda
          if (sheetNisn && candNisn && candNisn !== sheetNisn) return false;
          return true;
        });
        if (compatible.length === 1) {
          return { student: compatible[0], matchedBy: 'NAMA' };
        }
      }

      return null;
    };

    return { match, register };
  }

  /**
   * Menentukan status master `Siswa` saat auto-provisioning (khususnya untuk backfill data historis):
   * - TP aktif -> 'AKTIF' (terikat ke rombel aktif)
   * - TP lampau + angkatan sudah melewati tingkat akhir (mis. 2024/2025 Kelas XII saat TP aktif 2026/2027) -> 'LULUS'
   * - TP lampau + tingkat bawah yang tidak ditemukan di master aktif -> 'TIDAK_AKTIF' (aman tidak mencemari data siswa aktif)
   * - Keputusan eksplisit pindah/keluar/DO -> 'PINDAH'
   */
  static resolveProvisionedSiswaStatus(params: {
    isPastAcademicYear: boolean;
    isInactiveSemester?: boolean;
    startYear: number;
    activeStartYear: number;
    kelasTingkat: number;
    tingkatMax: number;
    rawDecision?: string | null;
  }): 'AKTIF' | 'LULUS' | 'TIDAK_AKTIF' | 'PINDAH' {
    const cleanDecision = (params.rawDecision || '').trim().toLowerCase();
    if (cleanDecision && /pindah|keluar|mutasi|drop\s*out|\bdo\b/i.test(cleanDecision)) {
      return 'PINDAH';
    }
    if (!params.isPastAcademicYear) {
      // Semester non-aktif di TP aktif (mis. Ganjil saat semester berjalan sudah Genap) -> arsip TIDAK_AKTIF
      if (params.isInactiveSemester) {
        return 'TIDAK_AKTIF';
      }
      return 'AKTIF';
    }
    const yearsAgo =
      params.activeStartYear > 0 && params.startYear > 0
        ? Math.max(1, params.activeStartYear - params.startYear)
        : 1;
    const projectedCurrentTingkat = params.kelasTingkat + yearsAgo;
    if (projectedCurrentTingkat > params.tingkatMax) {
      return 'LULUS';
    }
    return 'TIDAK_AKTIF';
  }

  private static resolveAkademikStatusFromSheet(
    rawDecision: string | null | undefined,
    isPastAcademicYear: boolean,
    isGenapSemester: boolean,
    kelasTingkat: number
  ): 'AKTIF' | 'NAIK' | 'TINGGAL' | 'LULUS' | 'PINDAH' {
    const clean = (rawDecision || '').trim().toLowerCase();
    if (clean) {
      if (/tidak\s*(naik|lulus)|tinggal/i.test(clean)) return 'TINGGAL';
      if (/pindah|keluar|mutasi|drop\s*out|\bdo\b/i.test(clean)) return 'PINDAH';
      if (/\blulus\b/i.test(clean)) return 'LULUS';
      if (/\bnaik\b/i.test(clean)) return 'NAIK';
    }
    if (isPastAcademicYear && isGenapSemester) {
      return kelasTingkat >= 12 ? 'LULUS' : 'NAIK';
    }
    return 'AKTIF';
  }

  /**
   * ── SINKRONISASI CERDAS KE MODUL RESMI E-RAPOR (POSTGRESQL BULK UPSERT) ──
   * Memindahkan data dari staging ke tabel produksi `NilaiSiswa` dan `RaporSiswa`
   * menggunakan Bulk `INSERT ... ON CONFLICT DO UPDATE` di dalam 1 transaksi ACID
   * sehingga memangkas ratusan round-trip sequential menjadi ~4–6 kueri SQL per kelas.
   */
  static async syncStagingToRapor(
    tenantId: string,
    stagingId: string,
    options?: {
      autoProvisionStudents?: boolean;
      customMapelMapping?: Record<string, string>;
      sumberNilaiRapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
      customKelasId?: string;
      skipCacheInvalidation?: boolean;
      prefetchedContext?: BatchSyncPrefetchedContext;
    }
  ) {
    const prefetched = options?.prefetchedContext;
    const sheet = await prisma.raporStagingSheet.findFirst({
      where: { id: stagingId, tenant_id: tenantId },
    });

    if (!sheet) {
      throw new Error('Data staging tidak ditemukan');
    }

    // 1. Resolve Target Tahun Pelajaran & Semester secara presisi
    const resolvedTp = await RaporStagingService.resolveTahunPelajaran(
      tenantId,
      sheet.tahun_pelajaran_nama,
      prefetched?.allTp
    );
    const tpId = resolvedTp?.id || sheet.tahun_pelajaran_id || null;

    const semester = await RaporStagingService.resolveSemester(
      tenantId,
      tpId,
      sheet.semester,
      prefetched?.allSemesters
    );
    const semId = semester?.id || null;

    if (!tpId || !semId || semester?.tahun_pelajaran_id !== tpId) {
      throw new Error(
        `Master Tahun Pelajaran '${sheet.tahun_pelajaran_nama}' atau Semester '${sheet.semester}' belum terdaftar atau salah kamar. Pastikan semester '${sheet.semester}' terdaftar secara resmi di bawah Tahun Pelajaran '${sheet.tahun_pelajaran_nama}' pada menu Master Akademik.`
      );
    }

    // Resolve Otoritas Sumber Nilai Rapor & Tahun Pelajaran Aktif (gunakan prefetched saat batch)
    const [tpSumberValue, globalSumberValue, activeTp, sekolahInfo] = prefetched
      ? [
          prefetched.tpSumberConfigsMap.get(tpId) || null,
          prefetched.globalSumberCfg?.value || null,
          prefetched.activeTp,
          prefetched.sekolahInfo,
        ]
      : await Promise.all([
          tpId
            ? prisma.config
                .findFirst({ where: { tenant_id: tenantId, key: `RAPOR_SUMBER_NILAI_${tpId}` }, select: { value: true } })
                .then((c) => c?.value || null)
            : Promise.resolve(null),
          prisma.config
            .findFirst({ where: { tenant_id: tenantId, key: 'RAPOR_SUMBER_NILAI' }, select: { value: true } })
            .then((c) => c?.value || null),
          prisma.tahunPelajaran.findFirst({
            where: { tenant_id: tenantId, is_active: true },
            select: { id: true, tahun: true },
          }),
          prisma.sekolah.findFirst({
            where: { tenant_id: tenantId },
            select: { jenjang: true, durasi_smk: true },
          }),
        ]);
    const tingkatMax = RaporStagingService.resolveTingkatMax(sekolahInfo);
    const startYear = parseInt(sheet.tahun_pelajaran_nama.split('/')[0].trim(), 10) || 2024;
    const activeStartYear = parseInt((activeTp?.tahun || '').split('/')[0].trim(), 10) || 0;
    const isPastAcademicYear = Boolean(
      resolvedTp && !resolvedTp.is_active && (activeStartYear === 0 || startYear < activeStartYear)
    );
    const cleanSem = (semester?.nama_semester || sheet.semester || '').trim().toLowerCase();
    const isGenapSemester =
      cleanSem.includes('genap') ||
      cleanSem === '2' ||
      cleanSem.includes('semester 2') ||
      cleanSem.includes('semester ii') ||
      cleanSem === 'ii';

    const defaultMode = startYear <= 2023 ? 'MURNI_CP_MANUAL' : 'FORMULA_SUMATIF';
    const activeSumberNilai: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL' =
      options?.sumberNilaiRapor ||
      (tpSumberValue as any) ||
      (globalSumberValue as any) ||
      defaultMode;

    // 2. Resolve Target Kelas (Mendukung customKelasId atau prefetched.allClasses pada mode batch)
    let kelasId = options?.customKelasId || null;
    let resolvedKelasTingkat: number | null = null;
    if (!kelasId) {
      const sheetKelasLower = sheet.nama_kelas.trim().toLowerCase();
      const candidateClasses = prefetched
        ? prefetched.allClasses.filter((c) => c.nama_kelas.trim().toLowerCase() === sheetKelasLower)
        : await prisma.kelas.findMany({
            where: {
              tenant_id: tenantId,
              nama_kelas: { equals: sheet.nama_kelas, mode: 'insensitive' },
            },
            include: {
              Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
            },
          });
      const konsentrasiHint = (sheet.metadata_json as any)?.konsentrasiKeahlian || sheet.jurusan_nama;
      const programHint = (sheet.metadata_json as any)?.programKeahlian;
      const matched = RaporStagingService.resolveKelasWithJurusan(candidateClasses, konsentrasiHint, programHint);
      const selectedKelas = matched || candidateClasses[0] || null;
      kelasId = selectedKelas?.id || sheet.kelas_id || null;
      resolvedKelasTingkat = typeof selectedKelas?.tingkat === 'number' ? selectedKelas.tingkat : null;
    }

    if (!kelasId) {
      throw new Error(
        `Kelas '${sheet.nama_kelas}' belum terdaftar di platform. Silakan buat kelas tersebut terlebih dahulu di menu Data Master Kelas.`
      );
    }

    if (resolvedKelasTingkat === null) {
      const kRec = prefetched
        ? prefetched.allClasses.find((c) => c.id === kelasId) || null
        : await prisma.kelas.findFirst({
            where: { id: kelasId, tenant_id: tenantId },
            select: { tingkat: true },
          });
      resolvedKelasTingkat =
        typeof kRec?.tingkat === 'number'
          ? kRec.tingkat
          : /^XII\b/i.test(sheet.nama_kelas.trim())
          ? 12
          : /^XI\b/i.test(sheet.nama_kelas.trim())
          ? 11
          : 10;
    }
    const kelasTingkat = resolvedKelasTingkat;

    // 3. Gabungkan data per siswa terlebih dahulu sebelum query DB (Targeted Siswa Lookup)
    const sumatifStudents = (sheet.sumatif_sheet_data as any[]) || [];
    const cpStudents = (sheet.cp_sheet_data as any[]) || [];

    const mergedStudents = new Map<string, { sumatif?: any; cp?: any; nis: string; nama: string; nisn: string }>();

    for (const s of sumatifStudents) {
      const nama = (s.nama || '').trim();
      if (RaporStagingService.isPlaceholderStudentName(nama)) continue;
      const nis = RaporStagingService.sanitizeIdentifier(s.nis);
      const nisn = RaporStagingService.sanitizeIdentifier(s.nisn);
      const key = (nis || nama).toLowerCase();
      if (!key) continue;
      mergedStudents.set(key, {
        sumatif: s,
        nis,
        nama,
        nisn,
      });
    }

    for (const c of cpStudents) {
      const nama = (c.nama || '').trim();
      if (RaporStagingService.isPlaceholderStudentName(nama)) continue;
      const nis = RaporStagingService.sanitizeIdentifier(c.nis);
      const nisn = RaporStagingService.sanitizeIdentifier(c.nisn);
      const key = (nis || nama).toLowerCase();
      if (!key) continue;
      if (mergedStudents.has(key)) {
        mergedStudents.get(key)!.cp = c;
      } else {
        mergedStudents.set(key, {
          cp: c,
          nis,
          nama,
          nisn,
        });
      }
    }

    // 4. Fetch Siswa tertarget berbasis composite index & Master Mapel sekolah secara paralel
    const [siswaList, mapelList] = await Promise.all([
      RaporStagingService.fetchTargetedSiswaForSheet(tenantId, mergedStudents.values()),
      prefetched
        ? Promise.resolve(prefetched.mapelList)
        : prisma.mapel.findMany({
            where: { tenant_id: tenantId },
            select: { id: true, nama_mapel: true, kode_mapel: true },
          }),
    ]);

    const studentMatcher = RaporStagingService.buildStudentMatcher(siswaList);

    const mapelByName = new Map<string, string>();
    for (const m of mapelList) {
      mapelByName.set(m.nama_mapel.trim().toLowerCase(), m.id);
      if (m.kode_mapel) mapelByName.set(m.kode_mapel.trim().toLowerCase(), m.id);
    }

    const mapelAliases: Record<string, string[]> = {
      pai: ['pendidikan agama islam', 'pendidikan agama', 'pai dan budi pekerti', 'agama'],
      pkn: ['pendidikan pancasila', 'ppkn', 'pancasila'],
      'b. indonesia': ['bahasa indonesia', 'b.indo', 'indonesia'],
      pjok: ['pendidikan jasmani', 'penjas', 'olahraga'],
      sejarah: ['sejarah indonesia'],
      'seni budaya': ['seni musik', 'seni rupa', 'seni'],
      'b. sunda': ['bahasa sunda', 'mulok bahasa sunda'],
      matematika: ['mtk', 'matematika umum'],
      mtk: ['matematika', 'matematika umum'],
      'b. inggris': ['bahasa inggris', 'inggris'],
      informatika: ['tik', 'komputer'],
      'projek ipas': ['ipas', 'ipa dan ips', 'proyek ipas'],
      ddpk: ['dasar-dasar program keahlian', 'dasar keahlian'],
      'kons. keahlian': ['konsentrasi keahlian'],
      kk: ['konsentrasi keahlian'],
      pkk: ['projek kreatif dan kewirausahaan', 'produk kreatif dan kewirausahaan', 'pkwu'],
    };

    const resolveMapelIdFallback = (name: string): string | null => {
      const clean = name.trim().toLowerCase();
      if (mapelByName.has(clean)) return mapelByName.get(clean)!;

      for (const [key, aliases] of Object.entries(mapelAliases)) {
        if (clean === key || aliases.includes(clean)) {
          for (const alias of [key, ...aliases]) {
            if (mapelByName.has(alias)) return mapelByName.get(alias)!;
          }
        }
      }
      return null;
    };

    // 5. Pre-Resolve & Cache seluruh nama mapel di sheet ini SEKALI sebelum loop siswa
    const resolvedMapelCache = new Map<string, string | null>();
    const ignoredSubjects = new Set<string>();
    const unmappedSubjects = new Set<string>();

    const allSheetSubjects = new Set<string>();
    for (const item of mergedStudents.values()) {
      Object.keys(item.sumatif?.scores || {}).forEach((s) => allSheetSubjects.add(s));
      Object.keys(item.cp?.mapelGrades || {}).forEach((s) => allSheetSubjects.add(s));
    }

    for (const subjectName of allSheetSubjects) {
      if (options?.customMapelMapping && options.customMapelMapping[subjectName] !== undefined) {
        const customVal = options.customMapelMapping[subjectName];
        if (customVal === 'IGNORE') {
          ignoredSubjects.add(subjectName);
          resolvedMapelCache.set(subjectName, null);
        } else {
          resolvedMapelCache.set(subjectName, customVal || null);
          if (!customVal) unmappedSubjects.add(subjectName);
        }
      } else {
        const autoMatch = RaporStagingService.resolveMapelForClass(
          subjectName,
          mapelList,
          sheet.nama_kelas,
          RaporStagingService.getSheetJurusanCode(sheet)
        );
        const resolvedId = autoMatch?.id || resolveMapelIdFallback(subjectName);
        resolvedMapelCache.set(subjectName, resolvedId);
        if (!resolvedId) unmappedSubjects.add(subjectName);
      }
    }

    let totalNilaiSynced = 0;
    let totalRaporSynced = 0;
    let autoProvisionedCount = 0;
    let autoProvisionedUsersCount = 0;
    let autoProvisionedSiswaIds: string[] = [];
    const unmappedStudents: string[] = [];

    const toFiniteFloat = (v: unknown): number | null => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const toSafeInt = (v: unknown): number => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.trunc(n) : 0;
    };

    const startTime = Date.now();

    // 5b. Siapkan payload Auto-Provision Siswa + Akun Login User di luar transaksi (hashing Bcrypt & cek email unik)
    const toProvision: Array<{
      id: string;
      tenant_id: string;
      nis: string;
      nisn: string | null;
      nama_siswa: string;
      jenis_kelamin: string;
      status: string;
      kelas_id: string | null;
      _plannedUserId: string | null;
    }> = [];

    const matchedWithoutUser: Array<{
      siswaId: string;
      namaSiswa: string;
      nis: string;
      nisn: string;
      plannedUserId: string | null;
    }> = [];

    const allPlannedUsers: Array<{
      id: string;
      tenant_id: string;
      email: string;
      password: string;
      full_name: string;
      role_id: string;
      status: string;
    }> = [];
    const reusedUserIdSet = new Set<string>();
    const plannedExistingUserLinks: Array<{ siswaId: string; userId: string }> = [];

    if (options?.autoProvisionStudents) {
      const seenProvisionNis = new Set<string>();
      const seenMatchedNoUserIds = new Set<string>();
      let provIdx = 0;

      for (const item of mergedStudents.values()) {
        const matchedEntry = studentMatcher.match(item);
        if (!matchedEntry && item.nama) {
          const cleanSheetNis = RaporStagingService.sanitizeIdentifier(item.nis);
          const autoNis = cleanSheetNis || `AUTO-${Date.now()}-${provIdx++}-${Math.floor(Math.random() * 1000)}`;
          if (seenProvisionNis.has(autoNis)) continue;
          seenProvisionNis.add(autoNis);

          const provisionedStatus = RaporStagingService.resolveProvisionedSiswaStatus({
            isPastAcademicYear,
            isInactiveSemester: Boolean(semester && semester.is_active === false),
            startYear,
            activeStartYear,
            kelasTingkat,
            tingkatMax,
            rawDecision: item.cp?.keputusanTransisi,
          });

          const rawGender = String(item.sumatif?.jenis_kelamin || item.cp?.jenis_kelamin || '').trim().toUpperCase();
          const jenisKelamin = rawGender.startsWith('P') ? 'P' : 'L';

          toProvision.push({
            id: randomUUID(),
            tenant_id: tenantId,
            nis: autoNis,
            nisn: RaporStagingService.sanitizeIdentifier(item.nisn) || null,
            nama_siswa: item.nama,
            jenis_kelamin: jenisKelamin,
            status: provisionedStatus,
            kelas_id: provisionedStatus === 'AKTIF' ? kelasId : null,
            _plannedUserId: null,
          });
        } else if (
          matchedEntry &&
          !matchedEntry.student.user_id &&
          !seenMatchedNoUserIds.has(matchedEntry.student.id)
        ) {
          seenMatchedNoUserIds.add(matchedEntry.student.id);
          matchedWithoutUser.push({
            siswaId: matchedEntry.student.id,
            namaSiswa: matchedEntry.student.nama_siswa,
            nis: RaporStagingService.sanitizeIdentifier(matchedEntry.student.nis),
            nisn: RaporStagingService.sanitizeIdentifier(matchedEntry.student.nisn),
            plannedUserId: null,
          });
        }
      }

      if (toProvision.length > 0 || matchedWithoutUser.length > 0) {
        let siswaRole = prefetched ? prefetched.siswaRole : null;
        if (!siswaRole) {
          siswaRole = await prisma.role.findFirst({
            where: { tenant_id: tenantId, name: 'SISWA' },
            select: { id: true },
          });
          if (!siswaRole) {
            siswaRole = await prisma.role.findFirst({
              where: { name: 'SISWA' },
              select: { id: true },
            });
          }
        }

        if (siswaRole) {
          const cleanAlnum = (val?: string | null) => {
            const sanitized = RaporStagingService.sanitizeIdentifier(val);
            if (!sanitized || sanitized.toUpperCase().startsWith('AUTO-')) return '';
            return sanitized.replace(/[^a-z0-9]+/gi, '');
          };

          const accountEntries = [
            ...toProvision.map((p) => ({
              kind: 'NEW' as const,
              siswaId: p.id,
              nama: p.nama_siswa,
              nisClean: cleanAlnum(p.nis),
              nisnClean: cleanAlnum(p.nisn),
              refNew: p,
              refExisting: null as (typeof matchedWithoutUser)[number] | null,
            })),
            ...matchedWithoutUser.map((m) => ({
              kind: 'EXISTING' as const,
              siswaId: m.siswaId,
              nama: m.namaSiswa,
              nisClean: cleanAlnum(m.nis),
              nisnClean: cleanAlnum(m.nisn),
              refNew: null as (typeof toProvision)[number] | null,
              refExisting: m,
            })),
          ];

          const candidateEmails = Array.from(
            new Set(
              accountEntries.flatMap((entry) => {
                const primaryLocal = (entry.nisnClean || entry.nisClean || `siswa.${entry.siswaId.slice(0, 8)}`).toLowerCase();
                return [
                  `${primaryLocal}@absenta.id`,
                  `siswa.${entry.siswaId.slice(0, 8).toLowerCase()}@absenta.id`,
                ];
              })
            )
          );

          // Query 1x berbasis idx_user_tenant_lower_email sekaligus cek keterikatan Siswa/Guru untuk reuse idempoten
          const existingEmailRows =
            candidateEmails.length > 0
              ? await prisma.$queryRaw<
                  Array<{
                    id: string;
                    email_lower: string;
                    role_name: string;
                    linked_siswa_id: string | null;
                    linked_guru_id: string | null;
                  }>
                >(Prisma.sql`
                  SELECT u."id", LOWER(u."email") AS "email_lower", r."name" AS "role_name",
                         s."id" AS "linked_siswa_id", g."id" AS "linked_guru_id"
                  FROM "User" u
                  INNER JOIN "Role" r ON r."id" = u."role_id"
                  LEFT JOIN "Siswa" s ON s."user_id" = u."id"
                  LEFT JOIN "Guru" g ON g."user_id" = u."id"
                  WHERE u."tenant_id" = ${tenantId}
                    AND LOWER(u."email") = ANY(${candidateEmails}::text[])
                `)
              : [];
          const existingByLowerEmail = new Map(existingEmailRows.map((u) => [u.email_lower, u]));
          const usedEmails = new Set(existingEmailRows.map((u) => u.email_lower));
          const claimedReuseUserIds = new Set<string>();

          const fallbackDefaultPw =
            process.env.DEFAULT_SISWA_PASSWORD && process.env.DEFAULT_SISWA_PASSWORD.trim().length >= 6
              ? process.env.DEFAULT_SISWA_PASSWORD.trim()
              : 'Siswa123!';

          const resolvedPlans: Array<{
            entry: (typeof accountEntries)[number];
            userId: string;
            email: string;
            rawPassword: string;
          }> = [];
          const uniquePasswords = new Set<string>();

          for (const entry of accountEntries) {
            const primaryLocal = (entry.nisnClean || entry.nisClean || `siswa.${entry.siswaId.slice(0, 8)}`).toLowerCase();
            const primaryEmail = `${primaryLocal}@absenta.id`;
            const existingAccount = existingByLowerEmail.get(primaryEmail);

            // Idempoten 100%: reuse akun User role SISWA yang bebas (belum tertaut Siswa/Guru lain)
            if (
              existingAccount &&
              existingAccount.role_name === 'SISWA' &&
              !existingAccount.linked_siswa_id &&
              !existingAccount.linked_guru_id &&
              !claimedReuseUserIds.has(existingAccount.id)
            ) {
              claimedReuseUserIds.add(existingAccount.id);
              reusedUserIdSet.add(existingAccount.id);
              if (entry.kind === 'NEW' && entry.refNew) {
                entry.refNew._plannedUserId = existingAccount.id;
              } else if (entry.kind === 'EXISTING' && entry.refExisting) {
                entry.refExisting.plannedUserId = existingAccount.id;
                plannedExistingUserLinks.push({ siswaId: entry.siswaId, userId: existingAccount.id });
              }
              continue;
            }

            let chosenEmail = primaryEmail;
            if (usedEmails.has(chosenEmail)) {
              chosenEmail = `siswa.${entry.siswaId.slice(0, 8).toLowerCase()}@absenta.id`;
            }
            if (usedEmails.has(chosenEmail)) {
              chosenEmail = `siswa.${entry.siswaId.slice(0, 8).toLowerCase()}.${Math.floor(Math.random() * 900 + 100)}@absenta.id`;
            }
            usedEmails.add(chosenEmail);

            const rawPassword =
              entry.nisnClean.length >= 4
                ? entry.nisnClean
                : entry.nisClean.length >= 4
                ? entry.nisClean
                : fallbackDefaultPw;
            uniquePasswords.add(rawPassword);

            const userId = randomUUID();
            resolvedPlans.push({ entry, userId, email: chosenEmail, rawPassword });
          }

          const hashCache = new Map<string, string>();
          const pwList = Array.from(uniquePasswords);
          const HASH_CHUNK = 10;
          for (let i = 0; i < pwList.length; i += HASH_CHUNK) {
            const chunk = pwList.slice(i, i + HASH_CHUNK);
            const hashedChunk = await Promise.all(chunk.map((pw) => bcrypt.hash(pw, 10)));
            chunk.forEach((pw, idx) => hashCache.set(pw, hashedChunk[idx]));
          }

          for (const plan of resolvedPlans) {
            const hashedPassword = hashCache.get(plan.rawPassword)!;
            allPlannedUsers.push({
              id: plan.userId,
              tenant_id: tenantId,
              email: plan.email,
              password: hashedPassword,
              full_name: plan.entry.nama,
              role_id: siswaRole.id,
              status: 'ACTIVE',
            });
            if (plan.entry.kind === 'NEW' && plan.entry.refNew) {
              plan.entry.refNew._plannedUserId = plan.userId;
            } else if (plan.entry.kind === 'EXISTING' && plan.entry.refExisting) {
              plan.entry.refExisting.plannedUserId = plan.userId;
              plannedExistingUserLinks.push({ siswaId: plan.entry.siswaId, userId: plan.userId });
            }
          }
        }
      }
    }

    // 6. Jalankan Bulk Write di dalam 1 Transaksi Atomik ACID
    await prisma.$transaction(
      async (tx) => {
        // 6a. Bulk Auto-Provisioning User & Siswa baru (sadar konteks historis: LULUS / TIDAK_AKTIF / AKTIF)
        if (options?.autoProvisionStudents) {
          const createdNewUserIdSet = new Set<string>();
          const USER_CREATE_CHUNK = 500;
          for (let i = 0; i < allPlannedUsers.length; i += USER_CREATE_CHUNK) {
            const userChunk = allPlannedUsers.slice(i, i + USER_CREATE_CHUNK);
            await tx.user.createMany({
              data: userChunk,
              skipDuplicates: true,
            });
            const insertedUsers = await tx.user.findMany({
              where: { tenant_id: tenantId, id: { in: userChunk.map((u) => u.id) } },
              select: { id: true },
            });
            insertedUsers.forEach((u) => createdNewUserIdSet.add(u.id));
          }
          const usableUserIdSet = new Set<string>([...createdNewUserIdSet, ...reusedUserIdSet]);

          if (toProvision.length > 0) {
            const plannedNewRows = toProvision.map(({ _plannedUserId, ...row }) => ({
              ...row,
              user_id: _plannedUserId && usableUserIdSet.has(_plannedUserId) ? _plannedUserId : null,
            }));
            const SISWA_CREATE_CHUNK = 500;
            for (let i = 0; i < plannedNewRows.length; i += SISWA_CREATE_CHUNK) {
              await tx.siswa.createMany({
                data: plannedNewRows.slice(i, i + SISWA_CREATE_CHUNK),
                skipDuplicates: true,
              });
            }

            const createdRows = await tx.siswa.findMany({
              where: { id: { in: plannedNewRows.map((r) => r.id) } },
              select: { id: true, nama_siswa: true, nis: true, nisn: true, user_id: true, status: true },
            });
            autoProvisionedCount = createdRows.length;
            autoProvisionedSiswaIds = createdRows.map((r) => r.id);

            const usedNewUserIds = new Set<string>();
            for (const created of createdRows) {
              if (created.user_id) usedNewUserIds.add(created.user_id);
              studentMatcher.register(created);
            }
            autoProvisionedUsersCount += usedNewUserIds.size;

            // Hanya bersihkan User BARU yang dangling (JANGAN pernah hapus reused user eksisting)
            const danglingNewUserIds = plannedNewRows
              .map((r) => r.user_id)
              .filter((uid): uid is string => Boolean(uid))
              .filter((uid) => createdNewUserIdSet.has(uid) && !usedNewUserIds.has(uid));
            if (danglingNewUserIds.length > 0) {
              await tx.user.deleteMany({
                where: { tenant_id: tenantId, id: { in: danglingNewUserIds } },
              });
            }

            if (createdRows.length < plannedNewRows.length) {
              const createdIdSet = new Set(createdRows.map((r) => r.id));
              const skippedRealNis = plannedNewRows
                .filter((r) => !createdIdSet.has(r.id) && !r.nis.toUpperCase().startsWith('AUTO-'))
                .map((r) => r.nis);
              if (skippedRealNis.length > 0) {
                const existingSkipped = await tx.siswa.findMany({
                  where: { tenant_id: tenantId, nis: { in: skippedRealNis } },
                  select: { id: true, nama_siswa: true, nis: true, nisn: true, user_id: true, status: true },
                });
                for (const ex of existingSkipped) {
                  studentMatcher.register(ex);
                }
              }
            }
          }

          if (plannedExistingUserLinks.length > 0) {
            const validLinks = plannedExistingUserLinks.filter((link) => usableUserIdSet.has(link.userId));
            const linkedExistingUserIds = new Set<string>();
            const LINK_CHUNK = 250;
            for (let i = 0; i < validLinks.length; i += LINK_CHUNK) {
              const chunk = validLinks.slice(i, i + LINK_CHUNK);
              const linkValues = chunk.map((l) => Prisma.sql`(${l.siswaId}, ${l.userId})`);
              const linkedRows = await tx.$queryRaw<Array<{ id: string; user_id: string }>>(Prisma.sql`
                UPDATE "Siswa" AS s
                SET "user_id" = v.uid, "updated_at" = NOW()
                FROM (VALUES ${Prisma.join(linkValues)}) AS v(sid, uid)
                WHERE s."id" = v.sid
                  AND s."tenant_id" = ${tenantId}
                  AND s."user_id" IS NULL
                RETURNING s."id", s."user_id"
              `);
              for (const lr of linkedRows) {
                if (lr.user_id) linkedExistingUserIds.add(lr.user_id);
              }
            }
            autoProvisionedUsersCount += linkedExistingUserIds.size;

            const danglingExistingUserIds = validLinks
              .map((l) => l.userId)
              .filter((uid) => createdNewUserIdSet.has(uid) && !linkedExistingUserIds.has(uid));
            if (danglingExistingUserIds.length > 0) {
              await tx.user.deleteMany({
                where: { tenant_id: tenantId, id: { in: danglingExistingUserIds } },
              });
            }
          }
        }

        // 6b. Kumpulkan payload unik SiswaAkademik, RaporSiswa, & NilaiSiswa di memori
        const resolvedItems: Array<{ siswaId: string; item: { sumatif?: any; cp?: any } }> = [];
        const siswaAkademikStatusMap = new Map<string, 'AKTIF' | 'NAIK' | 'TINGGAL' | 'LULUS' | 'PINDAH'>();

        for (const item of mergedStudents.values()) {
          const siswaId = studentMatcher.match(item)?.student.id || null;

          if (!siswaId) {
            unmappedStudents.push(`${item.nama} (NIS: ${item.nis || '-'})`);
            continue;
          }

          siswaAkademikStatusMap.set(
            siswaId,
            RaporStagingService.resolveAkademikStatusFromSheet(
              item.cp?.keputusanTransisi,
              isPastAcademicYear,
              isGenapSemester,
              kelasTingkat
            )
          );
          resolvedItems.push({ siswaId, item });
        }

        // 6c. 1x Bulk Upsert SiswaAkademik + RETURNING id, siswa_id (Anti-Overwrite Status Final)
        const siswaAkademikIdMap = new Map<string, string>();
        if (kelasId && siswaAkademikStatusMap.size > 0) {
          const saValues = Array.from(siswaAkademikStatusMap.entries()).map(([sid, status]) =>
            Prisma.sql`(${randomUUID()}, ${sid}, ${kelasId}, ${tpId}, ${semId}, CAST(${status} AS "AkademikStatus"), NOW(), NOW())`
          );
          const saRows = await tx.$queryRaw<Array<{ id: string; siswa_id: string }>>(Prisma.sql`
            INSERT INTO "SiswaAkademik" ("id", "siswa_id", "kelas_id", "tahun_pelajaran_id", "semester_id", "status", "created_at", "updated_at")
            VALUES ${Prisma.join(saValues)}
            ON CONFLICT ("siswa_id", "tahun_pelajaran_id", "semester_id")
            DO UPDATE SET
              "kelas_id" = EXCLUDED."kelas_id",
              "status" = CASE
                WHEN EXCLUDED."status" <> 'AKTIF'::"AkademikStatus" THEN EXCLUDED."status"
                WHEN "SiswaAkademik"."status" <> 'AKTIF'::"AkademikStatus" THEN "SiswaAkademik"."status"
                ELSE EXCLUDED."status"
              END,
              "updated_at" = NOW()
            RETURNING "id", "siswa_id"
          `);
          for (const row of saRows) {
            siswaAkademikIdMap.set(row.siswa_id, row.id);
          }
        }

        // 6d. Build & Deduplicate Payload RaporSiswa + NilaiSiswa
        const raporRowsMap = new Map<
          string,
          {
            id: string;
            siswaId: string;
            siswaAkademikId: string | null;
            sakit: number;
            izin: number;
            alpa: number;
            catatanWali: string;
            keputusan: string;
          }
        >();

        const nilaiRowsMap = new Map<
          string,
          {
            id: string;
            siswaId: string;
            siswaAkademikId: string | null;
            mapelId: string;
            nilaiFinal: number;
            s1: number | null;
            s2: number | null;
            s3: number | null;
            s4: number | null;
            avg: number | null;
            sumAkhir: number | null;
            cpRapor: number | null;
            cpText: string;
          }
        >();

        for (const { siswaId, item } of resolvedItems) {
          const saId = siswaAkademikIdMap.get(siswaId) || null;

          if (item.cp) {
            const kehadiran = item.cp.kehadiran || { sakit: 0, izin: 0, alpa: 0 };
            raporRowsMap.set(siswaId, {
              id: randomUUID(),
              siswaId,
              siswaAkademikId: saId,
              sakit: toSafeInt(kehadiran.sakit),
              izin: toSafeInt(kehadiran.izin),
              alpa: toSafeInt(kehadiran.alpa),
              catatanWali: String(item.cp.catatanWali || ''),
              keputusan: String(item.cp.keputusanTransisi || ''),
            });
          }

          const allSubjectNames = new Set<string>([
            ...Object.keys(item.sumatif?.scores || {}),
            ...Object.keys(item.cp?.mapelGrades || {}),
          ]);

          for (const subjectName of allSubjectNames) {
            if (ignoredSubjects.has(subjectName)) continue;
            const mapelId = resolvedMapelCache.get(subjectName) || null;
            if (!mapelId) continue;

            const sumatifScore = item.sumatif?.scores?.[subjectName];
            const cpGrade = item.cp?.mapelGrades?.[subjectName];

            const s1 = toFiniteFloat(sumatifScore?.sumatif_1);
            const s2 = toFiniteFloat(sumatifScore?.sumatif_2);
            const s3 = toFiniteFloat(sumatifScore?.sumatif_3);
            const s4 = toFiniteFloat(sumatifScore?.sumatif_4);
            const avg = toFiniteFloat(sumatifScore?.rata_rata);
            const sumAkhir = toFiniteFloat(sumatifScore?.nilai_akhir);
            const cpRapor = toFiniteFloat(cpGrade?.nilai_rapor);
            const cpText = String(cpGrade?.capaian_kompetensi || '');

            const hasScore =
              cpRapor !== null ||
              avg !== null ||
              sumAkhir !== null ||
              s1 !== null ||
              s2 !== null ||
              s3 !== null ||
              s4 !== null ||
              cpText.trim() !== '';

            if (!hasScore) continue;

            const rowKey = `${siswaId}::${mapelId}`;
            const existing = nilaiRowsMap.get(rowKey);

            // Merge non-destruktif bila 2 alias kolom (mis. 'KONS. KEAHLIAN' & 'KK') memetakan ke mapel_id yang sama
            const mergedS1 = s1 ?? existing?.s1 ?? null;
            const mergedS2 = s2 ?? existing?.s2 ?? null;
            const mergedS3 = s3 ?? existing?.s3 ?? null;
            const mergedS4 = s4 ?? existing?.s4 ?? null;
            const mergedAvg = avg ?? existing?.avg ?? null;
            const mergedSumAkhir = sumAkhir ?? existing?.sumAkhir ?? null;
            const mergedCpRapor = cpRapor ?? existing?.cpRapor ?? null;
            const mergedCpText = cpText.trim() !== '' ? cpText : (existing?.cpText || '');

            let nilaiFinal: number;
            if (activeSumberNilai === 'MURNI_CP_MANUAL') {
              nilaiFinal = mergedCpRapor ?? mergedAvg ?? mergedSumAkhir ?? mergedS1 ?? 0;
            } else {
              const validSumatifs = [mergedS1, mergedS2, mergedS3, mergedS4].filter((v): v is number => v !== null);
              const sumatifComputed =
                mergedSumAkhir ??
                mergedAvg ??
                (validSumatifs.length > 0
                  ? Math.round(validSumatifs.reduce((a, b) => a + b, 0) / validSumatifs.length)
                  : null);
              nilaiFinal = sumatifComputed ?? mergedCpRapor ?? 0;
            }

            nilaiRowsMap.set(rowKey, {
              id: existing?.id || randomUUID(),
              siswaId,
              siswaAkademikId: saId,
              mapelId,
              nilaiFinal,
              s1: mergedS1,
              s2: mergedS2,
              s3: mergedS3,
              s4: mergedS4,
              avg: mergedAvg,
              sumAkhir: mergedSumAkhir,
              cpRapor: mergedCpRapor,
              cpText: mergedCpText,
            });
          }
        }

        // 6e. Bulk Upsert RaporSiswa (Chunked @ 250)
        const raporRows = Array.from(raporRowsMap.values());
        const CHUNK_LIMIT = 250;
        for (let i = 0; i < raporRows.length; i += CHUNK_LIMIT) {
          const chunk = raporRows.slice(i, i + CHUNK_LIMIT);
          const values = chunk.map(
            (r) =>
              Prisma.sql`(${r.id}, ${tenantId}, ${r.siswaId}, CAST(${r.siswaAkademikId} AS TEXT), ${kelasId}, ${tpId}, ${semId}, CAST(${r.sakit} AS INTEGER), CAST(${r.izin} AS INTEGER), CAST(${r.alpa} AS INTEGER), CAST(${r.catatanWali} AS TEXT), CAST(${r.keputusan} AS TEXT), NOW(), NOW())`
          );
          await tx.$executeRaw(Prisma.sql`
            INSERT INTO "RaporSiswa" ("id", "tenant_id", "siswa_id", "siswa_akademik_id", "kelas_id", "tahun_pelajaran_id", "semester_id", "sakit", "izin", "alpa", "catatan_wali", "keputusan_transisi", "created_at", "updated_at")
            VALUES ${Prisma.join(values)}
            ON CONFLICT ("siswa_id", "tahun_pelajaran_id", "semester_id")
            DO UPDATE SET
              "kelas_id" = EXCLUDED."kelas_id",
              "siswa_akademik_id" = COALESCE(EXCLUDED."siswa_akademik_id", "RaporSiswa"."siswa_akademik_id"),
              "sakit" = EXCLUDED."sakit",
              "izin" = EXCLUDED."izin",
              "alpa" = EXCLUDED."alpa",
              "catatan_wali" = COALESCE(NULLIF(EXCLUDED."catatan_wali", ''), "RaporSiswa"."catatan_wali"),
              "keputusan_transisi" = COALESCE(NULLIF(EXCLUDED."keputusan_transisi", ''), "RaporSiswa"."keputusan_transisi"),
              "updated_at" = NOW()
          `);
        }
        totalRaporSynced = raporRows.length;

        // 6f. Bulk Upsert NilaiSiswa (Chunked @ 250)
        const nilaiRows = Array.from(nilaiRowsMap.values());
        for (let i = 0; i < nilaiRows.length; i += CHUNK_LIMIT) {
          const chunk = nilaiRows.slice(i, i + CHUNK_LIMIT);
          const values = chunk.map(
            (n) =>
              Prisma.sql`(${n.id}, ${tenantId}, ${n.siswaId}, CAST(${n.siswaAkademikId} AS TEXT), ${n.mapelId}, ${tpId}, ${semId}, CAST(${n.nilaiFinal} AS DOUBLE PRECISION), CAST(${n.s1} AS DOUBLE PRECISION), CAST(${n.s2} AS DOUBLE PRECISION), CAST(${n.s3} AS DOUBLE PRECISION), CAST(${n.s4} AS DOUBLE PRECISION), CAST(${n.avg} AS DOUBLE PRECISION), CAST(${n.sumAkhir} AS DOUBLE PRECISION), CAST(${n.nilaiFinal} AS DOUBLE PRECISION), CAST(${n.cpText} AS TEXT), NOW(), NOW())`
          );
          await tx.$executeRaw(Prisma.sql`
            INSERT INTO "NilaiSiswa" ("id", "tenant_id", "siswa_id", "siswa_akademik_id", "mapel_id", "tahun_pelajaran_id", "semester_id", "nilai", "sumatif_1", "sumatif_2", "sumatif_3", "sumatif_4", "rata_rata_sumatif", "nilai_akhir_sumatif", "nilai_rapor_final", "capaian_kompetensi", "created_at", "updated_at")
            VALUES ${Prisma.join(values)}
            ON CONFLICT ("siswa_id", "mapel_id", "tahun_pelajaran_id", "semester_id")
            DO UPDATE SET
              "nilai" = EXCLUDED."nilai",
              "siswa_akademik_id" = COALESCE(EXCLUDED."siswa_akademik_id", "NilaiSiswa"."siswa_akademik_id"),
              "sumatif_1" = EXCLUDED."sumatif_1",
              "sumatif_2" = EXCLUDED."sumatif_2",
              "sumatif_3" = EXCLUDED."sumatif_3",
              "sumatif_4" = EXCLUDED."sumatif_4",
              "rata_rata_sumatif" = EXCLUDED."rata_rata_sumatif",
              "nilai_akhir_sumatif" = EXCLUDED."nilai_akhir_sumatif",
              "nilai_rapor_final" = EXCLUDED."nilai_rapor_final",
              "capaian_kompetensi" = COALESCE(NULLIF(EXCLUDED."capaian_kompetensi", ''), "NilaiSiswa"."capaian_kompetensi"),
              "updated_at" = NOW()
          `);
        }
        totalNilaiSynced = nilaiRows.length;

        // 7. Update status staging sheet secara atomik (pertahankan jejak rollbackHistory bila pernah di-rollback)
        const prevSyncLogs =
          sheet.sync_logs && typeof sheet.sync_logs === 'object'
            ? (sheet.sync_logs as Record<string, any>)
            : {};
        await tx.raporStagingSheet.update({
          where: { id: stagingId },
          data: {
            tahun_pelajaran_id: tpId,
            kelas_id: kelasId,
            status: 'SYNCED',
            last_synced_at: new Date(),
            sync_logs: {
              ...prevSyncLogs,
              totalNilaiSynced,
              totalRaporSynced,
              autoProvisionedCount,
              autoProvisionedUsersCount,
              autoProvisionedSiswaIds: autoProvisionedSiswaIds.slice(0, 200),
              unmappedStudents,
              unmappedSubjects: Array.from(unmappedSubjects),
              sumberNilaiRapor: activeSumberNilai,
              writeMode: 'BULK_UPSERT',
              syncedAt: new Date().toISOString(),
              durationMs: Date.now() - startTime,
            } as any,
          },
        });
      },
      { timeout: 60000, maxWait: 15000 }
    );

    const elapsedMs = Date.now() - startTime;
    appLogger.info(
      {
        stagingId,
        tenantId,
        totalNilaiSynced,
        totalRaporSynced,
        autoProvisionedCount,
        autoProvisionedUsersCount,
        elapsedMs,
        writeMode: 'BULK_UPSERT',
      },
      'Sinkronisasi Staging ke e-Rapor selesai secara atomik (Bulk ACID)'
    );

    // 8. Invalidate seluruh cache modul rapor, leger, siswa, & akun user terkait
    if (!options?.skipCacheInvalidation) {
      try {
        const cacheTasks: Promise<unknown>[] = [
          cacheInvalidationService.invalidateRaporCache(tenantId, kelasId || undefined),
        ];
        if (autoProvisionedCount > 0 || autoProvisionedUsersCount > 0) {
          cacheTasks.push(
            cacheInvalidationService.invalidateSiswaCache(tenantId),
            cacheInvalidationService.invalidateUserCache(tenantId)
          );
        }
        await Promise.allSettled(cacheTasks);
      } catch (err: any) {
        appLogger.warn({ err: err?.message }, 'Failed to invalidate rapor cache after staging sync');
      }
    }

    return {
      success: true,
      namaKelas: sheet.nama_kelas,
      totalNilaiSynced,
      totalRaporSynced,
      autoProvisionedCount,
      autoProvisionedUsersCount,
      unmappedStudents,
      unmappedSubjects: Array.from(unmappedSubjects),
      durationMs: elapsedMs,
    };
  }

  /**
   * ── BULK PRE-SYNC CHECK: AUDIT PEMETAAN MAPEL & KESIAPAN SLOT MULTI-ROMBEL ──
   * Mengevaluasi seluruh sheet terpilih sekaligus (batch query DB 1x) sebelum Bulk Sync dijalankan,
   * agar guru/admin dapat mendeteksi dan memetakan mapel yang belum cocok lebih awal.
   */
  static async checkPreSyncBatchReadiness(tenantId: string, stagingIds: string[]) {
    const uniqueIds = Array.from(new Set(stagingIds.map((id) => id.trim()).filter(Boolean)));
    const rawSheets = await prisma.raporStagingSheet.findMany({
      where: { tenant_id: tenantId, id: { in: uniqueIds } },
    });
    const sheetMap = new Map(rawSheets.map((s) => [s.id, s]));
    const orderedSheets = uniqueIds.map((id) => sheetMap.get(id)).filter((s): s is NonNullable<typeof s> => Boolean(s));

    const [mapelList, siswaList, allClasses, activeTp, sekolahInfo] = await Promise.all([
      prisma.mapel.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, nama_mapel: true, kode_mapel: true },
        orderBy: { nama_mapel: 'asc' },
      }),
      prisma.siswa.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, nama_siswa: true, nis: true, nisn: true, status: true },
      }),
      prisma.kelas.findMany({
        where: { tenant_id: tenantId },
        include: {
          Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
        },
      }),
      prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true },
      }),
      prisma.sekolah.findFirst({
        where: { tenant_id: tenantId },
        select: { jenjang: true, durasi_smk: true },
      }),
    ]);
    const activeStartYear = parseInt((activeTp?.tahun || '').split('/')[0].trim(), 10) || 0;
    const tingkatMax = RaporStagingService.resolveTingkatMax(sekolahInfo);

    const studentMatcher = RaporStagingService.buildStudentMatcher(siswaList);

    const tpCache = new Map<string, Awaited<ReturnType<typeof RaporStagingService.resolveTahunPelajaran>>>();
    const semCache = new Map<string, Awaited<ReturnType<typeof RaporStagingService.resolveSemester>>>();

    const sheets: Array<{
      stagingId: string;
      namaKelas: string;
      tahunPelajaranNama: string;
      semester: string;
      academicSlots: {
        tahunPelajaran: { raw: string; isReady: boolean; matchedName: string | null; id: string | null };
        semester: { raw: string; isReady: boolean; matchedName: string | null; id: string | null; reason: string | null };
        kelas: { raw: string; isReady: boolean; matchedName: string | null; id: string | null };
      };
      studentSummary: {
        totalInSheet: number;
        matchedCount: number;
        unmatchedCount: number;
        matched: Array<{
          nis: string;
          nama: string;
          nisn?: string;
          matchedBy: 'NIS' | 'NISN' | 'NAMA';
          masterNis: string | null;
          masterStatus: string | null;
        }>;
        unmatched: Array<{ nis: string; nama: string; nisn?: string }>;
      };
      subjectSlots: {
        totalInSheet: number;
        matchedCount: number;
        unmatchedCount: number;
        matched: Array<{ raw: string; matchedName: string; matchedId: string }>;
        unmatched: string[];
      };
      suggestedMapping: Record<string, string>;
      provisionTargetStatus: 'AKTIF' | 'LULUS' | 'TIDAK_AKTIF' | 'PINDAH';
      canSync: boolean;
      blockingReasons: string[];
    }> = [];

    for (const sheet of orderedSheets) {
      const tpKey = (sheet.tahun_pelajaran_nama || '').trim().toLowerCase();
      if (!tpCache.has(tpKey)) {
        tpCache.set(tpKey, await RaporStagingService.resolveTahunPelajaran(tenantId, sheet.tahun_pelajaran_nama));
      }
      const tp = tpCache.get(tpKey) || null;

      const semKey = `${tp?.id || 'NONE'}::${(sheet.semester || '').trim().toLowerCase()}`;
      if (!semCache.has(semKey)) {
        semCache.set(semKey, await RaporStagingService.resolveSemester(tenantId, tp?.id, sheet.semester));
      }
      const sem = semCache.get(semKey) || null;

      const kelasRawLower = (sheet.nama_kelas || '').trim().toLowerCase();
      const candidateClasses = allClasses.filter((c) => c.nama_kelas.trim().toLowerCase() === kelasRawLower);
      const konsentrasiHint = (sheet.metadata_json as any)?.konsentrasiKeahlian || sheet.jurusan_nama;
      const programHint = (sheet.metadata_json as any)?.programKeahlian;
      const matchedKelas = RaporStagingService.resolveKelasWithJurusan(
        candidateClasses,
        konsentrasiHint,
        programHint
      );

      // Evaluasi ringkas siswa (abaikan baris placeholder & sanitasi error rumus)
      const sumatifStudents = (sheet.sumatif_sheet_data as any[]) || [];
      const cpStudents = (sheet.cp_sheet_data as any[]) || [];
      const mergedStudents = new Map<string, { nis: string; nama: string; nisn: string }>();

      for (const s of sumatifStudents) {
        const nama = (s.nama || '').trim();
        if (RaporStagingService.isPlaceholderStudentName(nama)) continue;
        const nis = RaporStagingService.sanitizeIdentifier(s.nis);
        const nisn = RaporStagingService.sanitizeIdentifier(s.nisn);
        const key = (nis || nama).toLowerCase();
        if (key) mergedStudents.set(key, { nis, nama, nisn });
      }
      for (const c of cpStudents) {
        const nama = (c.nama || '').trim();
        if (RaporStagingService.isPlaceholderStudentName(nama)) continue;
        const nis = RaporStagingService.sanitizeIdentifier(c.nis);
        const nisn = RaporStagingService.sanitizeIdentifier(c.nisn);
        const key = (nis || nama).toLowerCase();
        if (key && !mergedStudents.has(key)) {
          mergedStudents.set(key, { nis, nama, nisn });
        }
      }

      const matchedStudentsList: Array<{
        nis: string;
        nama: string;
        nisn?: string;
        matchedBy: 'NIS' | 'NISN' | 'NAMA';
        masterNis: string | null;
        masterStatus: string | null;
      }> = [];
      const unmatchedStudentsList: Array<{ nis: string; nama: string; nisn?: string }> = [];
      for (const [, item] of mergedStudents) {
        const matchRes = studentMatcher.match(item);
        if (matchRes) {
          matchedStudentsList.push({
            nis: item.nis,
            nama: item.nama,
            nisn: item.nisn || undefined,
            matchedBy: matchRes.matchedBy,
            masterNis: matchRes.student.nis ?? null,
            masterStatus: matchRes.student.status ?? null,
          });
        } else {
          unmatchedStudentsList.push({ nis: item.nis, nama: item.nama, nisn: item.nisn || undefined });
        }
      }
      const matchedStudentCount = matchedStudentsList.length;
      const unmatchedStudentCount = unmatchedStudentsList.length;

      // Evaluasi mata pelajaran aktif
      const detectedSubjects = RaporStagingService.extractActiveSubjectsFromSheet(sheet);
      const matchedSubjects: Array<{ raw: string; matchedName: string; matchedId: string }> = [];
      const unmatchedSubjects: string[] = [];
      const suggestedMapping: Record<string, string> = {};

      for (const sub of detectedSubjects) {
        const matched = RaporStagingService.resolveMapelForClass(
          sub,
          mapelList,
          sheet.nama_kelas,
          RaporStagingService.getSheetJurusanCode(sheet)
        );
        if (matched) {
          matchedSubjects.push({ raw: sub, matchedName: matched.nama_mapel, matchedId: matched.id });
          suggestedMapping[sub] = matched.id;
        } else {
          unmatchedSubjects.push(sub);
        }
      }

      const semIsReady = Boolean(sem && tp && sem.tahun_pelajaran_id === tp.id);
      const canSync = Boolean(tp && semIsReady && matchedKelas);
      const blockingReasons: string[] = [];
      if (!tp) blockingReasons.push(`Tahun Pelajaran '${sheet.tahun_pelajaran_nama}' belum ada di master`);
      if (!semIsReady) blockingReasons.push(`Semester '${sheet.semester}' belum terdaftar pada ${tp?.tahun || sheet.tahun_pelajaran_nama}`);
      if (!matchedKelas) blockingReasons.push(`Kelas '${sheet.nama_kelas}' belum terdaftar di master`);

      const sheetStartYear = parseInt((sheet.tahun_pelajaran_nama || '').split('/')[0].trim(), 10) || 2024;
      const isPastAcademicYear = Boolean(
        tp && !tp.is_active && (activeStartYear === 0 || sheetStartYear < activeStartYear)
      );
      const sheetKelasTingkat = RaporStagingService.resolveKelasTingkatNumber(matchedKelas?.tingkat, sheet.nama_kelas);
      const provisionTargetStatus = RaporStagingService.resolveProvisionedSiswaStatus({
        isPastAcademicYear,
        isInactiveSemester: Boolean(sem && sem.is_active === false),
        startYear: sheetStartYear,
        activeStartYear,
        kelasTingkat: sheetKelasTingkat,
        tingkatMax,
      });

      sheets.push({
        stagingId: sheet.id,
        namaKelas: sheet.nama_kelas,
        tahunPelajaranNama: sheet.tahun_pelajaran_nama,
        semester: sheet.semester,
        academicSlots: {
          tahunPelajaran: { raw: sheet.tahun_pelajaran_nama, isReady: !!tp, matchedName: tp?.tahun || null, id: tp?.id || null },
          semester: {
            raw: sheet.semester,
            isReady: semIsReady,
            matchedName: sem?.nama_semester || null,
            id: sem?.id || null,
            reason: !tp
              ? `Tahun Pelajaran '${sheet.tahun_pelajaran_nama}' belum terdaftar`
              : !semIsReady
              ? `Slot Semester '${sheet.semester}' belum terdaftar pada Tahun Pelajaran ${tp.tahun}`
              : null,
          },
          kelas: {
            raw: sheet.nama_kelas,
            isReady: !!matchedKelas,
            matchedName: matchedKelas?.nama_kelas || null,
            id: matchedKelas?.id || null,
          },
        },
        studentSummary: {
          totalInSheet: mergedStudents.size,
          matchedCount: matchedStudentCount,
          unmatchedCount: unmatchedStudentCount,
          matched: matchedStudentsList,
          unmatched: unmatchedStudentsList,
        },
        subjectSlots: {
          totalInSheet: detectedSubjects.length,
          matchedCount: matchedSubjects.length,
          unmatchedCount: unmatchedSubjects.length,
          matched: matchedSubjects,
          unmatched: unmatchedSubjects,
        },
        suggestedMapping,
        provisionTargetStatus,
        canSync,
        blockingReasons,
      });
    }

    const readySheetsCount = sheets.filter((s) => s.canSync).length;
    const blockedSheetsCount = sheets.length - readySheetsCount;
    const totalUnmappedSubjects = sheets.reduce((sum, s) => sum + s.subjectSlots.unmatchedCount, 0);
    const totalUnmatchedStudents = sheets.reduce((sum, s) => sum + s.studentSummary.unmatchedCount, 0);

    return {
      totalSheets: sheets.length,
      readySheetsCount,
      blockedSheetsCount,
      totalUnmappedSubjects,
      totalUnmatchedStudents,
      allTenantSubjects: mapelList,
      sheets,
    };
  }

  /**
   * ── SINKRONISASI MASSAL MULTI-ROMBEL KE E-RAPOR ──
   * Menjalankan sinkronisasi banyak lembar staging secara terkontrol (concurrency = 2):
   * mengurutkan Ganjil -> Genap dan mencegah kelas yang sama pada TP yang sama berjalan paralel
   * agar auto-provision siswa & akun login bebas race condition, lalu menginvalidasi cache 1x di akhir.
   */
  static async syncStagingBatchToRapor(
    tenantId: string,
    stagingIds: string[],
    options?: {
      autoProvisionStudents?: boolean;
      sumberNilaiRapor?: 'FORMULA_SUMATIF' | 'MURNI_CP_MANUAL';
      customMapelMappings?: Record<string, Record<string, string>>;
    }
  ) {
    const startTime = Date.now();
    const uniqueIds = Array.from(new Set(stagingIds.map((id) => id.trim()).filter(Boolean)));

    const sheetMetas =
      uniqueIds.length > 0
        ? await prisma.raporStagingSheet.findMany({
            where: { tenant_id: tenantId, id: { in: uniqueIds } },
            select: { id: true, nama_kelas: true, tahun_pelajaran_nama: true, semester: true },
          })
        : [];
    const metaMap = new Map(sheetMetas.map((m) => [m.id, m]));

    const isGenapText = (sem?: string | null) => {
      const s = (sem || '').trim().toLowerCase();
      return s.includes('genap') || s === '2' || s.includes('semester 2') || s.includes('semester ii') || s === 'ii';
    };

    // Urutkan Ganjil sebelum Genap, lalu berdasarkan TP dan nama kelas
    const orderedIds = [...uniqueIds].sort((a, b) => {
      const ma = metaMap.get(a);
      const mb = metaMap.get(b);
      const semOrderA = isGenapText(ma?.semester) ? 1 : 0;
      const semOrderB = isGenapText(mb?.semester) ? 1 : 0;
      if (semOrderA !== semOrderB) return semOrderA - semOrderB;
      const tpCmp = (ma?.tahun_pelajaran_nama || '').localeCompare(mb?.tahun_pelajaran_nama || '');
      if (tpCmp !== 0) return tpCmp;
      return (ma?.nama_kelas || '').localeCompare(mb?.nama_kelas || '');
    });

    // Susun antrean ronde paralel maks 2 tanpa menjalankan kelas + TP yang sama di ronde yang sama
    const CONCURRENCY = 2;
    const rounds: string[][] = [];
    const pending = [...orderedIds];
    while (pending.length > 0) {
      const round: string[] = [];
      const roundClassKeys = new Set<string>();
      for (let i = 0; i < pending.length && round.length < CONCURRENCY; ) {
        const sid = pending[i];
        const meta = metaMap.get(sid);
        const classKey = meta
          ? `${meta.tahun_pelajaran_nama.trim().toLowerCase()}::${meta.nama_kelas.trim().toLowerCase()}`
          : sid;
        if (!roundClassKeys.has(classKey)) {
          round.push(sid);
          roundClassKeys.add(classKey);
          pending.splice(i, 1);
        } else {
          i++;
        }
      }
      if (round.length === 0 && pending.length > 0) {
        round.push(pending.shift()!);
      }
      rounds.push(round);
    }

    // Prefetch seluruh data referensi tenant 1x untuk memangkas puluhan round-trip query DB saat bulk sync
    const [
      allTp,
      allSemesters,
      allClasses,
      mapelList,
      sekolahInfo,
      sumberConfigs,
      siswaRoleTenant,
      siswaRoleFallback,
    ] = await Promise.all([
      prisma.tahunPelajaran.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, tahun: true, is_active: true },
      }),
      prisma.semester.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          nama_semester: true,
          tahun_pelajaran_id: true,
          is_active: true,
          TahunPelajaran: { select: { id: true, tahun: true } },
        },
      }),
      prisma.kelas.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          nama_kelas: true,
          tingkat: true,
          Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
        },
      }),
      prisma.mapel.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, nama_mapel: true, kode_mapel: true },
      }),
      prisma.sekolah.findFirst({
        where: { tenant_id: tenantId },
        select: { jenjang: true, durasi_smk: true },
      }),
      prisma.config.findMany({
        where: { tenant_id: tenantId, key: { startsWith: 'RAPOR_SUMBER_NILAI' } },
        select: { key: true, value: true },
      }),
      prisma.role.findFirst({
        where: { tenant_id: tenantId, name: 'SISWA' },
        select: { id: true },
      }),
      prisma.role.findFirst({
        where: { name: 'SISWA' },
        select: { id: true },
      }),
    ]);

    const tpSumberConfigsMap = new Map<string, string>();
    let globalSumberCfg: { value: string } | null = null;
    for (const cfg of sumberConfigs) {
      if (cfg.key === 'RAPOR_SUMBER_NILAI') {
        globalSumberCfg = { value: cfg.value };
      } else if (cfg.key.startsWith('RAPOR_SUMBER_NILAI_')) {
        tpSumberConfigsMap.set(cfg.key.slice('RAPOR_SUMBER_NILAI_'.length), cfg.value);
      }
    }

    const prefetchedContext: BatchSyncPrefetchedContext = {
      allTp,
      allSemesters,
      allClasses,
      mapelList,
      activeTp: allTp.find((tp) => tp.is_active) || null,
      sekolahInfo,
      globalSumberCfg,
      tpSumberConfigsMap,
      siswaRole: siswaRoleTenant || siswaRoleFallback || null,
    };

    const results: Array<{
      id: string;
      namaKelas: string;
      totalNilaiSynced: number;
      totalRaporSynced: number;
      autoProvisionedCount: number;
      autoProvisionedUsersCount: number;
      unmappedSubjects: string[];
      unmappedStudents: string[];
    }> = [];
    const errors: Array<{ id: string; error: string }> = [];

    for (const round of rounds) {
      await Promise.all(
        round.map(async (id) => {
          try {
            const res = await RaporStagingService.syncStagingToRapor(tenantId, id, {
              autoProvisionStudents: options?.autoProvisionStudents,
              sumberNilaiRapor: options?.sumberNilaiRapor,
              customMapelMapping: options?.customMapelMappings?.[id] || undefined,
              skipCacheInvalidation: true,
              prefetchedContext,
            });
            results.push({
              id,
              namaKelas: res.namaKelas,
              totalNilaiSynced: res.totalNilaiSynced,
              totalRaporSynced: res.totalRaporSynced,
              autoProvisionedCount: res.autoProvisionedCount,
              autoProvisionedUsersCount: res.autoProvisionedUsersCount,
              unmappedSubjects: res.unmappedSubjects || [],
              unmappedStudents: res.unmappedStudents || [],
            });
          } catch (err: any) {
            appLogger.error({ err, stagingId: id, tenantId }, 'Gagal menyinkronkan salah satu sheet pada syncBatch');
            errors.push({
              id,
              error: err?.message || 'Gagal menyinkronkan lembar staging',
            });
          }
        })
      );
    }

    const totalNilaiSynced = results.reduce((sum, r) => sum + r.totalNilaiSynced, 0);
    const totalRaporSynced = results.reduce((sum, r) => sum + r.totalRaporSynced, 0);
    const autoProvisionedCount = results.reduce((sum, r) => sum + r.autoProvisionedCount, 0);
    const autoProvisionedUsersCount = results.reduce((sum, r) => sum + r.autoProvisionedUsersCount, 0);

    if (results.length > 0) {
      try {
        const cacheTasks: Promise<unknown>[] = [cacheInvalidationService.invalidateRaporCache(tenantId)];
        if (autoProvisionedCount > 0 || autoProvisionedUsersCount > 0) {
          cacheTasks.push(
            cacheInvalidationService.invalidateSiswaCache(tenantId),
            cacheInvalidationService.invalidateUserCache(tenantId)
          );
        }
        await Promise.allSettled(cacheTasks);
      } catch (err: any) {
        appLogger.warn({ err: err?.message }, 'Failed to invalidate rapor cache after batch staging sync');
      }
    }
    const unmappedBySheet = results
      .filter((r) => r.unmappedSubjects.length > 0)
      .map((r) => ({ id: r.id, namaKelas: r.namaKelas, unmappedSubjects: r.unmappedSubjects }));
    const totalUnmappedSubjects = unmappedBySheet.reduce((sum, s) => sum + s.unmappedSubjects.length, 0);
    const unmappedStudentsBySheet = results
      .filter((r) => r.unmappedStudents.length > 0)
      .map((r) => ({ id: r.id, namaKelas: r.namaKelas, unmappedStudents: r.unmappedStudents }));
    const totalUnmappedStudents = unmappedStudentsBySheet.reduce((sum, s) => sum + s.unmappedStudents.length, 0);

    return {
      success: errors.length === 0,
      syncedCount: results.length,
      failedCount: errors.length,
      totalNilaiSynced,
      totalRaporSynced,
      autoProvisionedCount,
      autoProvisionedUsersCount,
      totalUnmappedSubjects,
      unmappedBySheet,
      totalUnmappedStudents,
      unmappedStudentsBySheet,
      results,
      errors,
      durationMs: Date.now() - startTime,
    };
  }

  /**
   * ── REPAIR NILAI SALAH MAPEL (mis. DDPK TAV yang terlanjur masuk ke DDPK TOI) ──
   * Membandingkan hasil pemetaan LAMA (hanya nama kelas) dengan pemetaan BARU (divalidasi Sheet Setting).
   * Untuk mapel yang berbeda, nilai siswa rombel tersebut dipindah ke mapel yang benar.
   * Bila siswa sudah punya nilai di mapel benar (mis. setelah sync ulang), baris lama cukup dihapus.
   * `apply=false` hanya pratinjau (dry-run), tidak mengubah data.
   */
  static async repairMisplacedMapelFromStaging(tenantId: string, stagingIds: string[], apply: boolean) {
    const uniqueIds = Array.from(new Set(stagingIds.map((id) => id.trim()).filter(Boolean)));
    const sheets = await prisma.raporStagingSheet.findMany({
      where: { tenant_id: tenantId, id: { in: uniqueIds } },
    });
    const mapelList = await prisma.mapel.findMany({
      where: { tenant_id: tenantId },
      select: { id: true, nama_mapel: true, kode_mapel: true },
    });
    const mapelById = new Map(mapelList.map((m) => [m.id, m]));

    const report: Array<{
      stagingId: string;
      namaKelas: string;
      tahunPelajaran: string;
      semester: string;
      status: 'OK' | 'SKIPPED';
      reason?: string;
      repairs: Array<{
        subjectRaw: string;
        fromMapel: string;
        toMapel: string;
        rowsToMove: number;
        rowsToDeleteDuplicate: number;
      }>;
    }> = [];

    for (const sheet of sheets) {
      const entry: (typeof report)[number] = {
        stagingId: sheet.id,
        namaKelas: sheet.nama_kelas,
        tahunPelajaran: sheet.tahun_pelajaran_nama,
        semester: sheet.semester,
        status: 'OK',
        repairs: [],
      };
      report.push(entry);

      const tp = await RaporStagingService.resolveTahunPelajaran(tenantId, sheet.tahun_pelajaran_nama);
      const sem = await RaporStagingService.resolveSemester(tenantId, tp?.id, sheet.semester);
      if (!tp || !sem) {
        entry.status = 'SKIPPED';
        entry.reason = 'Tahun Pelajaran / Semester belum terdaftar';
        continue;
      }

      const jurusanCode = RaporStagingService.getSheetJurusanCode(sheet);
      if (!jurusanCode) {
        entry.status = 'SKIPPED';
        entry.reason = 'Sheet Setting tidak memuat konsentrasi keahlian, tidak ada yang bisa divalidasi';
        continue;
      }

      let kelasId = sheet.kelas_id || null;
      if (!kelasId) {
        const candidates = await prisma.kelas.findMany({
          where: { tenant_id: tenantId, nama_kelas: { equals: sheet.nama_kelas, mode: 'insensitive' } },
          include: { Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } } },
        });
        const meta = (sheet.metadata_json || {}) as any;
        kelasId =
          RaporStagingService.resolveKelasWithJurusan(candidates, meta.konsentrasiKeahlian || sheet.jurusan_nama, meta.programKeahlian)
            ?.id || null;
      }
      if (!kelasId) {
        entry.status = 'SKIPPED';
        entry.reason = 'Kelas belum terpetakan di master';
        continue;
      }

      const akademik = await prisma.siswaAkademik.findMany({
        where: { kelas_id: kelasId, tahun_pelajaran_id: tp.id, semester_id: sem.id },
        select: { siswa_id: true },
      });
      const siswaIds = Array.from(new Set(akademik.map((a) => a.siswa_id)));
      if (siswaIds.length === 0) {
        entry.status = 'SKIPPED';
        entry.reason = 'Tidak ada siswa terdaftar di rombel pada periode ini';
        continue;
      }

      const subjects = RaporStagingService.extractActiveSubjectsFromSheet(sheet);
      const handledPairs = new Set<string>();

      for (const sub of subjects) {
        const oldMatch = RaporStagingService.resolveMapelForClass(sub, mapelList, sheet.nama_kelas);
        const newMatch = RaporStagingService.resolveMapelForClass(sub, mapelList, sheet.nama_kelas, jurusanCode);
        if (!oldMatch || !newMatch || oldMatch.id === newMatch.id) continue;
        const pairKey = `${oldMatch.id}->${newMatch.id}`;
        if (handledPairs.has(pairKey)) continue;
        handledPairs.add(pairKey);

        const [oldRows, newRows] = await Promise.all([
          prisma.nilaiSiswa.findMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: tp.id,
              semester_id: sem.id,
              mapel_id: oldMatch.id,
              siswa_id: { in: siswaIds },
            },
            select: { id: true, siswa_id: true },
          }),
          prisma.nilaiSiswa.findMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: tp.id,
              semester_id: sem.id,
              mapel_id: newMatch.id,
              siswa_id: { in: siswaIds },
            },
            select: { siswa_id: true },
          }),
        ]);
        if (oldRows.length === 0) continue;

        const hasNew = new Set(newRows.map((r) => r.siswa_id));
        const toMove = oldRows.filter((r) => !hasNew.has(r.siswa_id));
        const toDelete = oldRows.filter((r) => hasNew.has(r.siswa_id));

        entry.repairs.push({
          subjectRaw: sub,
          fromMapel: mapelById.get(oldMatch.id)?.nama_mapel || oldMatch.nama_mapel,
          toMapel: mapelById.get(newMatch.id)?.nama_mapel || newMatch.nama_mapel,
          rowsToMove: toMove.length,
          rowsToDeleteDuplicate: toDelete.length,
        });

        if (apply) {
          await prisma.$transaction(async (tx) => {
            if (toMove.length > 0) {
              await tx.nilaiSiswa.updateMany({
                where: { id: { in: toMove.map((r) => r.id) } },
                data: { mapel_id: newMatch.id },
              });
            }
            if (toDelete.length > 0) {
              await tx.nilaiSiswa.deleteMany({ where: { id: { in: toDelete.map((r) => r.id) } } });
            }
          });
        }
      }
    }

    const totalMoved = report.reduce((s, r) => s + r.repairs.reduce((a, x) => a + x.rowsToMove, 0), 0);
    const totalDeleted = report.reduce((s, r) => s + r.repairs.reduce((a, x) => a + x.rowsToDeleteDuplicate, 0), 0);

    if (apply && (totalMoved > 0 || totalDeleted > 0)) {
      try {
        await cacheInvalidationService.invalidateRaporCache(tenantId);
      } catch (err: any) {
        appLogger.warn({ err: err?.message }, 'Failed to invalidate rapor cache after mapel repair');
      }
    }

    return { applied: apply, totalMoved, totalDeleted, sheets: report };
  }

  /**
   * ── ROLLBACK HASIL SYNC STAGING KE E-RAPOR (DRY-RUN & EKSEKUSI ATOMIK) ──
   * Mengembalikan status RaporStagingSheet menjadi 'READY' (Siap Sinkron), menghapus NilaiSiswa, RaporSiswa,
   * & SiswaAkademik khusus pada (kelas_id, tahun_pelajaran_id, semester_id) rombel terpilih,
   * membersihkan siswa auto-provision yatim, & mencatat jejak permanen ke sync_logs + ActivityLog.
   */
  static async rollbackStagingSync(
    tenantId: string,
    stagingIds: string[],
    options?: {
      apply?: boolean;
      deleteOrphanStudents?: boolean;
      actor?: { userId?: string | null; userName?: string | null };
    }
  ) {
    const apply = Boolean(options?.apply);
    const deleteOrphanStudents = options?.deleteOrphanStudents !== false;
    const uniqueIds = Array.from(new Set(stagingIds.map((id) => id.trim()).filter(Boolean)));

    const sheets = await prisma.raporStagingSheet.findMany({
      where: { tenant_id: tenantId, id: { in: uniqueIds } },
    });
    const sheetMap = new Map(sheets.map((s) => [s.id, s]));
    const orderedSheets = uniqueIds
      .map((id) => sheetMap.get(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));

    const allClasses = await prisma.kelas.findMany({
      where: { tenant_id: tenantId },
      include: {
        Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
      },
    });

    const tpCache = new Map<string, Awaited<ReturnType<typeof RaporStagingService.resolveTahunPelajaran>>>();
    const semCache = new Map<string, Awaited<ReturnType<typeof RaporStagingService.resolveSemester>>>();

    const allSaIdSet = new Set<string>();
    const allRaporIdSet = new Set<string>();
    const allNilaiIdSet = new Set<string>();
    const allAffectedSiswaIds = new Set<string>();
    const validStagingIds: string[] = [];
    const validSheetPayloads: Array<{
      stagingId: string;
      prevSyncLogs: any;
      nilaiCount: number;
      raporCount: number;
      siswaAkademikCount: number;
    }> = [];

    const sheetReports: Array<{
      stagingId: string;
      namaKelas: string;
      tahunPelajaran: string;
      semester: string;
      status: 'OK' | 'SKIPPED';
      reason?: string;
      nilaiCount: number;
      raporCount: number;
      siswaAkademikCount: number;
    }> = [];

    for (const sheet of orderedSheets) {
      const tpKey = (sheet.tahun_pelajaran_nama || '').trim().toLowerCase();
      if (!tpCache.has(tpKey)) {
        tpCache.set(tpKey, await RaporStagingService.resolveTahunPelajaran(tenantId, sheet.tahun_pelajaran_nama));
      }
      const tp = tpCache.get(tpKey) || null;

      const semKey = `${tp?.id || 'NONE'}::${(sheet.semester || '').trim().toLowerCase()}`;
      if (!semCache.has(semKey)) {
        semCache.set(semKey, await RaporStagingService.resolveSemester(tenantId, tp?.id, sheet.semester));
      }
      const sem = semCache.get(semKey) || null;

      let kelasId = sheet.kelas_id || null;
      if (!kelasId) {
        const kelasRawLower = (sheet.nama_kelas || '').trim().toLowerCase();
        const candidateClasses = allClasses.filter((c) => c.nama_kelas.trim().toLowerCase() === kelasRawLower);
        const meta = (sheet.metadata_json || {}) as any;
        kelasId =
          RaporStagingService.resolveKelasWithJurusan(
            candidateClasses,
            meta.konsentrasiKeahlian || sheet.jurusan_nama,
            meta.programKeahlian
          )?.id || null;
      }

      if (!tp || !sem || !kelasId) {
        sheetReports.push({
          stagingId: sheet.id,
          namaKelas: sheet.nama_kelas,
          tahunPelajaran: sheet.tahun_pelajaran_nama,
          semester: sheet.semester,
          status: 'SKIPPED',
          reason: !tp
            ? 'Tahun Pelajaran tidak ditemukan'
            : !sem
            ? 'Semester tidak ditemukan'
            : 'Kelas belum terpetakan di master',
          nilaiCount: 0,
          raporCount: 0,
          siswaAkademikCount: 0,
        });
        continue;
      }

      const [saRows, raporRows] = await Promise.all([
        prisma.siswaAkademik.findMany({
          where: { kelas_id: kelasId, tahun_pelajaran_id: tp.id, semester_id: sem.id },
          select: { id: true, siswa_id: true },
        }),
        prisma.raporSiswa.findMany({
          where: { tenant_id: tenantId, kelas_id: kelasId, tahun_pelajaran_id: tp.id, semester_id: sem.id },
          select: { id: true, siswa_id: true },
        }),
      ]);

      const saIds = saRows.map((r) => r.id);
      const raporIds = raporRows.map((r) => r.id);
      const siswaIdsInScope = Array.from(
        new Set([...saRows.map((r) => r.siswa_id), ...raporRows.map((r) => r.siswa_id)].filter(Boolean))
      );

      let nilaiIds: string[] = [];
      if (saIds.length > 0 || siswaIdsInScope.length > 0) {
        const nilaiOr: Array<Record<string, any>> = [];
        if (saIds.length > 0) nilaiOr.push({ siswa_akademik_id: { in: saIds } });
        if (siswaIdsInScope.length > 0) nilaiOr.push({ siswa_id: { in: siswaIdsInScope } });

        const nilaiRows = await prisma.nilaiSiswa.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: tp.id,
            semester_id: sem.id,
            OR: nilaiOr,
          },
          select: { id: true },
        });
        nilaiIds = nilaiRows.map((n) => n.id);
      }

      saIds.forEach((id) => allSaIdSet.add(id));
      raporIds.forEach((id) => allRaporIdSet.add(id));
      nilaiIds.forEach((id) => allNilaiIdSet.add(id));
      siswaIdsInScope.forEach((sid) => allAffectedSiswaIds.add(sid));
      validStagingIds.push(sheet.id);
      validSheetPayloads.push({
        stagingId: sheet.id,
        prevSyncLogs: sheet.sync_logs,
        nilaiCount: nilaiIds.length,
        raporCount: raporIds.length,
        siswaAkademikCount: saIds.length,
      });

      sheetReports.push({
        stagingId: sheet.id,
        namaKelas: sheet.nama_kelas,
        tahunPelajaran: sheet.tahun_pelajaran_nama,
        semester: sheet.semester,
        status: 'OK',
        nilaiCount: nilaiIds.length,
        raporCount: raporIds.length,
        siswaAkademikCount: saIds.length,
      });
    }

    const allSaIds = Array.from(allSaIdSet);
    const allRaporIds = Array.from(allRaporIdSet);
    const allNilaiIds = Array.from(allNilaiIdSet);

    // Identifikasi siswa auto-provision yatim (wajib non-aktif, kelas_id=null, belum pernah login, & 0 relasi lain)
    let orphanStudents: Array<{ id: string; nama_siswa: string; nis: string; status: string; user_id: string | null }> = [];
    if (deleteOrphanStudents && allAffectedSiswaIds.size > 0) {
      const QUERY_CHUNK = 500;
      const affectedIds = Array.from(allAffectedSiswaIds);
      const candidates: Array<{ id: string; nama_siswa: string; nis: string; status: string; user_id: string | null }> = [];

      for (let i = 0; i < affectedIds.length; i += QUERY_CHUNK) {
        const chunkIds = affectedIds.slice(i, i + QUERY_CHUNK);
        const batchCandidates = await prisma.siswa.findMany({
          where: {
            tenant_id: tenantId,
            id: { in: chunkIds },
            status: { in: ['TIDAK_AKTIF', 'LULUS', 'PINDAH'] },
            kelas_id: null,
            OR: [{ user_id: null }, { User: { last_login: null } }],
          },
          select: { id: true, nama_siswa: true, nis: true, status: true, user_id: true },
        });
        candidates.push(...batchCandidates);
      }

      if (candidates.length > 0) {
        const candidateIds = candidates.map((c) => c.id);
        const protectedIds = new Set<string>();

        for (let i = 0; i < candidateIds.length; i += QUERY_CHUNK) {
          const idChunk = candidateIds.slice(i, i + QUERY_CHUNK);
          const [
            saCheckRows,
            raporCheckRows,
            nilaiCheckRows,
            absenRows,
            gerbangRows,
            pelanggaranRows,
            eskulRows,
            p5Rows,
            kelulusanRows,
            tracerRows,
            lamaranRows,
            pklRows,
          ] = await Promise.all([
            prisma.siswaAkademik.findMany({
              where: { siswa_id: { in: idChunk } },
              select: { id: true, siswa_id: true },
            }),
            prisma.raporSiswa.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { id: true, siswa_id: true },
            }),
            prisma.nilaiSiswa.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { id: true, siswa_id: true },
            }),
            prisma.absenSiswa.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { siswa_id: true },
              distinct: ['siswa_id'],
            }),
            prisma.absenGerbangSiswa.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { siswa_id: true },
              distinct: ['siswa_id'],
            }),
            prisma.pelanggaranSiswa.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { siswa_id: true },
              distinct: ['siswa_id'],
            }),
            prisma.nilaiEskul.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { siswa_id: true },
              distinct: ['siswa_id'],
            }),
            prisma.p5NilaiSiswa.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { siswa_id: true },
              distinct: ['siswa_id'],
            }),
            prisma.kelulusanSiswa.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { siswa_id: true },
              distinct: ['siswa_id'],
            }),
            prisma.hubinTracerStudy.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { siswa_id: true },
            }),
            prisma.hubinLamaran.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { siswa_id: true },
              distinct: ['siswa_id'],
            }),
            prisma.siswaPkl.findMany({
              where: { tenant_id: tenantId, siswa_id: { in: idChunk } },
              select: { siswa_id: true },
              distinct: ['siswa_id'],
            }),
          ]);

          saCheckRows.forEach((r) => {
            if (!allSaIdSet.has(r.id) && r.siswa_id) protectedIds.add(r.siswa_id);
          });
          raporCheckRows.forEach((r) => {
            if (!allRaporIdSet.has(r.id) && r.siswa_id) protectedIds.add(r.siswa_id);
          });
          nilaiCheckRows.forEach((r) => {
            if (!allNilaiIdSet.has(r.id) && r.siswa_id) protectedIds.add(r.siswa_id);
          });

          [
            absenRows,
            gerbangRows,
            pelanggaranRows,
            eskulRows,
            p5Rows,
            kelulusanRows,
            tracerRows,
            lamaranRows,
            pklRows,
          ].forEach((rows) => {
            rows.forEach((r) => {
              if (r.siswa_id) protectedIds.add(r.siswa_id);
            });
          });
        }

        orphanStudents = candidates.filter((c) => !protectedIds.has(c.id));
      }
    }

    let deletedOrphanStudentsCount = 0;

    if (apply && validStagingIds.length > 0) {
      const CHUNK_SIZE = 500;
      await prisma.$transaction(
        async (tx) => {
          for (let i = 0; i < allNilaiIds.length; i += CHUNK_SIZE) {
            await tx.nilaiSiswa.deleteMany({
              where: { tenant_id: tenantId, id: { in: allNilaiIds.slice(i, i + CHUNK_SIZE) } },
            });
          }
          for (let i = 0; i < allRaporIds.length; i += CHUNK_SIZE) {
            await tx.raporSiswa.deleteMany({
              where: { tenant_id: tenantId, id: { in: allRaporIds.slice(i, i + CHUNK_SIZE) } },
            });
          }
          for (let i = 0; i < allSaIds.length; i += CHUNK_SIZE) {
            await tx.siswaAkademik.deleteMany({
              where: { id: { in: allSaIds.slice(i, i + CHUNK_SIZE) } },
            });
          }
          const rolledBackAt = new Date().toISOString();
          const rolledBackBy = options?.actor?.userName || null;
          for (const vp of validSheetPayloads) {
            const prevLogs =
              vp.prevSyncLogs && typeof vp.prevSyncLogs === 'object'
                ? (vp.prevSyncLogs as Record<string, any>)
                : {};
            const prevHistory = Array.isArray(prevLogs.rollbackHistory) ? prevLogs.rollbackHistory : [];
            const nextEntry = {
              rolledBackAt,
              rolledBackBy,
              nilaiCount: vp.nilaiCount,
              raporCount: vp.raporCount,
              siswaAkademikCount: vp.siswaAkademikCount,
            };
            await tx.raporStagingSheet.update({
              where: { id: vp.stagingId },
              data: {
                status: 'READY',
                last_synced_at: null,
                sync_logs: {
                  ...prevLogs,
                  rolledBackAt,
                  rolledBackBy,
                  lastRollbackSummary: {
                    nilaiCount: vp.nilaiCount,
                    raporCount: vp.raporCount,
                    siswaAkademikCount: vp.siswaAkademikCount,
                  },
                  rollbackHistory: [nextEntry, ...prevHistory].slice(0, 10),
                } as any,
              },
            });
          }
        },
        { timeout: 60000, maxWait: 15000 }
      );

      // Hapus siswa auto-provision yatim (+ akun User yatim yang belum pernah login) di luar transaksi utama
      if (deleteOrphanStudents && orphanStudents.length > 0) {
        const orphanIds = orphanStudents.map((o) => o.id);
        const orphanUserIds = orphanStudents
          .map((o) => o.user_id)
          .filter((uid): uid is string => Boolean(uid));
        try {
          const delRes = await prisma.siswa.deleteMany({
            where: { tenant_id: tenantId, id: { in: orphanIds } },
          });
          deletedOrphanStudentsCount = delRes.count;
        } catch {
          for (const oid of orphanIds) {
            try {
              const res = await prisma.siswa.deleteMany({
                where: { tenant_id: tenantId, id: oid },
              });
              deletedOrphanStudentsCount += res.count;
            } catch {
              // Pertahankan siswa bila masih dirujuk modul lain
            }
          }
        }

        if (orphanUserIds.length > 0) {
          try {
            await prisma.user.deleteMany({
              where: {
                tenant_id: tenantId,
                id: { in: orphanUserIds },
                last_login: null,
                Siswa: { is: null },
              },
            });
          } catch {
            for (const uid of orphanUserIds) {
              try {
                await prisma.user.deleteMany({
                  where: {
                    tenant_id: tenantId,
                    id: uid,
                    last_login: null,
                    Siswa: { is: null },
                  },
                });
              } catch {
                // Pertahankan user bila masih dirujuk log/dokumen lain
              }
            }
          }
        }
      }

      try {
        await activityLogService.logEvent({
          event_type: 'ACADEMIC_RAPOR_STAGING_ROLLBACK',
          tenant_id: tenantId,
          user_id: options?.actor?.userId ?? null,
          entity: 'RaporStagingSheet',
          entity_id: validStagingIds[0] || 'BATCH',
          metadata: {
            actor_name: options?.actor?.userName || null,
            rolled_back_sheets_count: validStagingIds.length,
            total_nilai_deleted: allNilaiIds.length,
            total_rapor_deleted: allRaporIds.length,
            total_siswa_akademik_deleted: allSaIds.length,
            deleted_orphan_students_count: deletedOrphanStudentsCount,
            orphan_students: orphanStudents.slice(0, 50).map((o) => ({
              id: o.id,
              nama: o.nama_siswa,
              nis: o.nis,
              status: o.status,
            })),
            sheets: sheetReports
              .filter((s) => s.status === 'OK')
              .map((s) => ({
                staging_id: s.stagingId,
                nama_kelas: s.namaKelas,
                tahun_pelajaran: s.tahunPelajaran,
                semester: s.semester,
                nilai: s.nilaiCount,
                rapor: s.raporCount,
                siswa_akademik: s.siswaAkademikCount,
              })),
          },
        });
      } catch (err: any) {
        appLogger.warn({ err: err?.message }, 'Failed to write ActivityLog for staging rollback');
      }

      try {
        await cacheInvalidationService.invalidateRaporCache(tenantId);
        await cacheInvalidationService.invalidateAcademicCache(tenantId);
      } catch (err: any) {
        appLogger.warn({ err: err?.message }, 'Failed to invalidate cache after staging rollback');
      }
    }

    return {
      apply,
      rolledBackSheetsCount: validStagingIds.length,
      skippedSheetsCount: sheetReports.filter((s) => s.status === 'SKIPPED').length,
      totalNilai: allNilaiIds.length,
      totalRapor: allRaporIds.length,
      totalSiswaAkademik: allSaIds.length,
      totalOrphanStudents: orphanStudents.length,
      deletedOrphanStudentsCount,
      orphanStudents: orphanStudents.map((o) => ({
        id: o.id,
        nama: o.nama_siswa,
        nis: o.nis,
        status: o.status,
      })),
      sheets: sheetReports,
    };
  }

  /**
   * Menghapus rekaman staging
   */
  static async deleteStagedSheet(tenantId: string, id: string) {
    return await prisma.raporStagingSheet.deleteMany({
      where: { id, tenant_id: tenantId },
    });
  }

  static async deleteStagedSheetsBulk(tenantId: string, ids: string[]) {
    return await prisma.raporStagingSheet.deleteMany({
      where: {
        id: { in: ids },
        tenant_id: tenantId,
      },
    });
  }

  // ── Helper Pembersihan String Guru untuk Pencocokan Akurat ──
  private static cleanTeacherNip(nip?: string | null): string {
    if (!nip) return '';
    return nip.replace(/\D/g, '');
  }

  private static cleanTeacherName(name?: string | null): string {
    if (!name) return '';
    return name
      .toLowerCase()
      .replace(
        /\b(s\.pd\.?|s\.kom\.?|s\.e\.?|s\.t\.?|s\.si\.?|s\.sos\.?|s\.ip\.?|s\.h\.?|s\.ag\.?|m\.pd\.?|m\.kom\.?|m\.m\.?|m\.t\.?|m\.si\.?|m\.ag\.?|a\.md\.?|a\.md\.t\.?|dra\.?|drs\.?|ir\.?|dr\.?|h\.?|hj\.?)\b/gi,
        ''
      )
      .replace(/\bdemo\b/gi, '')
      .replace(/[^a-z0-9\s]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Pindai dan Pratinjau Backfill Data Master Rapor dari sheet MASTER Google Sheet
   */
  static async previewMasterBackfill(tenantId: string, sheetUrl: string): Promise<MasterBackfillPreviewResult> {
    const parsed: MasterReferenceData = await GoogleSheetRaporParserService.fetchMasterSheetData(sheetUrl);

    // 1. Ambil data master yang ada di database tenant
    const [allTp, allGurus, allClasses, walasPositions, existingConfigs] = await Promise.all([
      prisma.tahunPelajaran.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, tahun: true, is_active: true },
        orderBy: { tahun: 'desc' },
      }),
      prisma.guru.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, nama_guru: true, nip: true, user_id: true },
      }),
      prisma.kelas.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          nama_kelas: true,
          tingkat: true,
          Jurusan: {
            select: { id: true, nama: true, kode: true, singkatan: true },
          },
        },
        orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
      }),
      prisma.organizationalPosition.findMany({
        where: {
          OR: [
            { tenant_id: tenantId, code: 'WALIKELAS' },
            { tenant_id: 'system', code: 'WALIKELAS' },
            { name: { contains: 'Wali', mode: 'insensitive' }, tenant_id: tenantId },
          ],
        },
        select: { id: true },
      }),
      prisma.config.findMany({
        where: {
          tenant_id: tenantId,
          key: { startsWith: 'RAPOR_KEPSEK_NAMA_' },
        },
        select: { key: true },
      }),
    ]);

    const walasPosIds = walasPositions.map((p) => p.id);
    let walasCounts: Array<{ tahun_pelajaran_id: string; _count: { id: number } }> = [];
    if (walasPosIds.length > 0) {
      walasCounts = (await prisma.organizationalAssignment.groupBy({
        by: ['tahun_pelajaran_id'],
        where: {
          tenant_id: tenantId,
          position_id: { in: walasPosIds },
          is_active: true,
        },
        _count: { id: true },
      })) as any;
    }

    const walasCountMap = new Map(walasCounts.map((w) => [w.tahun_pelajaran_id, w._count.id]));
    const configTpSet = new Set(existingConfigs.map((c) => c.key.replace('RAPOR_KEPSEK_NAMA_', '')));

    // Ambil seluruh penugasan wali kelas eksisting di database untuk validasi & pembanding visual
    const existingAssignments = walasPosIds.length > 0
      ? await prisma.organizationalAssignment.findMany({
          where: {
            tenant_id: tenantId,
            position_id: { in: walasPosIds },
            is_active: true,
            kelas_id: { not: null },
          },
          select: {
            id: true,
            kelas_id: true,
            tahun_pelajaran_id: true,
            user_id: true,
            User: {
              select: {
                Guru: {
                  select: { nama_guru: true, nip: true },
                },
              },
            },
          },
        })
      : [];

    const existingWalasAssignments = existingAssignments
      .filter((a) => a.kelas_id)
      .map((a) => ({
        kelasId: a.kelas_id as string,
        tahunPelajaranId: a.tahun_pelajaran_id,
        userId: a.user_id,
        guruNama: a.User?.Guru?.nama_guru || 'Guru Terdaftar',
        guruNip: a.User?.Guru?.nip || null,
      }));

    // 2. Cocokkan Tahun Pelajaran
    const matchedTp = await this.resolveTahunPelajaran(tenantId, parsed.tahunPelajaran);

    // 3. Cocokkan Wali Kelas & Kelas
    let readyCount = 0;
    let guruNotFoundCount = 0;
    let kelasNotFoundCount = 0;

    const previewWalas: BackfillWalasPreviewItem[] = parsed.walasPloting.map((row) => {
      // a. Match Kelas dengan Resolver Cerdas Berbasis Jurusan / Konsentrasi Keahlian
      const cKelas = row.kelasNama.replace(/[\s\-_]+/g, '').toLowerCase();
      const candidateClasses = allClasses.filter(
        (k) => k.nama_kelas.replace(/[\s\-_]+/g, '').toLowerCase() === cKelas
      );

      let matchedKelas: (typeof allClasses)[0] | null = null;

      if (candidateClasses.length > 0) {
        matchedKelas = this.resolveKelasWithJurusan(
          candidateClasses,
          row.konsentrasiKeahlian,
          row.programKeahlian
        );
      } else {
        // Alias Match untuk jurusan SMK populer (tjkt <-> tkj, tm <-> tp, to <-> tkr/tsm, pht <-> ph/htl, kul <-> kln/tbg, akl <-> ak)
        const aliasMap: Record<string, string[]> = {
          tjkt: ['tkj', 'tjkt'],
          tkj: ['tjkt', 'tkj'],
          tm: ['tp', 'tm'],
          tp: ['tm', 'tp'],
          to: ['tkr', 'tsm', 'to'],
          pht: ['ph', 'htl', 'pht'],
          ph: ['pht', 'htl', 'ph'],
          htl: ['pht', 'ph', 'htl'],
          kul: ['kln', 'tbg', 'kul'],
          kln: ['kul', 'tbg', 'kln'],
          tbg: ['kul', 'kln', 'tbg'],
          akl: ['ak', 'akl'],
          ak: ['akl', 'ak'],
        };
        for (const [key, aliases] of Object.entries(aliasMap)) {
          if (cKelas.includes(key)) {
            for (const alias of aliases) {
              const replaced = cKelas.replace(key, alias);
              const aliasCandidates = allClasses.filter(
                (k) => k.nama_kelas.replace(/[\s\-_]+/g, '').toLowerCase() === replaced
              );
              if (aliasCandidates.length > 0) {
                matchedKelas = this.resolveKelasWithJurusan(
                  aliasCandidates,
                  row.konsentrasiKeahlian,
                  row.programKeahlian
                );
                break;
              }
            }
          }
          if (matchedKelas) break;
        }
      }

      // b. Match Guru
      let matchedGuru: { id: string; nama_guru: string; nip: string | null; user_id: string } | null = null;
      let ambiguityNote: string | undefined;
      const rowNipClean = this.cleanTeacherNip(row.walasNip);
      const rowNameClean = this.cleanTeacherName(row.walasNama);

      // Prioritas 1: NIP Lengkap (jika >= 8 digit angka)
      if (rowNipClean.length >= 8) {
        matchedGuru = allGurus.find((g) => this.cleanTeacherNip(g.nip) === rowNipClean) || null;
      }

      // Prioritas 2: NIP 14 digit awal (YYYYMMDD YYYYMM G unik per individu PNS)
      if (!matchedGuru && rowNipClean.length >= 14) {
        matchedGuru =
          allGurus.find((g) => this.cleanTeacherNip(g.nip).slice(0, 14) === rowNipClean.slice(0, 14)) || null;
      }

      // Prioritas 3: Nama Bersih (Exact Full Cleaned Name)
      if (!matchedGuru && rowNameClean) {
        matchedGuru = allGurus.find((g) => this.cleanTeacherName(g.nama_guru) === rowNameClean) || null;
      }

      // Prioritas 4: Cerdas Berbasis Nama Depan Unik (Unique First Name Matching)
      // Aturan:
      // - Jika tepat 1 guru di database yang memiliki nama depan tersebut -> OTOMATISKAN!
      // - Jika terdapat > 1 guru dengan nama depan yang sama (misal 'Asep') -> JANGAN OTOMATISKAN, biar dipilih manual.
      if (!matchedGuru && rowNameClean) {
        const rowTokens = rowNameClean.split(' ').filter(Boolean);
        const firstName = rowTokens[0];
        if (firstName && firstName.length >= 3) {
          const candidatesByFirstName = allGurus.filter((g) => {
            const gClean = this.cleanTeacherName(g.nama_guru);
            const gFirst = gClean.split(' ').filter(Boolean)[0];
            return gFirst === firstName;
          });

          if (candidatesByFirstName.length === 1) {
            matchedGuru = candidatesByFirstName[0];
          } else if (candidatesByFirstName.length > 1) {
            ambiguityNote = `Ditemukan ${candidatesByFirstName.length} guru bernama depan "${firstName.toUpperCase()}". Silakan pilih guru yang tepat secara manual.`;
          }
        }
      }

      // Status
      let status: 'READY' | 'GURU_NOT_FOUND' | 'KELAS_NOT_FOUND' | 'BOTH_NOT_FOUND' = 'READY';
      if (!matchedGuru && !matchedKelas) {
        status = 'BOTH_NOT_FOUND';
        guruNotFoundCount++;
        kelasNotFoundCount++;
      } else if (!matchedGuru) {
        status = 'GURU_NOT_FOUND';
        guruNotFoundCount++;
      } else if (!matchedKelas) {
        status = 'KELAS_NOT_FOUND';
        kelasNotFoundCount++;
      } else {
        readyCount++;
      }

      return {
        kelasNama: row.kelasNama,
        walasNama: row.walasNama,
        walasNip: row.walasNip,
        tahunPelajaran: row.tahunPelajaran || parsed.tahunPelajaran,
        konsentrasiKeahlian: row.konsentrasiKeahlian,
        programKeahlian: row.programKeahlian,
        matchedKelas: matchedKelas
          ? {
              id: matchedKelas.id,
              nama_kelas: matchedKelas.nama_kelas,
              jurusan: matchedKelas.Jurusan
                ? {
                    id: matchedKelas.Jurusan.id,
                    nama: matchedKelas.Jurusan.nama,
                    kode: matchedKelas.Jurusan.kode,
                    singkatan: matchedKelas.Jurusan.singkatan,
                  }
                : null,
            }
          : null,
        matchedGuru: matchedGuru
          ? {
              id: matchedGuru.id,
              nama_guru: matchedGuru.nama_guru,
              nip: matchedGuru.nip,
              user_id: matchedGuru.user_id,
            }
          : null,
        status,
        ambiguityNote,
      };
    });

    return {
      sourceUrl: sheetUrl,
      tabName: parsed.tabName,
      detectedTahunPelajaran: parsed.tahunPelajaran,
      matchedTahunPelajaran: matchedTp ? { id: matchedTp.id, tahun: matchedTp.tahun } : null,
      availableTahunPelajaran: allTp.map((tp) => ({
        id: tp.id,
        tahun: tp.tahun,
        is_active: tp.is_active,
        existingWalasCount: walasCountMap.get(tp.id) || 0,
        hasExistingSettings: configTpSet.has(tp.id),
      })),
      existingWalasAssignments,
      availableGurus: allGurus.map((g) => ({
        id: g.id,
        nama_guru: g.nama_guru,
        nip: g.nip,
        user_id: g.user_id,
      })),
      availableClasses: allClasses.map((k) => ({
        id: k.id,
        nama_kelas: k.nama_kelas,
        tingkat: k.tingkat,
        jurusanNama: k.Jurusan?.nama || null,
        jurusanKode: k.Jurusan?.kode || k.Jurusan?.singkatan || null,
      })),
      schoolProfile: parsed.schoolProfile,
      walasPloting: previewWalas,
      summary: {
        totalWalas: previewWalas.length,
        readyCount,
        guruNotFoundCount,
        kelasNotFoundCount,
      },
    };
  }

  /**
   * Eksekusi Backfill Data Master Rapor:
   * 1. Menulis penugasan Wali Kelas ke OrganizationalAssignment dengan konteks Tahun Pelajaran.
   * 2. Menulis konfigurasi Setting Rapor (Titimangsa & Data Kepala Sekolah).
   */
  static async executeMasterBackfill(
    tenantId: string,
    payload: ExecuteMasterBackfillPayload
  ): Promise<{
    success: boolean;
    message: string;
    assignedWalasCount: number;
    updatedSettings: boolean;
    tahunPelajaranId: string;
  }> {
    const preview = await this.previewMasterBackfill(tenantId, payload.url);

    // 1. Tentukan target Tahun Pelajaran
    let targetTpId = payload.tahun_pelajaran_id || preview.matchedTahunPelajaran?.id;
    if (!targetTpId) {
      const resolved = await this.resolveTahunPelajaran(tenantId, preview.detectedTahunPelajaran);
      targetTpId = resolved?.id;
    }

    if (!targetTpId) {
      throw new Error(
        `Tahun Pelajaran '${preview.detectedTahunPelajaran}' tidak ditemukan di database. Pastikan Tahun Pelajaran telah didaftarkan pada Master Tahun Pelajaran terlebih dahulu.`
      );
    }

    // Ambil info status aktif dari target Tahun Pelajaran untuk integritas SSOT penugasan
    const targetTp = await prisma.tahunPelajaran.findUnique({
      where: { id: targetTpId },
      select: { id: true, is_active: true },
    });
    const isTargetTpActive = Boolean(targetTp?.is_active);

    // 2. Backfill Penugasan Wali Kelas ke OrganizationalAssignment
    let assignedWalasCount = 0;
    const affectedUserIds: string[] = [];
    if (payload.update_walas_assignments !== false) {
      // Ambil atau buat posisi WALIKELAS
      let position = await prisma.organizationalPosition.findFirst({
        where: { tenant_id: tenantId, code: 'WALIKELAS' },
      });
      if (!position) {
        position = await prisma.organizationalPosition.findFirst({
          where: { code: 'WALIKELAS' },
        });
      }
      if (!position) {
        position = await prisma.organizationalPosition.create({
          data: {
            id: randomUUID(),
            tenant_id: tenantId,
            code: 'WALIKELAS',
            name: 'Wali Kelas',
            scope_type: 'KELAS',
            order: 5,
            is_active: true,
          },
        });
      }

      // Prioritaskan penugasan manual dari UI jika dikirimkan oleh pengguna
      const assignmentsToProcess: Array<{
        kelasId: string;
        guruUserId: string;
        kelasNama?: string;
        walasNama?: string;
        walasNip?: string;
      }> = [];

      if (payload.manual_walas_assignments && payload.manual_walas_assignments.length > 0) {
        for (const item of payload.manual_walas_assignments) {
          if (item.kelas_id && item.guru_user_id) {
            assignmentsToProcess.push({
              kelasId: item.kelas_id,
              guruUserId: item.guru_user_id,
              kelasNama: item.kelasNama,
              walasNama: item.walasNama,
              walasNip: item.walasNip,
            });
          }
        }
      } else {
        for (const item of preview.walasPloting) {
          if (item.matchedGuru && item.matchedKelas) {
            assignmentsToProcess.push({
              kelasId: item.matchedKelas.id,
              guruUserId: item.matchedGuru.user_id,
              kelasNama: item.matchedKelas.nama_kelas,
              walasNama: item.walasNama,
              walasNip: item.walasNip,
            });
          }
        }
      }

      for (const item of assignmentsToProcess) {
        let guruUserId = item.guruUserId;
        const kelasId = item.kelasId;

        // Auto-provision jika guru_user_id bernilai '__AUTO_CREATE__'
        if (guruUserId === '__AUTO_CREATE__') {
          let tName = (item.walasNama || '').trim();
          let tNip = (item.walasNip || '').trim() || null;

          if (!tName) {
            const previewRow = preview.walasPloting.find(
              (p) => p.matchedKelas?.id === kelasId || p.kelasNama === item.kelasNama
            );
            tName = previewRow?.walasNama || 'Guru Pengampu';
            if (!tNip && previewRow?.walasNip) tNip = previewRow.walasNip;
          }

          // Cek apakah guru ini sudah pernah di-auto-create sebelumnya (Idempotensi)
          let existingGuru = null;
          const cleanNip = tNip ? this.cleanTeacherNip(tNip) : '';
          if (cleanNip.length >= 8) {
            existingGuru = await prisma.guru.findFirst({
              where: {
                tenant_id: tenantId,
                OR: [
                  { nip: cleanNip },
                  ...(tNip ? [{ nip: tNip }] : []),
                ],
              },
              include: { User: true },
            });
          }
          if (!existingGuru && tName) {
            existingGuru = await prisma.guru.findFirst({
              where: { tenant_id: tenantId, nama_guru: { equals: tName, mode: 'insensitive' } },
              include: { User: true },
            });
          }

          if (existingGuru) {
            guruUserId = existingGuru.user_id;
          } else {
            // Ambil role GURU untuk tenant ini
            const guruRole = await prisma.role.findFirst({
              where: {
                OR: [
                  { tenant_id: tenantId, name: { contains: 'Guru', mode: 'insensitive' } },
                  { is_system: true, name: { contains: 'Guru', mode: 'insensitive' } },
                  { name: { contains: 'Guru', mode: 'insensitive' } },
                ],
              },
            });

            let roleId = guruRole?.id;
            if (!roleId) {
              const sampleGuru = await prisma.guru.findFirst({
                where: { tenant_id: tenantId },
                include: { User: { select: { role_id: true } } },
              });
              roleId = sampleGuru?.User?.role_id;
            }
            if (!roleId) {
              const anyRole = await prisma.role.findFirst({ where: { tenant_id: tenantId } });
              roleId = anyRole?.id || randomUUID();
            }

            const cleanSlug =
              tName
                .toLowerCase()
                .replace(/[^a-z0-9]/g, '.')
                .replace(/\.+/g, '.')
                .replace(/^\.|\.$/g, '') || 'guru';
            const randomSuffix = randomUUID().slice(0, 6);
            const userEmail = `${cleanSlug}.${cleanNip || randomSuffix}@arsip.absenta.id`;
            const dummyPasswordHash = await bcrypt.hash(`AbsentaArsip_${randomSuffix}`, 10);

            const newUser = await prisma.user.create({
              data: {
                id: randomUUID(),
                tenant_id: tenantId,
                email: userEmail,
                password: dummyPasswordHash,
                full_name: tName,
                role_id: roleId,
                status: 'INACTIVE', // Guru arsip / masa lalu: non-aktif
              },
            });

            await prisma.guru.create({
              data: {
                id: randomUUID(),
                tenant_id: tenantId,
                user_id: newUser.id,
                nama_guru: tName,
                nip: cleanNip || null,
                status_kepegawaian: 'NON_AKTIF',
                jenis_ptk: 'PENDIDIK',
              },
            });

            guruUserId = newUser.id;
          }
        }

        affectedUserIds.push(guruUserId);

        // Cek penugasan untuk kelas ini di tahun pelajaran yang dipilih
        const existingClassAssignment = await prisma.organizationalAssignment.findFirst({
          where: {
            tenant_id: tenantId,
            position_id: position.id,
            kelas_id: kelasId,
            tahun_pelajaran_id: targetTpId,
          },
        });

        if (existingClassAssignment) {
          await prisma.organizationalAssignment.update({
            where: { id: existingClassAssignment.id },
            data: {
              user_id: guruUserId,
              is_active: isTargetTpActive,
              end_date: isTargetTpActive ? null : new Date(),
              updated_at: new Date(),
            },
          });
          assignedWalasCount++;
        } else {
          // Cek berdasarkan composite unique (user_id, position_id, kelas_id, tahun_pelajaran_id)
          const existingUserAssignment = await prisma.organizationalAssignment.findUnique({
            where: {
              user_id_position_id_kelas_id_tahun_pelajaran_id: {
                user_id: guruUserId,
                position_id: position.id,
                kelas_id: kelasId,
                tahun_pelajaran_id: targetTpId,
              },
            },
          });

          if (existingUserAssignment) {
            await prisma.organizationalAssignment.update({
              where: { id: existingUserAssignment.id },
              data: {
                is_active: isTargetTpActive,
                end_date: isTargetTpActive ? null : new Date(),
                updated_at: new Date(),
              },
            });
          } else {
            await prisma.organizationalAssignment.create({
              data: {
                id: randomUUID(),
                tenant_id: tenantId,
                position_id: position.id,
                user_id: guruUserId,
                kelas_id: kelasId,
                tahun_pelajaran_id: targetTpId,
                is_active: isTargetTpActive,
                end_date: isTargetTpActive ? null : new Date(),
                is_leader: false,
                custom_title: `Wali Kelas ${item.kelasNama || ''}`.trim(),
              },
            });
          }
          assignedWalasCount++;
        }
      }
    }

    // 3. Backfill Pengaturan Rapor (Titimangsa & Data Kepala Sekolah)
    let updatedSettings = false;
    if (payload.update_rapor_settings !== false) {
      const custom = payload.custom_settings || {};
      const tempatTerbit = custom.tempat_terbit || preview.schoolProfile.tempatTerbit || 'Purwakarta';
      const kepsekNama = custom.nama_kepsek || preview.schoolProfile.namaKepsek;
      const rawKepsekNip = custom.nip_kepsek || preview.schoolProfile.nipKepsek;
      const cleanKepsekNip = rawKepsekNip ? this.cleanTeacherNip(rawKepsekNip) : '';
      const tglGanjil =
        custom.tanggal_rapor_ganjil || preview.schoolProfile.titimangsaGanjilIso || preview.schoolProfile.titimangsaGanjil;
      const tglGenap =
        custom.tanggal_rapor_genap || preview.schoolProfile.titimangsaGenapIso || preview.schoolProfile.titimangsaGenap;

      await RaporService.updateSettings(tenantId, {
        tahun_pelajaran_id: targetTpId,
        tempat_terbit: tempatTerbit,
        kepsek_nama: kepsekNama,
        kepsek_nip: cleanKepsekNip || undefined,
        kepsek_status: 'DEFINITIF',
        tanggal_rapor_ganjil: tglGanjil || undefined,
        tanggal_rapor_genap: tglGenap || undefined,
      });
      updatedSettings = true;
    }

    // 4. Invalidate Cache Struktur Organisasi & Cache Rapor
    try {
      await cacheInvalidationService.invalidateStrukturTree(tenantId, affectedUserIds);
      await cacheInvalidationService.invalidateRaporCache(tenantId);
    } catch (err: any) {
      appLogger.warn({ err: err?.message }, 'Failed to clear organization context cache');
    }

    return {
      success: true,
      message: `Berhasil mem-backfill data master: ${assignedWalasCount} Wali Kelas berhasil ditugaskan ke struktur organisasi, pengaturan rapor berhasil disimpan.`,
      assignedWalasCount,
      updatedSettings,
      tahunPelajaranId: targetTpId,
    };
  }
}
