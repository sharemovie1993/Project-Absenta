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
import { z } from 'zod';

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
];

// ─── Service ──────────────────────────────────────────────────────────────────

export class TemplateSuratService {
  /**
   * Ambil semua template untuk tenant, opsional filter kategori.
   */
  static async getAll(tenantId: string, query: { kategori?: string; is_active?: string }) {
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
    return list.map((t) => ({
      ...t,
      variabel_list: t.variabel_list ? JSON.parse(t.variabel_list) : [],
    }));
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
    return prisma.templateSurat.create({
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

    return prisma.templateSurat.update({
      where: { id },
      data: updateData,
    });
  }

  /**
   * Hapus template surat (soft-delete: set is_active = false).
   */
  static async deactivate(tenantId: string, id: string) {
    const existing = await prisma.templateSurat.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new Error('Template tidak ditemukan');
    return prisma.templateSurat.update({
      where: { id },
      data: { is_active: false },
    });
  }

  /**
   * Hapus permanen template.
   */
  static async delete(tenantId: string, id: string) {
    const existing = await prisma.templateSurat.findFirst({ where: { id, tenant_id: tenantId } });
    if (!existing) throw new Error('Template tidak ditemukan');
    return prisma.templateSurat.delete({ where: { id } });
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
    const existing = await prisma.templateSurat.findMany({
      where: { tenant_id: tenantId },
      select: { nama_template: true },
    });
    const existingNames = new Set(existing.map((e) => e.nama_template.toLowerCase()));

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
    ];

    const toCreate = DEFAULT_TEMPLATES.filter((t) => !existingNames.has(t.nama_template.toLowerCase()));
    let insertedCount = 0;

    for (const tmpl of toCreate) {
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
    }

    return { insertedCount, totalAvailable: DEFAULT_TEMPLATES.length };
  }
}
