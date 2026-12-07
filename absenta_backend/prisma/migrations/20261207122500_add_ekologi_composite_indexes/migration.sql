-- Migration: Composite Indexes untuk Optimasi Query Modul Ekologi & Adiwiyata
-- Idempotent PostgreSQL migration safe for repeated execution

CREATE INDEX IF NOT EXISTS "idx_ekologi_zona_tenant_jurusan_active"
  ON "ekologi_zonas"("tenant_id", "jurusan_id", "is_active");

CREATE INDEX IF NOT EXISTS "idx_ekologi_kader_period_active_kelas"
  ON "ekologi_kaders"("tenant_id", "tahun_pelajaran_id", "is_active", "kelas_id");

CREATE INDEX IF NOT EXISTS "idx_ekologi_inspeksi_period_kelas_tgl"
  ON "ekologi_inspeksi_zonas"("tenant_id", "tahun_pelajaran_id", "semester_id", "kelas_id", "tanggal");

CREATE INDEX IF NOT EXISTS "idx_ekologi_sampah_period_kelas_tgl"
  ON "ekologi_bank_sampah_logs"("tenant_id", "tahun_pelajaran_id", "semester_id", "kelas_id", "tanggal");

CREATE INDEX IF NOT EXISTS "idx_ekologi_sampah_period_siswa"
  ON "ekologi_bank_sampah_logs"("tenant_id", "tahun_pelajaran_id", "semester_id", "siswa_id");

CREATE INDEX IF NOT EXISTS "idx_ekologi_tanaman_tp_kelas"
  ON "ekologi_tanamans"("tenant_id", "tahun_pelajaran_id", "kelas_id");

CREATE INDEX IF NOT EXISTS "idx_ekologi_tanaman_tp_siswa"
  ON "ekologi_tanamans"("tenant_id", "tahun_pelajaran_id", "siswa_id");

CREATE INDEX IF NOT EXISTS "idx_ekologi_aksi_period_kelas_tgl"
  ON "ekologi_aksi_logs"("tenant_id", "tahun_pelajaran_id", "semester_id", "kelas_id", "tanggal");

CREATE INDEX IF NOT EXISTS "idx_ekologi_aksi_period_siswa_status"
  ON "ekologi_aksi_logs"("tenant_id", "tahun_pelajaran_id", "semester_id", "siswa_id", "status");
