export interface BiodataCompletenessResult {
  filledCount: number;
  totalFields: number;
  percent: number;
  isComplete: boolean;
  missingFields: string[];
}

export interface ClassBiodataSummary {
  totalSiswa: number;
  completeCount: number;
  incompleteCount: number;
  percent: number;
  incompleteStudents: Array<{
    id: string;
    nama_siswa: string;
    percent: number;
    missingCount: number;
  }>;
}

export const SISWA_BIODATA_SELECT = {
  id: true,
  nama_siswa: true,
  nis: true,
  kelas_id: true,
  nik: true,
  nisn: true,
  tempat_lahir: true,
  tanggal_lahir: true,
  no_hp: true,
  alamat: true,
  tinggi_badan: true,
  berat_badan: true,
  nama_ayah: true,
  nama_ibu: true,
} as const;

export const GURU_BIODATA_SELECT = {
  id: true,
  nama_guru: true,
  nik: true,
  tempat_lahir: true,
  tanggal_lahir: true,
  jenis_kelamin: true,
  no_hp: true,
  alamat: true,
  nama_ibu_kandung: true,
} as const;

function hasText(val: unknown): boolean {
  return typeof val === 'string' ? val.trim().length > 0 : Boolean(val);
}

function hasPositiveOrNumeric(val: unknown): boolean {
  if (val === null || val === undefined || val === '') return false;
  const num = Number(val);
  return Number.isFinite(num) && num > 0;
}

/**
 * SSOT Evaluator Kelengkapan Biodata Siswa (selaras dengan profileCompleteness.ts di Frontend).
 * 10 butir utama: NIK, NISN, Tempat Lahir, Tanggal Lahir, No HP, Alamat, Tinggi, Berat, Nama Ayah, Nama Ibu.
 */
export function evaluateSiswaBiodataCompleteness(siswa: any): BiodataCompletenessResult {
  if (!siswa) {
    return {
      filledCount: 0,
      totalFields: 10,
      percent: 0,
      isComplete: false,
      missingFields: ['Semua data'],
    };
  }

  const checks: Array<{ label: string; filled: boolean }> = [
    { label: 'NIK', filled: hasText(siswa.nik) },
    { label: 'NISN', filled: hasText(siswa.nisn) },
    { label: 'Tempat Lahir', filled: hasText(siswa.tempat_lahir) },
    { label: 'Tanggal Lahir', filled: Boolean(siswa.tanggal_lahir) },
    { label: 'No. HP / WhatsApp', filled: hasText(siswa.no_hp) },
    { label: 'Alamat Tempat Tinggal', filled: hasText(siswa.alamat) },
    { label: 'Tinggi Badan', filled: hasPositiveOrNumeric(siswa.tinggi_badan) },
    { label: 'Berat Badan', filled: hasPositiveOrNumeric(siswa.berat_badan) },
    { label: 'Nama Ayah Kandung', filled: hasText(siswa.nama_ayah) },
    { label: 'Nama Ibu Kandung', filled: hasText(siswa.nama_ibu) },
  ];

  const filledCount = checks.filter((c) => c.filled).length;
  const totalFields = checks.length;
  const percent = Math.round((filledCount / totalFields) * 100);
  const missingFields = checks.filter((c) => !c.filled).map((c) => c.label);

  return {
    filledCount,
    totalFields,
    percent,
    isComplete: filledCount === totalFields,
    missingFields,
  };
}

/**
 * Ringkasan kelengkapan biodata sekumpulan siswa (per kelas binaan atau seluruh sekolah).
 */
export function summarizeStudentsBiodata(students: any[]): ClassBiodataSummary {
  const totalSiswa = students.length;
  if (totalSiswa === 0) {
    return {
      totalSiswa: 0,
      completeCount: 0,
      incompleteCount: 0,
      percent: 100,
      incompleteStudents: [],
    };
  }

  let completeCount = 0;
  const incompleteStudents: ClassBiodataSummary['incompleteStudents'] = [];

  for (const s of students) {
    const res = evaluateSiswaBiodataCompleteness(s);
    if (res.isComplete) {
      completeCount++;
    } else {
      incompleteStudents.push({
        id: String(s.id),
        nama_siswa: String(s.nama_siswa || 'Siswa'),
        percent: res.percent,
        missingCount: res.missingFields.length,
      });
    }
  }

  const incompleteCount = totalSiswa - completeCount;
  const percent = Math.round((completeCount / totalSiswa) * 100);

  return {
    totalSiswa,
    completeCount,
    incompleteCount,
    percent,
    incompleteStudents,
  };
}

/**
 * SSOT Evaluator Kelengkapan Biodata Pribadi Guru / Staf (7 butir inti non-ASN/ASN).
 */
export function evaluateGuruBiodataCompleteness(guru: any): BiodataCompletenessResult {
  if (!guru) {
    return {
      filledCount: 0,
      totalFields: 7,
      percent: 0,
      isComplete: false,
      missingFields: ['Semua data'],
    };
  }

  const checks: Array<{ label: string; filled: boolean }> = [
    { label: 'NIK', filled: hasText(guru.nik) },
    { label: 'Tempat Lahir', filled: hasText(guru.tempat_lahir) },
    { label: 'Tanggal Lahir', filled: Boolean(guru.tanggal_lahir) },
    { label: 'Jenis Kelamin', filled: hasText(guru.jenis_kelamin) },
    { label: 'No. HP / WhatsApp', filled: hasText(guru.no_hp) },
    { label: 'Alamat', filled: hasText(guru.alamat) },
    { label: 'Nama Ibu Kandung', filled: hasText(guru.nama_ibu_kandung) },
  ];

  const filledCount = checks.filter((c) => c.filled).length;
  const totalFields = checks.length;
  const percent = Math.round((filledCount / totalFields) * 100);
  const missingFields = checks.filter((c) => !c.filled).map((c) => c.label);

  return {
    filledCount,
    totalFields,
    percent,
    isComplete: filledCount === totalFields,
    missingFields,
  };
}
