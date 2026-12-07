import { prisma } from '@/utils/prisma';

export type KbmKelompokCategory = 'PRODUKTIF' | 'UMUM' | 'MUATAN_LOKAL';

export interface ActivePeriodeKbmRule {
  id: string;
  nama: string;
  tipe: 'PKL' | 'KBM_BLOK' | 'NON_KBM' | string;
  kelompok_aktif: string | null;
  tanggal_mulai: Date;
  tanggal_selesai: Date;
  target_semua_kelas: boolean;
  target_kelas_ids: string[];
  source?: 'PERIODE_MANUAL' | 'CBT_EVENT';
}

export interface KbmScheduleCandidate {
  kelas_id?: string | null;
  mapel_id?: string | null;
  Kelas?: { id?: string; tingkat?: number | null } | null;
  Mapel?: { id?: string; nama_mapel?: string | null; kelompok_mapel?: string | null } | null;
}

export interface KbmSuspensionCheckResult {
  suspended: boolean;
  tipe?: string;
  periodeNama?: string;
  reason?: string;
}

export interface ExcludedPklNonKbmResult {
  excludeAll: boolean;
  excludedKelasIds: Set<string>;
  pklOnlyKelasIds: Set<string>;
  activePeriodNames: string[];
}

/**
 * Mengambil daftar kelas_id spesifik yang sedang berada pada periode PKL atau NON_KBM aktif
 * pada tanggal target. Aturan global (`target_semua_kelas === true`, misal Classmeeting /
 * Pasca ASAS / Pengolahan Rapor se-sekolah) sengaja diabaikan agar klasemen tidak ikut terhapus.
 */
export async function resolveExcludedPklNonKbmKelas(
  tenantId: string,
  targetDateStr: string
): Promise<ExcludedPklNonKbmResult> {
  const empty: ExcludedPklNonKbmResult = {
    excludeAll: false,
    excludedKelasIds: new Set<string>(),
    pklOnlyKelasIds: new Set<string>(),
    activePeriodNames: [],
  };
  if (!tenantId || !targetDateStr) return empty;

  const cleanDate = targetDateStr.slice(0, 10);
  const dateUtc = new Date(`${cleanDate}T00:00:00.000Z`);
  if (isNaN(dateUtc.getTime())) return empty;

  try {
    const activeRules: any[] = await (prisma as any).periodeOperasionalKbm.findMany({
      where: {
        tenant_id: tenantId,
        aktif: true,
        tipe: { in: ['PKL', 'NON_KBM'] },
        tanggal_mulai: { lte: dateUtc },
        tanggal_selesai: { gte: dateUtc },
      },
      select: {
        nama: true,
        tipe: true,
        target_semua_kelas: true,
        target_kelas_ids: true,
      },
    });

    if (!activeRules || activeRules.length === 0) return empty;

    const excludedKelasIds = new Set<string>();
    const pklOnlyKelasIds = new Set<string>();
    const nameSet = new Set<string>();

    for (const rule of activeRules) {
      // Abaikan periode global seluruh sekolah (seperti Classmeeting / Pekan Pengolahan Rapor)
      if (rule.target_semua_kelas) continue;
      if (!Array.isArray(rule.target_kelas_ids) || rule.target_kelas_ids.length === 0) continue;

      const tipeUpper = String(rule.tipe || '').toUpperCase();
      nameSet.add(`${rule.nama} (${tipeUpper})`);

      for (const kId of rule.target_kelas_ids) {
        if (!kId) continue;
        const cleanId = String(kId);
        excludedKelasIds.add(cleanId);
        if (tipeUpper === 'PKL') {
          pklOnlyKelasIds.add(cleanId);
        }
      }
    }

    return {
      excludeAll: false,
      excludedKelasIds,
      pklOnlyKelasIds,
      activePeriodNames: Array.from(nameSet),
    };
  } catch {
    return empty;
  }
}

/**
 * Guard keamanan: memastikan pengecualian kelas PKL/Non-KBM tidak pernah menghapus 100% kelas
 * di sekolah (misal jika seluruh kelas kebetulan dipilih manual pada aturan NON_KBM).
 */
export function resolveEffectiveExcludedKelasSet(
  scheduledKelasIds: Set<string>,
  excluded: ExcludedPklNonKbmResult
): Set<string> {
  if (scheduledKelasIds.size === 0 || excluded.excludedKelasIds.size === 0) {
    return new Set<string>();
  }

  let remainingWithAll = 0;
  for (const kId of scheduledKelasIds) {
    if (!excluded.excludedKelasIds.has(kId)) {
      remainingWithAll += 1;
      break;
    }
  }
  if (remainingWithAll > 0) {
    return excluded.excludedKelasIds;
  }

  if (excluded.pklOnlyKelasIds.size > 0) {
    let remainingWithPklOnly = 0;
    for (const kId of scheduledKelasIds) {
      if (!excluded.pklOnlyKelasIds.has(kId)) {
        remainingWithPklOnly += 1;
        break;
      }
    }
    if (remainingWithPklOnly > 0) {
      return excluded.pklOnlyKelasIds;
    }
  }

  return new Set<string>();
}

/**
 * Ekstrak seluruh tanggal ujian ('YYYY-MM-DD') dari CbtEvent (`days_config` atau `matrix_draft.days`).
 */
export function extractCbtEventExamDates(evt: {
  days_config?: any;
  matrix_draft?: any;
}): string[] {
  const dateSet = new Set<string>();
  const rawDays = Array.isArray(evt?.days_config) && evt.days_config.length > 0
    ? evt.days_config
    : Array.isArray(evt?.matrix_draft?.days)
    ? evt.matrix_draft.days
    : [];

  for (const d of rawDays) {
    const rawTgl = d?.tanggal || d?.date;
    if (typeof rawTgl === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawTgl.trim())) {
      dateSet.add(rawTgl.trim().slice(0, 10));
    }
  }
  return Array.from(dateSet).sort();
}

/**
 * Klasifikasi kanonikal kelompok mata pelajaran untuk KBM Sistem Blok SMK:
 * - PRODUKTIF: Kejuruan / Produktif / Konsentrasi Keahlian / Dasar Program Keahlian / PKK / Pilihan (B, C, C1, C2, C3)
 * - MUATAN_LOKAL: Muatan Lokal / Bahasa Daerah
 * - UMUM: Mata Pelajaran Umum / Normatif & Adaptif (A)
 */
export function classifyMapelKelompok(
  rawKelompok?: string | null,
  namaMapel?: string | null
): KbmKelompokCategory {
  const g = String(rawKelompok || '').trim().toLowerCase();
  const n = String(namaMapel || '').trim().toLowerCase();

  if (
    g === 'b' ||
    g === 'c' ||
    g === 'c1' ||
    g === 'c2' ||
    g === 'c3' ||
    g.includes('kejuruan') ||
    g.includes('produktif') ||
    g.includes('konsentrasi') ||
    g.includes('pilihan') ||
    g.includes('vokasi')
  ) {
    return 'PRODUKTIF';
  }

  if (g.includes('mulok') || g.includes('muatan lokal') || g.includes('muatan_lokal')) {
    return 'MUATAN_LOKAL';
  }

  if (
    g === 'a' ||
    g.includes('umum') ||
    g.includes('normatif') ||
    g.includes('adaptif')
  ) {
    if (
      g === 'umum' &&
      (n.includes('konsentrasi keahlian') ||
        n.includes('dasar-dasar') ||
        n.includes('dasar program keahlian') ||
        n.includes('projek kreatif') ||
        n.includes('produk kreatif') ||
        n.includes('kewirausahaan') ||
        n.startsWith('kk ') ||
        n.startsWith('pkk ') ||
        n === 'pkk')
    ) {
      return 'PRODUKTIF';
    }
    return 'UMUM';
  }

  if (
    n.includes('konsentrasi') ||
    n.includes('dasar-dasar') ||
    n.includes('kejuruan') ||
    n.includes('produktif') ||
    n.includes('kewirausahaan') ||
    n.startsWith('kk ') ||
    n === 'pkk'
  ) {
    return 'PRODUKTIF';
  }

  if (n.includes('bahasa sunda') || n.includes('bahasa jawa') || n.includes('bahasa daerah') || n.includes('muatan lokal')) {
    return 'MUATAN_LOKAL';
  }

  return 'UMUM';
}

export interface KbmOperationalFilterContext {
  hasActiveRules: boolean;
  rules: ActivePeriodeKbmRule[];
  checkSchedule: (item: KbmScheduleCandidate) => KbmSuspensionCheckResult;
  filterActiveSchedules: <T extends KbmScheduleCandidate>(items: T[]) => T[];
}

const NOOP_CONTEXT: KbmOperationalFilterContext = {
  hasActiveRules: false,
  rules: [],
  checkSchedule: () => ({ suspended: false }),
  filterActiveSchedules: <T>(items: T[]) => items,
};

/**
 * Single Source of Truth (SSOT) penyaring jadwal KBM berdasarkan:
 * - Tabel `PeriodeOperasionalKbm` (PKL, KBM_BLOK, NON_KBM)
 * - Tabel `CbtEvent` aktif (`is_active = true`, `tipe_pelaksanaan !== 'MANDIRI'`, `suspend_kbm_during_exam !== false`)
 *   khusus tepat pada tanggal pelaksanaan ujian (`days_config`), mencakup `target_tingkat` + `non_kbm_extra_tingkat`.
 *
 * Urutan Prioritas:
 * 1. `PKL` — prioritas tertinggi: menangguhkan seluruh KBM pada rombel target selama periode PKL.
 * 2. `NON_KBM` (termasuk Auto-Sync Event CBT pada tanggal hari ujian) — menangguhkan KBM reguler rombel target.
 * 3. `KBM_BLOK` — hanya mengaktifkan kelompok mapel yang sedang mendapat giliran blok (`PRODUKTIF` / `UMUM`).
 */
export async function resolveKbmOperationalFilter(
  tenantId: string,
  targetDateStr: string
): Promise<KbmOperationalFilterContext> {
  if (!tenantId || !targetDateStr) return NOOP_CONTEXT;

  const cleanDate = targetDateStr.slice(0, 10);
  const dateUtc = new Date(`${cleanDate}T00:00:00.000Z`);
  if (isNaN(dateUtc.getTime())) return NOOP_CONTEXT;

  let rawRules: any[] = [];
  let activeCbtEvents: any[] = [];
  try {
    [rawRules, activeCbtEvents] = await Promise.all([
      (prisma as any).periodeOperasionalKbm.findMany({
        where: {
          tenant_id: tenantId,
          aktif: true,
          tanggal_mulai: { lte: dateUtc },
          tanggal_selesai: { gte: dateUtc },
        },
        orderBy: { created_at: 'desc' },
      }),
      prisma.cbtEvent
        .findMany({
          where: {
            tenant_id: tenantId,
            is_active: true,
          },
        })
        .catch(() => []),
    ]);
  } catch {
    return NOOP_CONTEXT;
  }

  // Filter Event CBT aktif yang hari ujiannya jatuh tepat pada `cleanDate`
  // (otomatis berakhir begitu tanggal terakhir days_config terlewati!)
  const matchingCbtEventsToday = (activeCbtEvents || []).filter((evt: any) => {
    const tipePelaksanaan = String(evt.tipe_pelaksanaan || 'MASSAL').toUpperCase();
    if (tipePelaksanaan === 'MANDIRI') return false;
    if (evt.suspend_kbm_during_exam === false) return false;
    const examDates = extractCbtEventExamDates(evt);
    return examDates.includes(cleanDate);
  });

  if ((!rawRules || rawRules.length === 0) && matchingCbtEventsToday.length === 0) {
    return NOOP_CONTEXT;
  }

  const rules: ActivePeriodeKbmRule[] = (rawRules || []).map((r: any) => ({
    id: r.id,
    nama: r.nama,
    tipe: String(r.tipe || '').toUpperCase(),
    kelompok_aktif: r.kelompok_aktif ? String(r.kelompok_aktif).toUpperCase() : null,
    tanggal_mulai: r.tanggal_mulai,
    tanggal_selesai: r.tanggal_selesai,
    target_semua_kelas: Boolean(r.target_semua_kelas),
    target_kelas_ids: Array.isArray(r.target_kelas_ids) ? r.target_kelas_ids : [],
    source: 'PERIODE_MANUAL',
  }));

  const hasBlokRule = rules.some((r) => r.tipe === 'KBM_BLOK');
  const needsKelasLookup = hasBlokRule || matchingCbtEventsToday.length > 0;

  const mapelMetaMap = new Map<string, { nama_mapel: string; kelompok_mapel: string | null }>();
  const strukturKelompokMap = new Map<string, string>();
  const kelasTingkatMap = new Map<string, number>();
  let tenantKelasList: Array<{ id: string; tingkat: number }> = [];

  if (needsKelasLookup) {
    const activeTp = hasBlokRule
      ? await prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true },
        })
      : null;

    const [mapels, strukturs, kelasList] = await Promise.all([
      hasBlokRule
        ? prisma.mapel.findMany({
            where: { tenant_id: tenantId },
            select: { id: true, nama_mapel: true, kelompok_mapel: true },
          })
        : Promise.resolve([]),
      hasBlokRule
        ? prisma.strukturKurikulum.findMany({
            where: {
              tenant_id: tenantId,
              is_active: true,
              ...(activeTp?.id ? { tahun_pelajaran_id: activeTp.id } : {}),
            },
            select: { mapel_id: true, tingkat: true, kelompok: true },
          })
        : Promise.resolve([]),
      prisma.kelas.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, tingkat: true },
      }),
    ]);

    tenantKelasList = kelasList;

    for (const m of mapels) {
      mapelMetaMap.set(m.id, { nama_mapel: m.nama_mapel, kelompok_mapel: m.kelompok_mapel });
    }
    for (const k of kelasList) {
      if (k.tingkat !== null && k.tingkat !== undefined) {
        kelasTingkatMap.set(k.id, Number(k.tingkat));
      }
    }
    for (const st of strukturs) {
      if (st.kelompok) {
        strukturKelompokMap.set(`${st.mapel_id}_${st.tingkat}`, st.kelompok);
        if (!strukturKelompokMap.has(st.mapel_id)) {
          strukturKelompokMap.set(st.mapel_id, st.kelompok);
        }
      }
    }
  }

  // Konversi Event CBT yang jatuh hari ini menjadi aturan NON_KBM (mencakup target_tingkat + non_kbm_extra_tingkat)
  for (const evt of matchingCbtEventsToday) {
    const targetTingkats: number[] = Array.isArray(evt.target_tingkat)
      ? evt.target_tingkat.map(Number).filter(Number.isFinite)
      : [10, 11, 12];
    const extraTingkats: number[] = Array.isArray(evt.non_kbm_extra_tingkat)
      ? evt.non_kbm_extra_tingkat.map(Number).filter(Number.isFinite)
      : [];
    const suspendedTingkatSet = new Set<number>([...targetTingkats, ...extraTingkats]);

    const affectedKelasIds = tenantKelasList
      .filter((k) => suspendedTingkatSet.has(Number(k.tingkat)))
      .map((k) => k.id);

    if (affectedKelasIds.length > 0) {
      const examDates = extractCbtEventExamDates(evt);
      rules.push({
        id: `cbt_sync_${evt.id}`,
        nama: evt.nama_event || evt.kode_event || 'Asesmen CBT',
        tipe: 'NON_KBM',
        kelompok_aktif: null,
        tanggal_mulai: new Date(`${examDates[0] || cleanDate}T00:00:00.000Z`),
        tanggal_selesai: new Date(`${examDates[examDates.length - 1] || cleanDate}T00:00:00.000Z`),
        target_semua_kelas: false,
        target_kelas_ids: affectedKelasIds,
        source: 'CBT_EVENT',
      });
    }
  }

  const ruleMatchesKelas = (rule: ActivePeriodeKbmRule, kelasId?: string | null): boolean => {
    if (rule.target_semua_kelas) return true;
    if (!kelasId) return false;
    return rule.target_kelas_ids.includes(kelasId);
  };

  const pklRules = rules.filter((r) => r.tipe === 'PKL');
  const nonKbmRules = rules.filter((r) => r.tipe === 'NON_KBM');
  const blokRules = rules.filter((r) => r.tipe === 'KBM_BLOK');

  const checkSchedule = (item: KbmScheduleCandidate): KbmSuspensionCheckResult => {
    const kelasId = item.kelas_id || item.Kelas?.id || null;

    // Prioritas 1: PKL
    const matchedPkl = pklRules.find((r) => ruleMatchesKelas(r, kelasId));
    if (matchedPkl) {
      return {
        suspended: true,
        tipe: 'PKL',
        periodeNama: matchedPkl.nama,
        reason: `Kelas sedang periode PKL (${matchedPkl.nama})`,
      };
    }

    // Prioritas 2: NON_KBM (Manual maupun Auto-Sync Event CBT pada tanggal hari ujian)
    const matchedNonKbm = nonKbmRules.find((r) => ruleMatchesKelas(r, kelasId));
    if (matchedNonKbm) {
      return {
        suspended: true,
        tipe: 'NON_KBM',
        periodeNama: matchedNonKbm.nama,
        reason: `Kelas sedang agenda non-KBM (${matchedNonKbm.nama})`,
      };
    }

    // Prioritas 3: KBM_BLOK (Kelompok Mapel)
    const matchedBlok = blokRules.find((r) => ruleMatchesKelas(r, kelasId));
    if (matchedBlok && matchedBlok.kelompok_aktif) {
      const mapelId = item.mapel_id || item.Mapel?.id || null;
      if (!mapelId) return { suspended: false };

      const tingkat =
        item.Kelas?.tingkat ??
        (kelasId ? kelasTingkatMap.get(kelasId) : undefined);

      const meta = mapelMetaMap.get(mapelId);
      const rawKelompok =
        (tingkat !== undefined ? strukturKelompokMap.get(`${mapelId}_${tingkat}`) : undefined) ||
        strukturKelompokMap.get(mapelId) ||
        item.Mapel?.kelompok_mapel ||
        meta?.kelompok_mapel ||
        null;
      const namaMapel = item.Mapel?.nama_mapel || meta?.nama_mapel || null;

      const mapelCategory = classifyMapelKelompok(rawKelompok, namaMapel);
      const activeGroup = matchedBlok.kelompok_aktif;

      let isAllowedInBlock = true;
      if (activeGroup === 'PRODUKTIF' || activeGroup === 'KEJURUAN') {
        isAllowedInBlock = mapelCategory === 'PRODUKTIF';
      } else if (activeGroup === 'UMUM') {
        isAllowedInBlock = mapelCategory === 'UMUM' || mapelCategory === 'MUATAN_LOKAL';
      } else if (activeGroup === 'MUATAN_LOKAL') {
        isAllowedInBlock = mapelCategory === 'MUATAN_LOKAL';
      }

      if (!isAllowedInBlock) {
        return {
          suspended: true,
          tipe: 'KBM_BLOK',
          periodeNama: matchedBlok.nama,
          reason: `Sedang giliran ${matchedBlok.nama} (kelompok ${activeGroup})`,
        };
      }
    }

    return { suspended: false };
  };

  return {
    hasActiveRules: true,
    rules,
    checkSchedule,
    filterActiveSchedules: <T extends KbmScheduleCandidate>(items: T[]): T[] =>
      items.filter((it) => !checkSchedule(it).suspended),
  };
}

/**
 * Versi Multi-Tenant High-Performance (O(1) per tanggal) untuk rentang tanggal panjang (misal 1 semester / 210 hari).
 * Cukup melakukan 1x batch query ke database untuk seluruh rentang [startDate, endDate] lalu mengevaluasi
 * setiap tanggal secara murni di memori (0 query tambahan di dalam loop!).
 */
export async function resolveKbmOperationalFilterRange(
  tenantId: string,
  startDate: string,
  endDate: string
): Promise<{
  checkScheduleOnDate: (dateStr: string, item: KbmScheduleCandidate) => KbmSuspensionCheckResult;
}> {
  const cleanStart = String(startDate || '').slice(0, 10);
  const cleanEnd = String(endDate || '').slice(0, 10);
  const startUtc = new Date(`${cleanStart}T00:00:00.000Z`);
  const endUtc = new Date(`${cleanEnd}T23:59:59.999Z`);
  if (!tenantId || isNaN(startUtc.getTime()) || isNaN(endUtc.getTime())) {
    return { checkScheduleOnDate: () => ({ suspended: false }) };
  }

  let rawRules: any[] = [];
  let activeCbtEvents: any[] = [];
  try {
    [rawRules, activeCbtEvents] = await Promise.all([
      (prisma as any).periodeOperasionalKbm.findMany({
        where: {
          tenant_id: tenantId,
          aktif: true,
          tanggal_mulai: { lte: endUtc },
          tanggal_selesai: { gte: startUtc },
        },
        orderBy: { created_at: 'desc' },
      }),
      prisma.cbtEvent
        .findMany({
          where: {
            tenant_id: tenantId,
            is_active: true,
          },
        })
        .catch(() => []),
    ]);
  } catch {
    return { checkScheduleOnDate: () => ({ suspended: false }) };
  }

  // Pre-extract tanggal ujian tiap CBT event massal
  const cbtEventsByDate = new Map<string, any[]>();
  for (const evt of activeCbtEvents || []) {
    const tipePelaksanaan = String(evt.tipe_pelaksanaan || 'MASSAL').toUpperCase();
    if (tipePelaksanaan === 'MANDIRI') continue;
    if (evt.suspend_kbm_during_exam === false) continue;
    const examDates = extractCbtEventExamDates(evt);
    for (const d of examDates) {
      if (d >= cleanStart && d <= cleanEnd) {
        const list = cbtEventsByDate.get(d) || [];
        list.push(evt);
        cbtEventsByDate.set(d, list);
      }
    }
  }

  if ((!rawRules || rawRules.length === 0) && cbtEventsByDate.size === 0) {
    return { checkScheduleOnDate: () => ({ suspended: false }) };
  }

  const manualRules = (rawRules || []).map((r: any) => ({
    id: r.id,
    nama: r.nama,
    tipe: String(r.tipe || '').toUpperCase(),
    kelompok_aktif: r.kelompok_aktif ? String(r.kelompok_aktif).toUpperCase() : null,
    startStr: new Date(r.tanggal_mulai).toISOString().slice(0, 10),
    endStr: new Date(r.tanggal_selesai).toISOString().slice(0, 10),
    target_semua_kelas: Boolean(r.target_semua_kelas),
    target_kelas_ids: Array.isArray(r.target_kelas_ids) ? r.target_kelas_ids : [],
  }));

  const hasBlokRule = manualRules.some((r: any) => r.tipe === 'KBM_BLOK');
  const needsKelasLookup = hasBlokRule || cbtEventsByDate.size > 0;

  const mapelMetaMap = new Map<string, { nama_mapel: string; kelompok_mapel: string | null }>();
  const strukturKelompokMap = new Map<string, string>();
  const kelasTingkatMap = new Map<string, number>();
  let tenantKelasList: Array<{ id: string; tingkat: number }> = [];

  if (needsKelasLookup) {
    const activeTp = hasBlokRule
      ? await prisma.tahunPelajaran.findFirst({
          where: { tenant_id: tenantId, is_active: true },
          select: { id: true },
        })
      : null;

    const [mapels, strukturs, kelasList] = await Promise.all([
      hasBlokRule
        ? prisma.mapel.findMany({
            where: { tenant_id: tenantId },
            select: { id: true, nama_mapel: true, kelompok_mapel: true },
          })
        : Promise.resolve([]),
      hasBlokRule
        ? prisma.strukturKurikulum.findMany({
            where: {
              tenant_id: tenantId,
              is_active: true,
              ...(activeTp?.id ? { tahun_pelajaran_id: activeTp.id } : {}),
            },
            select: { mapel_id: true, tingkat: true, kelompok: true },
          })
        : Promise.resolve([]),
      prisma.kelas.findMany({
        where: { tenant_id: tenantId },
        select: { id: true, tingkat: true },
      }),
    ]);

    tenantKelasList = kelasList;
    for (const m of mapels) {
      mapelMetaMap.set(m.id, { nama_mapel: m.nama_mapel, kelompok_mapel: m.kelompok_mapel });
    }
    for (const k of kelasList) {
      if (k.tingkat !== null && k.tingkat !== undefined) {
        kelasTingkatMap.set(k.id, Number(k.tingkat));
      }
    }
    for (const st of strukturs) {
      if (st.kelompok) {
        strukturKelompokMap.set(`${st.mapel_id}_${st.tingkat}`, st.kelompok);
        if (!strukturKelompokMap.has(st.mapel_id)) {
          strukturKelompokMap.set(st.mapel_id, st.kelompok);
        }
      }
    }
  }

  // Pre-compute affected kelas set per CBT event
  const cbtAffectedKelasMap = new Map<string, Set<string>>();
  for (const evtList of cbtEventsByDate.values()) {
    for (const evt of evtList) {
      if (cbtAffectedKelasMap.has(evt.id)) continue;
      const targetTingkats: number[] = Array.isArray(evt.target_tingkat)
        ? evt.target_tingkat.map(Number).filter(Number.isFinite)
        : [10, 11, 12];
      const extraTingkats: number[] = Array.isArray(evt.non_kbm_extra_tingkat)
        ? evt.non_kbm_extra_tingkat.map(Number).filter(Number.isFinite)
        : [];
      const suspendedTingkatSet = new Set<number>([...targetTingkats, ...extraTingkats]);
      const affectedIds = new Set<string>(
        tenantKelasList.filter((k) => suspendedTingkatSet.has(Number(k.tingkat))).map((k) => k.id)
      );
      cbtAffectedKelasMap.set(evt.id, affectedIds);
    }
  }

  const ruleMatchesKelas = (rule: { target_semua_kelas: boolean; target_kelas_ids: string[] }, kelasId?: string | null) => {
    if (rule.target_semua_kelas) return true;
    if (!kelasId) return false;
    return rule.target_kelas_ids.includes(kelasId);
  };

  const checkScheduleOnDate = (dateStr: string, item: KbmScheduleCandidate): KbmSuspensionCheckResult => {
    const cleanDate = dateStr.slice(0, 10);
    const kelasId = item.kelas_id || item.Kelas?.id || null;

    // 1. Cek aturan manual aktif di tanggal ini
    const activeManual = manualRules.filter((r: any) => cleanDate >= r.startStr && cleanDate <= r.endStr);

    const matchedPkl = activeManual.find((r: any) => r.tipe === 'PKL' && ruleMatchesKelas(r, kelasId));
    if (matchedPkl) {
      return {
        suspended: true,
        tipe: 'PKL',
        periodeNama: matchedPkl.nama,
        reason: `Kelas sedang periode PKL (${matchedPkl.nama})`,
      };
    }

    const matchedNonKbm = activeManual.find((r: any) => r.tipe === 'NON_KBM' && ruleMatchesKelas(r, kelasId));
    if (matchedNonKbm) {
      return {
        suspended: true,
        tipe: 'NON_KBM',
        periodeNama: matchedNonKbm.nama,
        reason: `Kelas sedang agenda non-KBM (${matchedNonKbm.nama})`,
      };
    }

    // 2. Cek Event CBT Massal pada tanggal ini
    const cbtToday = cbtEventsByDate.get(cleanDate);
    if (cbtToday && kelasId) {
      for (const evt of cbtToday) {
        const affectedSet = cbtAffectedKelasMap.get(evt.id);
        if (affectedSet?.has(kelasId)) {
          return {
            suspended: true,
            tipe: 'NON_KBM',
            periodeNama: evt.nama_event || evt.kode_event || 'Asesmen CBT',
            reason: `Kelas sedang agenda non-KBM (${evt.nama_event || evt.kode_event || 'Asesmen CBT'})`,
          };
        }
      }
    }

    // 3. Cek KBM_BLOK
    const matchedBlok = activeManual.find((r: any) => r.tipe === 'KBM_BLOK' && ruleMatchesKelas(r, kelasId));
    if (matchedBlok && matchedBlok.kelompok_aktif) {
      const mapelId = item.mapel_id || item.Mapel?.id || null;
      if (!mapelId) return { suspended: false };

      const tingkat = item.Kelas?.tingkat ?? (kelasId ? kelasTingkatMap.get(kelasId) : undefined);
      const meta = mapelMetaMap.get(mapelId);
      const rawKelompok =
        (tingkat !== undefined ? strukturKelompokMap.get(`${mapelId}_${tingkat}`) : undefined) ||
        strukturKelompokMap.get(mapelId) ||
        item.Mapel?.kelompok_mapel ||
        meta?.kelompok_mapel ||
        null;
      const namaMapel = item.Mapel?.nama_mapel || meta?.nama_mapel || null;
      const mapelCategory = classifyMapelKelompok(rawKelompok, namaMapel);
      const activeGroup = matchedBlok.kelompok_aktif;

      let isAllowedInBlock = true;
      if (activeGroup === 'PRODUKTIF' || activeGroup === 'KEJURUAN') {
        isAllowedInBlock = mapelCategory === 'PRODUKTIF';
      } else if (activeGroup === 'UMUM') {
        isAllowedInBlock = mapelCategory === 'UMUM' || mapelCategory === 'MUATAN_LOKAL';
      } else if (activeGroup === 'MUATAN_LOKAL') {
        isAllowedInBlock = mapelCategory === 'MUATAN_LOKAL';
      }

      if (!isAllowedInBlock) {
        return {
          suspended: true,
          tipe: 'KBM_BLOK',
          periodeNama: matchedBlok.nama,
          reason: `Sedang giliran ${matchedBlok.nama} (kelompok ${activeGroup})`,
        };
      }
    }

    return { suspended: false };
  };

  return { checkScheduleOnDate };
}
