-- Add transfer-in (Siswa Pindahan / Mutasi Masuk) fields to Siswa
ALTER TABLE "Siswa" ADD COLUMN IF NOT EXISTS "jenis_pendaftaran" TEXT NOT NULL DEFAULT 'BARU';
ALTER TABLE "Siswa" ADD COLUMN IF NOT EXISTS "no_surat_pindah" TEXT;
ALTER TABLE "Siswa" ADD COLUMN IF NOT EXISTS "alasan_pindah" TEXT;

CREATE INDEX IF NOT EXISTS "Siswa_tenant_id_jenis_pendaftaran_idx" ON "Siswa"("tenant_id", "jenis_pendaftaran");
