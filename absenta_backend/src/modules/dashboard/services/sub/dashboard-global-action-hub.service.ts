// @ts-nocheck
import { prisma } from '@/utils/prisma';
import { DashboardCommonHelper } from './dashboard-common.helper';

export type GlobalActionRoleKey =
  | 'KAPROG'
  | 'WALIKELAS'
  | 'GURU'
  | 'KURIKULUM'
  | 'HUBIN'
  | 'TU'
  | 'SARPRAS'
  | 'KESISWAAN';

export type GlobalActionUrgency = 'CRITICAL' | 'WARNING' | 'INFO';

export interface GlobalActionPic {
  name: string;
  unit?: string | null;
  phone?: string | null;
  userId?: string | null;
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
  targetPath: string;
  actionLabel: string;
  waMessage?: string;
}

export interface GlobalActionDivisionSummary {
  roleKey: GlobalActionRoleKey;
  roleLabel: string;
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
const GLOBAL_CACHE_TTL_MS = 30 * 1000; // 30 detik

export function clearGlobalActionHubCache(tenantId?: string): void {
  if (!tenantId) {
    globalActionHubCache.clear();
    return;
  }
  globalActionHubCache.delete(tenantId);
}

const ROLE_META: Record<GlobalActionRoleKey, { label: string; order: number }> = {
  KAPROG: { label: 'Kaprog / Jurusan', order: 1 },
  WALIKELAS: { label: 'Wali Kelas', order: 2 },
  GURU: { label: 'Guru Mapel', order: 3 },
  KURIKULUM: { label: 'Kurikulum', order: 4 },
  HUBIN: { label: 'Hubin / PKL', order: 5 },
  TU: { label: 'Tata Usaha', order: 6 },
  SARPRAS: { label: 'Sarpras', order: 7 },
  KESISWAAN: { label: 'Kesiswaan & Aspirasi', order: 8 },
};

function sanitizePhoneForWa(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 9) return null;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return `62${digits}`;
}

export class DashboardGlobalActionHubService {
  private helper = new DashboardCommonHelper();

  async getGlobalActionHub(tenantId: string, forceRefresh = false): Promise<GlobalActionHubResult> {
    const now = Date.now();
    const cached = globalActionHubCache.get(tenantId);
    if (!forceRefresh && cached && cached.expiresAt > now) {
      return cached.data;
    }

    const { startOfDay, endOfDay } = await this.helper.resolveDayRange(tenantId);
    const activeTp = await prisma.tahunPelajaran.findFirst({
      where: { tenant_id: tenantId, is_active: true },
      select: { id: true, tahun: true },
    });

    // Jalankan semua detektor lintas divisi secara paralel (aman dengan Promise.allSettled)
    const results = await Promise.allSettled([
      this.detectKaprogTasks(tenantId, activeTp?.id),
      this.detectWalasTasks(tenantId, activeTp?.id),
      this.detectGuruTasks(tenantId, startOfDay, endOfDay),
      this.detectKurikulumTasks(tenantId),
      this.detectHubinTasks(tenantId),
      this.detectTuTasks(tenantId),
      this.detectSarprasTasks(tenantId),
      this.detectKesiswaanTasks(tenantId),
    ]);

    const allTasks: GlobalActionTaskItem[] = [];
    for (const res of results) {
      if (res.status === 'fulfilled' && Array.isArray(res.value)) {
        allTasks.push(...res.value);
      } else if (res.status === 'rejected') {
        console.warn('[GlobalActionHub] Detector warning:', res.reason?.message || res.reason);
      }
    }

    // Urutkan: CRITICAL > WARNING > INFO, lalu urutan role, lalu count terbanyak
    const urgencyRank: Record<GlobalActionUrgency, number> = {
      CRITICAL: 1,
      WARNING: 2,
      INFO: 3,
    };
    allTasks.sort((a, b) => {
      const uDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency];
      if (uDiff !== 0) return uDiff;
      const rDiff = (ROLE_META[a.roleKey]?.order ?? 99) - (ROLE_META[b.roleKey]?.order ?? 99);
      if (rDiff !== 0) return rDiff;
      return b.count - a.count;
    });

    // Ringkasan per divisi (selalu tampilkan semua 8 divisi agar Control Tower konsisten)
    const divisions: GlobalActionDivisionSummary[] = (Object.keys(ROLE_META) as GlobalActionRoleKey[])
      .sort((a, b) => ROLE_META[a].order - ROLE_META[b].order)
      .map((roleKey) => {
        const items = allTasks.filter((t) => t.roleKey === roleKey);
        return {
          roleKey,
          roleLabel: ROLE_META[roleKey].label,
          totalTasks: items.length,
          totalPendingCount: items.reduce((acc, i) => acc + i.count, 0),
          criticalCount: items.filter((i) => i.urgency === 'CRITICAL').length,
          warningCount: items.filter((i) => i.urgency === 'WARNING').length,
        };
      });

    const data: GlobalActionHubResult = {
      summary: {
        totalTasks: allTasks.length,
        totalPendingItems: allTasks.reduce((acc, t) => acc + t.count, 0),
        criticalCount: allTasks.filter((t) => t.urgency === 'CRITICAL').length,
        warningCount: allTasks.filter((t) => t.urgency === 'WARNING').length,
        infoCount: allTasks.filter((t) => t.urgency === 'INFO').length,
        divisionsAffected: divisions.filter((d) => d.totalTasks > 0).length,
        generatedAt: new Date().toISOString(),
      },
      divisions,
      tasks: allTasks,
    };

    globalActionHubCache.set(tenantId, {
      data,
      expiresAt: now + GLOBAL_CACHE_TTL_MS,
    });

    return data;
  }

  /**
   * 1. KAPROG / JURUSAN:
   * - Jurusan dengan peserta PKL aktif yang belum memiliki nilai DUDI
   * - Jurusan dengan mitra PKL aktif yang belum memiliki deskripsi TP DUDI
   */
  private async detectKaprogTasks(tenantId: string, activeTpId?: string): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const [jurusans, kaprogAssigns, activePkls, tpDudis] = await Promise.all([
      prisma.jurusan.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, nama: true, singkatan: true },
      }),
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          unit_id: { not: null },
          Position: { code: { in: ['KAPROG', 'KAJUR', 'KEPALA_PROGRAM'] } },
        },
        select: {
          unit_id: true,
          user_id: true,
          User: {
            select: {
              full_name: true,
              guru_profile: { select: { nama_guru: true, no_hp: true } },
            },
          },
        },
      }),
      prisma.siswaPkl.findMany({
        where: { tenant_id: tenantId, status: 'AKTIF' },
        select: {
          id: true,
          mitra_id: true,
          hard_kompetensi_teknis: true,
          Siswa: { select: { jurusan_id: true, Kelas: { select: { jurusan_id: true } } } },
        },
      }),
      prisma.settingDeskripsiPkl.findMany({
        where: {
          tenant_id: tenantId,
          ...(activeTpId ? { OR: [{ tahun_pelajaran_id: activeTpId }, { tahun_pelajaran_id: null }] } : {}),
        },
        select: { mitra_id: true, jurusan_id: true },
      }),
    ]);

    const kaprogByJurusan = new Map<string, GlobalActionPic>();
    for (const a of kaprogAssigns) {
      if (!a.unit_id || kaprogByJurusan.has(a.unit_id)) continue;
      const name = a.User?.guru_profile?.nama_guru || a.User?.full_name || 'Kaprog';
      kaprogByJurusan.set(a.unit_id, {
        name,
        phone: sanitizePhoneForWa(a.User?.guru_profile?.no_hp),
        userId: a.user_id,
      });
    }

    const tpDudiSet = new Set<string>();
    for (const tp of tpDudis) {
      tpDudiSet.add(`${tp.mitra_id}:${tp.jurusan_id || 'ALL'}`);
    }

    const ungradedByJurusan = new Map<string, number>();
    const mitraByJurusan = new Map<string, Set<string>>();

    for (const pkl of activePkls) {
      const jurId = pkl.Siswa?.jurusan_id || pkl.Siswa?.Kelas?.jurusan_id;
      if (!jurId) continue;
      if (pkl.hard_kompetensi_teknis === null || pkl.hard_kompetensi_teknis === undefined) {
        ungradedByJurusan.set(jurId, (ungradedByJurusan.get(jurId) || 0) + 1);
      }
      if (pkl.mitra_id) {
        if (!mitraByJurusan.has(jurId)) mitraByJurusan.set(jurId, new Set());
        mitraByJurusan.get(jurId)!.add(pkl.mitra_id);
      }
    }

    for (const jur of jurusans) {
      const jurLabel = jur.singkatan || jur.nama;
      const pic = kaprogByJurusan.get(jur.id);
      const picWithUnit: GlobalActionPic | null = pic
        ? { ...pic, unit: `Kaprog ${jurLabel}` }
        : { name: `Belum ada Kaprog`, unit: `Jurusan ${jurLabel}`, phone: null };

      // 1A. TP DUDI belum diisi
      const mitras = mitraByJurusan.get(jur.id);
      if (mitras && mitras.size > 0) {
        let missingTpCount = 0;
        for (const mId of mitras) {
          if (!tpDudiSet.has(`${mId}:${jur.id}`) && !tpDudiSet.has(`${mId}:ALL`)) {
            missingTpCount++;
          }
        }
        if (missingTpCount > 0) {
          tasks.push({
            id: `global_kaprog_tpdudi_${jur.id}`,
            roleKey: 'KAPROG',
            roleLabel: ROLE_META.KAPROG.label,
            urgency: 'WARNING',
            title: `TP DUDI Belum Lengkap (${jurLabel})`,
            subtitle: `${missingTpCount} mitra DU/DI aktif di jurusan ${jur.nama} belum memiliki deskripsi Tujuan Pembelajaran (TP).`,
            count: missingTpCount,
            countLabel: `${missingTpCount} Mitra`,
            pic: picWithUnit,
            targetPath: '/dashboard?tab=kaprog',
            actionLabel: 'Buka Kaprog',
            waMessage: `Assalamu'alaikum ${pic?.name || 'Bapak/Ibu Kaprog'}, mohon bantuannya melengkapi Deskripsi TP DUDI untuk ${missingTpCount} mitra PKL aktif di jurusan ${jur.nama} melalui Dashboard Kaprog Absenta. Terima kasih.`,
          });
        }
      }

      // 1B. Nilai PKL belum masuk
      const ungraded = ungradedByJurusan.get(jur.id) || 0;
      if (ungraded > 0) {
        tasks.push({
          id: `global_kaprog_nilai_pkl_${jur.id}`,
          roleKey: 'KAPROG',
          roleLabel: ROLE_META.KAPROG.label,
          urgency: ungraded >= 10 ? 'CRITICAL' : 'WARNING',
          title: `Nilai PKL Belum Lengkap (${jurLabel})`,
          subtitle: `${ungraded} peserta PKL aktif di jurusan ${jur.nama} belum memiliki nilai kompetensi DUDI.`,
          count: ungraded,
          countLabel: `${ungraded} Siswa`,
          pic: picWithUnit,
          targetPath: '/dashboard?tab=hubin',
          actionLabel: 'Pantau PKL',
          waMessage: `Assalamu'alaikum ${pic?.name || 'Bapak/Ibu Kaprog'}, terpantau masih ada ${ungraded} peserta PKL jurusan ${jur.nama} yang belum masuk nilai DUDI-nya di Absenta. Mohon tindak lanjutnya bersama pembimbing. Terima kasih.`,
        });
      }
    }

    return tasks;
  }

  /**
   * 2. WALI KELAS:
   * - Permohonan izin siswa berstatus PENDING
   * - Kelas aktif tanpa Wali Kelas atau tanpa Jadwal Piket
   */
  private async detectWalasTasks(tenantId: string, activeTpId?: string): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const [pendingIzins, activeClasses, walasAssigns] = await Promise.all([
      prisma.permohonanIzinSiswa.findMany({
        where: { tenant_id: tenantId, status: 'PENDING' },
        select: {
          id: true,
          Siswa: { select: { kelas_id: true, Kelas: { select: { id: true, nama_kelas: true } } } },
        },
      }),
      prisma.kelas.findMany({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true, nama_kelas: true, jadwal_piket_json: true },
      }),
      prisma.organizationalAssignment.findMany({
        where: {
          tenant_id: tenantId,
          is_active: true,
          kelas_id: { not: null },
          Position: { code: { in: ['WALIKELAS', 'WALI_KELAS'] } },
          ...(activeTpId ? { OR: [{ tahun_pelajaran_id: activeTpId }, { tahun_pelajaran_id: null }] } : {}),
        },
        select: {
          kelas_id: true,
          user_id: true,
          User: {
            select: {
              full_name: true,
              guru_profile: { select: { nama_guru: true, no_hp: true } },
            },
          },
        },
      }),
    ]);

    const walasByKelas = new Map<string, GlobalActionPic>();
    for (const a of walasAssigns) {
      if (!a.kelas_id || walasByKelas.has(a.kelas_id)) continue;
      walasByKelas.set(a.kelas_id, {
        name: a.User?.guru_profile?.nama_guru || a.User?.full_name || 'Wali Kelas',
        phone: sanitizePhoneForWa(a.User?.guru_profile?.no_hp),
        userId: a.user_id,
      });
    }

    // 2A. Izin siswa pending per kelas
    const izinByKelas = new Map<string, { namaKelas: string; count: number }>();
    for (const iz of pendingIzins) {
      const kId = iz.Siswa?.kelas_id || iz.Siswa?.Kelas?.id;
      if (!kId) continue;
      const cur = izinByKelas.get(kId) || { namaKelas: iz.Siswa?.Kelas?.nama_kelas || 'Kelas', count: 0 };
      cur.count += 1;
      izinByKelas.set(kId, cur);
    }

    for (const [kId, info] of izinByKelas.entries()) {
      const pic = walasByKelas.get(kId);
      tasks.push({
        id: `global_walas_izin_${kId}`,
        roleKey: 'WALIKELAS',
        roleLabel: ROLE_META.WALIKELAS.label,
        urgency: 'CRITICAL',
        title: `Izin Siswa Menunggu Persetujuan (${info.namaKelas})`,
        subtitle: `${info.count} permohonan izin/sakit siswa kelas ${info.namaKelas} belum diproses Wali Kelas.`,
        count: info.count,
        countLabel: `${info.count} Izin`,
        pic: pic ? { ...pic, unit: `Walas ${info.namaKelas}` } : { name: 'Belum ada Walas', unit: info.namaKelas },
        targetPath: '/dashboard?tab=kesiswaan',
        actionLabel: 'Cek Izin',
        waMessage: `Assalamu'alaikum ${pic?.name || 'Bapak/Ibu Wali Kelas'}, ada ${info.count} permohonan izin siswa kelas ${info.namaKelas} yang menunggu persetujuan di Absenta. Mohon dapat segera diproses. Terima kasih.`,
      });
    }

    // 2B. Rombel aktif tanpa Wali Kelas
    const classesWithoutWalas = activeClasses.filter((c) => !walasByKelas.has(c.id));
    if (classesWithoutWalas.length > 0) {
      const sampleNames = classesWithoutWalas.slice(0, 4).map((c) => c.nama_kelas).join(', ');
      tasks.push({
        id: 'global_walas_unassigned_classes',
        roleKey: 'WALIKELAS',
        roleLabel: ROLE_META.WALIKELAS.label,
        urgency: 'CRITICAL',
        title: 'Rombel Aktif Belum Memiliki Wali Kelas',
        subtitle: `${classesWithoutWalas.length} kelas (${sampleNames}${classesWithoutWalas.length > 4 ? ', dll.' : ''}) belum ditetapkan Wali Kelasnya.`,
        count: classesWithoutWalas.length,
        countLabel: `${classesWithoutWalas.length} Kelas`,
        pic: { name: 'Admin / Kurikulum', unit: 'Pemetaan Rombel' },
        targetPath: '/dashboard?tab=admin&subtab=kelas',
        actionLabel: 'Atur Kelas',
      });
    }

    // 2C. Kelas belum atur jadwal piket
    const classesNoPiket = activeClasses.filter((c) => !c.jadwal_piket_json);
    if (classesNoPiket.length > 0) {
      tasks.push({
        id: 'global_walas_no_piket',
        roleKey: 'WALIKELAS',
        roleLabel: ROLE_META.WALIKELAS.label,
        urgency: 'INFO',
        title: 'Jadwal Piket Kelas Belum Dilengkapi',
        subtitle: `${classesNoPiket.length} dari ${activeClasses.length} rombel aktif belum mengisi daftar jadwal piket harian.`,
        count: classesNoPiket.length,
        countLabel: `${classesNoPiket.length} Kelas`,
        pic: { name: 'Para Wali Kelas', unit: 'Administrasi Kelas' },
        targetPath: '/dashboard?tab=admin&subtab=kelas',
        actionLabel: 'Lihat Kelas',
      });
    }

    return tasks;
  }

  /**
   * 3. GURU MAPEL:
   * - Sesi KBM hari ini belum diisi Jurnal KBM
   * - Perangkat Ajar berstatus REJECTED yang perlu direvisi
   */
  private async detectGuruTasks(tenantId: string, startOfDay: Date, endOfDay: Date): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const [sesiWithoutJournal, rejectedPerangkat] = await Promise.all([
      prisma.sesiAbsensi.findMany({
        where: {
          tenant_id: tenantId,
          jenis_kegiatan: 'KBM',
          tanggal: { gte: startOfDay, lte: endOfDay },
          JurnalKbm: null,
          guru_id: { not: null },
        },
        select: {
          id: true,
          guru_id: true,
          Guru: { select: { nama_guru: true, no_hp: true, user_id: true } },
        },
      }),
      prisma.perangkatAjar.findMany({
        where: { tenant_id: tenantId, status: 'REJECTED' },
        select: {
          id: true,
          guru_id: true,
          Guru: { select: { nama_guru: true, no_hp: true, user_id: true } },
        },
      }),
    ]);

    // 3A. Utang Jurnal KBM Hari Ini per Guru (top 8 agar padat & actionable)
    const journalByGuru = new Map<string, { name: string; phone: string | null; userId: string | null; count: number }>();
    for (const s of sesiWithoutJournal) {
      if (!s.guru_id) continue;
      const cur = journalByGuru.get(s.guru_id) || {
        name: s.Guru?.nama_guru || 'Guru',
        phone: sanitizePhoneForWa(s.Guru?.no_hp),
        userId: s.Guru?.user_id || null,
        count: 0,
      };
      cur.count += 1;
      journalByGuru.set(s.guru_id, cur);
    }

    const sortedJournalDebt = Array.from(journalByGuru.entries()).sort((a, b) => b[1].count - a[1].count);
    for (const [gId, info] of sortedJournalDebt.slice(0, 8)) {
      tasks.push({
        id: `global_guru_jurnal_${gId}`,
        roleKey: 'GURU',
        roleLabel: ROLE_META.GURU.label,
        urgency: 'WARNING',
        title: `Jurnal KBM Hari Ini Belum Diisi`,
        subtitle: `${info.name} memiliki ${info.count} sesi KBM hari ini yang belum dilengkapi catatan jurnal mengajar.`,
        count: info.count,
        countLabel: `${info.count} Sesi`,
        pic: { name: info.name, unit: 'Guru Mapel', phone: info.phone, userId: info.userId },
        targetPath: '/dashboard?tab=kurikulum',
        actionLabel: 'Pantau Jurnal',
        waMessage: `Assalamu'alaikum ${info.name}, pengingat ramah: terdapat ${info.count} sesi KBM hari ini yang belum diisi Jurnal KBM-nya di Absenta. Mohon dilengkapi ya. Terima kasih.`,
      });
    }
    if (sortedJournalDebt.length > 8) {
      const restCount = sortedJournalDebt.slice(8).reduce((a, [, v]) => a + v.count, 0);
      tasks.push({
        id: 'global_guru_jurnal_others',
        roleKey: 'GURU',
        roleLabel: ROLE_META.GURU.label,
        urgency: 'INFO',
        title: `Jurnal KBM Belum Diisi (${sortedJournalDebt.length - 8} Guru Lainnya)`,
        subtitle: `Total ${restCount} sesi KBM dari ${sortedJournalDebt.length - 8} guru lainnya belum dilengkapi jurnal hari ini.`,
        count: restCount,
        countLabel: `${restCount} Sesi`,
        pic: { name: `${sortedJournalDebt.length - 8} Guru Mapel`, unit: 'KBM Harian' },
        targetPath: '/dashboard?tab=kurikulum',
        actionLabel: 'Lihat Rekap',
      });
    }

    // 3B. Perangkat Ajar ditolak / butuh revisi
    if (rejectedPerangkat.length > 0) {
      const uniqueTeachers = new Set(rejectedPerangkat.map((p) => p.guru_id)).size;
      tasks.push({
        id: 'global_guru_perangkat_rejected',
        roleKey: 'GURU',
        roleLabel: ROLE_META.GURU.label,
        urgency: 'WARNING',
        title: 'Perangkat Ajar Perlu Revisi Guru',
        subtitle: `${rejectedPerangkat.length} dokumen perangkat ajar dari ${uniqueTeachers} guru berstatus dikembalikan/revisi.`,
        count: rejectedPerangkat.length,
        countLabel: `${rejectedPerangkat.length} Dokumen`,
        pic: { name: `${uniqueTeachers} Guru Mapel`, unit: 'Perangkat Ajar' },
        targetPath: '/dashboard?tab=kurikulum',
        actionLabel: 'Buka Kurikulum',
      });
    }

    return tasks;
  }

  /**
   * 4. KURIKULUM:
   * - Perangkat Ajar menunggu review/verifikasi
   * - Permohonan Izin Guru menunggu persetujuan & penugasan Inval
   */
  private async detectKurikulumTasks(tenantId: string): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const [pendingPerangkat, pendingIzinGuru] = await Promise.all([
      prisma.perangkatAjar.count({
        where: { tenant_id: tenantId, status: { in: ['PENDING', 'SUBMITTED'] } },
      }),
      prisma.permohonanIzinGuru.count({
        where: { tenant_id: tenantId, status: 'PENDING' },
      }),
    ]);

    if (pendingIzinGuru > 0) {
      tasks.push({
        id: 'global_kurikulum_izin_guru',
        roleKey: 'KURIKULUM',
        roleLabel: ROLE_META.KURIKULUM.label,
        urgency: 'CRITICAL',
        title: 'Permohonan Izin Guru & Penugasan Inval',
        subtitle: `${pendingIzinGuru} pengajuan izin/cuti guru menunggu persetujuan dan penetapan guru pengganti (Inval).`,
        count: pendingIzinGuru,
        countLabel: `${pendingIzinGuru} Pengajuan`,
        pic: { name: 'Wakasek Kurikulum / Piket', unit: 'Manajemen KBM' },
        targetPath: '/dashboard?tab=kurikulum',
        actionLabel: 'Proses Izin',
      });
    }

    if (pendingPerangkat > 0) {
      tasks.push({
        id: 'global_kurikulum_perangkat_pending',
        roleKey: 'KURIKULUM',
        roleLabel: ROLE_META.KURIKULUM.label,
        urgency: 'WARNING',
        title: 'Perangkat Ajar Menunggu Verifikasi',
        subtitle: `${pendingPerangkat} dokumen perangkat ajar guru menunggu pemeriksaan dan validasi Tim Kurikulum.`,
        count: pendingPerangkat,
        countLabel: `${pendingPerangkat} Dokumen`,
        pic: { name: 'Tim Kurikulum', unit: 'Supervisi & Perangkat' },
        targetPath: '/dashboard?tab=kurikulum',
        actionLabel: 'Verifikasi',
      });
    }

    return tasks;
  }

  /**
   * 5. HUBIN / PKL:
   * - Peserta PKL aktif belum memiliki guru pembimbing
   */
  private async detectHubinTasks(tenantId: string): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const noPembimbingCount = await prisma.siswaPkl.count({
      where: { tenant_id: tenantId, status: 'AKTIF', pembimbing_id: null },
    });

    if (noPembimbingCount > 0) {
      tasks.push({
        id: 'global_hubin_no_pembimbing',
        roleKey: 'HUBIN',
        roleLabel: ROLE_META.HUBIN.label,
        urgency: 'CRITICAL',
        title: 'Peserta PKL Belum Memiliki Pembimbing',
        subtitle: `${noPembimbingCount} siswa PKL berstatus AKTIF belum dipetakan ke guru pembimbing PKL.`,
        count: noPembimbingCount,
        countLabel: `${noPembimbingCount} Siswa`,
        pic: { name: 'Wakasek / Staf Hubin', unit: 'Penempatan PKL' },
        targetPath: '/dashboard?tab=hubin',
        actionLabel: 'Atur Pembimbing',
      });
    }

    return tasks;
  }

  /**
   * 6. TATA USAHA:
   * - Surat masuk berstatus BARU (belum didisposisi)
   * - Surat masuk berstatus DISPOSISI / PROSES
   */
  private async detectTuTasks(tenantId: string): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const [suratBaru, suratProses] = await Promise.all([
      prisma.suratMasuk.count({ where: { tenant_id: tenantId, status: 'BARU' } }),
      prisma.suratMasuk.count({ where: { tenant_id: tenantId, status: { in: ['DISPOSISI', 'PROSES'] } } }),
    ]);

    if (suratBaru > 0) {
      tasks.push({
        id: 'global_tu_surat_baru',
        roleKey: 'TU',
        roleLabel: ROLE_META.TU.label,
        urgency: 'WARNING',
        title: 'Surat Masuk Belum Didisposisi',
        subtitle: `${suratBaru} surat masuk baru menunggu pencatatan disposisi Tata Usaha & Kepala Sekolah.`,
        count: suratBaru,
        countLabel: `${suratBaru} Surat`,
        pic: { name: 'Staf Persuratan TU', unit: 'Tata Usaha' },
        targetPath: '/dashboard?tab=kepegawaian',
        actionLabel: 'Buka Persuratan',
      });
    }

    if (suratProses > 0) {
      tasks.push({
        id: 'global_tu_surat_proses',
        roleKey: 'TU',
        roleLabel: ROLE_META.TU.label,
        urgency: 'INFO',
        title: 'Surat Masuk Dalam Tindak Lanjut',
        subtitle: `${suratProses} surat masuk sedang berstatus disposisi/proses dan belum ditandai selesai.`,
        count: suratProses,
        countLabel: `${suratProses} Surat`,
        pic: { name: 'Unit Tata Usaha', unit: 'Tata Usaha' },
        targetPath: '/dashboard?tab=kepegawaian',
        actionLabel: 'Pantau Surat',
      });
    }

    return tasks;
  }

  /**
   * 7. SARPRAS:
   * - Peminjaman aset PENDING / OVERDUE
   * - Perbaikan aset masih PROSES
   */
  private async detectSarprasTasks(tenantId: string): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const now = new Date();
    const [pendingLoans, overdueLoans, activeRepairs] = await Promise.all([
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
    ]);

    if (overdueLoans > 0) {
      tasks.push({
        id: 'global_sarpras_loan_overdue',
        roleKey: 'SARPRAS',
        roleLabel: ROLE_META.SARPRAS.label,
        urgency: 'CRITICAL',
        title: 'Peminjaman Aset Melewati Batas Kembali',
        subtitle: `${overdueLoans} transaksi peminjaman barang/aset sekolah sudah melewati tenggat pengembalian.`,
        count: overdueLoans,
        countLabel: `${overdueLoans} Aset`,
        pic: { name: 'Wakasek / Staf Sarpras', unit: 'Peminjaman Aset' },
        targetPath: '/dashboard?tab=sarpras',
        actionLabel: 'Tindak Lanjuti',
      });
    }

    if (pendingLoans > 0) {
      tasks.push({
        id: 'global_sarpras_loan_pending',
        roleKey: 'SARPRAS',
        roleLabel: ROLE_META.SARPRAS.label,
        urgency: 'WARNING',
        title: 'Permohonan Peminjaman Aset Pending',
        subtitle: `${pendingLoans} pengajuan peminjaman sarana/prasarana menunggu persetujuan Sarpras.`,
        count: pendingLoans,
        countLabel: `${pendingLoans} Pengajuan`,
        pic: { name: 'Tim Sarpras / Toolman', unit: 'Sarpras' },
        targetPath: '/dashboard?tab=sarpras',
        actionLabel: 'Setujui',
      });
    }

    if (activeRepairs > 0) {
      tasks.push({
        id: 'global_sarpras_repairs',
        roleKey: 'SARPRAS',
        roleLabel: ROLE_META.SARPRAS.label,
        urgency: 'INFO',
        title: 'Perbaikan Aset Sedang Berjalan',
        subtitle: `${activeRepairs} tiket perbaikan fasilitas/inventaris masih berstatus PROSES.`,
        count: activeRepairs,
        countLabel: `${activeRepairs} Tiket`,
        pic: { name: 'Tim Sarpras', unit: 'Pemeliharaan' },
        targetPath: '/dashboard?tab=sarpras',
        actionLabel: 'Cek Perbaikan',
      });
    }

    return tasks;
  }

  /**
   * 8. KESISWAAN & ASPIRASI:
   * - Kotak Saran / Laporan Baru belum ditelaah
   */
  private async detectKesiswaanTasks(tenantId: string): Promise<GlobalActionTaskItem[]> {
    const tasks: GlobalActionTaskItem[] = [];
    const newSaranCount = await prisma.saranMasuk.count({
      where: { tenant_id: tenantId, status: 'BARU' },
    });

    if (newSaranCount > 0) {
      tasks.push({
        id: 'global_kesiswaan_saran_baru',
        roleKey: 'KESISWAAN',
        roleLabel: ROLE_META.KESISWAAN.label,
        urgency: 'WARNING',
        title: 'Kotak Saran & Aspirasi Baru Belum Ditelaah',
        subtitle: `${newSaranCount} masukan/laporan baru dari warga sekolah menunggu telaah & tanggapan.`,
        count: newSaranCount,
        countLabel: `${newSaranCount} Tiket`,
        pic: { name: 'Tim Manajemen / Kesiswaan', unit: 'Kotak Saran' },
        targetPath: '/dashboard?tab=informasi_umum&subtab=kotak_saran',
        actionLabel: 'Buka Saran',
      });
    }

    return tasks;
  }
}

export const dashboardGlobalActionHubService = new DashboardGlobalActionHubService();
