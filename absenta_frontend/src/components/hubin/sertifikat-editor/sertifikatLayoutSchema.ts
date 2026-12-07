import {
  type SertifikatPklPrintData,
  formatTanggalIndonesia,
  getPredikatHuruf,
  getPredikatLabel,
} from '../../../utils/print/modules/pdfSertifikatPkl';
import type { ModernSheetTenantInfo } from '../SertifikatPklModernSheets';

export type SertifikatPageSide = 'front' | 'back';

export type SertifikatFrameStyle = 'none' | 'classic_double' | 'modern_navy_gold' | 'minimal_line';

export type SertifikatKopMode = 'school_header' | 'custom_lines';

export interface SertifikatKopLine {
  id: string;
  text: string;
  fontSize?: number; // in pt
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  uppercase?: boolean;
  color?: string;
}

export type SertifikatElementType =
  | 'text'
  | 'kop_surat'
  | 'biodata_table'
  | 'nilai_table'
  | 'signature_kepsek'
  | 'signature_dudi'
  | 'foto_siswa'
  | 'divider'
  | 'box';

export interface SertifikatLayoutElement {
  id: string;
  type: SertifikatElementType;
  label: string;
  /** Position and size in millimeters on A4 Landscape (297 x 210 mm) */
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex?: number;
  visible?: boolean;
  locked?: boolean;
  /** Typography / text properties */
  content?: string;
  fontSize?: number; // in pt
  fontWeight?: 'normal' | 'semibold' | 'bold';
  fontStyle?: 'normal' | 'italic';
  fontFamily?: 'sans' | 'serif' | 'mono';
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  color?: string;
  letterSpacing?: number; // in px
  lineHeight?: number;
  textTransform?: 'none' | 'uppercase';
  underline?: boolean;
  /** Shape / container properties */
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number; // in px
  borderRadius?: number; // in px
  opacity?: number; // 0..1
  /** Kop surat hybrid properties */
  kopMode?: SertifikatKopMode;
  kopLines?: SertifikatKopLine[];
  kopShowDivider?: boolean;
  kopShowLogoLeft?: boolean;
  kopShowLogoRight?: boolean;
}

export interface SertifikatPageConfig {
  backgroundColor: string;
  backgroundImage?: string;
  frameStyle: SertifikatFrameStyle;
  elements: SertifikatLayoutElement[];
}

export interface SertifikatCustomLayout {
  version: 1;
  name: string;
  updatedAt?: string;
  front: SertifikatPageConfig;
  back: SertifikatPageConfig;
}

export const A4_LANDSCAPE_W_MM = 297;
export const A4_LANDSCAPE_H_MM = 210;

export interface SertifikatVariableDef {
  token: string;
  label: string;
  group: 'Siswa' | 'Sertifikat' | 'DUDI' | 'Nilai' | 'Sekolah';
}

export const SERTIFIKAT_VARIABLES: SertifikatVariableDef[] = [
  { token: '{{nama_siswa}}', label: 'Nama Siswa', group: 'Siswa' },
  { token: '{{nis}}', label: 'NIS', group: 'Siswa' },
  { token: '{{nisn}}', label: 'NISN', group: 'Siswa' },
  { token: '{{ttl}}', label: 'Tempat, Tgl Lahir', group: 'Siswa' },
  { token: '{{kelas}}', label: 'Kelas', group: 'Siswa' },
  { token: '{{program_keahlian}}', label: 'Program Keahlian', group: 'Siswa' },
  { token: '{{konsentrasi_keahlian}}', label: 'Konsentrasi Keahlian', group: 'Siswa' },
  { token: '{{nomor_sertifikat}}', label: 'Nomor Sertifikat', group: 'Sertifikat' },
  { token: '{{tanggal_terbit}}', label: 'Kota & Tgl Terbit', group: 'Sertifikat' },
  { token: '{{durasi_jp}}', label: 'Durasi (JP)', group: 'Sertifikat' },
  { token: '{{periode_mulai}}', label: 'Tgl Mulai PKL', group: 'Sertifikat' },
  { token: '{{periode_selesai}}', label: 'Tgl Selesai PKL', group: 'Sertifikat' },
  { token: '{{nama_dudi}}', label: 'Nama DUDI / Mitra', group: 'DUDI' },
  { token: '{{alamat_dudi}}', label: 'Alamat DUDI', group: 'DUDI' },
  { token: '{{pimpinan_dudi}}', label: 'Nama Pimpinan/PIC DUDI', group: 'DUDI' },
  { token: '{{jabatan_dudi}}', label: 'Jabatan Pimpinan DUDI', group: 'DUDI' },
  { token: '{{nilai_akhir}}', label: 'Nilai Akhir', group: 'Nilai' },
  { token: '{{predikat}}', label: 'Predikat (BAIK, dll)', group: 'Nilai' },
  { token: '{{predikat_huruf}}', label: 'Huruf Mutu (A/B/C)', group: 'Nilai' },
  { token: '{{nama_sekolah}}', label: 'Nama Sekolah', group: 'Sekolah' },
  { token: '{{kepala_sekolah}}', label: 'Nama Kepala Sekolah', group: 'Sekolah' },
  { token: '{{nip_kepala}}', label: 'NIP Kepala Sekolah', group: 'Sekolah' },
];

export const ELEMENT_PALETTE: Array<{
  type: SertifikatElementType;
  label: string;
  description: string;
  defaultW: number;
  defaultH: number;
}> = [
  { type: 'text', label: 'Blok Teks / Variabel', description: 'Teks bebas + variabel {{nama_siswa}}', defaultW: 160, defaultH: 14 },
  { type: 'kop_surat', label: 'Kop Surat Sekolah', description: 'Header dinas & logo otomatis', defaultW: 257, defaultH: 34 },
  { type: 'biodata_table', label: 'Tabel Biodata Siswa', description: 'Nama, TTL, NIS/NISN, Jurusan', defaultW: 220, defaultH: 42 },
  { type: 'nilai_table', label: 'Tabel Transkrip Nilai', description: 'Rekap Hard/Soft skills & Nilai Akhir', defaultW: 255, defaultH: 94 },
  { type: 'signature_kepsek', label: 'TTD Kepala Sekolah', description: 'Titimangsa, Kepsek & NIP', defaultW: 84, defaultH: 40 },
  { type: 'signature_dudi', label: 'TTD Pimpinan DUDI', description: 'Titimangsa, Pimpinan/PIC DUDI', defaultW: 86, defaultH: 42 },
  { type: 'foto_siswa', label: 'Pas Foto Siswa 3x4', description: 'Bingkai foto resmi siswa', defaultW: 26, defaultH: 34 },
  { type: 'divider', label: 'Garis Pemisah', description: 'Garis horizontal dekoratif', defaultW: 160, defaultH: 2 },
  { type: 'box', label: 'Kotak / Dekorasi', description: 'Kotak latar atau bingkai aksen', defaultW: 80, defaultH: 20 },
];

export function computeCertSummary(certData: SertifikatPklPrintData) {
  const p = certData.penilaian;
  const hardScores = [p.hard_kompetensi_teknis ?? 88, p.hard_sop_k3lh ?? 89, p.hard_alur_bisnis ?? 87];
  const softScores = [
    p.soft_kedisiplinan ?? 83,
    p.soft_kerajinan_inisiatif ?? 84,
    p.soft_kerjasama ?? 86,
    p.soft_kejujuran ?? 88,
    p.soft_tanggung_jawab ?? 85,
  ];
  const allScores = [...hardScores, ...softScores];
  const avg = allScores.reduce((a, b) => a + b, 0) / allScores.length;
  const finalScore = p.nilai_akhir_pkl ?? avg;
  const rounded = Math.round(finalScore * 100) / 100;
  const finalScoreStr = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
  const predikat = p.predikat_pkl ? p.predikat_pkl.toUpperCase() : getPredikatLabel(finalScore).toUpperCase();
  const predikatHuruf = getPredikatHuruf(finalScore);
  return { finalScore, finalScoreStr, predikat, predikatHuruf };
}

export function resolveSertifikatText(
  raw: string | undefined,
  certData: SertifikatPklPrintData,
  periodeMulai?: string | Date | null,
  periodeSelesai?: string | Date | null
): string {
  if (!raw) return '';
  const { finalScoreStr, predikat, predikatHuruf } = computeCertSummary(certData);
  const tglLahirStr = certData.siswa.tanggal_lahir ? formatTanggalIndonesia(certData.siswa.tanggal_lahir) : '';
  const ttl = certData.siswa.tempat_lahir && tglLahirStr
    ? `${certData.siswa.tempat_lahir}, ${tglLahirStr}`
    : certData.siswa.tempat_lahir || tglLahirStr || '-';

  const mulaiStr = periodeMulai ? formatTanggalIndonesia(periodeMulai) : '-';
  const selesaiStr = periodeSelesai ? formatTanggalIndonesia(periodeSelesai) : '-';

  const map: Record<string, string> = {
    '{{nama_siswa}}': certData.siswa.nama_siswa || '-',
    '{{nis}}': certData.siswa.nis || '-',
    '{{nisn}}': certData.siswa.nisn || '-',
    '{{ttl}}': ttl,
    '{{kelas}}': certData.siswa.nama_kelas || '-',
    '{{program_keahlian}}': certData.siswa.program_keahlian || '-',
    '{{konsentrasi_keahlian}}': certData.siswa.konsentrasi_keahlian || '-',
    '{{nomor_sertifikat}}': certData.nomor_sertifikat || '-',
    '{{tanggal_terbit}}': certData.tanggal_terbit || '-',
    '{{durasi_jp}}': certData.durasi_jp || '792',
    '{{periode_mulai}}': mulaiStr,
    '{{periode_selesai}}': selesaiStr,
    '{{nama_dudi}}': certData.mitra.nama || '-',
    '{{alamat_dudi}}': certData.mitra.alamat || '-',
    '{{pimpinan_dudi}}': certData.mitra.penanggung_jawab_nama || certData.mitra.instruktur_nama || '................................',
    '{{jabatan_dudi}}': certData.mitra.penanggung_jawab_jabatan || 'Pimpinan / Pembimbing Lapangan',
    '{{nilai_akhir}}': finalScoreStr,
    '{{predikat}}': predikat,
    '{{predikat_huruf}}': predikatHuruf,
    '{{nama_sekolah}}': certData.sekolah.nama || '-',
    '{{kepala_sekolah}}': certData.sekolah.kepala_sekolah || '-',
    '{{nip_kepala}}': certData.sekolah.nip_kepala || '-',
  };

  let out = raw;
  for (const [token, value] of Object.entries(map)) {
    out = out.split(token).join(value);
  }
  return out;
}

/**
 * Membangun daftar baris kop surat default dari profil sekolah / print_header_lines
 * sebagai titik awal saat admin memilih mode Kustom Per Baris.
 */
export function buildDefaultKopLinesFromTenant(
  tenantInfo?: ModernSheetTenantInfo | null,
  certData?: SertifikatPklPrintData | null
): SertifikatKopLine[] {
  const customHeaderLines = tenantInfo?.print_header_lines;
  if (Array.isArray(customHeaderLines) && customHeaderLines.length > 0) {
    return customHeaderLines.map((item, idx) => {
      if (typeof item === 'string') {
        const isTitleLine = idx === customHeaderLines.length - 1 || item.toUpperCase().includes('SMK');
        return {
          id: `kop-line-${idx + 1}`,
          text: item,
          fontSize: isTitleLine ? 12.5 : 9.5,
          bold: true,
          italic: false,
          underline: false,
          uppercase: true,
          color: '#0f172a',
        };
      }
      return {
        id: `kop-line-${idx + 1}`,
        text: item.text || '',
        fontSize: item.fontSize ?? 10,
        bold: item.bold ?? true,
        italic: item.italic ?? false,
        underline: item.underline ?? false,
        uppercase: false,
        color: '#0f172a',
      };
    });
  }

  const lines: SertifikatKopLine[] = [];
  if (tenantInfo?.nama_dinas_atas) {
    lines.push({
      id: 'kop-dinas-atas',
      text: tenantInfo.nama_dinas_atas,
      fontSize: 9.5,
      bold: true,
      uppercase: true,
      color: '#0f172a',
    });
  }
  if (tenantInfo?.nama_dinas_bawah) {
    lines.push({
      id: 'kop-dinas-bawah',
      text: tenantInfo.nama_dinas_bawah,
      fontSize: 9.5,
      bold: true,
      uppercase: true,
      color: '#0f172a',
    });
  }
  if (tenantInfo?.nama_cabang_dinas) {
    lines.push({
      id: 'kop-cabang',
      text: tenantInfo.nama_cabang_dinas,
      fontSize: 8.5,
      bold: true,
      uppercase: true,
      color: '#1e293b',
    });
  }

  const schoolName = tenantInfo?.name || certData?.sekolah?.nama || 'NAMA SEKOLAH';
  lines.push({
    id: 'kop-sekolah',
    text: schoolName,
    fontSize: 12.5,
    bold: true,
    uppercase: true,
    color: '#020617',
  });

  const addrPhone = [
    tenantInfo?.address || certData?.sekolah?.alamat || '',
    tenantInfo?.phone ? `Telp. ${tenantInfo.phone}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
  if (addrPhone) {
    lines.push({
      id: 'kop-alamat',
      text: addrPhone,
      fontSize: 7.5,
      bold: false,
      uppercase: false,
      color: '#334155',
    });
  }

  const webEmail = [
    tenantInfo?.website ? `Website: ${tenantInfo.website}` : '',
    tenantInfo?.email ? `Email: ${tenantInfo.email}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
  if (webEmail) {
    lines.push({
      id: 'kop-kontak',
      text: webEmail,
      fontSize: 7.2,
      bold: false,
      uppercase: false,
      color: '#475569',
    });
  }

  return lines;
}

export function createSampleCertData(): SertifikatPklPrintData {
  return {
    nomor_sertifikat: '425.1/0630/SMKN1PLD-KCD Wil.IV',
    durasi_jp: '792',
    tanggal_terbit: 'Purwakarta, 22 Desember 2026',
    assessment_mode: 'DUDI_ONLY',
    weight_dudi: 70,
    weight_laporan: 15,
    weight_sidang: 15,
    sekolah: {
      nama: 'SMK NEGERI 1 PLERED',
      alamat: 'Jl. Rawasari, Plered - Purwakarta 41162',
      kota: 'Purwakarta',
      kode_pos: '41162',
      telepon: '(0264) 7504001',
      email: 'smkneple@gmail.com',
      website: 'https://smknegeri1plered.sch.id',
      kepala_sekolah: 'Wahyu Tamimbarkah, S.Pd.',
      nip_kepala: '197111022008011001',
    },
    siswa: {
      nama_siswa: 'AGNIE AULIA VIRDA',
      nis: '2425100469',
      nisn: '0097430194',
      tempat_lahir: 'Purwakarta',
      tanggal_lahir: new Date('2009-06-04'),
      foto: null,
      program_keahlian: 'Akuntansi dan Keuangan Lembaga',
      konsentrasi_keahlian: 'Akuntansi',
      nama_kelas: 'XII AKL 1',
    },
    mitra: {
      nama: 'PT. MITRA INDUSTRI NUSANTARA',
      alamat: 'Jl. Raya Industri No. 12, Purwakarta',
      penanggung_jawab_nama: 'Budi Santoso, S.E.',
      penanggung_jawab_jabatan: 'HRD & Pembimbing Lapangan',
      instruktur_nama: 'Budi Santoso, S.E.',
    },
    penilaian: {
      hard_kompetensi_teknis: 90,
      hard_sop_k3lh: 88,
      hard_alur_bisnis: 87,
      soft_kedisiplinan: 91,
      soft_kerajinan_inisiatif: 89,
      soft_kerjasama: 90,
      soft_kejujuran: 92,
      soft_tanggung_jawab: 90,
      nilai_akhir_pkl: 89.6,
      predikat_pkl: 'BAIK',
    },
  };
}

/**
 * Default starter layout (Classic Formal structured for visual editing)
 */
export function createDefaultCustomLayout(preset: 'classic' | 'modern' | 'blanko' = 'classic'): SertifikatCustomLayout {
  const isModern = preset === 'modern';
  const isBlanko = preset === 'blanko';

  const primaryColor = isModern ? '#16325C' : '#0f172a';
  const accentColor = isModern ? '#A6863B' : '#1e293b';

  const frontElements: SertifikatLayoutElement[] = [
    ...(isBlanko
      ? []
      : [
          {
            id: 'front-kop',
            type: 'kop_surat' as const,
            label: 'Kop Surat Resmi',
            x: 16,
            y: 11,
            w: 265,
            h: 32,
            zIndex: 1,
            visible: true,
          },
        ]),
    {
      id: 'front-title',
      type: 'text',
      label: 'Judul Sertifikat',
      x: 24,
      y: isBlanko ? 46 : 47,
      w: 249,
      h: 12,
      zIndex: 2,
      visible: true,
      content: 'SERTIFIKAT PRAKTIK KERJA LAPANGAN',
      fontSize: isModern ? 20 : 15,
      fontWeight: 'bold',
      fontFamily: isModern ? 'serif' : 'sans',
      textAlign: 'center',
      color: primaryColor,
      letterSpacing: isModern ? 1.5 : 0.6,
      textTransform: 'uppercase',
      underline: !isModern,
    },
    {
      id: 'front-nomor',
      type: 'text',
      label: 'Nomor Sertifikat',
      x: 40,
      y: isBlanko ? 59 : 59,
      w: 217,
      h: 7,
      zIndex: 3,
      visible: true,
      content: 'Nomor : {{nomor_sertifikat}}',
      fontSize: 10,
      fontWeight: 'normal',
      fontFamily: 'sans',
      textAlign: 'center',
      color: '#334155',
    },
    ...(isModern
      ? [
          {
            id: 'front-divider',
            type: 'divider' as const,
            label: 'Garis Aksen Emas',
            x: 98,
            y: 67,
            w: 101,
            h: 2,
            zIndex: 4,
            visible: true,
            borderColor: accentColor,
            borderWidth: 2,
          },
        ]
      : []),
    {
      id: 'front-intro',
      type: 'text',
      label: 'Kalimat Pembuka',
      x: 22,
      y: 71,
      w: 253,
      h: 8,
      zIndex: 5,
      visible: true,
      content: 'Kepala {{nama_sekolah}} menerangkan bahwa :',
      fontSize: 10.5,
      fontWeight: 'normal',
      fontFamily: 'sans',
      textAlign: isModern ? 'center' : 'left',
      color: '#0f172a',
    },
    {
      id: 'front-biodata',
      type: 'biodata_table',
      label: 'Tabel Biodata Siswa',
      x: 28,
      y: 80,
      w: 214,
      h: 44,
      zIndex: 6,
      visible: true,
      fontSize: 10,
      fontFamily: 'sans',
      color: '#0f172a',
    },
    {
      id: 'front-statement',
      type: 'text',
      label: 'Keterangan Kelulusan PKL',
      x: 22,
      y: 127,
      w: 253,
      h: 16,
      zIndex: 7,
      visible: true,
      content:
        'Telah melaksanakan Praktik Kerja Lapangan (PKL) selama {{durasi_jp}} jam pada tanggal {{periode_mulai}} s.d {{periode_selesai}} di {{nama_dudi}} dengan predikat "{{predikat}}".',
      fontSize: 10.5,
      fontWeight: 'normal',
      fontFamily: 'sans',
      textAlign: 'justify',
      lineHeight: 1.5,
      color: '#0f172a',
    },
    {
      id: 'front-foto',
      type: 'foto_siswa',
      label: 'Pas Foto Siswa',
      x: 135,
      y: 152,
      w: 26,
      h: 34,
      zIndex: 8,
      visible: true,
      borderColor: '#94a3b8',
      borderWidth: 1,
    },
    {
      id: 'front-ttd-kepsek',
      type: 'signature_kepsek',
      label: 'TTD Kepala Sekolah',
      x: 192,
      y: 149,
      w: 85,
      h: 44,
      zIndex: 9,
      visible: true,
      fontSize: 10,
      fontFamily: 'sans',
      color: '#0f172a',
    },
  ];

  const backElements: SertifikatLayoutElement[] = [
    {
      id: 'back-title',
      type: 'text',
      label: 'Judul Transkrip',
      x: 24,
      y: 15,
      w: 249,
      h: 11,
      zIndex: 1,
      visible: true,
      content: 'DAFTAR NILAI PRAKTIK KERJA LAPANGAN (PKL)',
      fontSize: 14,
      fontWeight: 'bold',
      fontFamily: isModern ? 'serif' : 'sans',
      textAlign: 'center',
      color: primaryColor,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
    },
    {
      id: 'back-subtitle',
      type: 'text',
      label: 'Subjudul Identitas Siswa',
      x: 24,
      y: 26,
      w: 249,
      h: 8,
      zIndex: 2,
      visible: true,
      content: '{{nama_siswa}} • NIS: {{nis}} • {{konsentrasi_keahlian}} • {{nama_dudi}}',
      fontSize: 9.5,
      fontWeight: 'semibold',
      fontFamily: 'sans',
      textAlign: 'center',
      color: '#475569',
    },
    {
      id: 'back-nilai-table',
      type: 'nilai_table',
      label: 'Tabel Nilai Hard & Soft Skills',
      x: 20,
      y: 37,
      w: 257,
      h: 102,
      zIndex: 3,
      visible: true,
      fontSize: 9.5,
      fontFamily: 'sans',
      color: '#0f172a',
      borderColor: primaryColor,
    },
    {
      id: 'back-legend',
      type: 'text',
      label: 'Keterangan Predikat',
      x: 20,
      y: 142,
      w: 257,
      h: 7,
      zIndex: 4,
      visible: true,
      content: 'Keterangan Predikat: 90–100 = Sangat Baik | 80–89 = Baik | 70–79 = Cukup | < 70 = Kurang',
      fontSize: 8.5,
      fontWeight: 'normal',
      fontFamily: 'sans',
      textAlign: 'center',
      color: '#475569',
    },
    {
      id: 'back-ttd-dudi',
      type: 'signature_dudi',
      label: 'TTD Pimpinan / PIC DUDI',
      x: 192,
      y: 152,
      w: 86,
      h: 44,
      zIndex: 5,
      visible: true,
      fontSize: 10,
      fontFamily: 'sans',
      color: '#0f172a',
    },
  ];

  return {
    version: 1,
    name:
      preset === 'modern'
        ? 'Desain Kustom (Basis Modern)'
        : preset === 'blanko'
          ? 'Desain Kustom (Basis Blangko)'
          : 'Desain Kustom (Basis Klasik)',
    updatedAt: new Date().toISOString(),
    front: {
      backgroundColor: '#ffffff',
      frameStyle: isModern ? 'modern_navy_gold' : isBlanko ? 'none' : 'classic_double',
      elements: frontElements,
    },
    back: {
      backgroundColor: '#ffffff',
      frameStyle: isModern ? 'modern_navy_gold' : isBlanko ? 'none' : 'minimal_line',
      elements: backElements,
    },
  };
}
