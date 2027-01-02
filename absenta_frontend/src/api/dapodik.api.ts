import axiosInstance from '@/lib/axiosInstance';

export interface ServerNetworkInfo {
  primaryIp: string;
  allIps: { address: string; family: string; interface: string; isInternal: boolean }[];
  port: number;
}

export interface DapodikConfig {
  id?: string;
  tenant_id?: string;
  dapodik_host: string;
  npsn: string;
  api_token: string;
  is_active?: boolean;
  last_sync_at?: string | null;
  last_status?: 'SUCCESS' | 'FAILED' | 'TIMEOUT' | null;
  school_name?: string | null;
  is_configured?: boolean;
}

export interface StudentDiffItem {
  field: string;
  label: string;
  dapodikValue: any;
  absentaValue: any;
}

export type StudentReconciliationStatus = 'MATCH' | 'MISMATCH' | 'DAPODIK_ONLY' | 'ABSENTA_ONLY';

export interface BiodataCompletenessSummary {
  filledCount: number;
  totalFields: number;
  percent: number;
  isComplete: boolean;
  missingFields: string[];
}

export interface StudentAcademicRegistrationMeta {
  isRegisteredInActivePeriod: boolean;
  activePeriodLabel: string | null;
  lastRegisteredKelas: string | null;
  lastRegisteredPeriod: string | null;
}

export interface StudentArchiveMatch {
  id: string;
  nama_siswa: string;
  status: string;
  nis?: string | null;
  nisn?: string | null;
  tanggal_keluar?: string | null;
  alasan_keluar?: string | null;
  last_kelas?: string | null;
  match_kind: 'MUTASI_NONAKTIF' | 'MASTER_UNREGISTERED';
}

export interface StudentWaliKelasInfo {
  nama: string;
  no_hp?: string | null;
  kelas_nama?: string | null;
}

export interface ReconciledStudent {
  id: string;
  nisn: string;
  nik: string | null;
  nis: string | null;
  nama: string;
  jenis_kelamin: string;
  tempat_lahir?: string | null;
  tanggal_lahir?: string | null;
  rombel?: string | null;
  status: StudentReconciliationStatus;
  diffs: StudentDiffItem[];
  biodataCompleteness?: BiodataCompletenessSummary;
  academicRegistration?: StudentAcademicRegistrationMeta;
  absentaArchiveMatch?: StudentArchiveMatch | null;
  waliKelas?: StudentWaliKelasInfo | null;
  dapodikRaw?: any;
  absentaRaw?: any;
}

export interface ReconciliationSummary {
  totalDapodik: number;
  totalAbsenta: number;
  matchCount: number;
  mismatchCount: number;
  dapodikOnlyCount: number;
  absentaOnlyCount: number;
}

export interface StagingStorageMeta {
  exists: boolean;
  savedAt: string | null;
  totalStudents: number;
  npsn: string | null;
  host: string | null;
  fileSizeBytes: number;
  storageDriver?: 's3' | 'local';
  storageKey?: string;
}

export interface ReconciliationReport {
  summary: ReconciliationSummary;
  academicContext?: {
    tahunPelajaran?: { id: string; tahun: string } | null;
    semester?: { id: string; nama_semester: string } | null;
  };
  lastCheckAt: string;
  cacheInfo?: {
    isFromCache: boolean;
    cachedAt: string;
    totalCached: number;
    sourceMode?: 'LIVE' | 'STAGING';
    fallbackReason?: string;
  };
  stagingMeta?: StagingStorageMeta;
  students: ReconciledStudent[];
}

export interface TestConnectionResponse {
  success: boolean;
  message: string;
  targetUrl?: string;
  schoolInfo?: {
    nama: string;
    npsn: string;
    bentuk_pendidikan: string;
    alamat: string;
    desa_kelurahan: string;
    kecamatan: string;
    status_sekolah: string;
  };
  details?: any;
}

export interface SyncStudentsPayload {
  action: 'UPDATE_SELECTED' | 'IMPORT_SELECTED';
  tahun_pelajaran_id?: string;
  semester_id?: string;
  fields_to_update?: string[];
  students: {
    absentaId?: string;
    nisn?: string;
    nik?: string;
    nis?: string;
    nama: string;
    jenis_kelamin: string;
    tempat_lahir?: string;
    tanggal_lahir?: string;
    rombel?: string;
    kelas_id?: string;
    jurusan_id?: string;
    tahun_pelajaran_id?: string;
    semester_id?: string;
    no_kk?: string;
    agama?: string;
    alamat?: string;
    dusun?: string;
    kelurahan?: string;
    kecamatan?: string;
    rt?: string;
    rw?: string;
    kode_pos?: string;
    lintang?: string;
    bujur?: string;
    transportasi?: string;
    no_hp?: string;
    email?: string;
    tinggi_badan?: number | string;
    berat_badan?: number | string;
    anak_ke?: number | string;
    sekolah_asal?: string;
    tanggal_masuk?: string;
    jenis_pendaftaran?: string;
    kebutuhan_khusus?: string;
    penerima_kps?: boolean | string | number;
    penerima_kip?: boolean | string | number;
    no_kip?: string;
    nama_ayah?: string;
    nama_ibu?: string;
    pekerjaan_ayah?: string;
    pendidikan_ayah?: string;
    penghasilan_ayah?: string;
    pekerjaan_ibu?: string;
    pendidikan_ibu?: string;
    penghasilan_ibu?: string;
    no_hp_ortu?: string;
    nama_wali?: string;
    pekerjaan_wali?: string;
    penghasilan_wali?: string;
  }[];
}

// ==================== API FUNCTIONS ====================

export const getDapodikServerInfo = async (): Promise<{ success: boolean; data: ServerNetworkInfo }> => {
  const response = await axiosInstance.get('/dapodik/server-info');
  return response.data;
};

export const getDapodikConfig = async (): Promise<{ success: boolean; data: DapodikConfig }> => {
  const response = await axiosInstance.get('/dapodik/config');
  return response.data;
};

export const saveDapodikConfig = async (data: DapodikConfig): Promise<{ success: boolean; message: string; data: DapodikConfig }> => {
  const response = await axiosInstance.post('/dapodik/config', data);
  return response.data;
};

export const testDapodikConnection = async (data?: Partial<DapodikConfig>): Promise<TestConnectionResponse> => {
  const response = await axiosInstance.post('/dapodik/test-connection', data);
  return response.data;
};

export interface CompareOptions {
  checkNama?: boolean;
  checkNis?: boolean;
  checkNisn?: boolean;
  checkNik?: boolean;
  checkKelas?: boolean;
  checkJenisKelamin?: boolean;
  checkTanggalLahir?: boolean;
  checkTempatLahir?: boolean;
  // 6 Butir Biodata Wajib Tambahan (SSOT Sampul Rapor & Buku Induk / Analitik Wali Kelas)
  checkNoHp?: boolean;
  checkAlamat?: boolean;
  checkTinggiBadan?: boolean;
  checkBeratBadan?: boolean;
  checkNamaAyah?: boolean;
  checkNamaIbu?: boolean;
  ignoreClassWhitespace?: boolean;
  onlyActiveStudents?: boolean;
  onlyActivePeriodRegistered?: boolean;
}

export const DEFAULT_DAPODIK_COMPARE_OPTIONS: CompareOptions = {
  checkNama: true,
  checkNis: true,
  checkNisn: true,
  checkNik: true,
  checkKelas: true,
  checkJenisKelamin: true,
  checkTanggalLahir: true,
  checkTempatLahir: true,
  checkNoHp: true,
  checkAlamat: true,
  checkTinggiBadan: true,
  checkBeratBadan: true,
  checkNamaAyah: true,
  checkNamaIbu: true,
  ignoreClassWhitespace: true,
  onlyActiveStudents: true,
  onlyActivePeriodRegistered: true,
};

export const getDapodikStudentComparison = async (
  options?: CompareOptions,
  forceRefresh?: boolean,
  sourceMode?: 'LIVE' | 'STAGING'
): Promise<{ success: boolean; data: ReconciliationReport }> => {
  const params: Record<string, any> = {};
  if (options) {
    if (options.checkNama !== undefined) params.check_nama = options.checkNama;
    if (options.checkNis !== undefined) params.check_nis = options.checkNis;
    if (options.checkNisn !== undefined) params.check_nisn = options.checkNisn;
    if (options.checkNik !== undefined) params.check_nik = options.checkNik;
    if (options.checkKelas !== undefined) params.check_kelas = options.checkKelas;
    if (options.checkJenisKelamin !== undefined) params.check_jenis_kelamin = options.checkJenisKelamin;
    if (options.checkTanggalLahir !== undefined) params.check_tanggal_lahir = options.checkTanggalLahir;
    if (options.checkTempatLahir !== undefined) params.check_tempat_lahir = options.checkTempatLahir;
    if (options.checkNoHp !== undefined) params.check_no_hp = options.checkNoHp;
    if (options.checkAlamat !== undefined) params.check_alamat = options.checkAlamat;
    if (options.checkTinggiBadan !== undefined) params.check_tinggi_badan = options.checkTinggiBadan;
    if (options.checkBeratBadan !== undefined) params.check_berat_badan = options.checkBeratBadan;
    if (options.checkNamaAyah !== undefined) params.check_nama_ayah = options.checkNamaAyah;
    if (options.checkNamaIbu !== undefined) params.check_nama_ibu = options.checkNamaIbu;
    if (options.ignoreClassWhitespace !== undefined) params.ignore_class_whitespace = options.ignoreClassWhitespace;
    if (options.onlyActiveStudents !== undefined) params.only_active_students = options.onlyActiveStudents;
    if (options.onlyActivePeriodRegistered !== undefined) {
      params.only_active_period_registered = options.onlyActivePeriodRegistered;
    }
  }
  if (forceRefresh) {
    params.force_refresh = true;
  }
  if (sourceMode) {
    params.source_mode = sourceMode;
  }
  const response = await axiosInstance.get('/dapodik/compare-students', { params });
  return response.data;
};

export interface DapodikDashboardSummary {
  siswa: {
    exists: boolean;
    savedAt: string | null;
    summary: ReconciliationSummary | null;
  };
  gtk: {
    exists: boolean;
    savedAt: string | null;
    summary: ReconciliationSummary | null;
  };
  generatedAt: string;
}

export const getDapodikDashboardSummary = async (): Promise<{
  success: boolean;
  data: DapodikDashboardSummary;
}> => {
  const response = await axiosInstance.get('/dapodik/summary');
  return response.data;
};

export const getDapodikStagingMeta = async (): Promise<{ success: boolean; data: StagingStorageMeta }> => {
  const response = await axiosInstance.get('/dapodik/staging-meta');
  return response.data;
};

export const purgeDapodikStagingSnapshot = async (): Promise<{ success: boolean; message: string }> => {
  const response = await axiosInstance.post('/dapodik/staging/purge');
  return response.data;
};

export interface SyncStudentItemResult {
  nama: string;
  nisn?: string;
  status: 'UPDATED' | 'IMPORTED' | 'REACTIVATED' | 'SKIPPED' | 'FAILED';
  message: string;
}

export interface SyncStudentsResponse {
  success: boolean;
  message: string;
  updatedCount: number;
  importedCount: number;
  reactivatedCount?: number;
  skippedCount?: number;
  failedCount?: number;
  results?: SyncStudentItemResult[];
}

export const syncDapodikStudents = async (
  payload: SyncStudentsPayload
): Promise<SyncStudentsResponse> => {
  const response = await axiosInstance.post('/dapodik/sync-students', payload);
  return response.data;
};

// ═══════════════════════════════════════════════════════════════════════════════
// GURU & TENAGA KEPENDIDIKAN (GTK) — /WebService/getGtk
// ═══════════════════════════════════════════════════════════════════════════════

export interface ReconciledGtk {
  id: string;
  absentaId?: string | null;
  nip: string | null;
  nuptk: string | null;
  nik: string | null;
  nama: string;
  jenis_kelamin: string;
  tempat_lahir?: string | null;
  tanggal_lahir?: string | null;
  status_kepegawaian?: string | null;
  jenis_ptk_dapodik?: string | null;
  jenis_ptk?: 'PENDIDIK' | 'TENAGA_KEPENDIDIKAN';
  jabatan?: string | null;
  tmt_guru?: string | null;
  agama?: string | null;
  no_hp?: string | null;
  email?: string | null;
  alamat?: string | null;
  pendidikan_terakhir?: string | null;
  pangkat_golongan?: string | null;
  nama_ibu_kandung?: string | null;
  status: StudentReconciliationStatus;
  diffs: StudentDiffItem[];
  matchedBy?: 'NIP' | 'NUPTK' | 'NIK' | 'NAMA' | null;
  dapodikRaw?: any;
  absentaRaw?: any;
}

export interface GtkStagingMeta {
  exists: boolean;
  savedAt: string | null;
  totalGtk: number;
  npsn: string | null;
  host: string | null;
  fileSizeBytes: number;
  storageDriver?: 's3' | 'local';
  storageKey?: string;
}

export interface GtkReconciliationReport {
  summary: ReconciliationSummary;
  lastCheckAt: string;
  cacheInfo?: {
    isFromCache: boolean;
    cachedAt: string;
    totalCached: number;
    sourceMode?: 'LIVE' | 'STAGING';
    fallbackReason?: string;
  };
  stagingMeta?: GtkStagingMeta;
  gtkList: ReconciledGtk[];
}

export interface SyncGtkPayload {
  action: 'UPDATE_SELECTED' | 'IMPORT_SELECTED';
  fields_to_update?: string[];
  gtkList: Array<{
    absentaId?: string;
    nama: string;
    nip?: string | null;
    nuptk?: string | null;
    nik?: string | null;
    jenis_kelamin?: string | null;
    tempat_lahir?: string | null;
    tanggal_lahir?: string | null;
    status_kepegawaian?: string | null;
    jenis_ptk?: string | null;
    jabatan?: string | null;
    tmt_guru?: string | null;
    agama?: string | null;
    no_hp?: string | null;
    email?: string | null;
    alamat?: string | null;
    pendidikan_terakhir?: string | null;
    pangkat_golongan?: string | null;
    nama_ibu_kandung?: string | null;
  }>;
}

export const getDapodikGtkComparison = async (
  forceRefresh?: boolean,
  sourceMode?: 'LIVE' | 'STAGING'
): Promise<{ success: boolean; data: GtkReconciliationReport }> => {
  const params: Record<string, any> = {};
  if (forceRefresh) params.force_refresh = true;
  if (sourceMode) params.source_mode = sourceMode;
  const response = await axiosInstance.get('/dapodik/compare-gtk', { params });
  return response.data;
};

export const syncDapodikGtk = async (
  payload: SyncGtkPayload
): Promise<{
  success: boolean;
  message: string;
  updatedCount: number;
  importedCount: number;
  errors?: string[];
}> => {
  const response = await axiosInstance.post('/dapodik/sync-gtk', payload);
  return response.data;
};
