-- Add require_module_lock_for_print policy flag on RaporSetting
ALTER TABLE "RaporSetting"
ADD COLUMN IF NOT EXISTS "require_module_lock_for_print" BOOLEAN NOT NULL DEFAULT true;

-- Create RaporModuleFinalization table for module-level Tuntas & Kunci sign-off gates
CREATE TABLE IF NOT EXISTS "RaporModuleFinalization" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "tahun_pelajaran_id" TEXT NOT NULL,
    "semester_id" TEXT NOT NULL,
    "module_key" TEXT NOT NULL,
    "scope_key" TEXT NOT NULL,
    "kelas_id" TEXT,
    "mapel_id" TEXT,
    "jenis_kegiatan_id" TEXT,
    "is_locked" BOOLEAN NOT NULL DEFAULT true,
    "locked_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_by_user_id" TEXT,
    "locked_by_name" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RaporModuleFinalization_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RaporModuleFinalization_tenant_id_tahun_pelajaran_id_semest_key"
ON "RaporModuleFinalization"("tenant_id", "tahun_pelajaran_id", "semester_id", "module_key", "scope_key");

CREATE INDEX IF NOT EXISTS "RaporModuleFinalization_tenant_id_tahun_pelajaran_id_semest_idx"
ON "RaporModuleFinalization"("tenant_id", "tahun_pelajaran_id", "semester_id", "module_key");

CREATE INDEX IF NOT EXISTS "RaporModuleFinalization_tenant_id_kelas_id_idx"
ON "RaporModuleFinalization"("tenant_id", "kelas_id");

DO $$ BEGIN
  ALTER TABLE "RaporModuleFinalization"
  ADD CONSTRAINT "RaporModuleFinalization_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "RaporModuleFinalization"
  ADD CONSTRAINT "RaporModuleFinalization_tahun_pelajaran_id_fkey"
  FOREIGN KEY ("tahun_pelajaran_id") REFERENCES "TahunPelajaran"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "RaporModuleFinalization"
  ADD CONSTRAINT "RaporModuleFinalization_semester_id_fkey"
  FOREIGN KEY ("semester_id") REFERENCES "Semester"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
