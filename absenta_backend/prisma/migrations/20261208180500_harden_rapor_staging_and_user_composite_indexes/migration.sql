-- Migration: Hardening Composite & Functional Indexes untuk Rapor Staging & User Provisioning
-- Idempotent PostgreSQL migration safe for repeated execution

-- 1. User lookup & role/login composite indexes
CREATE INDEX IF NOT EXISTS "idx_user_tenant_status_role"
  ON "User"("tenant_id", "status", "role_id");

CREATE INDEX IF NOT EXISTS "idx_user_tenant_role_last_login"
  ON "User"("tenant_id", "role_id", "last_login");

CREATE INDEX IF NOT EXISTS "idx_user_tenant_lower_email"
  ON "User"("tenant_id", LOWER("email"));

-- 2. Siswa NISN, status/kelas, & case-insensitive trimmed name functional index
CREATE INDEX IF NOT EXISTS "idx_siswa_tenant_nisn"
  ON "Siswa"("tenant_id", "nisn");

CREATE INDEX IF NOT EXISTS "idx_siswa_tenant_status_kelas"
  ON "Siswa"("tenant_id", "status", "kelas_id");

CREATE INDEX IF NOT EXISTS "idx_siswa_tenant_lower_nama"
  ON "Siswa"("tenant_id", LOWER(TRIM("nama_siswa")));

-- 3. Config per-tenant key lookup index
CREATE INDEX IF NOT EXISTS "idx_config_tenant_key"
  ON "Config"("tenant_id", "key");

-- 4. NilaiSiswa period-scoped batch read/rollback index
CREATE INDEX IF NOT EXISTS "idx_nilai_siswa_tenant_period_siswa"
  ON "NilaiSiswa"("tenant_id", "tahun_pelajaran_id", "semester_id", "siswa_id");

-- 5. RaporStagingSheet composite filter & idempotent upsert indexes
CREATE INDEX IF NOT EXISTS "idx_rapor_staging_tenant_status_tp_kelas"
  ON "rapor_staging_sheets"("tenant_id", "status", "tahun_pelajaran_nama", "nama_kelas");

CREATE INDEX IF NOT EXISTS "idx_rapor_staging_tenant_tp_sem_kelas"
  ON "rapor_staging_sheets"("tenant_id", "tahun_pelajaran_nama", "semester", "nama_kelas");

CREATE INDEX IF NOT EXISTS "idx_rapor_staging_tenant_tpid_kelasid"
  ON "rapor_staging_sheets"("tenant_id", "tahun_pelajaran_id", "kelas_id");
