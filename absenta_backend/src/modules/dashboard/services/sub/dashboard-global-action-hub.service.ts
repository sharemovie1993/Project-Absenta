// @ts-nocheck
import { prisma } from '@/utils/prisma';
import {
  dashboardActionHubService,
  type UnifiedActionItem,
} from './dashboard-action-hub.service';

export type GlobalActionRoleKey = string;
export type GlobalActionUrgency = 'CRITICAL' | 'WARNING' | 'INFO';

export interface GlobalActionPic {
  name: string;
  unit?: string | null;
  phone?: string | null;
  userId?: string | null;
  extraCount?: number;
}

export interface GlobalActionTaskItem {
  id: string;
  roleKey: GlobalActionRoleKey;
  roleLabel: string;
  urgency: GlobalActionUrgency;
  title: string;
  subtitle: string;
  count: number;
  countLabel: string;
  pic?: GlobalActionPic | null;
  progress?: {
    current: number;
    total: number;
    percent: number;
    label: string;
    variant?: 'rose' | 'amber' | 'indigo' | 'emerald';
  };
  targetPath: string;
  actionLabel: string;
  waMessage?: string;
  source: 'SSOT_ACTION_HUB' | 'GLOBAL_QUEUE';
}

export interface GlobalActionDivisionSummary {
  roleKey: GlobalActionRoleKey;
  roleLabel: string;
  order: number;
  totalTasks: number;
  totalPendingCount: number;
  criticalCount: number;
  warningCount: number;
}

export interface GlobalActionHubResult {
  summary: {
    totalTasks: number;
    totalPendingItems: number;
    criticalCount: number;
    warningCount: number;
    infoCount: number;
    divisionsAffected: number;
    scannedUsersCount: number;
    generatedAt: string;
  };
  divisions: GlobalActionDivisionSummary[];
  tasks: GlobalActionTaskItem[];
}

interface GlobalCacheEntry {
  data: GlobalActionHubResult;
  expiresAt: number;
}

const globalActionHubCache = new Map<string, GlobalCacheEntry>();
const inFlightScans = new Map<string, Promise<GlobalActionHubResult>>();
const GLOBAL_CACHE_TTL_MS = 2 * 60 * 1000; // 2 menit in-memory TTL
const SCAN_CONCURRENCY = 10;

export function clearGlobalActionHubCache(tenantId?: string): void {
  if (!tenantId) {
    globalActionHubCache.clear();
    return;
  }
  globalActionHubCache.delete(tenantId);
}

const ROLE_LABEL_MAP: Record<string, { label: string; order: number }> = {
  KAPROG: { label: 'Kaprog / Jurusan', order: 1 },
  WALIKELAS: { label: 'Wali Kelas', order: 2 },
  GURU: { label: 'Guru Mapel', order: 3 },
  KURIKULUM: { label: 'Kurikulum', order: 4 },
  HUBIN: { label: 'Hubin / PKL', order: 5 },
  PEMBIMBING_PKL: { label: 'Pembimbing PKL', order: 6 },
  PENGUJI_PKL: { label: 'Penguji Sidang PKL', order: 7 },
  PENGAWAS_CBT: { label: 'Pengawas CBT', order: 8 },
  PIKET: { label: 'Guru Piket', order: 9 },
  UPACARA: { label: 'Petugas Upacara', order: 10 },
  TU: { label: 'Tata Usaha', order: 11 },
  SARPRAS: { label: 'Sarpras', order: 12 },
  PEMINJAM_SARPRAS: { label: 'Peminjam Sarpras', order: 13 },
  KESISWAAN: { label: 'Kesiswaan & Aspirasi', order: 14 },
  LAINNYA: { label: 'Tugas Lainnya', order: 99 },
};

function resolveRoleMeta(roleKey: string, fallbackLabel?: string, fallbackOrder?: number): { label: string; order: number } {
  const normalized = String(roleKey || 'LAINNYA').toUpperCase();
  if (ROLE_LABEL_MAP[normalized]) return ROLE_LABEL_MAP[normalized];
  const cleanLabel = (fallbackLabel || normalized).replace(/^Sebagai\s+/i, '').trim() || normalized;
  return { label: cleanLabel, order: fallbackOrder ?? 50 };
}

function mapActionUrgency(urgency?: string): GlobalActionUrgency {
  if (urgency === 'CRITICAL') return 'CRITICAL';
  if (urgency === 'TODAY') return 'WARNING';
  return 'INFO';
}

function sanitizePhoneForWa(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 9) return null;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return `62${digits}`;
}

function resolveTargetPath(item: UnifiedActionItem): string {
  const target = item.action?.target || '';
  if (target.startsWith('/')) return target;
  switch (item.roleGroup?.key || item.division) {
    case 'KAPROG':
      return '/dashboard?tab=kaprog';
    case 'WALIKELAS':
      return '/dashboard?tab=kesiswaan';
    case 'HUBIN':
    case 'PEMBIMBING_PKL':
    case 'PENGUJI_PKL':
      return '/dashboard?tab=hubin';
    case 'KURIKULUM':
      return '/dashboard?tab=kurikulum';
    case 'SARPRAS':
    case 'PEMINJAM_SARPRAS':
      return '/dashboard?tab=sarpras';
    case 'TU':
      return '/dashboard?tab=kepegawaian';
    case 'KESISWAAN':
      return '/dashboard?tab=kesiswaan';
    default:
      return '/dashboard?tab=kurikulum';
  }
}

export class DashboardGlobalActionHubService {
  async getGlobalActionHub(tenantId: string, forceRefresh = false): Promise<GlobalActionHubResult> {
    const now = Date.now();
    const cached = globalActionHubCache.get(tenantId);
    if (!forceRefresh && cached && cached.expiresAt > now) {
      return cached.data;
    }

    const existingPromise = inFlightScans.get(tenantId);
    if (existingPromise) {
      return existingPromise;
    }

    const scanPromise = this.executeFullSsotScan(tenantId)
      .then((data) => {
        globalActionHubCache.set(tenantId, {
          data,
          expiresAt: Date.now() + GLOBAL_CACHE_TTL_MS,
        });
        return data;
      })
      .finally(() => {
        inFlightScans.delete(tenantId);
      });

    inFlightScans.set(tenantId, scanPromise);
    return scanPromise;
  }

  private async executeFullSsotScan(tenantId: string): Promise<GlobalActionHubResult> {
    // 1. Ambil semua akun PTK & pejabat struktural aktif (non-SISWA, non-ORTU)
    const staffUsers = await prisma.user.findMany({
      where: {
        tenant_id: tenantId,
        status: 'ACTIVE',
        Role: {
          name: { notIn: ['SISWA', 'ORTU', 'ORANG_TUA', 'PARENT', 'SUPERADMIN'] },
        },
      },
      select: {
        id: true,
        full_name: true,
        no_hp: true,
        Guru: {
          select: {
            id: true,
            nama_guru: true,
            no_hp: true,
          },
        },
      },
    });

    // 2. Jalankan TRUE SSOT fan-out ke dashboardActionHubService.getMyActionHub secara batch paralel
    //    + jalankan detektor antrean global non-personal (Surat TU, Sarpras, Saran, Izin, Perangkat Pending) secara paralel
    const [ssotTasks, globalQueueTasks] = await Promise.all([
      this.scanAllUsersViaSsotActionHub(tenantId, staffUsers),
      this.detectGlobalNonPersonalQueues(tenantId),
    ]);

    const allTasks: GlobalActionTaskItem[] = [...ssotTasks, ...globalQueueTasks];

    // 3. Urutkan: CRITICAL > WARNING > INFO, lalu urutan role, lalu count terbesar
    const urgencyRank: Record<GlobalActionUrgency, number> = {
      CRITICAL: 1,
      WARNING: 2,
      INFO: 3,
    };
    allTasks.sort((a, b) => {
      const uDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency];
      if (uDiff !== 0) return uDiff;
      const aOrder = resolveRoleMeta(a.roleKey, a.roleLabel).order;
      const bOrder = resolveRoleMeta(b.roleKey, b.roleLabel).order;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return b.count - a.count;
    });

    // 4. Bangun ringkasan divisi secara DINAMIS (otomatis mencakup role baru apa pun dari Action Hub!)
    const divisionMap = new Map<string, GlobalActionDivisionSummary>();
    // Seed divisi inti agar selalu muncul meski 0 (menunjukkan status "✓ beres")
    const coreRoleKeys = ['KAPROG', 'WALIKELAS', 'GURU', 'KURIKULUM', 'HUBIN', 'TU', 'SARPRAS', 'KESISWAAN'];
    for (const rk of coreRoleKeys) {
      const meta = resolveRoleMeta(rk);
      divisionMap.set(rk, {
        roleKey: rk,
        roleLabel: meta.label,
        order: meta.order,
        totalTasks: 0,
        totalPendingCount: 0,
        criticalCount: 0,
        warningCount: 0,
      });
    }

    for (const task of allTasks) {
      if (!divisionMap.has(task.roleKey)) {
        const meta = resolveRoleMeta(task.roleKey, task.roleLabel);
        divisionMap.set(task.roleKey, {
          roleKey: task.roleKey,
          roleLabel: meta.label,
          order: meta.order,
          totalTasks: 0,
          totalPendingCount: 0,
          criticalCount: 0,
          warningCount: 0,
        });
      }
      const div = divisionMap.get(task.roleKey)!;
      div.totalTasks += 1;
      div.totalPendingCount += task.count;
      if (task.urgency === 'CRITICAL') div.criticalCount += 1;
      if (task.urgency === 'WARNING') div.warningCount += 1;
    }

    const divisions = Array.from(divisionMap.values()).sort((a, b) => a.order - b.order);

    return {
      summary: {
        totalTasks: allTasks.length,
        totalPendingItems: allTasks.reduce((acc, t) => acc + t.count, 0),
        criticalCount: allTasks.filter((t) => t.urgency === 'CRITICAL').length,
        warningCount: allTasks.filter((t) => t.urgency === 'WARNING').length,
        infoCount: allTasks.filter((t) => t.urgency === 'INFO').length,
        divisionsAffected: divisions.filter((d) => d.totalTasks > 0).length,
        scannedUsersCount: staffUsers.length,
        generatedAt: new Date().toISOString(),
      },
      divisions,
      tasks: allTasks,
    };
  }

  /**
   * TRUE SSOT FAN-OUT:
   * Memanggil langsung `dashboardActionHubService.getMyActionHub(tenantId, user.id)`
   * dengan concurrency terbatas (10 paralel) + deduplikasi cerdas per (roleKey, task.id).
   */
  private async scanAllUsersViaSsotActionHub(
    tenantId: string,
    users: Array<{ id: string; full_name: string; no_hp: string | null; Guru: { id: string; nama_guru: string; no_hp: string | null } | null }>
  ): Promise<GlobalActionTaskItem[]> {
    const dedupMap = new Map<
      string,
      {
        item: UnifiedActionItem;
        roleKey: string;
        roleLabel: string;
        pics: Array<{ name: string; phone: string | null; userId: string }>;
      }
    >();

    for (let i = 0; i < users.length; i += SCAN_CONCURRENCY) {
      const batch = users.slice(i, i + SCAN_CONCURRENCY);
      const batchResults = await Promise.allSettled(
        batch.map(async (u) => {
          const res = await dashboardActionHubService.getMyActionHub(tenantId, u.id);
          return { user: u, actions: res?.actions || [] };
        })
      );

      for (const r of batchResults) {
        if (r.status !== 'fulfilled') continue;
        const { user, actions } = r.value;
        const picName = user.Guru?.nama_guru || user.full_name || 'PTK';
        const picPhone = sanitizePhoneForWa(user.Guru?.no_hp || user.no_hp);

        for (const action of actions) {
          const roleKey = String(action.roleGroup?.key || action.division || 'LAINNYA').toUpperCase();
          const meta = resolveRoleMeta(roleKey, action.roleGroup?.label, action.roleGroup?.order);
          // Deduplikasi: jika task.id identik muncul di banyak user (misal tugas tim Kurikulum / Hubin), gabungkan PIC-nya
          const dedupKey = `${roleKey}::${action.id}`;
          const existing = dedupMap.get(dedupKey);
          if (existing) {
            if (!existing.pics.some((p) => p.userId === user.id)) {
              existing.pics.push({ name: picName, phone: picPhone, userId: user.id });
            }
          } else {
            dedupMap.set(dedupKey, {
              item: action,
              roleKey,
              roleLabel: meta.label,
              pics: [{ name: picName, phone: picPhone, userId: user.id }],
            });
          }
        }
      }
    }

    const result: GlobalActionTaskItem[] = [];
    for (const [dedupKey, entry] of dedupMap.entries()) {
      const { item, roleKey, roleLabel, pics } = entry;
      const primaryPic = pics[0];
      const extraCount = pics.length > 1 ? pics.length - 1 : 0;
      const pendingCount =
        item.progress && item.progress.total > item.progress.current
          ? item.progress.total - item.progress.current
          : 1;

      result.push({
        id: `ssot_${dedupKey}`,
        roleKey,
        roleLabel,
        urgency: mapActionUrgency(item.urgency),
        title: item.title,
        subtitle: item.subtitle,
        count: pendingCount,
        countLabel: item.badgeText || `${pendingCount} Tugas`,
        pic: primaryPic
          ? {
              name: primaryPic.name,
              unit: roleLabel,
              phone: primaryPic.phone,
              userId: primaryPic.userId,
              extraCount,
            }
          : null,
        progress: item.progress,
        targetPath: resolveTargetPath(item),
        actionLabel: item.action?.label || 'Buka Modul',
        waMessage: primaryPic
          ? `Assalamu'alaikum ${primaryPic.name}, pengingat ramah dari Admin Sekolah terkait tugas di Absenta (${roleLabel}): "${item.title}" — ${item.subtitle}. Mohon tindak lanjutnya ya. Terima kasih.`
          : undefined,
        source: 'SSOT_ACTION_HUB',
      });
    }

    return result;
  }

  /**
   * Antrean operasional lintas unit yang belum memiliki detektor personal di getMyActionHub:
   * - Kurikulum: Perangkat Ajar PENDING/SUBMITTED, Izin Guru PENDING
   * - Wali Kelas: Permohonan Izin Siswa PENDING, Rombel aktif tanpa Wali Kelas
   * - TU: Surat Masuk BARU / DISPOSISI / PROSES
   * - Sarpras: Peminjaman PENDING / OVERDUE, Perbaikan PROSES
   * - Kesiswaan: Kotak Saran BARU
   */
  private async detectGlobalNonPersonalQueues(tenantId: string): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const now = new Date();

    const results = await Promise.allSettled([
      // 1. Kurikulum: Perangkat Ajar menunggu verifikasi & Izin Guru Pending
      Promise.all([
        prisma.perangkatAjar.count({ where: { tenant_id: tenantId, status: { in: ['PENDING', 'SUBMITTED'] } } }),
        prisma.permohonanIzinGuru.count({ where: { tenant_id: tenantId, status: 'PENDING' } }),
      ]).then(([pendingPerangkat, pendingIzinGuru]) => {
        const items: GlobalActionTaskItem[] = [];
        if (pendingIzinGuru > 0) {
          items.push({
            id: 'queue_kurikulum_izin_guru',
            roleKey: 'KURIKULUM',
            roleLabel: ROLE_LABEL_MAP.KURIKULUM.label,
            urgency: 'CRITICAL',
            title: 'Permohonan Izin Guru & Penugasan Inval',
            subtitle: `${pendingIzinGuru} pengajuan izin/cuti guru menunggu persetujuan dan penetapan guru pengganti (Inval).`,
            count: pendingIzinGuru,
            countLabel: `${pendingIzinGuru} Pengajuan`,
            pic: { name: 'Wakasek Kurikulum / Piket', unit: 'Manajemen KBM' },
            targetPath: '/dashboard?tab=kurikulum',
            actionLabel: 'Proses Izin',
            source: 'GLOBAL_QUEUE',
          });
        }
        if (pendingPerangkat > 0) {
          items.push({
            id: 'queue_kurikulum_perangkat_pending',
            roleKey: 'KURIKULUM',
            roleLabel: ROLE_LABEL_MAP.KURIKULUM.label,
            urgency: 'WARNING',
            title: 'Perangkat Ajar Menunggu Verifikasi',
            subtitle: `${pendingPerangkat} dokumen perangkat ajar guru menunggu pemeriksaan dan validasi Tim Kurikulum.`,
            count: pendingPerangkat,
            countLabel: `${pendingPerangkat} Dokumen`,
            pic: { name: 'Tim Kurikulum', unit: 'Supervisi & Perangkat' },
            targetPath: '/dashboard?tab=kurikulum',
            actionLabel: 'Verifikasi',
            source: 'GLOBAL_QUEUE',
          });
        }
        return items;
      }),

      // 2. Wali Kelas: Permohonan Izin Siswa PENDING & Rombel tanpa Wali Kelas
      Promise.all([
        prisma.permohonanIzinSiswa.count({ where: { tenant_id: tenantId, status: 'PENDING' } }),
        prisma.kelas.findMany({ where: { tenant_id: tenantId, is_active: true }, select: { id: true, nama_kelas: true } }),
        prisma.organizationalAssignment.findMany({
          where: {
            tenant_id: tenantId,
            is_active: true,
            kelas_id: { not: null },
            Position: { code: { in: ['WALIKELAS', 'WALI_KELAS'] } },
          },
          select: { kelas_id: true },
        }),
      ]).then(([pendingIzinSiswa, activeClasses, walasAssigns]) => {
        const items: GlobalActionTaskItem[] = [];
        if (pendingIzinSiswa > 0) {
          items.push({
            id: 'queue_walas_izin_siswa',
            roleKey: 'WALIKELAS',
            roleLabel: ROLE_LABEL_MAP.WALIKELAS.label,
            urgency: 'CRITICAL',
            title: 'Permohonan Izin Siswa Menunggu Persetujuan',
            subtitle: `${pendingIzinSiswa} pengajuan izin/sakit siswa belum diproses oleh Wali Kelas.`,
            count: pendingIzinSiswa,
            countLabel: `${pendingIzinSiswa} Izin`,
            pic: { name: 'Wali Kelas Terkait', unit: 'Persetujuan Izin' },
            targetPath: '/dashboard?tab=kesiswaan',
            actionLabel: 'Cek Izin',
            source: 'GLOBAL_QUEUE',
          });
        }
        const assignedSet = new Set(walasAssigns.map((w) => w.kelas_id).filter(Boolean));
        const unassigned = activeClasses.filter((c) => !assignedSet.has(c.id));
        if (unassigned.length > 0) {
          const sample = unassigned.slice(0, 4).map((c) => c.nama_kelas).join(', ');
          items.push({
            id: 'queue_walas_unassigned_classes',
            roleKey: 'WALIKELAS',
            roleLabel: ROLE_LABEL_MAP.WALIKELAS.label,
            urgency: 'CRITICAL',
            title: 'Rombel Aktif Belum Memiliki Wali Kelas',
            subtitle: `${unassigned.length} kelas (${sample}${unassigned.length > 4 ? ', dll.' : ''}) belum ditetapkan Wali Kelasnya.`,
            count: unassigned.length,
            countLabel: `${unassigned.length} Kelas`,
            pic: { name: 'Admin / Kurikulum', unit: 'Pemetaan Rombel' },
            targetPath: '/dashboard?tab=admin&subtab=kelas',
            actionLabel: 'Atur Kelas',
            source: 'GLOBAL_QUEUE',
          });
        }
        return items;
      }),

      // 3. Tata Usaha: Surat Masuk BARU & PROSES
      Promise.all([
        prisma.suratMasuk.count({ where: { tenant_id: tenantId, status: 'BARU' } }),
        prisma.suratMasuk.count({ where: { tenant_id: tenantId, status: { in: ['DISPOSISI', 'PROSES'] } } }),
      ]).then(([suratBaru, suratProses]) => {
        const items: GlobalActionTaskItem[] = [];
        if (suratBaru > 0) {
          items.push({
            id: 'queue_tu_surat_baru',
            roleKey: 'TU',
            roleLabel: ROLE_LABEL_MAP.TU.label,
            urgency: 'WARNING',
            title: 'Surat Masuk Belum Didisposisi',
            subtitle: `${suratBaru} surat masuk baru menunggu pencatatan disposisi Tata Usaha & Kepala Sekolah.`,
            count: suratBaru,
            countLabel: `${suratBaru} Surat`,
            pic: { name: 'Staf Persuratan TU', unit: 'Tata Usaha' },
            targetPath: '/dashboard?tab=kepegawaian',
            actionLabel: 'Buka Persuratan',
            source: 'GLOBAL_QUEUE',
          });
        }
        if (suratProses > 0) {
          items.push({
            id: 'queue_tu_surat_proses',
            roleKey: 'TU',
            roleLabel: ROLE_LABEL_MAP.TU.label,
            urgency: 'INFO',
            title: 'Surat Masuk Dalam Tindak Lanjut',
            subtitle: `${suratProses} surat masuk sedang berstatus disposisi/proses dan belum ditandai selesai.`,
            count: suratProses,
            countLabel: `${suratProses} Surat`,
            pic: { name: 'Unit Tata Usaha', unit: 'Tata Usaha' },
            targetPath: '/dashboard?tab=kepegawaian',
            actionLabel: 'Pantau Surat',
            source: 'GLOBAL_QUEUE',
          });
        }
        return items;
      }),

      // 4. Sarpras: Loan PENDING / OVERDUE & Repair PROSES
      Promise.all([
        prisma.sarprasLoan.count({ where: { tenant_id: tenantId, status: 'PENDING' } }),
        prisma.sarprasLoan.count({
          where: {
            tenant_id: tenantId,
            OR: [
              { status: 'OVERDUE' },
              { status: { in: ['APPROVED', 'ACTIVE'] }, tanggal_kembali_plan: { lt: now } },
            ],
          },
        }),
        prisma.sarprasAssetRepair.count({ where: { tenant_id: tenantId, status: 'PROSES' } }),
      ]).then(([pendingLoans, overdueLoans, activeRepairs]) => {
        const items: GlobalActionTaskItem[] = [];
        if (overdueLoans > 0) {
          items.push({
            id: 'queue_sarpras_loan_overdue',
            roleKey: 'SARPRAS',
            roleLabel: ROLE_LABEL_MAP.SARPRAS.label,
            urgency: 'CRITICAL',
            title: 'Peminjaman Aset Melewati Batas Kembali',
            subtitle: `${overdueLoans} transaksi peminjaman barang/aset sekolah sudah melewati tenggat pengembalian.`,
            count: overdueLoans,
            countLabel: `${overdueLoans} Aset`,
            pic: { name: 'Wakasek / Staf Sarpras', unit: 'Peminjaman Aset' },
            targetPath: '/dashboard?tab=sarpras',
            actionLabel: 'Tindak Lanjuti',
            source: 'GLOBAL_QUEUE',
          });
        }
        if (pendingLoans > 0) {
          items.push({
            id: 'queue_sarpras_loan_pending',
            roleKey: 'SARPRAS',
            roleLabel: ROLE_LABEL_MAP.SARPRAS.label,
            urgency: 'WARNING',
            title: 'Permohonan Peminjaman Aset Pending',
            subtitle: `${pendingLoans} pengajuan peminjaman sarana/prasarana menunggu persetujuan Sarpras.`,
            count: pendingLoans,
            countLabel: `${pendingLoans} Pengajuan`,
            pic: { name: 'Tim Sarpras / Toolman', unit: 'Sarpras' },
            targetPath: '/dashboard?tab=sarpras',
            actionLabel: 'Setujui',
            source: 'GLOBAL_QUEUE',
          });
        }
        if (activeRepairs > 0) {
          items.push({
            id: 'queue_sarpras_repairs',
            roleKey: 'SARPRAS',
            roleLabel: ROLE_LABEL_MAP.SARPRAS.label,
            urgency: 'INFO',
            title: 'Perbaikan Aset Sedang Berjalan',
            subtitle: `${activeRepairs} tiket perbaikan fasilitas/inventaris masih berstatus PROSES.`,
            count: activeRepairs,
            countLabel: `${activeRepairs} Tiket`,
            pic: { name: 'Tim Sarpras', unit: 'Pemeliharaan' },
            targetPath: '/dashboard?tab=sarpras',
            actionLabel: 'Cek Perbaikan',
            source: 'GLOBAL_QUEUE',
          });
        }
        return items;
      }),

      // 5. Kesiswaan & Aspirasi: Kotak Saran BARU
      prisma.saranMasuk.count({ where: { tenant_id: tenantId, status: 'BARU' } }).then((newSaranCount) => {
        if (newSaranCount <= 0) return [];
        return [
          {
            id: 'queue_kesiswaan_saran_baru',
            roleKey: 'KESISWAAN',
            roleLabel: ROLE_LABEL_MAP.KESISWAAN.label,
            urgency: 'WARNING' as GlobalActionUrgency,
            title: 'Kotak Saran & Aspirasi Baru Belum Ditelaah',
            subtitle: `${newSaranCount} masukan/laporan baru dari warga sekolah menunggu telaah & tanggapan.`,
            count: newSaranCount,
            countLabel: `${newSaranCount} Tiket`,
            pic: { name: 'Tim Manajemen / Kesiswaan', unit: 'Kotak Saran' },
            targetPath: '/dashboard?tab=informasi_umum&subtab=kotak_saran',
            actionLabel: 'Buka Saran',
            source: 'GLOBAL_QUEUE' as const,
          },
        ];
      }),
    ]);

    for (const r of results) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        tasks.push(...r.value);
      }
    }

    return tasks;
  }
}

export const dashboardGlobalActionHubService = new DashboardGlobalActionHubService();
