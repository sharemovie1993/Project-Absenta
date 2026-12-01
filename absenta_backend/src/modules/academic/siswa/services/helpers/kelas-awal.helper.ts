import { prisma } from '@/utils/prisma';

export interface JenjangEntryMeta {
  jenjang: string;
  tingkatMin: number;
  romanLabel: string;
  isSmk: boolean;
}

const JENJANG_MIN_MAP: Record<string, { tingkatMin: number; romanLabel: string }> = {
  SD: { tingkatMin: 1, romanLabel: 'I' },
  MI: { tingkatMin: 1, romanLabel: 'I' },
  SMP: { tingkatMin: 7, romanLabel: 'VII' },
  MTS: { tingkatMin: 7, romanLabel: 'VII' },
  SMA: { tingkatMin: 10, romanLabel: 'X' },
  MA: { tingkatMin: 10, romanLabel: 'X' },
  SMK: { tingkatMin: 10, romanLabel: 'X' },
  MAK: { tingkatMin: 10, romanLabel: 'X' },
};

export function getJenjangEntryMeta(rawJenjang?: string | null): JenjangEntryMeta {
  const key = String(rawJenjang || 'SMK').trim().toUpperCase();
  const base = JENJANG_MIN_MAP[key] || { tingkatMin: 10, romanLabel: 'X' };
  return {
    jenjang: key,
    tingkatMin: base.tingkatMin,
    romanLabel: base.romanLabel,
    isSmk: key === 'SMK' || key === 'MAK',
  };
}

export interface KelasAwalCandidate {
  id: string;
  nama_kelas: string;
  tingkat: number;
  jurusan_id: string | null;
  jurusan_nama: string | null;
  program_keahlian_id: string | null;
  program_keahlian_nama: string | null;
}

export interface KelasAwalCandidatesResult {
  jenjang: string;
  tingkat_min: number;
  roman_label: string;
  program_keahlian_id: string | null;
  program_keahlian_nama: string | null;
  candidates: KelasAwalCandidate[];
  other_classes: KelasAwalCandidate[];
}

/**
 * Resolver kandidat kelas awal berbasis relasi DB (0% string parsing),
 * sadar multi-jenjang (SD=1, SMP=7, SMA/SMK=10) & graf Jurusan -> ProgramKeahlian.
 */
export async function getKelasAwalCandidatesForKelas(
  tenantId: string,
  referenceKelasId?: string | null
): Promise<KelasAwalCandidatesResult> {
  const [sekolah, refKelas, allActiveClasses] = await Promise.all([
    prisma.sekolah.findFirst({
      where: { tenant_id: tenantId },
      select: { jenjang: true },
    }),
    referenceKelasId
      ? prisma.kelas.findFirst({
          where: { id: referenceKelasId, tenant_id: tenantId },
          select: {
            id: true,
            nama_kelas: true,
            tingkat: true,
            jurusan_id: true,
            Jurusan: {
              select: {
                id: true,
                nama: true,
                program_keahlian_id: true,
                ProgramKeahlian: { select: { id: true, nama: true, kode: true } },
              },
            },
          },
        })
      : Promise.resolve(null),
    prisma.kelas.findMany({
      where: { tenant_id: tenantId, is_active: true },
      orderBy: [{ tingkat: 'asc' }, { nama_kelas: 'asc' }],
      select: {
        id: true,
        nama_kelas: true,
        tingkat: true,
        jurusan_id: true,
        Jurusan: {
          select: {
            id: true,
            nama: true,
            program_keahlian_id: true,
            ProgramKeahlian: { select: { id: true, nama: true, kode: true } },
          },
        },
      },
    }),
  ]);

  const entry = getJenjangEntryMeta(sekolah?.jenjang);
  const mapRow = (k: any): KelasAwalCandidate => ({
    id: k.id,
    nama_kelas: k.nama_kelas,
    tingkat: k.tingkat,
    jurusan_id: k.jurusan_id || null,
    jurusan_nama: k.Jurusan?.nama || null,
    program_keahlian_id: k.Jurusan?.program_keahlian_id || null,
    program_keahlian_nama: k.Jurusan?.ProgramKeahlian?.nama || null,
  });

  const entryLevelClasses = allActiveClasses.filter((k) => k.tingkat === entry.tingkatMin);
  const programKeahlianId = refKelas?.Jurusan?.program_keahlian_id || null;
  const programKeahlianNama = refKelas?.Jurusan?.ProgramKeahlian?.nama || null;
  const refJurusanId = refKelas?.jurusan_id || null;

  let matchedEntry: any[] = [];
  if (entry.isSmk && programKeahlianId) {
    matchedEntry = entryLevelClasses.filter(
      (k) => k.Jurusan?.program_keahlian_id === programKeahlianId
    );
  }
  if (matchedEntry.length === 0 && refJurusanId) {
    matchedEntry = entryLevelClasses.filter((k) => k.jurusan_id === refJurusanId);
  }
  if (matchedEntry.length === 0) {
    matchedEntry = entryLevelClasses;
  }

  const matchedIds = new Set(matchedEntry.map((k) => k.id));
  const otherClasses = allActiveClasses.filter((k) => !matchedIds.has(k.id));

  return {
    jenjang: entry.jenjang,
    tingkat_min: entry.tingkatMin,
    roman_label: entry.romanLabel,
    program_keahlian_id: programKeahlianId,
    program_keahlian_nama: programKeahlianNama,
    candidates: matchedEntry.map(mapRow),
    other_classes: otherClasses.map(mapRow),
  };
}

export interface ResolvedKelasAwal {
  kelas_awal_id: string | null;
  kelas_awal: string;
  source: 'EXPLICIT' | 'HISTORY' | 'AUTO_SINGLE_CANDIDATE' | 'FALLBACK_TINGKAT_MIN';
  needs_selection: boolean;
}

/**
 * 3-Lapis SSOT Resolver untuk "Diterima di sekolah ini — Di kelas" (Multi-Jenjang & Relasional):
 * 1. Explicit `siswa.kelas_awal_id` (FK -> Kelas)
 * 2. Riwayat `SiswaAkademik` terawal jika `tingkat === tingkatMin`
 * 3. Graf `Jurusan -> ProgramKeahlian`: jika tepat 1 kandidat kelas tingkat awal -> pakai otomatis;
 *    jika > 1 kandidat (misal X TE 1..4 untuk TAV/TOI) -> fallback aman ke tingkat awal (`X` / `VII` / `I`),
 *    TIDAK menebak nomor rombel secara asal dan TIDAK pernah salah tampil menjadi `XII`.
 */
export async function resolveSiswaKelasAwal(params: {
  tenantId: string;
  kelasAwalId?: string | null;
  earliestKelas?: { id?: string | null; nama_kelas?: string | null; tingkat?: number | null } | null;
  currentKelas?: { id?: string | null; nama_kelas?: string | null; tingkat?: number | null } | null;
}): Promise<ResolvedKelasAwal> {
  const { tenantId, kelasAwalId, earliestKelas, currentKelas } = params;

  // Lapis 1: Explicit FK kelas_awal_id
  if (kelasAwalId) {
    const explicitKelas = await prisma.kelas.findFirst({
      where: { id: kelasAwalId, tenant_id: tenantId },
      select: { id: true, nama_kelas: true },
    });
    if (explicitKelas) {
      return {
        kelas_awal_id: explicitKelas.id,
        kelas_awal: explicitKelas.nama_kelas,
        source: 'EXPLICIT',
        needs_selection: false,
      };
    }
  }

  const refKelas = earliestKelas?.id ? earliestKelas : currentKelas;
  const candidateMeta = await getKelasAwalCandidatesForKelas(tenantId, refKelas?.id || null);

  // Lapis 2: Riwayat akademik terawal sudah di tingkat masuk jenjang (SD=1, SMP=7, SMA/SMK=10)
  if (earliestKelas?.nama_kelas && earliestKelas?.tingkat === candidateMeta.tingkat_min) {
    return {
      kelas_awal_id: earliestKelas.id || null,
      kelas_awal: earliestKelas.nama_kelas,
      source: 'HISTORY',
      needs_selection: false,
    };
  }

  // Jika kelas saat ini memang masih tingkat masuk jenjang (misal siswa baru kelas X / VII / I)
  if (currentKelas?.nama_kelas && currentKelas?.tingkat === candidateMeta.tingkat_min) {
    return {
      kelas_awal_id: currentKelas.id || null,
      kelas_awal: currentKelas.nama_kelas,
      source: 'HISTORY',
      needs_selection: false,
    };
  }

  // Lapis 3: Graf relasional Jurusan -> ProgramKeahlian (0% string parsing)
  if (candidateMeta.candidates.length === 1) {
    const single = candidateMeta.candidates[0];
    return {
      kelas_awal_id: single.id,
      kelas_awal: single.nama_kelas,
      source: 'AUTO_SINGLE_CANDIDATE',
      needs_selection: false,
    };
  }

  // Fallback aman saat kandidat > 1 (misal X TE 1..4) atau belum ada kelas tingkat awal
  return {
    kelas_awal_id: null,
    kelas_awal: candidateMeta.roman_label,
    source: 'FALLBACK_TINGKAT_MIN',
    needs_selection: true,
  };
}
