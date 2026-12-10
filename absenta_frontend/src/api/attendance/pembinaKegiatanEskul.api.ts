import { requestWithFallback } from '../apiUtils';

export interface PembinaKegiatanEskulItem {
  id: string;
  guru_id: string;
  nip: string;
  nama_guru: string;
  joined_at: string;
  eskul_id?: string;
  eskul_nama?: string;
  jenis_kegiatan_id?: string | null;
  nama_kegiatan?: string;
  is_leader?: boolean;
  assignment_flag?: string | null;
  custom_title?: string | null;
}

export interface AddPembinaEskulOptions {
  assignment_flag?: string;
  custom_title?: string;
  is_leader?: boolean;
}

export interface GuruPickerItem {
  id: string;
  nip: string;
  nama_guru: string;
}

export async function getPembinaKegiatanEskul(
  jenisKegiatanId: string = 'ALL',
  tahunPelajaranId?: string
): Promise<PembinaKegiatanEskulItem[]> {
  const targetId = jenisKegiatanId || 'ALL';
  const params: Record<string, string> = {};
  if (tahunPelajaranId) params.tahun_pelajaran_id = tahunPelajaranId;
  const res = await requestWithFallback<{ success: boolean; data: PembinaKegiatanEskulItem[] }>(
    'get',
    `/attendance/pembina-kegiatan-eskul/${targetId}`,
    { params }
  );
  return res.data ?? [];
}

export async function getGuruPickerList(search?: string): Promise<GuruPickerItem[]> {
  const params: Record<string, string> = {};
  if (search) params.search = search;
  const res = await requestWithFallback<{ success: boolean; data: GuruPickerItem[] }>('get', '/attendance/pembina-kegiatan-eskul/guru-picker', { params });
  return res.data ?? [];
}

export async function addPembinaKegiatanEskul(
  jenisKegiatanId: string,
  guruIds: string[],
  tahunPelajaranId?: string,
  options?: AddPembinaEskulOptions
): Promise<void> {
  await requestWithFallback<void>('post', `/attendance/pembina-kegiatan-eskul/${jenisKegiatanId}/add`, {
    data: {
      guru_ids: guruIds,
      ...(tahunPelajaranId ? { tahun_pelajaran_id: tahunPelajaranId } : {}),
      ...(options?.assignment_flag !== undefined ? { assignment_flag: options.assignment_flag } : {}),
      ...(options?.custom_title !== undefined ? { custom_title: options.custom_title } : {}),
      ...(options?.is_leader !== undefined ? { is_leader: options.is_leader } : {}),
    }
  });
}

export async function removePembinaKegiatanEskul(pembinaId: string): Promise<void> {
  await requestWithFallback<void>('delete', `/attendance/pembina-kegiatan-eskul/member/${pembinaId}`);
}
