// @ts-nocheck
import { prisma } from '@/utils/prisma';
import crypto from 'crypto';
import { activityLogService } from '@/modules/activity/services/activity-log.service';
import { studentResolverService } from '@/services/student-resolver.service';
import { waGatewayService } from '@/services/wa-gateway.service';
import { getRedisConnection } from '@/queue/redis';
import { cacheService } from '@/utils/cache.service';
import { cacheInvalidationService } from '@/utils/cache-invalidation.service';
import { CACHE_KEYS, CACHE_TTL } from '@/constants/cache-keys';
import { HubinCommonHelper, ACTIVE_PKL_STUDENT_FILTER } from './hubin-common.helper';
import {
  evaluateSertifikatPklEligibility,
  type HubinAssessmentMode,
} from '../../utils/sertifikat-pkl-eligibility';

export class HubinPenilaianService extends HubinCommonHelper {
  async updatePenilaian(tenantId: string, id: string, nilai: any, requesterId?: string, org?: any) {
    if (requesterId) {
      await this.ensureOwnership(tenantId, id, requesterId, org);
    }
    const res = await prisma.siswaPkl.update({
      where: { id, tenant_id: tenantId },
      data: {
        nilai_json: nilai
      },
      include: {
        Siswa: { select: { nama_siswa: true, nis: true } },
        Mitra: { select: { nama: true } }
      }
    });

    this.log(tenantId, requesterId || null, 'HUBIN_NILAI_UPDATE', 'SiswaPkl', id, {
      siswa_nama: res.Siswa?.nama_siswa,
      mitra_nama: res.Mitra?.nama,
      dudi_avg: (nilai as any)?.dudi_avg || (nilai as any)?.nilai_akhir,
      has_sertifikat: Boolean(res.nomor_sertifikat),
    });

    await cacheInvalidationService.invalidateHubinCache(tenantId);
    return res;
  }

  private async updateConfig(tenantId: string, key: string, value: string) {
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key }
    });
    if (existing) {
      return await prisma.config.update({
        where: { id: existing.id },
        data: { value }
      });
    } else {
      return await prisma.config.create({
        data: { tenant_id: tenantId, key, value }
      });
    }
  }

  async getSettings(tenantId: string, tahunPelajaranId?: string) {
    let targetTpId = tahunPelajaranId;
    if (!targetTpId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true }
      });
      targetTpId = activeTp?.id;
    }

    const [allConfigs, sekolah, hubinRow] = await Promise.all([
      prisma.config.findMany({
        where: {
          tenant_id: tenantId,
          key: { startsWith: 'HUBIN_' },
        },
      }),
      prisma.sekolah.findFirst({ where: { tenant_id: tenantId } }),
      targetTpId
        ? prisma.hubinSetting.findUnique({
            where: {
              tenant_id_tahun_pelajaran_id: {
                tenant_id: tenantId,
                tahun_pelajaran_id: targetTpId,
              },
            },
          })
        : null,
    ]);

    const configMap = new Map<string, string>();
    allConfigs.forEach((c) => configMap.set(c.key, c.value));

    const tpKey = (prefix: string) => (targetTpId ? configMap.get(`${prefix}_${targetTpId}`) : undefined);
    const tpHasConfig = targetTpId
      ? Boolean(
          hubinRow?.nomor_surat_sertifikat ||
            hubinRow?.tanggal_terbit ||
            hubinRow?.durasi_jp ||
            hubinRow?.tempat_terbit ||
            hubinRow?.penandatangan_nama ||
            tpKey('HUBIN_PKL_NOMOR_SURAT') ||
            tpKey('HUBIN_PKL_TANGGAL_TERBIT') ||
            tpKey('HUBIN_PKL_DURASI_JP') ||
            tpKey('HUBIN_PKL_TEMPAT_TERBIT') ||
            tpKey('HUBIN_PKL_PENANDATANGAN_NAMA')
        )
      : true;

    const resolvedAssessmentMode = (hubinRow?.assessment_mode || tpKey('HUBIN_PKL_ASSESSMENT_MODE') || (targetTpId ? 'DUDI_ONLY' : (configMap.get('HUBIN_PKL_ASSESSMENT_MODE') || 'DUDI_ONLY'))) as 'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE';
    const resolvedWeightDudi = Number(hubinRow?.weight_dudi ?? tpKey('HUBIN_PKL_WEIGHT_DUDI') ?? (targetTpId ? 70 : (configMap.get('HUBIN_PKL_WEIGHT_DUDI') || 70)));
    const resolvedWeightLaporan = Number(hubinRow?.weight_laporan ?? tpKey('HUBIN_PKL_WEIGHT_LAPORAN') ?? (targetTpId ? 15 : (configMap.get('HUBIN_PKL_WEIGHT_LAPORAN') || 15)));
    const resolvedWeightSidang = Number(hubinRow?.weight_sidang ?? tpKey('HUBIN_PKL_WEIGHT_SIDANG') ?? (targetTpId ? 15 : (configMap.get('HUBIN_PKL_WEIGHT_SIDANG') || 15)));
    const effectiveDudiW = resolvedAssessmentMode === 'DUDI_ONLY' ? 100 : resolvedWeightDudi;
    const rawSoftCfg = tpKey('HUBIN_PKL_WEIGHT_SOFT') ?? (targetTpId ? undefined : configMap.get('HUBIN_PKL_WEIGHT_SOFT'));
    const rawHardCfg = tpKey('HUBIN_PKL_WEIGHT_HARD') ?? (targetTpId ? undefined : configMap.get('HUBIN_PKL_WEIGHT_HARD'));
    const resolvedWeightSoftSkill = rawSoftCfg !== undefined ? Number(rawSoftCfg) : (effectiveDudiW === 70 ? 40 : Math.round((effectiveDudiW * 4) / 7));
    const resolvedWeightHardSkill = rawHardCfg !== undefined ? Number(rawHardCfg) : (effectiveDudiW - resolvedWeightSoftSkill);

    const resolvedCycleTarget = Number(hubinRow?.visit_cycle_target ?? tpKey('HUBIN_PKL_VISIT_CYCLE_TARGET') ?? (targetTpId ? 3 : (configMap.get('HUBIN_PKL_VISIT_CYCLE_TARGET') || 3)));
    const resolvedCycleMode = (hubinRow?.visit_cycle_mode || tpKey('HUBIN_PKL_VISIT_CYCLE_MODE') || (targetTpId ? 'THREE_CYCLE' : (configMap.get('HUBIN_PKL_VISIT_CYCLE_MODE') || 'THREE_CYCLE'))) as 'THREE_CYCLE' | 'FOUR_CYCLE' | 'CUSTOM';
    const resolvedRequirePhoto = hubinRow ? hubinRow.visit_require_photo : (tpKey('HUBIN_PKL_VISIT_REQUIRE_PHOTO') ?? (targetTpId ? 'true' : (configMap.get('HUBIN_PKL_VISIT_REQUIRE_PHOTO') ?? 'true'))) === 'true';
    const resolvedRequireSignature = hubinRow ? hubinRow.visit_require_sig : (tpKey('HUBIN_PKL_VISIT_REQUIRE_SIGNATURE') ?? (targetTpId ? 'true' : (configMap.get('HUBIN_PKL_VISIT_REQUIRE_SIGNATURE') ?? 'true'))) === 'true';
    const resolvedRequireJournal = hubinRow ? hubinRow.visit_require_journal : (tpKey('HUBIN_PKL_VISIT_REQUIRE_JOURNAL') ?? (targetTpId ? 'true' : (configMap.get('HUBIN_PKL_VISIT_REQUIRE_JOURNAL') ?? 'true'))) === 'true';

    return {
      folderUrl: configMap.get('HUBIN_GOOGLE_DRIVE_FOLDER_URL') || '',
      driveMode: configMap.get('HUBIN_GOOGLE_DRIVE_MODE') || 'simulated',
      assessmentMode: resolvedAssessmentMode,
      weightDudi: resolvedWeightDudi,
      weightLaporan: resolvedWeightLaporan,
      weightSidang: resolvedWeightSidang,
      weightSoftSkill: resolvedWeightSoftSkill,
      weightHardSkill: resolvedWeightHardSkill,
      tahun_pelajaran_id: targetTpId || null,
      is_configured: tpHasConfig,
      // STRICT ISOLATION: Jika targetTpId dispesifikasikan dan belum dikonfigurasi, kosongkan!
      nomorSuratSertifikat: targetTpId ? (hubinRow?.nomor_surat_sertifikat ?? tpKey('HUBIN_PKL_NOMOR_SURAT') ?? '') : (configMap.get('HUBIN_PKL_NOMOR_SURAT') || ''),
      tanggalTerbitSertifikat: targetTpId ? (hubinRow?.tanggal_terbit ?? tpKey('HUBIN_PKL_TANGGAL_TERBIT') ?? '') : (configMap.get('HUBIN_PKL_TANGGAL_TERBIT') || ''),
      durasiJp: targetTpId ? (hubinRow?.durasi_jp ?? tpKey('HUBIN_PKL_DURASI_JP') ?? '') : (configMap.get('HUBIN_PKL_DURASI_JP') || ''),
      tempatTerbit: targetTpId ? (hubinRow?.tempat_terbit ?? tpKey('HUBIN_PKL_TEMPAT_TERBIT') ?? '') : (configMap.get('HUBIN_PKL_TEMPAT_TERBIT') || ''),
      penandatanganNama: targetTpId ? (hubinRow?.penandatangan_nama ?? tpKey('HUBIN_PKL_PENANDATANGAN_NAMA') ?? '') : (configMap.get('HUBIN_PKL_PENANDATANGAN_NAMA') || ''),
      penandatanganNip: targetTpId ? (hubinRow?.penandatangan_nip ?? tpKey('HUBIN_PKL_PENANDATANGAN_NIP') ?? '') : (configMap.get('HUBIN_PKL_PENANDATANGAN_NIP') || ''),
      visitCycleTarget: resolvedCycleTarget,
      visitCycleMode: resolvedCycleMode,
      visitRequirePhoto: resolvedRequirePhoto,
      visitRequireSignature: resolvedRequireSignature,
      visitRequireJournal: resolvedRequireJournal,
      sertifikatTemplateConfig: (() => {
        const scopedRaw = targetTpId ? configMap.get(`HUBIN_PKL_CERT_TEMPLATE_CONFIG_${targetTpId}`) : undefined;
        const raw = scopedRaw || configMap.get('HUBIN_PKL_CERT_TEMPLATE_CONFIG');
        if (!raw) return null;
        try { return JSON.parse(raw); } catch { return null; }
      })(),
      sertifikatTemplateIsScoped: Boolean(targetTpId && configMap.get(`HUBIN_PKL_CERT_TEMPLATE_CONFIG_${targetTpId}`)),
    };
  }

  async getAllSettingsSummary(tenantId: string) {
    const [tpList, allConfigs, sekolah, hubinRows] = await Promise.all([
      prisma.tahunPelajaran.findMany({
        where: { tenant_id: tenantId },
        orderBy: { tahun: 'desc' },
      }),
      prisma.config.findMany({
        where: {
          tenant_id: tenantId,
          key: { startsWith: 'HUBIN_' },
        },
      }),
      prisma.sekolah.findFirst({ where: { tenant_id: tenantId } }),
      prisma.hubinSetting.findMany({ where: { tenant_id: tenantId } }),
    ]);

    const hubinByTp = new Map(hubinRows.map((h) => [h.tahun_pelajaran_id, h]));

    const configMap = new Map<string, string>();
    allConfigs.forEach((c) => configMap.set(c.key, c.value));

    const globalNomor = configMap.get('HUBIN_PKL_NOMOR_SURAT') || null;
    const globalTgl = configMap.get('HUBIN_PKL_TANGGAL_TERBIT') || null;
    const globalJp = configMap.get('HUBIN_PKL_DURASI_JP') || '792';
    const globalTempat = configMap.get('HUBIN_PKL_TEMPAT_TERBIT') || sekolah?.kota || 'Purwakarta';
    const globalKepsek = configMap.get('HUBIN_PKL_PENANDATANGAN_NAMA') || sekolah?.kepala_sekolah || '';
    const globalNip = configMap.get('HUBIN_PKL_PENANDATANGAN_NIP') || sekolah?.nip_kepala || '';
    const globalMode = configMap.get('HUBIN_PKL_ASSESSMENT_MODE') || 'DUDI_ONLY';
    const globalWeightDudi = configMap.get('HUBIN_PKL_WEIGHT_DUDI') || '70';
    const globalWeightLaporan = configMap.get('HUBIN_PKL_WEIGHT_LAPORAN') || '15';
    const globalWeightSidang = configMap.get('HUBIN_PKL_WEIGHT_SIDANG') || '15';
    const globalCycleTarget = configMap.get('HUBIN_PKL_VISIT_CYCLE_TARGET') || '3';
    const globalCycleMode = configMap.get('HUBIN_PKL_VISIT_CYCLE_MODE') || 'THREE_CYCLE';
    const globalRequirePhoto = configMap.get('HUBIN_PKL_VISIT_REQUIRE_PHOTO') || 'true';
    const globalRequireSignature = configMap.get('HUBIN_PKL_VISIT_REQUIRE_SIGNATURE') || 'true';
    const globalRequireJournal = configMap.get('HUBIN_PKL_VISIT_REQUIRE_JOURNAL') || 'true';

    return tpList.map((tp) => {
      const tpId = tp.id;
      const hRow = hubinByTp.get(tpId);
      const tpNomor = hRow?.nomor_surat_sertifikat ?? configMap.get(`HUBIN_PKL_NOMOR_SURAT_${tpId}`);
      const tpTgl = hRow?.tanggal_terbit ?? configMap.get(`HUBIN_PKL_TANGGAL_TERBIT_${tpId}`);
      const tpJp = hRow?.durasi_jp ?? configMap.get(`HUBIN_PKL_DURASI_JP_${tpId}`);
      const tpTempat = hRow?.tempat_terbit ?? configMap.get(`HUBIN_PKL_TEMPAT_TERBIT_${tpId}`);
      const tpKepsek = hRow?.penandatangan_nama ?? configMap.get(`HUBIN_PKL_PENANDATANGAN_NAMA_${tpId}`);
      const tpNip = hRow?.penandatangan_nip ?? configMap.get(`HUBIN_PKL_PENANDATANGAN_NIP_${tpId}`);
      const tpMode = hRow?.assessment_mode ?? configMap.get(`HUBIN_PKL_ASSESSMENT_MODE_${tpId}`);
      const tpWeightDudi = hRow ? String(hRow.weight_dudi) : configMap.get(`HUBIN_PKL_WEIGHT_DUDI_${tpId}`);
      const tpWeightLaporan = hRow ? String(hRow.weight_laporan) : configMap.get(`HUBIN_PKL_WEIGHT_LAPORAN_${tpId}`);
      const tpWeightSidang = hRow ? String(hRow.weight_sidang) : configMap.get(`HUBIN_PKL_WEIGHT_SIDANG_${tpId}`);
      const tpWeightSoft = configMap.get(`HUBIN_PKL_WEIGHT_SOFT_${tpId}`);
      const tpWeightHard = configMap.get(`HUBIN_PKL_WEIGHT_HARD_${tpId}`);
      const tpCycleTarget = hRow ? String(hRow.visit_cycle_target) : configMap.get(`HUBIN_PKL_VISIT_CYCLE_TARGET_${tpId}`);
      const tpCycleMode = hRow?.visit_cycle_mode ?? configMap.get(`HUBIN_PKL_VISIT_CYCLE_MODE_${tpId}`);
      const tpRequirePhoto = hRow ? String(hRow.visit_require_photo) : configMap.get(`HUBIN_PKL_VISIT_REQUIRE_PHOTO_${tpId}`);
      const tpRequireSignature = hRow ? String(hRow.visit_require_sig) : configMap.get(`HUBIN_PKL_VISIT_REQUIRE_SIGNATURE_${tpId}`);
      const tpRequireJournal = hRow ? String(hRow.visit_require_journal) : configMap.get(`HUBIN_PKL_VISIT_REQUIRE_JOURNAL_${tpId}`);
      const tpCertTemplateRaw = configMap.get(`HUBIN_PKL_CERT_TEMPLATE_CONFIG_${tpId}`);
      const fallbackCertTemplateRaw = configMap.get('HUBIN_PKL_CERT_TEMPLATE_CONFIG');
      let tpCertTemplateConfig: Record<string, any> | null = null;
      const effectiveTemplateRaw = tpCertTemplateRaw || fallbackCertTemplateRaw;
      if (effectiveTemplateRaw) {
        try { tpCertTemplateConfig = JSON.parse(effectiveTemplateRaw); } catch { tpCertTemplateConfig = null; }
      }

      const isConfigured = Boolean(tpNomor || tpTgl || tpJp || tpTempat || tpKepsek);

      return {
        tahun_pelajaran_id: tp.id,
        tahun_ajaran: tp.tahun,
        is_active: Boolean(tp.is_active),
        is_configured: isConfigured,
        // MODE STRICT: Terisolasi 100% per tahun pelajaran. Jika belum diatur, KOSONGKAN!
        nomorSuratSertifikat: isConfigured ? (tpNomor || '') : '',
        tanggalTerbitSertifikat: isConfigured ? (tpTgl || '') : '',
        durasiJp: isConfigured ? (tpJp || '') : '',
        tempatTerbit: isConfigured ? (tpTempat || '') : '',
        penandatanganNama: isConfigured ? (tpKepsek || '') : '',
        penandatanganNip: isConfigured ? (tpNip || '') : '',
        assessmentMode: (tpMode || 'DUDI_ONLY') as 'DUDI_ONLY' | 'DUDI_SIDANG' | 'COMPOSITE',
        weightDudi: tpWeightDudi ? Number(tpWeightDudi) : 70,
        weightLaporan: tpWeightLaporan ? Number(tpWeightLaporan) : 15,
        weightSidang: tpWeightSidang ? Number(tpWeightSidang) : 15,
        weightSoftSkill: tpWeightSoft !== undefined ? Number(tpWeightSoft) : undefined,
        weightHardSkill: tpWeightHard !== undefined ? Number(tpWeightHard) : undefined,
        visitCycleTarget: tpCycleTarget ? Number(tpCycleTarget) : 3,
        visitCycleMode: (tpCycleMode || 'THREE_CYCLE') as 'THREE_CYCLE' | 'FOUR_CYCLE' | 'CUSTOM',
        visitRequirePhoto: tpRequirePhoto !== undefined ? tpRequirePhoto === 'true' : true,
        visitRequireSignature: tpRequireSignature !== undefined ? tpRequireSignature === 'true' : true,
        visitRequireJournal: tpRequireJournal !== undefined ? tpRequireJournal === 'true' : true,
        sertifikatTemplateConfig: tpCertTemplateConfig,
        sertifikatTemplateIsScoped: Boolean(tpCertTemplateRaw),
      };
    });
  }

  private parseCertificateDate(raw?: string | null): Date {
    const val = (raw || '').trim();
    if (!val) return new Date();
    // Format ISO / YYYY-MM-DD
    const direct = new Date(val);
    if (!Number.isNaN(direct.getTime())) return direct;
    // Format Bahasa Indonesia: "22 Desember 2026"
    const months: Record<string, number> = {
      januari: 0, februari: 1, maret: 2, april: 3, mei: 4, juni: 5,
      juli: 6, agustus: 7, september: 8, oktober: 9, november: 10, desember: 11,
    };
    const m = val.match(/^(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})$/);
    if (m) {
      const monthIdx = months[m[2].toLowerCase()];
      if (monthIdx !== undefined) {
        const parsed = new Date(Number(m[3]), monthIdx, Number(m[1]));
        if (!Number.isNaN(parsed.getTime())) return parsed;
      }
    }
    return new Date();
  }

  /**
   * Sinkronisasi otomatis Nomor Surat Sertifikat PKL dari Setting Hubin ke Kotak Surat Keluar (SSOT Anti-Duplikasi).
   * Setiap Tahun Pelajaran memiliki 1 entri arsip SuratKeluar yang di-upsert setiap kali nomor/tanggal sertifikat disimpan.
   */
  private async syncCertificateNumberToSuratKeluar(
    tenantId: string,
    userId: string | null | undefined,
    params: {
      tpId?: string;
      nomorSurat: string;
      tanggalTerbit?: string;
      tempatTerbit?: string;
      durasiJp?: string | number;
      penandatanganNama?: string;
      penandatanganNip?: string;
    }
  ): Promise<{ id: string; nomor_surat: string } | null> {
    const nomorClean = params.nomorSurat.trim();
    if (!nomorClean) return null;

    let tpLabel = '';
    if (params.tpId) {
      const tp = await prisma.tahunPelajaran.findFirst({
        where: { id: params.tpId, tenant_id: tenantId },
        select: { tahun: true },
      });
      tpLabel = tp?.tahun ? ` Tahun Pelajaran ${tp.tahun}` : '';
    }

    const judul = `Penerbitan Sertifikat PKL${tpLabel}`;
    const tanggalSurat = this.parseCertificateDate(params.tanggalTerbit);
    const configKey = params.tpId
      ? `HUBIN_PKL_SURAT_KELUAR_ID_${params.tpId}`
      : 'HUBIN_PKL_SURAT_KELUAR_ID';

    const escapeHtml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const isiRingkas = [
      `<p style="text-align:center;"><strong><u>ARSIP PENERBITAN SERTIFIKAT PRAKTIK KERJA LAPANGAN (PKL)</u></strong></p>`,
      `<p style="text-align:center;">Nomor: ${escapeHtml(nomorClean)}</p>`,
      `<p>Nomor surat ini dicatat secara otomatis dari Pengaturan Hubin untuk penerbitan Sertifikat Praktik Kerja Lapangan (PKL)${escapeHtml(tpLabel)}.</p>`,
      `<table class="surat-kv-table" data-borderless="true" style="width:100%;border-collapse:collapse;">`,
      `<tr><td style="width:32%;padding:2px 0;">Nomor Surat Sertifikat</td><td style="width:3%;padding:2px 0;">:</td><td style="padding:2px 0;"><strong>${escapeHtml(nomorClean)}</strong></td></tr>`,
      tpLabel ? `<tr><td style="padding:2px 0;">Tahun Pelajaran</td><td style="padding:2px 0;">:</td><td style="padding:2px 0;">${escapeHtml(tpLabel.replace(/^\s*Tahun Pelajaran\s*/, ''))}</td></tr>` : '',
      params.tanggalTerbit ? `<tr><td style="padding:2px 0;">Tanggal Terbit</td><td style="padding:2px 0;">:</td><td style="padding:2px 0;">${escapeHtml(params.tanggalTerbit)}</td></tr>` : '',
      params.tempatTerbit ? `<tr><td style="padding:2px 0;">Tempat Terbit</td><td style="padding:2px 0;">:</td><td style="padding:2px 0;">${escapeHtml(params.tempatTerbit)}</td></tr>` : '',
      params.durasiJp ? `<tr><td style="padding:2px 0;">Durasi PKL</td><td style="padding:2px 0;">:</td><td style="padding:2px 0;">${escapeHtml(String(params.durasiJp))} JP</td></tr>` : '',
      params.penandatanganNama ? `<tr><td style="padding:2px 0;">Penandatangan</td><td style="padding:2px 0;">:</td><td style="padding:2px 0;">${escapeHtml(params.penandatanganNama)}${params.penandatanganNip ? ` (NIP. ${escapeHtml(params.penandatanganNip)})` : ''}</td></tr>` : '',
      `</table>`,
    ].filter(Boolean).join('');

    // Cek referensi SuratKeluar yang sudah pernah dibuat untuk Tahun Pelajaran ini
    const existingRef = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: configKey },
      select: { value: true },
    });

    let existingRecord = existingRef?.value
      ? await prisma.suratKeluar.findFirst({
          where: { id: existingRef.value, tenant_id: tenantId },
          select: { id: true },
        })
      : null;

    if (!existingRecord) {
      existingRecord = await prisma.suratKeluar.findFirst({
        where: {
          tenant_id: tenantId,
          kategori_surat: 'Sertifikat PKL',
          judul,
        },
        select: { id: true },
      });
    }

    if (existingRecord) {
      const updated = await prisma.suratKeluar.update({
        where: { id: existingRecord.id },
        data: {
          nomor_surat: nomorClean,
          judul,
          tanggal_surat: tanggalSurat,
          isi_ringkas: isiRingkas,
        },
        select: { id: true, nomor_surat: true },
      });
      if (existingRef?.value !== updated.id) {
        await this.updateConfig(tenantId, configKey, updated.id);
      }
      return updated;
    }

    const created = await prisma.suratKeluar.create({
      data: {
        tenant_id: tenantId,
        nomor_surat: nomorClean,
        judul,
        tujuan_surat: 'Seluruh Peserta Didik PKL & Mitra Industri',
        tanggal_surat: tanggalSurat,
        isi_ringkas: isiRingkas,
        kategori_surat: 'Sertifikat PKL',
        status: 'DIKIRIM',
        created_by_id: userId || null,
      },
      select: { id: true, nomor_surat: true },
    });

    await this.updateConfig(tenantId, configKey, created.id);
    return created;
  }

  async updateSettings(tenantId: string, payload: any, userId?: string | null) {
    const data = payload?.data || payload || {};
    if (data.folderUrl !== undefined) await this.updateConfig(tenantId, 'HUBIN_GOOGLE_DRIVE_FOLDER_URL', data.folderUrl);
    if (data.driveMode !== undefined) await this.updateConfig(tenantId, 'HUBIN_GOOGLE_DRIVE_MODE', data.driveMode);
    if (data.sertifikatTemplateConfig !== undefined) {
      const templatePayload = data.sertifikatTemplateConfig ? JSON.stringify(data.sertifikatTemplateConfig) : '';
      const targetTemplateKey = data.tahun_pelajaran_id
        ? `HUBIN_PKL_CERT_TEMPLATE_CONFIG_${data.tahun_pelajaran_id}`
        : 'HUBIN_PKL_CERT_TEMPLATE_CONFIG';
      await this.updateConfig(tenantId, targetTemplateKey, templatePayload);
    }

    // Scoped Academic Year settings (Terisolasi per Tahun Pelajaran, Zero Global Leak)
    const tpId = data.tahun_pelajaran_id;
    if (tpId) {
      if (data.assessmentMode !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_ASSESSMENT_MODE_${tpId}`, data.assessmentMode);
      }
      if (data.weightDudi !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_WEIGHT_DUDI_${tpId}`, String(data.weightDudi));
      }
      if (data.weightLaporan !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_WEIGHT_LAPORAN_${tpId}`, String(data.weightLaporan));
      }
      if (data.weightSidang !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_WEIGHT_SIDANG_${tpId}`, String(data.weightSidang));
      }
      if (data.weightSoftSkill !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_WEIGHT_SOFT_${tpId}`, String(data.weightSoftSkill));
      }
      if (data.weightHardSkill !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_WEIGHT_HARD_${tpId}`, String(data.weightHardSkill));
      }
      if (data.nomorSuratSertifikat !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_NOMOR_SURAT_${tpId}`, data.nomorSuratSertifikat);
      }
      if (data.tanggalTerbitSertifikat !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_TANGGAL_TERBIT_${tpId}`, data.tanggalTerbitSertifikat);
      }
      if (data.durasiJp !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_DURASI_JP_${tpId}`, String(data.durasiJp));
      }
      if (data.tempatTerbit !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_TEMPAT_TERBIT_${tpId}`, data.tempatTerbit);
      }
      if (data.penandatanganNama !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_PENANDATANGAN_NAMA_${tpId}`, data.penandatanganNama);
      }
      if (data.penandatanganNip !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_PENANDATANGAN_NIP_${tpId}`, data.penandatanganNip);
      }
      if (data.visitCycleTarget !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_VISIT_CYCLE_TARGET_${tpId}`, String(data.visitCycleTarget));
      }
      if (data.visitCycleMode !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_VISIT_CYCLE_MODE_${tpId}`, data.visitCycleMode);
      }
      if (data.visitRequirePhoto !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_VISIT_REQUIRE_PHOTO_${tpId}`, String(data.visitRequirePhoto));
      }
      if (data.visitRequireSignature !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_VISIT_REQUIRE_SIGNATURE_${tpId}`, String(data.visitRequireSignature));
      }
      if (data.visitRequireJournal !== undefined) {
        await this.updateConfig(tenantId, `HUBIN_PKL_VISIT_REQUIRE_JOURNAL_${tpId}`, String(data.visitRequireJournal));
      }

      // Persist ke tabel relasional HubinSetting (SSOT dengan FK tahun_pelajaran_id agar aman saat clone/restore)
      const relData: Record<string, any> = {
        ...(data.assessmentMode !== undefined ? { assessment_mode: data.assessmentMode } : {}),
        ...(data.weightDudi !== undefined ? { weight_dudi: Number(data.weightDudi) } : {}),
        ...(data.weightLaporan !== undefined ? { weight_laporan: Number(data.weightLaporan) } : {}),
        ...(data.weightSidang !== undefined ? { weight_sidang: Number(data.weightSidang) } : {}),
        ...(data.nomorSuratSertifikat !== undefined ? { nomor_surat_sertifikat: data.nomorSuratSertifikat } : {}),
        ...(data.tanggalTerbitSertifikat !== undefined ? { tanggal_terbit: data.tanggalTerbitSertifikat } : {}),
        ...(data.durasiJp !== undefined ? { durasi_jp: String(data.durasiJp) } : {}),
        ...(data.tempatTerbit !== undefined ? { tempat_terbit: data.tempatTerbit } : {}),
        ...(data.penandatanganNama !== undefined ? { penandatangan_nama: data.penandatanganNama } : {}),
        ...(data.penandatanganNip !== undefined ? { penandatangan_nip: data.penandatanganNip } : {}),
        ...(data.visitCycleTarget !== undefined ? { visit_cycle_target: Number(data.visitCycleTarget) } : {}),
        ...(data.visitCycleMode !== undefined ? { visit_cycle_mode: data.visitCycleMode } : {}),
        ...(data.visitRequirePhoto !== undefined ? { visit_require_photo: Boolean(data.visitRequirePhoto) } : {}),
        ...(data.visitRequireSignature !== undefined ? { visit_require_sig: Boolean(data.visitRequireSignature) } : {}),
        ...(data.visitRequireJournal !== undefined ? { visit_require_journal: Boolean(data.visitRequireJournal) } : {}),
      };
      if (Object.keys(relData).length > 0) {
        await prisma.hubinSetting.upsert({
          where: { tenant_id_tahun_pelajaran_id: { tenant_id: tenantId, tahun_pelajaran_id: tpId } },
          update: relData,
          create: { tenant_id: tenantId, tahun_pelajaran_id: tpId, ...relData },
        });
      }
    } else {
      if (data.assessmentMode !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_ASSESSMENT_MODE', data.assessmentMode);
      if (data.weightDudi !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_WEIGHT_DUDI', String(data.weightDudi));
      if (data.weightLaporan !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_WEIGHT_LAPORAN', String(data.weightLaporan));
      if (data.weightSidang !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_WEIGHT_SIDANG', String(data.weightSidang));
      if (data.weightSoftSkill !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_WEIGHT_SOFT', String(data.weightSoftSkill));
      if (data.weightHardSkill !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_WEIGHT_HARD', String(data.weightHardSkill));
      if (data.nomorSuratSertifikat !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_NOMOR_SURAT', data.nomorSuratSertifikat);
      if (data.tanggalTerbitSertifikat !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_TANGGAL_TERBIT', data.tanggalTerbitSertifikat);
      if (data.durasiJp !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_DURASI_JP', String(data.durasiJp));
      if (data.tempatTerbit !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_TEMPAT_TERBIT', data.tempatTerbit);
      if (data.penandatanganNama !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_PENANDATANGAN_NAMA', data.penandatanganNama);
      if (data.penandatanganNip !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_PENANDATANGAN_NIP', data.penandatanganNip);
      if (data.visitCycleTarget !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_VISIT_CYCLE_TARGET', String(data.visitCycleTarget));
      if (data.visitCycleMode !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_VISIT_CYCLE_MODE', data.visitCycleMode);
      if (data.visitRequirePhoto !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_VISIT_REQUIRE_PHOTO', String(data.visitRequirePhoto));
      if (data.visitRequireSignature !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_VISIT_REQUIRE_SIGNATURE', String(data.visitRequireSignature));
      if (data.visitRequireJournal !== undefined) await this.updateConfig(tenantId, 'HUBIN_PKL_VISIT_REQUIRE_JOURNAL', String(data.visitRequireJournal));
    }

    // Auto-sinkronisasi Nomor Surat Sertifikat PKL ke Kotak Surat Keluar
    let syncedSuratKeluar: { id: string; nomor_surat: string } | null = null;
    if (typeof data.nomorSuratSertifikat === 'string' && data.nomorSuratSertifikat.trim()) {
      try {
        syncedSuratKeluar = await this.syncCertificateNumberToSuratKeluar(tenantId, userId, {
          tpId: tpId || undefined,
          nomorSurat: data.nomorSuratSertifikat,
          tanggalTerbit: data.tanggalTerbitSertifikat,
          tempatTerbit: data.tempatTerbit,
          durasiJp: data.durasiJp,
          penandatanganNama: data.penandatanganNama,
          penandatanganNip: data.penandatanganNip,
        });
      } catch (err) {
        console.error('[HubinPenilaianService] Gagal sinkronisasi nomor sertifikat ke SuratKeluar:', err);
      }
    }

    this.log(tenantId, userId || null, 'HUBIN_SETTINGS_UPDATE', 'Config', null, {
      target_tp_id: tpId || null,
      assessment_mode: data.assessmentMode,
      surat_keluar_id: syncedSuratKeluar?.id || null,
    });

    await cacheInvalidationService.invalidateHubinCache(tenantId);
    return {
      success: true,
      surat_keluar_synced: Boolean(syncedSuratKeluar),
      surat_keluar_id: syncedSuratKeluar?.id || null,
    };
  }

  async verifyAbsensi(tenantId: string, id: string, requesterId?: string, org?: any) {
    if (requesterId) {
      // For absensi, we need to get the SiswaPkl ID first to check ownership
      const absensi = await prisma.absensiPkl.findFirst({
        where: { id, tenant_id: tenantId }
      });
      if (absensi) {
        await this.ensureOwnership(tenantId, absensi.siswa_pkl_id, requesterId, org);
      }
    }
    
    const res = await prisma.absensiPkl.update({
      where: { id },
      data: {
        is_verified: true,
        verified_by: requesterId,
        verifikasi_at: new Date()
      }
    });
    await cacheInvalidationService.invalidateHubinCache(tenantId);
    return res;
  }

  // --- 5. MANAJEMEN RIWAYAT MoU (MoU History) ---

  async getTefaOrders(tenantId: string, params?: { search?: string; statusProyek?: string; page?: number; limit?: number }) {
    const page = params?.page || 1;
    const limit = params?.limit || 100;
    const skip = (page - 1) * limit;

    const where: any = { tenant_id: tenantId, deleted_at: null };
    if (params?.statusProyek) where.status_proyek = params.statusProyek;
    if (params?.search) {
      where.nama_proyek = { contains: params.search, mode: 'insensitive' };
    }

    const [total, data] = await Promise.all([
      prisma.hubinTefaOrder.count({ where }),
      prisma.hubinTefaOrder.findMany({
        where,
        include: {
          Mitra: { select: { nama: true } }
        },
        orderBy: { created_at: 'desc' },
        skip,
        take: limit
      })
    ]);

    return {
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async createTefaOrder(tenantId: string, data: any, actorUserId?: string | null) {
    const result = await prisma.hubinTefaOrder.create({
      data: {
        ...data,
        tenant_id: tenantId,
        nilai_kontrak: data.nilai_kontrak ? parseFloat(data.nilai_kontrak) : null,
        tanggal_mulai: data.tanggal_mulai ? new Date(data.tanggal_mulai) : null,
        tanggal_target: data.tanggal_target ? new Date(data.tanggal_target) : null
      }
    });
    this.log(tenantId, actorUserId || null, 'HUBIN_TEFA_CREATE', 'HubinTefaOrder', result.id, { nama_proyek: result.nama_proyek });
    return result;
  }

  async updateTefaOrder(tenantId: string, id: string, data: any, actorUserId?: string | null) {
    const updateData = { ...data };
    if (data.nilai_kontrak) updateData.nilai_kontrak = parseFloat(data.nilai_kontrak);
    if (data.tanggal_mulai) updateData.tanggal_mulai = new Date(data.tanggal_mulai);
    if (data.tanggal_target) updateData.tanggal_target = new Date(data.tanggal_target);
    
    const result = await prisma.hubinTefaOrder.update({
      where: { id, tenant_id: tenantId },
      data: updateData
    });
    this.log(tenantId, actorUserId || null, 'HUBIN_TEFA_UPDATE', 'HubinTefaOrder', id, { nama_proyek: result.nama_proyek });
    return result;
  }

  async deleteTefaOrder(tenantId: string, id: string, actorUserId?: string | null) {
    const result = await prisma.hubinTefaOrder.update({
      where: { id, tenant_id: tenantId },
      data: { deleted_at: new Date() }
    });
    this.log(tenantId, actorUserId || null, 'HUBIN_TEFA_DELETE', 'HubinTefaOrder', id, { nama_proyek: result.nama_proyek });
    return result;
  }

  /**
   * Helper: Calculate distance between two points in meters (Haversine formula)
   */
  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371e3; // Earth's radius in meters
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  }

  async getRecentActivity(tenantId: string, limit: number = 15) {
    const logs = await prisma.activityLog.findMany({
      where: {
        tenant_id: tenantId,
        action: { startsWith: 'HUBIN_' }
      },
      orderBy: { created_at: 'desc' },
      take: limit,
      include: {
        User: { select: { full_name: true } }
      }
    });

    return logs.map(log => ({
      id: log.id,
      action: log.action,
      actor: log.User?.full_name || 'System / Anonim',
      entity: log.entity,
      entity_id: log.entity_id,
      metadata: log.metadata ? JSON.parse(log.metadata) : null,
      created_at: log.created_at
    }));
  }

  async verifySiswaPklOwnership(tenantId: string, siswaPklId: string, siswaId: string): Promise<boolean> {
    const pkl = await prisma.siswaPkl.findFirst({
      where: { tenant_id: tenantId, id: siswaPklId, siswa_id: siswaId }
    });
    return !!pkl;
  }

  /**
   * 🏭 BATCH UPSERT NILAI PKL (HARD SKILL, SOFT SKILL, ABSENSI, & CERTIFICATE INFO)
   * Formula: Nilai Akhir PKL = Rata-rata (3 Hard Skills + 5 Soft Skills)
   * Integrasi Otomatis: Menyinkronkan Nilai Akhir & Deskripsi TP ke tabel NilaiSiswa (Mapel PKL)
   */
  async upsertNilaiPklBatch(
    tenantId: string,
    scores: Array<{
      siswa_pkl_id: string;
      instruktur_nama?: string | null;
      penanggung_jawab_nama?: string | null;
      alamat_dudi?: string | null;
      hard_kompetensi_teknis?: number | null;
      hard_sop_k3lh?: number | null;
      hard_alur_bisnis?: number | null;
      soft_kedisiplinan?: number | null;
      soft_kerajinan_inisiatif?: number | null;
      soft_kerjasama?: number | null;
      soft_kejujuran?: number | null;
      soft_tanggung_jawab?: number | null;
      catatan_pkl?: string | null;
      sakit_pkl?: number | null;
      izin_pkl?: number | null;
      alpa_pkl?: number | null;
      nomor_sertifikat?: string | null;
      deskripsi_tp?: string | null;
      tahun_pelajaran_id?: string | null;
      semester_id?: string | null;
      nilai_laporan?: number | null;
      nilai_sidang?: number | null;
      sidang_materi?: number | null;
      sidang_komunikasi?: number | null;
      sidang_portofolio?: number | null;
      sidang_sikap?: number | null;
      penguji_nama?: string | null;
      penguji_id?: string | null;
      catatan_sidang?: string | null;
      tanggal_sidang?: string | null;
      ttd_siswa?: string | null;
      waktu_ttd_siswa?: string | null;
    }>
  ) {
    // 1. Fetch relevant SiswaPkl records to identify Siswa and Academic Context
    const pklIds = scores.map((s) => s.siswa_pkl_id);
    const pklRecords = await prisma.siswaPkl.findMany({
      where: { id: { in: pklIds }, tenant_id: tenantId },
      include: {
        Siswa: { select: { id: true, kelas_id: true, tahun_pelajaran_id: true, semester_id: true } },
        SiswaAkademik: { select: { id: true, kelas_id: true, tahun_pelajaran_id: true, semester_id: true } },
      },
    });
    const pklMap = new Map(pklRecords.map((r) => [r.id, r]));

    // 2. Resolve Mapel PKL for this tenant
    let mapelPkl = await prisma.mapel.findFirst({
      where: {
        tenant_id: tenantId,
        OR: [
          { kode_mapel: { equals: 'PKL', mode: 'insensitive' } },
          { nama_mapel: { contains: 'Praktik Kerja', mode: 'insensitive' } },
        ],
      },
    });

    if (!mapelPkl) {
      try {
        mapelPkl = await prisma.mapel.create({
          data: {
            tenant_id: tenantId,
            nama_mapel: 'Praktik Kerja Lapangan',
            kode_mapel: 'PKL',
            tingkat: 12,
            kelompok_mapel: 'KEJURUAN',
          },
        });
      } catch (err) {
        mapelPkl = await prisma.mapel.findFirst({
          where: { tenant_id: tenantId, kode_mapel: 'PKL' },
        });
      }
    }

    // 3. Fallback active academic context & Assessment Scheme Configurations
    const targetTpId = scores.find(s => s.tahun_pelajaran_id)?.tahun_pelajaran_id || null;
    const [
      activeTp, 
      activeSem, 
      configAssessmentMode, 
      configWeightDudi, 
      configWeightLaporan, 
      configWeightSidang,
      tpAssessmentMode,
      tpWeightDudi,
      tpWeightLaporan,
      tpWeightSidang,
      hubinSettingRow
    ] = await Promise.all([
      prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true } }),
      prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true } }),
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_ASSESSMENT_MODE' } }),
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_WEIGHT_DUDI' } }),
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_WEIGHT_LAPORAN' } }),
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_WEIGHT_SIDANG' } }),
      targetTpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_ASSESSMENT_MODE_${targetTpId}` } }) : null,
      targetTpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_WEIGHT_DUDI_${targetTpId}` } }) : null,
      targetTpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_WEIGHT_LAPORAN_${targetTpId}` } }) : null,
      targetTpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_WEIGHT_SIDANG_${targetTpId}` } }) : null,
      targetTpId ? prisma.hubinSetting.findUnique({ where: { tenant_id_tahun_pelajaran_id: { tenant_id: tenantId, tahun_pelajaran_id: targetTpId } } }) : null,
    ]);

    const assessmentMode = (hubinSettingRow?.assessment_mode || tpAssessmentMode?.value || configAssessmentMode?.value as 'DUDI_ONLY' | 'COMPOSITE') || 'DUDI_ONLY';
    const weightDudi = hubinSettingRow?.weight_dudi ?? (tpWeightDudi ? Number(tpWeightDudi.value) : (configWeightDudi ? Number(configWeightDudi.value) : 70));
    const weightLaporan = hubinSettingRow?.weight_laporan ?? (tpWeightLaporan ? Number(tpWeightLaporan.value) : (configWeightLaporan ? Number(configWeightLaporan.value) : 15));
    const weightSidang = hubinSettingRow?.weight_sidang ?? (tpWeightSidang ? Number(tpWeightSidang.value) : (configWeightSidang ? Number(configWeightSidang.value) : 15));

    const operations: any[] = [];

    for (const item of scores) {
      if (!item?.siswa_pkl_id) continue;
      const pklRec = pklMap.get(item.siswa_pkl_id);
      if (!pklRec) continue;

      // 1. Collect non-null grades to compute Nilai DUDI (8 Aspek) with fallback to existing DB values
      const hardTeknis = item.hard_kompetensi_teknis !== undefined ? item.hard_kompetensi_teknis : pklRec.hard_kompetensi_teknis;
      const hardSop = item.hard_sop_k3lh !== undefined ? item.hard_sop_k3lh : pklRec.hard_sop_k3lh;
      const hardBisnis = item.hard_alur_bisnis !== undefined ? item.hard_alur_bisnis : pklRec.hard_alur_bisnis;
      const softDisiplin = item.soft_kedisiplinan !== undefined ? item.soft_kedisiplinan : pklRec.soft_kedisiplinan;
      const softInisiatif = item.soft_kerajinan_inisiatif !== undefined ? item.soft_kerajinan_inisiatif : pklRec.soft_kerajinan_inisiatif;
      const softKerjasama = item.soft_kerjasama !== undefined ? item.soft_kerjasama : pklRec.soft_kerjasama;
      const softKejujuran = item.soft_kejujuran !== undefined ? item.soft_kejujuran : pklRec.soft_kejujuran;
      const softTanggungJawab = item.soft_tanggung_jawab !== undefined ? item.soft_tanggung_jawab : pklRec.soft_tanggung_jawab;

      const resolvedInstrukturNama = item.instruktur_nama !== undefined ? item.instruktur_nama : pklRec.instruktur_nama;
      const resolvedPimpinanNama = item.penanggung_jawab_nama !== undefined ? item.penanggung_jawab_nama : pklRec.penanggung_jawab_nama;

      const dudiGradeList = [
        hardTeknis,
        hardSop,
        hardBisnis,
        softDisiplin,
        softInisiatif,
        softKerjasama,
        softKejujuran,
        softTanggungJawab,
      ].filter((v): v is number => v !== null && v !== undefined && !isNaN(Number(v)) && Number(v) > 0);

      const prevNilaiJson = (pklRec.nilai_json as Record<string, any>) || {};

      // Hanya simpan rata-rata DUDI jika memang ada komponen nilai DUDI yang terisi (jangan mewarisi dudi_avg basi saat 8 aspek kosong!)
      const dudiAvg = dudiGradeList.length > 0
        ? Number((dudiGradeList.reduce((acc, curr) => acc + Number(curr), 0) / dudiGradeList.length).toFixed(2))
        : null;

      const isDudiAll8Filled = dudiGradeList.length === 8;
      const hasPimpinanAndInstruktur =
        typeof resolvedPimpinanNama === 'string' && resolvedPimpinanNama.trim().length > 0 &&
        typeof resolvedInstrukturNama === 'string' && resolvedInstrukturNama.trim().length > 0;
      const isDudiFullyComplete = isDudiAll8Filled && hasPimpinanAndInstruktur;

      // 2. Resolve Laporan, Sidang, and Penguji from payload or existing nilai_json

      const nilaiLaporan = item.nilai_laporan !== undefined 
        ? item.nilai_laporan 
        : (prevNilaiJson.nilai_laporan ?? null);

      const sidangMateri = item.sidang_materi !== undefined
        ? item.sidang_materi
        : (prevNilaiJson.sidang_materi ?? null);

      const sidangKomunikasi = item.sidang_komunikasi !== undefined
        ? item.sidang_komunikasi
        : (prevNilaiJson.sidang_komunikasi ?? null);

      const sidangPortofolio = item.sidang_portofolio !== undefined
        ? item.sidang_portofolio
        : (prevNilaiJson.sidang_portofolio ?? null);

      const sidangSikap = item.sidang_sikap !== undefined
        ? item.sidang_sikap
        : (prevNilaiJson.sidang_sikap ?? null);

      const aspekList = [sidangMateri, sidangKomunikasi, sidangPortofolio, sidangSikap]
        .filter((v): v is number => v !== null && v !== undefined && !isNaN(Number(v)) && Number(v) > 0);

      // Hitung nilai sidang HANYA dari 4 aspek sidang yang terisi (jangan menyimpan nilai_sidang tanpa aspek!)
      let computedNilaiSidang: number | null = null;
      if (aspekList.length > 0) {
        let tScore = 0;
        let tWeight = 0;
        if (sidangMateri !== null && sidangMateri !== undefined && !isNaN(Number(sidangMateri)) && Number(sidangMateri) > 0) {
          tScore += Number(sidangMateri) * 40;
          tWeight += 40;
        }
        if (sidangKomunikasi !== null && sidangKomunikasi !== undefined && !isNaN(Number(sidangKomunikasi)) && Number(sidangKomunikasi) > 0) {
          tScore += Number(sidangKomunikasi) * 25;
          tWeight += 25;
        }
        if (sidangPortofolio !== null && sidangPortofolio !== undefined && !isNaN(Number(sidangPortofolio)) && Number(sidangPortofolio) > 0) {
          tScore += Number(sidangPortofolio) * 20;
          tWeight += 20;
        }
        if (sidangSikap !== null && sidangSikap !== undefined && !isNaN(Number(sidangSikap)) && Number(sidangSikap) > 0) {
          tScore += Number(sidangSikap) * 15;
          tWeight += 15;
        }
        if (tWeight > 0) {
          computedNilaiSidang = Number((tScore / tWeight).toFixed(1));
        }
      }

      const isSidangAll4Filled = aspekList.length === 4;
      const nilaiSidang = computedNilaiSidang;

      const pengujiNama = item.penguji_nama !== undefined 
        ? item.penguji_nama 
        : (prevNilaiJson.penguji_nama ?? null);

      const pengujiId = item.penguji_id !== undefined 
        ? item.penguji_id 
        : (prevNilaiJson.penguji_id ?? null);

      const catatanSidang = item.catatan_sidang !== undefined 
        ? item.catatan_sidang 
        : (prevNilaiJson.catatan_sidang ?? null);

      const ttdSiswa = item.ttd_siswa !== undefined
        ? item.ttd_siswa
        : (prevNilaiJson.ttd_siswa ?? null);

      const waktuTtdSiswa = item.waktu_ttd_siswa !== undefined
        ? item.waktu_ttd_siswa
        : (item.ttd_siswa ? (prevNilaiJson.waktu_ttd_siswa || new Date().toISOString()) : (prevNilaiJson.waktu_ttd_siswa ?? null));

      const tanggalSidang = item.tanggal_sidang !== undefined
        ? item.tanggal_sidang
        : prevNilaiJson.tanggal_sidang
        ? prevNilaiJson.tanggal_sidang
        : (nilaiSidang !== null || ttdSiswa)
        ? (waktuTtdSiswa ? String(waktuTtdSiswa).slice(0, 10) : new Date().toISOString().slice(0, 10))
        : null;

      const updatedNilaiJson = {
        ...prevNilaiJson,
        dudi_avg: dudiAvg,
        nilai_laporan: nilaiLaporan,
        nilai_sidang: nilaiSidang,
        sidang_materi: sidangMateri,
        sidang_komunikasi: sidangKomunikasi,
        sidang_portofolio: sidangPortofolio,
        sidang_sikap: sidangSikap,
        penguji_nama: pengujiNama,
        penguji_id: pengujiId,
        catatan_sidang: catatanSidang,
        tanggal_sidang: tanggalSidang,
        ttd_siswa: ttdSiswa,
        waktu_ttd_siswa: waktuTtdSiswa,
      };

      // 3. Compute Nilai Akhir with Smart Dynamic Proportional Fallback
      let nilaiAkhir: number | null = null;
      let predikat: string | null = null;

      if (assessmentMode === 'COMPOSITE') {
        let totalWeightedScore = 0;
        let totalActiveWeights = 0;

        if (dudiAvg !== null) {
          totalWeightedScore += dudiAvg * weightDudi;
          totalActiveWeights += weightDudi;
        }
        if (nilaiLaporan !== null && !isNaN(nilaiLaporan)) {
          totalWeightedScore += Number(nilaiLaporan) * weightLaporan;
          totalActiveWeights += weightLaporan;
        }
        if (nilaiSidang !== null && !isNaN(nilaiSidang)) {
          totalWeightedScore += Number(nilaiSidang) * weightSidang;
          totalActiveWeights += weightSidang;
        }

        if (totalActiveWeights > 0) {
          nilaiAkhir = Number((totalWeightedScore / totalActiveWeights).toFixed(2));
        }
      } else if (assessmentMode === 'DUDI_SIDANG') {
        let totalWeightedScore = 0;
        let totalActiveWeights = 0;

        if (dudiAvg !== null) {
          totalWeightedScore += dudiAvg * weightDudi;
          totalActiveWeights += weightDudi;
        }
        if (nilaiSidang !== null && !isNaN(nilaiSidang)) {
          totalWeightedScore += Number(nilaiSidang) * weightSidang;
          totalActiveWeights += weightSidang;
        }

        if (totalActiveWeights > 0) {
          nilaiAkhir = Number((totalWeightedScore / totalActiveWeights).toFixed(2));
        }
      } else {
        // DUDI_ONLY
        nilaiAkhir = dudiAvg;
      }

      if (nilaiAkhir !== null) {
        if (nilaiAkhir >= 90) predikat = 'Sangat Baik';
        else if (nilaiAkhir >= 80) predikat = 'Baik';
        else if (nilaiAkhir >= 70) predikat = 'Cukup';
        else predikat = 'Kurang';
      }

      // 4. Update SiswaPkl record (including nilai_json)
      // Status SELESAI hanya diberikan jika seluruh 8 aspek nilai DUDI + Nama Pimpinan + Nama Instruktur terisi lengkap,
      // komponen Sidang/Laporan sesuai mode penilaian lengkap, serta nilai akhir tuntas (>= 70, predikat != Kurang)
      const isLaporanValid =
        assessmentMode !== 'COMPOSITE' ||
        (nilaiLaporan !== null && !isNaN(Number(nilaiLaporan)) && Number(nilaiLaporan) > 0);
      const isEligibleForSelesai =
        isDudiFullyComplete &&
        (assessmentMode === 'DUDI_ONLY' || isSidangAll4Filled) &&
        isLaporanValid &&
        nilaiAkhir !== null &&
        nilaiAkhir >= 70 &&
        predikat !== null &&
        predikat !== 'Kurang';

      operations.push(
        prisma.siswaPkl.update({
          where: { id: item.siswa_pkl_id },
          data: {
            status: isEligibleForSelesai ? 'SELESAI' : 'AKTIF',
            instruktur_nama: item.instruktur_nama !== undefined ? item.instruktur_nama : undefined,
            penanggung_jawab_nama: item.penanggung_jawab_nama !== undefined ? item.penanggung_jawab_nama : undefined,
            alamat_dudi: item.alamat_dudi !== undefined ? item.alamat_dudi : undefined,
            hard_kompetensi_teknis: item.hard_kompetensi_teknis !== undefined ? item.hard_kompetensi_teknis : undefined,
            hard_sop_k3lh: item.hard_sop_k3lh !== undefined ? item.hard_sop_k3lh : undefined,
            hard_alur_bisnis: item.hard_alur_bisnis !== undefined ? item.hard_alur_bisnis : undefined,
            soft_kedisiplinan: item.soft_kedisiplinan !== undefined ? item.soft_kedisiplinan : undefined,
            soft_kerajinan_inisiatif: item.soft_kerajinan_inisiatif !== undefined ? item.soft_kerajinan_inisiatif : undefined,
            soft_kerjasama: item.soft_kerjasama !== undefined ? item.soft_kerjasama : undefined,
            soft_kejujuran: item.soft_kejujuran !== undefined ? item.soft_kejujuran : undefined,
            soft_tanggung_jawab: item.soft_tanggung_jawab !== undefined ? item.soft_tanggung_jawab : undefined,
            nilai_akhir_pkl: nilaiAkhir,
            predikat_pkl: predikat,
            catatan_pkl: item.catatan_pkl !== undefined ? item.catatan_pkl : undefined,
            sakit_pkl: item.sakit_pkl !== undefined ? item.sakit_pkl : undefined,
            izin_pkl: item.izin_pkl !== undefined ? item.izin_pkl : undefined,
            alpa_pkl: item.alpa_pkl !== undefined ? item.alpa_pkl : undefined,
            nomor_sertifikat: item.nomor_sertifikat !== undefined ? item.nomor_sertifikat : undefined,
            deskripsi_tp: item.deskripsi_tp !== undefined ? item.deskripsi_tp : undefined,
            nilai_json: updatedNilaiJson,
          },
        })
      );

      // Auto-Sync to NilaiSiswa for academic report card
      if (nilaiAkhir !== null && mapelPkl) {
        const pklRec = pklMap.get(item.siswa_pkl_id);
        
        // Proteksi Mutasi: Jika record ini berstatus SELESAI karena mutasi dan siswa masih punya penempatan AKTIF,
        // jangan jadikan record mutasi lama ini sebagai penentu nilai rapor semester siswa.
        const isMutatedRecord = pklRec?.status === 'SELESAI' && pklRec?.catatan_pkl?.includes('Mutasi:');
        const hasActiveRecordInBatch = scores.some(s => {
          const r = pklMap.get(s.siswa_pkl_id);
          return r && r.siswa_id === pklRec?.siswa_id && r.status === 'AKTIF';
        });

        if (!isMutatedRecord || !hasActiveRecordInBatch) {
          const targetSiswaId = pklRec?.siswa_id;
          const targetTpId =
            item.tahun_pelajaran_id ||
            pklRec?.SiswaAkademik?.tahun_pelajaran_id ||
            pklRec?.Siswa?.tahun_pelajaran_id ||
            activeTp?.id;
          const targetSemId =
            item.semester_id ||
            pklRec?.SiswaAkademik?.semester_id ||
            pklRec?.Siswa?.semester_id ||
            activeSem?.id;

          if (targetSiswaId && targetTpId && targetSemId) {
            operations.push(
              prisma.nilaiSiswa.upsert({
                where: {
                  siswa_id_mapel_id_tahun_pelajaran_id_semester_id: {
                    siswa_id: targetSiswaId,
                    mapel_id: mapelPkl.id,
                    tahun_pelajaran_id: targetTpId,
                    semester_id: targetSemId,
                  },
                },
                update: {
                  nilai: nilaiAkhir,
                  nilai_akhir_sumatif: nilaiAkhir,
                  nilai_rapor_final: nilaiAkhir,
                  capaian_kompetensi: item.deskripsi_tp ?? undefined,
                  catatan_deskripsi: item.catatan_pkl ?? undefined,
                },
                create: {
                  tenant_id: tenantId,
                  siswa_id: targetSiswaId,
                  mapel_id: mapelPkl.id,
                  tahun_pelajaran_id: targetTpId,
                  semester_id: targetSemId,
                  nilai: nilaiAkhir,
                  nilai_akhir_sumatif: nilaiAkhir,
                  nilai_rapor_final: nilaiAkhir,
                  capaian_kompetensi: item.deskripsi_tp ?? null,
                  catatan_deskripsi: item.catatan_pkl ?? null,
                },
              })
            );
          }
        }
      } else if (nilaiAkhir === null && mapelPkl && pklRec?.nilai_akhir_pkl !== null) {
        // HANYA jika nilai sebelumnya ada lalu dikosongkan/direset oleh guru,
        // hapus entri nilai rapor PKL siswa agar bersih
        const targetSiswaId = pklRec?.siswa_id;
        const targetTpId =
          item.tahun_pelajaran_id ||
          pklRec?.SiswaAkademik?.tahun_pelajaran_id ||
          pklRec?.Siswa?.tahun_pelajaran_id ||
          activeTp?.id;
        const targetSemId =
          item.semester_id ||
          pklRec?.SiswaAkademik?.semester_id ||
          pklRec?.Siswa?.semester_id ||
          activeSem?.id;

        if (targetSiswaId && targetTpId && targetSemId) {
          operations.push(
            prisma.nilaiSiswa.deleteMany({
              where: {
                tenant_id: tenantId,
                siswa_id: targetSiswaId,
                mapel_id: mapelPkl.id,
                tahun_pelajaran_id: targetTpId,
                semester_id: targetSemId,
              },
            })
          );
        }
      }
    }

    if (operations.length === 0) {
      return [];
    }

    const results = await prisma.$transaction(operations);

    // Auto Invalidate PKL, Hubin and Rapor Caches
    void cacheInvalidationService.invalidatePklCache(tenantId);
    void cacheInvalidationService.invalidateHubinCache(tenantId);
    void cacheInvalidationService.invalidateRaporCache(tenantId);
    return results;
  }

  /**
   * ⚡ GET REKAP PKL SISWA (WITH FAST-PATH REDIS CACHING)
   */
  async getRekapPklSiswa(
    tenantId: string,
    params?: { 
      kelas_id?: string; 
      status?: string; 
      search?: string;
      tahun_pelajaran_id?: string;
      semester_id?: string;
      pembimbing_id?: string;
    },
    userId?: string,
    org?: any
  ) {
    const scopeKey = org?.is_unit_restricted && Array.isArray(org.unit_ids) 
      ? org.unit_ids.sort().join(',') 
      : (Array.isArray(org?.kelas_ids) && org.kelas_ids.length > 0 ? org.kelas_ids.sort().join(',') : 'all_units');
    const userScopeKey = userId || 'public';
    const cacheKey = `hubin:${tenantId}:pkl_rekap_v2:${params?.kelas_id || 'all'}:${params?.tahun_pelajaran_id || 'all'}:${params?.semester_id || 'all'}:${params?.pembimbing_id || 'all'}:${params?.status || 'all'}:${params?.search || 'all'}:${scopeKey}:${userScopeKey}`;

    return await cacheService.getOrSet(
      cacheKey,
      async () => {
        const where: any = { tenant_id: tenantId };
        const statusMode = params?.status || 'ELIGIBLE';

        if (statusMode === 'ELIGIBLE' || statusMode === 'FLEXIBLE') {
          where.status = { in: ['AKTIF', 'SELESAI'] };
        } else if (statusMode !== 'ALL') {
          where.status = statusMode;
        }

        const andConditions: any[] = [];

        if (params?.pembimbing_id) {
          where.pembimbing_id = params.pembimbing_id;
        } else {
          // Enterprise Scoping: Unit/Jurusan restriction for Kaprog, Kelas restriction for Walikelas
          if (org && org.tenant_wide !== true) {
            const user = userId ? await prisma.user.findUnique({
              where: { id: userId },
              include: { Guru: true }
            }) : null;

            if (org.is_unit_restricted === true && Array.isArray(org.unit_ids) && org.unit_ids.length > 0) {
              const scopeOr: any[] = [
                {
                  Siswa: {
                    OR: [
                      { jurusan_id: { in: org.unit_ids } },
                      { Kelas: { jurusan_id: { in: org.unit_ids } } }
                    ]
                  }
                }
              ];
              if (user?.Guru?.id) {
                scopeOr.push({ pembimbing_id: user.Guru.id });
                scopeOr.push({ nilai_json: { path: ['penguji_id'], equals: user.Guru.id } });
              }
              andConditions.push({ OR: scopeOr });
            } else if (Array.isArray(org.kelas_ids) && org.kelas_ids.length > 0) {
              const scopeOr: any[] = [
                {
                  Siswa: {
                    kelas_id: { in: org.kelas_ids }
                  }
                }
              ];
              if (user?.Guru?.id) {
                scopeOr.push({ pembimbing_id: user.Guru.id });
                scopeOr.push({ nilai_json: { path: ['penguji_id'], equals: user.Guru.id } });
              }
              andConditions.push({ OR: scopeOr });
            }
          } else if (userId) {
            // Fallback legacy checking
            const user = await prisma.user.findUnique({
              where: { id: userId },
              include: {
                Guru: true,
                Role: true,
                organizationalAssignments: {
                  where: { is_active: true },
                  include: { Position: true }
                }
              }
            });
            const isGlobal = user?.Role?.name === 'ADMIN' || user?.organizationalAssignments?.some((oa: any) => oa.Position?.code === 'HUBIN');
            const kaprogAssignments = user?.organizationalAssignments?.filter((oa: any) => oa.Position?.code === 'KAPROG' && oa.unit_id);
            const walikelasAssignments = user?.organizationalAssignments?.filter((oa: any) => 
              (oa.Position?.code === 'WALIKELAS' || oa.Position?.code === 'WALI_KELAS') && oa.kelas_id
            );
            if (!isGlobal) {
              if (kaprogAssignments && kaprogAssignments.length > 0) {
                const unitIds = kaprogAssignments.map((a: any) => a.unit_id);
                const scopeOr: any[] = [
                  {
                    Siswa: {
                      OR: [
                        { jurusan_id: { in: unitIds } },
                        { Kelas: { jurusan_id: { in: unitIds } } }
                      ]
                    }
                  }
                ];
                if (user?.Guru?.id) {
                  scopeOr.push({ pembimbing_id: user.Guru.id });
                  scopeOr.push({ nilai_json: { path: ['penguji_id'], equals: user.Guru.id } });
                }
                andConditions.push({ OR: scopeOr });
              } else if (walikelasAssignments && walikelasAssignments.length > 0) {
                const kelasIds = walikelasAssignments.map((a: any) => a.kelas_id);
                const scopeOr: any[] = [
                  {
                    Siswa: {
                      kelas_id: { in: kelasIds }
                    }
                  }
                ];
                if (user?.Guru?.id) {
                  scopeOr.push({ pembimbing_id: user.Guru.id });
                  scopeOr.push({ nilai_json: { path: ['penguji_id'], equals: user.Guru.id } });
                }
                andConditions.push({ OR: scopeOr });
              }
            }
          }
        }

        if (params?.kelas_id) {
          where.Siswa = { ...where.Siswa, kelas_id: params.kelas_id };
        }
        if (params?.search) {
          where.Siswa = {
            ...where.Siswa,
            nama_siswa: { contains: params.search, mode: 'insensitive' },
          };
        }

        if (params?.tahun_pelajaran_id || params?.semester_id) {
          const academicCondition: any = {};
          if (params.tahun_pelajaran_id) academicCondition.tahun_pelajaran_id = params.tahun_pelajaran_id;
          if (params.semester_id) academicCondition.semester_id = params.semester_id;

          andConditions.push({
            OR: [
              { SiswaAkademik: academicCondition },
              {
                AND: [
                  { siswa_akademik_id: null },
                  { Siswa: academicCondition }
                ]
              }
            ]
          });
        }

        // Wajib: hanya siswa berstatus akademik AKTIF
        andConditions.push(ACTIVE_PKL_STUDENT_FILTER);

        if (andConditions.length > 0) {
          where.AND = andConditions;
        }

        let list = await prisma.siswaPkl.findMany({
          where,
          include: {
            Siswa: {
              select: {
                id: true,
                nama_siswa: true,
                nis: true,
                nisn: true,
                tempat_lahir: true,
                tanggal_lahir: true,
                foto: true,
                status: true,
                alasan_keluar: true,
                kelas_id: true,
                jurusan_id: true,
                Jurusan: { select: { id: true, nama: true, singkatan: true } },
                Kelas: { select: { id: true, nama_kelas: true, jurusan_id: true } },
              },
            },
            SiswaAkademik: {
              select: {
                id: true,
                kelas_id: true,
                tahun_pelajaran_id: true,
                semester_id: true,
                kelas: { select: { id: true, nama_kelas: true, jurusan_id: true } },
                tahunPelajaran: { select: { id: true, tahun: true } },
                semester: { select: { id: true, nama_semester: true } },
              },
            },
            Mitra: { select: { id: true, nama: true, alamat: true } },
            Pembimbing: { select: { id: true, nama_guru: true, nip: true, foto: true } },
          },
          orderBy: { Siswa: { nama_siswa: 'asc' } },
        });

        // Mode Fleksibel: Menampilkan siswa aktif maupun siswa yang sudah selesai (siap dinilai).
        // Setiap siswa hanya tampil 1 baris penempatan valid:
        // 1. Utamakan penempatan yang berstatus AKTIF
        // 2. Jika tidak ada yang AKTIF, ambil penempatan SELESAI terbaru (bukan mutasi lama)
        if (statusMode === 'ELIGIBLE' || statusMode === 'FLEXIBLE') {
          const studentPlacementMap = new Map<string, typeof list[0]>();
          for (const item of list) {
            const existing = studentPlacementMap.get(item.siswa_id);
            if (!existing) {
              studentPlacementMap.set(item.siswa_id, item);
            } else {
              if (item.status === 'AKTIF' && existing.status !== 'AKTIF') {
                studentPlacementMap.set(item.siswa_id, item);
              } else if (existing.status === 'AKTIF' && item.status !== 'AKTIF') {
                // Pertahankan record aktif
              } else {
                const itemTime = item.tanggal_mulai ? new Date(item.tanggal_mulai).getTime() : new Date(item.created_at).getTime();
                const existingTime = existing.tanggal_mulai ? new Date(existing.tanggal_mulai).getTime() : new Date(existing.created_at).getTime();
                if (itemTime > existingTime) {
                  studentPlacementMap.set(item.siswa_id, item);
                }
              }
            }
          }
          list = Array.from(studentPlacementMap.values());
          list.sort((a, b) => (a.Siswa?.nama_siswa || '').localeCompare(b.Siswa?.nama_siswa || ''));
        } else if (statusMode === 'SELESAI') {
          // Jika filter khusus SELESAI: jangan sertakan record mutasi dari siswa yang saat ini masih AKTIF di DUDI baru
          const activePlacements = await prisma.siswaPkl.findMany({
            where: {
              tenant_id: tenantId,
              status: 'AKTIF',
            },
            select: { siswa_id: true },
          });
          const activeSiswaIdSet = new Set(activePlacements.map((p) => p.siswa_id));
          list = list.filter((item) => {
            const isMutatedOld = item.catatan_pkl?.includes('Mutasi:') && activeSiswaIdSet.has(item.siswa_id);
            return !isMutatedOld;
          });
        }

        // Agregasi otomatis dari riwayat presensi harian siswa (AbsensiPkl)
        const pklIds = list.map((item) => item.id);
        const absensiCounts = pklIds.length > 0 ? await prisma.absensiPkl.groupBy({
          by: ['siswa_pkl_id', 'status'],
          where: {
            tenant_id: tenantId,
            siswa_pkl_id: { in: pklIds },
          },
          _count: {
            id: true,
          },
        }) : [];

        const countMap = new Map<string, { sakit: number; izin: number; alpa: number; hadir: number }>();
        for (const row of absensiCounts) {
          if (!countMap.has(row.siswa_pkl_id)) {
            countMap.set(row.siswa_pkl_id, { sakit: 0, izin: 0, alpa: 0, hadir: 0 });
          }
          const c = countMap.get(row.siswa_pkl_id)!;
          const st = (row.status || '').toUpperCase();
          if (st === 'SAKIT') c.sakit += row._count.id;
          else if (st === 'IZIN') c.izin += row._count.id;
          else if (st === 'ALPA') c.alpa += row._count.id;
          else if (st === 'HADIR' || st === 'TERLAMBAT') c.hadir += row._count.id;
        }

        const pengujiIds = Array.from(
          new Set(
            list
              .map((item) => (item.nilai_json as any)?.penguji_id)
              .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          )
        );
        const pengujiGurus = pengujiIds.length > 0
          ? await prisma.guru.findMany({
              where: { id: { in: pengujiIds }, tenant_id: tenantId },
              select: { id: true, foto: true },
            })
          : [];
        const pengujiFotoMap = new Map<string, string | null>(
          pengujiGurus.map((g) => [g.id, g.foto || null])
        );

        const enrichedList = list.map((item) => {
          const stats = countMap.get(item.id) || { sakit: 0, izin: 0, alpa: 0, hadir: 0 };
          const pId = (item.nilai_json as any)?.penguji_id;
          return {
            ...item,
            pembimbing_foto: item.Pembimbing?.foto || null,
            penguji_foto: pId ? (pengujiFotoMap.get(pId) || null) : null,
            siswa_status: item.Siswa?.status || 'AKTIF',
            siswa_alasan_keluar: item.Siswa?.alasan_keluar || null,
            pkl_sanggah: (item.nilai_json as any)?.pkl_sanggah || null,
            auto_sakit: stats.sakit,
            auto_izin: stats.izin,
            auto_alpa: stats.alpa,
            auto_hadir: stats.hadir,
            sakit_pkl: item.sakit_pkl !== null && item.sakit_pkl !== undefined && item.sakit_pkl > 0 ? item.sakit_pkl : stats.sakit,
            izin_pkl: item.izin_pkl !== null && item.izin_pkl !== undefined && item.izin_pkl > 0 ? item.izin_pkl : stats.izin,
            alpa_pkl: item.alpa_pkl !== null && item.alpa_pkl !== undefined && item.alpa_pkl > 0 ? item.alpa_pkl : stats.alpa,
          };
        });

        return enrichedList;
      },
      CACHE_TTL.DASHBOARD
    );
  }

  /**
   * 📜 SETTING DESKRIPSI TP DUDI (OLEH KAPROG / KAJUR)
   */
  async upsertSettingDeskripsiPkl(
    tenantId: string,
    data: { mitra_id: string; jurusan_id?: string | null; tahun_pelajaran_id?: string | null; deskripsi_tp: string }
  ) {
    const targetJurusanId = data.jurusan_id || null;

    let targetTpId = data.tahun_pelajaran_id || null;
    if (!targetTpId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      targetTpId = activeTp?.id || null;
    }

    // Cari rekaman deskripsi TP eksisting untuk kombinasi tenant + mitra + jurusan + tahun_pelajaran
    const existing = await prisma.settingDeskripsiPkl.findFirst({
      where: {
        tenant_id: tenantId,
        mitra_id: data.mitra_id,
        jurusan_id: targetJurusanId,
        tahun_pelajaran_id: targetTpId,
      },
    });

    let result;
    if (existing) {
      result = await prisma.settingDeskripsiPkl.update({
        where: { id: existing.id },
        data: { deskripsi_tp: data.deskripsi_tp },
      });
    } else {
      result = await prisma.settingDeskripsiPkl.create({
        data: {
          tenant_id: tenantId,
          mitra_id: data.mitra_id,
          jurusan_id: targetJurusanId,
          tahun_pelajaran_id: targetTpId,
          deskripsi_tp: data.deskripsi_tp,
        },
      });
    }

    void cacheInvalidationService.invalidatePklCache(tenantId);
    void cacheInvalidationService.invalidateHubinCache(tenantId);
    void cacheInvalidationService.invalidateRaporCache(tenantId);
    return result;
  }

  async rolloverSettingDeskripsiPkl(
    tenantId: string,
    params: {
      jurusan_id?: string;
      to_tahun_pelajaran_id?: string;
      from_tahun_pelajaran_id?: string;
    }
  ) {
    const { jurusan_id, to_tahun_pelajaran_id, from_tahun_pelajaran_id } = params;

    let targetTpId = to_tahun_pelajaran_id;
    if (!targetTpId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      targetTpId = activeTp?.id;
    }

    if (!targetTpId) {
      throw new Error('Tahun pelajaran tujuan tidak valid atau belum aktif');
    }

    let sourceTpId = from_tahun_pelajaran_id;
    if (!sourceTpId) {
      const currentTp = await prisma.tahunPelajaran.findUnique({
        where: { id: targetTpId },
        select: { created_at: true },
      });
      const previousTp = await prisma.tahunPelajaran.findFirst({
        where: {
          tenant_id: tenantId,
          id: { not: targetTpId },
          created_at: { lt: currentTp?.created_at || new Date() },
        },
        orderBy: { created_at: 'desc' },
        select: { id: true },
      });
      sourceTpId = previousTp?.id;
    }

    if (!sourceTpId) {
      const anyTp = await prisma.settingDeskripsiPkl.findFirst({
        where: {
          tenant_id: tenantId,
          ...(jurusan_id ? { jurusan_id } : {}),
          tahun_pelajaran_id: { not: targetTpId },
        },
        select: { tahun_pelajaran_id: true },
      });
      sourceTpId = anyTp?.tahun_pelajaran_id || undefined;
    }

    if (!sourceTpId) {
      return { count: 0, message: 'Tidak ditemukan riwayat rumusan TP dari tahun sebelumnya' };
    }

    const sourceRecords = await prisma.settingDeskripsiPkl.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: sourceTpId,
        ...(jurusan_id ? { jurusan_id } : {}),
        deskripsi_tp: { not: '' },
      },
    });

    if (sourceRecords.length === 0) {
      return { count: 0, message: 'Tidak ada rumusan TP yang dapat disalin dari tahun sumber' };
    }

    const existingTargetRecords = await prisma.settingDeskripsiPkl.findMany({
      where: {
        tenant_id: tenantId,
        tahun_pelajaran_id: targetTpId,
        ...(jurusan_id ? { jurusan_id } : {}),
      },
      select: { mitra_id: true },
    });
    const existingMitraSet = new Set(existingTargetRecords.map((r) => r.mitra_id));

    const toCreate = sourceRecords.filter((r) => !existingMitraSet.has(r.mitra_id));

    let createdCount = 0;
    for (const item of toCreate) {
      await prisma.settingDeskripsiPkl.create({
        data: {
          tenant_id: tenantId,
          mitra_id: item.mitra_id,
          jurusan_id: item.jurusan_id,
          tahun_pelajaran_id: targetTpId,
          deskripsi_tp: item.deskripsi_tp,
        },
      });
      createdCount++;
    }

    void cacheInvalidationService.invalidatePklCache(tenantId);
    void cacheInvalidationService.invalidateHubinCache(tenantId);
    void cacheInvalidationService.invalidateRaporCache(tenantId);

    return {
      count: createdCount,
      message: `Berhasil me-rollover ${createdCount} rumusan TP dari tahun sebelumnya`,
    };
  }

  async getSettingDeskripsiPklList(tenantId: string, mitraId?: string, jurusanId?: string, tahunPelajaranId?: string) {
    const where: any = { tenant_id: tenantId };
    if (mitraId) where.mitra_id = mitraId;
    if (jurusanId) where.jurusan_id = jurusanId;
    if (tahunPelajaranId) where.tahun_pelajaran_id = tahunPelajaranId;

    return await prisma.settingDeskripsiPkl.findMany({
      where,
      include: {
        Mitra: { select: { id: true, nama: true, alamat: true } },
        Jurusan: { select: { id: true, nama: true, singkatan: true } },
        TahunPelajaran: { select: { id: true, tahun: true } },
      },
      orderBy: { Mitra: { nama: 'asc' } },
    });
  }

  async deleteSettingDeskripsiPkl(tenantId: string, id: string) {
    const existing = await prisma.settingDeskripsiPkl.findFirst({
      where: { id, tenant_id: tenantId },
    });
    if (!existing) {
      throw new Error('Data deskripsi TP tidak ditemukan');
    }
    await prisma.settingDeskripsiPkl.delete({
      where: { id },
    });
    void cacheInvalidationService.invalidatePklCache(tenantId);
    void cacheInvalidationService.invalidateHubinCache(tenantId);
    void cacheInvalidationService.invalidateRaporCache(tenantId);
    return { success: true };
  }

  /**
   * 📊 GET KAPROG PKL SUMMARY & PENDING TASKS
   * Menghitung status TP PKL, kesiapan penilaian, dan pending tasks khusus unit jurusan Kaprog
   */
  async getKaprogPklSummary(
    tenantId: string, 
    userId: string, 
    targetJurusanId?: string | { tahunPelajaranId?: string; semesterId?: string },
    orgScope?: any,
    options?: { tahunPelajaranId?: string; semesterId?: string }
  ) {
    let resolvedOptions = options;
    let jurusanId: string | undefined;
    if (typeof targetJurusanId === 'object' && targetJurusanId !== null) {
      resolvedOptions = targetJurusanId;
      jurusanId = undefined;
    } else {
      jurusanId = targetJurusanId;
    }
    let jurusanInfo: { id: string; nama: string; singkatan: string | null } | null = null;

    // 1. Resolve Jurusan Kaprog jika tidak dispesifikasikan secara eksplisit
    if (!jurusanId) {
      if (orgScope?.is_unit_restricted && Array.isArray(orgScope?.unit_ids) && orgScope.unit_ids.length > 0) {
        jurusanId = orgScope.unit_ids[0];
      } else if (userId) {
        const assignment = await prisma.organizationalAssignment.findFirst({
          where: {
            tenant_id: tenantId,
            user_id: userId,
            is_active: true,
            Position: { code: { contains: 'KAPROG', mode: 'insensitive' } }
          },
          include: { Unit: { select: { id: true, nama: true, singkatan: true, logo_url: true } } }
        });
        if (assignment?.Unit) {
          jurusanId = assignment.Unit.id;
          jurusanInfo = assignment.Unit;
        }
      }
    }

    if (jurusanId && !jurusanInfo) {
      jurusanInfo = await prisma.jurusan.findFirst({
        where: { id: jurusanId, tenant_id: tenantId },
        select: { id: true, nama: true, singkatan: true, logo_url: true }
      });
    }

    // 2. Query Siswa PKL yang relevan (jurusan binaan atau seluruh tenant jika Hubin tanpa filter)
    const pklWhere: any = {
      tenant_id: tenantId,
      status: { in: ['AKTIF', 'SELESAI'] },
      AND: [ACTIVE_PKL_STUDENT_FILTER],
    };

    if (jurusanId) {
      pklWhere.AND.push({
        OR: [
          { Siswa: { jurusan_id: jurusanId } },
          { Siswa: { Kelas: { jurusan_id: jurusanId } } },
          { SiswaAkademik: { kelas: { jurusan_id: jurusanId } } }
        ]
      });
    }

    if (resolvedOptions?.tahunPelajaranId || resolvedOptions?.semesterId) {
      pklWhere.SiswaAkademik = {
        ...(resolvedOptions.tahunPelajaranId ? { tahun_pelajaran_id: resolvedOptions.tahunPelajaranId } : {}),
        ...(resolvedOptions.semesterId ? { semester_id: resolvedOptions.semesterId } : {})
      };
    }

    const siswaPklList = await prisma.siswaPkl.findMany({
      where: pklWhere,
      select: {
        id: true,
        mitra_id: true,
        pembimbing_id: true,
        instruktur_nama: true,
        penanggung_jawab_nama: true,
        nilai_akhir_pkl: true,
        hard_kompetensi_teknis: true,
        hard_sop_k3lh: true,
        hard_alur_bisnis: true,
        soft_kedisiplinan: true,
        soft_kerajinan_inisiatif: true,
        soft_kerjasama: true,
        soft_kejujuran: true,
        soft_tanggung_jawab: true,
        nilai_json: true,
        Mitra: { select: { id: true, nama: true, alamat: true, bidang: true } },
        Siswa: {
          select: {
            id: true,
            nama_siswa: true,
            status: true,
            Kelas: { select: { id: true, nama_kelas: true } }
          }
        }
      }
    });

    // 3. Agregasi Slot Mitra DUDI yang aktif digunakan siswa jurusan ini
    const mitraMap = new Map<string, {
      mitra_id: string;
      nama_mitra: string;
      alamat?: string;
      bidang_usaha?: string;
      siswa_count: number;
      rombel_set: Set<string>;
    }>();

    let totalSiswaPkl = siswaPklList.length;
    let sudahDinilaiDudi = 0;
    let belumDinilaiDudi = 0;
    let sudahSidang = 0;
    let belumSidang = 0;
    let sudahDiplotPenguji = 0;
    let belumDiplotPenguji = 0;
    const unassessedPembimbingSet = new Set<string>();
    const unassessedPengujiSet = new Set<string>();

    const isPositiveNum = (v: unknown) => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v)) && Number(v) > 0;

    for (const p of siswaPklList) {
      const nJson = (p.nilai_json as any) || {};
      const siswaStatus = String((p.Siswa as any)?.status || 'AKTIF').toUpperCase();
      const isExempted =
        siswaStatus !== 'AKTIF' ||
        (nJson?.pkl_sanggah?.active === true && nJson?.pkl_sanggah?.status !== 'REJECTED');

      if (isExempted) {
        totalSiswaPkl = Math.max(0, totalSiswaPkl - 1);
      } else {
        // Nilai DUDI / Pembimbing PKL: Wajib lengkap 8 aspek nilai + Nama Pimpinan DUDI + Nama Instruktur
        const dudiAspects = [
          p.hard_kompetensi_teknis,
          p.hard_sop_k3lh,
          p.hard_alur_bisnis,
          p.soft_kedisiplinan,
          p.soft_kerajinan_inisiatif,
          p.soft_kerjasama,
          p.soft_kejujuran,
          p.soft_tanggung_jawab,
        ];
        const all8DudiFilled = dudiAspects.every(isPositiveNum);
        const hasPimpinan = typeof p.penanggung_jawab_nama === 'string' && p.penanggung_jawab_nama.trim().length > 0;
        const hasInstruktur = typeof p.instruktur_nama === 'string' && p.instruktur_nama.trim().length > 0;
        const isAssessed = all8DudiFilled && hasPimpinan && hasInstruktur;

        if (isAssessed) {
          sudahDinilaiDudi++;
        } else {
          belumDinilaiDudi++;
          if (p.pembimbing_id) {
            unassessedPembimbingSet.add(p.pembimbing_id);
          }
        }

        // Nilai Sidang / Laporan: Wajib lengkap 4 aspek nilai sidang (portofolio, materi, komunikasi, sikap)
        const sidangAspects = [
          nJson.sidang_portofolio,
          nJson.sidang_materi,
          nJson.sidang_komunikasi,
          nJson.sidang_sikap,
        ];
        if (sidangAspects.every(isPositiveNum)) {
          sudahSidang++;
        } else {
          belumSidang++;
          const pKey = nJson.penguji_id || nJson.penguji_nama;
          if (pKey) {
            unassessedPengujiSet.add(String(pKey));
          }
        }

        // Ploting Guru Penguji Sidang
        const pengujiId = nJson.penguji_id;
        const pengujiNama = String(nJson.penguji_nama || '').trim();
        if (pengujiId || (pengujiNama.length > 0 && pengujiNama.toLowerCase() !== 'belum diploting')) {
          sudahDiplotPenguji++;
        } else {
          belumDiplotPenguji++;
        }
      }

      if (p.mitra_id && p.Mitra) {
        if (!mitraMap.has(p.mitra_id)) {
          mitraMap.set(p.mitra_id, {
            mitra_id: p.mitra_id,
            nama_mitra: p.Mitra.nama,
            alamat: p.Mitra.alamat || undefined,
            bidang_usaha: p.Mitra.bidang || undefined,
            siswa_count: 0,
            rombel_set: new Set<string>()
          });
        }
        const m = mitraMap.get(p.mitra_id)!;
        m.siswa_count++;
        if (p.Siswa?.Kelas?.nama_kelas) {
          m.rombel_set.add(p.Siswa.Kelas.nama_kelas);
        }
      }
    }

    // Resolve target academic year
    let targetTpId = options?.tahunPelajaranId;
    if (!targetTpId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      targetTpId = activeTp?.id;
    }

    const uniqueMitraIds = Array.from(mitraMap.keys());

    // 4. Periksa keterisian SettingDeskripsiPkl untuk tahun ajaran target
    const existingDeskripsi = await prisma.settingDeskripsiPkl.findMany({
      where: {
        tenant_id: tenantId,
        mitra_id: { in: uniqueMitraIds },
        ...(jurusanId ? { jurusan_id: jurusanId } : {}),
        ...(targetTpId ? { tahun_pelajaran_id: targetTpId } : {}),
      },
      select: { id: true, mitra_id: true, deskripsi_tp: true, tahun_pelajaran_id: true },
    });

    const deskripsiMap = new Map<string, { id: string; deskripsi_tp: string }>();
    for (const d of existingDeskripsi) {
      if ((d.deskripsi_tp || '').trim().length > 0) {
        deskripsiMap.set(d.mitra_id, { id: d.id, deskripsi_tp: d.deskripsi_tp });
      }
    }

    // 5. Cek riwayat rumusan tahun lampau untuk mitra yang belum diisi (Rollover helper)
    const previousDeskripsi = await prisma.settingDeskripsiPkl.findMany({
      where: {
        tenant_id: tenantId,
        mitra_id: { in: uniqueMitraIds },
        ...(jurusanId ? { jurusan_id: jurusanId } : {}),
        ...(targetTpId ? { tahun_pelajaran_id: { not: targetTpId } } : {}),
      },
      orderBy: { created_at: 'desc' },
      select: {
        mitra_id: true,
        deskripsi_tp: true,
        tahun_pelajaran_id: true,
        TahunPelajaran: { select: { tahun: true } },
      },
    });

    const previousTpMap = new Map<string, { deskripsi_tp: string; tahun: string }>();
    for (const p of previousDeskripsi) {
      if (!previousTpMap.has(p.mitra_id) && (p.deskripsi_tp || '').trim().length > 0) {
        previousTpMap.set(p.mitra_id, {
          deskripsi_tp: p.deskripsi_tp,
          tahun: p.TahunPelajaran?.tahun || 'Tahun Lalu',
        });
      }
    }

    const filledMitraIds = new Set(deskripsiMap.keys());

    const totalMitra = uniqueMitraIds.length;
    const filledMitra = filledMitraIds.size;
    const pendingMitra = Math.max(0, totalMitra - filledMitra);
    const completionPercentage = totalMitra > 0 ? Math.round((filledMitra / totalMitra) * 100) : 100;

    const pendingMitraList = uniqueMitraIds
      .filter((mId) => !filledMitraIds.has(mId))
      .map((mId) => {
        const item = mitraMap.get(mId)!;
        const prev = previousTpMap.get(mId);
        return {
          mitra_id: item.mitra_id,
          nama_mitra: item.nama_mitra,
          alamat: item.alamat,
          bidang_usaha: item.bidang_usaha,
          siswa_count: item.siswa_count,
          rombel_list: Array.from(item.rombel_set),
          previous_tp: prev?.deskripsi_tp || undefined,
          previous_tahun: prev?.tahun || undefined,
        };
      });

    const allMitraList = Array.from(mitraMap.values()).map((item) => {
      const saved = deskripsiMap.get(item.mitra_id);
      const prev = previousTpMap.get(item.mitra_id);
      return {
        mitra_id: item.mitra_id,
        nama_mitra: item.nama_mitra,
        alamat: item.alamat,
        bidang_usaha: item.bidang_usaha,
        siswa_count: item.siswa_count,
        rombel_list: Array.from(item.rombel_set),
        has_tp: Boolean(saved),
        deskripsi_tp: saved?.deskripsi_tp || '',
        saved_id: saved?.id || undefined,
        previous_tp: prev?.deskripsi_tp || undefined,
        previous_tahun: prev?.tahun || undefined,
      };
    });

    const rolloverAvailableCount = allMitraList.filter((m) => !m.has_tp && m.previous_tp).length;

    return {
      jurusan: jurusanInfo,
      tpStatus: {
        totalMitra,
        filledMitra,
        pendingMitra,
        completionPercentage,
        rolloverAvailableCount,
      },
      plotingPengujiStatus: {
        totalSiswa: totalSiswaPkl,
        sudahDiplot: sudahDiplotPenguji,
        belumDiplot: belumDiplotPenguji,
        completionPercentage: totalSiswaPkl > 0 ? Math.round((sudahDiplotPenguji / totalSiswaPkl) * 100) : 100,
      },
      penilaianStatus: {
        totalSiswaPkl,
        sudahDinilaiDudi,
        belumDinilaiDudi,
        unassessedPembimbingCount: unassessedPembimbingSet.size,
        unassessedPengujiCount: unassessedPengujiSet.size,
        sudahSidang,
        belumSidang
      },
      pendingMitraList,
      allMitraList,
      mitraList: allMitraList
    };
  }

  async getKaprogSummary(...args: any[]) {
    return (this as any).getKaprogPklSummary(...args);
  }

  /**
   * 📜 GET SERTIFIKAT PKL DATA (HALAMAN DEPAN & BELAKANG)
   */
  async submitPklSanggah(
    tenantId: string,
    siswaPklId: string,
    userId: string,
    userName: string,
    body: { alasan?: string; catatan?: string }
  ) {
    const alasan = String(body?.alasan || 'SISWA_KELUAR').trim();
    const catatan = String(body?.catatan || '').trim();
    if (catatan.length < 5) {
      throw new Error('Catatan sanggah wajib diisi minimal 5 karakter');
    }

    const pkl = await prisma.siswaPkl.findFirst({
      where: { id: siswaPklId, tenant_id: tenantId },
      select: { id: true, nilai_json: true },
    });
    if (!pkl) throw new Error('Data penempatan PKL tidak ditemukan');

    const prevJson = (pkl.nilai_json as Record<string, any>) || {};
    const sanggahObj = {
      active: true,
      alasan,
      catatan,
      status: 'PENDING',
      submitted_by: userId,
      submitted_by_name: userName || 'Guru',
      submitted_at: new Date().toISOString(),
    };

    const updated = await prisma.siswaPkl.update({
      where: { id: siswaPklId },
      data: {
        nilai_json: {
          ...prevJson,
          pkl_sanggah: sanggahObj,
        },
      },
      select: { id: true, status: true, nilai_json: true },
    });

    void cacheInvalidationService.invalidatePklCache(tenantId);
    void cacheInvalidationService.invalidateHubinCache(tenantId);
    return { ...updated, pkl_sanggah: sanggahObj };
  }

  async reviewPklSanggah(
    tenantId: string,
    siswaPklId: string,
    userId: string,
    userName: string,
    body: { decision?: 'APPROVE' | 'REJECT'; review_note?: string }
  ) {
    const decision = body?.decision === 'REJECT' ? 'REJECT' : 'APPROVE';
    const pkl = await prisma.siswaPkl.findFirst({
      where: { id: siswaPklId, tenant_id: tenantId },
      select: { id: true, status: true, nilai_json: true },
    });
    if (!pkl) throw new Error('Data penempatan PKL tidak ditemukan');

    const prevJson = (pkl.nilai_json as Record<string, any>) || {};
    const prevSanggah = prevJson.pkl_sanggah || {};
    const nextSanggah = {
      ...prevSanggah,
      active: decision === 'APPROVE',
      status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      reviewed_by: userId,
      reviewed_by_name: userName || 'Admin/Hubin',
      reviewed_at: new Date().toISOString(),
      review_note: String(body?.review_note || '').trim() || undefined,
    };

    const updated = await prisma.siswaPkl.update({
      where: { id: siswaPklId },
      data: {
        ...(decision === 'APPROVE' ? { status: 'BATAL' } : {}),
        nilai_json: {
          ...prevJson,
          pkl_sanggah: nextSanggah,
        },
      },
      select: { id: true, status: true, nilai_json: true },
    });

    void cacheInvalidationService.invalidatePklCache(tenantId);
    void cacheInvalidationService.invalidateHubinCache(tenantId);
    return { ...updated, pkl_sanggah: nextSanggah };
  }

  async getKaprogDirectory(tenantId: string) {
    const now = new Date();
    const assignments = await prisma.organizationalAssignment.findMany({
      where: {
        tenant_id: tenantId,
        is_active: true,
        AND: [
          { OR: [{ start_date: null }, { start_date: { lte: now } }] },
          { OR: [{ end_date: null }, { end_date: { gte: now } }] },
        ],
        Position: {
          OR: [
            { code: 'KAPROG' },
            { code: { contains: 'KAPROG', mode: 'insensitive' } },
            { code: { contains: 'KAJUR', mode: 'insensitive' } },
            { name: { contains: 'Ketua Jurusan', mode: 'insensitive' } },
            { name: { contains: 'Kepala Program', mode: 'insensitive' } },
          ],
        },
      },
      include: {
        Unit: { select: { id: true, nama: true, singkatan: true } },
        User: {
          select: {
            id: true,
            full_name: true,
            phone: true,
            foto_profil: true,
            Guru: { select: { id: true, nama_guru: true, no_hp: true, foto: true } },
          },
        },
      },
    });

    return assignments
      .filter((oa) => Boolean(oa.Unit?.id))
      .map((oa) => ({
        jurusan_id: oa.Unit!.id,
        jurusan_nama: oa.Unit!.nama,
        jurusan_singkatan: oa.Unit!.singkatan,
        kaprog_user_id: oa.User?.id || null,
        kaprog_guru_id: oa.User?.Guru?.id || null,
        kaprog_nama: oa.User?.Guru?.nama_guru || oa.User?.full_name || 'Kaprog',
        kaprog_foto: oa.User?.Guru?.foto || oa.User?.foto_profil || null,
        kaprog_phone: oa.User?.Guru?.no_hp || oa.User?.phone || null,
      }));
  }

  async getSertifikatPklData(tenantId: string, siswaPklId: string) {
    const pkl = await prisma.siswaPkl.findFirst({
      where: { id: siswaPklId, tenant_id: tenantId },
      include: {
        Siswa: {
          select: {
            id: true,
            nama_siswa: true,
            nis: true,
            nisn: true,
            tempat_lahir: true,
            tanggal_lahir: true,
            foto: true,
            Kelas: {
              select: {
                nama_kelas: true,
                tingkat: true,
                Jurusan: {
                  select: {
                    nama: true,
                    singkatan: true,
                    ProgramKeahlian: {
                      select: {
                        nama: true,
                        bidang_keahlian: true,
                      },
                    },
                  },
                },
              },
            },
            Jurusan: {
              select: {
                nama: true,
                singkatan: true,
                ProgramKeahlian: {
                  select: {
                    nama: true,
                    bidang_keahlian: true,
                  },
                },
              },
            },
          },
        },
        Mitra: true,
        Pembimbing: { select: { nama_guru: true, nip: true } },
        Tenant: { select: { name: true, logo_url: true } },
        SiswaAkademik: {
          select: {
            kelas_id: true,
            tahun_pelajaran_id: true,
            semester_id: true,
            kelas: { select: { id: true, nama_kelas: true } },
            tahunPelajaran: { select: { id: true, tahun: true } },
          },
        },
      },
    });

    if (!pkl) throw new Error('Data penempatan PKL tidak ditemukan');

    // Ambil konteks Tahun Pelajaran siswa
    const tpId = pkl.SiswaAkademik?.tahun_pelajaran_id;
    let certNomorConfig = null;
    let certTanggalConfig = null;
    let certDurasiConfig = null;
    let certTempatConfig = null;
    let certPenandatanganNamaConfig = null;
    let certPenandatanganNipConfig = null;
    let hubinCertRow = null;

    if (tpId) {
      [
        certNomorConfig,
        certTanggalConfig,
        certDurasiConfig,
        certTempatConfig,
        certPenandatanganNamaConfig,
        certPenandatanganNipConfig,
        hubinCertRow
      ] = await Promise.all([
        prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_NOMOR_SURAT_${tpId}` } }),
        prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_TANGGAL_TERBIT_${tpId}` } }),
        prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_DURASI_JP_${tpId}` } }),
        prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_TEMPAT_TERBIT_${tpId}` } }),
        prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_PENANDATANGAN_NAMA_${tpId}` } }),
        prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_PENANDATANGAN_NIP_${tpId}` } }),
        prisma.hubinSetting.findUnique({ where: { tenant_id_tahun_pelajaran_id: { tenant_id: tenantId, tahun_pelajaran_id: tpId } } }),
      ]);
    }

    if (!certNomorConfig) {
      certNomorConfig = await prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_NOMOR_SURAT' } });
    }
    if (!certTanggalConfig) {
      certTanggalConfig = await prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_TANGGAL_TERBIT' } });
    }
    if (!certDurasiConfig) {
      certDurasiConfig = await prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_DURASI_JP' } });
    }
    if (!certTempatConfig) {
      certTempatConfig = await prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_TEMPAT_TERBIT' } });
    }
    if (!certPenandatanganNamaConfig) {
      certPenandatanganNamaConfig = await prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_PENANDATANGAN_NAMA' } });
    }
    if (!certPenandatanganNipConfig) {
      certPenandatanganNipConfig = await prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_PENANDATANGAN_NIP' } });
    }

    const [
      assessmentModeCfg,
      assessmentModeTpCfg,
      weightDudiCfg,
      weightLaporanCfg,
      weightSidangCfg,
      weightDudiTpCfg,
      weightLaporanTpCfg,
      weightSidangTpCfg,
      weightSoftCfg,
      weightHardCfg,
      weightSoftTpCfg,
      weightHardTpCfg,
      certTemplateTpCfg,
      certTemplateCfg,
      sekolah,
      activeReplacementCount,
    ] = await Promise.all([
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_ASSESSMENT_MODE' } }),
      tpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_ASSESSMENT_MODE_${tpId}` } }) : null,
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_WEIGHT_DUDI' } }),
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_WEIGHT_LAPORAN' } }),
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_WEIGHT_SIDANG' } }),
      tpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_WEIGHT_DUDI_${tpId}` } }) : null,
      tpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_WEIGHT_LAPORAN_${tpId}` } }) : null,
      tpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_WEIGHT_SIDANG_${tpId}` } }) : null,
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_WEIGHT_SOFT' } }),
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_WEIGHT_HARD' } }),
      tpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_WEIGHT_SOFT_${tpId}` } }) : null,
      tpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_WEIGHT_HARD_${tpId}` } }) : null,
      tpId ? prisma.config.findFirst({ where: { tenant_id: tenantId, key: `HUBIN_PKL_CERT_TEMPLATE_CONFIG_${tpId}` } }) : null,
      prisma.config.findFirst({ where: { tenant_id: tenantId, key: 'HUBIN_PKL_CERT_TEMPLATE_CONFIG' } }),
      prisma.sekolah.findFirst({ where: { tenant_id: tenantId } }),
      String(pkl.catatan_pkl || '').includes('Mutasi:')
        ? prisma.siswaPkl.count({
            where: {
              tenant_id: tenantId,
              siswa_id: pkl.siswa_id,
              id: { not: pkl.id },
              status: 'AKTIF',
              NOT: { catatan_pkl: { contains: 'Mutasi:' } },
            },
          })
        : Promise.resolve(0),
    ]);

    const rawAssessmentMode = String(
      hubinCertRow?.assessment_mode || assessmentModeTpCfg?.value || assessmentModeCfg?.value || 'DUDI_ONLY'
    ).toUpperCase();
    const assessmentMode: HubinAssessmentMode =
      rawAssessmentMode === 'COMPOSITE'
        ? 'COMPOSITE'
        : rawAssessmentMode === 'DUDI_SIDANG'
        ? 'DUDI_SIDANG'
        : 'DUDI_ONLY';

    const sertifikatEligibility = evaluateSertifikatPklEligibility(pkl, {
      isSmk: true,
      assessmentMode,
      hasActiveReplacement: activeReplacementCount > 0,
    });

    const officialNomor =
      (hubinCertRow?.nomor_surat_sertifikat || '').trim() || null;

    // Auto-generate / assign nomor sertifikat HANYA jika kelayakan sertifikat terpenuhi penuh dan nomor resmi sudah dikonfigurasi
    if (sertifikatEligibility.eligible && !pkl.nomor_sertifikat && officialNomor) {
      pkl.nomor_sertifikat = officialNomor;
      await prisma.siswaPkl.update({
        where: { id: pkl.id },
        data: { nomor_sertifikat: officialNomor },
      });
    }

    let parsedTemplateConfig: Record<string, any> | null = null;
    const resolvedCertTemplateRaw = certTemplateTpCfg?.value || certTemplateCfg?.value;
    if (resolvedCertTemplateRaw) {
      try { parsedTemplateConfig = JSON.parse(resolvedCertTemplateRaw); } catch { parsedTemplateConfig = null; }
    }

    const weightDudi = Number(hubinCertRow?.weight_dudi ?? weightDudiTpCfg?.value ?? weightDudiCfg?.value ?? 70);
    const weightLaporan = Number(hubinCertRow?.weight_laporan ?? weightLaporanTpCfg?.value ?? weightLaporanCfg?.value ?? 15);
    const weightSidang = Number(
      hubinCertRow?.weight_sidang ??
        weightSidangTpCfg?.value ??
        weightSidangCfg?.value ??
        (assessmentMode === 'DUDI_SIDANG' ? 30 : 15)
    );
    const effectiveDudiWeight = assessmentMode === 'DUDI_ONLY' ? 100 : weightDudi;
    const rawSoftVal = weightSoftTpCfg?.value ?? weightSoftCfg?.value;
    const rawHardVal = weightHardTpCfg?.value ?? weightHardCfg?.value;
    const weightSoftSkill = rawSoftVal !== undefined ? Number(rawSoftVal) : (effectiveDudiWeight === 70 ? 40 : Math.round((effectiveDudiWeight * 4) / 7));
    const weightHardSkill = rawHardVal !== undefined ? Number(rawHardVal) : (effectiveDudiWeight - weightSoftSkill);

    // Extract nilai_laporan, nilai_sidang & 4 rincian aspek sidang dari nilai_json
    const nilaiJson = (pkl.nilai_json as Record<string, any>) || {};
    const parseNullableNum = (v: any): number | null =>
      v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null;
    const nilaiLaporan: number | null = parseNullableNum(nilaiJson.nilai_laporan);
    const nilaiSidang: number | null = parseNullableNum(nilaiJson.nilai_sidang);
    const sidangMateri: number | null = parseNullableNum(nilaiJson.sidang_materi);
    const sidangKomunikasi: number | null = parseNullableNum(nilaiJson.sidang_komunikasi);
    const sidangPortofolio: number | null = parseNullableNum(nilaiJson.sidang_portofolio);
    const sidangSikap: number | null = parseNullableNum(nilaiJson.sidang_sikap);

    return {
      ...pkl,
      sekolah,
      sertifikat_eligibility: sertifikatEligibility,
      // Adaptive penilaian config for halaman 2 sertifikat
      assessment_mode: assessmentMode,
      weight_dudi: weightDudi,
      weight_laporan: weightLaporan,
      weight_sidang: weightSidang,
      weight_soft_skill: weightSoftSkill,
      weight_hard_skill: weightHardSkill,
      nilai_laporan: nilaiLaporan,
      nilai_sidang: nilaiSidang,
      sidang_materi: sidangMateri,
      sidang_komunikasi: sidangKomunikasi,
      sidang_portofolio: sidangPortofolio,
      sidang_sikap: sidangSikap,
      // Pembimbing sekolah for bipartit signature block
      pembimbing_nama: pkl.Pembimbing?.nama_guru || null,
      pembimbing_nip: pkl.Pembimbing?.nip || null,
      template_config: parsedTemplateConfig,
      referensi_sertifikat: {
        nomor_surat: officialNomor,
        tanggal_terbit: hubinCertRow?.tanggal_terbit || certTanggalConfig?.value || null,
        durasi_jp: hubinCertRow?.durasi_jp || certDurasiConfig?.value || null,
        tempat_terbit: hubinCertRow?.tempat_terbit || certTempatConfig?.value || sekolah?.kota || null,
        penandatangan_nama: hubinCertRow?.penandatangan_nama || certPenandatanganNamaConfig?.value || sekolah?.kepala_sekolah || null,
        penandatangan_nip: hubinCertRow?.penandatangan_nip || certPenandatanganNipConfig?.value || sekolah?.nip_kepala || null,
      }
    };
  }
}
