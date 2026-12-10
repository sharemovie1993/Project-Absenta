import { prisma } from '@/utils/prisma';

interface PelatihPositionEntry {
  roleCode?: string;
  category?: string;
  assignedStudentIds?: unknown[];
  assignedStudentNames?: unknown[];
  assignedGuruIds?: unknown[];
}

function normalizeName(value: unknown): string {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractPositionsForTp(rawJson: unknown, activeTpId?: string | null): PelatihPositionEntry[] {
  if (!rawJson || typeof rawJson !== 'object') return [];
  const raw = rawJson as Record<string, unknown>;
  const byTp = raw.by_tp && typeof raw.by_tp === 'object' ? (raw.by_tp as Record<string, unknown>) : null;

  if (activeTpId && byTp && byTp[activeTpId] && typeof byTp[activeTpId] === 'object') {
    const tpEntry = byTp[activeTpId] as Record<string, unknown>;
    if (Array.isArray(tpEntry.positions)) {
      return tpEntry.positions as PelatihPositionEntry[];
    }
  }

  if (Array.isArray(raw.positions)) {
    return raw.positions as PelatihPositionEntry[];
  }

  // Fallback jika tersimpan hanya di salah satu entri by_tp
  if (byTp) {
    for (const val of Object.values(byTp)) {
      if (val && typeof val === 'object' && Array.isArray((val as Record<string, unknown>).positions)) {
        return (val as Record<string, unknown>).positions as PelatihPositionEntry[];
      }
    }
  }

  return [];
}

/**
 * Mengambil daftar ID ekstrakurikuler di mana guru terdaftar sebagai Pelatih Internal
 * (baik melalui assignedGuruIds eksplisit maupun pencocokan nama persis guru aktif).
 */
export async function resolvePelatihEskulIdsForGuru(
  tenantId: string,
  guru: { id: string; nama_guru: string },
  activeTpId?: string | null
): Promise<string[]> {
  if (!tenantId || !guru?.id) return [];

  let resolvedTpId = activeTpId || null;
  if (!resolvedTpId) {
    const activeTp = await prisma.tahunPelajaran.findFirst({
      where: { tenant_id: tenantId, is_active: true },
      select: { id: true },
    });
    resolvedTpId = activeTp?.id || null;
  }

  const eskulMasters = await prisma.jenisKegiatanMaster.findMany({
    where: {
      tenant_id: tenantId,
      tipe: 'ESKUL',
      aktif: true,
    },
    select: {
      id: true,
      struktur_organisasi_json: true,
    },
  });

  const normalizedGuruNama = normalizeName(guru.nama_guru);
  const matchedIds: string[] = [];

  for (const eskul of eskulMasters) {
    const positions = extractPositionsForTp(eskul.struktur_organisasi_json, resolvedTpId);
    const pelatihPositions = positions.filter(
      (p) => p?.category === 'PELATIH' || p?.roleCode === 'PELATIH'
    );

    let isMatch = false;
    for (const pos of pelatihPositions) {
      if (Array.isArray(pos.assignedGuruIds) && pos.assignedGuruIds.some((gid) => gid === guru.id)) {
        isMatch = true;
        break;
      }
      if (
        normalizedGuruNama.length >= 2 &&
        Array.isArray(pos.assignedStudentNames) &&
        pos.assignedStudentNames.some((n) => normalizeName(n) === normalizedGuruNama)
      ) {
        isMatch = true;
        break;
      }
    }

    if (isMatch) {
      matchedIds.push(eskul.id);
    }
  }

  return matchedIds;
}

/**
 * Resolusi SSOT gabungan ID ekstrakurikuler yang diakses user (Pembina ESKUL + Pelatih Guru Internal).
 */
export async function resolveUserEskulAccess(
  tenantId: string,
  userId: string
): Promise<{
  pembinaEskulIds: string[];
  pelatihEskulIds: string[];
  allEskulIds: string[];
}> {
  if (!tenantId || !userId) {
    return { pembinaEskulIds: [], pelatihEskulIds: [], allEskulIds: [] };
  }

  const [pembinaAssignments, guru] = await Promise.all([
    prisma.organizationalAssignment.findMany({
      where: {
        tenant_id: tenantId,
        user_id: userId,
        is_active: true,
        Position: { code: 'PEMBINA_ESKUL' },
      },
      select: { jenis_kegiatan_id: true },
    }),
    prisma.guru.findFirst({
      where: { user_id: userId, tenant_id: tenantId },
      select: { id: true, nama_guru: true },
    }),
  ]);

  const pembinaEskulIds = Array.from(
    new Set(
      pembinaAssignments
        .map((a) => a.jenis_kegiatan_id)
        .filter((id): id is string => Boolean(id))
    )
  );

  const pelatihEskulIds = guru
    ? await resolvePelatihEskulIdsForGuru(tenantId, { id: guru.id, nama_guru: guru.nama_guru })
    : [];

  const allEskulIds = Array.from(new Set([...pembinaEskulIds, ...pelatihEskulIds]));
  return { pembinaEskulIds, pelatihEskulIds, allEskulIds };
}

/**
 * Mengekstrak ID guru yang ada di posisi PELATIH untuk keperluan invalidasi cache auth.
 */
export function extractPelatihGuruIds(positions: unknown[]): string[] {
  if (!Array.isArray(positions)) return [];
  const ids = new Set<string>();
  for (const rawPos of positions) {
    if (!rawPos || typeof rawPos !== 'object') continue;
    const pos = rawPos as PelatihPositionEntry;
    if (pos.category !== 'PELATIH' && pos.roleCode !== 'PELATIH') continue;
    if (Array.isArray(pos.assignedGuruIds)) {
      for (const gid of pos.assignedGuruIds) {
        if (typeof gid === 'string' && gid.trim()) ids.add(gid.trim());
      }
    }
  }
  return Array.from(ids);
}
