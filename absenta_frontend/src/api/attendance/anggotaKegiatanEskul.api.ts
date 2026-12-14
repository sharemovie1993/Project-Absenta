import { requestWithFallback } from '../apiUtils';

export interface AnggotaKegiatanEskulItem {
  id: string;
  siswa_id?: string;
  siswa_akademik_id: string;
  nis: string;
  nama_siswa: string;
  kelas: string;
  kelas_id: string;
  joined_at: string;
  eskul_id?: string;
  eskul_nama?: string;
}

export interface SiswaAkademikPickerItem {
  siswa_akademik_id: string;
  siswa_id: string;
  nis: string;
  nama_siswa: string;
  kelas: string;
  kelas_id: string;
}

export async function getAnggotaKegiatanEskul(
  jenisKegiatanId: string = 'ALL',
  tahunPelajaranId?: string
): Promise<AnggotaKegiatanEskulItem[]> {
  const targetId = jenisKegiatanId || 'ALL';
  const params: Record<string, string> = {};
  if (tahunPelajaranId) params.tahun_pelajaran_id = tahunPelajaranId;
  const res = await requestWithFallback<{ success: boolean; data: AnggotaKegiatanEskulItem[] }>(
    'get',
    `/attendance/anggota-kegiatan-eskul/${targetId}`,
    { params }
  );
  return res.data ?? [];
}

export async function getSiswaAkademikPickerList(
  search?: string,
  kelasId?: string,
  tahunPelajaranId?: string
): Promise<SiswaAkademikPickerItem[]> {
  const params: Record<string, string> = {};
  if (search) params.search = search;
  if (kelasId) params.kelas_id = kelasId;
  if (tahunPelajaranId) params.tahun_pelajaran_id = tahunPelajaranId;
  const res = await requestWithFallback<{ success: boolean; data: SiswaAkademikPickerItem[] }>('get', '/attendance/anggota-kegiatan-eskul/siswa-picker', { params });
  return res.data ?? [];
}

export async function addAnggotaKegiatanEskul(
  jenisKegiatanId: string,
  siswaAkademikIds: string[]
): Promise<{ added: number; total: number } | undefined> {
  const res = await requestWithFallback<{ success: boolean; message?: string; data?: { added: number; total: number } }>(
    'post',
    `/attendance/anggota-kegiatan-eskul/${jenisKegiatanId}/add`,
    {
      data: { siswa_akademik_ids: siswaAkademikIds }
    }
  );
  return res?.data;
}

export async function removeAnggotaKegiatanEskul(anggotaId: string): Promise<void> {
  await requestWithFallback<void>('delete', `/attendance/anggota-kegiatan-eskul/member/${anggotaId}`);
}

export interface MoveAnggotaEskulResponse {
  moved: number;
  skipped: number;
  target_nama: string;
}

export async function moveAnggotaKegiatanEskul(
  anggotaIds: string[],
  targetJenisKegiatanId: string
): Promise<MoveAnggotaEskulResponse> {
  const res = await requestWithFallback<{ success: boolean; data: MoveAnggotaEskulResponse }>(
    'post',
    '/attendance/anggota-kegiatan-eskul/move',
    {
      data: {
        anggota_ids: anggotaIds,
        target_jenis_kegiatan_id: targetJenisKegiatanId,
      },
    }
  );
  return res.data;
}

export interface PullAnggotaEskulResponse {
  affected: number;
  skipped: number;
  mode: 'MOVE' | 'COPY';
  target_nama: string;
}

export async function pullAnggotaFromOtherEskul(
  targetJenisKegiatanId: string,
  sourceAnggotaIds: string[],
  mode: 'MOVE' | 'COPY' = 'MOVE'
): Promise<PullAnggotaEskulResponse> {
  const res = await requestWithFallback<{ success: boolean; data: PullAnggotaEskulResponse }>(
    'post',
    `/attendance/anggota-kegiatan-eskul/${targetJenisKegiatanId}/pull`,
    {
      data: {
        source_anggota_ids: sourceAnggotaIds,
        mode,
      },
    }
  );
  return res.data;
}

