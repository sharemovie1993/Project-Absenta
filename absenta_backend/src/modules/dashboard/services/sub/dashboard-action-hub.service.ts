// @ts-nocheck
import { prisma } from '@/utils/prisma';
import { DashboardCommonHelper } from './dashboard-common.helper';
import { clearGlobalActionHubCache } from './dashboard-global-action-hub.service';
import { Hari } from '@prisma/client';
import { NilaiService } from '@/modules/rapor/services/nilai.service';
import { CbtSettingsService } from '@/modules/cbt/services/cbt-settings.service';
import { CbtJadwalService } from '@/modules/cbt/services/cbt-jadwal.service';
import { HubinPenilaianService } from '@/modules/hubin/services/sub/hubin-penilaian.service';
import { STRUKTUR_CODES } from '@/config/organization-structure';
import { formatRecordMapelUnitLabel } from '@/utils/mapel-unit-label.utils';
import { KbmAttendanceAnomalyService } from '@/modules/attendance/sesi-absensi/services/kbm-attendance-anomaly.service';
import { classifyPetugasSlot } from '@/modules/attendance/petugas/services/petugas.service';
import {
  SISWA_BIODATA_SELECT,
  GURU_BIODATA_SELECT,
  evaluateSiswaBiodataCompleteness,
  summarizeStudentsBiodata,
  evaluateGuruBiodataCompleteness,
} from '@/modules/academic/siswa/services/siswa-biodata-completeness.helper';

export interface UnifiedActionItem {
  id: string;
  division: 'KURIKULUM' | 'RAPOR' | 'KESISWAAN' | 'PIKET' | 'HUBIN' | 'SARPRAS' | 'BPBK' | 'TU' | 'KOPERASI' | 'CBT';
  urgency: 'CRITICAL' | 'TODAY' | 'UPCOMING' | 'INFO';
  title: string;
  subtitle: string;
  badgeText: string;
  deadline?: string | null;
  progress?: {
    current: number;
    total: number;
    percent: number;
    label: string;
    variant?: 'rose' | 'amber' | 'indigo' | 'emerald';
  };
  action: {
    label: string;
    type: 'NAVIGATE' | 'MODAL';
    target: string;
    payload?: Record<string, any>;
  };
  sourceModule: {
    table: string;
    entityId: string;
  };
  /** Sekat jabatan: tugas ini muncul karena peran apa (Guru, Kajur, Piket, dst) */
  roleGroup?: ActionRoleGroup;
}

export interface ActionRoleGroup {
  key: string;
  label: string;
  order: number;
}

/**
 * SSOT pemetaan tugas → jabatan berdasarkan prefix id item.
 * Tambahkan baris baru di sini saat menambah detektor untuk jabatan lain
 * (mis. KURIKULUM, WALIKELAS, KESISWAAN).
 */
const ROLE_GROUP_RULES: Array<{ prefixes: string[]; group: ActionRoleGroup }> = [
  { prefixes: ['siswa_'], group: { key: 'SISWA', label: 'Sebagai Siswa', order: 1 } },
  { prefixes: ['kbm_anomaly_', 'kbm_journal_', 'kbm_backfill_', 'perangkat_', 'rapor_task_', 'guru_biodata_', 'cbt_bank_soal_', 'cbt_author_live_'], group: { key: 'GURU', label: 'Sebagai Guru', order: 1 } },
  { prefixes: ['kaprog_'], group: { key: 'KAPROG', label: 'Sebagai Kajur', order: 2 } },
  { prefixes: ['hubin_staff_'], group: { key: 'HUBIN', label: 'Sebagai Staf Hubin', order: 3 } },
  { prefixes: ['kurikulum_'], group: { key: 'KURIKULUM', label: 'Sebagai Kurikulum', order: 4 } },
  { prefixes: ['kesiswaan_'], group: { key: 'KESISWAAN', label: 'Sebagai Kesiswaan', order: 4 } },
  { prefixes: ['sarpras_div_'], group: { key: 'SARPRAS', label: 'Sebagai Sarpras', order: 4 } },
  { prefixes: ['bpbk_'], group: { key: 'BPBK', label: 'Sebagai Guru BP/BK', order: 4 } },
  { prefixes: ['tu_'], group: { key: 'TU', label: 'Sebagai Tata Usaha', order: 4 } },
  { prefixes: ['walas_'], group: { key: 'WALIKELAS', label: 'Sebagai Wali Kelas', order: 4 } },
  { prefixes: ['pembina_eskul_'], group: { key: 'PEMBINA_ESKUL', label: 'Sebagai Pembina / Pelatih Ekskul', order: 5 } },
  { prefixes: ['rapat_'], group: { key: 'RAPAT', label: 'Sebagai Pengelola / Notulis Rapat', order: 6 } },
  { prefixes: ['pkl_nilai_pembimbing_'], group: { key: 'PEMBIMBING_PKL', label: 'Sebagai Pembimbing PKL', order: 5 } },
  { prefixes: ['pkl_nilai_sidang_'], group: { key: 'PENGUJI_PKL', label: 'Sebagai Penguji Sidang PKL', order: 6 } },
  { prefixes: ['cbt_pengawas_'], group: { key: 'PENGAWAS_CBT', label: 'Sebagai Pengawas Ujian (CBT)', order: 7 } },
  { prefixes: ['piket_duty_'], group: { key: 'PIKET', label: 'Sebagai Guru Piket', order: 8 } },
  { prefixes: ['upacara_duty_'], group: { key: 'UPACARA', label: 'Sebagai Petugas Upacara', order: 9 } },
  { prefixes: ['sarpras_loan_'], group: { key: 'PEMINJAM_SARPRAS', label: 'Sebagai Peminjam Sarpras', order: 10 } },
];

const FALLBACK_ROLE_GROUP: ActionRoleGroup = { key: 'LAINNYA', label: 'Tugas Lainnya', order: 99 };

function resolveRoleGroup(itemId: string): ActionRoleGroup {
  const rule = ROLE_GROUP_RULES.find(r => r.prefixes.some(p => itemId.startsWith(p)));
  return rule ? rule.group : FALLBACK_ROLE_GROUP;
}

export interface ActionHubSummary {
  total: number;
  critical: number;
  today: number;
  upcoming: number;
}

export interface ActionHubResult {
  summary: ActionHubSummary;
  actions: UnifiedActionItem[];
}

interface CacheEntry {
  data: ActionHubResult;
  expiresAt: number;
}

const actionHubCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 10 * 1000; // 10 detik in-memory TTL

export function clearDashboardActionHubCache(tenantId?: string): void {
  clearGlobalActionHubCache(tenantId);
  if (!tenantId) {
    actionHubCache.clear();
    return;
  }
  const prefix = `${tenantId}:`;
  for (const key of actionHubCache.keys()) {
    if (key.startsWith(prefix)) {
      actionHubCache.delete(key);
    }
  }
}

export class DashboardActionHubService {
  private helper = new DashboardCommonHelper();
  private hubinPenilaianService = new HubinPenilaianService();

  async getMyActionHub(tenantId: string, userId: string): Promise<ActionHubResult> {
    const cacheKey = `${tenantId}:${userId}`;
    const nowTimestamp = Date.now();
    const cached = actionHubCache.get(cacheKey);

    if (cached && cached.expiresAt > nowTimestamp) {
      return cached.data;
    }

    // 1. Resolve User Role & Guru Profile
    const [userRow, guru] = await Promise.all([
      prisma.user.findFirst({
        where: { id: userId, tenant_id: tenantId },
        select: { Role: { select: { name: true } } },
      }),
      prisma.guru.findFirst({
        where: { user_id: userId, tenant_id: tenantId },
        select: { id: true, nama_guru: true, nip: true }
      }),
    ]);
    const guruId = guru?.id;
    const isSiswaAccount = String(userRow?.Role?.name || '').toUpperCase() === 'SISWA';

    const { startOfDay, endOfDay, dateStr, timeZone } = await this.helper.resolveDayRange(tenantId);

    // 2. Query seluruh modul secara paralel (Promise.allSettled)
    const results = isSiswaAccount
      ? await Promise.allSettled([
          this.detectSiswaBiodataTasks(tenantId, userId),
        ])
      : await Promise.allSettled([
      guruId ? this.detectKbmAttendanceAnomalies(tenantId, guruId, timeZone) : Promise.resolve([]),
      guruId ? this.detectKbmJournalDebts(tenantId, guruId, startOfDay, endOfDay, timeZone) : Promise.resolve([]),
      guruId ? this.detectKbmBackfillTasks(tenantId, guruId, userId) : Promise.resolve([]),
      guruId ? this.detectOverlappingPembiasaanTasks(tenantId, guruId, startOfDay, endOfDay, timeZone) : Promise.resolve([]),
      guruId ? this.detectPiketDuty(tenantId, guruId, dateStr, timeZone) : Promise.resolve([]),
      guruId ? this.detectUpacaraDuty(tenantId, guruId, startOfDay) : Promise.resolve([]),
      guruId ? this.detectPklTasks(tenantId, guruId) : Promise.resolve([]),
      this.detectRaporTasks(tenantId, userId, guruId),
      this.detectSarprasLoanTasks(tenantId, userId, startOfDay),
      guruId ? this.detectPerangkatAjarTasks(tenantId, guruId) : Promise.resolve([]),
      guruId ? this.detectGuruBiodataTasks(tenantId, guruId) : Promise.resolve([]),
      guruId ? this.detectCbtBankSoalTasks(tenantId, guruId) : Promise.resolve([]),
      guruId ? this.detectCbtPengawasTasks(tenantId, guruId) : Promise.resolve([]),
      this.detectKaprogTpDudiTasks(tenantId, userId, guruId),
      this.detectHubinStaffPklReminderTasks(tenantId, userId),
      this.detectKurikulumKbmAnomalySummary(tenantId, userId, guruId, timeZone),
      this.detectStaffBiodataTasks(tenantId, userId),
      this.detectWalasStrukturAndPiketTasks(tenantId, userId),
      this.detectPembinaEskulLogoTasks(tenantId, userId),
      this.detectKurikulumKalenderAkademikTasks(tenantId, userId),
      this.detectKurikulumJadwalPiketTasks(tenantId, userId),
      this.detectRapatNotulenAndCloseTasks(tenantId, userId, guruId, timeZone),
      this.detectWalasEwsTasks(tenantId, userId),
      this.detectWalasDapodikMismatchTasks(tenantId, userId),
      this.detectWalasJurnalTasks(tenantId, userId, timeZone),
      this.detectEskulJadwalAndPrestasiTasks(tenantId, userId),
      this.detectDivisionWebNewsTasks(tenantId, userId),
      this.detectBpbkTasks(tenantId, userId, guruId, timeZone),
    ]);

    // 3. Konsolidasi seluruh item yang sukses diambil
    let allActions: UnifiedActionItem[] = [];
    results.forEach((res) => {
      if (res.status === 'fulfilled' && Array.isArray(res.value)) {
        allActions = allActions.concat(res.value);
      }
    });

    // 3b. Tandai sekat jabatan tiap tugas (Sebagai Guru / Kajur / Piket, dst)
    allActions = allActions.map((a) => ({ ...a, roleGroup: a.roleGroup || resolveRoleGroup(a.id) }));

    // 4. Urutkan berdasarkan bobot urgensi: CRITICAL > TODAY > UPCOMING > INFO
    const urgencyOrder: Record<string, number> = {
      CRITICAL: 1,
      TODAY: 2,
      UPCOMING: 3,
      INFO: 4,
    };
    allActions.sort((a, b) => (urgencyOrder[a.urgency] ?? 5) - (urgencyOrder[b.urgency] ?? 5));

    // 5. Hitung ringkasan
    const summary: ActionHubSummary = {
      total: allActions.length,
      critical: allActions.filter(a => a.urgency === 'CRITICAL').length,
      today: allActions.filter(a => a.urgency === 'TODAY').length,
      upcoming: allActions.filter(a => a.urgency === 'UPCOMING' || a.urgency === 'INFO').length,
    };

    const finalResult: ActionHubResult = {
      summary,
      actions: allActions,
    };

    actionHubCache.set(cacheKey, {
      data: finalResult,
      expiresAt: nowTimestamp + CACHE_TTL_MS,
    });

    return finalResult;
  }

  // --- DETECTOR 1B: Backfill Rekap Kehadiran KBM 1 Semester (Hanya jika Guard Engine Backfill Aktif) ---
  private async detectKbmBackfillTasks(
    tenantId: string,
    guruId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const { AttendanceStagingService } = await import('@/modules/attendance/staging/services/attendance-staging.service');
      const guardStatus = await AttendanceStagingService.getGuardStatus(tenantId);
      if (!guardStatus?.enabled) {
        return [];
      }

      const { KbmManualBackfillService } = await import('@/modules/attendance/staging/services/kbm-manual-backfill.service');
      const progress = await KbmManualBackfillService.getBackfillProgress(
        tenantId,
        { id: userId, guru_id: guruId },
        { mine_only: true, exclude_non_kbm: true }
      );

      const teacher = progress?.teachers?.[0];
      if (!teacher || teacher.missing_sessions <= 0) {
        return [];
      }

      const pendingAssignments = teacher.assignments.filter((a) => a.missing_sessions > 0);
      const sampleNames = pendingAssignments
        .slice(0, 2)
        .map((a) => `${a.kelas_nama} · ${a.mapel_nama} (-${a.missing_sessions})`)
        .join(', ');
      const extraCount = pendingAssignments.length > 2 ? ` +${pendingAssignments.length - 2} kelas lainnya` : '';

      return [
        {
          id: `kbm_backfill_semester_${guruId}`,
          division: 'KURIKULUM',
          urgency: teacher.progress_pct < 50 ? 'CRITICAL' : 'TODAY',
          title: 'Lengkapi Backfill Rekap Kehadiran 1 Semester',
          subtitle: `Kurang ${teacher.missing_sessions} sesi pada ${pendingAssignments.length} kelas-mapel (${sampleNames}${extraCount}). Segera lengkapi selagi izin Backfill dibuka.`,
          badgeText: teacher.progress_pct < 50 ? 'URGENT • BACKFILL' : 'BACKFILL SEMESTER',
          progress: {
            current: teacher.filled_sessions,
            total: teacher.expected_sessions,
            percent: Math.round(teacher.progress_pct),
            label: `${teacher.filled_sessions}/${teacher.expected_sessions} sesi (${teacher.progress_pct}%)`,
            variant: 'amber',
          },
          action: {
            label: 'Isi Backfill ➔',
            type: 'NAVIGATE',
            target: '/dashboard?subtab=rekap',
          },
          sourceModule: {
            table: 'SesiAbsensi',
            entityId: guruId,
          },
        },
      ];
    } catch (err) {
      console.error('[ActionHub] Error detectKbmBackfillTasks:', err);
      return [];
    }
  }

  // --- DETECTOR 1: Hutang Jurnal KBM (Modul Kurikulum/Absensi) ---
  private async detectKbmJournalDebts(
    tenantId: string, 
    guruId: string, 
    startOfDay: Date, 
    endOfDay: Date,
    timeZone?: string
  ): Promise<UnifiedActionItem[]> {
    try {
      // Periksa sesi mengajar hari ini atau 2 hari ke belakang yang pernah dibuka/selesai tapi belum ada ProgresMateri
      const pastThreeDays = new Date(startOfDay.getTime() - (2 * 24 * 60 * 60 * 1000));
      
      const unjournaledSessions = await prisma.sesiAbsensi.findMany({
        where: {
          tenant_id: tenantId,
          OR: [
            { guru_id: guruId },
            { guru_pelaksana_id: guruId }
          ],
          status: { in: ['BERLANGSUNG', 'SELESAI'] },
          tanggal: { gte: pastThreeDays, lte: endOfDay },
          ProgresMateri: { is: null }
        },
        include: {
          Kelas: { select: { id: true, nama_kelas: true } },
          Mapel: { select: { id: true, nama_mapel: true } },
          UnitPengajaran: { select: { nama_unit: true } }
        },
        orderBy: { tanggal: 'desc' },
        take: 5
      });

      return unjournaledSessions.map(sesi => {
        const tgl = new Date(sesi.tanggal);
        const tglStr = tgl.toLocaleDateString('id-ID', {
          timeZone: timeZone || 'Asia/Jakarta',
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        });

        let timeLabel = '';
        if (sesi.waktu_mulai) {
          const wMulai = new Date(sesi.waktu_mulai).toLocaleTimeString('id-ID', {
            timeZone: timeZone || 'Asia/Jakarta',
            hour: '2-digit',
            minute: '2-digit',
          });
          timeLabel = ` • ${wMulai} WIB`;
        } else if (sesi.slot_kbm) {
          timeLabel = ` • Slot ${sesi.slot_kbm}`;
        }

        const mapelName = formatRecordMapelUnitLabel(sesi, 'KBM');
        const kelasName = sesi.Kelas?.nama_kelas || 'Kelas';

        return {
          id: `kbm_journal_${sesi.id}`,
          division: 'KURIKULUM',
          urgency: 'CRITICAL',
          title: 'Hutang Jurnal KBM',
          subtitle: `${mapelName} • ${kelasName} (${tglStr}${timeLabel})`,
          badgeText: 'Perlu Diisi',
          action: {
            label: 'Isi Jurnal ➔',
            type: 'MODAL',
            target: 'JURNAL_KBM_MODAL',
            payload: {
              id: sesi.id,
              kelas_nama: sesi.Kelas?.nama_kelas,
              mapel_nama: mapelName,
              kegiatan: `${mapelName} di ${kelasName} (${tglStr})`
            }
          },
          sourceModule: {
            table: 'SesiAbsensi',
            entityId: sesi.id
          }
        };
      });
    } catch (e) {
      return [];
    }
  }

  // --- DETECTOR 1C: Anomali Presensi Siswa Sesi KBM (Guru Hadir/Buka Sesi, Siswa Terlewat Diabsensi) ---
  private async detectKbmAttendanceAnomalies(
    tenantId: string,
    guruId: string,
    timeZone?: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const tz = timeZone || 'Asia/Jakarta';
      const result = await KbmAttendanceAnomalyService.detectAnomalies(tenantId, {
        guruId,
        daysBack: 14,
        limit: 5,
        timeZone: tz,
      });

      return (result.items || []).map(item => {
        const tgl = new Date(item.tanggal);
        const tglStr = tgl.toLocaleDateString('id-ID', {
          timeZone: tz,
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        });

        let timeLabel = '';
        if (item.waktu_mulai) {
          const wMulai = new Date(item.waktu_mulai).toLocaleTimeString('id-ID', {
            timeZone: tz,
            hour: '2-digit',
            minute: '2-digit',
          });
          timeLabel = ` • ${wMulai} WIB`;
        } else if (item.slot_kbm) {
          timeLabel = ` • Slot ${item.slot_kbm}`;
        }

        const badgeText =
          item.anomaly_type === 'EMPTY_STUDENT_LOG'
            ? '0 Log Siswa'
            : item.anomaly_type === 'CROSS_CHECK_CONFLICT'
            ? 'Konflik Gerbang'
            : 'Cek Alpa Massal';

        const title =
          item.anomaly_type === 'EMPTY_STUDENT_LOG'
            ? 'Presensi Siswa Belum Diisi'
            : 'Anomali Presensi Siswa';

        return {
          id: `kbm_anomaly_${item.sesi_id}`,
          division: 'KURIKULUM',
          urgency: 'CRITICAL',
          title,
          subtitle: `${item.mapel_label} • ${item.kelas_nama} (${tglStr}${timeLabel}) — ${item.reason_short}`,
          badgeText,
          action: {
            label: 'Koreksi Presensi ➔',
            type: 'MODAL',
            target: 'SESI_ATTENDANCE_MODAL',
            payload: {
              id: item.sesi_id,
              kelas_nama: item.kelas_nama,
              mapel_nama: item.mapel_label,
              tanggal: item.tanggal,
            },
          },
          sourceModule: {
            table: 'SesiAbsensi',
            entityId: item.sesi_id,
          },
        };
      });
    } catch (err) {
      console.error('[ActionHub] Error detectKbmAttendanceAnomalies:', err);
      return [];
    }
  }

  // --- DETECTOR 1D: Ringkasan Radar Anomali Presensi KBM (Untuk Kurikulum / Admin / Kepsek / Piket) ---
  private async detectKurikulumKbmAnomalySummary(
    tenantId: string,
    userId: string,
    guruId: string | undefined,
    timeZone?: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const now = new Date();
      const [userRecord, strukturRecord, piketRecord] = await Promise.all([
        prisma.user.findFirst({
          where: { id: userId, tenant_id: tenantId },
          select: { Role: { select: { name: true } } },
        }),
        prisma.organizationalAssignment.findFirst({
          where: {
            user_id: userId,
            tenant_id: tenantId,
            is_active: true,
            AND: [
              { OR: [{ start_date: null }, { start_date: { lte: now } }] },
              { OR: [{ end_date: null }, { end_date: { gte: now } }] },
            ],
            Position: {
              OR: [
                { code: STRUKTUR_CODES.KURIKULUM },
                { code: STRUKTUR_CODES.TU_KURIKULUM },
                { code: { contains: 'KURIKULUM', mode: 'insensitive' } },
                { code: { contains: 'KEPSEK', mode: 'insensitive' } },
                { code: { contains: 'PIKET', mode: 'insensitive' } },
                { name: { contains: 'Kurikulum', mode: 'insensitive' } },
                { name: { contains: 'Kepala Sekolah', mode: 'insensitive' } },
                { name: { contains: 'Piket', mode: 'insensitive' } },
              ],
            },
          },
          select: { id: true },
        }),
        guruId
          ? prisma.jadwalPiketGuru.findFirst({
              where: { tenant_id: tenantId, guru_id: guruId },
              select: { id: true },
            })
          : Promise.resolve(null),
      ]);

      const role = String(userRecord?.Role?.name || '').toUpperCase();
      const isPrivileged =
        role === 'ADMIN' ||
        role === 'KEPALA_SEKOLAH' ||
        role === 'SUPER_ADMIN' ||
        Boolean(strukturRecord) ||
        Boolean(piketRecord);

      if (!isPrivileged) {
        return [];
      }

      const result = await KbmAttendanceAnomalyService.detectAnomalies(tenantId, {
        daysBack: 14,
        limit: 50,
        timeZone: timeZone || 'Asia/Jakarta',
      });

      if (!result?.summary || result.summary.total === 0) {
        return [];
      }

      const { total, cross_check_conflict, mass_alpa, empty_student_log } = result.summary;

      return [
        {
          id: 'kurikulum_kbm_anomaly_summary',
          division: 'KURIKULUM',
          urgency: 'TODAY',
          title: 'Radar Anomali Presensi KBM',
          subtitle: `${total} sesi KBM terindikasi lupa absen siswa dalam 14 hari terakhir (Konflik Gerbang: ${cross_check_conflict}, Alpa Massal: ${mass_alpa}, 0 Log: ${empty_student_log})`,
          badgeText: `${total} Sesi`,
          action: {
            label: 'Buka Radar ➔',
            type: 'NAVIGATE',
            target: '/attendance/monitoring?view=anomalies',
          },
          sourceModule: {
            table: 'SesiAbsensi',
            entityId: 'kbm_anomaly_summary',
          },
        },
      ];
    } catch (err) {
      console.error('[ActionHub] Error detectKurikulumKbmAnomalySummary:', err);
      return [];
    }
  }

  // --- DETECTOR 1B: Irisan Jam KBM dengan Kegiatan Pembiasaan (Ketarunaan / Dhuha) ---
  private async detectOverlappingPembiasaanTasks(
    tenantId: string,
    guruId: string,
    startOfDay: Date,
    endOfDay: Date,
    timeZone?: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const tz = timeZone || 'Asia/Jakarta';
      const now = new Date();
      const dayName = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(now).toUpperCase();
      const dayEnumMap: Record<string, Hari> = {
        SUN: Hari.MINGGU,
        MON: Hari.SENIN,
        TUE: Hari.SELASA,
        WED: Hari.RABU,
        THU: Hari.KAMIS,
        FRI: Hari.JUMAT,
        SAT: Hari.SABTU,
      };
      const todayHari = dayEnumMap[dayName];
      if (!todayHari) return [];

      const [activeTp, activeSem] = await Promise.all([
        prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
        prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
      ]);

      const kbmWhere: any = {
        tenant_id: tenantId,
        guru_id: guruId,
        hari: todayHari,
      };
      if (activeTp?.id) kbmWhere.tahun_pelajaran_id = activeTp.id;
      if (activeSem?.id) kbmWhere.semester_id = activeSem.id;

      const { resolveKbmOperationalFilter } = await import('@/modules/attendance/helpers/kbm-operational-period.helper');
      const [rawKbmList, kbmOpFilter] = await Promise.all([
        prisma.jadwalKBM.findMany({
          where: kbmWhere,
          include: {
            Mapel: { select: { id: true, nama_mapel: true, kelompok_mapel: true } },
            UnitPengajaran: { select: { nama_unit: true } },
            Kelas: { select: { id: true, nama_kelas: true, tingkat: true } },
          },
          orderBy: { jam_mulai: 'asc' },
        }),
        resolveKbmOperationalFilter(tenantId, new Date().toISOString().slice(0, 10)),
      ]);

      const kbmList = kbmOpFilter.filterActiveSchedules(rawKbmList);

      if (kbmList.length === 0) return [];

      const kegiatanList = await prisma.jadwalKegiatan.findMany({
        where: { tenant_id: tenantId, aktif: true },
      });

      const parseMin = (t?: string | null) => {
        if (!t || !t.includes(':')) return null;
        const [h, m] = t.split(':').map(Number);
        return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
      };

      const todayStr = String(todayHari).toUpperCase();
      const items: UnifiedActionItem[] = [];

      for (const keg of kegiatanList) {
        if (/pulang/i.test(keg.nama || '')) continue;
        const days: string[] = Array.isArray(keg.hari)
          ? keg.hari.map((d: any) => String(d).trim().toUpperCase())
          : String(keg.hari || '').split(',').map((d) => d.trim().toUpperCase());
        if (!days.includes(todayStr)) continue;

        const kegStart = parseMin(keg.waktu_mulai) ?? 0;
        const kegEnd = parseMin(keg.waktu_selesai);
        if (kegEnd === null || kegStart >= 12 * 60) continue;

        const overlappingKbm = kbmList.find((kbm) => {
          const kbmStart = parseMin(kbm.jam_mulai);
          const kbmEnd = parseMin(kbm.jam_selesai) ?? (kbmStart !== null ? kbmStart + 45 : null);
          if (kbmStart === null || kbmEnd === null) return false;
          return kegEnd > kbmStart && kegStart < kbmEnd;
        });

        if (!overlappingKbm) continue;

        // Cek apakah guru sudah absen di Terminal Unified Kegiatan hari ini
        const alreadyTapped = await prisma.absenGuru.findFirst({
          where: {
            tenant_id: tenantId,
            guru_id: guruId,
            status: { in: ['HADIR', 'TERLAMBAT', 'TEPAT_WAKTU'] },
            SesiAbsensi: {
              tanggal: { gte: startOfDay, lte: endOfDay },
              OR: [
                { jadwal_kegiatan_id: keg.id },
                ...(keg.jenis_kegiatan ? [{ jenis_kegiatan: keg.jenis_kegiatan }] : []),
              ],
            },
          },
          select: { id: true },
        });

        if (alreadyTapped) continue;

        const mapelName = formatRecordMapelUnitLabel(overlappingKbm, 'KBM');
        const kelasName = overlappingKbm.Kelas?.nama_kelas || '';

        items.push({
          id: `pembiasaan_overlap_${keg.id}`,
          division: 'KESISWAAN',
          urgency: 'CRITICAL',
          roleGroup: { key: 'GURU', label: 'Sebagai Guru', order: 1 },
          title: `Wajib Hadir Fisik: ${keg.nama}`,
          subtitle: `Jam KBM ${mapelName}${kelasName ? ` (${kelasName})` : ''} pukul ${overlappingKbm.jam_mulai} WIB beririsan dengan ${keg.nama} (${keg.waktu_mulai}–${keg.waktu_selesai} WIB). Hadir fisik & presensi melalui Panitia ${keg.nama} di lokasi agar tidak dianggap telat saat presensi KBM.`,
          badgeText: 'Wajib Hadir Fisik',
          action: {
            label: 'Lihat Jadwal KBM ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=kbm',
          },
          sourceModule: {
            table: 'JadwalKegiatan',
            entityId: keg.id,
          },
        });
      }

      return items;
    } catch (e) {
      console.warn('[ActionHub] detectOverlappingPembiasaanTasks error:', e);
      return [];
    }
  }

  // --- DETECTOR 2: Piket KBM Harian & Mingguan (Modul Kesiswaan/Piket) ---
  private async detectPiketDuty(
    tenantId: string, 
    guruId: string, 
    dateStr: string, 
    timeZone?: string
  ): Promise<UnifiedActionItem[]> {
    try {
      // 1. Dapatkan periode Tahun Pelajaran & Semester aktif
      const [activeTp, activeSem] = await Promise.all([
        prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true }
        }),
        prisma.semester.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true }
        })
      ]);

      const whereCondition: any = {
        tenant_id: tenantId,
        guru_id: guruId,
      };
      if (activeTp?.id) whereCondition.tahun_pelajaran_id = activeTp.id;
      if (activeSem?.id) whereCondition.semester_id = activeSem.id;

      const piketList = await prisma.jadwalPiketGuru.findMany({
        where: whereCondition,
      });

      if (!piketList || piketList.length === 0) return [];

      const dayMap: Record<Hari, number> = {
        [Hari.MINGGU]: 0,
        [Hari.SENIN]: 1,
        [Hari.SELASA]: 2,
        [Hari.RABU]: 3,
        [Hari.KAMIS]: 4,
        [Hari.JUMAT]: 5,
        [Hari.SABTU]: 6,
      };

      const dayDisplayNames: Record<Hari, string> = {
        [Hari.MINGGU]: 'Minggu',
        [Hari.SENIN]: 'Senin',
        [Hari.SELASA]: 'Selasa',
        [Hari.RABU]: 'Rabu',
        [Hari.KAMIS]: 'Kamis',
        [Hari.JUMAT]: 'Jumat',
        [Hari.SABTU]: 'Sabtu',
      };

      // Hitung indeks hari saat ini sesuai tanggal operasional sekolah
      const targetDate = new Date(`${dateStr}T12:00:00Z`);
      const currentDayIndex = targetDate.getUTCDay();

      const actionItems: UnifiedActionItem[] = [];

      for (const piket of piketList) {
        const piketDayIndex = dayMap[piket.hari];
        if (piketDayIndex === undefined) continue;

        // Jarak hari ke depan (0 = hari ini, 1 = besok, ..., 6 = 6 hari lagi)
        const diffDays = (piketDayIndex - currentDayIndex + 7) % 7;
        const hariLabel = dayDisplayNames[piket.hari] || piket.hari;

        // Susun format waktu operasional piket (Jam & Slot)
        const timeStr = piket.jam_mulai && piket.jam_selesai 
          ? `Pukul ${piket.jam_mulai} - ${piket.jam_selesai} WIB`
          : piket.jam_mulai 
          ? `Mulai ${piket.jam_mulai} WIB`
          : null;
        const slotStr = piket.slot_mulai && piket.slot_selesai
          ? `Slot ${piket.slot_mulai} - ${piket.slot_selesai}`
          : null;
        const posText = piket.pos_piket || 'Pos Piket Utama';

        let dutySubtitle = posText;
        if (timeStr && slotStr) {
          dutySubtitle += ` • ${timeStr} (${slotStr})`;
        } else if (timeStr) {
          dutySubtitle += ` • ${timeStr}`;
        } else if (slotStr) {
          dutySubtitle += ` • ${slotStr}`;
        } else {
          dutySubtitle += ' • Sepanjang Hari';
        }

        if (diffDays === 0) {
          // Bertugas Hari Ini (TODAY)
          actionItems.push({
            id: `piket_duty_today_${piket.id}`,
            division: 'PIKET',
            urgency: 'TODAY',
            title: 'Jadwal Piket KBM Hari Ini',
            subtitle: dutySubtitle,
            badgeText: 'Hari Ini',
            deadline: piket.jam_selesai ? `${piket.jam_selesai} WIB` : null,
            action: {
              label: 'Buka Piket ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=kelola&subtab=GURU_KBM'
            },
            sourceModule: {
              table: 'JadwalPiketGuru',
              entityId: piket.id
            }
          });
        } else {
          // Jadwal Bertugas Mendatang (UPCOMING)
          const relativeText = diffDays === 1 ? 'Besok' : `${diffDays} hari lagi`;
          actionItems.push({
            id: `piket_duty_upcoming_${piket.id}`,
            division: 'PIKET',
            urgency: 'UPCOMING',
            title: `Jadwal Piket: ${hariLabel}`,
            subtitle: dutySubtitle,
            badgeText: `${hariLabel} (${relativeText})`,
            deadline: piket.jam_mulai ? `${piket.jam_mulai} WIB` : null,
            action: {
              label: 'Buka Piket ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=kelola&subtab=GURU_KBM'
            },
            sourceModule: {
              table: 'JadwalPiketGuru',
              entityId: piket.id
            }
          });
        }
      }

      // Urutkan item piket: TODAY duluan, lalu UPCOMING terdekat
      actionItems.sort((a, b) => {
        if (a.urgency === 'TODAY' && b.urgency !== 'TODAY') return -1;
        if (b.urgency === 'TODAY' && a.urgency !== 'TODAY') return 1;
        return 0;
      });

      return actionItems;
    } catch (e) {
      return [];
    }
  }

  // --- DETECTOR 3: Pembina Upacara Terdekat (Modul Kesiswaan) ---
  private async detectUpacaraDuty(tenantId: string, guruId: string, startOfDay: Date): Promise<UnifiedActionItem[]> {
    try {
      const nextWeek = new Date(startOfDay.getTime() + (7 * 24 * 60 * 60 * 1000));

      const upacara = await prisma.jadwalPembinaUpacara.findFirst({
        where: {
          tenant_id: tenantId,
          guru_id: guruId,
          tanggal: { gte: startOfDay, lte: nextWeek },
          status: 'DIJADWALKAN'
        },
        include: {
          KelasPetugas: { select: { nama_kelas: true } }
        },
        orderBy: { tanggal: 'asc' }
      });

      if (!upacara) return [];

      const tglFormatted = new Date(upacara.tanggal).toLocaleDateString('id-ID', {
        weekday: 'short',
        day: '2-digit',
        month: 'short'
      });

      return [{
        id: `upacara_duty_${upacara.id}`,
        division: 'KESISWAAN',
        urgency: 'UPCOMING',
        title: 'Petugas Pembina Upacara',
        subtitle: `Tema: ${upacara.tema_amanat || 'Kedisiplinan'} • ${upacara.KelasPetugas?.nama_kelas ? 'Petugas: ' + upacara.KelasPetugas.nama_kelas : 'Upacara Bendera'}`,
        badgeText: tglFormatted,
        action: {
          label: 'Detail Upacara ➔',
          type: 'NAVIGATE',
          target: '/dashboard?tab=kelola'
        },
        sourceModule: {
          table: 'JadwalPembinaUpacara',
          entityId: upacara.id
        }
      }];
    } catch (e) {
      return [];
    }
  }

  // --- DETECTOR 4: Penginputan Nilai PKL & Nilai Sidang (Modul Hubin) ---
  private async detectPklTasks(tenantId: string, guruId: string): Promise<UnifiedActionItem[]> {
    try {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });

      const tpFilter = activeTp?.id
        ? {
            OR: [
              { Siswa: { tahun_pelajaran_id: activeTp.id } },
              { SiswaAkademik: { tahun_pelajaran_id: activeTp.id } },
            ],
          }
        : {};

      const items: UnifiedActionItem[] = [];

      // 1. Channel Penginputan Nilai PKL (Kandidat Guru dari Ploting Penempatan Siswa PKL — hanya siswa AKTIF)
      const bimbinganStudents = await prisma.siswaPkl.findMany({
        where: {
          tenant_id: tenantId,
          pembimbing_id: guruId,
          status: { in: ['AKTIF', 'SELESAI'] },
          AND: [
            { Siswa: { status: 'AKTIF' } },
            { OR: [{ siswa_akademik_id: null }, { SiswaAkademik: { status: 'AKTIF' } }] },
          ],
          ...tpFilter,
        },
        select: {
          id: true,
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
          Siswa: { select: { status: true } },
        },
      });

      const isPositiveScore = (v: unknown) => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v)) && Number(v) > 0;
      const isExemptedPkl = (row: any) => {
        const st = String(row?.Siswa?.status || 'AKTIF').toUpperCase();
        const sanggah = (row?.nilai_json as any)?.pkl_sanggah;
        return st !== 'AKTIF' || (sanggah?.active === true && sanggah?.status !== 'REJECTED');
      };

      const activeBimbinganStudents = bimbinganStudents.filter((s) => !isExemptedPkl(s));

      if (activeBimbinganStudents.length > 0) {
        const totalBimbingan = activeBimbinganStudents.length;
        const assessedBimbingan = activeBimbinganStudents.filter((s) => {
          const all8Scores = [
            s.hard_kompetensi_teknis,
            s.hard_sop_k3lh,
            s.hard_alur_bisnis,
            s.soft_kedisiplinan,
            s.soft_kerajinan_inisiatif,
            s.soft_kerjasama,
            s.soft_kejujuran,
            s.soft_tanggung_jawab,
          ].every(isPositiveScore);
          const hasPimpinan = typeof s.penanggung_jawab_nama === 'string' && s.penanggung_jawab_nama.trim().length > 0;
          const hasInstruktur = typeof s.instruktur_nama === 'string' && s.instruktur_nama.trim().length > 0;
          return all8Scores && hasPimpinan && hasInstruktur;
        }).length;
        const unassessedBimbingan = totalBimbingan - assessedBimbingan;

        items.push({
          id: `pkl_nilai_pembimbing_${guruId}`,
          division: 'HUBIN',
          urgency: unassessedBimbingan > 0 ? 'CRITICAL' : 'INFO',
          title: 'Penginputan Nilai PKL',
          subtitle: unassessedBimbingan > 0
            ? `${totalBimbingan} Siswa bimbingan PKL (${unassessedBimbingan} belum dinilai)`
            : `${totalBimbingan} Siswa bimbingan PKL (Semua telah dinilai)`,
          badgeText: unassessedBimbingan > 0 ? `${unassessedBimbingan} Belum Dinilai` : 'Lengkap',
          progress: {
            current: assessedBimbingan,
            total: totalBimbingan,
            percent: Math.round((assessedBimbingan / totalBimbingan) * 100),
            label: `${assessedBimbingan}/${totalBimbingan} Dinilai`,
            variant: unassessedBimbingan > 0 ? 'rose' : 'emerald',
          },
          action: {
            label: 'Input Nilai ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=pembimbing_pkl&subtab=penilaian',
          },
          sourceModule: {
            table: 'SiswaPkl',
            entityId: guruId,
          },
        });
      }

      // 2. Channel Penginputan Nilai Sidang (Kandidat Guru dari Ploting Penguji Sidang PKL — hanya siswa AKTIF)
      const sidangStudents = await prisma.siswaPkl.findMany({
        where: {
          tenant_id: tenantId,
          status: { in: ['AKTIF', 'SELESAI'] },
          nilai_json: {
            path: ['penguji_id'],
            equals: guruId,
          },
          AND: [
            { Siswa: { status: 'AKTIF' } },
            { OR: [{ siswa_akademik_id: null }, { SiswaAkademik: { status: 'AKTIF' } }] },
          ],
          ...tpFilter,
        },
        select: {
          id: true,
          nilai_json: true,
          Siswa: { select: { status: true } },
        },
      });

      const activeSidangStudents = sidangStudents.filter((s) => !isExemptedPkl(s));

      if (activeSidangStudents.length > 0) {
        const totalSidang = activeSidangStudents.length;
        const assessedSidang = activeSidangStudents.filter((s) => {
          const nJson = (s.nilai_json as any) || {};
          return [
            nJson.sidang_portofolio,
            nJson.sidang_materi,
            nJson.sidang_komunikasi,
            nJson.sidang_sikap,
          ].every(isPositiveScore);
        }).length;
        const unassessedSidang = totalSidang - assessedSidang;

        items.push({
          id: `pkl_nilai_sidang_${guruId}`,
          division: 'HUBIN',
          urgency: unassessedSidang > 0 ? 'CRITICAL' : 'INFO',
          title: 'Penginputan Nilai Sidang PKL',
          subtitle: unassessedSidang > 0
            ? `${totalSidang} Siswa uji sidang PKL (${unassessedSidang} belum dinilai sidang)`
            : `${totalSidang} Siswa uji sidang PKL (Semua telah dinilai sidang)`,
          badgeText: unassessedSidang > 0 ? `${unassessedSidang} Belum Diuji` : 'Lengkap',
          progress: {
            current: assessedSidang,
            total: totalSidang,
            percent: Math.round((assessedSidang / totalSidang) * 100),
            label: `${assessedSidang}/${totalSidang} Teruji`,
            variant: unassessedSidang > 0 ? 'rose' : 'emerald',
          },
          action: {
            label: 'Nilai Sidang ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=ringkasan&subtab=sidang_guru',
          },
          sourceModule: {
            table: 'SiswaPkl',
            entityId: guruId,
          },
        });
      }

      return items;
    } catch (e) {
      return [];
    }
  }

  // --- DETECTOR 4B: Formulasi TP DU/DI (Khusus Kepala Jurusan / Kaprog) ---
  private async detectKaprogTpDudiTasks(
    tenantId: string,
    userId: string,
    guruId?: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const now = new Date();

      // 1. Ambil penugasan organisasi aktif user sebagai KAPROG / KAJUR
      const assignments = await prisma.organizationalAssignment.findMany({
        where: {
          user_id: userId,
          tenant_id: tenantId,
          is_active: true,
          AND: [
            { OR: [{ start_date: null }, { start_date: { lte: now } }] },
            { OR: [{ end_date: null }, { end_date: { gte: now } }] },
          ],
          Position: {
            OR: [
              { code: STRUKTUR_CODES.KAPROG },
              { code: { contains: 'KAPROG', mode: 'insensitive' } },
              { code: { contains: 'KAJUR', mode: 'insensitive' } },
              { name: { contains: 'Ketua Jurusan', mode: 'insensitive' } },
              { name: { contains: 'Kepala Program', mode: 'insensitive' } },
            ],
          },
        },
        include: {
          Unit: {
            select: { id: true, nama: true, singkatan: true, kode: true },
          },
        },
      });

      if (!assignments || assignments.length === 0) {
        return [];
      }

      // Ambil tahun pelajaran aktif
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true },
      });

      const items: UnifiedActionItem[] = [];

      for (const assignment of assignments) {
        const jurusan = assignment.Unit;
        if (!jurusan) continue;

        try {
          const pklSummary = await this.hubinPenilaianService.getKaprogPklSummary(
            tenantId,
            userId,
            jurusan.id,
            undefined,
            { tahunPelajaranId: activeTp?.id }
          );

          const tpStatus = pklSummary?.tpStatus || {
            totalMitra: 0,
            filledMitra: 0,
            pendingMitra: 0,
            completionPercentage: 100,
          };

          const totalMitra = tpStatus.totalMitra || 0;
          const filledMitra = tpStatus.filledMitra || 0;
          const pendingMitra = tpStatus.pendingMitra || 0;
          const completionPercentage = tpStatus.completionPercentage || 0;
          const jurusanLabel = jurusan.singkatan || jurusan.nama;

          if (pendingMitra > 0) {
            items.push({
              id: `kaprog_tp_dudi_${jurusan.id}`,
              division: 'HUBIN',
              urgency: 'CRITICAL',
              title: `Formulasi TP DU/DI — ${jurusanLabel}`,
              subtitle: `Anda seorang Kajur. Ada pekerjaan pengisian rumusan Tujuan Pembelajaran (TP) PKL untuk ${pendingMitra} dari ${totalMitra} Mitra Industri.${
                (tpStatus.rolloverAvailableCount || 0) > 0
                  ? ` ${tpStatus.rolloverAvailableCount} di antaranya bisa disalin dari rumusan tahun lalu.`
                  : ''
              }`,
              badgeText: `${pendingMitra} Mitra Belum Diisi`,
              progress: {
                current: filledMitra,
                total: totalMitra,
                percent: completionPercentage,
                label: `${filledMitra}/${totalMitra} Mitra Terformulasi`,
                variant: 'rose',
              },
              action: {
                label: 'Isi TP DUDI ➔',
                type: 'NAVIGATE',
                target: `/dashboard?tab=kaprog&subtab=pkl&jurusan_id=${jurusan.id}`,
              },
              sourceModule: {
                table: 'SettingDeskripsiPkl',
                entityId: jurusan.id,
              },
            });
          } else if (totalMitra > 0 && pendingMitra === 0) {
            items.push({
              id: `kaprog_tp_dudi_${jurusan.id}`,
              division: 'HUBIN',
              urgency: 'INFO',
              title: `Formulasi TP DU/DI — ${jurusanLabel}`,
              subtitle: `Anda seorang Kajur. Seluruh rumusan Tujuan Pembelajaran (TP) PKL untuk ${totalMitra} Mitra Industri telah lengkap.`,
              badgeText: 'Lengkap',
              progress: {
                current: totalMitra,
                total: totalMitra,
                percent: 100,
                label: `${totalMitra}/${totalMitra} Mitra Selesai`,
                variant: 'emerald',
              },
              action: {
                label: 'Lihat Formulasi ➔',
                type: 'NAVIGATE',
                target: `/dashboard?tab=kaprog&subtab=pkl&jurusan_id=${jurusan.id}`,
              },
              sourceModule: {
                table: 'SettingDeskripsiPkl',
                entityId: jurusan.id,
              },
            });
          }

          // ── KANAL 2 KAJUR: Ploting Guru Penguji Sidang PKL ──
          const plotingStatus = (pklSummary as any)?.plotingPengujiStatus || {
            totalSiswa: 0,
            sudahDiplot: 0,
            belumDiplot: 0,
            completionPercentage: 100,
          };

          const totalSiswaPloting = plotingStatus.totalSiswa || 0;
          const sudahDiplot = plotingStatus.sudahDiplot || 0;
          const belumDiplot = plotingStatus.belumDiplot || 0;
          const completionPloting = plotingStatus.completionPercentage || 0;

          if (belumDiplot > 0) {
            items.push({
              id: `kaprog_ploting_penguji_${jurusan.id}`,
              division: 'HUBIN',
              urgency: 'CRITICAL',
              title: `Ploting Penguji Sidang PKL — ${jurusanLabel}`,
              subtitle: `Anda seorang Kajur. Ada pekerjaan ploting Guru Penguji Sidang PKL untuk ${belumDiplot} dari ${totalSiswaPloting} siswa PKL.`,
              badgeText: `${belumDiplot} Belum Diplot`,
              progress: {
                current: sudahDiplot,
                total: totalSiswaPloting,
                percent: completionPloting,
                label: `${sudahDiplot}/${totalSiswaPloting} Terploting`,
                variant: 'rose',
              },
              action: {
                label: 'Ploting Penguji ➔',
                type: 'NAVIGATE',
                target: `/dashboard?tab=kaprog&subtab=ploting_penguji&jurusan_id=${jurusan.id}`,
              },
              sourceModule: {
                table: 'SiswaPkl',
                entityId: jurusan.id,
              },
            });
          } else if (totalSiswaPloting > 0 && belumDiplot === 0) {
            items.push({
              id: `kaprog_ploting_penguji_${jurusan.id}`,
              division: 'HUBIN',
              urgency: 'INFO',
              title: `Ploting Penguji Sidang PKL — ${jurusanLabel}`,
              subtitle: `Anda seorang Kajur. Seluruh siswa PKL (${totalSiswaPloting} siswa) telah selesai diplot Penguji Sidang.`,
              badgeText: 'Lengkap',
              progress: {
                current: totalSiswaPloting,
                total: totalSiswaPloting,
                percent: 100,
                label: `${totalSiswaPloting}/${totalSiswaPloting} Terploting`,
                variant: 'emerald',
              },
              action: {
                label: 'Lihat Ploting ➔',
                type: 'NAVIGATE',
                target: `/dashboard?tab=kaprog&subtab=ploting_penguji&jurusan_id=${jurusan.id}`,
              },
              sourceModule: {
                table: 'SiswaPkl',
                entityId: jurusan.id,
              },
            });
          }

          // ── KANAL 3 KAJUR: Monitoring & Ingatkan Pembimbing PKL (Input Nilai DUDI + Identitas Pimpinan/Instruktur) ──
          const penilaianStatus = (pklSummary as any)?.penilaianStatus || {
            totalSiswaPkl: 0,
            sudahDinilaiDudi: 0,
            belumDinilaiDudi: 0,
            unassessedPembimbingCount: 0,
            unassessedPengujiCount: 0,
            sudahSidang: 0,
            belumSidang: 0,
          };

          const totalSiswaNilai = penilaianStatus.totalSiswaPkl || 0;
          const sudahDinilai = penilaianStatus.sudahDinilaiDudi || 0;
          const belumDinilai = penilaianStatus.belumDinilaiDudi || 0;
          const unassessedPembimbing = penilaianStatus.unassessedPembimbingCount || 0;
          const percentNilai = totalSiswaNilai > 0 ? Math.round((sudahDinilai / totalSiswaNilai) * 100) : 100;

          if (belumDinilai > 0) {
            items.push({
              id: `kaprog_reminder_pembimbing_${jurusan.id}`,
              division: 'HUBIN',
              urgency: 'CRITICAL',
              title: `Monitoring Nilai Pembimbing PKL — ${jurusanLabel}`,
              subtitle: unassessedPembimbing > 0
                ? `Anda seorang Kajur. Ada ${belumDinilai} dari ${totalSiswaNilai} siswa PKL yang belum lengkap 8 komponen nilai DUDI & identitas Pimpinan/Instruktur oleh ${unassessedPembimbing} Guru Pembimbing PKL. Segera ingatkan pembimbing!`
                : `Anda seorang Kajur. Ada ${belumDinilai} dari ${totalSiswaNilai} siswa PKL yang belum lengkap 8 komponen nilai DUDI & identitas Pimpinan/Instruktur.`,
              badgeText: `${belumDinilai} Belum Lengkap`,
              progress: {
                current: sudahDinilai,
                total: totalSiswaNilai,
                percent: percentNilai,
                label: `${sudahDinilai}/${totalSiswaNilai} Lengkap`,
                variant: 'rose',
              },
              action: {
                label: 'Ingatkan Pembimbing ➔',
                type: 'NAVIGATE',
                target: `/dashboard?tab=kaprog&subtab=nilai_pkl&jurusan_id=${jurusan.id}`,
              },
              sourceModule: {
                table: 'SiswaPkl',
                entityId: jurusan.id,
              },
            });
          } else if (totalSiswaNilai > 0 && belumDinilai === 0) {
            items.push({
              id: `kaprog_reminder_pembimbing_${jurusan.id}`,
              division: 'HUBIN',
              urgency: 'INFO',
              title: `Monitoring Nilai Pembimbing PKL — ${jurusanLabel}`,
              subtitle: `Anda seorang Kajur. Seluruh siswa PKL (${totalSiswaNilai} siswa) telah lengkap 8 komponen nilai DUDI & identitas Pimpinan/Instruktur.`,
              badgeText: 'Lengkap',
              progress: {
                current: totalSiswaNilai,
                total: totalSiswaNilai,
                percent: 100,
                label: `${totalSiswaNilai}/${totalSiswaNilai} Lengkap`,
                variant: 'emerald',
              },
              action: {
                label: 'Lihat Nilai PKL ➔',
                type: 'NAVIGATE',
                target: `/dashboard?tab=kaprog&subtab=nilai_pkl&jurusan_id=${jurusan.id}`,
              },
              sourceModule: {
                table: 'SiswaPkl',
                entityId: jurusan.id,
              },
            });
          }

          // ── KANAL 4 KAJUR: Monitoring & Ingatkan Penguji Sidang PKL (Input 4 Komponen Nilai Sidang) ──
          const sudahSidang = penilaianStatus.sudahSidang || 0;
          const belumSidang = penilaianStatus.belumSidang || 0;
          const unassessedPenguji = penilaianStatus.unassessedPengujiCount || 0;
          const percentSidang = totalSiswaNilai > 0 ? Math.round((sudahSidang / totalSiswaNilai) * 100) : 100;

          if (belumSidang > 0) {
            items.push({
              id: `kaprog_reminder_penguji_${jurusan.id}`,
              division: 'HUBIN',
              urgency: 'CRITICAL',
              title: `Monitoring Nilai Sidang PKL — ${jurusanLabel}`,
              subtitle: unassessedPenguji > 0
                ? `Anda seorang Kajur. Ada ${belumSidang} dari ${totalSiswaNilai} siswa PKL yang belum lengkap 4 komponen nilai Sidang oleh ${unassessedPenguji} Guru Penguji Sidang. Segera ingatkan penguji!`
                : `Anda seorang Kajur. Ada ${belumSidang} dari ${totalSiswaNilai} siswa PKL yang belum lengkap 4 komponen nilai Sidang PKL.`,
              badgeText: `${belumSidang} Belum Sidang`,
              progress: {
                current: sudahSidang,
                total: totalSiswaNilai,
                percent: percentSidang,
                label: `${sudahSidang}/${totalSiswaNilai} Teruji`,
                variant: 'rose',
              },
              action: {
                label: 'Ingatkan Penguji ➔',
                type: 'NAVIGATE',
                target: `/dashboard?tab=kaprog&subtab=sidang_pkl&jurusan_id=${jurusan.id}`,
              },
              sourceModule: {
                table: 'SiswaPkl',
                entityId: jurusan.id,
              },
            });
          } else if (totalSiswaNilai > 0 && belumSidang === 0) {
            items.push({
              id: `kaprog_reminder_penguji_${jurusan.id}`,
              division: 'HUBIN',
              urgency: 'INFO',
              title: `Monitoring Nilai Sidang PKL — ${jurusanLabel}`,
              subtitle: `Anda seorang Kajur. Seluruh siswa PKL (${totalSiswaNilai} siswa) telah lengkap 4 komponen nilai Sidang PKL.`,
              badgeText: 'Lengkap',
              progress: {
                current: totalSiswaNilai,
                total: totalSiswaNilai,
                percent: 100,
                label: `${totalSiswaNilai}/${totalSiswaNilai} Teruji`,
                variant: 'emerald',
              },
              action: {
                label: 'Lihat Nilai Sidang ➔',
                type: 'NAVIGATE',
                target: `/dashboard?tab=kaprog&subtab=sidang_pkl&jurusan_id=${jurusan.id}`,
              },
              sourceModule: {
                table: 'SiswaPkl',
                entityId: jurusan.id,
              },
            });
          }
        } catch (innerErr) {
          // Fail gracefully per jurusan
        }
      }

      return items;
    } catch (error) {
      return [];
    }
  }

  // --- DETECTOR 4C: Staf Hubin — Ingatkan Kaprog Terkait Nilai PKL & Sidang Belum Tuntas ---
  private async detectHubinStaffPklReminderTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const now = new Date();
      const hubinAssignment = await prisma.organizationalAssignment.findFirst({
        where: {
          user_id: userId,
          tenant_id: tenantId,
          is_active: true,
          AND: [
            { OR: [{ start_date: null }, { start_date: { lte: now } }] },
            { OR: [{ end_date: null }, { end_date: { gte: now } }] },
          ],
          Position: {
            OR: [
              { code: STRUKTUR_CODES.HUBIN },
              { code: { contains: 'HUBIN', mode: 'insensitive' } },
              { name: { contains: 'Hubin', mode: 'insensitive' } },
              { name: { contains: 'Hubungan Industri', mode: 'insensitive' } },
            ],
          },
        },
        select: { id: true },
      });

      if (!hubinAssignment) return [];

      const [activeTp, jurusans] = await Promise.all([
        prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true },
        }),
        prisma.jurusan.findMany({
          where: { tenant_id: tenantId },
          select: { id: true, nama: true, singkatan: true },
          orderBy: { nama: 'asc' },
        }),
      ]);

      if (!jurusans || jurusans.length === 0) return [];

      const summaries = await Promise.all(
        jurusans.map(async (j) => {
          try {
            const pklSummary = await this.hubinPenilaianService.getKaprogPklSummary(
              tenantId,
              '',
              j.id,
              undefined,
              { tahunPelajaranId: activeTp?.id }
            );
            return { jurusan: j, pklSummary };
          } catch {
            return null;
          }
        })
      );

      let totalSiswaAll = 0;
      let totalSudahNilai = 0;
      let totalBelumNilai = 0;
      let totalSudahSidang = 0;
      let totalBelumSidang = 0;
      const incompleteNilaiJurusans: string[] = [];
      const incompleteSidangJurusans: string[] = [];

      for (const entry of summaries) {
        if (!entry || !entry.pklSummary) continue;
        const ps = (entry.pklSummary as any).penilaianStatus || {};
        const total = ps.totalSiswaPkl || 0;
        if (total === 0) continue;

        const label = entry.jurusan.singkatan || entry.jurusan.nama;
        const sudahNilai = ps.sudahDinilaiDudi || 0;
        const belumNilai = ps.belumDinilaiDudi || 0;
        const sudahSidang = ps.sudahSidang || 0;
        const belumSidang = ps.belumSidang || 0;

        totalSiswaAll += total;
        totalSudahNilai += sudahNilai;
        totalBelumNilai += belumNilai;
        totalSudahSidang += sudahSidang;
        totalBelumSidang += belumSidang;

        if (belumNilai > 0) incompleteNilaiJurusans.push(`${label} (${belumNilai})`);
        if (belumSidang > 0) incompleteSidangJurusans.push(`${label} (${belumSidang})`);
      }

      if (totalSiswaAll === 0) return [];

      const items: UnifiedActionItem[] = [];
      const percentNilai = Math.round((totalSudahNilai / totalSiswaAll) * 100);
      const percentSidang = Math.round((totalSudahSidang / totalSiswaAll) * 100);

      // Kanal 1: Pengingat Nilai PKL (DUDI) ke Kaprog
      if (totalBelumNilai > 0) {
        const previewJurusan = incompleteNilaiJurusans.slice(0, 4).join(', ') +
          (incompleteNilaiJurusans.length > 4 ? ` +${incompleteNilaiJurusans.length - 4} jurusan` : '');
        items.push({
          id: `hubin_staff_reminder_nilai_pkl_${tenantId}`,
          division: 'HUBIN',
          urgency: 'CRITICAL',
          title: 'Ingatkan Kaprog: Nilai PKL Belum Tuntas',
          subtitle: `Anda sebagai Staf Hubin. Ada ${totalBelumNilai} dari ${totalSiswaAll} siswa PKL belum lengkap nilai DUDI pada ${incompleteNilaiJurusans.length} jurusan (${previewJurusan}). Segera ingatkan Kaprog terkait!`,
          badgeText: `${totalBelumNilai} Belum Tuntas`,
          progress: {
            current: totalSudahNilai,
            total: totalSiswaAll,
            percent: percentNilai,
            label: `${totalSudahNilai}/${totalSiswaAll} Siswa (${percentNilai}%)`,
            variant: 'rose',
          },
          action: {
            label: 'Pantau Nilai PKL ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=hubin&subtab=nilai',
          },
          sourceModule: {
            table: 'SiswaPkl',
            entityId: tenantId,
          },
        });
      } else {
        items.push({
          id: `hubin_staff_reminder_nilai_pkl_${tenantId}`,
          division: 'HUBIN',
          urgency: 'INFO',
          title: 'Monitoring Nilai PKL Seluruh Jurusan',
          subtitle: `Anda sebagai Staf Hubin. Seluruh nilai PKL (${totalSiswaAll} siswa) di semua jurusan telah tuntas dilengkapi.`,
          badgeText: 'Tuntas',
          progress: {
            current: totalSiswaAll,
            total: totalSiswaAll,
            percent: 100,
            label: `${totalSiswaAll}/${totalSiswaAll} Siswa (100%)`,
            variant: 'emerald',
          },
          action: {
            label: 'Lihat Nilai PKL ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=hubin&subtab=nilai',
          },
          sourceModule: {
            table: 'SiswaPkl',
            entityId: tenantId,
          },
        });
      }

      // Kanal 2: Pengingat Nilai Sidang PKL ke Kaprog
      if (totalBelumSidang > 0) {
        const previewSidang = incompleteSidangJurusans.slice(0, 4).join(', ') +
          (incompleteSidangJurusans.length > 4 ? ` +${incompleteSidangJurusans.length - 4} jurusan` : '');
        items.push({
          id: `hubin_staff_reminder_nilai_sidang_${tenantId}`,
          division: 'HUBIN',
          urgency: 'CRITICAL',
          title: 'Ingatkan Kaprog: Nilai Sidang PKL Belum Tuntas',
          subtitle: `Anda sebagai Staf Hubin. Ada ${totalBelumSidang} dari ${totalSiswaAll} siswa PKL belum lengkap nilai Sidang pada ${incompleteSidangJurusans.length} jurusan (${previewSidang}). Segera ingatkan Kaprog terkait!`,
          badgeText: `${totalBelumSidang} Belum Tuntas`,
          progress: {
            current: totalSudahSidang,
            total: totalSiswaAll,
            percent: percentSidang,
            label: `${totalSudahSidang}/${totalSiswaAll} Siswa (${percentSidang}%)`,
            variant: 'rose',
          },
          action: {
            label: 'Pantau Nilai Sidang ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=hubin&subtab=nilai',
          },
          sourceModule: {
            table: 'SiswaPkl',
            entityId: tenantId,
          },
        });
      } else {
        items.push({
          id: `hubin_staff_reminder_nilai_sidang_${tenantId}`,
          division: 'HUBIN',
          urgency: 'INFO',
          title: 'Monitoring Nilai Sidang PKL Seluruh Jurusan',
          subtitle: `Anda sebagai Staf Hubin. Seluruh nilai Sidang PKL (${totalSiswaAll} siswa) di semua jurusan telah tuntas dilengkapi.`,
          badgeText: 'Tuntas',
          progress: {
            current: totalSiswaAll,
            total: totalSiswaAll,
            percent: 100,
            label: `${totalSiswaAll}/${totalSiswaAll} Siswa (100%)`,
            variant: 'emerald',
          },
          action: {
            label: 'Lihat Nilai Sidang ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=hubin&subtab=nilai',
          },
          sourceModule: {
            table: 'SiswaPkl',
            entityId: tenantId,
          },
        });
      }

      return items;
    } catch {
      return [];
    }
  }

  // --- DETECTOR 5: Rapor & Penginputan Nilai + Ceklis Tuntas & Kunci (Modul Rapor) ---
  private async detectRaporTasks(tenantId: string, userId: string, guruId?: string): Promise<UnifiedActionItem[]> {
    try {
      const items: UnifiedActionItem[] = [];

      // Resolusi periode aktif & kebijakan kunci RaporSetting
      const [activeTp, activeSem] = await Promise.all([
        prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true, tahun: true },
        }),
        prisma.semester.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true, nama_semester: true },
        }),
      ]);

      let requireModuleLock = true;
      let isRaporInputWindowOpen = false;
      let raporTargetDate: Date | null = null;
      if (activeTp?.id && activeSem?.id) {
        const [raporSettingRow, lockCfg] = await Promise.all([
          prisma.raporSetting.findFirst({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: activeTp.id,
              semester_id: activeSem.id,
            },
            select: {
              require_module_lock_for_print: true,
              tanggal_rapor: true,
              allow_remedial_window: true,
              remedial_window_start: true,
              remedial_window_end: true,
            },
          }),
          prisma.config.findFirst({
            where: { tenant_id: tenantId, key: `RAPOR_REQUIRE_MODULE_LOCK_${activeTp.id}` },
            select: { value: true },
          }),
        ]);
        if (raporSettingRow) {
          requireModuleLock = raporSettingRow.require_module_lock_for_print !== false;

          const now = new Date();
          // 1. Cek jendela remedial aktif
          if (raporSettingRow.allow_remedial_window) {
            const rStart = raporSettingRow.remedial_window_start ? new Date(raporSettingRow.remedial_window_start) : null;
            const rEnd = raporSettingRow.remedial_window_end ? new Date(raporSettingRow.remedial_window_end) : null;
            if ((!rStart || now >= rStart) && (!rEnd || now <= rEnd)) {
              isRaporInputWindowOpen = true;
            }
          }

          // 2. Cek kedekatan dengan tanggal_rapor (H-30 s.d. H+14)
          if (raporSettingRow.tanggal_rapor) {
            const parsed = new Date(raporSettingRow.tanggal_rapor);
            if (!Number.isNaN(parsed.getTime())) {
              raporTargetDate = parsed;
              const diffDays = Math.ceil((parsed.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
              if (diffDays <= 30 && diffDays >= -14) {
                isRaporInputWindowOpen = true;
              }
            }
          }
        } else if (lockCfg?.value !== undefined) {
          requireModuleLock = lockCfg.value !== 'false';
        }

        // 3. Fallback jendela akhir semester (Nov–Des untuk Ganjil, Mei–Jun untuk Genap)
        if (!isRaporInputWindowOpen) {
          const now = new Date();
          const m = now.getMonth() + 1; // 1-12
          const semNameUpper = String(activeSem.nama_semester || '').toUpperCase();
          const isGenapSem = semNameUpper.includes('GENAP') || semNameUpper.includes('2');
          if ((!isGenapSem && (m === 11 || m === 12)) || (isGenapSem && (m === 5 || m === 6))) {
            isRaporInputWindowOpen = true;
          }
        }
      }

      // 5A. Nilai Mapel Guru (engine resmi sama dengan /rapor/nilai, kecualikan kelas PKL/Non-KBM aktif)
      const progress = await NilaiService.getTeacherProgress(
        tenantId,
        { id: userId, roleName: 'GURU' },
        { exclude_non_kbm: true }
      );

      if (progress && progress.tasks && progress.total_tasks > 0) {
        const tasks: any[] = progress.tasks;
        const uniqueMapelNames = Array.from(new Set(tasks.map((t: any) => t.nama_mapel).filter(Boolean)));
        const mapelLabel =
          uniqueMapelNames.length === 1
            ? uniqueMapelNames[0]
            : uniqueMapelNames.length > 1
            ? `${uniqueMapelNames.length} Mata Pelajaran`
            : 'Akademik';

        const uncompletedCount = (progress.empty_tasks || 0) + (progress.partial_tasks || 0);

        // Cek mapel yang sudah tuntas diinput (status === 'completed') namun belum dikunci
        let unlockedCompletedTasks: any[] = [];
        let lockedCompletedCount = 0;
        const completedTasks = tasks.filter((t: any) => t.status === 'completed');

        if (requireModuleLock && activeTp?.id && activeSem?.id && completedTasks.length > 0) {
          const scopeKeys = completedTasks.map((t: any) => `${t.kelas_id}::${t.mapel_id}`);
          const lockedRows = await prisma.raporModuleFinalization.findMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: activeTp.id,
              semester_id: activeSem.id,
              module_key: 'NILAI_MAPEL',
              scope_key: { in: scopeKeys },
              is_locked: true,
            },
            select: { scope_key: true },
          });
          const lockedSet = new Set(lockedRows.map((r: any) => r.scope_key));
          unlockedCompletedTasks = completedTasks.filter(
            (t: any) => !lockedSet.has(`${t.kelas_id}::${t.mapel_id}`)
          );
          lockedCompletedCount = completedTasks.length - unlockedCompletedTasks.length;
        }

        items.push({
          id: `rapor_task_${userId}`,
          division: 'RAPOR',
          urgency: uncompletedCount > 0 ? 'UPCOMING' : 'INFO',
          title: 'Penginputan Nilai Rapor & Formatif',
          subtitle: `Mengampu ${progress.total_tasks} rombel kelas binaan (${mapelLabel})`,
          badgeText: `${progress.total_tasks} Rombel`,
          progress: {
            current: progress.completed_tasks || 0,
            total: progress.total_tasks,
            percent: progress.percentage || 0,
            label: `${progress.completed_tasks || 0}/${progress.total_tasks} Dinilai`,
          },
          action: {
            label: 'Input Nilai ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=ringkasan&subtab=nilai',
          },
          sourceModule: {
            table: 'NilaiSiswa',
            entityId: userId,
          },
        });

        if (unlockedCompletedTasks.length > 0) {
          const firstTarget = unlockedCompletedTasks[0];
          const sampleNames = unlockedCompletedTasks
            .slice(0, 2)
            .map((t: any) => `${t.nama_kelas || 'Kelas'} · ${t.nama_mapel || 'Mapel'}`)
            .join(', ');
          const extraText =
            unlockedCompletedTasks.length > 2
              ? ` +${unlockedCompletedTasks.length - 2} rombel lainnya`
              : '';
          const totalCompleted = completedTasks.length;
          const lockPercent = totalCompleted > 0 ? Math.round((lockedCompletedCount / totalCompleted) * 100) : 0;

          items.push({
            id: `rapor_task_lock_${userId}`,
            division: 'RAPOR',
            urgency: 'CRITICAL',
            title: 'Ceklis Tuntas & Kunci Nilai Rapor',
            subtitle: `${unlockedCompletedTasks.length} rombel nilai sudah 100% terisi namun belum dikunci (${sampleNames}${extraText}). Klik "Tuntas & Kunci" agar wali kelas dapat mencetak rapor.`,
            badgeText: `${unlockedCompletedTasks.length} Belum Dikunci`,
            progress: {
              current: lockedCompletedCount,
              total: totalCompleted,
              percent: lockPercent,
              label: `${lockedCompletedCount}/${totalCompleted} Dikunci`,
              variant: 'rose',
            },
            action: {
              label: 'Kunci Nilai ➔',
              type: 'NAVIGATE',
              target: `/rapor/nilai?kelas_id=${firstTarget.kelas_id}&mapel_id=${firstTarget.mapel_id}`,
            },
            sourceModule: {
              table: 'RaporModuleFinalization',
              entityId: userId,
            },
          });
        }
      }

      // 5B. Input Nilai Rapor Ekskul (Opsi A: Jendela Rapor Aktif) & Ceklis Tuntas/Kunci untuk Pembina/Pelatih Ekstrakurikuler
      if (guruId && activeTp?.id && activeSem?.id && (isRaporInputWindowOpen || requireModuleLock)) {
        try {
          const { resolveUserEskulAccess } = await import(
            '@/modules/academic/jenis-kegiatan-master/utils/eskul-access.helper'
          );
          const eskulAccess = await resolveUserEskulAccess(tenantId, userId);
          const assignedEskulIds = eskulAccess?.allEskulIds || [];

          if (assignedEskulIds.length > 0) {
            const [eskulList, existingLocks] = await Promise.all([
              prisma.jenisKegiatanMaster.findMany({
                where: {
                  tenant_id: tenantId,
                  id: { in: assignedEskulIds },
                  tipe: 'ESKUL',
                  aktif: true,
                },
                select: { id: true, nama: true },
                orderBy: [{ urutan: 'asc' }, { nama: 'asc' }],
              }),
              prisma.raporModuleFinalization.findMany({
                where: {
                  tenant_id: tenantId,
                  tahun_pelajaran_id: activeTp.id,
                  semester_id: activeSem.id,
                  module_key: 'ESKUL',
                  scope_key: { in: assignedEskulIds },
                  is_locked: true,
                },
                select: { scope_key: true },
              }),
            ]);

            const lockedEskulSet = new Set(existingLocks.map((r: any) => r.scope_key));
            const unlockedReadyEskul: Array<{ id: string; nama: string }> = [];
            const semLabel = String(activeSem.nama_semester || '').toUpperCase().includes('GENAP')
              ? 'Genap'
              : 'Ganjil';
            const isNearDeadline = Boolean(
              raporTargetDate &&
              Math.ceil((raporTargetDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)) <= 7
            );

            for (const esk of eskulList) {
              if (lockedEskulSet.has(esk.id)) continue;
              const members = await prisma.anggotaKegiatanEskul.findMany({
                where: {
                  tenant_id: tenantId,
                  jenis_kegiatan_id: esk.id,
                  SiswaAkademik: { siswa: { status: 'AKTIF' } },
                },
                select: { SiswaAkademik: { select: { siswa_id: true } } },
              });
              const siswaIds = Array.from(
                new Set(members.map((m: any) => m.SiswaAkademik?.siswa_id).filter(Boolean) as string[])
              );
              if (siswaIds.length === 0) continue;

              const gradedCount = await prisma.nilaiEskul.count({
                where: {
                  tenant_id: tenantId,
                  jenis_kegiatan_id: esk.id,
                  tahun_pelajaran_id: activeTp.id,
                  semester_id: activeSem.id,
                  siswa_id: { in: siswaIds },
                },
              });

              if (gradedCount >= siswaIds.length) {
                if (requireModuleLock) {
                  unlockedReadyEskul.push(esk);
                }
              } else if (isRaporInputWindowOpen) {
                const totalAnggota = siswaIds.length;
                const remaining = totalAnggota - gradedCount;
                const pct = Math.round((gradedCount / totalAnggota) * 100);
                items.push({
                  id: `pembina_eskul_nilai_${esk.id}`,
                  division: 'RAPOR',
                  urgency: isNearDeadline ? 'CRITICAL' : gradedCount === 0 ? 'TODAY' : 'UPCOMING',
                  title: `Input Nilai Rapor Ekskul ${esk.nama}`,
                  subtitle: `Baru ${gradedCount} dari ${totalAnggota} anggota aktif yang dinilai pada Semester ${semLabel} (${remaining} siswa belum dinilai).`,
                  badgeText: `${remaining} Belum Dinilai`,
                  progress: {
                    current: gradedCount,
                    total: totalAnggota,
                    percent: pct,
                    label: `${gradedCount}/${totalAnggota} Siswa Dinilai (${pct}%)`,
                    variant: pct === 0 ? 'rose' : 'amber',
                  },
                  action: {
                    label: 'Input Nilai ➔',
                    type: 'NAVIGATE',
                    target: `/dashboard?tab=ekskul&subtab=nilai&eskulId=${esk.id}`,
                  },
                  sourceModule: {
                    table: 'NilaiEskul',
                    entityId: esk.id,
                  },
                });
              }
            }

            if (requireModuleLock && unlockedReadyEskul.length > 0) {
              const names = unlockedReadyEskul.slice(0, 2).map((e) => e.nama).join(', ');
              const extra = unlockedReadyEskul.length > 2 ? ` +${unlockedReadyEskul.length - 2} lainnya` : '';
              items.push({
                id: `rapor_task_eskul_lock_${userId}`,
                division: 'RAPOR',
                urgency: 'CRITICAL',
                title: 'Ceklis Tuntas & Kunci Nilai Ekstrakurikuler',
                subtitle: `Nilai eskul ${names}${extra} sudah lengkap diisi namun belum dikunci ke Rapor.`,
                badgeText: `${unlockedReadyEskul.length} Eskul`,
                action: {
                  label: 'Kunci Ekskul ➔',
                  type: 'NAVIGATE',
                  target: '/rapor/eskul',
                },
                sourceModule: {
                  table: 'RaporModuleFinalization',
                  entityId: unlockedReadyEskul[0].id,
                },
              });
            }
          }
        } catch {
          // Abaikan bila modul eskul tidak relevan
        }
      }

      return items;
    } catch (e) {
      return [];
    }
  }

  // --- DETECTOR 6: Peminjaman Aset Sarpras (Modul Sarpras) ---
  private async detectSarprasLoanTasks(tenantId: string, userId: string, startOfDay: Date): Promise<UnifiedActionItem[]> {
    try {
      const tomorrow = new Date(startOfDay.getTime() + (24 * 60 * 60 * 1000));

      const loans = await prisma.sarprasLoan.findMany({
        where: {
          tenant_id: tenantId,
          peminjam_id: userId,
          status: { in: ['APPROVED', 'DIPINJAM', 'ACTIVE', 'OVERDUE'] }
        },
        include: {
          Asset: { select: { nama: true, kode: true } }
        },
        take: 2
      });

      return loans.map(loan => {
        const isOverdue = loan.status === 'OVERDUE' || (loan.tanggal_kembali_plan && new Date(loan.tanggal_kembali_plan) < startOfDay);
        return {
          id: `sarpras_loan_${loan.id}`,
          division: 'SARPRAS',
          urgency: isOverdue ? 'CRITICAL' : 'TODAY',
          title: 'Pengembalian Aset Sarpras',
          subtitle: `Aset: ${(loan.Asset as any)?.nama || 'Barang Sekolah'} (${(loan.Asset as any)?.kode || '-'})`,
          badgeText: isOverdue ? 'Terlambat' : 'Jatuh Tempo',
          action: {
            label: 'Lihat Aset ➔',
            type: 'NAVIGATE',
            target: '/sarpras/inventory'
          },
          sourceModule: {
            table: 'SarprasLoan',
            entityId: loan.id
          }
        };
      });
    } catch (e) {
      return [];
    }
  }

  // --- DETECTOR 7: Kelengkapan & Revisi Perangkat Ajar (Modul Kurikulum/Pedagogik) ---
  private async detectPerangkatAjarTasks(
    tenantId: string,
    guruId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      // 1. Dapatkan periode Tahun Pelajaran & Semester aktif
      const [activeTp, activeSem] = await Promise.all([
        prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true, tahun: true }
        }),
        prisma.semester.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true, nama_semester: true }
        })
      ]);

      const actionItems: UnifiedActionItem[] = [];

      // A. CEK 1: Dokumen yang berstatus REJECTED (Perlu Revisi dari Kurikulum)
      const rejectedDocs = await prisma.perangkatAjar.findMany({
        where: {
          tenant_id: tenantId,
          guru_id: guruId,
          status: 'REJECTED',
          ...(activeTp?.id ? { tahun_pelajaran_id: activeTp.id } : {})
        },
        include: {
          Mapel: { select: { nama_mapel: true } }
        },
        orderBy: { updated_at: 'desc' },
        take: 3
      });

      for (const doc of rejectedDocs) {
        actionItems.push({
          id: `perangkat_rejected_${doc.id}`,
          division: 'KURIKULUM',
          urgency: 'CRITICAL',
          title: 'Perangkat Ajar Perlu Revisi',
          subtitle: `${doc.judul} (${doc.Mapel?.nama_mapel || doc.jenis}) • ${doc.catatan_reviewer ? 'Catatan: ' + doc.catatan_reviewer : 'Perlu perbaikan sesuai catatan kurikulum'}`,
          badgeText: 'Perlu Revisi',
          action: {
            label: 'Perbaiki Dokumen ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=ringkasan&subtab=perangkat'
          },
          sourceModule: {
            table: 'PerangkatAjar',
            entityId: doc.id
          }
        });
      }

      // B. CEK 2: Periksa kelengkapan perangkat ajar untuk Mapel yang diampu guru di TP Aktif
      if (activeTp?.id) {
        const [guruMapelRows, jadwalRows] = await Promise.all([
          prisma.guruMapel.findMany({
            where: {
              tenant_id: tenantId,
              guru_id: guruId,
              OR: [
                { tahun_pelajaran_id: activeTp.id },
                { tahun_pelajaran_id: null }
              ]
            },
            select: { mapel_id: true, Mapel: { select: { id: true, nama_mapel: true } } }
          }),
          prisma.jadwalKBM.findMany({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: activeTp.id,
              OR: [
                { guru_id: guruId },
                { guru_pelaksana_id: guruId }
              ],
              mapel_id: { not: null }
            },
            select: { mapel_id: true, Mapel: { select: { id: true, nama_mapel: true } } }
          })
        ]);

        const assignedMapelMap = new Map<string, string>();
        guruMapelRows.forEach((r: any) => {
          if (r.mapel_id && r.Mapel?.nama_mapel) assignedMapelMap.set(r.mapel_id, r.Mapel.nama_mapel);
        });
        jadwalRows.forEach((r: any) => {
          if (r.mapel_id && r.Mapel?.nama_mapel) assignedMapelMap.set(r.mapel_id, r.Mapel.nama_mapel);
        });

        if (assignedMapelMap.size > 0) {
          const uploadedDocs = await prisma.perangkatAjar.findMany({
            where: {
              tenant_id: tenantId,
              guru_id: guruId,
              tahun_pelajaran_id: activeTp.id
            },
            select: { mapel_id: true, status: true }
          });

          const uploadedMapelIds = new Set(uploadedDocs.map((d: any) => d.mapel_id));
          const unsubmittedMapels: string[] = [];

          assignedMapelMap.forEach((namaMapel, mapelId) => {
            if (!uploadedMapelIds.has(mapelId)) {
              unsubmittedMapels.push(namaMapel);
            }
          });

          if (unsubmittedMapels.length > 0) {
            const completedCount = assignedMapelMap.size - unsubmittedMapels.length;
            const totalCount = assignedMapelMap.size;
            const percent = Math.round((completedCount / totalCount) * 100);

            actionItems.push({
              id: `perangkat_unsubmitted_${guruId}`,
              division: 'KURIKULUM',
              urgency: unsubmittedMapels.length === totalCount ? 'TODAY' : 'UPCOMING',
              title: 'Kelengkapan Perangkat Ajar',
              subtitle: `Belum mengunggah berkas (${unsubmittedMapels.slice(0, 2).join(', ')}${unsubmittedMapels.length > 2 ? ' +' + (unsubmittedMapels.length - 2) + ' lainnya' : ''}) • TP ${activeTp.tahun || 'Aktif'}`,
              badgeText: `${completedCount}/${totalCount} Mapel`,
              progress: {
                current: completedCount,
                total: totalCount,
                percent,
                label: `${completedCount}/${totalCount} Terunggah`
              },
              action: {
                label: 'Unggah Perangkat ➔',
                type: 'NAVIGATE',
                target: '/dashboard?tab=ringkasan&subtab=perangkat'
              },
              sourceModule: {
                table: 'PerangkatAjar',
                entityId: guruId
              }
            });
          }
        }
      }

      return actionItems;
    } catch (e) {
      return [];
    }
  }

  /**
   * 8. Deteksi Tugas Pembuatan & Pengisian Bank Soal CBT Guru
   */
  private async detectCbtBankSoalTasks(tenantId: string, guruId: string): Promise<UnifiedActionItem[]> {
    try {
      const [activeTp, sekolahInfo, activeEvent] = await Promise.all([
        prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true } }),
        prisma.sekolah.findFirst({ where: { tenant_id: tenantId }, select: { jenjang: true, durasi_smk: true } }),
        CbtSettingsService.getActiveEvent(tenantId),
      ]);
      if (!activeTp) return [];

      // Cakupan tingkat mutlak: ikuti target_tingkat event aktif, atau rentang jenjang tenant jika belum diset
      const jenjangUpper = String(sekolahInfo?.jenjang || 'SMK').toUpperCase();
      const defaultTingkatByJenjang =
        jenjangUpper === 'SD' || jenjangUpper === 'MI'
          ? [1, 2, 3, 4, 5, 6]
          : jenjangUpper === 'SMP' || jenjangUpper === 'MTS'
          ? [7, 8, 9]
          : jenjangUpper === 'SMK' || jenjangUpper === 'MAK'
          ? sekolahInfo?.durasi_smk === '4_TAHUN'
            ? [10, 11, 12, 13]
            : [10, 11, 12]
          : [10, 11, 12];
      const targetTingkat: number[] =
        Array.isArray(activeEvent?.target_tingkat) && activeEvent.target_tingkat.length > 0
          ? activeEvent.target_tingkat.map(Number).filter((n: number) => !Number.isNaN(n))
          : defaultTingkatByJenjang;

      const [guruMapelRows, jadwalRows, candidateBanks] = await Promise.all([
        prisma.guruMapel.findMany({
          where: { guru_id: guruId },
          include: {
            Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true, tingkat: true } },
            Kelas: {
              select: {
                id: true,
                nama_kelas: true,
                tingkat: true,
                jurusan_id: true,
                Jurusan: { select: { id: true, kode: true, singkatan: true, nama: true } },
              },
            },
            Jurusan: { select: { id: true, kode: true, singkatan: true, nama: true } },
          },
        }),
        prisma.jadwalKBM.findMany({
          where: {
            tenant_id: tenantId,
            tahun_pelajaran_id: activeTp.id,
            OR: [{ guru_id: guruId }, { guru_pelaksana_id: guruId }],
            mapel_id: { not: null },
          },
          include: {
            Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true, tingkat: true } },
            Kelas: {
              select: {
                id: true,
                nama_kelas: true,
                tingkat: true,
                jurusan_id: true,
                Jurusan: { select: { id: true, kode: true, singkatan: true, nama: true } },
              },
            },
          },
        }),
        prisma.cbtBankSoal.findMany({
          where: {
            tenant_id: tenantId,
            OR: [
              { guru_id: guruId },
              { Kontributor: { some: { guru_id: guruId } } },
            ],
          },
          include: {
            Kontributor: true,
          },
        }),
      ]);

      const ROMAN_MAP: Record<string, number> = {
        I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6,
        VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13,
      };
      const ROMAN_LABELS: Record<number, string> = {
        1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI',
        7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X', 11: 'XI', 12: 'XII', 13: 'XIII',
      };

      const parseStrictTingkat = (raw: unknown): number | null => {
        if (raw === null || raw === undefined || raw === '') return null;
        const n = Number(raw);
        if (Number.isInteger(n) && n >= 1 && n <= 13) return n;
        if (typeof raw === 'string') {
          return ROMAN_MAP[raw.toUpperCase().trim()] ?? null;
        }
        return null;
      };

      const isNonAcademicDuty = (name: string, jenisKegiatan?: string | null): boolean => {
        if (jenisKegiatan && String(jenisKegiatan).toUpperCase() !== 'KBM') return true;
        const lower = (name || '').toLowerCase().trim();
        const nonAcademicKeywords = [
          'piket', 'tugas piket', 'bimbingan', 'konseling', 'bp/bk', 'bk',
          'upacara', 'apel', 'literasi', 'istirahat', 'sholat', 'duha', 'dzuhur',
          'ekskul', 'ekstrakurikuler', 'kokurikuler', 'wali kelas', 'p5',
          'projek penguatan', 'keagamaan', 'senam',
        ];
        return nonAcademicKeywords.some((kw) => lower.includes(kw));
      };

      const resolveStrictJurusan = (jurRef?: any, kelasRef?: any): { jurusanId?: string; jurusanKode: string } => {
        const jur = kelasRef?.Jurusan || jurRef;
        const jurusanId: string | undefined = kelasRef?.jurusan_id || jur?.id || undefined;
        const rawCode = jur?.kode || jur?.singkatan || jur?.nama || '';
        const clean = String(rawCode).toUpperCase().trim();
        const jurusanKode = !clean || clean === 'SEMUA' || clean === 'UMUM' ? 'UMUM' : clean;
        return { jurusanId, jurusanKode };
      };

      const mapelTingkatMap = new Map<string, any>();

      const registerRow = (
        mId: string,
        mName: string,
        mKode: string | undefined,
        rawTingkat: any,
        kName: string | undefined,
        jurRef: any,
        kelasRef: any,
        jenisKegiatan?: string | null
      ) => {
        if (!mId || !mName || isNonAcademicDuty(mName, jenisKegiatan)) return;
        // Mutlak tanpa fallback ke Tingkat 10 bila tingkat belum terikat ke kelas/mapel
        const tNum = parseStrictTingkat(rawTingkat);
        if (!tNum) return;
        if (targetTingkat.length > 0 && !targetTingkat.includes(tNum)) return;

        const { jurusanId, jurusanKode } = resolveStrictJurusan(jurRef, kelasRef);
        const key = `${mId}_${tNum}`;
        if (!mapelTingkatMap.has(key)) {
          mapelTingkatMap.set(key, {
            mapelId: mId,
            mapelName: mName,
            mapelKode: mKode,
            tingkat: tNum,
            jurusanMap: new Map<string, any>(),
          });
        }

        const entry = mapelTingkatMap.get(key);
        const jKey = jurusanId || jurusanKode;
        if (!entry.jurusanMap.has(jKey)) {
          entry.jurusanMap.set(jKey, {
            jurusanId,
            jurusanKode,
            rombelNames: new Set<string>(),
          });
        }
        if (kName) entry.jurusanMap.get(jKey).rombelNames.add(kName);
      };

      // Daftarkan dari JadwalKBM riil terlebih dahulu (punya kelas_id & Kelas.tingkat eksak)
      const kbmKeys = new Set<string>();
      for (const j of jadwalRows) {
        const tNum = parseStrictTingkat(j.Kelas?.tingkat ?? j.Mapel?.tingkat);
        if (j.mapel_id && tNum) {
          kbmKeys.add(`${j.mapel_id}_${tNum}`);
        }
        registerRow(
          j.mapel_id!,
          j.Mapel?.nama_mapel || '',
          j.Mapel?.kode_mapel ?? undefined,
          j.Kelas?.tingkat ?? j.Mapel?.tingkat,
          j.Kelas?.nama_kelas,
          null,
          j.Kelas,
          (j as any).jenis_kegiatan
        );
      }

      for (const gm of guruMapelRows) {
        const tNum = parseStrictTingkat(gm.Kelas?.tingkat ?? gm.Mapel?.tingkat);
        if (!tNum) continue;
        // Jika SK memiliki kelas_id eksplisit atau belum ada entri KBM spesifik pada mapel+tingkat ini, daftarkan
        if (gm.kelas_id || !kbmKeys.has(`${gm.mapel_id}_${tNum}`)) {
          registerRow(
            gm.mapel_id,
            gm.Mapel?.nama_mapel || '',
            gm.Mapel?.kode_mapel ?? undefined,
            gm.Kelas?.tingkat ?? gm.Mapel?.tingkat,
            gm.Kelas?.nama_kelas,
            gm.Jurusan,
            gm.Kelas
          );
        }
      }

      let totalDuties = 0;
      let coveredDuties = 0;
      const uncompletedList: string[] = [];

      const isGeneralBank = (b: any) => {
        if (b.jurusan_id) return false;
        if (Array.isArray(b.target_jurusan_ids) && b.target_jurusan_ids.length > 0) return false;
        const r = (b.jurusan || '').toUpperCase().trim();
        return !r || r === 'SEMUA' || r === 'UMUM';
      };

      for (const mt of mapelTingkatMap.values()) {
        const { mapelId, mapelName, tingkat, jurusanMap } = mt;
        const roman = ROMAN_LABELS[tingkat] || String(tingkat);

        // Pencocokan mutlak mapel_id + tingkat_num (tanpa fallback nama mapel / wildcard tingkat)
        const relatedBanks = candidateBanks.filter((b: any) => {
          if (b.mapel_id !== mapelId) return false;
          const bTingkatNum = parseStrictTingkat(b.tingkat_num ?? b.tingkat);
          return bTingkatNum === tingkat;
        });

        const generalBank = relatedBanks.find(isGeneralBank);
        const hasSpecificBanks = relatedBanks.some((b: any) => !isGeneralBank(b));
        const jurusanList = Array.from(jurusanMap.values());

        if (generalBank && !hasSpecificBanks) {
          totalDuties++;
          if (generalBank.jumlah_soal > 0) {
            coveredDuties++;
          } else {
            uncompletedList.push(`${mapelName} (Tingkat ${roman})`);
          }
          continue;
        }

        for (const jg of jurusanList) {
          const { jurusanId, jurusanKode } = jg;
          totalDuties++;
          const jCode = jurusanKode !== 'UMUM' ? jurusanKode : undefined;

          const matchedBank =
            relatedBanks.find((b: any) => {
              if (jurusanId) {
                if (b.jurusan_id && b.jurusan_id === jurusanId) return true;
                if (Array.isArray(b.target_jurusan_ids) && b.target_jurusan_ids.includes(jurusanId)) return true;
              }
              if (!b.jurusan || !jCode) return false;
              const parts = String(b.jurusan).toUpperCase().split(/[,;/|]+/).map((s: string) => s.trim()).filter(Boolean);
              return parts.includes(jCode);
            }) || generalBank;

          const label =
            jCode && !mapelName.toUpperCase().includes(jCode)
              ? `${mapelName} Jurusan ${jCode} (Tingkat ${roman})`
              : `${mapelName} (Tingkat ${roman})`;

          if (matchedBank && matchedBank.jumlah_soal > 0) {
            coveredDuties++;
          } else {
            uncompletedList.push(label);
          }
        }
      }

      if (totalDuties === 0 || coveredDuties >= totalDuties) {
        return [];
      }

      const percent = Math.round((coveredDuties / totalDuties) * 100);
      const eventLabel = activeEvent?.nama_event || `TP ${activeTp.tahun}`;

      return [{
        id: `cbt_bank_soal_${guruId}`,
        division: 'CBT',
        urgency: 'CRITICAL',
        title: 'Pembuatan Bank Soal CBT',
        subtitle: `Belum dibuat: ${uncompletedList.slice(0, 2).join(', ')}${uncompletedList.length > 2 ? ' +' + (uncompletedList.length - 2) + ' lainnya' : ''} • ${eventLabel}`,
        badgeText: `${coveredDuties}/${totalDuties} Siap`,
        progress: {
          current: coveredDuties,
          total: totalDuties,
          percent,
          label: `${coveredDuties}/${totalDuties} Siap (${percent}%)`,
          variant: 'rose',
        },
        action: {
          label: 'Buat Bank Soal ➔',
          type: 'NAVIGATE',
          target: '/dashboard?tab=ringkasan&subtab=cbt'
        },
        sourceModule: {
          table: 'CbtBankSoal',
          entityId: guruId
        }
      }];
    } catch (e) {
      return [];
    }
  }

  /**
   * 9. Deteksi Tugas Pengawasan Ujian CBT (Pra-Ujian & Sesi Berlangsung)
   */
  private async detectCbtPengawasTasks(tenantId: string, guruId: string): Promise<UnifiedActionItem[]> {
    try {
      const [activeTp, activeSem, activeEvent] = await Promise.all([
        prisma.tahunPelajaran.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
        prisma.semester.findFirst({ where: { tenant_id: tenantId, is_active: true }, select: { id: true } }),
        CbtSettingsService.getActiveEvent(tenantId),
      ]);

      // SSOT: Gunakan CbtJadwalService.list agar identik dengan Meja Pengawas & Onboarding (isolasi event aktif + non-remedial)
      // Jangan paksa activeSem.id ketika activeEvent sudah ditemukan agar event simulasi/lintas semester tidak tersembunyi.
      const effectiveTpId = activeEvent?.tahun_pelajaran_id || activeTp?.id;
      const jadwalRes = await CbtJadwalService.list(tenantId, {
        pengawas_guru_id: guruId,
        ...(effectiveTpId ? { tahun_pelajaran_id: effectiveTpId } : {}),
        ...(activeEvent?.id ? { event_id: activeEvent.id } : activeSem?.id ? { semester_id: activeSem.id } : {}),
        sort_direction: 'asc',
        limit: 500,
      });
      const mySchedules = (jadwalRes?.items || []).filter(
        (j: any) => j.status !== 'COMPLETED' && j.status !== 'ARCHIVED'
      );

      if (!mySchedules || mySchedules.length === 0) return [];

      const now = new Date();
      const todayStr = now.toISOString().slice(0, 10);

      // Cari sesi live aktif
      const liveSessions = mySchedules.filter((j) => {
        if (j.status === 'ACTIVE') return true;
        const start = new Date(j.tanggal_mulai);
        const end = new Date(j.tanggal_selesai);
        return start <= now && now <= end;
      });

      // Cari sesi hari ini
      const todaySessions = mySchedules.filter((j) => {
        return (j.tanggal_mulai?.toISOString?.() || '').slice(0, 10) === todayStr;
      });

      if (liveSessions.length > 0) {
        const live = liveSessions[0];
        const cfg = (live.setting_keamanan as any) || {};
        const room = cfg.ruang_ujian || cfg.ruang_ujian_nama || 'Ruang Ujian';
        const mapel = live.BankSoal?.Mapel?.nama_mapel || live.BankSoal?.judul || 'Ujian CBT';

        return [{
          id: `cbt_pengawas_live_${guruId}`,
          division: 'CBT',
          urgency: 'CRITICAL',
          title: 'Sesi Pengawasan CBT Sedang Berlangsung',
          subtitle: `Segera buka meja monitoring: ${room} • ${mapel} (${live.durasi_menit} Menit)`,
          badgeText: 'LIVE BERLANGSUNG',
          progress: {
            current: 0,
            total: 1,
            variant: 'rose',
          },
          action: {
            label: 'Masuk Meja Pengawas ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=ringkasan&subtab=pengawas_cbt',
          },
          sourceModule: {
            table: 'CbtJadwalUjian',
            entityId: live.id,
          },
        }];
      }

      if (todaySessions.length > 0) {
        const first = todaySessions[0];
        const cfg = (first.setting_keamanan as any) || {};
        const room = cfg.ruang_ujian || cfg.ruang_ujian_nama || 'Ruang Ujian';
        const mapel = first.BankSoal?.Mapel?.nama_mapel || first.BankSoal?.judul || 'Ujian CBT';

        return [{
          id: `cbt_pengawas_today_${guruId}`,
          division: 'CBT',
          urgency: 'TODAY',
          title: 'Jadwal Pengawasan CBT Hari Ini',
          subtitle: `${todaySessions.length} Sesi Terjadwal • Mulai di ${room} (${mapel})`,
          badgeText: `${todaySessions.length} Sesi Hari Ini`,
          progress: {
            current: 0,
            total: todaySessions.length,
            variant: 'amber',
          },
          action: {
            label: 'Buka Jadwal & Meja Pengawas ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=ringkasan&subtab=pengawas_cbt',
          },
          sourceModule: {
            table: 'CbtJadwalUjian',
            entityId: first.id,
          },
        }];
      }

      // Fase Pra-Ujian (Upcoming / Mendatang)
      return [{
        id: `cbt_pengawas_upcoming_${guruId}`,
        division: 'CBT',
        urgency: 'UPCOMING',
        title: 'Jadwal Pengawasan Ujian CBT',
        subtitle: `Terplotting di ${mySchedules.length} Sesi Pengawasan Ruang Ujian (Fase Pra-Ujian)`,
        badgeText: `${mySchedules.length} Sesi Terdaftar`,
        action: {
          label: 'Lihat Jadwal Pengawasan ➔',
          type: 'NAVIGATE',
          target: '/dashboard?tab=ringkasan&subtab=pengawas_cbt',
        },
        sourceModule: {
          table: 'CbtJadwalUjian',
          entityId: guruId,
        },
      }];
    } catch (e) {
      return [];
    }
  }

  // --- DETECTOR WALAS: Struktur Organisasi Kelas, Jadwal Piket & Kader Ekologi ---
  private async detectWalasStrukturAndPiketTasks(tenantId: string, userId: string): Promise<UnifiedActionItem[]> {
    try {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });
      const activeSem = activeTp?.id
        ? await prisma.semester.findFirst({
            where: { tenant_id: tenantId, tahun_pelajaran_id: activeTp.id, is_active: true },
            select: { id: true },
          })
        : null;

      const walasAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          user_id: userId,
          is_active: true,
          kelas_id: { not: null },
          Position: {
            OR: [
              { code: STRUKTUR_CODES.WALIKELAS },
              { code: 'WALIKELAS' },
              { code: 'WALI_KELAS' },
              { code: 'WALAS' },
              { name: { contains: 'Wali Kelas', mode: 'insensitive' } },
            ],
          },
          Kelas: { is_active: true },
          ...(activeTp?.id ? { OR: [{ tahun_pelajaran_id: activeTp.id }, { tahun_pelajaran_id: null }] } : {}),
        },
        select: {
          kelas_id: true,
          Kelas: { select: { id: true, nama_kelas: true, jadwal_piket_json: true } },
        },
      });

      const kelasMap = new Map<string, { id: string; nama_kelas: string; jadwal_piket_json: any }>();
      for (const a of walasAssignments) {
        if (a.Kelas?.id && !kelasMap.has(a.Kelas.id)) {
          kelasMap.set(a.Kelas.id, a.Kelas);
        }
      }
      if (kelasMap.size === 0) return [];

      const kelasList = Array.from(kelasMap.values());
      const kelasIds = kelasList.map((k) => k.id);

      // Cek keaktifan Program Ekologi (harus eksplisit is_enabled === true)
      const ekologiConfig = activeTp?.id
        ? (await prisma.ekologiConfig.findFirst({
            where: {
              tenant_id: tenantId,
              tahun_pelajaran_id: activeTp.id,
              ...(activeSem?.id ? { semester_id: activeSem.id } : {}),
            },
            select: { is_enabled: true },
          })) ||
          (await prisma.ekologiConfig.findFirst({
            where: { tenant_id: tenantId, tahun_pelajaran_id: activeTp.id, semester_id: null },
            select: { is_enabled: true },
          }))
        : await prisma.ekologiConfig.findFirst({
            where: { tenant_id: tenantId },
            orderBy: { created_at: 'desc' },
            select: { is_enabled: true },
          });

      const isEkologiActive = Boolean(ekologiConfig?.is_enabled === true);

      const [petugasAssigns, kaderList] = await Promise.all([
        prisma.organizationalAssignment.findMany({
          where: {
            tenant_id: tenantId,
            is_active: true,
            kelas_id: { in: kelasIds },
            Position: { code: 'PETUGAS_KELAS' },
            ...(activeTp?.id ? { OR: [{ tahun_pelajaran_id: activeTp.id }, { tahun_pelajaran_id: null }] } : {}),
          },
          select: { kelas_id: true, assignment_flag: true, custom_title: true, is_leader: true },
        }),
        isEkologiActive && activeTp?.id
          ? prisma.ekologiKader.findMany({
              where: {
                tenant_id: tenantId,
                tahun_pelajaran_id: activeTp.id,
                kelas_id: { in: kelasIds },
                is_active: true,
              },
              select: { kelas_id: true, divisi: true, jabatan: true },
            })
          : Promise.resolve([]),
      ]);

      const items: UnifiedActionItem[] = [];
      const POKJA_KEYS = new Set(['KEBERSIHAN', 'BANK_SAMPAH', 'TAMAN', 'ENERGI_AIR', 'KAMPANYE']);
      const SLOT_LABELS: Record<string, string> = {
        km: 'KM',
        wkm: 'Wakil KM',
        sekretaris: 'Sekretaris',
        bendahara: 'Bendahara',
      };

      for (const kelas of kelasList) {
        // A. Progres Struktur Organisasi Kelas (4 pengurus inti: KM, WKM, Sekretaris, Bendahara)
        const kelasPetugas = petugasAssigns.filter((p) => p.kelas_id === kelas.id);
        const filledSet = new Set<string>();
        for (const p of kelasPetugas) {
          const slot = classifyPetugasSlot(p);
          if (slot) filledSet.add(slot);
        }
        const filledSlots = filledSet.size;
        if (filledSlots < 4) {
          const missingLabels = (['km', 'wkm', 'sekretaris', 'bendahara'] as const)
            .filter((k) => !filledSet.has(k))
            .map((k) => SLOT_LABELS[k]);
          items.push({
            id: `walas_struktur_kelas_${kelas.id}`,
            division: 'KESISWAAN',
            urgency: filledSlots === 0 ? 'TODAY' : 'UPCOMING',
            title: `Lengkapi Struktur Organisasi Kelas ${kelas.nama_kelas}`,
            subtitle: `Belum terisi: ${missingLabels.join(', ')}. Lengkapi pengurus inti kelas di Bagan Struktur.`,
            badgeText: filledSlots === 0 ? 'BELUM DISUSUN' : `${filledSlots}/4 PENGURUS`,
            progress: {
              current: filledSlots,
              total: 4,
              percent: Math.round((filledSlots / 4) * 100),
              label: `${filledSlots}/4 pengurus inti`,
              variant: filledSlots === 0 ? 'rose' : 'amber',
            },
            action: {
              label: 'Susun Struktur ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=binaan&subtab=struktur&section=struktur',
            },
            sourceModule: {
              table: 'OrganizationalAssignment',
              entityId: kelas.id,
            },
          });
        }

        // B. Progres Jadwal Piket Kelas (5 hari: Senin-Jumat, terisolasi per Tahun Pelajaran aktif)
        const rawPiketJson: any = kelas.jadwal_piket_json;
        let rawSlots: any[] = [];
        if (
          rawPiketJson &&
          typeof rawPiketJson === 'object' &&
          !Array.isArray(rawPiketJson) &&
          rawPiketJson.by_tp &&
          typeof rawPiketJson.by_tp === 'object'
        ) {
          const tpKey = activeTp?.id || 'default';
          rawSlots = Array.isArray(rawPiketJson.by_tp[tpKey]) ? rawPiketJson.by_tp[tpKey] : [];
        } else if (Array.isArray(rawPiketJson) && !activeTp?.id) {
          rawSlots = rawPiketJson;
        }
        const filledDays = Math.min(
          5,
          rawSlots.filter((s: any) => Array.isArray(s?.members) && s.members.length > 0).length
        );
        if (filledDays < 5) {
          const missingDays = 5 - filledDays;
          items.push({
            id: `walas_jadwal_piket_${kelas.id}`,
            division: 'KESISWAAN',
            urgency: filledDays === 0 ? 'TODAY' : 'UPCOMING',
            title: `Susun Jadwal Piket Kelas ${kelas.nama_kelas}`,
            subtitle:
              filledDays === 0
                ? 'Jadwal piket kebersihan 5 hari (Senin–Jumat) belum disusun atau disimpan ke sistem.'
                : `Masih ada ${missingDays} hari piket yang belum memiliki regu siswa.`,
            badgeText: filledDays === 0 ? 'BELUM DISUSUN' : `${filledDays}/5 HARI`,
            progress: {
              current: filledDays,
              total: 5,
              percent: Math.round((filledDays / 5) * 100),
              label: `${filledDays}/5 hari piket`,
              variant: filledDays === 0 ? 'rose' : 'amber',
            },
            action: {
              label: 'Susun Piket ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=binaan&subtab=struktur&section=piket',
            },
            sourceModule: {
              table: 'Kelas',
              entityId: kelas.id,
            },
          });
        }

        // C. Progres Kader Ekologi Kelas (HANYA jika Program Ekologi aktif di sekolah)
        if (isEkologiActive) {
          const kelasKaders = kaderList.filter((k) => k.kelas_id === kelas.id);
          const pokjaSet = new Set<string>();
          let hasLeader = false;
          for (const k of kelasKaders) {
            if (POKJA_KEYS.has(String(k.divisi || '').toUpperCase())) {
              pokjaSet.add(String(k.divisi).toUpperCase());
            }
            if (k.jabatan === 'KETUA' || k.jabatan === 'KOORDINATOR_KELAS') {
              hasLeader = true;
            }
          }
          const filledPokja = pokjaSet.size;
          const filledTargets = filledPokja + (hasLeader ? 1 : 0);
          if (filledTargets < 6) {
            items.push({
              id: `walas_kader_ekologi_${kelas.id}`,
              division: 'KESISWAAN',
              urgency: kelasKaders.length === 0 ? 'TODAY' : 'UPCOMING',
              title: `Susun Kader Ekologi Kelas ${kelas.nama_kelas}`,
              subtitle:
                kelasKaders.length === 0
                  ? 'Program Ekologi aktif — tentukan Koordinator & 5 Pokja Kader Adiwiyata kelas.'
                  : `${hasLeader ? 'Koordinator sudah ada' : 'Belum ada Koordinator'}, ${filledPokja}/5 Pokja terisi.`,
              badgeText: kelasKaders.length === 0 ? 'EKOLOGI AKTIF' : `${filledPokja}/5 POKJA`,
              progress: {
                current: filledTargets,
                total: 6,
                percent: Math.round((filledTargets / 6) * 100),
                label: `${filledPokja}/5 Pokja${hasLeader ? ' + Pimpinan' : ''}`,
                variant: kelasKaders.length === 0 ? 'rose' : 'emerald',
              },
              action: {
                label: 'Susun Kader ➔',
                type: 'NAVIGATE',
                target: '/dashboard?tab=binaan&subtab=struktur&section=kader_ekologi',
              },
              sourceModule: {
                table: 'EkologiKader',
                entityId: kelas.id,
              },
            });
          }
        }

        // D. Progres Kelengkapan Biodata Siswa Kelas Binaan (10 Butir Inti Rapor & Buku Induk)
        const activeClassStudents = await prisma.siswa.findMany({
          where: {
            tenant_id: tenantId,
            kelas_id: kelas.id,
            status: 'AKTIF',
          },
          select: SISWA_BIODATA_SELECT,
        });
        const bioSummary = summarizeStudentsBiodata(activeClassStudents);
        if (bioSummary.totalSiswa > 0 && bioSummary.incompleteCount > 0) {
          const sampleNames = bioSummary.incompleteStudents
            .slice(0, 2)
            .map((s) => s.nama_siswa)
            .join(', ');
          const extraText =
            bioSummary.incompleteStudents.length > 2
              ? ` +${bioSummary.incompleteStudents.length - 2} siswa lainnya`
              : '';
          items.push({
            id: `walas_biodata_siswa_${kelas.id}`,
            division: 'RAPOR',
            urgency: 'CRITICAL',
            title: `Siswa Binaan Belum Tuntas Biodata (${kelas.nama_kelas})`,
            subtitle: `Ada ${bioSummary.incompleteCount} dari ${bioSummary.totalSiswa} siswa binaan yang biodatanya belum tuntas (${sampleNames}${extraText}). Ingatkan siswa atau bantu lengkapi untuk Sampul Rapor & Buku Induk.`,
            badgeText: `${bioSummary.incompleteCount} Siswa Belum Tuntas`,
            progress: {
              current: bioSummary.completeCount,
              total: bioSummary.totalSiswa,
              percent: bioSummary.percent,
              label: `${bioSummary.completeCount}/${bioSummary.totalSiswa} siswa tuntas`,
              variant: 'rose',
            },
            action: {
              label: 'Analitik Biodata ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=binaan&subtab=siswa&view=biodata-analytics',
            },
            sourceModule: {
              table: 'Siswa',
              entityId: kelas.id,
            },
          });
        }
      }

      return items;
    } catch (err) {
      console.error('[ActionHub] Error detectWalasStrukturAndPiketTasks:', err);
      return [];
    }
  }

  // --- DETECTOR BIODATA 1: Kelengkapan Biodata Pribadi Siswa (Untuk Akun Siswa) ---
  private async detectSiswaBiodataTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const siswa = await prisma.siswa.findFirst({
        where: { user_id: userId, tenant_id: tenantId, status: 'AKTIF' },
        select: SISWA_BIODATA_SELECT,
      });
      if (!siswa) return [];

      const comp = evaluateSiswaBiodataCompleteness(siswa);
      if (comp.isComplete) return [];

      const missingSample = comp.missingFields.slice(0, 4).join(', ');
      const extraCount =
        comp.missingFields.length > 4 ? ` +${comp.missingFields.length - 4} butir lainnya` : '';

      return [
        {
          id: `siswa_biodata_${siswa.id}`,
          division: 'RAPOR',
          urgency: comp.percent < 50 ? 'CRITICAL' : 'TODAY',
          title: 'Lengkapi Biodata Pribadi & Rapor (10 Butir Utama)',
          subtitle: `Kelengkapan baru ${comp.percent}% (${comp.filledCount}/${comp.totalFields} terisi). Belum diisi: ${missingSample}${extraCount}. Data ini digunakan untuk Sampul Biodata Rapor & Buku Induk.`,
          badgeText: `${comp.missingFields.length} Data Kosong`,
          progress: {
            current: comp.filledCount,
            total: comp.totalFields,
            percent: comp.percent,
            label: `${comp.filledCount}/${comp.totalFields} butir (${comp.percent}%)`,
            variant: comp.percent < 50 ? 'rose' : 'amber',
          },
          action: {
            label: 'Lengkapi Biodata ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=profil',
          },
          sourceModule: {
            table: 'Siswa',
            entityId: siswa.id,
          },
        },
      ];
    } catch (err) {
      console.error('[ActionHub] Error detectSiswaBiodataTasks:', err);
      return [];
    }
  }

  // --- DETECTOR BIODATA 2: Kelengkapan Biodata Pribadi Guru / Staf ---
  private async detectGuruBiodataTasks(
    tenantId: string,
    guruId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const guru = await prisma.guru.findFirst({
        where: { id: guruId, tenant_id: tenantId },
        select: GURU_BIODATA_SELECT,
      });
      if (!guru) return [];

      const comp = evaluateGuruBiodataCompleteness(guru);
      if (comp.isComplete) return [];

      const missingSample = comp.missingFields.slice(0, 3).join(', ');
      const extraCount =
        comp.missingFields.length > 3 ? ` +${comp.missingFields.length - 3} lainnya` : '';

      return [
        {
          id: `guru_biodata_${guru.id}`,
          division: 'TU',
          urgency: 'UPCOMING',
          title: 'Lengkapi Profil & Biodata Kepegawaian',
          subtitle: `Kelengkapan data inti Anda ${comp.percent}% (${comp.filledCount}/${comp.totalFields}). Belum diisi: ${missingSample}${extraCount}.`,
          badgeText: `${comp.missingFields.length} Data Kosong`,
          progress: {
            current: comp.filledCount,
            total: comp.totalFields,
            percent: comp.percent,
            label: `${comp.filledCount}/${comp.totalFields} terisi (${comp.percent}%)`,
            variant: comp.percent < 50 ? 'amber' : 'indigo',
          },
          action: {
            label: 'Lengkapi Profil ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=profil',
          },
          sourceModule: {
            table: 'Guru',
            entityId: guru.id,
          },
        },
      ];
    } catch (err) {
      console.error('[ActionHub] Error detectGuruBiodataTasks:', err);
      return [];
    }
  }

  // --- DETECTOR BIODATA 3: Rekap Kelengkapan Biodata Siswa Sekolah (Admin / Kurikulum / Kepsek / TU) ---
  private async detectStaffBiodataTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const now = new Date();
      const [userRecord, strukturRecord] = await Promise.all([
        prisma.user.findFirst({
          where: { id: userId, tenant_id: tenantId },
          select: { Role: { select: { name: true } } },
        }),
        prisma.organizationalAssignment.findFirst({
          where: {
            user_id: userId,
            tenant_id: tenantId,
            is_active: true,
            AND: [
              { OR: [{ start_date: null }, { start_date: { lte: now } }] },
              { OR: [{ end_date: null }, { end_date: { gte: now } }] },
            ],
            Position: {
              OR: [
                { code: STRUKTUR_CODES.KURIKULUM },
                { code: STRUKTUR_CODES.TU_KURIKULUM },
                { code: { contains: 'KURIKULUM', mode: 'insensitive' } },
                { code: { contains: 'KEPSEK', mode: 'insensitive' } },
                { code: { contains: 'TATA_USAHA', mode: 'insensitive' } },
                { name: { contains: 'Kurikulum', mode: 'insensitive' } },
                { name: { contains: 'Kepala Sekolah', mode: 'insensitive' } },
                { name: { contains: 'Tata Usaha', mode: 'insensitive' } },
              ],
            },
          },
          select: { id: true },
        }),
      ]);

      const role = String(userRecord?.Role?.name || '').toUpperCase();
      const isManager =
        role === 'ADMIN' ||
        role === 'SUPERADMIN' ||
        role === 'SUPER_ADMIN' ||
        role === 'KEPALA_SEKOLAH' ||
        role === 'TU' ||
        Boolean(strukturRecord);

      if (!isManager) return [];

      const activeStudents = await prisma.siswa.findMany({
        where: { tenant_id: tenantId, status: 'AKTIF' },
        select: SISWA_BIODATA_SELECT,
      });

      const summary = summarizeStudentsBiodata(activeStudents);
      if (summary.totalSiswa === 0 || summary.incompleteCount === 0) return [];

      return [
        {
          id: `kurikulum_biodata_siswa_${tenantId}`,
          division: 'RAPOR',
          urgency: summary.percent < 60 ? 'TODAY' : 'UPCOMING',
          title: 'Kelengkapan Biodata Induk Siswa Sekolah',
          subtitle: `${summary.incompleteCount} dari ${summary.totalSiswa} siswa aktif masih memiliki biodata inti yang kosong (NIK/NISN/TTL/HP/Alamat/Ortu). Diperlukan untuk Rapor & Buku Induk.`,
          badgeText: `${summary.incompleteCount} Belum Lengkap`,
          progress: {
            current: summary.completeCount,
            total: summary.totalSiswa,
            percent: summary.percent,
            label: `${summary.completeCount}/${summary.totalSiswa} lengkap (${summary.percent}%)`,
            variant: summary.percent < 60 ? 'amber' : 'indigo',
          },
          action: {
            label: 'Kelola Data Siswa ➔',
            type: 'NAVIGATE',
            target: '/academic/siswa',
          },
          sourceModule: {
            table: 'Siswa',
            entityId: tenantId,
          },
        },
      ];
    } catch (err) {
      console.error('[ActionHub] Error detectStaffBiodataTasks:', err);
      return [];
    }
  }

  // --- DETECTOR ESKUL: Unggah Logo Resmi Organisasi Ekskul (Khusus Akun Pembina Ekskul) ---
  private async detectPembinaEskulLogoTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const { resolveUserEskulAccess } = await import(
        '@/modules/academic/jenis-kegiatan-master/utils/eskul-access.helper'
      );
      const access = await resolveUserEskulAccess(tenantId, userId);
      const pembinaIds = access?.pembinaEskulIds || [];
      if (pembinaIds.length === 0) return [];

      const missingLogoEskuls = await prisma.jenisKegiatanMaster.findMany({
        where: {
          tenant_id: tenantId,
          id: { in: pembinaIds },
          tipe: 'ESKUL',
          aktif: true,
          OR: [{ logo_url: null }, { logo_url: '' }],
        },
        select: { id: true, nama: true },
        orderBy: [{ urutan: 'asc' }, { nama: 'asc' }],
      });

      if (missingLogoEskuls.length === 0) return [];

      return missingLogoEskuls.map((esk) => ({
        id: `pembina_eskul_logo_${esk.id}`,
        division: 'KESISWAAN' as const,
        urgency: 'TODAY' as const,
        title: `Unggah Logo Organisasi ${esk.nama}`,
        subtitle: `Unit ekstrakurikuler ${esk.nama} belum memiliki logo resmi. Unggah logo PNG/WebP agar tampil di Dashboard Ekskul & halaman Web Sekolah.`,
        badgeText: 'Logo Kosong',
        action: {
          label: 'Upload Logo ➔',
          type: 'NAVIGATE' as const,
          target: `/dashboard?tab=ekskul&subtab=struktur&eskulId=${esk.id}`,
        },
        sourceModule: {
          table: 'JenisKegiatanMaster',
          entityId: esk.id,
        },
      }));
    } catch (err) {
      console.error('[ActionHub] Error detectPembinaEskulLogoTasks:', err);
      return [];
    }
  }

  // --- DETECTOR KURIKULUM: Kesiapan Kalender Akademik Semester Aktif & Transisi Semester ---
  private async detectKurikulumKalenderAkademikTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const now = new Date();
      const [userRecord, kurikulumAssign] = await Promise.all([
        prisma.user.findFirst({
          where: { id: userId, tenant_id: tenantId },
          select: { Role: { select: { name: true } } },
        }),
        prisma.organizationalAssignment.findFirst({
          where: {
            user_id: userId,
            tenant_id: tenantId,
            is_active: true,
            AND: [
              { OR: [{ start_date: null }, { start_date: { lte: now } }] },
              { OR: [{ end_date: null }, { end_date: { gte: now } }] },
            ],
            Position: {
              OR: [
                { code: STRUKTUR_CODES.KURIKULUM },
                { code: STRUKTUR_CODES.TU_KURIKULUM },
                { code: { contains: 'KURIKULUM', mode: 'insensitive' } },
                { name: { contains: 'Kurikulum', mode: 'insensitive' } },
              ],
            },
          },
          select: { id: true },
        }),
      ]);

      const roleName = String(userRecord?.Role?.name || '').toUpperCase();
      const isKurikulumOwner =
        Boolean(kurikulumAssign) ||
        roleName === 'KURIKULUM' ||
        roleName === 'WAKIL_KURIKULUM';

      if (!isKurikulumOwner) return [];

      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: {
          id: true,
          tahun: true,
          Semester: {
            where: { is_active: true },
            select: { id: true, nama_semester: true },
            take: 1,
          },
        },
      });
      if (!activeTp) return [];

      const activeSem = activeTp.Semester?.[0];
      const semNameRaw = String(activeSem?.nama_semester || '').toUpperCase();
      const isGenap = semNameRaw.includes('GENAP') || semNameRaw.includes('2');
      const semLabel = isGenap ? 'Genap' : 'Ganjil';
      const semKey = isGenap ? 'genap' : 'ganjil';

      const parts = String(activeTp.tahun || '').split(/[\/\-]/);
      const year1 = parseInt(parts[0], 10);
      const year2 = parts[1] ? parseInt(parts[1], 10) : year1 + 1;
      if (Number.isNaN(year1) || Number.isNaN(year2)) return [];

      const semStart = isGenap
        ? new Date(Date.UTC(year2, 0, 1, 0, 0, 0))
        : new Date(Date.UTC(year1, 6, 1, 0, 0, 0));
      const semEnd = isGenap
        ? new Date(Date.UTC(year2, 5, 30, 23, 59, 59))
        : new Date(Date.UTC(year1, 11, 31, 23, 59, 59));

      const events = await prisma.kalenderAkademik.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: activeTp.id,
        },
        select: {
          id: true,
          jenis: true,
          tanggal_mulai: true,
          tanggal_selesai: true,
        },
      });

      const semEvents = events.filter(
        (ev) => ev.tanggal_mulai <= semEnd && ev.tanggal_selesai >= semStart
      );

      const isLiburEvent = (jenis: string) =>
        String(jenis || '').toUpperCase().startsWith('LIBUR');
      const isEvalOrKegiatanEvent = (jenis: string) => {
        const u = String(jenis || '').toUpperCase();
        return (
          ['PTS', 'PAS', 'PAT', 'US', 'UKK', 'KEGIATAN'].includes(u) ||
          u.includes('UJIAN') ||
          u.includes('ASESMEN') ||
          u.includes('RAPOR') ||
          u.includes('STS') ||
          u.includes('SAS') ||
          u.includes('EVALUASI')
        );
      };

      const hasLibur = semEvents.some((ev) => isLiburEvent(ev.jenis));
      const hasEvalOrKegiatan = semEvents.some((ev) => isEvalOrKegiatanEvent(ev.jenis));
      const completedAnchors = (hasLibur ? 1 : 0) + (hasEvalOrKegiatan ? 1 : 0);

      if (semEvents.length === 0) {
        return [
          {
            id: `kurikulum_kalender_akademik_${activeTp.id}_${semKey}`,
            division: 'KURIKULUM',
            urgency: 'CRITICAL',
            title: `Kalender Akademik Semester ${semLabel} Belum Diisi`,
            subtitle: `Belum ada agenda Kalender Akademik untuk TP ${activeTp.tahun} Semester ${semLabel}. Isi minimal jadwal Libur & Evaluasi/Kegiatan agar presensi otomatis dan kalender Web Sekolah akurat.`,
            badgeText: 'Belum Diisi',
            progress: {
              current: 0,
              total: 2,
              percent: 0,
              label: '0/2 komponen pokok (Libur ✗, Ujian/Kegiatan ✗)',
              variant: 'rose',
            },
            action: {
              label: 'Isi Kalender Akademik ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=kurikulum&subtab=kalender',
            },
            sourceModule: {
              table: 'KalenderAkademik',
              entityId: activeTp.id,
            },
          },
        ];
      }

      if (completedAnchors < 2) {
        const missingLabel = !hasLibur
          ? 'Jadwal Libur (Nasional/Semester)'
          : 'Jadwal Ujian / Evaluasi / Kegiatan';
        return [
          {
            id: `kurikulum_kalender_akademik_${activeTp.id}_${semKey}`,
            division: 'KURIKULUM',
            urgency: 'TODAY',
            title: `Lengkapi Kalender Akademik Semester ${semLabel}`,
            subtitle: `Kalender TP ${activeTp.tahun} Semester ${semLabel} baru terisi ${semEvents.length} agenda dan belum memiliki ${missingLabel}.`,
            badgeText: '1/2 Komponen',
            progress: {
              current: completedAnchors,
              total: 2,
              percent: 50,
              label: `1/2 komponen pokok (Libur ${hasLibur ? '✓' : '✗'}, Ujian/Kegiatan ${hasEvalOrKegiatan ? '✓' : '✗'})`,
              variant: 'amber',
            },
            action: {
              label: 'Lengkapi Kalender ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=kurikulum&subtab=kalender',
            },
            sourceModule: {
              table: 'KalenderAkademik',
              entityId: activeTp.id,
            },
          },
        ];
      }

      // Pengingat transisi semester (muncul 30 hari terakhir Semester Ganjil bila Semester Genap masih kosong)
      if (!isGenap) {
        const msLeft = semEnd.getTime() - now.getTime();
        const daysLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));
        if (daysLeft >= 0 && daysLeft <= 30) {
          const genapStart = new Date(Date.UTC(year2, 0, 1, 0, 0, 0));
          const genapEnd = new Date(Date.UTC(year2, 5, 30, 23, 59, 59));
          const genapEvents = events.filter(
            (ev) => ev.tanggal_mulai <= genapEnd && ev.tanggal_selesai >= genapStart
          );
          if (genapEvents.length === 0) {
            return [
              {
                id: `kurikulum_kalender_transisi_genap_${activeTp.id}`,
                division: 'KURIKULUM',
                urgency: 'UPCOMING',
                title: `Siapkan Kalender Akademik Semester Genap`,
                subtitle: `Semester Ganjil TP ${activeTp.tahun} segera berakhir (${daysLeft} hari lagi), namun agenda untuk Semester Genap belum terisi.`,
                badgeText: 'Persiapan Genap',
                action: {
                  label: 'Atur Kalender Genap ➔',
                  type: 'NAVIGATE',
                  target: '/dashboard?tab=kurikulum&subtab=kalender',
                },
                sourceModule: {
                  table: 'KalenderAkademik',
                  entityId: activeTp.id,
                },
              },
            ];
          }
        }
      }

      return [];
    } catch (err) {
      console.error('[ActionHub] Error detectKurikulumKalenderAkademikTasks:', err);
      return [];
    }
  }

  // --- DETECTOR KURIKULUM: Penyusunan Jadwal Piket Guru (Operational Day Coverage) ---
  private async detectKurikulumJadwalPiketTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const now = new Date();
      const [userRecord, kurikulumAssign] = await Promise.all([
        prisma.user.findFirst({
          where: { id: userId, tenant_id: tenantId },
          select: { Role: { select: { name: true } } },
        }),
        prisma.organizationalAssignment.findFirst({
          where: {
            user_id: userId,
            tenant_id: tenantId,
            is_active: true,
            AND: [
              { OR: [{ start_date: null }, { start_date: { lte: now } }] },
              { OR: [{ end_date: null }, { end_date: { gte: now } }] },
            ],
            Position: {
              OR: [
                { code: STRUKTUR_CODES.KURIKULUM },
                { code: STRUKTUR_CODES.TU_KURIKULUM },
                { code: { contains: 'KURIKULUM', mode: 'insensitive' } },
                { name: { contains: 'Kurikulum', mode: 'insensitive' } },
              ],
            },
          },
          select: { id: true },
        }),
      ]);

      const roleName = String(userRecord?.Role?.name || '').toUpperCase();
      const isKurikulumOwner =
        Boolean(kurikulumAssign) ||
        roleName === 'KURIKULUM' ||
        roleName === 'WAKIL_KURIKULUM';

      if (!isKurikulumOwner) return [];

      const [tenant, activeTp] = await Promise.all([
        prisma.tenant.findUnique({
          where: { id: tenantId },
          select: { hari_sekolah: true },
        }),
        prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: {
            id: true,
            tahun: true,
            Semester: {
              where: { is_active: true },
              select: { id: true, nama_semester: true },
              take: 1,
            },
          },
        }),
      ]);

      const activeSem = activeTp?.Semester?.[0];
      if (!activeTp || !activeSem) return [];

      const dayOrder: Hari[] = [
        Hari.SENIN,
        Hari.SELASA,
        Hari.RABU,
        Hari.KAMIS,
        Hari.JUMAT,
        Hari.SABTU,
        Hari.MINGGU,
      ];
      const dayLabels: Record<string, string> = {
        SENIN: 'Senin',
        SELASA: 'Selasa',
        RABU: 'Rabu',
        KAMIS: 'Kamis',
        JUMAT: 'Jumat',
        SABTU: 'Sabtu',
        MINGGU: 'Minggu',
      };

      const rawSchoolDays =
        Array.isArray(tenant?.hari_sekolah) && tenant.hari_sekolah.length > 0
          ? tenant.hari_sekolah
          : [Hari.SENIN, Hari.SELASA, Hari.RABU, Hari.KAMIS, Hari.JUMAT];
      const schoolDays = dayOrder.filter((d) => rawSchoolDays.includes(d));
      if (schoolDays.length === 0) return [];

      const piketRows = await prisma.jadwalPiketGuru.findMany({
        where: {
          tenant_id: tenantId,
          tahun_pelajaran_id: activeTp.id,
          semester_id: activeSem.id,
        },
        select: {
          hari: true,
          Guru: {
            select: {
              id: true,
              User: { select: { status: true } },
            },
          },
        },
      });

      const coveredDaySet = new Set<string>();
      for (const row of piketRows) {
        const userStatus = String(row.Guru?.User?.status || 'ACTIVE').toUpperCase();
        if (userStatus === 'INACTIVE' || userStatus === 'SUSPENDED') continue;
        if (row.hari) coveredDaySet.add(String(row.hari));
      }

      const missingDays = schoolDays.filter((d) => !coveredDaySet.has(String(d)));
      if (missingDays.length === 0) return [];

      const totalDays = schoolDays.length;
      const coveredCount = totalDays - missingDays.length;
      const pct = Math.round((coveredCount / totalDays) * 100);
      const semLabel = String(activeSem.nama_semester || '').toUpperCase().includes('GENAP')
        ? 'Genap'
        : 'Ganjil';
      const missingDayNames = missingDays.map((d) => dayLabels[String(d)] || String(d)).join(', ');

      if (coveredCount === 0) {
        return [
          {
            id: `kurikulum_jadwal_piket_${activeTp.id}_${activeSem.id}`,
            division: 'KURIKULUM',
            urgency: 'CRITICAL',
            title: `Jadwal Piket Guru Semester ${semLabel} Belum Disusun`,
            subtitle: `Belum ada petugas piket guru terjadwal untuk TP ${activeTp.tahun} Semester ${semLabel} (0/${totalDays} hari sekolah). Susun jadwal piket untuk mendukung operasional harian & penanganan guru izin.`,
            badgeText: 'Belum Disusun',
            progress: {
              current: 0,
              total: totalDays,
              percent: 0,
              label: `0/${totalDays} hari terisi (0%)`,
              variant: 'rose',
            },
            action: {
              label: 'Susun Jadwal Piket ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=kurikulum&subtab=piket',
            },
            sourceModule: {
              table: 'JadwalPiketGuru',
              entityId: activeSem.id,
            },
          },
        ];
      }

      return [
        {
          id: `kurikulum_jadwal_piket_${activeTp.id}_${activeSem.id}`,
          division: 'KURIKULUM',
          urgency: 'TODAY',
          title: `Lengkapi Jadwal Piket Guru (${missingDays.length} Hari Kosong)`,
          subtitle: `Belum ada petugas piket aktif pada hari: ${missingDayNames} (TP ${activeTp.tahun} Semester ${semLabel}).`,
          badgeText: `${missingDays.length} Hari Kosong`,
          progress: {
            current: coveredCount,
            total: totalDays,
            percent: pct,
            label: `${coveredCount}/${totalDays} hari terisi (${pct}%)`,
            variant: pct < 50 ? 'rose' : 'amber',
          },
          action: {
            label: 'Lengkapi Jadwal Piket ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=kurikulum&subtab=piket',
          },
          sourceModule: {
            table: 'JadwalPiketGuru',
            entityId: activeSem.id,
          },
        },
      ];
    } catch (err) {
      console.error('[ActionHub] Error detectKurikulumJadwalPiketTasks:', err);
      return [];
    }
  }

  // --- DETECTOR RAPAT: Notulasi Rapat Belum Diisi & Rapat Belum Diselesaikan ---
  private async detectRapatNotulenAndCloseTasks(
    tenantId: string,
    userId: string,
    guruId?: string,
    timeZone: string = 'Asia/Jakarta'
  ): Promise<UnifiedActionItem[]> {
    try {
      const { RapatService, computeRapatTimeBounds } = await import(
        '@/modules/academic/rapat/services/rapat.service'
      );
      const { getTenantOffsetString } = await import('@/utils/timezone.utils');

      // 1. Pastikan rapat yang sudah lewat 12 jam pasca selesai / H+1 otomatis berstatus SELESAI dulu
      await RapatService.autoCloseExpiredMeetings(tenantId);

      const now = new Date();
      const nowMs = now.getTime();
      const tzOffset = getTenantOffsetString(timeZone);
      const lookbackDate = new Date(nowMs - 45 * 24 * 60 * 60 * 1000);

      const [userRecord, guruRecord, orgAssigns, recentMeetings] = await Promise.all([
        prisma.user.findFirst({
          where: { id: userId, tenant_id: tenantId },
          select: { full_name: true, Role: { select: { name: true } } },
        }),
        guruId
          ? prisma.guru.findFirst({
              where: { id: guruId, tenant_id: tenantId },
              select: { nama_guru: true },
            })
          : Promise.resolve(null),
        prisma.organizationalAssignment.findMany({
          where: {
            user_id: userId,
            tenant_id: tenantId,
            is_active: true,
            AND: [
              { OR: [{ start_date: null }, { start_date: { lte: now } }] },
              { OR: [{ end_date: null }, { end_date: { gte: now } }] },
            ],
          },
          select: { Position: { select: { code: true, name: true } } },
        }),
        prisma.rapatMaster.findMany({
          where: {
            tenant_id: tenantId,
            status: { in: ['DIJADWALKAN', 'BERLANGSUNG', 'SELESAI'] },
            OR: [
              { status: { in: ['DIJADWALKAN', 'BERLANGSUNG'] } },
              { tanggal_rapat: { gte: lookbackDate } },
            ],
          },
          select: {
            id: true,
            judul_rapat: true,
            tanggal_rapat: true,
            jam_mulai: true,
            jam_selesai: true,
            pimpinan_rapat: true,
            notulis: true,
            notulen_hasil: true,
            status: true,
            created_by_user_id: true,
          },
          orderBy: { tanggal_rapat: 'desc' },
          take: 50,
        }),
      ]);

      if (recentMeetings.length === 0) return [];

      const roleName = String(userRecord?.Role?.name || '').toUpperCase();
      const posCodes = orgAssigns.map((a) => String(a.Position?.code || '').toUpperCase());
      const posNames = orgAssigns.map((a) => String(a.Position?.name || '').toUpperCase());

      const isSchoolMeetingManager =
        ['ADMIN', 'SUPERADMIN', 'SUPER_ADMIN', 'KEPALA_SEKOLAH', 'TU'].includes(roleName) ||
        posCodes.some((c) =>
          [
            STRUKTUR_CODES.KEPALA_TU,
            STRUKTUR_CODES.TU_PERSURATAN,
            STRUKTUR_CODES.KURIKULUM,
            STRUKTUR_CODES.TU_KURIKULUM,
          ].includes(c) ||
          c.includes('TATA_USAHA') ||
          c.includes('PERSURATAN') ||
          c.includes('SEKRETARIS') ||
          c.includes('KEPSEK')
        ) ||
        posNames.some(
          (n) =>
            n.includes('TATA USAHA') ||
            n.includes('PERSURATAN') ||
            n.includes('SEKRETARIS') ||
            n.includes('KEPALA SEKOLAH')
        );

      const normalizePerson = (val?: string | null) =>
        String(val || '')
          .replace(/,.*$/g, '')
          .replace(/\b(drs|dr|ir|h|hj|prof|s\.pd|m\.pd|s\.t|s\.kom|s\.ag|s\.e|m\.m|s\.si|m\.si)\.?\b/gi, '')
          .replace(/[^a-z0-9]/gi, '')
          .toLowerCase();

      const myNames = [userRecord?.full_name, guruRecord?.nama_guru]
        .map((n) => normalizePerson(n))
        .filter((n) => n.length >= 4);

      const isMyMeeting = (m: (typeof recentMeetings)[number]) => {
        if (isSchoolMeetingManager) return true;
        if (m.created_by_user_id && m.created_by_user_id === userId) return true;
        if (myNames.length > 0) {
          const notulisNorm = normalizePerson(m.notulis);
          const pimpinanNorm = normalizePerson(m.pimpinan_rapat);
          return myNames.some(
            (me) =>
              (notulisNorm.length >= 4 && (notulisNorm.includes(me) || me.includes(notulisNorm))) ||
              (pimpinanNorm.length >= 4 && (pimpinanNorm.includes(me) || me.includes(pimpinanNorm)))
          );
        }
        return false;
      };

      const relevantMeetings = recentMeetings.filter(isMyMeeting);
      if (relevantMeetings.length === 0) return [];

      const unclosedOverdue: typeof relevantMeetings = [];
      const missingNotulen: typeof relevantMeetings = [];

      for (const m of relevantMeetings) {
        const hasNotulen = String(m.notulen_hasil || '').trim().length > 0;
        const { endMs } = computeRapatTimeBounds(
          m.tanggal_rapat,
          m.jam_mulai,
          m.jam_selesai,
          timeZone,
          tzOffset
        );

        if ((m.status === 'DIJADWALKAN' || m.status === 'BERLANGSUNG') && nowMs >= endMs) {
          unclosedOverdue.push(m);
        } else if (m.status === 'SELESAI' && !hasNotulen) {
          missingNotulen.push(m);
        }
      }

      const actions: UnifiedActionItem[] = [];
      const fmtDate = (d: Date) =>
        new Intl.DateTimeFormat('id-ID', {
          day: 'numeric',
          month: 'short',
          timeZone,
        }).format(new Date(d));

      if (unclosedOverdue.length > 0) {
        const first = unclosedOverdue[0];
        const titles = unclosedOverdue
          .slice(0, 2)
          .map((m) => `${m.judul_rapat} (${fmtDate(m.tanggal_rapat)})`)
          .join(', ');
        const extra = unclosedOverdue.length > 2 ? ` +${unclosedOverdue.length - 2} lainnya` : '';

        actions.push({
          id: `rapat_unclosed_${tenantId}`,
          division: 'TU',
          urgency: 'TODAY',
          title:
            unclosedOverdue.length === 1
              ? `Selesaikan Rapat: ${first.judul_rapat}`
              : `${unclosedOverdue.length} Rapat Belum Diselesaikan`,
          subtitle: `Sesi ${titles}${extra} sudah melewati jam selesai. Tutup rapat & lengkapi notulasi (otomatis selesai 12 jam pasca jam selesai).`,
          badgeText: `${unclosedOverdue.length} Belum Selesai`,
          action: {
            label: 'Kelola Rapat ➔',
            type: 'NAVIGATE',
            target: `/dashboard?tab=rapat&rapatId=${first.id}`,
          },
          sourceModule: {
            table: 'RapatMaster',
            entityId: first.id,
          },
        });
      }

      if (missingNotulen.length > 0) {
        const first = missingNotulen[0];
        const titles = missingNotulen
          .slice(0, 2)
          .map((m) => `${m.judul_rapat} (${fmtDate(m.tanggal_rapat)})`)
          .join(', ');
        const extra = missingNotulen.length > 2 ? ` +${missingNotulen.length - 2} lainnya` : '';

        actions.push({
          id: `rapat_notulen_pending_${tenantId}`,
          division: 'TU',
          urgency: 'TODAY',
          title:
            missingNotulen.length === 1
              ? `Isi Notulasi Rapat: ${first.judul_rapat}`
              : `Notulasi Rapat Belum Diisi (${missingNotulen.length} Rapat)`,
          subtitle: `Rapat telah selesai namun notulasi/hasil keputusan belum diisi: ${titles}${extra}.`,
          badgeText: `${missingNotulen.length} Notulasi`,
          action: {
            label: 'Isi Notulasi ➔',
            type: 'NAVIGATE',
            target: `/dashboard?tab=rapat&rapatId=${first.id}&action=notulen`,
          },
          sourceModule: {
            table: 'RapatMaster',
            entityId: first.id,
          },
        });
      }

      return actions;
    } catch (err) {
      console.error('[ActionHub] Error detectRapatNotulenAndCloseTasks:', err);
      return [];
    }
  }

  // --- DETECTOR WALAS: Prioritas Tindakan EWS Analitik Kelas (SSOT Holistic Analytics) ---
  private async detectWalasEwsTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });

      const walasAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          user_id: userId,
          is_active: true,
          kelas_id: { not: null },
          Position: {
            OR: [
              { code: STRUKTUR_CODES.WALIKELAS },
              { code: 'WALIKELAS' },
              { code: 'WALI_KELAS' },
              { code: 'WALAS' },
              { name: { contains: 'Wali Kelas', mode: 'insensitive' } },
            ],
          },
          Kelas: { is_active: true },
          ...(activeTp?.id ? { OR: [{ tahun_pelajaran_id: activeTp.id }, { tahun_pelajaran_id: null }] } : {}),
        },
        select: {
          Kelas: { select: { id: true, nama_kelas: true } },
        },
      });

      const kelasMap = new Map<string, { id: string; nama_kelas: string }>();
      for (const a of walasAssignments) {
        if (a.Kelas?.id && !kelasMap.has(a.Kelas.id)) {
          kelasMap.set(a.Kelas.id, a.Kelas);
        }
      }
      if (kelasMap.size === 0) return [];

      const { DashboardHolisticAnalyticsService } = await import(
        '../holistic/dashboard-holistic-analytics.service'
      );

      const actions: UnifiedActionItem[] = [];
      for (const kelas of kelasMap.values()) {
        // Evaluasi 1M terlebih dahulu; bila kosong (mis. masa ujian/libur akhir semester),
        // otomatis fallback ke 1S (1 Semester) agar radar EWS semester berjalan tetap terdeteksi.
        let usedScope: '1M' | '1S' = '1M';
        let analytics = await DashboardHolisticAnalyticsService.getStudentHolisticAnalytics(
          tenantId,
          { scope: '1M', kelas_id: kelas.id }
        ).catch(() => null);

        let ewsList: any[] = Array.isArray(analytics?.ews) ? analytics.ews : [];
        if (ewsList.length === 0) {
          usedScope = '1S';
          analytics = await DashboardHolisticAnalyticsService.getStudentHolisticAnalytics(
            tenantId,
            { scope: '1S', kelas_id: kelas.id }
          ).catch(() => null);
          ewsList = Array.isArray(analytics?.ews) ? analytics.ews : [];
        }
        if (ewsList.length === 0) continue;

        const unhandled = ewsList.filter((s) => {
          const isHandled =
            (s.walas_pembinaan_count || 0) > 0 ||
            (s.bk_active_count || 0) > 0 ||
            (s.bk_referral_pending_count || 0) > 0;
          return !isHandled;
        });

        if (unhandled.length === 0) continue;

        const totalEws = ewsList.length;
        const handledCount = totalEws - unhandled.length;
        const pct = Math.round((handledCount / totalEws) * 100);

        const criticalUnhandled = unhandled.filter(
          (s) =>
            s.risk_level === 'HIGH' ||
            (s.risk_score || 0) >= 50 ||
            (s.alpa_streak || 0) >= 3
        );
        const hasCritical = criticalUnhandled.length > 0;

        const sampleList = (hasCritical ? criticalUnhandled : unhandled).slice(0, 2);
        const sampleNames = sampleList
          .map((s) => `${s.nama}${s.risk_score ? ` (${s.risk_score}/100)` : ''}`)
          .join(', ');
        const extraCount = unhandled.length - sampleList.length;
        const extraLabel = extraCount > 0 ? ` +${extraCount} siswa lainnya` : '';

        actions.push({
          id: `walas_ews_${kelas.id}`,
          division: 'KESISWAAN',
          urgency: hasCritical ? 'CRITICAL' : 'TODAY',
          title: `Tindaklanjuti ${unhandled.length} Siswa EWS Kelas ${kelas.nama_kelas}`,
          subtitle: `Siswa prioritas belum dibina/dirujuk BK: ${sampleNames}${extraLabel}. Lakukan pembinaan Wali Kelas (Bina), hubungi Ortu, atau Rujuk BK.`,
          badgeText: hasCritical
            ? `${criticalUnhandled.length} EWS Kritis`
            : `${unhandled.length} Siswa EWS`,
          progress: {
            current: handledCount,
            total: totalEws,
            percent: pct,
            label: `${handledCount}/${totalEws} siswa sudah dibina/BK (${pct}%)`,
            variant: hasCritical ? 'rose' : 'amber',
          },
          action: {
            label: 'Tindaklanjuti EWS ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=binaan&subtab=analitik',
          },
          sourceModule: {
            table: 'EwsSnapshot',
            entityId: kelas.id,
          },
        });
      }

      return actions;
    } catch (err) {
      console.error('[ActionHub] Error detectWalasEwsTasks:', err);
      return [];
    }
  }

  // --- DETECTOR WALAS: Cek Keselarasan Data Siswa dengan Dapodik (dari Staging Snapshot) ---
  private async detectWalasDapodikMismatchTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const { DapodikService } = await import('@/modules/dapodik/services/dapodik.service');

      // Hanya jalankan jika tenant sudah memiliki snapshot staging Dapodik (zero live network hit)
      const stagingMeta = await DapodikService.getStagingMeta(tenantId).catch(() => null);
      if (!stagingMeta?.exists) return [];

      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      });

      const walasAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          user_id: userId,
          is_active: true,
          kelas_id: { not: null },
          Position: {
            OR: [
              { code: STRUKTUR_CODES.WALIKELAS },
              { code: 'WALIKELAS' },
              { code: 'WALI_KELAS' },
              { code: 'WALAS' },
              { name: { contains: 'Wali Kelas', mode: 'insensitive' } },
            ],
          },
          Kelas: { is_active: true },
          ...(activeTp?.id ? { OR: [{ tahun_pelajaran_id: activeTp.id }, { tahun_pelajaran_id: null }] } : {}),
        },
        select: {
          Kelas: { select: { id: true, nama_kelas: true } },
        },
      });

      const kelasMap = new Map<string, { id: string; nama_kelas: string }>();
      for (const a of walasAssignments) {
        if (a.Kelas?.id && !kelasMap.has(a.Kelas.id)) {
          kelasMap.set(a.Kelas.id, a.Kelas);
        }
      }
      if (kelasMap.size === 0) return [];

      const dapodikSvc = new DapodikService();
      const report = await dapodikSvc
        .compareStudents(tenantId, undefined, false, 'STAGING')
        .catch(() => null);
      if (!report || !Array.isArray(report.students) || report.students.length === 0) return [];

      const normClass = (val?: string | null) =>
        String(val || '').replace(/\s+/g, '').trim().toLowerCase();

      const actions: UnifiedActionItem[] = [];
      for (const kelas of kelasMap.values()) {
        const targetClassNorm = normClass(kelas.nama_kelas);
        const classStudents = report.students.filter((st: any) => {
          if (st.absentaData?.kelas_id === kelas.id) return true;
          const absKelasNorm = normClass(st.absentaData?.kelas_nama);
          const dapKelasNorm = normClass(st.dapodikData?.nama_rombel);
          return (
            (targetClassNorm && absKelasNorm === targetClassNorm) ||
            (targetClassNorm && dapKelasNorm === targetClassNorm)
          );
        });

        if (classStudents.length === 0) continue;

        const unsynced = classStudents.filter((st: any) => st.status !== 'MATCH');
        if (unsynced.length === 0) continue;

        const totalInClass = classStudents.length;
        const matchedCount = totalInClass - unsynced.length;
        const pct = Math.round((matchedCount / totalInClass) * 100);

        const mismatchCount = unsynced.filter((s: any) => s.status === 'MISMATCH').length;
        const dapodikOnlyCount = unsynced.filter((s: any) => s.status === 'DAPODIK_ONLY').length;
        const absentaOnlyCount = unsynced.filter((s: any) => s.status === 'ABSENTA_ONLY').length;

        const detailParts: string[] = [];
        if (mismatchCount > 0) detailParts.push(`${mismatchCount} selisih data`);
        if (dapodikOnlyCount > 0) detailParts.push(`${dapodikOnlyCount} hanya di Dapodik`);
        if (absentaOnlyCount > 0) detailParts.push(`${absentaOnlyCount} hanya di Absenta`);

        const sampleNames = unsynced
          .slice(0, 2)
          .map((s: any) => s.nama || s.absentaData?.nama_siswa || s.dapodikData?.nama || '-')
          .join(', ');
        const extraText = unsynced.length > 2 ? ` +${unsynced.length - 2} lainnya` : '';

        const isCritical = dapodikOnlyCount > 0 || absentaOnlyCount > 0 || unsynced.length >= 5;

        actions.push({
          id: `walas_dapodik_${kelas.id}`,
          division: 'TU',
          urgency: isCritical ? 'CRITICAL' : 'TODAY',
          title: `Periksa ${unsynced.length} Siswa Belum Selaras Dapodik (${kelas.nama_kelas})`,
          subtitle: `Ditemukan ${detailParts.join(', ')} (${sampleNames}${extraText}). Periksa & mutakhirkan data atau beri catatan untuk Operator Dapodik.`,
          badgeText: `${unsynced.length} Belum Selaras`,
          progress: {
            current: matchedCount,
            total: totalInClass,
            percent: pct,
            label: `${matchedCount}/${totalInClass} siswa selaras (${pct}%)`,
            variant: isCritical ? 'rose' : 'amber',
          },
          action: {
            label: 'Cek Dapodik ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=binaan&subtab=cek-dapodik',
          },
          sourceModule: {
            table: 'DapodikConfig',
            entityId: kelas.id,
          },
        });
      }

      return actions;
    } catch (err) {
      console.error('[ActionHub] Error detectWalasDapodikMismatchTasks:', err);
      return [];
    }
  }

  // --- DETECTOR WALAS: Pengisian Buku Jurnal Wali Kelas ---
  private async detectWalasJurnalTasks(
    tenantId: string,
    userId: string,
    timeZone: string = 'Asia/Jakarta'
  ): Promise<UnifiedActionItem[]> {
    try {
      const now = new Date();
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, tahun: true },
      });

      const walasAssignments = await prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          user_id: userId,
          is_active: true,
          kelas_id: { not: null },
          Position: {
            OR: [
              { code: STRUKTUR_CODES.WALIKELAS },
              { code: 'WALIKELAS' },
              { code: 'WALI_KELAS' },
              { code: 'WALAS' },
              { name: { contains: 'Wali Kelas', mode: 'insensitive' } },
            ],
          },
          Kelas: { is_active: true },
          ...(activeTp?.id ? { OR: [{ tahun_pelajaran_id: activeTp.id }, { tahun_pelajaran_id: null }] } : {}),
        },
        select: {
          Kelas: { select: { id: true, nama_kelas: true } },
        },
      });

      const kelasMap = new Map<string, { id: string; nama_kelas: string }>();
      for (const a of walasAssignments) {
        if (a.Kelas?.id && !kelasMap.has(a.Kelas.id)) {
          kelasMap.set(a.Kelas.id, a.Kelas);
        }
      }
      if (kelasMap.size === 0) return [];

      let tpStart = new Date(Date.UTC(now.getUTCFullYear(), 6, 1, 0, 0, 0));
      let tpEnd = new Date(Date.UTC(now.getUTCFullYear() + 1, 5, 30, 23, 59, 59));
      if (activeTp?.tahun) {
        const parts = String(activeTp.tahun).split(/[\/\-]/);
        const y1 = parseInt(parts[0], 10);
        const y2 = parts[1] ? parseInt(parts[1], 10) : y1 + 1;
        if (!Number.isNaN(y1) && !Number.isNaN(y2)) {
          tpStart = new Date(Date.UTC(y1, 6, 1, 0, 0, 0));
          tpEnd = new Date(Date.UTC(y2, 5, 30, 23, 59, 59));
        }
      }

      const kelasIds = Array.from(kelasMap.keys());
      const jurnalRows = await prisma.jurnalWaliKelas.findMany({
        where: {
          tenant_id: tenantId,
          kelas_id: { in: kelasIds },
          tanggal: { gte: tpStart, lte: tpEnd },
        },
        select: { kelas_id: true, tanggal: true },
        orderBy: { tanggal: 'desc' },
      });

      const countByKelas = new Map<string, number>();
      const latestDateByKelas = new Map<string, Date>();
      for (const row of jurnalRows) {
        countByKelas.set(row.kelas_id, (countByKelas.get(row.kelas_id) || 0) + 1);
        if (!latestDateByKelas.has(row.kelas_id)) {
          latestDateByKelas.set(row.kelas_id, new Date(row.tanggal));
        }
      }

      const fmtDate = (d: Date) =>
        new Intl.DateTimeFormat('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone,
        }).format(d);

      const tpLabel = activeTp?.tahun ? `TP ${activeTp.tahun}` : 'tahun pelajaran aktif';
      const actions: UnifiedActionItem[] = [];

      for (const kelas of kelasMap.values()) {
        const total = countByKelas.get(kelas.id) || 0;
        const latest = latestDateByKelas.get(kelas.id) || null;
        const daysSinceLast = latest
          ? Math.floor((now.getTime() - latest.getTime()) / (1000 * 60 * 60 * 24))
          : null;

        if (total === 0) {
          actions.push({
            id: `walas_jurnal_${kelas.id}`,
            division: 'KESISWAAN',
            urgency: 'TODAY',
            title: `Isi Buku Jurnal Wali Kelas (${kelas.nama_kelas})`,
            subtitle: `Belum ada catatan pada Buku Jurnal Wali Kelas ${kelas.nama_kelas} di ${tpLabel}. Catat pembinaan kelas, koordinasi BK, rapat orang tua, atau penanganan siswa.`,
            badgeText: 'Belum Diisi',
            action: {
              label: 'Buka Buku Jurnal ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=binaan&subtab=jurnal',
            },
            sourceModule: {
              table: 'JurnalWaliKelas',
              entityId: kelas.id,
            },
          });
        } else {
          const isStale = daysSinceLast !== null && daysSinceLast >= 14;
          actions.push({
            id: `walas_jurnal_${kelas.id}`,
            division: 'KESISWAAN',
            urgency: isStale ? 'UPCOMING' : 'INFO',
            title: `Buku Jurnal Wali Kelas (${kelas.nama_kelas})`,
            subtitle: `Tercatat ${total} jurnal pada ${tpLabel} (terakhir ${latest ? fmtDate(latest) : '-'}).${isStale ? ` Sudah ${daysSinceLast} hari sejak catatan terakhir — tambahkan catatan pembinaan atau perkembangan kelas terbaru.` : ' Tambahkan catatan pembinaan, koordinasi BK, atau agenda kelas kapan saja.'}`,
            badgeText: `${total} Catatan`,
            action: {
              label: 'Buka Buku Jurnal ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=binaan&subtab=jurnal',
            },
            sourceModule: {
              table: 'JurnalWaliKelas',
              entityId: kelas.id,
            },
          });
        }
      }

      return actions;
    } catch (err) {
      console.error('[ActionHub] Error detectWalasJurnalTasks:', err);
      return [];
    }
  }

  // --- DETECTOR ESKUL: Jadwal Latihan Ekskul (TODAY) & Pengingat Prestasi Ekskul (INFO) ---
  private async detectEskulJadwalAndPrestasiTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const { resolveUserEskulAccess } = await import(
        '@/modules/academic/jenis-kegiatan-master/utils/eskul-access.helper'
      );
      const access = await resolveUserEskulAccess(tenantId, userId);
      const allEskulIds = access?.allEskulIds || [];
      if (allEskulIds.length === 0) return [];

      const now = new Date();
      const todayUtcStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));

      const [activeTp, eskulList, activeJadwals] = await Promise.all([
        prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true, tahun: true },
        }),
        prisma.jenisKegiatanMaster.findMany({
          where: {
            tenant_id: tenantId,
            id: { in: allEskulIds },
            tipe: 'ESKUL',
            aktif: true,
          },
          select: { id: true, nama: true },
          orderBy: [{ urutan: 'asc' }, { nama: 'asc' }],
        }),
        prisma.jadwalKegiatan.findMany({
          where: {
            tenant_id: tenantId,
            aktif: true,
            OR: [
              { berlaku_sampai: null },
              { berlaku_sampai: { gte: todayUtcStart } },
            ],
          },
          select: {
            id: true,
            nama: true,
            jenis_kegiatan: true,
            hari: true,
          },
        }),
      ]);

      if (eskulList.length === 0) return [];

      // Rentang Tahun Pelajaran aktif untuk pengecekan prestasi
      let tpStart = new Date(Date.UTC(now.getUTCFullYear(), 6, 1, 0, 0, 0));
      let tpEnd = new Date(Date.UTC(now.getUTCFullYear() + 1, 5, 30, 23, 59, 59));
      if (activeTp?.tahun) {
        const parts = String(activeTp.tahun).split(/[\/\-]/);
        const y1 = parseInt(parts[0], 10);
        const y2 = parts[1] ? parseInt(parts[1], 10) : y1 + 1;
        if (!Number.isNaN(y1) && !Number.isNaN(y2)) {
          tpStart = new Date(Date.UTC(y1, 6, 1, 0, 0, 0));
          tpEnd = new Date(Date.UTC(y2, 5, 30, 23, 59, 59));
        }
      }

      const [prestasiCounts, eskulArticles] = await Promise.all([
        prisma.prestasiSiswa.groupBy({
          by: ['jenis_kegiatan_id'],
          where: {
            tenant_id: tenantId,
            jenis_kegiatan_id: { in: eskulList.map((e) => e.id) },
            tanggal: { gte: tpStart, lte: tpEnd },
          },
          _count: { id: true },
        }),
        (prisma as any).publicSchoolArticle.findMany({
          where: {
            tenant_id: tenantId,
            created_at: { gte: tpStart, lte: tpEnd },
            OR: [
              { source_division: 'ESKUL' },
              { source_division: 'KESISWAAN' },
              { created_by_id: userId },
            ],
          },
          select: { id: true, title: true, source_division: true, created_by_id: true },
        }).catch(() => []),
      ]);

      const prestasiByEskul = new Map<string, number>();
      for (const row of prestasiCounts) {
        if (row.jenis_kegiatan_id) {
          prestasiByEskul.set(row.jenis_kegiatan_id, row._count.id);
        }
      }

      const norm = (val?: string | null) =>
        String(val || '')
          .replace(/^(eskul|ekskul|ekstrakurikuler)\s+/i, '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();

      const hasActiveScheduleFor = (eskulNama: string) => {
        const target = norm(eskulNama);
        if (!target) return false;
        return activeJadwals.some((j) => {
          if (!Array.isArray(j.hari) || j.hari.length === 0) return false;
          const jNama = norm(j.nama);
          const jJenis = norm(j.jenis_kegiatan);
          return (
            jNama === target ||
            jJenis === target ||
            (target.length >= 4 && (jNama.includes(target) || jJenis.includes(target)))
          );
        });
      };

      const countArticlesForEskul = (eskulNama: string) => {
        const target = norm(eskulNama);
        if (!target) return 0;
        return (eskulArticles || []).filter((a: any) => {
          const titleNorm = norm(a.title);
          return titleNorm.includes(target);
        }).length;
      };

      const actions: UnifiedActionItem[] = [];
      const tpLabel = activeTp?.tahun ? `TP ${activeTp.tahun}` : 'tahun pelajaran aktif';

      for (const esk of eskulList) {
        // 1. Tugas Wajib Operasional: Jadwal Latihan Ekskul belum diset
        if (!hasActiveScheduleFor(esk.nama)) {
          actions.push({
            id: `pembina_eskul_jadwal_${esk.id}`,
            division: 'KESISWAAN',
            urgency: 'TODAY',
            title: `Atur Jadwal Latihan Ekskul ${esk.nama}`,
            subtitle: `Ekstrakurikuler ${esk.nama} belum memiliki jadwal latihan rutin aktif. Atur hari & jam latihan agar presensi kegiatan berjalan dan jadwal tampil di Web Sekolah.`,
            badgeText: 'Belum Ada Jadwal',
            action: {
              label: 'Atur Jadwal ➔',
              type: 'NAVIGATE',
              target: `/dashboard?tab=ekskul&subtab=jadwal&eskulId=${esk.id}`,
            },
            sourceModule: {
              table: 'JadwalKegiatan',
              entityId: esk.id,
            },
          });
        }

        // 2. Pengingat Lunak Always-On (INFO): Dokumentasi Prestasi Ekskul (tetap tampil meski sudah >= 1 record)
        const pCount = prestasiByEskul.get(esk.id) || 0;
        actions.push({
          id: `pembina_eskul_prestasi_${esk.id}`,
          division: 'KESISWAAN',
          urgency: 'INFO',
          title: `Catat Prestasi ${esk.nama}`,
          subtitle:
            pCount === 0
              ? `Belum ada dokumentasi prestasi ${esk.nama} pada ${tpLabel}. Jika anggota meraih kejuaraan atau penghargaan, catat di sini agar tampil di Web Sekolah & portofolio siswa.`
              : `Tercatat ${pCount} prestasi ${esk.nama} pada ${tpLabel}. Ada kejuaraan atau penghargaan baru? Tambahkan agar tampil di Web Sekolah & portofolio siswa.`,
          badgeText: pCount > 0 ? `${pCount} Prestasi` : '0 Prestasi',
          action: {
            label: 'Catat Prestasi ➔',
            type: 'NAVIGATE',
            target: `/dashboard?tab=ekskul&subtab=prestasi&eskulId=${esk.id}`,
          },
          sourceModule: {
            table: 'PrestasiSiswa',
            entityId: esk.id,
          },
        });

        // 3. Pengingat Lunak Always-On (INFO): Posting Berita Web Ekskul (tetap tampil meski sudah >= 1 berita)
        const artCount = countArticlesForEskul(esk.nama);
        actions.push({
          id: `pembina_eskul_berita_web_${esk.id}`,
          division: 'KESISWAAN',
          urgency: 'INFO',
          title: `Posting Berita Web Ekskul ${esk.nama}`,
          subtitle:
            artCount === 0
              ? `Belum ada publikasi berita kegiatan ${esk.nama} di Web Sekolah pada ${tpLabel}. Bagikan dokumentasi latihan, lomba, atau agenda ekskul ke publik.`
              : `Tercatat ${artCount} berita ${esk.nama} terbit pada ${tpLabel}. Punya dokumentasi kegiatan terbaru? Publikasikan lagi ke Web Sekolah.`,
          badgeText: artCount > 0 ? `${artCount} Berita` : 'Belum Ada Berita',
          action: {
            label: 'Buat Berita Web ➔',
            type: 'NAVIGATE',
            target: `/dashboard?tab=ekskul&subtab=berita_web&eskulId=${esk.id}`,
          },
          sourceModule: {
            table: 'PublicSchoolArticle',
            entityId: esk.id,
          },
        });
      }

      return actions;
    } catch (err) {
      console.error('[ActionHub] Error detectEskulJadwalAndPrestasiTasks:', err);
      return [];
    }
  }

  // --- DETECTOR DIVISI: Pengingat Posting Berita Web Sekolah per Divisi (Always-On INFO) ---
  private async detectDivisionWebNewsTasks(
    tenantId: string,
    userId: string
  ): Promise<UnifiedActionItem[]> {
    try {
      const now = new Date();
      const [userRecord, orgAssigns, activeTp] = await Promise.all([
        prisma.user.findFirst({
          where: { id: userId, tenant_id: tenantId },
          select: { Role: { select: { name: true } } },
        }),
        prisma.organizationalAssignment.findMany({
          where: {
            user_id: userId,
            tenant_id: tenantId,
            is_active: true,
            AND: [
              { OR: [{ start_date: null }, { start_date: { lte: now } }] },
              { OR: [{ end_date: null }, { end_date: { gte: now } }] },
            ],
          },
          select: { Position: { select: { code: true, name: true } } },
        }),
        prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true, tahun: true },
        }),
      ]);

      const roleName = String(userRecord?.Role?.name || '').toUpperCase();
      const posCodes = orgAssigns.map((a) => String(a.Position?.code || '').toUpperCase());
      const posNames = orgAssigns.map((a) => String(a.Position?.name || '').toUpperCase());

      const hasPos = (codes: string[], keywords: string[]) =>
        posCodes.some((c) => codes.includes(c) || keywords.some((kw) => c.includes(kw))) ||
        posNames.some((n) => keywords.some((kw) => n.includes(kw)));

      interface DivisionSpec {
        key: string;
        idPrefix: string;
        label: string;
        actionDivision: UnifiedActionItem['division'];
        sourceDivisions: string[];
        target: string;
        matched: boolean;
      }

      const specs: DivisionSpec[] = [
        {
          key: 'KURIKULUM',
          idPrefix: 'kurikulum_berita_web',
          label: 'Kurikulum',
          actionDivision: 'KURIKULUM',
          sourceDivisions: ['KURIKULUM'],
          target: '/dashboard?tab=kurikulum&subtab=berita_web',
          matched:
            roleName === 'KURIKULUM' ||
            roleName === 'WAKIL_KURIKULUM' ||
            hasPos([STRUKTUR_CODES.KURIKULUM, STRUKTUR_CODES.TU_KURIKULUM], ['KURIKULUM']),
        },
        {
          key: 'KESISWAAN',
          idPrefix: 'kesiswaan_berita_web',
          label: 'Kesiswaan',
          actionDivision: 'KESISWAAN',
          sourceDivisions: ['KESISWAAN'],
          target: '/dashboard?tab=kesiswaan&subtab=berita_web',
          matched:
            roleName === 'KESISWAAN' ||
            hasPos([STRUKTUR_CODES.KESISWAAN], ['KESISWAAN']),
        },
        {
          key: 'HUBIN',
          idPrefix: 'hubin_staff_berita_web',
          label: 'Hubin & Humas',
          actionDivision: 'HUBIN',
          sourceDivisions: ['HUBIN', 'HUMAS'],
          target: '/dashboard?tab=hubin&subtab=berita_web',
          matched:
            roleName === 'HUBIN' ||
            hasPos([STRUKTUR_CODES.HUBIN], ['HUBIN', 'HUMAS', 'PKL']),
        },
        {
          key: 'SARPRAS',
          idPrefix: 'sarpras_div_berita_web',
          label: 'Sarpras',
          actionDivision: 'SARPRAS',
          sourceDivisions: ['SARPRAS'],
          target: '/dashboard?tab=sarpras&subtab=berita_web',
          matched:
            roleName === 'SARPRAS' ||
            hasPos([STRUKTUR_CODES.SARPRAS, STRUKTUR_CODES.TU_SARPRAS], ['SARPRAS']),
        },
        {
          key: 'BPBK',
          idPrefix: 'bpbk_berita_web',
          label: 'BP/BK',
          actionDivision: 'BPBK',
          sourceDivisions: ['BPBK'],
          target: '/dashboard?tab=bpbk&subtab=berita_web',
          matched:
            roleName === 'BPBK' ||
            roleName === 'BK' ||
            hasPos([STRUKTUR_CODES.BPBK], ['BPBK', 'BIMBINGAN KONSELING', 'GURU BK']),
        },
        {
          key: 'KAPROG',
          idPrefix: 'kaprog_berita_web',
          label: 'Program Keahlian / Jurusan',
          actionDivision: 'KURIKULUM',
          sourceDivisions: ['KAPROG'],
          target: '/dashboard?tab=kaprog&subtab=berita_web',
          matched:
            roleName === 'KAPROG' ||
            hasPos([STRUKTUR_CODES.KAPROG], ['KAPROG', 'KAJUR', 'KEPALA PROGRAM', 'KETUA JURUSAN']),
        },
        {
          key: 'TU',
          idPrefix: 'tu_berita_web',
          label: 'Tata Usaha',
          actionDivision: 'TU',
          sourceDivisions: ['TU'],
          target: '/dashboard?tab=kepegawaian&subtab=berita_web',
          matched:
            roleName === 'TU' ||
            hasPos(
              [STRUKTUR_CODES.KEPALA_TU, STRUKTUR_CODES.TU_PERSURATAN, STRUKTUR_CODES.TU_KEPEGAWAIAN],
              ['TATA_USAHA', 'TATA USAHA', 'KEPALA TU']
            ),
        },
      ];

      const matchedSpecs = specs.filter((s) => s.matched);
      if (matchedSpecs.length === 0) return [];

      let tpStart = new Date(Date.UTC(now.getUTCFullYear(), 6, 1, 0, 0, 0));
      let tpEnd = new Date(Date.UTC(now.getUTCFullYear() + 1, 5, 30, 23, 59, 59));
      if (activeTp?.tahun) {
        const parts = String(activeTp.tahun).split(/[\/\-]/);
        const y1 = parseInt(parts[0], 10);
        const y2 = parts[1] ? parseInt(parts[1], 10) : y1 + 1;
        if (!Number.isNaN(y1) && !Number.isNaN(y2)) {
          tpStart = new Date(Date.UTC(y1, 6, 1, 0, 0, 0));
          tpEnd = new Date(Date.UTC(y2, 5, 30, 23, 59, 59));
        }
      }

      const grouped = await (prisma as any).publicSchoolArticle
        .groupBy({
          by: ['source_division'],
          where: {
            tenant_id: tenantId,
            created_at: { gte: tpStart, lte: tpEnd },
          },
          _count: { id: true },
        })
        .catch(() => []);

      const countByDiv = new Map<string, number>();
      for (const row of grouped) {
        if (row.source_division) {
          countByDiv.set(String(row.source_division).toUpperCase(), row._count?.id || 0);
        }
      }

      const tpLabel = activeTp?.tahun ? `TP ${activeTp.tahun}` : 'tahun pelajaran aktif';

      return matchedSpecs.map((spec) => {
        const divCount = spec.sourceDivisions.reduce(
          (sum, code) => sum + (countByDiv.get(code) || 0),
          0
        );
        return {
          id: `${spec.idPrefix}_${tenantId}`,
          division: spec.actionDivision,
          urgency: 'INFO' as const,
          title: `Posting Berita Web Divisi ${spec.label}`,
          subtitle:
            divCount === 0
              ? `Belum ada publikasi berita dari Divisi ${spec.label} pada ${tpLabel}. Bagikan informasi, agenda, atau dokumentasi kegiatan ke Web Sekolah.`
              : `Tercatat ${divCount} berita Divisi ${spec.label} pada ${tpLabel}. Ada kegiatan atau pengumuman terbaru? Publikasikan ke Web Sekolah.`,
          badgeText: divCount > 0 ? `${divCount} Berita` : 'Belum Ada Berita',
          action: {
            label: 'Buat Berita Web ➔',
            type: 'NAVIGATE' as const,
            target: spec.target,
          },
          sourceModule: {
            table: 'PublicSchoolArticle',
            entityId: spec.key,
          },
        };
      });
    } catch (err) {
      console.error('[ActionHub] Error detectDivisionWebNewsTasks:', err);
      return [];
    }
  }

  // --- DETECTOR BP/BK: 5 Tugas Operasional Guru BK / Konselor ---
  private async detectBpbkTasks(
    tenantId: string,
    userId: string,
    guruId?: string,
    timeZone: string = 'Asia/Jakarta'
  ): Promise<UnifiedActionItem[]> {
    try {
      const now = new Date();
      const [userRecord, orgAssigns] = await Promise.all([
        prisma.user.findFirst({
          where: { id: userId, tenant_id: tenantId },
          select: { Role: { select: { name: true } } },
        }),
        prisma.organizationalAssignment.findMany({
          where: {
            user_id: userId,
            tenant_id: tenantId,
            is_active: true,
            AND: [
              { OR: [{ start_date: null }, { start_date: { lte: now } }] },
              { OR: [{ end_date: null }, { end_date: { gte: now } }] },
            ],
          },
          select: { Position: { select: { code: true, name: true } } },
        }),
      ]);

      const roleName = String(userRecord?.Role?.name || '').toUpperCase();
      const isBpbkStaff =
        roleName === 'BPBK' ||
        roleName === 'BK' ||
        orgAssigns.some((a) => {
          const c = String(a.Position?.code || '').toUpperCase();
          const n = String(a.Position?.name || '').toUpperCase();
          return (
            c === STRUKTUR_CODES.BPBK ||
            c.includes('BPBK') ||
            c.includes('BK') ||
            n.includes('BIMBINGAN KONSELING') ||
            n.includes('BP/BK') ||
            n.includes('GURU BK')
          );
        });

      if (!isBpbkStaff) return [];

      // Hormati ploting kelas binaan BK jika user memiliki ploting spesifik
      let scopedKelasIds: string[] | null = null;
      try {
        const { BpbkPlotingService } = await import(
          '@/modules/bpbk/services/sub/bpbk-ploting.service'
        );
        if (typeof (BpbkPlotingService as any).getEffectiveKelasIdsForUser === 'function') {
          const plotingRes = await (BpbkPlotingService as any).getEffectiveKelasIdsForUser(tenantId, userId);
          if (Array.isArray(plotingRes) && plotingRes.length > 0) {
            scopedKelasIds = plotingRes;
          }
        }
      } catch {
        // Fallback ke scope seluruh sekolah
      }

      const siswaScopeFilter = scopedKelasIds
        ? { Siswa: { kelas_id: { in: scopedKelasIds }, status: 'AKTIF' } }
        : { Siswa: { status: 'AKTIF' } };

      const endOfToday = new Date(now);
      endOfToday.setHours(23, 59, 59, 999);
      const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
      const startOfToday = new Date(now);
      startOfToday.setHours(0, 0, 0, 0);

      const [
        pendingRujukans,
        pendingBookings,
        activeCases,
        pendingCalls,
        incompleteHomeVisits,
        highEwsSnapshots,
        openBullyingReports,
        openSraSaran,
      ] = await Promise.all([
        // 1. Rujukan masuk ke BK dari Wali Kelas / Guru
        prisma.rujukanKasus.findMany({
          where: {
            tenant_id: tenantId,
            deleted_at: null,
            status: 'DIUSULKAN',
            NOT: { rujukan_ke: { contains: 'PEMBINAAN_WALAS', mode: 'insensitive' } },
            ...siswaScopeFilter,
          },
          select: {
            id: true,
            rujukan_ke: true,
            Siswa: { select: { nama_siswa: true } },
          },
          orderBy: { tanggal: 'desc' },
          take: 50,
        }),
        // 2. Booking Konsultasi Orang Tua (MENUNGGU atau DIKONFIRMASI hari ini)
        prisma.bkKonsultasiBooking.findMany({
          where: {
            tenant_id: tenantId,
            ...(guruId ? { OR: [{ guru_bk_id: guruId }, { guru_bk_id: null }] } : {}),
            AND: [
              {
                OR: [
                  { status: 'MENUNGGU' },
                  {
                    status: 'DIKONFIRMASI',
                    tanggal_booking: { gte: startOfToday, lte: endOfToday },
                  },
                ],
              },
            ],
            ...siswaScopeFilter,
          },
          select: {
            id: true,
            status: true,
            tanggal_booking: true,
            Siswa: { select: { nama_siswa: true } },
          },
          orderBy: { tanggal_booking: 'asc' },
          take: 50,
        }).catch(() => []),
        // 3. Kasus BK Aktif (TERBUKA / PROSES)
        prisma.kasusBK.findMany({
          where: {
            tenant_id: tenantId,
            deleted_at: null,
            status: { in: ['TERBUKA', 'PROSES'] },
            ...siswaScopeFilter,
          },
          select: {
            id: true,
            siswa_id: true,
            judul: true,
            prioritas: true,
            tanggal_kasus: true,
            Siswa: { select: { nama_siswa: true } },
          },
          orderBy: { tanggal_kasus: 'desc' },
          take: 100,
        }),
        // 4A. Pemanggilan Orang Tua yang belum tuntas
        prisma.pemanggilanOrangTua.findMany({
          where: {
            tenant_id: tenantId,
            deleted_at: null,
            status: { in: ['BARU', 'DIKIRIM'] },
            tanggal_pemanggilan: { lte: endOfToday },
            ...siswaScopeFilter,
          },
          select: {
            id: true,
            Siswa: { select: { nama_siswa: true } },
          },
          take: 50,
        }),
        // 4B. Home Visit yang hasil kunjungannya masih kosong
        prisma.homeVisit.findMany({
          where: {
            tenant_id: tenantId,
            deleted_at: null,
            tanggal: { lte: endOfToday },
            OR: [{ hasil: null }, { hasil: '' }],
            ...siswaScopeFilter,
          },
          select: {
            id: true,
            Siswa: { select: { nama_siswa: true } },
          },
          take: 50,
        }),
        // 5. EWS Snapshot HIGH (30 hari terakhir)
        prisma.ewsSnapshot.findMany({
          where: {
            tenant_id: tenantId,
            risk_level: 'HIGH',
            snapshot_date: { gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) },
            ...siswaScopeFilter,
          },
          select: {
            siswa_id: true,
            risk_score: true,
            Siswa: { select: { nama_siswa: true } },
          },
          orderBy: [{ snapshot_date: 'desc' }, { risk_score: 'desc' }],
          take: 100,
        }).catch(() => []),
        // 6A. Laporan Perundungan / Bullying Anonim yang masih BARU / DIPROSES
        prisma.bullyingReport.findMany({
          where: {
            tenant_id: tenantId,
            status: { in: ['BARU', 'DIPROSES'] },
          },
          select: { id: true, status: true, victim_name: true, reporter_class: true },
          orderBy: { created_at: 'desc' },
          take: 50,
        }).catch(() => []),
        // 6B. Disposisi Kotak Saran & SRA ke BP/BK yang belum selesai
        prisma.saranMasuk.findMany({
          where: {
            tenant_id: tenantId,
            status: { in: ['BARU', 'DITELAAH', 'DIPROSES'] },
            OR: [
              { Kategori: { unit_tujuan: { contains: 'BK', mode: 'insensitive' } } },
              { Kategori: { unit_tujuan: { contains: 'SRA', mode: 'insensitive' } } },
              { Kategori: { nama: { contains: 'Bullying', mode: 'insensitive' } } },
              { Kategori: { nama: { contains: 'Perundungan', mode: 'insensitive' } } },
              { Kotak: { nama: { contains: 'SRA', mode: 'insensitive' } } },
              { Kotak: { nama: { contains: 'Perundungan', mode: 'insensitive' } } },
            ],
          },
          select: { id: true, status: true, judul: true, kode_tiket: true },
          orderBy: { created_at: 'desc' },
          take: 50,
        }).catch(() => []),
      ]);

      const actions: UnifiedActionItem[] = [];

      // 0. Darurat Perlindungan Anak: Laporan Perundungan (Bullying) & Disposisi Kotak Saran SRA
      const totalSraPending = openBullyingReports.length + openSraSaran.length;
      if (totalSraPending > 0) {
        const parts: string[] = [];
        if (openBullyingReports.length > 0) {
          parts.push(`${openBullyingReports.length} laporan perundungan`);
        }
        if (openSraSaran.length > 0) {
          parts.push(`${openSraSaran.length} disposisi Kotak Saran & SRA`);
        }
        const hasNew =
          openBullyingReports.some((r: any) => r.status === 'BARU') ||
          openSraSaran.some((s: any) => s.status === 'BARU');

        actions.push({
          id: `bpbk_sra_bullying_${tenantId}`,
          division: 'BPBK',
          urgency: hasNew || openBullyingReports.length > 0 ? 'CRITICAL' : 'TODAY',
          title: `Tindaklanjuti ${totalSraPending} Laporan Perundungan & Disposisi SRA`,
          subtitle: `Terdapat ${parts.join(' dan ')} yang belum selesai ditangani. Segera lakukan verifikasi & perlindungan siswa.`,
          badgeText: `${totalSraPending} Laporan SRA`,
          action: {
            label: 'Buka Disposisi SRA ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=bpbk&subtab=kotak_saran',
          },
          sourceModule: {
            table: openBullyingReports.length > 0 ? 'BullyingReport' : 'SaranMasuk',
            entityId: openBullyingReports[0]?.id || openSraSaran[0]?.id || tenantId,
          },
        });
      }

      // 1. Rujukan Siswa Baru
      if (pendingRujukans.length > 0) {
        const names = pendingRujukans
          .slice(0, 2)
          .map((r) => r.Siswa?.nama_siswa || 'Siswa')
          .join(', ');
        const extra = pendingRujukans.length > 2 ? ` +${pendingRujukans.length - 2} lainnya` : '';
        actions.push({
          id: `bpbk_rujukan_masuk_${tenantId}`,
          division: 'BPBK',
          urgency: 'CRITICAL',
          title: `${pendingRujukans.length} Rujukan Siswa Menunggu Tindak Lanjut BK`,
          subtitle: `Rujukan baru dari Wali Kelas / Guru untuk ${names}${extra}. Segera tinjau & buka layanan konseling atau kasus BK.`,
          badgeText: `${pendingRujukans.length} Rujukan`,
          action: {
            label: 'Tindaklanjuti Rujukan ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=bpbk&subtab=rujukan',
          },
          sourceModule: {
            table: 'RujukanKasus',
            entityId: pendingRujukans[0].id,
          },
        });
      }

      // 2. Booking Konsultasi Orang Tua
      if (pendingBookings.length > 0) {
        const waitingCount = pendingBookings.filter((b: any) => b.status === 'MENUNGGU').length;
        const todayConfirmedCount = pendingBookings.length - waitingCount;
        const names = pendingBookings
          .slice(0, 2)
          .map((b: any) => b.Siswa?.nama_siswa || 'Siswa')
          .join(', ');
        const extra = pendingBookings.length > 2 ? ` +${pendingBookings.length - 2} lainnya` : '';
        const detailParts: string[] = [];
        if (waitingCount > 0) detailParts.push(`${waitingCount} menunggu konfirmasi`);
        if (todayConfirmedCount > 0) detailParts.push(`${todayConfirmedCount} jadwal hari ini`);

        actions.push({
          id: `bpbk_booking_ortu_${tenantId}`,
          division: 'BPBK',
          urgency: waitingCount > 0 ? 'TODAY' : 'TODAY',
          title: `Booking Konsultasi Orang Tua (${pendingBookings.length} Sesi)`,
          subtitle: `${detailParts.join(', ')} untuk wali dari ${names}${extra}.`,
          badgeText: waitingCount > 0 ? `${waitingCount} Menunggu` : `${todayConfirmedCount} Hari Ini`,
          action: {
            label: 'Kelola Konseling ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=bpbk&subtab=konseling',
          },
          sourceModule: {
            table: 'BkKonsultasiBooking',
            entityId: pendingBookings[0].id,
          },
        });
      }

      // 3. Kasus BK Aktif / Prioritas Tinggi
      if (activeCases.length > 0) {
        const highPriority = activeCases.filter((c) => c.prioritas === 'TINGGI');
        const agedCases = activeCases.filter((c) => new Date(c.tanggal_kasus) < fourteenDaysAgo);
        const isCritical = highPriority.length > 0 || agedCases.length > 0;
        const sample = (highPriority.length > 0 ? highPriority : activeCases).slice(0, 2);
        const names = sample
          .map((c) => `${c.Siswa?.nama_siswa || 'Siswa'} (${c.judul})`)
          .join(', ');
        const extra = activeCases.length > 2 ? ` +${activeCases.length - 2} kasus lainnya` : '';

        actions.push({
          id: `bpbk_kasus_aktif_${tenantId}`,
          division: 'BPBK',
          urgency: isCritical ? 'CRITICAL' : 'TODAY',
          title: `${activeCases.length} Kasus BK Aktif Perlu Penanganan`,
          subtitle: `${highPriority.length > 0 ? `${highPriority.length} prioritas tinggi. ` : ''}Kasus berjalan: ${names}${extra}.`,
          badgeText: highPriority.length > 0 ? `${highPriority.length} Prioritas Tinggi` : `${activeCases.length} Kasus`,
          action: {
            label: 'Kelola Kasus BK ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=bpbk&subtab=cases',
          },
          sourceModule: {
            table: 'KasusBK',
            entityId: activeCases[0].id,
          },
        });
      }

      // 4. Pemanggilan Orang Tua & Home Visit Belum Tuntas
      if (pendingCalls.length > 0) {
        const names = pendingCalls
          .slice(0, 2)
          .map((p) => p.Siswa?.nama_siswa || 'Siswa')
          .join(', ');
        const extra = pendingCalls.length > 2 ? ` +${pendingCalls.length - 2} lainnya` : '';
        actions.push({
          id: `bpbk_pemanggilan_ortu_${tenantId}`,
          division: 'BPBK',
          urgency: 'TODAY',
          title: `${pendingCalls.length} Pemanggilan Orang Tua Belum Tercatat Kehadiran`,
          subtitle: `Perbarui status & catatan pertemuan untuk orang tua dari ${names}${extra}.`,
          badgeText: `${pendingCalls.length} Pemanggilan`,
          action: {
            label: 'Buka Pemanggilan ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=bpbk&subtab=pemanggilan',
          },
          sourceModule: {
            table: 'PemanggilanOrangTua',
            entityId: pendingCalls[0].id,
          },
        });
      }

      if (incompleteHomeVisits.length > 0) {
        const names = incompleteHomeVisits
          .slice(0, 2)
          .map((h) => h.Siswa?.nama_siswa || 'Siswa')
          .join(', ');
        const extra = incompleteHomeVisits.length > 2 ? ` +${incompleteHomeVisits.length - 2} lainnya` : '';
        actions.push({
          id: `bpbk_home_visit_${tenantId}`,
          division: 'BPBK',
          urgency: 'TODAY',
          title: `${incompleteHomeVisits.length} Laporan Home Visit Belum Diisi Hasilnya`,
          subtitle: `Lengkapi hasil kunjungan rumah untuk ${names}${extra}.`,
          badgeText: `${incompleteHomeVisits.length} Home Visit`,
          action: {
            label: 'Lengkapi Home Visit ➔',
            type: 'NAVIGATE',
            target: '/dashboard?tab=bpbk&subtab=homevisit',
          },
          sourceModule: {
            table: 'HomeVisit',
            entityId: incompleteHomeVisits[0].id,
          },
        });
      }

      // 5. Siswa EWS Kritis Belum Tertangani BK (Deduplicated per siswa_id)
      if (highEwsSnapshots.length > 0) {
        const activeCaseSiswaSet = new Set(activeCases.map((c) => c.siswa_id));
        const unhandledEwsMap = new Map<string, { nama: string; score: number }>();
        for (const snap of highEwsSnapshots) {
          if (activeCaseSiswaSet.has(snap.siswa_id) || unhandledEwsMap.has(snap.siswa_id)) continue;
          unhandledEwsMap.set(snap.siswa_id, {
            nama: snap.Siswa?.nama_siswa || 'Siswa',
            score: Math.round(snap.risk_score || 0),
          });
        }
        const unhandledEws = Array.from(unhandledEwsMap.values());
        if (unhandledEws.length > 0) {
          const names = unhandledEws
            .slice(0, 2)
            .map((s) => `${s.nama} (${s.score}/100)`)
            .join(', ');
          const extra = unhandledEws.length > 2 ? ` +${unhandledEws.length - 2} lainnya` : '';
          actions.push({
            id: `bpbk_ews_unhandled_${tenantId}`,
            division: 'BPBK',
            urgency: 'UPCOMING',
            title: `${unhandledEws.length} Siswa EWS Kritis Belum Tertangani BK`,
            subtitle: `Siswa berisiko tinggi tanpa kasus BK aktif: ${names}${extra}. Tinjau di Analitik Kondisi Siswa.`,
            badgeText: `${unhandledEws.length} EWS Kritis`,
            action: {
              label: 'Tinjau Radar EWS ➔',
              type: 'NAVIGATE',
              target: '/dashboard?tab=bpbk&subtab=analitik',
            },
            sourceModule: {
              table: 'EwsSnapshot',
              entityId: tenantId,
            },
          });
        }
      }

      return actions;
    } catch (err) {
      console.error('[ActionHub] Error detectBpbkTasks:', err);
      return [];
    }
  }
}

export const dashboardActionHubService = new DashboardActionHubService();
