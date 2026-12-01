-- Add optional relational entry class pointer (kelas_awal_id) for official Rapor Biodata ("Diterima di sekolah ini - Di kelas")
ALTER TABLE "Siswa" ADD COLUMN IF NOT EXISTS "kelas_awal_id" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Siswa_kelas_awal_id_fkey'
  ) THEN
    ALTER TABLE "Siswa"
      ADD CONSTRAINT "Siswa_kelas_awal_id_fkey"
      FOREIGN KEY ("kelas_awal_id") REFERENCES "Kelas"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Siswa_kelas_awal_id_idx" ON "Siswa"("kelas_awal_id");
