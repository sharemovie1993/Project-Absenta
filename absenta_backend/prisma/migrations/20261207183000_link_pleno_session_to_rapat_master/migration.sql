ALTER TABLE "AcademicPlenoSession" ADD COLUMN IF NOT EXISTS "rapat_id" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "AcademicPlenoSession_rapat_id_key" ON "AcademicPlenoSession"("rapat_id");
CREATE INDEX IF NOT EXISTS "AcademicPlenoSession_rapat_id_idx" ON "AcademicPlenoSession"("rapat_id");
DO $$ BEGIN
  ALTER TABLE "AcademicPlenoSession"
    ADD CONSTRAINT "AcademicPlenoSession_rapat_id_fkey"
    FOREIGN KEY ("rapat_id") REFERENCES "rapat_master"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
