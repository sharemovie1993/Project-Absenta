import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface CliOptions {
  apply: boolean;
  subdomain?: string;
  tahun?: string;
}

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  const opts: CliOptions = { apply: false };
  for (const arg of args) {
    if (arg === '--apply') opts.apply = true;
    else if (arg.startsWith('--subdomain=')) opts.subdomain = arg.slice('--subdomain='.length).trim();
    else if (arg.startsWith('--tahun=')) opts.tahun = arg.slice('--tahun='.length).trim();
  }
  return opts;
}

const hasWord = (text: string, word: string) => new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(text);
const hasJurusanSuffix = (text: string) =>
  /\b(akl|ak|kul|pht|htl|tav|tkj|tjkt|tkr|toi|tp|tm|tsm|te|to|pplg|rpl)\b/i.test(text);

function isSharedCrossJurusanCandidate(namaMapel: string, kodeMapel: string): boolean {
  const n = (namaMapel || '').toLowerCase();
  const k = (kodeMapel || '').toLowerCase();
  const matches =
    hasWord(n, 'pkk') ||
    hasWord(k, 'pkk') ||
    /^pkk(?![a-z])/.test(k) ||
    n.includes('kewirausahaan') ||
    n.includes('kreatif') ||
    hasWord(n, 'pkl') ||
    hasWord(k, 'pkl') ||
    /^pkl(?![a-z])/.test(k) ||
    n.includes('praktik kerja');
  return matches && !hasJurusanSuffix(`${n} ${k}`);
}

function isPilihanCandidate(namaMapel: string, kodeMapel: string): boolean {
  const n = (namaMapel || '').toLowerCase();
  const k = (kodeMapel || '').toLowerCase();
  return (
    n.includes('pilihan') ||
    hasWord(n, 'mpp') ||
    k.startsWith('mpp') ||
    n.includes('koding') ||
    n.includes('kecerdasan artifisial') ||
    n.includes('kecerdasan buatan') ||
    n.includes('robotika') ||
    hasWord(n, 'ai')
  );
}

async function run() {
  const opts = parseArgs();
  console.log(`\n=== REPAIR STRUKTUR KURIKULUM MULTI-JURUSAN (${opts.apply ? 'APPLY MODE' : 'DRY-RUN MODE'}) ===`);
  if (opts.subdomain) console.log(`Filter Subdomain: ${opts.subdomain}`);
  if (opts.tahun) console.log(`Filter Tahun: ${opts.tahun}`);

  const tenants = await prisma.tenant.findMany({
    where: opts.subdomain ? { subdomain: opts.subdomain } : undefined,
    select: { id: true, name: true, subdomain: true },
  });

  let totalInserted = 0;
  let totalConsolidated = 0;
  let totalDeletedDuplicates = 0;
  let totalNormalized = 0;

  for (const tenant of tenants) {
    const jurusans = await prisma.jurusan.findMany({
      where: { tenant_id: tenant.id },
      select: { id: true, kode: true, nama: true },
    });

    if (jurusans.length <= 1) continue;

    const allTps = await prisma.tahunPelajaran.findMany({
      where: { tenant_id: tenant.id },
      orderBy: { tahun: 'desc' },
    });

    const targetTps = opts.tahun
      ? allTps.filter((t) => t.tahun.replace(/\s/g, '') === opts.tahun!.replace(/\s/g, ''))
      : allTps;

    const summaryRows: Array<Record<string, unknown>> = [];

    for (const tp of targetTps) {
      const matchYear = String(tp.tahun || '').match(/^(\d{4})/);
      const startYear = matchYear ? parseInt(matchYear[1], 10) : 2025;
      const isLegacy = startYear < 2025;

      for (const tingkat of [11, 12]) {
        const currentRows = await prisma.strukturKurikulum.findMany({
          where: {
            tenant_id: tenant.id,
            tahun_pelajaran_id: tp.id,
            tingkat,
          },
          include: {
            Mapel: { select: { id: true, nama_mapel: true, kode_mapel: true } },
            Jurusan: { select: { id: true, kode: true, nama: true } },
          },
        });

        if (currentRows.length === 0) continue;

        // 1. Identifikasi mapel dari TP referensi terlengkap untuk tingkat ini (atau nilai riil siswa)
        const otherTpRows = await prisma.strukturKurikulum.findMany({
          where: { tenant_id: tenant.id, tingkat },
          select: { tahun_pelajaran_id: true, mapel_id: true, jurusan_id: true },
        });
        const refCountByMapel = new Map<string, Set<string>>();
        otherTpRows.forEach((r) => {
          if (!r.jurusan_id) return;
          if (!refCountByMapel.has(r.mapel_id)) refCountByMapel.set(r.mapel_id, new Set());
          refCountByMapel.get(r.mapel_id)!.add(r.jurusan_id);
        });

        // Cek juga NilaiSiswa di TP ini yang sudah memiliki nilai di jurusan tertentu
        const gradedRows = await prisma.nilaiSiswa.findMany({
          where: {
            tenant_id: tenant.id,
            tahun_pelajaran_id: tp.id,
            Siswa: { Kelas: { tingkat } },
          },
          select: {
            mapel_id: true,
            Siswa: { select: { Kelas: { select: { jurusan_id: true } } } },
          },
        });
        const gradedJurusanByMapel = new Map<string, Set<string>>();
        gradedRows.forEach((g) => {
          const jId = g.Siswa?.Kelas?.jurusan_id;
          if (!jId) return;
          if (!gradedJurusanByMapel.has(g.mapel_id)) gradedJurusanByMapel.set(g.mapel_id, new Set());
          gradedJurusanByMapel.get(g.mapel_id)!.add(jId);
        });

        // Kelompokkan baris saat ini per mapel_id
        const byMapel = new Map<string, typeof currentRows>();
        currentRows.forEach((r) => {
          if (!byMapel.has(r.mapel_id)) byMapel.set(r.mapel_id, []);
          byMapel.get(r.mapel_id)!.push(r);
        });

        const toInsert: Array<{
          tenant_id: string;
          mapel_id: string;
          tahun_pelajaran_id: string;
          tingkat: number;
          jurusan_id: string;
          jp_per_minggu: number;
          kelompok: string;
          urutan: number;
          is_active: boolean;
        }> = [];

        const toUpdate: Array<{ id: string; kelompok: string; urutan: number; jurusan_id?: null; desc: string }> = [];
        const toDeleteIds: string[] = [];

        // A. Normalisasi klasifikasi (MPP -> Pilihan, PKK -> Kejuruan)
        for (const r of currentRows) {
          const nama = r.Mapel?.nama_mapel || '';
          const kode = r.Mapel?.kode_mapel || '';
          const grpLower = (r.kelompok || '').toLowerCase();

          if (!isLegacy && isPilihanCandidate(nama, kode) && !grpLower.includes('pilihan')) {
            toUpdate.push({
              id: r.id,
              kelompok: 'Mata Pelajaran Pilihan',
              urutan: 200,
              desc: `${nama} (${r.Jurusan?.kode || 'GLOBAL'}): ${r.kelompok} -> Mata Pelajaran Pilihan@200`,
            });
          } else if (!isLegacy && isSharedCrossJurusanCandidate(nama, kode) && grpLower.includes('pilihan')) {
            const isPkl = hasWord(nama.toLowerCase(), 'pkl') || hasWord(kode.toLowerCase(), 'pkl') || nama.toLowerCase().includes('praktik kerja');
            const targetUrutan = isPkl ? 180 : 170;
            toUpdate.push({
              id: r.id,
              kelompok: 'Mata Pelajaran Kejuruan',
              urutan: targetUrutan,
              desc: `${nama} (${r.Jurusan?.kode || 'GLOBAL'}): ${r.kelompok} -> Mata Pelajaran Kejuruan@${targetUrutan}`,
            });
          }
        }

        // B. Konsolidasikan mapel lintas-jurusan generik (PKK / PKL) menjadi 1 baris GLOBAL (jurusan_id = null),
        // dan lengkapi jurusan yang hilang untuk mapel non-generik yang sudah punya NilaiSiswa
        for (const [mapelId, rows] of byMapel.entries()) {
          const template = rows[0];
          const nama = template.Mapel?.nama_mapel || '';
          const kode = template.Mapel?.kode_mapel || '';

          if (isSharedCrossJurusanCandidate(nama, kode)) {
            const canonical =
              rows.find((r) => r.jurusan_id === null) ||
              rows.find((r) => r.is_active !== false) ||
              rows[0];
            if (canonical && (canonical.jurusan_id !== null || rows.length > 1)) {
              const isPkl = hasWord(nama.toLowerCase(), 'pkl') || hasWord(kode.toLowerCase(), 'pkl') || nama.toLowerCase().includes('praktik kerja');
              const existingUpd = toUpdate.find((u) => u.id === canonical.id);
              if (existingUpd) {
                existingUpd.jurusan_id = null;
                existingUpd.desc += ' + GLOBAL';
              } else {
                toUpdate.push({
                  id: canonical.id,
                  kelompok: canonical.kelompok || (isLegacy ? 'Kelompok Kejuruan' : 'Mata Pelajaran Kejuruan'),
                  urutan: canonical.urutan ?? (isPkl ? 180 : 170),
                  jurusan_id: null,
                  desc: `${nama} (${canonical.Jurusan?.kode || 'GLOBAL'}) -> GLOBAL (Semua Jurusan)`,
                });
              }
              rows.forEach((r) => {
                if (r.id !== canonical.id) toDeleteIds.push(r.id);
              });
            }
            continue;
          }

          const hasGlobal = rows.some((r) => r.jurusan_id === null);
          if (hasGlobal) continue;

          const existingJurusanIds = new Set(rows.map((r) => r.jurusan_id).filter((id): id is string => Boolean(id)));
          if (existingJurusanIds.size === 0 || existingJurusanIds.size >= jurusans.length) continue;

          const isCrossJurusan = (refCountByMapel.get(mapelId)?.size || 0) >= jurusans.length;
          const gradedJurusans = gradedJurusanByMapel.get(mapelId) || new Set<string>();
          const targetJurusanIds = isCrossJurusan
            ? jurusans.map((j) => j.id)
            : Array.from(gradedJurusans);

          for (const jId of targetJurusanIds) {
            if (existingJurusanIds.has(jId)) continue;
            existingJurusanIds.add(jId);
            toInsert.push({
              tenant_id: tenant.id,
              mapel_id: mapelId,
              tahun_pelajaran_id: tp.id,
              tingkat,
              jurusan_id: jId,
              jp_per_minggu: template.jp_per_minggu || 2,
              kelompok: template.kelompok || (isLegacy ? 'Kelompok Kejuruan' : 'Mata Pelajaran Kejuruan'),
              urutan: template.urutan ?? 100,
              is_active: true,
            });
          }
        }

        if (toInsert.length > 0 || toUpdate.length > 0 || toDeleteIds.length > 0) {
          const consolidatedCount = toUpdate.filter((u) => u.jurusan_id === null).length;
          summaryRows.push({
            tp: tp.tahun,
            tingkat,
            before: currentRows.length,
            insert: toInsert.length,
            toGlobal: consolidatedCount,
            delDup: toDeleteIds.length,
            normalize: toUpdate.length,
            after: currentRows.length + toInsert.length - toDeleteIds.length,
          });

          if (opts.apply) {
            await prisma.$transaction(async (tx) => {
              if (toDeleteIds.length > 0) {
                await tx.strukturKurikulum.deleteMany({
                  where: { tenant_id: tenant.id, id: { in: toDeleteIds } },
                });
              }
              if (toInsert.length > 0) {
                await tx.strukturKurikulum.createMany({ data: toInsert });
              }
              for (const u of toUpdate) {
                await tx.strukturKurikulum.update({
                  where: { id: u.id },
                  data: {
                    kelompok: u.kelompok,
                    urutan: u.urutan,
                    ...(u.jurusan_id !== undefined ? { jurusan_id: u.jurusan_id } : {}),
                  },
                });
              }
            });
          }

          totalInserted += toInsert.length;
          totalConsolidated += consolidatedCount;
          totalDeletedDuplicates += toDeleteIds.length;
          totalNormalized += toUpdate.length;
          for (const u of toUpdate) {
            console.log(`  [UPDATE] ${tp.tahun} Kls ${tingkat}: ${u.desc}`);
          }
        }
      }
    }

    if (summaryRows.length > 0) {
      console.log(`\nTenant: ${tenant.subdomain || tenant.id} (${tenant.name})`);
      console.table(summaryRows);
    }
  }

  console.log(`\nRingkasan: ${totalConsolidated} mapel dijadikan GLOBAL, ${totalDeletedDuplicates} duplikat per-jurusan dihapus, ${totalInserted} baris jurusan ditambahkan, ${totalNormalized} baris diperbarui (${opts.apply ? 'APPLIED' : 'DRY-RUN'}).`);
  if (!opts.apply && (totalInserted > 0 || totalNormalized > 0 || totalDeletedDuplicates > 0)) {
    console.log('Jalankan ulang dengan flag --apply untuk menerapkan perubahan ke database.\n');
  }
}

run()
  .catch((err) => {
    console.error('Gagal menjalankan script repair:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
