export type PkksSubIndikatorCode =
  | 'D3_1'
  | 'D3_2'
  | 'D3_3'
  | 'D3_4'
  | 'D3_5'
  | 'D3_6'
  | 'D3_7'
  | 'D3_8';

export type PkksBuktiKategoriCode =
  | 'KOSP'
  | 'PERENCANAAN_SEKOLAH'
  | 'LAPORAN_SEKOLAH'
  | 'KEHADIRAN_GURU'
  | 'SUPERVISI_PEMBELAJARAN'
  | 'BASELINE'
  | 'MIDLINE'
  | 'ENDLINE'
  | 'PENGEMBANGAN_KOMPETENSI';

export interface PkksD3PresetSaranConfig {
  slug_base: string;
  nama: string;
  deskripsi: string;
  warna: string;
  audiens: Array<'PUBLIK' | 'SISWA' | 'GURU' | 'TENDIK' | 'ORTU' | 'ALUMNI'>;
  mode_anonim: 'WAJIB_ANONIM' | 'OPSIONAL' | 'WAJIB_IDENTITAS';
  kategori: Array<{ nama: string; unit_tujuan: string }>;
  form_schema: Array<{
    key: string;
    label: string;
    type: 'RATING' | 'TEXTAREA' | 'SELECT' | 'RADIO' | 'CHECKBOX' | 'TEXT' | 'NUMBER';
    required: boolean;
    options?: string[];
    scale_min_label?: string;
    scale_max_label?: string;
  }>;
}

export interface PkksD3SubIndikator {
  kode: PkksSubIndikatorCode;
  nomor: number;
  judul: string;
  deskripsi: string;
  fokus_perilaku: string[];
  preset_saran: PkksD3PresetSaranConfig;
}

export const PKKS_D3_SUB_INDIKATORS: PkksD3SubIndikator[] = [
  {
    kode: 'D3_1',
    nomor: 1,
    judul: 'Memandu Perencanaan Pembelajaran',
    deskripsi:
      'Kepala sekolah membimbing, memfasilitasi, dan mendampingi guru menyusun perencanaan pembelajaran (ATP, Modul Ajar, asesmen) yang berpusat pada peserta didik.',
    fokus_perilaku: [
      'Kepala sekolah memfasilitasi guru melakukan analisis kebutuhan belajar murid sebelum menyusun perencanaan pembelajaran.',
      'Kepala sekolah memberikan umpan balik konstruktif terhadap perangkat ajar/ATP yang disusun guru.',
      'Kepala sekolah memastikan perencanaan pembelajaran selaras dengan capaian kurikulum dan konteks satuan pendidikan.',
    ],
    preset_saran: {
      slug_base: 'refleksi-pkks-d3-1-perencanaan',
      nama: 'Survei Refleksi PKKS: Memandu Perencanaan Pembelajaran (D3.1)',
      deskripsi:
        'Kuesioner refleksi warga sekolah atas pendampingan Kepala Sekolah dalam memandu perencanaan pembelajaran yang berpusat pada murid.',
      warna: '#4f46e5',
      audiens: ['GURU', 'TENDIK'],
      mode_anonim: 'OPSIONAL',
      kategori: [
        { nama: 'Pendampingan ATP & Modul Ajar', unit_tujuan: 'KURIKULUM' },
        { nama: 'Asesmen Pembelajaran', unit_tujuan: 'KURIKULUM' },
        { nama: 'Masukan Umum Perencanaan', unit_tujuan: 'KEPSEK' },
      ],
      form_schema: [
        {
          key: 'perilaku_1',
          label: 'Kepala sekolah memfasilitasi analisis kebutuhan belajar murid dalam perencanaan pembelajaran',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_2',
          label: 'Kepala sekolah/tim memberi umpan balik konstruktif terhadap perangkat ajar guru',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_3',
          label: 'Perencanaan pembelajaran di sekolah terasa selaras dan mendukung pembelajaran aktif',
          type: 'RATING',
          required: true,
        },
        {
          key: 'refleksi_lanjut',
          label: 'Catatan refleksi atau usulan perbaikan pendampingan perencanaan pembelajaran',
          type: 'TEXTAREA',
          required: false,
        },
      ],
    },
  },
  {
    kode: 'D3_2',
    nomor: 2,
    judul: 'Komunikasi Visi-Misi Satuan Pendidikan',
    deskripsi:
      'Kepala sekolah mengomunikasikan visi, misi, dan tujuan satuan pendidikan secara konkret, konsisten, dan bermakna kepada seluruh warga sekolah.',
    fokus_perilaku: [
      'Kepala sekolah menyampaikan visi-misi satuan pendidikan dengan bahasa yang jelas dan mudah dipahami warga sekolah.',
      'Kepala sekolah mengaitkan visi-misi dengan program pembelajaran serta kegiatan harian sekolah.',
      'Kepala sekolah mengajak guru, siswa, dan orang tua berdialog serta memberi ruang umpan balik atas pencapaian visi-misi.',
    ],
    preset_saran: {
      slug_base: 'refleksi-pkks-d3-2-visi-misi',
      nama: 'Survei Refleksi PKKS: Komunikasi Visi-Misi Sekolah (D3.2)',
      deskripsi:
        'Instrumen umpan balik warga sekolah mengenai kejelasan komunikasi dan keterlibatan dalam mewujudkan visi-misi sekolah.',
      warna: '#0ea5e9',
      audiens: ['GURU', 'TENDIK', 'SISWA', 'ORTU'],
      mode_anonim: 'OPSIONAL',
      kategori: [
        { nama: 'Pemahaman Visi-Misi', unit_tujuan: 'KEPSEK' },
        { nama: 'Implementasi Program Sekolah', unit_tujuan: 'HUMAS' },
      ],
      form_schema: [
        {
          key: 'perilaku_1',
          label: 'Visi dan misi sekolah dikomunikasikan dengan jelas dan mudah dipahami',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_2',
          label: 'Kegiatan dan kebijakan sekolah mencerminkan visi-misi yang disampaikan',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_3',
          label: 'Warga sekolah dilibatkan dalam diskusi dan refleksi pencapaian visi-misi',
          type: 'RATING',
          required: true,
        },
        {
          key: 'refleksi_lanjut',
          label: 'Saran agar komunikasi visi-misi semakin berdampak di kelas dan lingkungan sekolah',
          type: 'TEXTAREA',
          required: false,
        },
      ],
    },
  },
  {
    kode: 'D3_3',
    nomor: 3,
    judul: 'Presentasi Program Sekolah',
    deskripsi:
      'Kepala sekolah memaparkan program kerja sekolah berbasis data Rapor Pendidikan dan membuka partisipasi aktif pemangku kepentingan.',
    fokus_perilaku: [
      'Kepala sekolah mempresentasikan program sekolah berdasarkan data kebutuhan nyata dan Rapor Pendidikan.',
      'Kepala sekolah menjelaskan prioritas program, sasaran, dan dampaknya terhadap kualitas belajar murid.',
      'Kepala sekolah merespons pertanyaan dan masukan warga sekolah secara terbuka serta akomodatif.',
    ],
    preset_saran: {
      slug_base: 'refleksi-pkks-d3-3-program-sekolah',
      nama: 'Survei Refleksi PKKS: Presentasi Program Sekolah (D3.3)',
      deskripsi:
        'Umpan balik warga sekolah & orang tua terhadap penyampaian program kerja dan transparansi prioritas sekolah.',
      warna: '#10b981',
      audiens: ['GURU', 'TENDIK', 'ORTU', 'PUBLIK'],
      mode_anonim: 'OPSIONAL',
      kategori: [
        { nama: 'Transparansi Program Kerja', unit_tujuan: 'KEPSEK' },
        { nama: 'Pelibatan Komite & Orang Tua', unit_tujuan: 'HUMAS' },
      ],
      form_schema: [
        {
          key: 'perilaku_1',
          label: 'Program sekolah dipaparkan secara terstruktur dan berbasis data kebutuhan sekolah',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_2',
          label: 'Tujuan dan manfaat program bagi peserta didik dijelaskan dengan konkret',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_3',
          label: 'Kepala sekolah terbuka menerima masukan dan pertanyaan saat sosialisasi program',
          type: 'RATING',
          required: true,
        },
        {
          key: 'refleksi_lanjut',
          label: 'Program prioritas apa yang paling perlu diperkuat ke depan?',
          type: 'TEXTAREA',
          required: false,
        },
      ],
    },
  },
  {
    kode: 'D3_4',
    nomor: 4,
    judul: 'Refleksi Pengelolaan Kurikulum Satuan Pendidikan',
    deskripsi:
      'Kepala sekolah memimpin evaluasi dan refleksi berkala atas pelaksanaan Kurikulum Satuan Pendidikan (KOSP/KSP) agar relevan bagi murid.',
    fokus_perilaku: [
      'Kepala sekolah melibatkan guru dan tim kurikulum dalam mengevaluasi keterlaksanaan KOSP/KSP.',
      'Kepala sekolah menggunakan data hasil belajar dan umpan balik warga sekolah sebagai dasar penyesuaian kurikulum.',
      'Kepala sekolah menindaklanjuti hasil refleksi kurikulum ke dalam jadwal, beban belajar, atau penguatan P5/kokurikuler.',
    ],
    preset_saran: {
      slug_base: 'refleksi-pkks-d3-4-kurikulum',
      nama: 'Survei Refleksi PKKS: Pengelolaan Kurikulum Sekolah (D3.4)',
      deskripsi:
        'Refleksi bersama guru dan siswa mengenai kesesuaian pelaksanaan KOSP, jadwal KBM, serta projek penguatan karakter.',
      warna: '#8b5cf6',
      audiens: ['GURU', 'SISWA', 'TENDIK'],
      mode_anonim: 'OPSIONAL',
      kategori: [
        { nama: 'Pelaksanaan KOSP & Mapel', unit_tujuan: 'KURIKULUM' },
        { nama: 'Projek P5 / Kokurikuler', unit_tujuan: 'KURIKULUM' },
      ],
      form_schema: [
        {
          key: 'perilaku_1',
          label: 'Kepala sekolah aktif mengajak tim mengevaluasi pelaksanaan kurikulum secara berkala',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_2',
          label: 'Penyesuaian kurikulum memperhatikan data belajar dan kebutuhan peserta didik',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_3',
          label: 'Hasil refleksi kurikulum ditindaklanjuti menjadi perbaikan nyata dalam pembelajaran',
          type: 'RATING',
          required: true,
        },
        {
          key: 'refleksi_lanjut',
          label: 'Aspek kurikulum/KBM yang perlu disesuaikan pada semester berjalan atau berikutnya',
          type: 'TEXTAREA',
          required: false,
        },
      ],
    },
  },
  {
    kode: 'D3_5',
    nomor: 5,
    judul: 'Aktivitas Kegiatan Komunitas Belajar',
    deskripsi:
      'Kepala sekolah menginisiasi, mendampingi, dan menjaga keberlanjutan komunitas belajar (kombel) guru untuk berbagi praktik baik.',
    fokus_perilaku: [
      'Kepala sekolah memfasilitasi jadwal, ruang, dan dukungan bagi komunitas belajar di sekolah.',
      'Kepala sekolah ikut hadir dan berpartisipasi aktif mendorong diskusi reflektif di komunitas belajar.',
      'Kepala sekolah memastikan hasil belajar dari komunitas belajar diterapkan guru di dalam kelas.',
    ],
    preset_saran: {
      slug_base: 'refleksi-pkks-d3-5-kombel',
      nama: 'Survei Refleksi PKKS: Komunitas Belajar Sekolah (D3.5)',
      deskripsi:
        'Evaluasi efektivitas kegiatan Komunitas Belajar (Kombel) guru dan dukungan Kepala Sekolah terhadap kolaborasi sejawat.',
      warna: '#f59e0b',
      audiens: ['GURU', 'TENDIK'],
      mode_anonim: 'OPSIONAL',
      kategori: [
        { nama: 'Jadwal & Fasilitasi Kombel', unit_tujuan: 'KURIKULUM' },
        { nama: 'Materi Berbagi Praktik Baik', unit_tujuan: 'KEPSEK' },
      ],
      form_schema: [
        {
          key: 'perilaku_1',
          label: 'Kepala sekolah memfasilitasi pelaksanaan komunitas belajar secara rutin dan terstruktur',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_2',
          label: 'Diskusi dalam komunitas belajar berfokus pada peningkatan belajar murid',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_3',
          label: 'Dukungan kepala sekolah mendorong guru menerapkan hasil kombel di kelas',
          type: 'RATING',
          required: true,
        },
        {
          key: 'refleksi_lanjut',
          label: 'Topik atau bentuk kegiatan komunitas belajar yang Anda harapkan ke depan',
          type: 'TEXTAREA',
          required: false,
        },
      ],
    },
  },
  {
    kode: 'D3_6',
    nomor: 6,
    judul: 'Siklus Peningkatan Kualitas Praktik Pembelajaran',
    deskripsi:
      'Kepala sekolah mengawal siklus observasi pembelajaran, umpan balik konstruktif, serta tindak lanjut perbaikan mengajar guru di kelas.',
    fokus_perilaku: [
      'Kepala sekolah melakukan persiapan dan observasi pembelajaran di kelas secara objektif dan suportif.',
      'Kepala sekolah memberikan umpan balik berbasis bukti pengamatan tanpa menghakimi guru.',
      'Kepala sekolah memantau tindak lanjut perbaikan pembelajaran guru setelah observasi kelas.',
    ],
    preset_saran: {
      slug_base: 'refleksi-pkks-d3-6-siklus-pembelajaran',
      nama: 'Survei Refleksi PKKS: Siklus Kualitas Praktik Pembelajaran (D3.6)',
      deskripsi:
        'Umpan balik guru dan siswa terhadap proses supervisi/observasi kelas dan tindak lanjut peningkatan kualitas pembelajaran.',
      warna: '#14b8a6',
      audiens: ['GURU', 'SISWA'],
      mode_anonim: 'OPSIONAL',
      kategori: [
        { nama: 'Observasi & Supervisi Kelas', unit_tujuan: 'KURIKULUM' },
        { nama: 'Umpan Balik & Tindak Lanjut', unit_tujuan: 'KEPSEK' },
      ],
      form_schema: [
        {
          key: 'perilaku_1',
          label: 'Observasi/supervisi kelas dilakukan secara terencana, nyaman, dan suportif',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_2',
          label: 'Umpan balik pasca-observasi membantu menemukan kekuatan dan area perbaikan mengajar',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_3',
          label: 'Tindak lanjut supervisi berdampak pada suasana belajar yang lebih aktif di kelas',
          type: 'RATING',
          required: true,
        },
        {
          key: 'refleksi_lanjut',
          label: 'Masukan terkait pendampingan praktik pembelajaran di kelas',
          type: 'TEXTAREA',
          required: false,
        },
      ],
    },
  },
  {
    kode: 'D3_7',
    nomor: 7,
    judul: 'Menceritakan Praktik Baik Kepemimpinan',
    deskripsi:
      'Kepala sekolah mendokumentasikan dan membagikan praktik baik kepemimpinan pembelajaran yang menginspirasi warga sekolah maupun jejaring.',
    fokus_perilaku: [
      'Kepala sekolah mengidentifikasi praktik baik kepemimpinan yang berdampak nyata bagi satuan pendidikan.',
      'Kepala sekolah membagikan cerita praktik baik secara jujur termasuk tantangan dan solusinya.',
      'Kepala sekolah mendorong guru dan warga sekolah mereplikasi atau menyesuaikan praktik baik tersebut.',
    ],
    preset_saran: {
      slug_base: 'refleksi-pkks-d3-7-praktik-baik',
      nama: 'Survei Refleksi PKKS: Berbagi Praktik Baik Kepemimpinan (D3.7)',
      deskripsi:
        'Refleksi warga sekolah mengenai dampak berbagi praktik baik kepemimpinan dan budaya inovatif di satuan pendidikan.',
      warna: '#ec4899',
      audiens: ['GURU', 'TENDIK', 'ORTU'],
      mode_anonim: 'OPSIONAL',
      kategori: [
        { nama: 'Diseminasi Praktik Baik', unit_tujuan: 'HUMAS' },
        { nama: 'Inspirasi & Replikasi Inovasi', unit_tujuan: 'KEPSEK' },
      ],
      form_schema: [
        {
          key: 'perilaku_1',
          label: 'Praktik baik kepemimpinan yang dibagikan relevan dengan tantangan nyata sekolah',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_2',
          label: 'Penyampaian praktik baik disertai pembelajaran dari tantangan yang dihadapi',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_3',
          label: 'Berbagi praktik baik menginspirasi guru/staf mencoba inovasi serupa',
          type: 'RATING',
          required: true,
        },
        {
          key: 'refleksi_lanjut',
          label: 'Praktik baik apa di sekolah ini yang menurut Anda layak didokumentasikan lebih luas?',
          type: 'TEXTAREA',
          required: false,
        },
      ],
    },
  },
  {
    kode: 'D3_8',
    nomor: 8,
    judul: 'Refleksi Program Pengembangan Kompetensi Guru',
    deskripsi:
      'Kepala sekolah mengevaluasi efektivitas program pengembangan kompetensi/pelatihan guru serta dampaknya terhadap praktik mengajar.',
    fokus_perilaku: [
      'Kepala sekolah memetakan kebutuhan pengembangan kompetensi guru secara adil dan berbasis data.',
      'Kepala sekolah mengajak guru merefleksikan hasil pelatihan atau pengembangan kompetensi yang diikuti.',
      'Kepala sekolah memastikan hasil pengembangan kompetensi diterapkan untuk meningkatkan kualitas pembelajaran murid.',
    ],
    preset_saran: {
      slug_base: 'refleksi-pkks-d3-8-kompetensi-guru',
      nama: 'Survei Refleksi PKKS: Pengembangan Kompetensi Guru (D3.8)',
      deskripsi:
        'Evaluasi kebutuhan dan dampak program peningkatan kompetensi guru (IHT, pelatihan, workshop) di satuan pendidikan.',
      warna: '#6366f1',
      audiens: ['GURU', 'TENDIK'],
      mode_anonim: 'OPSIONAL',
      kategori: [
        { nama: 'Pemetaan Kebutuhan Pelatihan', unit_tujuan: 'KURIKULUM' },
        { nama: 'Dampak Pelatihan ke Kelas', unit_tujuan: 'KEPSEK' },
      ],
      form_schema: [
        {
          key: 'perilaku_1',
          label: 'Program pengembangan kompetensi guru disesuaikan dengan kebutuhan peningkatan mutu mengajar',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_2',
          label: 'Kepala sekolah memfasilitasi refleksi setelah guru mengikuti pelatihan/IHT',
          type: 'RATING',
          required: true,
        },
        {
          key: 'perilaku_3',
          label: 'Pelatihan yang diikuti guru memberikan dampak nyata pada pembelajaran di kelas',
          type: 'RATING',
          required: true,
        },
        {
          key: 'refleksi_lanjut',
          label: 'Kompetensi atau pelatihan prioritas apa yang paling dibutuhkan guru saat ini?',
          type: 'TEXTAREA',
          required: false,
        },
      ],
    },
  },
];

export const PKKS_D3_MAP = new Map<PkksSubIndikatorCode, PkksD3SubIndikator>(
  PKKS_D3_SUB_INDIKATORS.map((item) => [item.kode, item])
);

export const PKKS_DOKUMEN_AKUNTABILITAS: Array<{
  kategori: PkksBuktiKategoriCode;
  label: string;
  deskripsi: string;
  sumber_absenta: string;
}> = [
  {
    kategori: 'KOSP',
    label: 'Kurikulum Satuan Pendidikan (KOSP / KSP)',
    deskripsi: 'Dokumen kurikulum operasional satuan pendidikan yang berlaku pada tahun pelajaran berjalan.',
    sumber_absenta: 'KOSP Builder & Dokumen Kurikulum',
  },
  {
    kategori: 'PERENCANAAN_SEKOLAH',
    label: 'Perencanaan Satuan Pendidikan (RKJM / RKT / RKAS)',
    deskripsi: 'Rencana kerja jangka menengah, rencana kerja tahunan, dan rencana anggaran sekolah.',
    sumber_absenta: 'Katalog PPID & Arsip Dokumen Sekolah',
  },
  {
    kategori: 'LAPORAN_SEKOLAH',
    label: 'Laporan Satuan Pendidikan & Keterlaksanaan Program',
    deskripsi: 'Laporan realisasi program kerja, rapat koordinasi, dan tindak lanjut aspirasi warga sekolah.',
    sumber_absenta: 'Rapat/Kombel, Kotak Saran PKKS, & PPID',
  },
  {
    kategori: 'KEHADIRAN_GURU',
    label: 'Rangkuman Kehadiran Guru & Keterlaksanaan KBM',
    deskripsi: 'Rekapitulasi kehadiran pendidik dan keterlaksanaan sesi belajar mengajar di kelas.',
    sumber_absenta: 'Presensi Gerbang & Jurnal Sesi KBM',
  },
  {
    kategori: 'SUPERVISI_PEMBELAJARAN',
    label: 'Rekam Supervisi & Pelaksanaan Tugas Pokok',
    deskripsi: 'Bukti observasi pembelajaran guru, perangkat ajar, dan pendampingan kepemimpinan pembelajaran.',
    sumber_absenta: 'Supervisi Akademik & Perangkat Ajar',
  },
];

export interface PkksBerakhlakItem {
  kode: string;
  aspek: string;
  perwujudan: string;
  catatan: string;
}

export const DEFAULT_BERAKHLAK_ITEMS: PkksBerakhlakItem[] = [
  {
    kode: 'BERORIENTASI_PELAYANAN',
    aspek: 'Berorientasi Pelayanan',
    perwujudan: 'Responsif terhadap kebutuhan belajar murid, guru, orang tua, serta layanan informasi publik.',
    catatan: '',
  },
  {
    kode: 'AKUNTABEL',
    aspek: 'Akuntabel',
    perwujudan: 'Mengelola program, kehadiran kelas, dan sumber daya satuan pendidikan secara transparan dan dapat dipertanggungjawabkan.',
    catatan: '',
  },
  {
    kode: 'KOMPETEN',
    aspek: 'Kompeten',
    perwujudan: 'Terus meningkatkan kapabilitas kepemimpinan pembelajaran dan membimbing pengembangan kompetensi guru.',
    catatan: '',
  },
  {
    kode: 'HARMONIS',
    aspek: 'Harmonis',
    perwujudan: 'Membangun iklim sekolah yang aman, inklusif, dan menghargai keberagaman warga satuan pendidikan.',
    catatan: '',
  },
  {
    kode: 'LOYAL',
    aspek: 'Loyal',
    perwujudan: 'Menjaga komitmen terhadap mutu layanan pendidikan nasional serta tata kelola satuan pendidikan.',
    catatan: '',
  },
  {
    kode: 'ADAPTIF',
    aspek: 'Adaptif',
    perwujudan: 'Cepat menyesuaikan strategi manajerial dan digitalisasi sekolah berdasarkan evaluasi serta Rapor Pendidikan.',
    catatan: '',
  },
  {
    kode: 'KOLABORATIF',
    aspek: 'Kolaboratif',
    perwujudan: 'Menggerakkan kerja sama guru, tendik, komite, orang tua, dunia kerja, dan pengawas sekolah.',
    catatan: '',
  },
];
