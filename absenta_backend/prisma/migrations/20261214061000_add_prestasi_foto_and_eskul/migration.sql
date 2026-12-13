-- Add foto_url and jenis_kegiatan_id to PrestasiSiswa for extracurricular achievement documentation
ALTER TABLE "PrestasiSiswa"
  ADD COLUMN IF NOT EXISTS "jenis_kegiatan_id" TEXT,
  ADD COLUMN IF NOT EXISTS "foto_url" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PrestasiSiswa_jenis_kegiatan_id_fkey'
  ) THEN
    ALTER TABLE "PrestasiSiswa"
      ADD CONSTRAINT "PrestasiSiswa_jenis_kegiatan_id_fkey"
      FOREIGN KEY ("jenis_kegiatan_id") REFERENCES "JenisKegiatanMaster"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "PrestasiSiswa_tenant_id_jenis_kegiatan_id_idx"
  ON "PrestasiSiswa"("tenant_id", "jenis_kegiatan_id");
