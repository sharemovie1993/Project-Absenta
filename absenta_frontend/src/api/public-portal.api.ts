import axiosInstance from '../lib/axiosInstance';
import { resolveProfilePhotoUrl } from '../lib/utils';
import { standardApiCall } from './apiUtils';

/**
 * Kompresi gambar berita di sisi klien sebelum diunggah ke Storage Server:
 * - Resize proporsional maks 1440px (hemat storage hingga ~85-95%)
 * - Output JPEG (image/jpeg, quality 0.82) dengan latar putih agar 100% kompatibel
 *   dengan Meta Instagram Graph API & Facebook Page.
 * - GIF tidak dikompres agar animasi tetap terjaga.
 */
async function compressArticleImage(
  input: File | Blob,
  filename?: string,
  maxDimension = 1440,
  quality = 0.82
): Promise<{ blob: Blob; filename: string }> {
  const origName = filename || (input instanceof File ? input.name : `berita-${Date.now()}.jpg`);
  const mime = (input.type || '').toLowerCase();

  // Lewati GIF (agar animasi tidak hilang) atau file non-gambar
  if (mime === 'image/gif' || (mime && !mime.startsWith('image/'))) {
    return { blob: input, filename: origName };
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(input);
    const img = new Image();

    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve({ blob: input, filename: origName });
          return;
        }

        // Latar putih untuk PNG/WebP transparan agar konversi JPEG tetap bersih
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (compressed) => {
            URL.revokeObjectURL(objectUrl);
            if (!compressed) {
              resolve({ blob: input, filename: origName });
              return;
            }
            const baseName = origName.replace(/\.[^.]+$/, '') || `berita-${Date.now()}`;
            // Jika input sudah JPEG dan hasil kompresi malah lebih besar, pakai yang lebih kecil
            if (mime === 'image/jpeg' && compressed.size >= input.size) {
              resolve({ blob: input, filename: `${baseName}.jpg` });
              return;
            }
            resolve({ blob: compressed, filename: `${baseName}.jpg` });
          },
          'image/jpeg',
          quality
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve({ blob: input, filename: origName });
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ blob: input, filename: origName });
    };

    img.src = objectUrl;
  });
}

export interface PublicSchoolProfile {
  id: string;
  nama: string;
  npsn: string | null;
  jenjang: 'SD' | 'SMP' | 'SMA' | 'SMK' | string;
  akreditasi: string | null;
  kurikulum: string | null;
  alamat: string | null;
  kelurahan: string | null;
  kecamatan: string | null;
  kota: string | null;
  provinsi: string | null;
  kode_pos: string | null;
  telepon: string | null;
  email: string | null;
  website: string | null;
  kepala_sekolah: string | null;
  nip_kepala: string | null;
  logo_url: string | null;
  tahun_berdiri: number | null;
  subdomain: string | null;
  custom_domain: string | null;
  stats: {
    total_siswa: number;
    total_guru: number;
    total_jurusan: number;
    total_mitra_industri: number;
    total_fasilitas: number;
  };
  web_config: {
    theme_color: string;
    hero_title: string;
    hero_subtitle: string;
    hero_images: string[];
    sambutan_kepsek: string | null;
    foto_kepsek: string | null;
    visi: string | null;
    misi: string[];
    social_links: {
      instagram?: string;
      facebook?: string;
      youtube?: string;
      tiktok?: string;
    };
    ppdb_active: boolean;
    ppdb_url?: string;
    ppdb_announcement?: string;
    graduation_announce_active: boolean;
    graduation_announce_date?: string | null;
    tefa_whatsapp?: string | null;
  };
}

export interface PublicStaffMember {
  id: string;
  nama_guru: string;
  nip: string | null;
  foto: string | null;
  jenis_kelamin: string | null;
  jabatan: string | null;
  pendidikan_terakhir: string | null;
  jenis_ptk: string;
  mata_pelajaran: string[];
}

export interface PublicProgram {
  id: string;
  nama: string;
  kode: string | null;
  singkatan: string | null;
  warna: string | null;
  logo_url: string | null;
  program_keahlian: string | null;
  durasi_jurusan: string | null;
  jumlah_kelas: number;
}

export interface PublicJurusanStudentSeat {
  id: string;
  nama: string;
  jenis_kelamin: string | null;
  foto: string | null;
}

export interface PublicJurusanRombel {
  id: string;
  nama_kelas: string;
  tingkat: number;
  wali_kelas: { nama: string; foto: string | null } | null;
  total_siswa: number;
  laki: number;
  perempuan: number;
  students: PublicJurusanStudentSeat[];
}

export interface PublicJurusanKurikulumItem {
  nama: string;
  kode: string | null;
  kelompok: string;
  jp_x: number;
  jp_xi: number;
  jp_xii: number;
  urutan: number;
}

export interface PublicJurusanDudiItem {
  id: string;
  nama: string;
  bidang: string | null;
  logo_url: string | null;
  alamat: string | null;
  siswa_aktif: number;
  siswa_selesai: number;
  kuota_pkl: number;
}

export interface PublicJurusanPrestasiItem {
  id: string;
  nama_prestasi: string;
  kategori: string;
  tanggal: string;
  nama_siswa: string;
  nama_kelas: string | null;
  keterangan: string | null;
  foto_url: string | null;
}

export interface PublicJurusanUkkSummary {
  total_peserta: number;
  kompeten_count: number;
  sangat_kompeten_count: number;
  kompeten_pct: number;
  mitra_penguji: string[];
}

export interface PublicJurusanTefaItem {
  id: string;
  nama_proyek: string;
  deskripsi: string | null;
  status_proyek: string;
  mitra_nama: string | null;
}

export interface PublicJurusanEskulItem {
  id: string;
  nama: string;
  slug: string;
  total_anggota: number;
}

export interface PublicJurusanAlumniItem {
  id: string;
  nama: string;
  foto: string | null;
  kelas_terakhir: string | null;
  tahun_lulus: number | null;
  status_bmw: 'BEKERJA' | 'KULIAH' | 'WIRAUSAHA' | 'MENCARI_KERJA' | 'ALUMNI';
  status_label: string;
  instansi: string | null;
  posisi_atau_prodi: string | null;
}

export interface PublicJurusanAlumniSection {
  total_alumni: number;
  total_tracer: number;
  bekerja_count: number;
  kuliah_count: number;
  wirausaha_count: number;
  mencari_kerja_count: number;
  bekerja_pct: number;
  kuliah_pct: number;
  wirausaha_pct: number;
  serapan_total_pct: number;
  tahun_lulus_options: number[];
  items: PublicJurusanAlumniItem[];
}

export interface PublicJurusanDetail {
  jurusan: {
    id: string;
    nama: string;
    kode: string | null;
    singkatan: string | null;
    warna: string | null;
    logo_url: string | null;
    brochure_url: string | null;
    durasi_jurusan: string | null;
    program_keahlian: string | null;
  };
  summary: {
    total_rombel: number;
    total_siswa: number;
    siswa_laki: number;
    siswa_perempuan: number;
    total_guru: number;
    total_fasilitas: number;
    total_alumni: number;
  };
  pengelola: Array<{
    nama: string;
    jabatan: string;
    kode_jabatan: string;
    foto: string | null;
  }>;
  guru_produktif: Array<{
    id: string;
    nama: string;
    foto: string | null;
    mapel: string[];
  }>;
  mapel_produktif: Array<{
    nama: string;
    kode: string | null;
    kelompok?: string | null;
  }>;
  struktur_kurikulum?: PublicJurusanKurikulumItem[];
  rombel_list: PublicJurusanRombel[];
  fasilitas: Array<{
    id: string;
    nama: string;
    deskripsi: string | null;
    total_aset: number;
    sample_assets: string[];
  }>;
  articles: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    cover_image: string | null;
    excerpt: string | null;
    published_at: string;
  }>;
  alumni?: PublicJurusanAlumniSection;
  dudi_pkl?: {
    total_mitra: number;
    total_siswa_pkl_aktif: number;
    total_siswa_pkl_selesai: number;
    mitra_list: PublicJurusanDudiItem[];
  };
  prestasi?: PublicJurusanPrestasiItem[];
  ukk?: PublicJurusanUkkSummary;
  tefa?: {
    whatsapp: string | null;
    projects: PublicJurusanTefaItem[];
  };
  eskul_binaan?: PublicJurusanEskulItem[];
}

export interface PublicEskulMember {
  id: string;
  nama: string;
  jenis_kelamin: string | null;
  foto: string | null;
  kelas: string | null;
  tingkat: number | null;
  jurusan: string | null;
}

export interface PublicEskulPengurus {
  jabatan: string;
  nama: string;
  kelas?: string | null;
  foto?: string | null;
}

export interface PublicEskulProker {
  id: string;
  judul: string;
  kategori: string;
  deskripsi: string | null;
  tanggal_mulai: string;
  tanggal_selesai: string | null;
  lokasi: string | null;
  penanggung_jawab: string | null;
  status: string;
  foto_url: string | null;
}

export interface PublicEskulJurnal {
  id: string;
  tanggal: string;
  materi: string;
  ringkasan: string | null;
  lokasi: string | null;
  jumlah_hadir: number;
  foto_urls: string[];
  pembina_nama: string | null;
}

export type PembiasaanRange = 'month' | 'semester' | 'year';

export interface PublicPembiasaanAnalytics {
  active_range: PembiasaanRange;
  active_month: string | null;
  period_label: string;
  available_months: Array<{ value: string; label: string }>;
  total_sesi: number;
  total_record: number;
  hadir_count: number;
  sakit_count: number;
  izin_count: number;
  alpa_count: number;
  kehadiran_pct: number;
  total_kelas_terlibat: number;
  trend_harian: Array<{
    tanggal: string;
    label: string;
    hadir: number;
    total: number;
    kehadiran_pct: number;
  }>;
  sebaran_tingkat: Array<{
    tingkat: number;
    label: string;
    hadir: number;
    total: number;
    kehadiran_pct: number;
  }>;
  top_kelas: Array<{
    nama_kelas: string;
    hadir: number;
    total: number;
    kehadiran_pct: number;
  }>;
  ketarunaan_pillars: {
    total_dinilai: number;
    avg_samapta: number;
    avg_pbb: number;
    avg_disiplin: number;
    avg_mental: number;
    avg_akhir: number;
    predikat_pct: { A: number; B: number; C: number; D: number };
  } | null;
  sibling_pembiasaan: Array<{
    id: string;
    nama: string;
    slug: string;
  }>;
}

export interface PublicEskulDetail {
  eskul: {
    id: string;
    nama: string;
    slug: string;
    tipe: string;
    logo_url?: string | null;
    is_registration_locked: boolean;
    jurusan: { id: string; nama: string; kode: string | null; singkatan: string | null } | null;
  };
  jadwal: Array<{
    hari: string[];
    waktu_mulai: string;
    waktu_selesai: string | null;
  }>;
  summary: {
    total_anggota: number;
    anggota_laki: number;
    anggota_perempuan: number;
    total_pertemuan: number;
    avg_hadir: number | null;
    proker_total: number;
    proker_terlaksana: number;
    proker_berjalan: number;
    proker_rencana: number;
    total_prestasi: number;
  };
  sebaran_tingkat: Array<{
    tingkat: number;
    label: string;
    total: number;
    laki: number;
    perempuan: number;
  }>;
  sebaran_jurusan: Array<{
    nama: string;
    kode: string | null;
    total: number;
  }>;
  pembina: Array<{
    nama: string;
    jabatan: string;
    foto: string | null;
  }>;
  pengurus_siswa: PublicEskulPengurus[];
  members: PublicEskulMember[];
  proker_list: PublicEskulProker[];
  jurnal_list: PublicEskulJurnal[];
  pertemuan_trend: Array<{ tanggal: string; jumlah_hadir: number }>;
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
  prestasi: Array<{
    id: string;
    nama_prestasi: string;
    kategori: string;
    tanggal: string;
    nama_siswa: string;
    nama_kelas: string | null;
    keterangan: string | null;
  }>;
  articles: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    cover_image: string | null;
    excerpt: string | null;
    published_at: string;
  }>;
  pembiasaan_analytics?: PublicPembiasaanAnalytics | null;
}

export interface PublicAchievement {
  id: string;
  nama_prestasi: string;
  kategori: string;
  tanggal: string;
  keterangan: string | null;
  nama_siswa: string;
  nama_kelas: string | null;
}

export interface PublicTracerStats {
  total_alumni: number;
  bekerja_count: number;
  kuliah_count: number;
  wirausaha_count: number;
  mencari_kerja_count: number;
  bekerja_pct: number;
  kuliah_pct: number;
  wirausaha_pct: number;
  serapan_total_pct: number;
  highlight_destinations: Array<{
    nama_alumni: string;
    tahun_lulus: number;
    status: string;
    instansi: string;
    posisi_atau_prodi: string;
  }>;
}

export interface PublicPklDistribution {
  total_siswa_pkl_aktif: number;
  total_dudi_aktif: number;
  placements: Array<{
    mitra_id: string;
    nama_mitra: string;
    bidang: string | null;
    alamat: string | null;
    kompetensi_keahlian: string | null;
    jumlah_siswa: number;
    kuota_pkl: number;
  }>;
}

export interface PublicHubinData {
  mitra: Array<{
    id: string;
    nama: string;
    bidang: string | null;
    logo_url: string | null;
    kompetensi_keahlian: string | null;
    alamat: string | null;
  }>;
  lowongan: Array<{
    id: string;
    perusahaan_nama: string;
    judul_posisi: string;
    deskripsi: string;
    persyaratan: string;
    kuota: number;
    tanggal_tutup: string;
  }>;
  tefa_projects: Array<{
    id: string;
    nama_proyek: string;
    deskripsi: string | null;
    status_proyek: string;
    nilai_kontrak: number | null;
    mitra_nama: string | null;
  }>;
  tracer_study?: PublicTracerStats;
  pkl_distribution?: PublicPklDistribution;
}

export interface PublicFacility {
  id: string;
  nama: string;
  deskripsi: string | null;
  unit_jurusan: string | null;
  image_url: string | null;
}

export type ArticleDivisionSource =
  | 'HUMAS'
  | 'HUBIN'
  | 'KURIKULUM'
  | 'KESISWAAN'
  | 'SARPRAS'
  | 'BPBK'
  | 'KAPROG'
  | 'EKSKUL'
  | 'TU'
  | 'KEPSEK';

export type ArticleApprovalStatus = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

export interface PublicArticleSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  cover_image: string | null;
  category: string;
  source_division?: string;
  approval_status?: ArticleApprovalStatus;
  rejection_note?: string | null;
  is_published?: boolean;
  author_name: string;
  created_by_id?: string | null;
  reviewed_by_id?: string | null;
  reviewed_at?: string | null;
  published_at: string;
  event_date: string | null;
  views_count: number;
  fb_post_id?: string | null;
  ig_media_id?: string | null;
  social_post_status?: string | null;
  social_post_log?: string | null;
  social_posted_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface SocialAutoPostConfig {
  enabled: boolean;
  auto_on_approve: boolean;
  fb_page_id: string;
  ig_account_id: string;
  has_access_token: boolean;
  access_token_masked: string;
  default_hashtags: string;
}

export interface SocialConnectionTestResult {
  facebook: { configured: boolean; connected: boolean; name?: string; error?: string };
  instagram: { configured: boolean; connected: boolean; username?: string; error?: string };
}

export interface PublicArticleDetail extends PublicArticleSummary {
  content: string;
}

export interface ManageArticlesResponse {
  success: boolean;
  data: PublicArticleDetail[];
  total: number;
  page: number;
  total_pages: number;
  summary: {
    total: number;
    draft: number;
    pending_review: number;
    approved: number;
    rejected: number;
  };
  actor?: {
    can_approve: boolean;
    allowed_divisions: ArticleDivisionSource[] | 'ALL';
  };
}

export interface DocumentVerificationResult {
  valid: boolean;
  jenis_dokumen: string;
  nomor_dokumen: string;
  nama_siswa: string;
  nisn: string | null;
  kelas?: string;
  predikat?: string;
  status_kelulusan?: string;
  mitra_penguji?: string;
  tanggal_terbit?: string;
  tanggal_lulus?: string;
}

export interface PublicLivePulse {
  tanggal: string;
  tahun_ajaran: string;
  semester: string;
  indeks_kehadiran_siswa: number;
  indeks_kehadiran_guru: number;
  sesi_kbm_terlaksana_pct: number;
  status_pembiasaan_pagi: string;
  agenda_hari_ini: string;
  total_rombel_aktif: number;
}

export interface PublicCalendarEvent {
  id: string;
  judul: string;
  jenis: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  keterangan: string | null;
}

export interface PublicEkskulItem {
  id: string;
  nama: string;
  tipe: string;
  logo_url?: string | null;
  jadwal_hari: string[];
  waktu_mulai: string | null;
  waktu_selesai: string | null;
  jumlah_anggota: number;
}

export interface PublicCalendarAndEkskul {
  tahun_ajaran: string;
  calendar: PublicCalendarEvent[];
  ekskul: PublicEkskulItem[];
}

export interface PublicGraduationResult {
  found: boolean;
  is_open: boolean;
  release_date: string | null;
  message?: string;
  data?: {
    nama_siswa: string;
    nis: string;
    nisn: string | null;
    kelas: string | null;
    jurusan: string | null;
    nomor_skl: string;
    status_kelulusan: string;
    rata_rata_nilai: number;
    tanggal_lulus: string;
    catatan: string | null;
  };
}

export interface PublicGuestBookTicket {
  ticket_code: string;
  nama_tamu: string;
  instansi_tamu: string;
  keperluan_tamu: string;
  pejabat_dituju: string;
  waktu_akses: string;
  kategori_buku: string;
}

export interface PublicCurriculumSubject {
  id: string;
  mapel_id?: string;
  nama_mapel: string;
  kode_mapel: string | null;
  tingkat: number;
  kelompok: string;
  jp_per_minggu: number;
  jurusan_id: string | null;
  nama_jurusan: string | null;
  urutan?: number;
}

export interface PublicCurriculumJurusan {
  id: string;
  nama: string;
  kode: string | null;
  singkatan: string | null;
  program_keahlian: string | null;
  bidang_keahlian: string | null;
}

export interface PublicP5ProjectItem {
  id: string;
  judul: string;
  deskripsi: string | null;
  tahun_ajaran: string;
  semester: string;
  jumlah_fasilitator: number;
  dimensi_fokus: string[];
}

export interface PublicCurriculumAndP5 {
  tahun_ajaran: string;
  jenjang?: string;
  karakteristik_kosp: string | null;
  subjects: PublicCurriculumSubject[];
  jurusans?: PublicCurriculumJurusan[];
  header_info?: {
    name: string;
    logo_url: string | null;
    logo_daerah_url: string | null;
    address: string;
    phone: string;
    email: string;
    website: string;
    nama_dinas_atas: string;
    nama_dinas_bawah: string;
    nama_cabang_dinas: string;
    print_header_lines?: any;
  };
  signers?: {
    kepsek_nama: string;
    kepsek_nip: string;
    waka_kurikulum_nama: string;
    waka_kurikulum_nip: string;
    kota: string;
  };
  p5_projects: PublicP5ProjectItem[];
}

export interface PublicClassScheduleSlot {
  id: string;
  hari: string;
  slot_index: number;
  jam_mulai: string;
  jam_selesai: string;
  nama_mapel: string;
  nama_guru: string;
  nama_ruangan: string | null;
  jenis_kegiatan: string;
}

export interface PublicScheduleOverview {
  tahun_ajaran: string;
  semester: string;
  classes: Array<{
    id: string;
    nama_kelas: string;
    tingkat: number;
    nama_jurusan: string | null;
  }>;
  rooms: Array<{
    id: string;
    nama_ruangan: string;
    kode_ruangan: string | null;
    jenis_ruangan: string;
    kapasitas: number;
  }>;
  selected_class_id: string | null;
  schedules: PublicClassScheduleSlot[];
}

export interface PublicPpidDocument {
  id: string;
  nomor_dokumen: string;
  judul: string;
  kategori: string;
  ringkasan: string | null;
  tanggal_publikasi: string;
  file_url: string | null;
  ukuran_info: string;
}

export interface PublicAspirasiTicket {
  ticket_code: string;
  kategori: string;
  pengirim: string;
  tanggal: string;
  status: string;
  pesan_konfirmasi: string;
}

export interface PublicOrgMember {
  id: string;
  jabatan_kode: string;
  jabatan_nama: string;
  nama_pejabat: string;
  nip: string | null;
  foto: string | null;
  unit_label: string | null;
  urutan: number;
}

export interface PublicSpatialMap {
  id: string;
  nama_denah: string;
  tipe?: string;
  gedung: string;
  lantai: number;
  canvas_width?: number;
  canvas_height?: number;
  grid_size?: number;
  is_active?: boolean;
  elements: Array<any>;
}

export interface PublicELibraryModule {
  id: string;
  judul: string;
  jenis: string;
  nama_mapel: string;
  nama_guru: string;
  fase_tingkat: string;
  total_jp: number;
  deskripsi: string;
  file_url: string;
}

export interface PublicCoopProduct {
  id: string;
  kode: string;
  nama: string;
  kategori: string;
  harga: number;
  satuan: string;
  stok_status: string;
  deskripsi: string | null;
}

export interface PublicWave4Ecosystem {
  organization: PublicOrgMember[];
  organization_tree?: Record<string, any[]>;
  organization_jurusans?: Record<string, string>;
  organization_jenjang?: string;
  spatial_maps: PublicSpatialMap[];
  elibrary: PublicELibraryModule[];
  koperasi: {
    categories: string[];
    products: PublicCoopProduct[];
  };
}

export interface PublicTicketTrackResult {
  found: boolean;
  ticket_code: string;
  jenis_layanan: string;
  nama_pemohon: string;
  unit_tujuan: string;
  tanggal_pengajuan: string;
  status_terkini: string;
  tahapan: Array<{
    label: string;
    waktu: string;
    selesai: boolean;
  }>;
  catatan_tindak_lanjut: string;
}

// ── Sekolah dalam Angka (insight publik, agregat tanpa identitas) ──
export type PublicInsightBlockKey =
  | 'attendance'
  | 'academic'
  | 'achievements'
  | 'vocational'
  | 'ketarunaan'
  | 'kaih'
  | 'ekologi'
  | 'eskul';
export type PublicInsightToggles = Record<PublicInsightBlockKey, boolean>;

export interface PublicInsightEnvelope<T> {
  enabled: boolean;
  as_of: string;
  stats: T | null;
}

export interface PublicKaihStats {
  period_label: string;
  total_entries: number;
  participating_students: number;
  verified_pct: number;
  avg_skor_harian: number;
  habits: Array<{ key: string; label: string; pct: number }>;
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
  weekly_trend: Array<{ week: string; entries: number; avg_skor: number }>;
}

export interface PublicEkologiStats {
  period_label: string;
  zona_aktif: number;
  kader_aktif: number;
  total_inspeksi: number;
  avg_skor_inspeksi: number | null;
  inspeksi_aspek: {
    kebersihan: number;
    sanitasi: number;
    air: number;
    energi: number;
  } | null;
  bank_sampah: {
    total_kg: number;
    total_transaksi: number;
    by_jenis: Array<{ jenis: string; label: string; kg: number }>;
  };
  tanaman: {
    total_pohon: number;
    sehat_count: number;
  };
  aksi_verified: {
    total: number;
    by_aspek: Array<{ aspek: string; label: string; count: number }>;
  };
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
}

export interface PublicEskulItemSummary {
  id: string;
  slug: string;
  nama: string;
  jurusan_nama: string | null;
  anggota_count: number;
  pertemuan_count: number;
  avg_hadir: number | null;
  proker_total: number;
  proker_terlaksana: number;
}

export interface PublicEskulGlobalStats {
  period_label: string;
  total_eskul_aktif: number;
  total_keanggotaan: number;
  total_pertemuan: number;
  proker_total: number;
  proker_terlaksana: number;
  proker_terlaksana_pct: number | null;
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
  items: PublicEskulItemSummary[];
}

export interface PublicEskulDetailStats {
  id: string;
  slug: string;
  nama: string;
  jurusan_nama: string | null;
  period_label: string;
  jadwal: Array<{ hari: string[]; waktu_mulai: string; waktu_selesai: string | null }>;
  anggota_count: number;
  pertemuan_count: number;
  avg_hadir: number | null;
  proker_by_status: {
    terlaksana: number;
    berjalan: number;
    rencana: number;
    total: number;
  };
  proker_by_kategori: Array<{ kategori: string; label: string; count: number }>;
  predikat_pct: { A: number; B: number; C: number; D: number } | null;
  pertemuan_trend: Array<{ tanggal: string; jumlah_hadir: number }>;
}

export interface PublicInsightAttendance {
  kbm_pct: number | null;
  non_kbm_pct: number | null;
  trend: Array<{ bucket: string; kbm_pct: number | null; non_kbm_pct: number | null }>;
}

export interface PublicInsightAcademic {
  period_label: string | null;
  avg_score: number | null;
  pass_rate_pct: number | null;
  distribution_pct: { unggul: number; baik: number; tuntas: number; belum_tuntas: number };
}

export interface PublicInsightVocational {
  pkl: { total: number; selesai: number; aktif: number; mitra: number } | null;
  ukk: { certified: number; kompeten_pct: number | null } | null;
  tracer: {
    alumni_total: number;
    responded: number;
    absorption_pct: number | null;
    bekerja_pct: number;
    kuliah_pct: number;
    wirausaha_pct: number;
    lainnya_pct: number;
  } | null;
}

export interface PublicInsightKetarunaan {
  period_label: string | null;
  mode_pelatihan: string | null;
  total_taruna: number;
  avg_nilai_akhir: number | null;
  predikat_pct: { A: number; B: number; C: number; D: number };
  pilar_avg: { samapta: number; pbb: number; disiplin: number; mental: number };
}

export interface PublicSchoolInsight {
  as_of: string;
  period: { label: string; start: string; end: string };
  enabled: PublicInsightToggles;
  attendance: PublicInsightAttendance | null;
  academic: PublicInsightAcademic | null;
  achievements: { total_prestasi: number } | null;
  vocational: PublicInsightVocational | null;
  ketarunaan: PublicInsightKetarunaan | null;
}

export const publicPortalApi = {
  getInsight: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicSchoolInsight }>(
      () => axiosInstance.get(`/public/portal/${slug}/insight`),
      'publicPortalApi.getInsight'
    ),

  getInsightKetarunaan: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicInsightEnvelope<PublicInsightKetarunaan> }>(
      () => axiosInstance.get(`/public/portal/${slug}/insight/ketarunaan`),
      'publicPortalApi.getInsightKetarunaan'
    ),

  getInsightKaih: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicInsightEnvelope<PublicKaihStats> }>(
      () => axiosInstance.get(`/public/portal/${slug}/insight/kaih`),
      'publicPortalApi.getInsightKaih'
    ),

  getInsightEkologi: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicInsightEnvelope<PublicEkologiStats> }>(
      () => axiosInstance.get(`/public/portal/${slug}/insight/ekologi`),
      'publicPortalApi.getInsightEkologi'
    ),

  getInsightEskulGlobal: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicInsightEnvelope<PublicEskulGlobalStats> }>(
      () => axiosInstance.get(`/public/portal/${slug}/insight/eskul`),
      'publicPortalApi.getInsightEskulGlobal'
    ),

  getInsightEskulDetail: (slug: string, eskulSlug: string) =>
    standardApiCall<{ success: boolean; data: PublicInsightEnvelope<PublicEskulDetailStats> }>(
      () => axiosInstance.get(`/public/portal/${slug}/insight/eskul/${encodeURIComponent(eskulSlug)}`),
      'publicPortalApi.getInsightEskulDetail'
    ),

  getInsightToggles: () =>
    standardApiCall<{ success: boolean; data: PublicInsightToggles }>(
      () => axiosInstance.get('/public/portal/manage/insight'),
      'publicPortalApi.getInsightToggles'
    ),

  saveInsightToggles: (data: Partial<PublicInsightToggles>) =>
    standardApiCall<{ success: boolean; message: string; data: PublicInsightToggles }>(
      () => axiosInstance.post('/public/portal/manage/insight', data),
      'publicPortalApi.saveInsightToggles'
    ),

  getProfile: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicSchoolProfile }>(
      () => axiosInstance.get(`/public/portal/${slug}/profile`),
      'publicPortalApi.getProfile'
    ),

  getEcosystem: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicWave4Ecosystem }>(
      () => axiosInstance.get(`/public/portal/${slug}/ecosystem`),
      'publicPortalApi.getEcosystem'
    ),

  trackTicket: (slug: string, code: string) =>
    standardApiCall<{ success: boolean; data: PublicTicketTrackResult }>(
      () => axiosInstance.get(`/public/portal/${slug}/track-ticket/${encodeURIComponent(code)}`),
      'publicPortalApi.trackTicket'
    ),

  getLivePulse: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicLivePulse }>(
      () => axiosInstance.get(`/public/portal/${slug}/live-pulse`),
      'publicPortalApi.getLivePulse'
    ),

  getCalendarAndEkskul: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicCalendarAndEkskul }>(
      () => axiosInstance.get(`/public/portal/${slug}/calendar-ekskul`),
      'publicPortalApi.getCalendarAndEkskul'
    ),

  getCurriculumAndP5: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicCurriculumAndP5 }>(
      () => axiosInstance.get(`/public/portal/${slug}/curriculum-p5`),
      'publicPortalApi.getCurriculumAndP5'
    ),

  getClassSchedule: (slug: string, kelasId?: string) =>
    standardApiCall<{ success: boolean; data: PublicScheduleOverview }>(
      () => axiosInstance.get(`/public/portal/${slug}/class-schedule`, { params: kelasId ? { kelas_id: kelasId } : undefined }),
      'publicPortalApi.getClassSchedule'
    ),

  getPublicDocuments: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicPpidDocument[]; count: number }>(
      () => axiosInstance.get(`/public/portal/${slug}/ppid-docs`),
      'publicPortalApi.getPublicDocuments'
    ),

  getStaff: (slug: string, query?: { jenis_ptk?: string; search?: string }) =>
    standardApiCall<{ success: boolean; data: PublicStaffMember[]; count: number }>(
      () => axiosInstance.get(`/public/portal/${slug}/staff`, { params: query }),
      'publicPortalApi.getStaff'
    ),

  getPrograms: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicProgram[]; count: number }>(
      () => axiosInstance.get(`/public/portal/${slug}/programs`),
      'publicPortalApi.getPrograms'
    ),

  getJurusanDetail: (slug: string, jurusanKey: string) =>
    standardApiCall<{ success: boolean; data: PublicJurusanDetail }>(
      () => axiosInstance.get(`/public/portal/${slug}/jurusan/${encodeURIComponent(jurusanKey)}`),
      'publicPortalApi.getJurusanDetail'
    ),

  getEskulDetail: (
    slug: string,
    eskulKey: string,
    params?: { range?: PembiasaanRange; month?: string | null }
  ) =>
    standardApiCall<{ success: boolean; data: PublicEskulDetail }>(
      () =>
        axiosInstance.get(`/public/portal/${slug}/eskul/${encodeURIComponent(eskulKey)}`, {
          params: {
            ...(params?.range ? { range: params.range } : {}),
            ...(params?.month ? { month: params.month } : {}),
          },
        }),
      'publicPortalApi.getEskulDetail'
    ),

  getAchievements: (slug: string, limit = 12) =>
    standardApiCall<{ success: boolean; data: PublicAchievement[]; count: number }>(
      () => axiosInstance.get(`/public/portal/${slug}/achievements`, { params: { limit } }),
      'publicPortalApi.getAchievements'
    ),

  getHubin: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicHubinData }>(
      () => axiosInstance.get(`/public/portal/${slug}/hubin`),
      'publicPortalApi.getHubin'
    ),

  getFacilities: (slug: string) =>
    standardApiCall<{ success: boolean; data: PublicFacility[]; count: number }>(
      () => axiosInstance.get(`/public/portal/${slug}/facilities`),
      'publicPortalApi.getFacilities'
    ),

  getArticles: (slug: string, params?: { category?: string; page?: number; limit?: number; search?: string }) =>
    standardApiCall<{ success: boolean; data: PublicArticleSummary[]; total: number; page: number; total_pages: number }>(
      () => axiosInstance.get(`/public/portal/${slug}/articles`, { params }),
      'publicPortalApi.getArticles'
    ),

  getArticleDetail: (slug: string, articleSlug: string) =>
    standardApiCall<{ success: boolean; data: PublicArticleDetail }>(
      () => axiosInstance.get(`/public/portal/${slug}/articles/${articleSlug}`),
      'publicPortalApi.getArticleDetail'
    ),

  verifyDocument: (slug: string, docType: string, code: string) =>
    standardApiCall<{ success: boolean; data: DocumentVerificationResult }>(
      () => axiosInstance.get(`/public/portal/${slug}/verify/${docType}/${encodeURIComponent(code)}`),
      'publicPortalApi.verifyDocument'
    ),

  checkGraduation: (slug: string, nisnOrNis: string) =>
    standardApiCall<{ success: boolean; data: PublicGraduationResult }>(
      () => axiosInstance.post(`/public/portal/${slug}/graduation-check`, { nisn: nisnOrNis }),
      'publicPortalApi.checkGraduation'
    ),

  submitGuestBook: (
    slug: string,
    payload: {
      nama_tamu: string;
      instansi_tamu?: string;
      keperluan_tamu: string;
      kontak_tamu?: string;
      pejabat_dituju?: string;
      kategori_buku?: string;
      jabatan_tamu?: string;
      nomor_surat_tugas?: string;
      pesan_kesan?: string;
    }
  ) =>
    standardApiCall<{ success: boolean; data: PublicGuestBookTicket; message: string }>(
      () => axiosInstance.post(`/public/portal/${slug}/guestbook`, payload),
      'publicPortalApi.submitGuestBook'
    ),

  submitAspirasi: (
    slug: string,
    payload: {
      nama_pengirim?: string;
      peran_pengirim?: string;
      kategori_aspirasi: string;
      isi_laporan: string;
      is_anonim?: boolean;
    }
  ) =>
    standardApiCall<{ success: boolean; data: PublicAspirasiTicket; message: string }>(
      () => axiosInstance.post(`/public/portal/${slug}/aspirasi`, payload),
      'publicPortalApi.submitAspirasi'
    ),

  // ── CMS Management API (Admin, Humas & Divisi Sekolah) ──
  saveWebConfig: (data: any) =>
    standardApiCall<{ success: boolean; message: string }>(
      () => axiosInstance.post('/public/portal/manage/config', data),
      'publicPortalApi.saveWebConfig'
    ),

  getManageArticles: (params?: {
    source_division?: string;
    approval_status?: string;
    category?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) =>
    standardApiCall<ManageArticlesResponse>(
      () => axiosInstance.get('/public/portal/manage/articles', { params }),
      'publicPortalApi.getManageArticles'
    ),

  createArticle: (data: any) =>
    standardApiCall<{ success: boolean; data: any; message: string }>(
      () => axiosInstance.post('/public/portal/manage/articles', data),
      'publicPortalApi.createArticle'
    ),

  updateArticle: (id: string, data: any) =>
    standardApiCall<{ success: boolean; data: any; message: string }>(
      () => axiosInstance.put(`/public/portal/manage/articles/${id}`, data),
      'publicPortalApi.updateArticle'
    ),

  submitArticleForReview: (id: string) =>
    standardApiCall<{ success: boolean; data: any; message: string }>(
      () => axiosInstance.post(`/public/portal/manage/articles/${id}/submit`),
      'publicPortalApi.submitArticleForReview'
    ),

  reviewArticle: (
    id: string,
    payload: { action: 'APPROVE' | 'REJECT'; rejection_note?: string; post_to_social?: boolean }
  ) =>
    standardApiCall<{ success: boolean; data: any; social?: any; message: string }>(
      () => axiosInstance.post(`/public/portal/manage/articles/${id}/review`, payload),
      'publicPortalApi.reviewArticle'
    ),

  postArticleToSocial: (id: string, payload?: { facebook?: boolean; instagram?: boolean }) =>
    standardApiCall<{ success: boolean; data: any; message: string }>(
      () => axiosInstance.post(`/public/portal/manage/articles/${id}/social-post`, payload || {}),
      'publicPortalApi.postArticleToSocial'
    ),

  getSocialConfig: () =>
    standardApiCall<{ success: boolean; data: SocialAutoPostConfig }>(
      () => axiosInstance.get('/public/portal/manage/social-config'),
      'publicPortalApi.getSocialConfig'
    ),

  saveSocialConfig: (payload: {
    enabled?: boolean;
    auto_on_approve?: boolean;
    fb_page_id?: string;
    ig_account_id?: string;
    access_token?: string;
    clear_access_token?: boolean;
    default_hashtags?: string;
  }) =>
    standardApiCall<{ success: boolean; data: SocialAutoPostConfig; message: string }>(
      () => axiosInstance.post('/public/portal/manage/social-config', payload),
      'publicPortalApi.saveSocialConfig'
    ),

  testSocialConnection: () =>
    standardApiCall<{ success: boolean; data: SocialConnectionTestResult }>(
      () => axiosInstance.post('/public/portal/manage/social-config/test'),
      'publicPortalApi.testSocialConnection'
    ),

  uploadArticleImage: async (file: File | Blob, filename?: string): Promise<string> => {
    const processed = await compressArticleImage(file, filename, 1440, 0.82);
    const formData = new FormData();
    formData.append('file', processed.blob, processed.filename);
    const res = await axiosInstance.post('/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const url = res.data?.data?.url || res.data?.url;
    if (!url) throw new Error('Gagal mendapatkan URL gambar dari Storage Service');
    return resolveProfilePhotoUrl(url);
  },

  deleteArticle: (id: string) =>
    standardApiCall<{ success: boolean; message: string }>(
      () => axiosInstance.delete(`/public/portal/manage/articles/${id}`),
      'publicPortalApi.deleteArticle'
    ),
};
