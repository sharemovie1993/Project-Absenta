export interface StrukturOrganisasiDef {
  kode: string;
  nama: string;
  scope: string; // academic, student, admin, facility, attendance
  scope_type: 'global' | 'unit' | 'kelas';
  deskripsi: string;
  order: number;
}

export const STRUKTUR_CODES = {
  KEPALA_SEKOLAH: 'KEPALA_SEKOLAH',
  TU: 'TU',                           // Legacy alias — resolves to TU_KEPALA at runtime
  TU_KEPALA: 'TU_KEPALA',             // Kepala Tata Usaha
  TU_PERSURATAN: 'TU_PERSURATAN',     // Staf Persuratan & Arsip Digital
  TU_KEUANGAN: 'TU_KEUANGAN',         // Staf Keuangan & SPP/Invoicing
  TU_KEPEGAWAIAN: 'TU_KEPEGAWAIAN',   // Staf Kepegawaian & Data Induk/Dapodik
  TU_SARPRAS: 'TU_SARPRAS',           // Staf Logistik & Aset Sekolah
  TU_KESISWAAN: 'TU_KESISWAAN',       // Staf Administrasi Kesiswaan (Buku Induk, Mutasi, Kartu Pelajar, Clearance)
  TU_PERPUSTAKAAN: 'TU_PERPUSTAKAAN', // Staf Perpustakaan & Layanan Pustaka
  TU_KURIKULUM: 'TU_KURIKULUM',             // Staf Administrasi Kurikulum (Jadwal, DKN, Leger, Ujian)
  TU_HUMAS: 'TU_HUMAS',                     // Staf Humas & Front Office (Resepsionis, Buku Tamu, Informasi)
  TU_IT: 'TU_IT',                           // Teknisi IT, Jaringan & Operator CBT/ANBK
  TU_LAYANAN_KHUSUS: 'TU_LAYANAN_KHUSUS',   // Petugas Layanan Khusus (Caraka, Kebersihan, Taman, Driver)
  KAPROG: 'KAPROG',
  GERBANG: 'GERBANG',
  PETUGAS_KELAS: 'PETUGAS_KELAS',
  KURIKULUM: 'KURIKULUM',
  KESISWAAN: 'KESISWAAN',
  HUBIN: 'HUBIN',
  SARPRAS: 'SARPRAS',
  TOOLMAN: 'TOOLMAN',
  WALIKELAS: 'WALIKELAS',
  BPBK: 'BPBK',
  BKK: 'BKK',
  KABENG: 'KABENG',
  PEMBINA_ESKUL: 'PEMBINA_ESKUL',
  BENDAHARA_BOS: 'BENDAHARA_BOS',                   // Bendahara Dana BOS (Reguler & Kinerja) — langsung di bawah Kepala Sekolah
  BENDAHARA_BOPD: 'BENDAHARA_BOPD',                 // Bendahara Dana BOPD Provinsi — langsung di bawah Kepala Sekolah
  BENDAHARA_KOPERASI: 'BENDAHARA_KOPERASI',
  KETUA_KOPERASI: 'KETUA_KOPERASI',
  SEKRETARIS_KOPERASI: 'SEKRETARIS_KOPERASI',
  MANAJER_TOKO_KOPERASI: 'MANAJER_TOKO_KOPERASI',
  PENGAWAS_KOPERASI: 'PENGAWAS_KOPERASI',
  KETUA_PEMBINA_TARUNA: 'KETUA_PEMBINA_TARUNA',     // Ketua Pembina Taruna (Tim Ketarunaan - Leadership)
  PEMBINA_TARUNA: 'PEMBINA_TARUNA',                 // Anggota / Staf Panitia Pembina Ketarunaan
  KOORDINATOR_DHUHA: 'KOORDINATOR_DHUHA',           // Koordinator Pembiasaan Dhuha & Rohis
  KOORDINATOR_EKOLOGI: 'KOORDINATOR_EKOLOGI',       // Koordinator Program Ekologi & Sekolah Adiwiyata
  PEMBINA_EKOLOGI: 'PEMBINA_EKOLOGI',               // Anggota Tim Adiwiyata / Pengawas Zona & Bank Sampah
} as const;

export type StrukturKode = keyof typeof STRUKTUR_CODES;

export const DEFAULT_STRUKTUR_ORGANISASI: StrukturOrganisasiDef[] = [
  { 
    kode: STRUKTUR_CODES.KEPALA_SEKOLAH, 
    nama: 'Kepala Sekolah', 
    scope: 'academic', 
    scope_type: 'global',
    deskripsi: 'Pimpinan satuan pendidikan, akses dashboard dan rekap global',
    order: 5
  },
  { 
    kode: STRUKTUR_CODES.KURIKULUM, 
    nama: 'Waka Kurikulum & Staf', 
    scope: 'academic', 
    scope_type: 'global',
    deskripsi: 'Mengelola kurikulum, jadwal, dan kegiatan akademik',
    order: 10
  },
  { 
    kode: STRUKTUR_CODES.KESISWAAN, 
    nama: 'Waka Kesiswaan & Staf', 
    scope: 'student', 
    scope_type: 'global',
    deskripsi: 'Menangani pembinaan siswa, izin, dan kesiswaan',
    order: 11
  },
  { 
    kode: STRUKTUR_CODES.HUBIN, 
    nama: 'Waka Hubin & Staf', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Hubungan Industri, Humas, dan Praktik Kerja Lapangan',
    order: 12
  },
  { 
    kode: STRUKTUR_CODES.SARPRAS, 
    nama: 'Waka Sarpras & Staf', 
    scope: 'facility', 
    scope_type: 'global',
    deskripsi: 'Mengelola sarana prasarana sekolah secara global',
    order: 13
  },
  {
    kode: STRUKTUR_CODES.BENDAHARA_BOS,
    nama: 'Bendahara BOS',
    scope: 'admin',
    scope_type: 'global',
    deskripsi: 'Pengelola RKAS, Buku Kas Umum (BKU), Pajak, & SPJ Dana BOS (Reguler & Kinerja) langsung di bawah Kepala Sekolah',
    order: 13
  },
  {
    kode: STRUKTUR_CODES.BENDAHARA_BOPD,
    nama: 'Bendahara BOPD',
    scope: 'admin',
    scope_type: 'global',
    deskripsi: 'Pengelola RKAS, Buku Kas Umum (BKU), Pajak, & SPJ Dana BOPD Provinsi langsung di bawah Kepala Sekolah',
    order: 13
  },
  { 
    kode: STRUKTUR_CODES.TU_KEPALA, 
    nama: 'Koordinator TU', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Pimpinan unit Tata Usaha — mengawasi seluruh staf TU',
    order: 14
  },
  { 
    kode: STRUKTUR_CODES.TU_PERSURATAN, 
    nama: 'Staf Persuratan', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Mengelola surat masuk/keluar dan pengarsipan digital',
    order: 15
  },
  { 
    kode: STRUKTUR_CODES.TU_KEUANGAN, 
    nama: 'Staf Keuangan', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Mengelola tagihan SPP, kwitansi, dan pembayaran sekolah',
    order: 16
  },
  { 
    kode: STRUKTUR_CODES.TU_KEPEGAWAIAN, 
    nama: 'Staf Kepegawaian & Dapodik', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Mengelola data induk siswa (NISN), guru/staf, dan sinkronisasi Dapodik',
    order: 17
  },
  { 
    kode: STRUKTUR_CODES.TU_SARPRAS, 
    nama: 'Staf Inventaris', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Mengelola pengarsipan aset, inventaris barang, dan logistik instansi',
    order: 18
  },
  { 
    kode: STRUKTUR_CODES.TU_KESISWAAN, 
    nama: 'Staf Adm. Kesiswaan', 
    scope: 'student', 
    scope_type: 'global',
    deskripsi: 'Mengelola data induk siswa, buku induk/klapper, mutasi siswa, kartu pelajar, dan clearance ijazah',
    order: 19
  },
  { 
    kode: STRUKTUR_CODES.TU_PERPUSTAKAAN, 
    nama: 'Staf Perpustakaan', 
    scope: 'facility', 
    scope_type: 'global',
    deskripsi: 'Mengelola layanan perpustakaan, sirkulasi buku, dan verifikasi bebas pustaka (clearance)',
    order: 19
  },
  { 
    kode: STRUKTUR_CODES.TU_KURIKULUM, 
    nama: 'Staf Adm. Kurikulum', 
    scope: 'academic', 
    scope_type: 'global',
    deskripsi: 'Membantu administrasi jadwal, arsip nilai/DKN, leger, rapor, dan berkas ujian',
    order: 19
  },
  { 
    kode: STRUKTUR_CODES.TU_HUMAS, 
    nama: 'Staf Humas & Front Office', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Mengelola resepsionis, buku tamu, layanan informasi publik/PPDB, dan administrasi kemitraan',
    order: 19
  },
  { 
    kode: STRUKTUR_CODES.TU_IT, 
    nama: 'Teknisi IT & Operator CBT', 
    scope: 'facility', 
    scope_type: 'global',
    deskripsi: 'Mengelola server lokal, jaringan sekolah, perangkat lab, dan teknis pelaksanaan CBT/ANBK',
    order: 19
  },
  { 
    kode: STRUKTUR_CODES.TU_LAYANAN_KHUSUS, 
    nama: 'Petugas Layanan Khusus', 
    scope: 'facility', 
    scope_type: 'global',
    deskripsi: 'Tenaga pendukung operasional sekolah: caraka, kebersihan, tukang kebun, dan driver/kurir',
    order: 19
  },
  { 
    kode: STRUKTUR_CODES.KAPROG, 
    nama: 'Kaprog', 
    scope: 'academic', 
    scope_type: 'unit',
    deskripsi: 'Ketua Program Keahlian / Jurusan',
    order: 20
  },
  { 
    kode: STRUKTUR_CODES.KABENG, 
    nama: 'Kepala Bengkel', 
    scope: 'facility', 
    scope_type: 'unit',
    deskripsi: 'Kepala Bengkel atau Laboratorium tingkat jurusan',
    order: 21
  },
  { 
    kode: STRUKTUR_CODES.BPBK, 
    nama: 'Koordinator BP/BK', 
    scope: 'student', 
    scope_type: 'global',
    deskripsi: 'Bimbingan Konseling dan pembinaan karakter siswa',
    order: 22
  },
  { 
    kode: STRUKTUR_CODES.BKK, 
    nama: 'Ketua BKK', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Bursa Kerja Khusus - Penyaluran tamatan ke dunia kerja',
    order: 23
  },
  { 
    kode: STRUKTUR_CODES.WALIKELAS, 
    nama: 'Wali Kelas', 
    scope: 'student', 
    scope_type: 'kelas',
    deskripsi: 'Monitoring kelas dan siswa binaan',
    order: 24
  },
  { 
    kode: STRUKTUR_CODES.PEMBINA_ESKUL, 
    nama: 'Pembina Eskul', 
    scope: 'student', 
    scope_type: 'global',
    deskripsi: 'Guru pembina kegiatan ekstrakurikuler sekolah',
    order: 25
  },
  { 
    kode: STRUKTUR_CODES.TOOLMAN, 
    nama: 'Toolman', 
    scope: 'facility', 
    scope_type: 'unit',
    deskripsi: 'Petugas teknis peralatan bengkel/laboratorium',
    order: 40
  },
  { 
    kode: STRUKTUR_CODES.GERBANG, 
    nama: 'Petugas Absensi Gerbang', 
    scope: 'attendance', 
    scope_type: 'global',
    deskripsi: 'Petugas absensi di gerbang sekolah',
    order: 41
  },
  { 
    kode: STRUKTUR_CODES.PETUGAS_KELAS, 
    nama: 'Petugas Absensi Kelas', 
    scope: 'attendance', 
    scope_type: 'kelas',
    deskripsi: 'Petugas absensi per kelas (perwakilan siswa)',
    order: 42
  },
  { 
    kode: STRUKTUR_CODES.BENDAHARA_KOPERASI, 
    nama: 'Bendahara Koperasi', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Pengurus Koperasi - Mengelola simpanan, anggota, dan keuangan koperasi',
    order: 25
  },
  { 
    kode: STRUKTUR_CODES.KETUA_KOPERASI, 
    nama: 'Ketua Koperasi', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Pimpinan Koperasi - Menyetujui kebijakan strategis dan memberikan persetujuan pinjaman.',
    order: 26
  },
  { 
    kode: STRUKTUR_CODES.SEKRETARIS_KOPERASI, 
    nama: 'Sekretaris Koperasi', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Pengurus Koperasi - Mengelola pendaftaran anggota, inventaris aset tetap, tiket bantuan, dan pengumuman.',
    order: 27
  },
  { 
    kode: STRUKTUR_CODES.MANAJER_TOKO_KOPERASI, 
    nama: 'Pengelola Usaha Koperasi', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Kasir/Pengelola Toko - Mengoperasikan POS kasir minimarket dan mengelola inventaris produk.',
    order: 28
  },
  { 
    kode: STRUKTUR_CODES.PENGAWAS_KOPERASI, 
    nama: 'Pengawas Koperasi', 
    scope: 'admin', 
    scope_type: 'global',
    deskripsi: 'Dewan Pengawas - Melakukan audit berkala dan memantau kepatuhan keuangan (Read-Only).',
    order: 29
  },
  { 
    kode: STRUKTUR_CODES.KETUA_PEMBINA_TARUNA, 
    nama: 'Ketua Pembina Taruna', 
    scope: 'student', 
    scope_type: 'global',
    deskripsi: 'Koordinator utama pelaksana kegiatan Ketarunaan',
    order: 50
  },
  { 
    kode: STRUKTUR_CODES.PEMBINA_TARUNA, 
    nama: 'Pembina Ketarunaan', 
    scope: 'student', 
    scope_type: 'global',
    deskripsi: 'Anggota tim pelaksana dan penguji kesamaptaan / pembina ketarunaan lapangan',
    order: 51
  },
  { 
    kode: STRUKTUR_CODES.KOORDINATOR_DHUHA, 
    nama: 'Koordinator Pembiasaan Dhuha', 
    scope: 'student', 
    scope_type: 'global',
    deskripsi: 'Koordinator utama kegiatan Pembiasaan Sholat Dhuha & Rohis',
    order: 51
  },
  {
    kode: STRUKTUR_CODES.KOORDINATOR_EKOLOGI,
    nama: 'Koordinator Ekologi & Adiwiyata',
    scope: 'student',
    scope_type: 'global',
    deskripsi: 'Koordinator utama program Ekologi, GPBLHS, & Sekolah Adiwiyata',
    order: 52
  },
  {
    kode: STRUKTUR_CODES.PEMBINA_EKOLOGI,
    nama: 'Pembina Ekologi / Tim Adiwiyata',
    scope: 'student',
    scope_type: 'global',
    deskripsi: 'Anggota tim pelaksana, pengawas zona kebersihan, & pembina kader Adiwiyata',
    order: 53
  }
];

