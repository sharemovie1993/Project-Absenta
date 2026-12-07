-- AlterTable: Add optional Academic Context (tahun_pelajaran_id, semester_id) to rapat_master
ALTER TABLE "rapat_master" ADD COLUMN IF NOT EXISTS "tahun_pelajaran_id" TEXT;
ALTER TABLE "rapat_master" ADD COLUMN IF NOT EXISTS "semester_id" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_rapat_tenant_tp_sem" ON "rapat_master"("tenant_id", "tahun_pelajaran_id", "semester_id");

-- AddForeignKey (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rapat_master_tahun_pelajaran_id_fkey'
  ) THEN
    ALTER TABLE "rapat_master"
      ADD CONSTRAINT "rapat_master_tahun_pelajaran_id_fkey"
      FOREIGN KEY ("tahun_pelajaran_id") REFERENCES "TahunPelajaran"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rapat_master_semester_id_fkey'
  ) THEN
    ALTER TABLE "rapat_master"
      ADD CONSTRAINT "rapat_master_semester_id_fkey"
      FOREIGN KEY ("semester_id") REFERENCES "Semester"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Backfill legacy meetings without tahun_pelajaran_id with tenant active TahunPelajaran
UPDATE "rapat_master" rm
SET "tahun_pelajaran_id" = tp."id"
FROM "TahunPelajaran" tp
WHERE rm."tenant_id" = tp."tenant_id"
  AND tp."is_active" = true
  AND rm."tahun_pelajaran_id" IS NULL;

-- Backfill legacy meetings without semester_id with active Semester matching their tahun_pelajaran_id
UPDATE "rapat_master" rm
SET "semester_id" = sem."id"
FROM "Semester" sem
WHERE rm."tenant_id" = sem."tenant_id"
  AND rm."tahun_pelajaran_id" = sem."tahun_pelajaran_id"
  AND sem."is_active" = true
  AND rm."semester_id" IS NULL;
