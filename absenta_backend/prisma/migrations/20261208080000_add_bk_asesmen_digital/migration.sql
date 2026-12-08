-- Migration: Modul Asesmen Digital BK (CBT-Style)
-- Idempotent PostgreSQL migration safe for repeated execution

CREATE TABLE IF NOT EXISTS "BkAsesmenInstrumen" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "kode" TEXT,
  "nama" TEXT NOT NULL,
  "singkatan" TEXT,
  "deskripsi" TEXT,
  "tipe_scoring" TEXT NOT NULL DEFAULT 'DOMINANT_CATEGORY',
  "is_preset" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "kategori_config" JSONB NOT NULL,
  "questions_json" JSONB NOT NULL,
  "created_by" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BkAsesmenInstrumen_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "BkAsesmenSesi" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "instrumen_id" TEXT NOT NULL,
  "judul" TEXT NOT NULL,
  "instruksi" TEXT,
  "target_type" TEXT NOT NULL DEFAULT 'ALL',
  "target_kelas_ids" JSONB,
  "target_siswa_ids" JSONB,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "waktu_mulai" TIMESTAMPTZ,
  "waktu_selesai" TIMESTAMPTZ,
  "durasi_menit" INTEGER,
  "acak_soal" BOOLEAN NOT NULL DEFAULT false,
  "wajib_token" BOOLEAN NOT NULL DEFAULT false,
  "token_sesi" TEXT,
  "show_result_to_student" BOOLEAN NOT NULL DEFAULT true,
  "visibility_hasil" TEXT NOT NULL DEFAULT 'LIMITED',
  "created_by" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BkAsesmenSesi_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "BkAsesmenAttempt" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "sesi_id" TEXT NOT NULL,
  "siswa_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "submitted_at" TIMESTAMPTZ,
  "last_saved_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "question_order" JSONB,
  "answers_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "skor_detail_json" JSONB,
  "hasil_ringkas" TEXT,
  "asesmen_siswa_id" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BkAsesmenAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "BkAsesmenInstrumen_tenant_id_idx" ON "BkAsesmenInstrumen"("tenant_id");
CREATE INDEX IF NOT EXISTS "BkAsesmenInstrumen_tenant_id_kode_idx" ON "BkAsesmenInstrumen"("tenant_id", "kode");

CREATE INDEX IF NOT EXISTS "BkAsesmenSesi_tenant_id_status_idx" ON "BkAsesmenSesi"("tenant_id", "status");
CREATE INDEX IF NOT EXISTS "BkAsesmenSesi_instrumen_id_idx" ON "BkAsesmenSesi"("instrumen_id");

CREATE UNIQUE INDEX IF NOT EXISTS "BkAsesmenAttempt_asesmen_siswa_id_key" ON "BkAsesmenAttempt"("asesmen_siswa_id");
CREATE UNIQUE INDEX IF NOT EXISTS "BkAsesmenAttempt_sesi_id_siswa_id_key" ON "BkAsesmenAttempt"("sesi_id", "siswa_id");
CREATE INDEX IF NOT EXISTS "BkAsesmenAttempt_tenant_id_sesi_id_status_idx" ON "BkAsesmenAttempt"("tenant_id", "sesi_id", "status");
CREATE INDEX IF NOT EXISTS "BkAsesmenAttempt_tenant_id_siswa_id_idx" ON "BkAsesmenAttempt"("tenant_id", "siswa_id");

DO $$ BEGIN
  ALTER TABLE "BkAsesmenInstrumen" ADD CONSTRAINT "BkAsesmenInstrumen_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "BkAsesmenSesi" ADD CONSTRAINT "BkAsesmenSesi_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "BkAsesmenSesi" ADD CONSTRAINT "BkAsesmenSesi_instrumen_id_fkey"
    FOREIGN KEY ("instrumen_id") REFERENCES "BkAsesmenInstrumen"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "BkAsesmenAttempt" ADD CONSTRAINT "BkAsesmenAttempt_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "BkAsesmenAttempt" ADD CONSTRAINT "BkAsesmenAttempt_sesi_id_fkey"
    FOREIGN KEY ("sesi_id") REFERENCES "BkAsesmenSesi"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "BkAsesmenAttempt" ADD CONSTRAINT "BkAsesmenAttempt_siswa_id_fkey"
    FOREIGN KEY ("siswa_id") REFERENCES "Siswa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "BkAsesmenAttempt" ADD CONSTRAINT "BkAsesmenAttempt_asesmen_siswa_id_fkey"
    FOREIGN KEY ("asesmen_siswa_id") REFERENCES "AsesmenSiswa"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
