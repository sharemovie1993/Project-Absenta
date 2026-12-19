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

export interface PkksD3PresetMeta {
  kode: PkksSubIndikatorCode;
  nomor: number;
  judul: string;
  deskripsi: string;
  fokus_perilaku: string[];
}

export const PKKS_D3_INDICATORS: PkksD3PresetMeta[] = [
  {
    kode: 'D3_1',
    nomor: 1,
    judul: 'Memandu Perencanaan Pembelajaran',
    deskripsi:
      'Membimbing dan mendampingi guru menyusun perencanaan pembelajaran (ATP, Modul Ajar, asesmen) yang berpusat pada murid.',
    fokus_perilaku: [
      'Memfasilitasi analisis kebutuhan belajar murid sebelum menyusun perencanaan pembelajaran.',
      'Memberikan umpan balik konstruktif terhadap perangkat ajar/ATP guru.',
      'Memastikan perencanaan selaras dengan capaian kurikulum dan konteks sekolah.',
    ],
  },
  {
    kode: 'D3_2',
    nomor: 2,
    judul: 'Komunikasi Visi-Misi Satuan Pendidikan',
    deskripsi:
      'Mengomunikasikan visi, misi, dan tujuan satuan pendidikan secara konkret, konsisten, dan bermakna kepada seluruh warga sekolah.',
    fokus_perilaku: [
      'Menyampaikan visi-misi satuan pendidikan dengan bahasa yang jelas dan mudah dipahami.',
      'Mengaitkan visi-misi dengan program pembelajaran dan kegiatan harian sekolah.',
      'Mengajak guru, siswa, dan orang tua berdialog serta memberi ruang umpan balik.',
    ],
  },
  {
    kode: 'D3_3',
    nomor: 3,
    judul: 'Presentasi Program Sekolah',
    deskripsi:
      'Memaparkan program kerja sekolah berbasis data Rapor Pendidikan dan membuka partisipasi aktif pemangku kepentingan.',
    fokus_perilaku: [
      'Mempresentasikan program sekolah berdasarkan data kebutuhan nyata dan Rapor Pendidikan.',
      'Menjelaskan prioritas program, sasaran, dan dampaknya terhadap kualitas belajar murid.',
      'Merespons pertanyaan dan masukan warga sekolah secara terbuka serta akomodatif.',
    ],
  },
  {
    kode: 'D3_4',
    nomor: 4,
    judul: 'Refleksi Pengelolaan Kurikulum Satuan Pendidikan',
    deskripsi:
      'Memimpin evaluasi dan refleksi berkala atas pelaksanaan Kurikulum Satuan Pendidikan (KOSP/KSP) agar relevan bagi murid.',
    fokus_perilaku: [
      'Melibatkan guru dan tim kurikulum mengevaluasi keterlaksanaan KOSP/KSP.',
      'Menggunakan data hasil belajar dan umpan balik warga sekolah untuk penyesuaian kurikulum.',
      'Menindaklanjuti hasil refleksi ke dalam jadwal, beban belajar, atau penguatan kokurikuler.',
    ],
  },
  {
    kode: 'D3_5',
    nomor: 5,
    judul: 'Aktivitas Kegiatan Komunitas Belajar',
    deskripsi:
      'Menginisiasi, mendampingi, dan menjaga keberlanjutan komunitas belajar (kombel) guru untuk berbagi praktik baik.',
    fokus_perilaku: [
      'Memfasilitasi jadwal, ruang, dan dukungan bagi komunitas belajar di sekolah.',
      'Hadir dan mendorong diskusi reflektif di komunitas belajar.',
      'Memastikan hasil belajar komunitas diterapkan guru di dalam kelas.',
    ],
  },
  {
    kode: 'D3_6',
    nomor: 6,
    judul: 'Siklus Peningkatan Kualitas Praktik Pembelajaran',
    deskripsi:
      'Mengawal siklus observasi pembelajaran, umpan balik konstruktif, serta tindak lanjut perbaikan mengajar guru di kelas.',
    fokus_perilaku: [
      'Melakukan persiapan dan observasi pembelajaran di kelas secara objektif dan suportif.',
      'Memberikan umpan balik berbasis bukti pengamatan tanpa menghakimi guru.',
      'Memantau tindak lanjut perbaikan pembelajaran guru setelah observasi kelas.',
    ],
  },
  {
    kode: 'D3_7',
    nomor: 7,
    judul: 'Menceritakan Praktik Baik Kepemimpinan',
    deskripsi:
      'Mendokumentasikan dan membagikan praktik baik kepemimpinan pembelajaran yang menginspirasi warga sekolah maupun jejaring.',
    fokus_perilaku: [
      'Mengidentifikasi praktik baik kepemimpinan yang berdampak nyata bagi satuan pendidikan.',
      'Membagikan cerita praktik baik secara jujur termasuk tantangan dan solusinya.',
      'Mendorong guru dan warga sekolah mereplikasi atau menyesuaikan praktik baik tersebut.',
    ],
  },
  {
    kode: 'D3_8',
    nomor: 8,
    judul: 'Refleksi Program Pengembangan Kompetensi Guru',
    deskripsi:
      'Mengevaluasi efektivitas program pengembangan kompetensi/pelatihan guru serta dampaknya terhadap praktik mengajar.',
    fokus_perilaku: [
      'Memetakan kebutuhan pengembangan kompetensi guru secara adil dan berbasis data.',
      'Mengajak guru merefleksikan hasil pelatihan atau pengembangan kompetensi.',
      'Memastikan hasil pengembangan kompetensi diterapkan untuk mutu belajar murid.',
    ],
  },
];

export const PKKS_DOKUMEN_AKUNTABILITAS_META: Array<{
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
    sumber_absenta: 'Perencanaan Sekolah (RKJM/RKT/RKAS) & PPID',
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

export const PKKS_BUKTI_KATEGORI_LABELS: Record<string, string> = {
  KOSP: 'Kurikulum Satuan Pendidikan (KOSP)',
  PERENCANAAN_SEKOLAH: 'Perencanaan Sekolah (RKJM/RKT/RKAS)',
  LAPORAN_SEKOLAH: 'Laporan Satuan Pendidikan',
  KEHADIRAN_GURU: 'Rangkuman Kehadiran Guru & KBM',
  SUPERVISI_PEMBELAJARAN: 'Supervisi & Tugas Pokok Pembelajaran',
  BASELINE: 'Bukti Tahap Baseline',
  MIDLINE: 'Bukti Tahap Midline (Tindak Lanjut)',
  ENDLINE: 'Bukti Tahap Endline (Refleksi & Evaluasi)',
  PENGEMBANGAN_KOMPETENSI: 'Sertifikat / Pengembangan Kompetensi',
};

export interface PkksJenjangTerminology {
  jenjangCode: string;
  isMadrasah: boolean;
  code: 'PKKM' | 'PKKS';
  fullName: string;
  kepalaTitle: string;
  pengawasTitle: string;
  penilaiTitle: string;
  penilaiPlaceholder: string;
  kurikulumShort: 'KOM' | 'KOSP';
  instansiLabel: 'Kemenag' | 'Kemendikdasmen';
  platformLabel: string;
}

export function getPkksJenjangTerminology(jenjang?: string): PkksJenjangTerminology {
  const j = (jenjang || 'SMK').trim().toUpperCase();
  const isMadrasah = j === 'MI' || j === 'MTS' || j === 'MA' || j === 'MAK';
  const isDasarMenengahPertama = j === 'SD' || j === 'SMP';

  if (isMadrasah) {
    return {
      jenjangCode: j,
      isMadrasah: true,
      code: 'PKKM',
      fullName: 'Penilaian Kinerja Kepala Madrasah (PKKM)',
      kepalaTitle: 'Kepala Madrasah',
      pengawasTitle: 'Pengawas Madrasah',
      penilaiTitle: 'Kepala Kankemenag',
      penilaiPlaceholder: 'Misal: Kepala Kankemenag Kab/Kota',
      kurikulumShort: 'KOM',
      instansiLabel: 'Kemenag',
      platformLabel: 'Standar Kemenag • Indikator D3',
    };
  }

  return {
    jenjangCode: j,
    isMadrasah: false,
    code: 'PKKS',
    fullName: 'Pengelolaan Kinerja Kepala Sekolah (PKKS)',
    kepalaTitle: 'Kepala Sekolah',
    pengawasTitle: 'Pengawas Sekolah',
    penilaiTitle: isDasarMenengahPertama
      ? 'Kepala Dinas Pendidikan Kab/Kota'
      : 'Kepala Dinas / KCD Provinsi',
    penilaiPlaceholder: isDasarMenengahPertama
      ? 'Misal: Kepala Dinas Pendidikan Kab/Kota'
      : 'Misal: Kepala KCD Wilayah IV',
    kurikulumShort: 'KOSP',
    instansiLabel: 'Kemendikdasmen',
    platformLabel: 'Ruang GTK Ready • Indikator D3',
  };
}
