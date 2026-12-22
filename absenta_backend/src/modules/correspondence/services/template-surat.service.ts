/**
 * template-surat.service.ts
 * Layanan CRUD Template Surat Dinamis.
 *
 * Fitur:
 * - CRUD template surat dengan validasi tenant-scoped.
 * - Render template: mengganti variabel {{nama_siswa}}, {{kelas}}, {{tanggal}}, dll.
 * - Daftar variabel yang didukung setiap template tersimpan di kolom variabel_list (JSON).
 */

import { prisma } from '../../../utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { z } from 'zod';

const TEMPLATE_SURAT_CACHE_TTL = 300; // 5 menit

// ─── Validation Schema ────────────────────────────────────────────────────────

export const CreateTemplateSuratSchema = z.object({
  nama_template: z.string().min(3).max(100),
  kategori: z.string().optional().default('Umum'),
  isi_template: z.string().min(10),
  variabel_list: z.array(z.string()).optional().default([]),
  is_active: z.boolean().optional().default(true),
});

export const UpdateTemplateSuratSchema = CreateTemplateSuratSchema.partial();

export const RenderTemplateSuratSchema = z.object({
  template_id: z.string().uuid(),
  variabel: z.record(z.string()), // e.g. { "nama_siswa": "Budi", "kelas": "XII RPL 1" }
});

export type CreateTemplateSuratDto = z.infer<typeof CreateTemplateSuratSchema>;
export type UpdateTemplateSuratDto = z.infer<typeof UpdateTemplateSuratSchema>;
export type RenderTemplateSuratDto = z.infer<typeof RenderTemplateSuratSchema>;

// ─── Variabel Sistem yang Selalu Tersedia ────────────────────────────────────

/**
 * Semua variabel yang dikenali dan deskripsinya (untuk keperluan UI builder).
 */
export const SYSTEM_VARIABLES: { key: string; label: string; contoh: string }[] = [
  { key: 'nama_siswa',    label: 'Nama Lengkap Siswa',   contoh: 'Ahmad Fauzan' },
  { key: 'nis',           label: 'NIS Siswa',             contoh: '20240001' },
  { key: 'kelas',         label: 'Kelas Siswa',           contoh: 'XII RPL 1' },
  { key: 'jurusan',       label: 'Jurusan Siswa',         contoh: 'Rekayasa Perangkat Lunak' },
  { key: 'nama_ortu',     label: 'Nama Orang Tua/Wali',   contoh: 'Bapak Mahmud' },
  { key: 'tanggal',       label: 'Tanggal Hari Ini',      contoh: '11 Juli 2026' },
  { key: 'nomor_surat',   label: 'Nomor Surat',           contoh: '001/SK/VII/2026' },
  { key: 'nama_sekolah',  label: 'Nama Sekolah (Tenant)', contoh: 'SMK Negeri 1 Bandung' },
  { key: 'kepala_sekolah',label: 'Nama Kepala Sekolah',   contoh: 'Drs. H. Asep Kurnia, M.Pd.' },
  { key: 'tahun_ajaran',  label: 'Tahun Ajaran Aktif',    contoh: '2025/2026' },
  { key: 'isi_kasus',     label: 'Isi/Perihal Kasus',     contoh: 'Pelanggaran tata tertib sekolah' },
  { key: 'tanggal_kejadian', label: 'Tanggal Kejadian',   contoh: '10 Juli 2026' },
  { key: 'nama_guru',     label: 'Nama Guru / Penerima Kuasa', contoh: 'Asep Suryadi, S.Kom.' },
  { key: 'nik_guru',      label: 'NIK Guru / Penerima Kuasa',  contoh: '3214051111930005' },
  { key: 'nip_guru',      label: 'NIP Guru / Pegawai',         contoh: '199311112020121001' },
  { key: 'jabatan_guru',  label: 'Jabatan Guru / Pegawai',     contoh: 'Guru Pengelola Web Sekolah' },
  { key: 'no_hp_guru',    label: 'No. HP / WA Guru',           contoh: '087779937341' },
  { key: 'email_guru',    label: 'Email Guru / Pegawai',       contoh: 'guru@smkn1plered.sch.id' },
];

// ─── Service ──────────────────────────────────────────────────────────────────

export class TemplateSuratService {
  static async invalidateCache(tenantId: string): Promise<void> {
    try {
      await cacheService.deletePattern(`template_surat:${tenantId}:*`);
    } catch {
      // Abaikan kegagalan invalidasi cache
    }
  }

  /**
   * Ambil semua template untuk tenant, opsional filter kategori.
   */
  static async getAll(tenantId: string, query: { kategori?: string; is_active?: string }) {
    const cacheKey = `template_surat:${tenantId}:list:${query.kategori || 'ALL'}:${query.is_active ?? 'ALL'}`;
    try {
      const cached = await cacheService.get<any>(cacheKey);
      if (cached) return cached;
    } catch {
      // Lanjutkan ke query database
    }

    const where: any = { tenant_id: tenantId };
    if (query.kategori) where.kategori = query.kategori;
    if (query.is_active !== undefined) where.is_active = query.is_active === 'true';

    const list = await prisma.templateSurat.findMany({
      where,
      orderBy: [{ kategori: 'asc' }, { nama_template: 'asc' }],
      include: {
        CreatedBy: { select: { id: true, full_name: true } },
      },
    });

    // Parse variabel_list dari JSON string ke array
    const parsed = list.map((t) => ({
      ...t,
      variabel_list: t.variabel_list ? JSON.parse(t.variabel_list) : [],
    }));

    try {
      await cacheService.set(cacheKey, parsed, TEMPLATE_SURAT_CACHE_TTL);
    } catch {
      // Abaikan kegagalan penulisan cache
    }
    return parsed;
  }

  /**
   * Ambil satu template berdasarkan ID.
   */
  static async getById(tenantId: string, id: string) {
    const template = await prisma.templateSurat.findFirst({
      where: { id, tenant_id: tenantId },
      include: {
        CreatedBy: { select: { id: true, full_name: true } },
      },
    });
    if (!template) return null;
    return {
      ...template,
      variabel_list: template.variabel_list ? JSON.parse(template.variabel_list) : [],
    };
  }

  /**
   * Buat template surat baru.
   */
  static async create(tenantId: string, userId: string, dto: CreateTemplateSuratDto) {
    const data = CreateTemplateSuratSchema.parse(dto);
    const created = await prisma.templateSurat.create({
      data: {
        tenant_id: tenantId,
        created_by_id: userId,
        nama_template: data.nama_template,
        kategori: data.kategori,
        isi_template: data.isi_template,
        variabel_list: JSON.stringify(data.variabel_list),
        is_active: data.is_active,
      },
    });
    await this.invalidateCache(tenantId);
    return created;
  }

  /**
   * Update template surat.
   */
  static async update(tenantId: string, id: string, dto: UpdateTemplateSuratDto) {
    const data = UpdateTemplateSuratSchema.parse(dto);
    const existing = await prisma.templateSurat.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new Error('Template tidak ditemukan');

    const updateData: any = { ...data };
    if (data.variabel_list !== undefined) {
      updateData.variabel_list = JSON.stringify(data.variabel_list);
    }

    const updated = await prisma.templateSurat.update({
      where: { id },
      data: updateData,
    });
    await this.invalidateCache(tenantId);
    return updated;
  }

  /**
   * Hapus template surat (soft-delete: set is_active = false).
   */
  static async deactivate(tenantId: string, id: string) {
    const existing = await prisma.templateSurat.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new Error('Template tidak ditemukan');
    const updated = await prisma.templateSurat.update({
      where: { id },
      data: { is_active: false },
    });
    await this.invalidateCache(tenantId);
    return updated;
  }

  /**
   * Hapus permanen template.
   */
  static async delete(tenantId: string, id: string) {
    const existing = await prisma.templateSurat.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new Error('Template tidak ditemukan');
    const deleted = await prisma.templateSurat.delete({ where: { id } });
    await this.invalidateCache(tenantId);
    return deleted;
  }

  /**
   * Render template: ganti semua {{variabel}} dengan nilai yang diberikan.
   *
   * @param tenantId - ID tenant
   * @param templateId - ID template yang akan dirender
   * @param variabel - Map variabel dan nilainya
   * @returns HTML/teks hasil render
   */
  static async render(tenantId: string, templateId: string, variabel: Record<string, string>): Promise<string> {
    const template = await prisma.templateSurat.findFirst({
      where: { id: templateId, tenant_id: tenantId, is_active: true },
    });
    if (!template) throw new Error('Template tidak ditemukan atau tidak aktif');

    let output = template.isi_template;

    // Ganti semua {{variabel}} secara case-insensitive dan bersih
    for (const [key, value] of Object.entries(variabel)) {
      const regex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'gi');
      output = output.replace(regex, value ?? '');
    }

    // Bersihkan sisa variabel yang tidak tersedia → tampilkan kosong
    output = output.replace(/\{\{[^}]+\}\}/g, '');

    return output;
  }

  /**
   * Kembalikan daftar variabel sistem yang tersedia untuk ditampilkan di UI builder.
   */
  static getSystemVariables() {
    return SYSTEM_VARIABLES;
  }

  /**
   * Seed Bank Template Surat Sekolah Siap Pakai (idempoten per tenant).
   */
  static async seedDefaults(tenantId: string, userId: string) {
    const DEFAULT_TEMPLATES = [
      {
        nama_template: 'Undangan Rapat Orang Tua / Wali Murid',
        kategori: 'Undangan',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'nama_ortu', 'nama_siswa', 'kelas', 'tanggal', 'kepala_sekolah'],
        isi_template: `Kepada Yth.
{{nama_ortu}}
Orang Tua / Wali dari {{nama_siswa}} ({{kelas}})
di Tempat

Assalamu'alaikum Wr. Wb.

Dengan hormat, dalam rangka mempererat sinergi antara {{nama_sekolah}} dan orang tua/wali peserta didik serta sosialisasi program akademik tahun pelajaran {{tahun_ajaran}}, kami mengundang Bapak/Ibu untuk hadir pada:

Hari / Tanggal : {{tanggal}}
Waktu          : 08.00 WIB s.d. selesai
Tempat         : Aula Utama {{nama_sekolah}}
Acara          : Rapat Koordinasi & Sosialisasi Program Sekolah

Mengingat pentingnya acara tersebut, kami sangat mengharapkan kehadiran Bapak/Ibu tepat pada waktunya.

Atas perhatian dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.

Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Tugas Guru / Staf Dinas',
        kategori: 'Surat Tugas',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT TUGAS
Nomor: {{nomor_surat}}

Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, dengan ini menugaskan kepada:

Nama          : [Isi Nama Guru / Staf]
NIP / NUPTK   : [Isi NIP / NUPTK]
Jabatan       : [Isi Jabatan]

Untuk melaksanakan tugas kedinasan mengikuti kegiatan [Isi Nama Kegiatan] pada:
Hari / Tanggal : {{tanggal}}
Tempat         : [Isi Lokasi Kegiatan]

Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab dan melaporkan hasilnya setelah selesai bertugas.

Ditetapkan pada: {{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Edaran Kegiatan / Libur Sekolah',
        kategori: 'Edaran',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tahun_ajaran', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT EDARAN
Nomor: {{nomor_surat}}

Kepada Yth.
Seluruh Bapak/Ibu Guru, Staf, dan Orang Tua/Wali Siswa
{{nama_sekolah}}

Assalamu'alaikum Wr. Wb.

Diberitahukan dengan hormat bahwa sehubungan dengan agenda kegiatan sekolah pada Tahun Ajaran {{tahun_ajaran}}, maka kegiatan belajar mengajar diatur sebagai berikut:

1. [Isi ketentuan jadwal / agenda kegiatan]
2. [Isi himbauan ketertiban dan kehadiran]

Demikian surat edaran ini disampaikan untuk menjadi perhatian dan dilaksanakan sebagaimana mestinya.

Dikeluarkan pada: {{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Panggilan Orang Tua / Wali (Pembinaan Siswa)',
        kategori: 'Kesiswaan',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'nama_ortu', 'nama_siswa', 'nis', 'kelas', 'isi_kasus', 'tanggal_kejadian', 'tanggal', 'kepala_sekolah'],
        isi_template: `Kepada Yth.
{{nama_ortu}}
Orang Tua / Wali dari {{nama_siswa}} (NIS: {{nis}} / Kelas: {{kelas}})
di Tempat

Dengan hormat,

Sehubungan dengan catatan pembinaan kedisiplinan peserta didik di {{nama_sekolah}} pada tanggal {{tanggal_kejadian}} terkait {{isi_kasus}}, kami mengharapkan kehadiran Bapak/Ibu untuk berkonsultasi dan mencari solusi pembinaan terbaik bersama Wali Kelas / Guru BK pada:

Hari / Tanggal : {{tanggal}}
Waktu          : 09.00 WIB s.d. selesai
Tempat         : Ruang BK / Kesiswaan {{nama_sekolah}}

Kehadiran Bapak/Ibu sangat kami harapkan demi kemajuan dan kebaikan putra/putri kita bersama.

Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Permohonan Narasumber / Kunjungan Industri',
        kategori: 'Hubin',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'jurusan', 'tanggal', 'kepala_sekolah'],
        isi_template: `Kepada Yth.
Pimpinan / HRD Perusahaan Mitra
di Tempat

Dengan hormat,

Dalam rangka meningkatkan kompetensi keahlian peserta didik {{nama_sekolah}} khususnya program keahlian {{jurusan}} agar selaras dengan standar dunia usaha dan dunia industri (DUDI), kami bermaksud mengajukan permohonan [Kunjungan Industri / Narasumber Praktisi Mengajar] yang rencananya akan dilaksanakan pada:

Hari / Tanggal : {{tanggal}}
Tempat         : [Isi Lokasi Perusahaan / Kampus Sekolah]

Besar harapan kami agar Bapak/Ibu berkenan menerima permohonan ini. Untuk konfirmasi teknis dapat menghubungi Humas/Hubin {{nama_sekolah}}.

Atas perhatian dan dukungannya, kami ucapkan terima kasih.

Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Keputusan (SK) Panitia Kegiatan Sekolah',
        kategori: 'SK',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tahun_ajaran', 'tanggal', 'kepala_sekolah'],
        isi_template: `KEPUTUSAN KEPALA {{nama_sekolah}}
Nomor: {{nomor_surat}}

TENTANG
PEMBENTUKAN PANITIA PELAKSANA KEGIATAN SEKOLAH TAHUN AJARAN {{tahun_ajaran}}

Menimbang : Bahwa demi kelancaran pelaksanaan kegiatan dimaksud perlu dibentuk panitia pelaksana.
Memutuskan :
1. Menetapkan susunan panitia kegiatan sebagaimana terlampir dalam keputusan ini.
2. Segala biaya yang timbul dibebankan pada anggaran sekolah yang relevan.
3. Keputusan ini berlaku sejak tanggal ditetapkan.

Ditetapkan pada: {{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Keputusan (SK) Tim Pengelola Kotak Saran Digital & Layanan Pengaduan',
        kategori: 'SK',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tahun_ajaran', 'tanggal', 'kepala_sekolah', 'nip_kepsek'],
        isi_template: `KEPUTUSAN KEPALA {{nama_sekolah}}
Nomor: {{nomor_surat}}

TENTANG
PEMBENTUKAN TIM PENGELOLA KOTAK SARAN DIGITAL DAN LAYANAN PENGADUAN MASYARAKAT
TAHUN PELAJARAN {{tahun_ajaran}}

KEPALA {{nama_sekolah}},

Menimbang :
a. bahwa dalam rangka meningkatkan mutu layanan pendidikan, transparansi, akuntabilitas publik, serta mendukung Pengelolaan Kinerja Kepala Sekolah (PKKS), dipandang perlu menyediakan layanan Kotak Saran Digital dan pengaduan bagi warga sekolah dan masyarakat;
b. bahwa agar pengelolaan aspirasi, saran, dan pengaduan berjalan tertib, responsif sesuai standar waktu layanan (SLA), dan terjaga kerahasiaannya, perlu ditetapkan Tim Pengelola Kotak Saran Digital dengan Keputusan Kepala Sekolah.

Mengingat :
1. Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional;
2. Undang-Undang Nomor 14 Tahun 2008 tentang Keterbukaan Informasi Publik;
3. Undang-Undang Nomor 25 Tahun 2009 tentang Pelayanan Publik;
4. Peraturan Menteri Pendidikan, Kebudayaan, Riset, dan Teknologi tentang Pencegahan dan Penanganan Kekerasan di Lingkungan Satuan Pendidikan serta Pengelolaan Kinerja Kepala Sekolah.

MEMUTUSKAN :

Menetapkan :
KESATU : Membentuk Tim Pengelola Kotak Saran Digital dan Layanan Pengaduan {{nama_sekolah}} Tahun Pelajaran {{tahun_ajaran}} dengan susunan keanggotaan sebagaimana tercantum dalam Lampiran Keputusan ini.

KEDUA : Tugas dan wewenang Tim Pengelola sebagaimana dimaksud pada Diktum KESATU meliputi:
1. Mengelola kotak saran digital, kategori layanan, dan instrumen umpan balik warga sekolah/masyarakat;
2. Memverifikasi, menelaah, mendisposisikan, dan menindaklanjuti setiap saran/pengaduan sesuai bidang dan batas waktu layanan (SLA) yang ditetapkan;
3. Menjaga kerahasiaan identitas pelapor serta perlindungan data pribadi, khususnya pada aduan sensitif atau anonim;
4. Menyusun rekapitulasi berkala dan laporan tindak lanjut sebagai bahan evaluasi peningkatan mutu sekolah dan bukti dukung PKKS kepada Kepala Sekolah.

KETIGA : Segala biaya yang timbul akibat pelaksanaan Keputusan ini dibebankan pada anggaran sekolah yang relevan sesuai ketentuan berlaku.

KEEMPAT : Keputusan ini mulai berlaku sejak tanggal ditetapkan, dengan ketentuan apabila di kemudian hari terdapat kekeliruan akan diadakan perbaikan sebagaimana mestinya.

Ditetapkan di : [Kota / Kabupaten]
Pada tanggal  : {{tanggal}}

Kepala {{nama_sekolah}},

{{kepala_sekolah}}
NIP. {{nip_kepsek}}

---
LAMPIRAN KEPUTUSAN KEPALA {{nama_sekolah}}
Nomor   : {{nomor_surat}}
Tanggal : {{tanggal}}
Tentang : Susunan Tim Pengelola Kotak Saran Digital & Layanan Pengaduan Tahun Pelajaran {{tahun_ajaran}}

1. Penanggung Jawab              : {{kepala_sekolah}} (Kepala Sekolah)
2. Koordinator Layanan / PPID    : [Nama Waka Humas] (Waka Humas)
3. Sekretaris / Admin Sistem     : [Nama Kepala TU / Operator] (Tata Usaha)
4. Petugas Bidang Akademik       : [Nama Waka Kurikulum] (Kurikulum)
5. Petugas Bidang Kesiswaan      : [Nama Waka Kesiswaan] (Kesiswaan)
6. Petugas Bidang Sarpras        : [Nama Waka Sarpras] (Sarana & Prasarana)
7. Petugas Aduan Sensitif / SRA  : [Nama Koordinator BK / Satgas TPPK] (BP/BK)
8. Petugas Bidang Hubin / DUDI   : [Nama Waka Hubin] (Hubungan Industri)

Kepala {{nama_sekolah}},

{{kepala_sekolah}}
NIP. {{nip_kepsek}}`,
      },
      {
        nama_template: 'Surat Pengantar Resmi Sekolah',
        kategori: 'Umum',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT PENGANTAR
Nomor: {{nomor_surat}}

Kepada Yth.
[Isi Instansi / Tujuan Surat]
di Tempat

Bersama ini kami kirimkan berkas/dokumen berikut untuk dapat dipergunakan sebagaimana mestinya:

1. [Nama Dokumen / Berkas] — Jumlah: [1 Berkas]
2. [Keterangan tambahan]

Demikian surat pengantar ini kami sampaikan. Atas perhatian Bapak/Ibu kami ucapkan terima kasih.

{{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'SPPD (Surat Perintah Perjalanan Dinas)',
        kategori: 'Surat Tugas',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT PERINTAH PERJALANAN DINAS (SPPD)
Nomor: {{nomor_surat}}

1. Pejabat yang memberi perintah : Kepala {{nama_sekolah}}
2. Nama Pegawai yang diperintahkan : [Isi Nama & NIP Pegawai]
3. Jabatan / Golongan              : [Isi Jabatan]
4. Maksud Perjalanan Dinas         : [Isi Maksud Tugas Dinas]
5. Tempat Tujuan                   : [Isi Kota / Instansi Tujuan]
6. Lamanya Perjalanan              : [Isi Jumlah Hari] hari ({{tanggal}})
7. Pembebanan Anggaran             : Dana Operasional Sekolah / BOS

Dikeluarkan di: {{nama_sekolah}}
Pada tanggal: {{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Keterangan Aktif Mengajar / Bekerja (SKBK)',
        kategori: 'Kepegawaian',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tahun_ajaran', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT KETERANGAN AKTIF MENGAJAR / BEKERJA
Nomor: {{nomor_surat}}

Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, menerangkan dengan sesungguhnya bahwa:

Nama          : [Isi Nama Lengkap GTK]
NIP / NUPTK   : [Isi NIP / NUPTK]
Jabatan       : [Guru Mapel / Tenaga Kependidikan]

Adalah benar aktif melaksanakan tugas mengajar / bekerja pada {{nama_sekolah}} pada Tahun Pelajaran {{tahun_ajaran}} dengan beban kerja sesuai ketentuan yang berlaku.

Demikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.

{{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Izin / Cuti Pegawai',
        kategori: 'Kepegawaian',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT IZIN CUTI PEGAWAI
Nomor: {{nomor_surat}}

Diberikan izin cuti [Tahunan / Melahirkan / Alasan Penting] kepada:

Nama          : [Isi Nama Pegawai]
NIP / NUPTK   : [Isi NIP / NUPTK]
Jabatan       : [Isi Jabatan]

Terhitung mulai tanggal [Tanggal Mulai] sampai dengan [Tanggal Selesai], selama [Jumlah] hari kerja, dengan ketentuan wajib menyerahkan tugas sementara kepada rekan yang ditunjuk.

Ditetapkan pada: {{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Pengantar Usulan NUPTK / Kenaikan Pangkat GTK',
        kategori: 'Kepegawaian',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT PENGANTAR USULAN KEPEGAWAIAN
Nomor: {{nomor_surat}}

Kepada Yth.
Kepala Dinas Pendidikan / Cabang Dinas Wilayah
di Tempat

Dengan hormat, bersama ini kami sampaikan berkas usulan [Penerbitan NUPTK / Kenaikan Pangkat / Mutasi GTK] atas nama:

Nama          : [Isi Nama GTK]
Unit Kerja    : {{nama_sekolah}}
Kelengkapan   : 1 (satu) berkas lengkap terlampir.

Mohon kiranya dapat diproses lebih lanjut sesuai ketentuan yang berlaku. Terima kasih.

{{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Dispensasi Siswa (Lomba / Kegiatan)',
        kategori: 'Kesiswaan',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'nama_siswa', 'nis', 'kelas', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT DISPENSASI PESERTA DIDIK
Nomor: {{nomor_surat}}

Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, memberikan dispensasi tidak mengikuti kegiatan belajar mengajar di kelas kepada:

Nama Siswa    : {{nama_siswa}}
NIS           : {{nis}}
Kelas         : {{kelas}}

Untuk mengikuti kegiatan [Isi Nama Lomba / OSIS / Paskibra / Kegiatan Resmi] yang dilaksanakan pada:
Hari / Tanggal : {{tanggal}}
Tempat         : [Isi Lokasi Kegiatan]

Dimohon Bapak/Ibu Guru mata pelajaran dapat memaklumi dan memberikan kesempatan susulan tugas/penilaian.

{{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Rekomendasi Beasiswa (PIP / KIP / Mitra)',
        kategori: 'Kesiswaan',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'nama_siswa', 'nis', 'kelas', 'jurusan', 'tahun_ajaran', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT REKOMENDASI BEASISWA
Nomor: {{nomor_surat}}

Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, merekomendasikan peserta didik berikut:

Nama Siswa    : {{nama_siswa}}
NIS           : {{nis}}
Kelas / Jurusan: {{kelas}} / {{jurusan}}
Tahun Ajaran  : {{tahun_ajaran}}

Untuk diajukan sebagai calon penerima bantuan beasiswa [PIP / KIP Kuliah / Beasiswa Mitra] karena yang bersangkutan berkelakuan baik, aktif mengikuti pembelajaran, dan memenuhi kriteria yang dipersyaratkan.

{{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Keterangan Kehilangan / Pengganti Rapor atau Ijazah',
        kategori: 'Kesiswaan',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'nama_siswa', 'nis', 'kelas', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT KETERANGAN DOKUMEN AKADEMIK
Nomor: {{nomor_surat}}

Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, menerangkan bahwa:

Nama          : {{nama_siswa}}
NIS           : {{nis}}
Kelas / Alumni: {{kelas}}

Berdasarkan data buku induk sekolah, yang bersangkutan benar tercatat sebagai peserta didik / alumni {{nama_sekolah}}, dan dokumen [Ijazah / Rapor] miliknya dilaporkan hilang / rusak sesuai surat keterangan laporan kepolisian terlampir. Surat ini dibuat sebagai pengantar penerbitan Surat Keterangan Pengganti sesuai peraturan yang berlaku.

{{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Pernyataan Pembinaan Tata Tertib Siswa',
        kategori: 'Kesiswaan',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'nama_siswa', 'nis', 'kelas', 'nama_ortu', 'isi_kasus', 'tanggal'],
        isi_template: `SURAT PERNYATAAN PEMBINAAN TATA TERTIB
Nomor: {{nomor_surat}}

Saya yang bertanda tangan di bawah ini:
Nama Siswa    : {{nama_siswa}}
NIS / Kelas   : {{nis}} / {{kelas}}
Orang Tua/Wali: {{nama_ortu}}

Menyatakan menyadari kesalahan terkait {{isi_kasus}} dan berjanji akan mematuhi seluruh tata tertib {{nama_sekolah}}. Apabila di kemudian hari mengulangi pelanggaran serupa, saya bersedia menerima sanksi pembinaan sesuai peraturan sekolah.

{{tanggal}}
Mengetahui Orang Tua/Wali,          Yang Membuat Pernyataan,

({{nama_ortu}})                     ({{nama_siswa}})`,
      },
      {
        nama_template: 'Surat Keterangan Lulus (SKL)',
        kategori: 'Akademik',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'nama_siswa', 'nis', 'jurusan', 'tahun_ajaran', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT KETERANGAN LULUS (SKL)
Nomor: {{nomor_surat}}

Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, berdasarkan hasil Rapat Pleno Kelulusan Tahun Pelajaran {{tahun_ajaran}}, menerangkan bahwa:

Nama Siswa    : {{nama_siswa}}
NIS           : {{nis}}
Kompetensi    : {{jurusan}}

Dinyatakan: **LULUS** dari satuan pendidikan {{nama_sekolah}}.
Surat Keterangan Lulus ini berlaku sampai dengan diterbitkannya Ijazah resmi.

{{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Tugas Pengawas / Proktor / Teknisi Ujian',
        kategori: 'Akademik',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tahun_ajaran', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT TUGAS PELAKSANAAN UJIAN
Nomor: {{nomor_surat}}

Kepala {{nama_sekolah}} menugaskan Bapak/Ibu Guru/Staf terlampir sebagai [Pengawas Ruang / Proktor / Teknisi] pada pelaksanaan [ANBK / PTS / PAS / UKK] Tahun Pelajaran {{tahun_ajaran}} mulai tanggal {{tanggal}} sampai dengan selesai sesuai jadwal ruang yang ditetapkan.

Ditetapkan pada: {{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Permohonan Penguji Eksternal UKK (SMK)',
        kategori: 'Hubin',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'jurusan', 'tahun_ajaran', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT PERMOHONAN PENGUJI EKSTERNAL UKK
Nomor: {{nomor_surat}}

Kepada Yth.
Pimpinan Industri Mitra / LSP
di Tempat

Dengan hormat, dalam rangka pelaksanaan Uji Kompetensi Keahlian (UKK) siswa kelas XII kompetensi keahlian {{jurusan}} Tahun Pelajaran {{tahun_ajaran}}, kami memohon kesediaan Bapak/Ibu menugaskan 1 (satu) orang asesor/praktisi industri sebagai Penguji Eksternal di {{nama_sekolah}} pada tanggal {{tanggal}}.

Atas kerja sama dan dukungannya, kami ucapkan terima kasih.

Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Berita Acara Serah Terima (BAST) Barang / Aset',
        kategori: 'Sarpras',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tanggal', 'kepala_sekolah'],
        isi_template: `BERITA ACARA SERAH TERIMA BARANG / ASET
Nomor: {{nomor_surat}}

Pada hari ini {{tanggal}}, bertempat di {{nama_sekolah}}, telah dilakukan serah terima barang/aset berupa:
1. [Nama Barang / Spesifikasi] — Jumlah: [Isi Jumlah] — Kondisi: Baik
2. [Nama Barang / Spesifikasi] — Jumlah: [Isi Jumlah] — Kondisi: Baik

Demikian Berita Acara Serah Terima ini dibuat dengan sebenarnya untuk dicatat dalam inventaris Sarpras sekolah.

Pihak Penerima (Sarpras),           Mengetahui Kepala {{nama_sekolah}},

(_______________________)           ({{kepala_sekolah}})`,
      },
      {
        nama_template: 'Surat Izin Peminjaman Fasilitas / Ruangan Sekolah',
        kategori: 'Sarpras',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'tanggal', 'kepala_sekolah'],
        isi_template: `SURAT IZIN PEMINJAMAN FASILITAS SEKOLAH
Nomor: {{nomor_surat}}

Menanggapi permohonan peminjaman ruangan/fasilitas di {{nama_sekolah}}, dengan ini kami memberikan izin penggunaan [Aula / Lapangan / Lab] kepada:
Instansi / Pemohon : [Isi Nama Pemohon]
Hari / Tanggal     : {{tanggal}}
Keperluan          : [Isi Acara]

Peminjam wajib menjaga kebersihan, keamanan, dan keutuhan aset selama penggunaan.

{{tanggal}}
Kepala {{nama_sekolah}},
{{kepala_sekolah}}`,
      },
      {
        nama_template: 'Surat Kuasa Pengambilan Dokumen / Berkas',
        kategori: 'Umum',
        variabel_list: ['nomor_surat', 'nama_sekolah', 'nama_siswa', 'nis', 'tanggal'],
        isi_template: `SURAT KUASA PENGAMBILAN DOKUMEN
Nomor: {{nomor_surat}}

Saya yang bertanda tangan di bawah ini:
Nama Pemberi Kuasa : {{nama_siswa}} (NIS: {{nis}})
Memberikan kuasa kepada:
Nama Penerima Kuasa: [Isi Nama & NIK Penerima Kuasa]
Hubungan           : [Orang Tua / Wali / Saudara]

Untuk mengambil dokumen resmi [Ijazah / SKHUN / Rapor / Surat Keterangan] milik saya di Tata Usaha {{nama_sekolah}}. Segala akibat hukum dari kuasa ini menjadi tanggung jawab pemberi kuasa.

{{tanggal}}
Penerima Kuasa,                     Pemberi Kuasa,

(___________________)               ({{nama_siswa}})`,
      },
      {
        nama_template: 'Surat Permohonan Pendaftaran / Perpanjangan Domain (.sch.id)',
        kategori: 'IT & Web Sekolah',
        variabel_list: [
          'nomor_surat',
          'nama_sekolah',
          'npsn',
          'alamat_sekolah',
          'nama_domain',
          'tanggal',
          'kepala_sekolah',
          'nip_kepala',
          'nama_guru',
          'nik_guru',
          'jabatan_guru',
          'no_hp_guru',
          'email_guru',
        ],
        isi_template: `<table class="surat-kv-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin:4px 0 14px 0;">
  <tr><td style="width:95px;border:none;padding:2px 0;">Nomor</td><td style="width:14px;border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{nomor_surat}}</td><td style="text-align:right;border:none;padding:2px 0;">{{tanggal}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">Lampiran</td><td style="border:none;padding:2px 0;">:</td><td colspan="2" style="border:none;padding:2px 0;">1 (Satu) Berkas Fotokopi KTP &amp; SK</td></tr>
  <tr><td style="border:none;padding:2px 0;">Perihal</td><td style="border:none;padding:2px 0;">:</td><td colspan="2" style="border:none;padding:2px 0;"><strong>Permohonan Pendaftaran / Verifikasi Domain Sekolah ({{nama_domain}})</strong></td></tr>
</table>

<p style="margin:0 0 12px 0;">Kepada Yth.<br/><strong>Pengelola Nama Domain Indonesia (PANDI) / Registrar Resmi</strong><br/>di Tempat</p>

<p style="margin:0 0 10px 0;">Dengan hormat,</p>

<p style="margin:0 0 8px 0;text-align:justify;">Yang bertanda tangan di bawah ini:</p>
<table class="surat-kv-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin:0 0 12px 18px;">
  <tr><td style="width:155px;border:none;padding:2px 0;">Nama Kepala Sekolah</td><td style="width:14px;border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;"><strong>{{kepala_sekolah}}</strong></td></tr>
  <tr><td style="border:none;padding:2px 0;">NIP</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{nip_kepala}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">Jabatan</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">Kepala {{nama_sekolah}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">NPSN</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{npsn}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">Alamat Sekolah</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{alamat_sekolah}}</td></tr>
</table>

<p style="margin:0 0 8px 0;text-align:justify;">Dengan ini mengajukan permohonan pendaftaran / verifikasi dokumen untuk nama domain resmi sekolah:</p>
<table class="surat-kv-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin:0 0 12px 18px;">
  <tr><td style="width:155px;border:none;padding:2px 0;">Nama Domain</td><td style="width:14px;border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;"><strong>{{nama_domain}}</strong></td></tr>
  <tr><td style="border:none;padding:2px 0;">Tujuan Penggunaan</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">Portal Website Resmi Sekolah &amp; Layanan Informasi Pendidikan</td></tr>
</table>

<p style="margin:0 0 8px 0;text-align:justify;">Adapun penanggung jawab administratif/teknis pengelola domain tersebut adalah:</p>
<table class="surat-kv-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin:0 0 12px 18px;">
  <tr><td style="width:155px;border:none;padding:2px 0;">Nama Lengkap</td><td style="width:14px;border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{nama_guru}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">Jabatan</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{jabatan_guru}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">NIK (No. KTP)</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{nik_guru}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">No. HP / WA</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{no_hp_guru}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">Email</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{email_guru}}</td></tr>
</table>

<p style="margin:0 0 10px 0;text-align:justify;">Domain tersebut akan digunakan sepenuhnya untuk kepentingan resmi institusi pendidikan {{nama_sekolah}} serta tunduk pada seluruh syarat dan ketentuan pendaftaran domain <strong>.sch.id</strong> (PANDI).</p>

<p style="margin:0 0 18px 0;text-align:justify;">Demikian surat permohonan ini kami buat dengan sebenarnya untuk dapat dipergunakan sebagai kelengkapan persyaratan administrasi pendaftaran domain. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.</p>

<table class="surat-ttd-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin-top:16px;">
  <tr>
    <td style="width:52%;border:none;"></td>
    <td style="width:48%;border:none;text-align:left;vertical-align:top;">
      <div>{{tanggal}}</div>
      <div>Kepala {{nama_sekolah}},</div>
      <div style="height:64px;"></div>
      <div><strong style="text-decoration:underline;">{{kepala_sekolah}}</strong></div>
      <div>NIP. {{nip_kepala}}</div>
    </td>
  </tr>
</table>`,
      },
      {
        nama_template: 'Surat Kuasa Pengelolaan & Registrasi Domain (.sch.id)',
        kategori: 'IT & Web Sekolah',
        variabel_list: [
          'nomor_surat',
          'nama_sekolah',
          'npsn',
          'alamat_sekolah',
          'nama_domain',
          'tanggal',
          'kepala_sekolah',
          'nip_kepala',
          'nama_guru',
          'nik_guru',
          'jabatan_guru',
          'no_hp_guru',
          'email_guru',
        ],
        isi_template: `<div style="text-align:center;margin:8px 0 18px 0;">
  <div style="font-size:13pt;font-weight:700;text-decoration:underline;letter-spacing:0.4px;">SURAT KUASA PENGELOLAAN DOMAIN (.SCH.ID)</div>
  <div style="font-size:11pt;margin-top:2px;">Nomor: {{nomor_surat}}</div>
</div>

<p style="margin:0 0 8px 0;text-align:justify;">Yang bertanda tangan di bawah ini:</p>
<table class="surat-kv-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin:0 0 12px 18px;">
  <tr><td style="width:140px;border:none;padding:2px 0;">Nama</td><td style="width:14px;border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;"><strong>{{kepala_sekolah}}</strong></td></tr>
  <tr><td style="border:none;padding:2px 0;">NIP</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{nip_kepala}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">Jabatan</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">Kepala {{nama_sekolah}} (NPSN: {{npsn}})</td></tr>
  <tr><td style="border:none;padding:2px 0;">Alamat</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{alamat_sekolah}}</td></tr>
</table>

<p style="margin:0 0 8px 0;text-align:justify;">Selanjutnya disebut sebagai <strong>PIHAK PERTAMA (Pemberi Kuasa)</strong>, dengan ini memberikan kuasa penuh kepada:</p>
<table class="surat-kv-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin:0 0 12px 18px;">
  <tr><td style="width:140px;border:none;padding:2px 0;">Nama Lengkap</td><td style="width:14px;border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;"><strong>{{nama_guru}}</strong></td></tr>
  <tr><td style="border:none;padding:2px 0;">NIK (No. KTP)</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{nik_guru}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">Jabatan</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{jabatan_guru}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">No. HP / WA</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{no_hp_guru}}</td></tr>
  <tr><td style="border:none;padding:2px 0;">Email</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">{{email_guru}}</td></tr>
</table>

<p style="margin:0 0 8px 0;text-align:justify;">Selanjutnya disebut sebagai <strong>PIHAK KEDUA (Penerima Kuasa)</strong>, untuk melakukan pendaftaran, unggah dokumen persyaratan (KTP dan Surat Kepala Sekolah), verifikasi, perpanjangan, serta pengelolaan teknis nama domain resmi sekolah:</p>
<table class="surat-kv-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin:0 0 14px 18px;">
  <tr><td style="width:140px;border:none;padding:2px 0;">Nama Domain</td><td style="width:14px;border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;"><strong>{{nama_domain}}</strong></td></tr>
  <tr><td style="border:none;padding:2px 0;">Registrar</td><td style="border:none;padding:2px 0;">:</td><td style="border:none;padding:2px 0;">PANDI / Registrar Resmi (.sch.id)</td></tr>
</table>

<p style="margin:0 0 22px 0;text-align:justify;">Demikian surat kuasa ini dibuat dengan penuh tanggung jawab untuk dapat dipergunakan sebagaimana mestinya.</p>

<table class="surat-ttd-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin-top:16px;">
  <tr>
    <td style="width:50%;border:none;text-align:center;vertical-align:top;padding:0 12px;">
      <div>&nbsp;</div>
      <div>Penerima Kuasa,</div>
      <div>&nbsp;</div>
      <div style="height:64px;"></div>
      <div><strong style="text-decoration:underline;">{{nama_guru}}</strong></div>
      <div>NIK. {{nik_guru}}</div>
    </td>
    <td style="width:50%;border:none;text-align:center;vertical-align:top;padding:0 12px;">
      <div>{{tanggal}}</div>
      <div>Pemberi Kuasa,</div>
      <div>Kepala {{nama_sekolah}},</div>
      <div style="height:64px;"></div>
      <div><strong style="text-decoration:underline;">{{kepala_sekolah}}</strong></div>
      <div>NIP. {{nip_kepala}}</div>
    </td>
  </tr>
</table>`,
      },
    ];

    const existingList = await prisma.templateSurat.findMany({
      where: { tenant_id: tenantId },
      select: { id: true, nama_template: true, isi_template: true },
    });
    const existingByName = new Map(existingList.map((e) => [e.nama_template.toLowerCase(), e]));
    let insertedCount = 0;

    for (const tmpl of DEFAULT_TEMPLATES) {
      const match = existingByName.get(tmpl.nama_template.toLowerCase());
      if (!match) {
        await prisma.templateSurat.create({
          data: {
            tenant_id: tenantId,
            created_by_id: userId,
            nama_template: tmpl.nama_template,
            kategori: tmpl.kategori,
            isi_template: tmpl.isi_template,
            variabel_list: JSON.stringify(tmpl.variabel_list),
            is_active: true,
          },
        });
        insertedCount++;
      } else if (
        /<table/i.test(tmpl.isi_template) &&
        !/<table/i.test(match.isi_template || '')
      ) {
        // Auto-upgrade legacy plain-text domain templates to formatted Tata Naskah Dinas HTML on Sync
        await prisma.templateSurat.update({
          where: { id: match.id },
          data: {
            isi_template: tmpl.isi_template,
            variabel_list: JSON.stringify(tmpl.variabel_list),
          },
        });
        insertedCount++;
      }
    }

    if (insertedCount > 0) {
      await this.invalidateCache(tenantId);
    }
    return { insertedCount, totalAvailable: DEFAULT_TEMPLATES.length };
  }
}
