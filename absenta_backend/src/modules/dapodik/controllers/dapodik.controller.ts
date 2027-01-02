import { dapodikService, DapodikService } from '../services/dapodik.service';
import { dapodikGtkService, DapodikGtkService } from '../services/dapodik-gtk.service';
import { clearDashboardActionHubCache } from '@/modules/dashboard/services/sub/dashboard-action-hub.service';
import { cacheService } from '@/utils/cache.service';

const getSummaryCacheKey = (tenantId: string) => `dapodik_dashboard_summary:v1:${tenantId}`;
const invalidateSummaryCache = async (tenantId: string) => {
  await cacheService.delete(getSummaryCacheKey(tenantId)).catch(() => null);
};

export const dapodikController = {
  /**
   * Mengambil info network interface server untuk pendaftaran di Dapodik
   */
  async getServerNetworkInfo(_request: any, reply: any) {
    try {
      const info = dapodikService.getServerNetworkInfo();
      return reply.status(200).send({
        success: true,
        data: info,
      });
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal mendeteksi interface jaringan server',
      });
    }
  },

  /**
   * Mengambil konfigurasi integrasi Dapodik tenant yang sedang aktif
   */
  async getConfig(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      const config = await dapodikService.getConfig(tenantId);
      return reply.status(200).send({
        success: true,
        data: config,
      });
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal mengambil konfigurasi Dapodik',
      });
    }
  },

  /**
   * Menyimpan konfigurasi Dapodik
   */
  async saveConfig(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      const { dapodik_host, npsn, api_token, is_active } = request.body || {};

      if (!dapodik_host || !npsn || !api_token) {
        return reply.status(400).send({
          success: false,
          message: 'Host Dapodik, NPSN, dan Token Web Service wajib diisi.',
        });
      }

      const saved = await dapodikService.saveConfig(tenantId, {
        dapodik_host,
        npsn,
        api_token,
        is_active,
      });

      return reply.status(200).send({
        success: true,
        message: 'Konfigurasi Dapodik berhasil disimpan.',
        data: saved,
      });
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal menyimpan konfigurasi Dapodik',
      });
    }
  },

  /**
   * Menguji koneksi (Handshake) ke server Dapodik
   */
  async testConnection(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      const customConfig = request.body || undefined;

      const result = await dapodikService.testConnection(tenantId, customConfig);
      return reply.status(result.success ? 200 : 400).send(result);
    } catch (err: any) {
      return reply.status(400).send({
        success: false,
        message: err.message || 'Gagal melakukan tes koneksi Dapodik',
      });
    }
  },

  /**
   * Menjalankan Diff Engine: Komparasi Siswa Dapodik vs Siswa Absenta
   */
  async compareStudents(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      const q = request.query || {};

      const options = {
        checkNama: q.check_nama !== undefined ? q.check_nama === 'true' || q.check_nama === true : true,
        checkNis: q.check_nis !== undefined ? q.check_nis === 'true' || q.check_nis === true : true,
        checkNisn: q.check_nisn !== undefined ? q.check_nisn === 'true' || q.check_nisn === true : true,
        checkNik: q.check_nik !== undefined ? q.check_nik === 'true' || q.check_nik === true : true,
        checkKelas: q.check_kelas !== undefined ? q.check_kelas === 'true' || q.check_kelas === true : true,
        checkJenisKelamin: q.check_jenis_kelamin !== undefined ? q.check_jenis_kelamin === 'true' || q.check_jenis_kelamin === true : true,
        checkTanggalLahir: q.check_tanggal_lahir !== undefined ? q.check_tanggal_lahir === 'true' || q.check_tanggal_lahir === true : true,
        checkTempatLahir: q.check_tempat_lahir !== undefined ? q.check_tempat_lahir === 'true' || q.check_tempat_lahir === true : true,
        checkNoHp: q.check_no_hp !== undefined ? q.check_no_hp === 'true' || q.check_no_hp === true : true,
        checkAlamat: q.check_alamat !== undefined ? q.check_alamat === 'true' || q.check_alamat === true : true,
        checkTinggiBadan: q.check_tinggi_badan !== undefined ? q.check_tinggi_badan === 'true' || q.check_tinggi_badan === true : true,
        checkBeratBadan: q.check_berat_badan !== undefined ? q.check_berat_badan === 'true' || q.check_berat_badan === true : true,
        checkNamaAyah: q.check_nama_ayah !== undefined ? q.check_nama_ayah === 'true' || q.check_nama_ayah === true : true,
        checkNamaIbu: q.check_nama_ibu !== undefined ? q.check_nama_ibu === 'true' || q.check_nama_ibu === true : true,
        ignoreClassWhitespace: q.ignore_class_whitespace !== undefined ? q.ignore_class_whitespace === 'true' || q.ignore_class_whitespace === true : true,
        onlyActiveStudents: q.only_active_students !== undefined ? q.only_active_students === 'true' || q.only_active_students === true : true,
        onlyActivePeriodRegistered: q.only_active_period_registered !== undefined ? q.only_active_period_registered === 'true' || q.only_active_period_registered === true : true,
      };

      const forceRefresh = q.force_refresh === 'true' || q.force_refresh === true;
      const sourceMode: 'LIVE' | 'STAGING' = (q.source_mode || 'STAGING').toUpperCase() === 'LIVE' ? 'LIVE' : 'STAGING';

      const report = await dapodikService.compareStudents(tenantId, options, forceRefresh, sourceMode);
      if (forceRefresh || sourceMode === 'LIVE') {
        await invalidateSummaryCache(tenantId);
      }
      return reply.status(200).send({
        success: true,
        data: report,
      });
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal menjalankan komparasi data siswa',
      });
    }
  },

  /**
   * Mengambil Metadata Staging Storage di Platform
   */
  async getStagingMeta(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      const meta = await DapodikService.getStagingMeta(tenantId);
      return reply.status(200).send({
        success: true,
        data: meta,
      });
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal mengambil metadata staging platform',
      });
    }
  },

  /**
   * Ringkasan Cepat Keselarasan Dapodik (Siswa + GTK) untuk Dashboard Admin:
   * - Hanya mengembalikan angka summary (~400 bytes, tanpa mengirim array ribuan siswa/GTK)
   * - Di-cache 5 menit di Redis dan otomatis di-invalidasi saat sync/purge/live pull
   */
  async getDashboardSummary(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      const cacheKey = getSummaryCacheKey(tenantId);
      const forceRefresh = request.query?.force_refresh === 'true';

      if (!forceRefresh) {
        const cached = await cacheService.get<any>(cacheKey);
        if (cached) {
          return reply.status(200).send({ success: true, data: cached });
        }
      }

      const [siswaMeta, gtkReport] = await Promise.all([
        DapodikService.getStagingMeta(tenantId).catch(() => null),
        dapodikGtkService.compareGtk(tenantId, false, 'STAGING').catch(() => null),
      ]);

      let siswaReport: any = null;
      if (siswaMeta?.exists) {
        siswaReport = await dapodikService
          .compareStudents(
            tenantId,
            {
              checkNama: true,
              checkNis: true,
              checkNisn: true,
              checkNik: true,
              checkKelas: true,
              checkJenisKelamin: true,
              checkTanggalLahir: true,
              checkTempatLahir: true,
              checkNoHp: true,
              checkAlamat: true,
              checkTinggiBadan: true,
              checkBeratBadan: true,
              checkNamaAyah: true,
              checkNamaIbu: true,
              ignoreClassWhitespace: true,
              onlyActiveStudents: true,
              onlyActivePeriodRegistered: true,
            },
            false,
            'STAGING'
          )
          .catch(() => null);
      }

      const payload = {
        siswa: {
          exists: Boolean(siswaMeta?.exists && siswaReport?.summary),
          savedAt: siswaMeta?.savedAt || siswaReport?.lastCheckAt || null,
          summary: siswaReport?.summary || null,
        },
        gtk: {
          exists: Boolean(
            gtkReport?.stagingMeta?.exists ||
              (gtkReport?.summary && (gtkReport.summary.totalDapodik > 0 || gtkReport.summary.totalAbsenta > 0))
          ),
          savedAt: gtkReport?.stagingMeta?.savedAt || gtkReport?.lastCheckAt || null,
          summary: gtkReport?.summary || null,
        },
        generatedAt: new Date().toISOString(),
      };

      await cacheService.set(cacheKey, payload, 300).catch(() => null);

      return reply.status(200).send({
        success: true,
        data: payload,
      });
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal mengambil ringkasan sinkronisasi Dapodik',
      });
    }
  },

  /**
   * Menghancurkan Snapshot Staging dan In-Memory Cache di Platform (Purge Staging)
   */
  async purgeStagingSnapshot(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      await DapodikService.clearStagingSnapshot(tenantId);
      await DapodikGtkService.clearStagingSnapshot(tenantId);
      await invalidateSummaryCache(tenantId);
      return reply.status(200).send({
        success: true,
        message: 'Snapshot Staging Platform (Siswa & GTK) dan memori cache berhasil dihancurkan.',
      });
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal menghancurkan staging snapshot',
      });
    }
  },

  /**
   * Menyinkronkan siswa yang dipilih
   */
  async syncStudents(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      const { action, students, tahun_pelajaran_id, semester_id, fields_to_update } = request.body || {};

      if (!action || !Array.isArray(students) || students.length === 0) {
        return reply.status(400).send({
          success: false,
          message: 'Parameter action dan daftar students wajib disertakan.',
        });
      }

      const result = await dapodikService.syncStudents(
        tenantId,
        {
          action,
          students,
          tahun_pelajaran_id,
          semester_id,
          fields_to_update,
        },
        {
          userId: user.id || user.userId,
          org: user.org,
        }
      );

      clearDashboardActionHubCache(tenantId);
      await invalidateSummaryCache(tenantId);

      return reply.status(200).send(result);
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal menyinkronkan siswa',
      });
    }
  },

  /**
   * Menjalankan Diff Engine: Komparasi Guru & Tendik (GTK) Dapodik (/WebService/getGtk) vs Absenta
   */
  async compareGtk(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      const q = request.query || {};
      const forceRefresh = q.force_refresh === 'true' || q.force_refresh === true;
      const sourceMode: 'LIVE' | 'STAGING' = (q.source_mode || 'STAGING').toUpperCase() === 'LIVE' ? 'LIVE' : 'STAGING';

      const report = await dapodikGtkService.compareGtk(tenantId, forceRefresh, sourceMode);
      if (forceRefresh || sourceMode === 'LIVE') {
        await invalidateSummaryCache(tenantId);
      }
      return reply.status(200).send({
        success: true,
        data: report,
      });
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal menjalankan komparasi data GTK/Guru Dapodik',
      });
    }
  },

  /**
   * Menyinkronkan / mengimpor data Guru & Tendik (GTK) yang dipilih dari Dapodik
   */
  async syncGtk(request: any, reply: any) {
    try {
      const user = request.user!;
      const tenantId = user.tenantId || user.tenant_id;
      const { action, gtkList, fields_to_update } = request.body || {};

      if (!action || !Array.isArray(gtkList) || gtkList.length === 0) {
        return reply.status(400).send({
          success: false,
          message: 'Parameter action dan daftar gtkList wajib disertakan.',
        });
      }

      const result = await dapodikGtkService.syncGtk(
        tenantId,
        { action, gtkList, fields_to_update },
        { userId: user.id || user.userId, org: user.org }
      );

      clearDashboardActionHubCache(tenantId);
      await invalidateSummaryCache(tenantId);

      return reply.status(200).send(result);
    } catch (err: any) {
      return reply.status(500).send({
        success: false,
        message: err.message || 'Gagal menyinkronkan data GTK/Guru',
      });
    }
  },
};
