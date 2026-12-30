// @ts-nocheck
import { smartReadSheet } from '@/utils/excel-import.utils';
import { findBestMatch } from '@/utils/normalization';
import { prisma } from '@/utils/prisma';
import * as XLSX from 'xlsx-js-style';
import { SiswaService } from '../../services/siswa.service';
import { storageService } from '@/infra/storage/storage.service';
import { kelasService } from '../../../kelas/services/kelas.service';
import { getPaginationParams } from '@/utils/pagination';
import { RoleName } from '@/constants/enums';
import { authorizationService } from '@/modules/auth/services/authorization.service';
import { DapodikService } from '@/modules/dapodik/services/dapodik.service';

const siswaService = new SiswaService();

export const siswaToolsController = {
  async checkAcademicStatus(_request: any, reply: any) {
    try {
      const request = _request;
      const tenantId = request.tenantId;
      if (!tenantId) return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });

      const body = request.body || {};
      const idsRaw = body.ids || body.student_ids || body.siswa_ids;
      const ids: string[] = Array.isArray(idsRaw) ? idsRaw.map(String).filter(Boolean) : [];
      const yearId = body.year_id ? String(body.year_id) : undefined;
      const semesterId = body.semester_id ? String(body.semester_id) : undefined;

      if (!yearId || !semesterId) {
        return reply.status(400).send({ success: false, message: 'year_id dan semester_id wajib diisi' });
      }

      const map = await siswaService.checkAcademicStatus(String(tenantId), ids, String(yearId), String(semesterId));
      return reply.status(200).send({ success: true, message: 'OK', data: map });
    } catch (e: any) {
      return reply.status(500).send({ success: false, message: e.message || 'Error checking status' });
    }
  },
async getAcademicRegistrationStats(_request: any, reply: any) {
    try {
      const request = _request;
      const tenantId = request.tenantId;
      if (!tenantId) return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });

      const yearId = request.query?.year_id ? String(request.query.year_id) : undefined;
      const semesterId = request.query?.semester_id ? String(request.query.semester_id) : undefined;
      if (!yearId || !semesterId) {
        return reply.status(400).send({ success: false, message: 'year_id dan semester_id wajib diisi' });
      }

      const dataScope = (request as any).dataScope; // { kelasIds, tenantWide, ... }

      const stats = await siswaService.getAcademicRegistrationStats(String(tenantId), String(yearId), String(semesterId), dataScope);
      return reply.status(200).send({ success: true, message: 'OK', data: stats });
    } catch (e: any) {
      return reply.status(500).send({ success: false, message: e.message || 'Error getting stats' });
    }
  },
async generateRfidForSiswa(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      const { id } = request.params;

      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
      }

      const result = await siswaService.generateRfidForSiswa(String(tenantId), String(id));
      return reply.status(200).send({
        success: true,
        message: result.already_set ? 'RFID already set' : 'RFID generated',
        data: { id: result.id, no_rfid: result.no_rfid }
      });
    } catch (error) {
      console.error('Error generate RFID for siswa:', error);
      return reply.status(500).send({ success: false, message: 'Internal server error' });
    }
  },
async generateRfidBulk(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      const { kelas_id } = request.query || {};

      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
      }

      const result = await siswaService.generateRfidBulk(String(tenantId), kelas_id ? String(kelas_id) : undefined);
      return reply.status(200).send({ success: true, message: 'RFID bulk generation completed', data: result });
    } catch (error) {
      console.error('Error generate RFID bulk:', error);
      return reply.status(500).send({ success: false, message: 'Internal server error' });
    }
  },
async generateNisMassal(request: any, reply: any) {
    try {
      const scope = (request as any).organizationalScope;
      const tenantId = request.tenantId;
      const { ordered_kelas_ids } = request.body || {};

      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
      }

      const result = await siswaService.generateNisMassal(
        { orderedKelasIds: Array.isArray(ordered_kelas_ids) ? ordered_kelas_ids : undefined },
        { tenantId: String(tenantId), org: scope }
      );

      return reply.status(200).send({
        success: true,
        message: `Generate NIS selesai: ${result.generated} berhasil, ${result.skipped} dilewati`,
        data: result
      });
    } catch (error: any) {
      console.error('Error generate NIS massal:', error);
      return reply.status(500).send({ success: false, message: error?.message || 'Internal server error' });
    }
  },
async getNisWizardPreview(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized' });
      }
      const data = await siswaService.getNisWizardPreview(String(tenantId));
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      console.error('Error NIS wizard preview:', error);
      return reply.status(500).send({ success: false, message: error?.message || 'Internal server error' });
    }
  },
async pairRfidBulk(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      const { kelas_id, rfids } = request.body;

      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
      }

      if (!kelas_id || !Array.isArray(rfids)) {
        return reply.status(400).send({ success: false, message: 'Invalid payload: kelas_id and rfids (array) are required' });
      }

      const result = await siswaService.pairRfidBulk(String(tenantId), String(kelas_id), rfids);
      return reply.status(200).send({
        success: true,
        message: `Successfully paired ${result.total_paired} RFIDs`,
        data: result
      });
    } catch (error) {
      console.error('Error pair RFID bulk:', error);
      return reply.status(error instanceof Error ? 400 : 500).send({
        success: false,
        message: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  },
async syncSiswaAkademik(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized: Tenant ID required' });
      }

      const body = request.body || {};
      const tahun_pelajaran_id = body.tahun_pelajaran_id ? String(body.tahun_pelajaran_id) : undefined;
      const semester_id = body.semester_id ? String(body.semester_id) : undefined;
      const kelas_id = body.kelas_id ? String(body.kelas_id) : undefined;
      const siswa_id = body.siswa_id ? String(body.siswa_id) : undefined;
      const siswa_ids = Array.isArray(body.siswa_ids) ? body.siswa_ids.map(String) : undefined;
      const result = await siswaService.syncSiswaAkademikWithDefaults({
        tenantId: String(tenantId),
        tahun_pelajaran_id,
        semester_id,
        kelas_id,
        siswa_id,
        siswa_ids,
        userId: request.user?.id
      });
      return reply.status(200).send({ success: true, message: 'Sinkronisasi SiswaAkademik berhasil', data: result });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Internal server error';
      if (msg === 'Tahun Pelajaran tidak valid' || msg === 'Tahun Pelajaran aktif tidak ditemukan' || msg === 'Semester tidak valid' || msg === 'Semester aktif tidak ditemukan') {
        return reply.status(400).send({ success: false, message: msg });
      }
      return reply.status(500).send({ success: false, message: 'Internal server error' });
    }
  },
async mapPpdbStudents(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      const org = (request as any).organizationalScope;

      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized: tenant_id not found' });
      }

      const { siswa_ids, target_kelas_id } = request.body || {};
      if (!Array.isArray(siswa_ids) || siswa_ids.length === 0) {
        return reply.status(400).send({ success: false, message: 'siswa_ids wajib berupa array yang tidak kosong' });
      }
      if (!target_kelas_id) {
        return reply.status(400).send({ success: false, message: 'target_kelas_id wajib diisi' });
      }

      const result = await siswaService.mapPpdbStudents(tenantId, org, {
        siswaIds: siswa_ids,
        targetKelasId: target_kelas_id
      });

      return reply.status(200).send({
        success: true,
        message: `Pemetaan PPDB selesai. Berhasil: ${result.success}, Gagal: ${result.failed}`,
        data: result
      });
    } catch (error: any) {
      console.error('PPDB mapping error:', error);
      return reply.status(500).send({ success: false, message: error.message || 'Failed to map PPDB students' });
    }
  },
async normalizeWaPhones(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized: tenant_id not found' });
      }

      const result = await siswaService.normalizeWaPhones(tenantId);
      return reply.status(200).send({
        success: true,
        message: 'Normalisasi nomor WhatsApp siswa & ortu berhasil dijalankan',
        data: result,
      });
    } catch (error: any) {
      console.error('Error normalizing siswa WA phones:', error);
      return reply.status(500).send({
        success: false,
        message: error?.message || 'Gagal melakukan normalisasi nomor WhatsApp siswa',
      });
    }
  },

  /**
   * Mengambil daftar duplikasi NIS dan NISN di seluruh siswa tenant (semua status: AKTIF, CALON, LULUS, MUTASI).
   * Didesain khusus untuk audit dan koreksi data siswa mentah.
   */
  async getDuplicateIdentifiers(request: any, reply: any) {
    try {
      const tenantId = request.tenantId;
      if (!tenantId) {
        return reply.status(401).send({ success: false, message: 'Unauthorized: tenant_id not found' });
      }

      // Ambil seluruh data siswa tenant tanpa batasan status
      const students = await prisma.siswa.findMany({
        where: { tenant_id: String(tenantId) },
        select: {
          id: true,
          nama_siswa: true,
          nis: true,
          nisn: true,
          nik: true,
          status: true,
          kelas_id: true,
          Kelas: {
            select: { id: true, nama_kelas: true }
          }
        },
        orderBy: { nama_siswa: 'asc' }
      });

      const nisGroups = new Map<string, any[]>();
      const nisnGroups = new Map<string, any[]>();

      for (const s of students) {
        const cleanNis = (s.nis || '').trim();
        // Kecualikan NIS kosong, placeholder dash '-', dan format generate sementara
        if (cleanNis && cleanNis !== '-' && !cleanNis.startsWith('1111')) {
          const key = cleanNis.toLowerCase();
          if (!nisGroups.has(key)) nisGroups.set(key, []);
          nisGroups.get(key)!.push(s);
        }

        const cleanNisn = (s.nisn || '').trim();
        // Kecualikan NISN kosong, placeholder dash '-', dan format sementara
        if (cleanNisn && cleanNisn !== '-' && !cleanNisn.startsWith('9999')) {
          const key = cleanNisn.toLowerCase();
          if (!nisnGroups.has(key)) nisnGroups.set(key, []);
          nisnGroups.get(key)!.push(s);
        }
      }

      // Muat data Snapshot Staging Dapodik untuk pembanding data referensi
      let dapodikRows: any[] = [];
      try {
        const stagingSnapshot = await DapodikService.loadStagingSnapshot(String(tenantId));
        if (stagingSnapshot && Array.isArray(stagingSnapshot.rows)) {
          dapodikRows = stagingSnapshot.rows;
        }
      } catch (err: any) {
        console.warn('[siswaToolsController] Gagal memuat snapshot staging Dapodik:', err?.message || err);
      }

      // Bangun indeks referensi Dapodik (By NIK dan By Nama Siswa)
      const norm = (str?: string | null) => (str || '').replace(/\s+/g, ' ').trim().toUpperCase();
      const dapodikByName = new Map<string, any>();
      const dapodikByNik = new Map<string, any>();

      for (const dRow of dapodikRows) {
        const dNama = norm(dRow.nama || dRow.nama_siswa);
        const dNik = (dRow.nik || '').trim().toLowerCase();
        if (dNama && !dapodikByName.has(dNama)) {
          dapodikByName.set(dNama, dRow);
        }
        if (dNik && !dapodikByNik.has(dNik)) {
          dapodikByNik.set(dNik, dRow);
        }
      }

      const mapStudentWithDapodik = (s: any) => {
        const sNama = norm(s.nama_siswa);
        const sNik = (s.nik || '').trim().toLowerCase();

        // Cari padanan di Dapodik: prioritaskan NIK, lalu Nama Siswa
        const dMatch = (sNik ? dapodikByNik.get(sNik) : undefined) || dapodikByName.get(sNama);

        if (dMatch) {
          const dNipd = (dMatch.registrasi_peserta_didik?.nipd || dMatch.nipd || '').trim();
          const dRombel = (dMatch.nama_rombel || dMatch.rombongan_belajar?.nama || dMatch.rombel || '').trim();
          return {
            ...s,
            dapodik: {
              found: true,
              nama: dMatch.nama || dMatch.nama_siswa,
              nisn: dMatch.nisn ? String(dMatch.nisn).trim() : null,
              nis: dNipd || null,
              nik: dMatch.nik ? String(dMatch.nik).trim() : null,
              rombel: dRombel || null,
              jenis_kelamin: dMatch.jenis_kelamin || null,
              tanggal_lahir: dMatch.tanggal_lahir ? String(dMatch.tanggal_lahir).split('T')[0] : null,
              tempat_lahir: dMatch.tempat_lahir || null,
            }
          };
        }

        return {
          ...s,
          dapodik: {
            found: false
          }
        };
      };

      const duplicateNis = Array.from(nisGroups.entries())
        .filter(([_, list]) => list.length > 1)
        .map(([identifier, list]) => ({
          identifier,
          count: list.length,
          students: list.map(mapStudentWithDapodik)
        }));

      const duplicateNisn = Array.from(nisnGroups.entries())
        .filter(([_, list]) => list.length > 1)
        .map(([identifier, list]) => ({
          identifier,
          count: list.length,
          students: list.map(mapStudentWithDapodik)
        }));

      const totalDuplicateNisStudents = duplicateNis.reduce((sum, g) => sum + g.count, 0);
      const totalDuplicateNisnStudents = duplicateNisn.reduce((sum, g) => sum + g.count, 0);

      return reply.status(200).send({
        success: true,
        data: {
          summary: {
            totalChecked: students.length,
            totalDuplicateNisGroups: duplicateNis.length,
            totalDuplicateNisStudents,
            totalDuplicateNisnGroups: duplicateNisn.length,
            totalDuplicateNisnStudents,
            hasDapodikSnapshot: dapodikRows.length > 0,
            totalDapodikStudents: dapodikRows.length,
          },
          duplicateNis,
          duplicateNisn,
        }
      });
    } catch (error: any) {
      console.error('Error fetching duplicate identifiers:', error);
      return reply.status(500).send({
        success: false,
        message: error?.message || 'Gagal memeriksa duplikasi NIS / NISN'
      });
    }
  },

  /**
   * GET /academic/siswa/biodata-analytics
   * Analitik kelengkapan biodata siswa per kelas binaan (SSOT 10 butir utama).
   */
  async getBiodataAnalytics(request: any, reply: any) {
    try {
      const tenantId = request.dataScope?.tenantId || request.user?.tenant_id;
      const scopeKelasIds: string[] = Array.isArray(request.dataScope?.kelasIds)
        ? request.dataScope.kelasIds
        : [];
      const requestedKelasId = request.query?.kelas_id ? String(request.query.kelas_id).trim() : undefined;

      if (!tenantId) {
        return reply.status(400).send({ success: false, message: 'Tenant ID tidak ditemukan' });
      }

      const targetKelasIds = requestedKelasId
        ? [requestedKelasId]
        : scopeKelasIds;

      const {
        SISWA_BIODATA_SELECT,
        evaluateSiswaBiodataCompleteness,
      } = await import('../../services/siswa-biodata-completeness.helper');

      const where: any = {
        tenant_id: tenantId,
        status: { in: ['AKTIF', 'ACTIVE', 'Aktif', 'active'] },
        ...(targetKelasIds.length > 0 ? { kelas_id: { in: targetKelasIds } } : {}),
      };

      const students = await prisma.siswa.findMany({
        where,
        select: {
          ...SISWA_BIODATA_SELECT,
          foto: true,
          no_hp_ayah: true,
          no_hp_ibu: true,
          Kelas: { select: { id: true, nama_kelas: true } },
        },
        orderBy: [{ nama_siswa: 'asc' }],
      });

      const studentIds = students.map((s: any) => s.id);
      const studentDocs = studentIds.length > 0
        ? await prisma.siswaDocument.findMany({
            where: {
              tenant_id: tenantId,
              siswa_id: { in: studentIds },
            },
            select: {
              siswa_id: true,
              kategori: true,
            },
          })
        : [];

      const docsBySiswa = new Map<string, Set<string>>();
      const totalDocsBySiswa = new Map<string, number>();
      for (const doc of studentDocs) {
        const sid = doc.siswa_id;
        if (!docsBySiswa.has(sid)) docsBySiswa.set(sid, new Set<string>());
        docsBySiswa.get(sid)!.add(String(doc.kategori || '').toUpperCase().trim());
        totalDocsBySiswa.set(sid, (totalDocsBySiswa.get(sid) || 0) + 1);
      }

      const REQUIRED_DOCS: Array<{ code: string; label: string }> = [
        { code: 'KK', label: 'Kartu Keluarga (KK)' },
        { code: 'AKTA', label: 'Akta Kelahiran' },
        { code: 'IJAZAH_SMP', label: 'Ijazah SMP' },
        { code: 'FOTO', label: 'Foto Formal' },
      ];

      const docMissingCounter = new Map<string, number>();
      const evaluatedDocStudents = students.map((s: any) => {
        const uploadedSet = new Set<string>(docsBySiswa.get(s.id) || []);
        // Jika foto profil siswa sudah terisi di master Siswa, anggap berkas FOTO terpenuhi
        if (s.foto && String(s.foto).trim().length > 0) {
          uploadedSet.add('FOTO');
        }

        const missingDocs: string[] = [];
        const uploadedRequiredCodes: string[] = [];
        for (const reqDoc of REQUIRED_DOCS) {
          if (uploadedSet.has(reqDoc.code)) {
            uploadedRequiredCodes.push(reqDoc.code);
          } else {
            missingDocs.push(reqDoc.label);
            docMissingCounter.set(reqDoc.label, (docMissingCounter.get(reqDoc.label) || 0) + 1);
          }
        }

        const totalRequiredDocs = REQUIRED_DOCS.length;
        const uploadedCount = uploadedRequiredCodes.length;
        const totalDocsAny = totalDocsBySiswa.get(s.id) || 0;
        const docPercent = Math.round((uploadedCount / totalRequiredDocs) * 100);

        return {
          id: s.id,
          nama_siswa: s.nama_siswa,
          nis: s.nis,
          nisn: s.nisn || null,
          foto: s.foto || null,
          kelas_id: s.kelas_id,
          kelas_nama: s.Kelas?.nama_kelas || '-',
          no_hp: s.no_hp || null,
          parent_phone: s.no_hp_ibu || s.no_hp_ayah || s.no_hp || null,
          uploadedCount,
          totalRequiredDocs,
          totalDocsAny,
          percent: docPercent,
          isComplete: missingDocs.length === 0,
          missingDocs,
          uploadedDocCodes: Array.from(uploadedSet),
        };
      });

      evaluatedDocStudents.sort((a, b) => a.percent - b.percent || a.nama_siswa.localeCompare(b.nama_siswa, 'id'));

      const fieldMissingCounter = new Map<string, number>();
      const evaluatedStudents = students.map((s: any) => {
        const res = evaluateSiswaBiodataCompleteness(s);
        for (const f of res.missingFields) {
          fieldMissingCounter.set(f, (fieldMissingCounter.get(f) || 0) + 1);
        }
        return {
          id: s.id,
          nama_siswa: s.nama_siswa,
          nis: s.nis,
          nisn: s.nisn || null,
          foto: s.foto || null,
          kelas_id: s.kelas_id,
          kelas_nama: s.Kelas?.nama_kelas || '-',
          no_hp: s.no_hp || null,
          parent_phone: s.no_hp_ibu || s.no_hp_ayah || s.no_hp || null,
          filledCount: res.filledCount,
          totalFields: res.totalFields,
          percent: res.percent,
          isComplete: res.isComplete,
          missingFields: res.missingFields,
        };
      });

      // Urutkan: yang belum tuntas di paling atas (persen terendah dulu)
      evaluatedStudents.sort((a, b) => a.percent - b.percent || a.nama_siswa.localeCompare(b.nama_siswa, 'id'));

      const totalSiswa = evaluatedStudents.length;
      const completeCount = evaluatedStudents.filter((s) => s.isComplete).length;
      const incompleteCount = totalSiswa - completeCount;
      const percent = totalSiswa > 0 ? Math.round((completeCount / totalSiswa) * 100) : 100;

      const ALL_FIELDS = [
        'NIK',
        'NISN',
        'Tempat Lahir',
        'Tanggal Lahir',
        'No. HP / WhatsApp',
        'Alamat Tempat Tinggal',
        'Tinggi Badan',
        'Berat Badan',
        'Nama Ayah Kandung',
        'Nama Ibu Kandung',
      ];

      const fieldBreakdown = ALL_FIELDS.map((label) => {
        const missingCount = fieldMissingCounter.get(label) || 0;
        const filledCount = totalSiswa - missingCount;
        return {
          label,
          missingCount,
          filledCount,
          percent: totalSiswa > 0 ? Math.round((filledCount / totalSiswa) * 100) : 100,
        };
      }).sort((a, b) => b.missingCount - a.missingCount);

      const docCompleteCount = evaluatedDocStudents.filter((s) => s.isComplete).length;
      const docIncompleteCount = totalSiswa - docCompleteCount;
      const zeroDocCount = evaluatedDocStudents.filter((s) => s.totalDocsAny === 0 && !s.foto).length;
      const docOverallPercent = totalSiswa > 0 ? Math.round((docCompleteCount / totalSiswa) * 100) : 100;

      const docBreakdown = REQUIRED_DOCS.map((reqDoc) => {
        const missingCount = docMissingCounter.get(reqDoc.label) || 0;
        const uploadedCount = totalSiswa - missingCount;
        return {
          code: reqDoc.code,
          label: reqDoc.label,
          missingCount,
          uploadedCount,
          percent: totalSiswa > 0 ? Math.round((uploadedCount / totalSiswa) * 100) : 100,
        };
      }).sort((a, b) => b.missingCount - a.missingCount);

      return reply.status(200).send({
        success: true,
        data: {
          summary: {
            totalSiswa,
            completeCount,
            incompleteCount,
            percent,
          },
          fieldBreakdown,
          students: evaluatedStudents,
          documentsAnalytics: {
            summary: {
              totalSiswa,
              completeCount: docCompleteCount,
              incompleteCount: docIncompleteCount,
              zeroDocCount,
              percent: docOverallPercent,
            },
            docBreakdown,
            students: evaluatedDocStudents,
          },
        },
      });
    } catch (error: any) {
      console.error('Error fetching biodata analytics:', error);
      return reply.status(500).send({
        success: false,
        message: error?.message || 'Gagal memuat analitik kelengkapan biodata siswa',
      });
    }
  }
};
