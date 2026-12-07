-- Migration: Modul Ekologi & Adiwiyata (GPBLHS + Gapura Panca Waluya)
-- Idempotent PostgreSQL migration safe for repeated execution

DO $$ BEGIN
  CREATE TYPE "EkologiAspekPrlh" AS ENUM (
    'KEBERSIHAN_SANITASI',
    'PENGELOLAAN_SAMPAH',
    'PENANAMAN_TANAMAN',
    'KONSERVASI_AIR',
    'KONSERVASI_ENERGI',
    'INOVASI_AKSI'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "EkologiAksiStatus" AS ENUM (
    'PENDING',
    'VERIFIED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "EkologiJenisSampah" AS ENUM (
    'ORGANIK',
    'PLASTIK',
    'KERTAS',
    'LOGAM_KACA',
    'LIMBAH_BENGKEL_B3',
    'LAINNYA'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 1. ekologi_configs
CREATE TABLE IF NOT EXISTS "ekologi_configs" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "tahun_pelajaran_id" TEXT NOT NULL,
  "semester_id" TEXT,
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "bobot_aksi" INTEGER NOT NULL DEFAULT 35,
  "bobot_zona" INTEGER NOT NULL DEFAULT 25,
  "bobot_sampah" INTEGER NOT NULL DEFAULT 20,
  "bobot_tanaman" INTEGER NOT NULL DEFAULT 20,
  "target_aksi_sem" INTEGER NOT NULL DEFAULT 12,
  "target_sampah_kg" DOUBLE PRECISION NOT NULL DEFAULT 5,
  "sk_tim_nomor" VARCHAR(120),
  "koordinator_guru_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ekologi_configs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ekologi_configs_tenant_id_tahun_pelajaran_id_semester_id_key" ON "ekologi_configs"("tenant_id", "tahun_pelajaran_id", "semester_id");
CREATE INDEX IF NOT EXISTS "ekologi_configs_tenant_id_idx" ON "ekologi_configs"("tenant_id");

-- 2. ekologi_zonas
CREATE TABLE IF NOT EXISTS "ekologi_zonas" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "nama_zona" VARCHAR(120) NOT NULL,
  "kategori_zona" TEXT NOT NULL DEFAULT 'KELAS',
  "kelas_id" TEXT,
  "jurusan_id" TEXT,
  "pic_guru_id" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ekologi_zonas_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ekologi_zonas_tenant_id_is_active_idx" ON "ekologi_zonas"("tenant_id", "is_active");
CREATE INDEX IF NOT EXISTS "ekologi_zonas_tenant_id_kelas_id_idx" ON "ekologi_zonas"("tenant_id", "kelas_id");

-- 3. ekologi_kaders
CREATE TABLE IF NOT EXISTS "ekologi_kaders" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "tahun_pelajaran_id" TEXT NOT NULL,
  "siswa_id" TEXT NOT NULL,
  "kelas_id" TEXT,
  "divisi" TEXT NOT NULL DEFAULT 'UMUM',
  "jabatan" TEXT NOT NULL DEFAULT 'ANGGOTA',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ekologi_kaders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ekologi_kaders_tenant_id_tahun_pelajaran_id_siswa_id_key" ON "ekologi_kaders"("tenant_id", "tahun_pelajaran_id", "siswa_id");
CREATE INDEX IF NOT EXISTS "ekologi_kaders_tenant_id_tahun_pelajaran_id_kelas_id_idx" ON "ekologi_kaders"("tenant_id", "tahun_pelajaran_id", "kelas_id");

-- 4. ekologi_inspeksi_zonas
CREATE TABLE IF NOT EXISTS "ekologi_inspeksi_zonas" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "tahun_pelajaran_id" TEXT NOT NULL,
  "semester_id" TEXT NOT NULL,
  "zona_id" TEXT NOT NULL,
  "kelas_id" TEXT,
  "tanggal" DATE NOT NULL,
  "skor_kebersihan" INTEGER NOT NULL DEFAULT 0,
  "skor_sanitasi" INTEGER NOT NULL DEFAULT 0,
  "skor_air" INTEGER NOT NULL DEFAULT 0,
  "skor_energi" INTEGER NOT NULL DEFAULT 0,
  "skor_total" INTEGER NOT NULL DEFAULT 0,
  "catatan" TEXT,
  "foto_bukti_url" TEXT,
  "inspector_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ekologi_inspeksi_zonas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ekologi_inspeksi_zonas_tenant_id_zona_id_tanggal_key" ON "ekologi_inspeksi_zonas"("tenant_id", "zona_id", "tanggal");
CREATE INDEX IF NOT EXISTS "ekologi_inspeksi_zonas_tenant_id_tahun_pelajaran_id_semester_id_idx" ON "ekologi_inspeksi_zonas"("tenant_id", "tahun_pelajaran_id", "semester_id");
CREATE INDEX IF NOT EXISTS "ekologi_inspeksi_zonas_tenant_id_kelas_id_tanggal_idx" ON "ekologi_inspeksi_zonas"("tenant_id", "kelas_id", "tanggal");

-- 5. ekologi_bank_sampah_logs
CREATE TABLE IF NOT EXISTS "ekologi_bank_sampah_logs" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "tahun_pelajaran_id" TEXT NOT NULL,
  "semester_id" TEXT NOT NULL,
  "tanggal" DATE NOT NULL,
  "siswa_id" TEXT,
  "kelas_id" TEXT NOT NULL,
  "jenis_sampah" "EkologiJenisSampah" NOT NULL,
  "metode_3r" TEXT NOT NULL DEFAULT 'RECYCLE',
  "berat_kg" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "poin_ekologi" INTEGER NOT NULL DEFAULT 0,
  "nilai_estimasi_rp" INTEGER NOT NULL DEFAULT 0,
  "keterangan" VARCHAR(255),
  "recorded_by_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ekologi_bank_sampah_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ekologi_bank_sampah_logs_tenant_id_tahun_pelajaran_id_semester_id_idx" ON "ekologi_bank_sampah_logs"("tenant_id", "tahun_pelajaran_id", "semester_id");
CREATE INDEX IF NOT EXISTS "ekologi_bank_sampah_logs_tenant_id_kelas_id_tanggal_idx" ON "ekologi_bank_sampah_logs"("tenant_id", "kelas_id", "tanggal");
CREATE INDEX IF NOT EXISTS "ekologi_bank_sampah_logs_tenant_id_siswa_id_idx" ON "ekologi_bank_sampah_logs"("tenant_id", "siswa_id");

-- 6. ekologi_tanamans
CREATE TABLE IF NOT EXISTS "ekologi_tanamans" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "tahun_pelajaran_id" TEXT NOT NULL,
  "zona_id" TEXT,
  "kelas_id" TEXT,
  "siswa_id" TEXT,
  "nama_tanaman" VARCHAR(120) NOT NULL,
  "jenis_tanaman" TEXT NOT NULL DEFAULT 'POHON_PELINDUNG',
  "jumlah" INTEGER NOT NULL DEFAULT 1,
  "tanggal_tanam" DATE NOT NULL,
  "kondisi_terakhir" TEXT NOT NULL DEFAULT 'SEHAT',
  "last_checked_at" TIMESTAMP(3),
  "foto_terakhir_url" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ekologi_tanamans_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ekologi_tanamans_tenant_id_tahun_pelajaran_id_idx" ON "ekologi_tanamans"("tenant_id", "tahun_pelajaran_id");
CREATE INDEX IF NOT EXISTS "ekologi_tanamans_tenant_id_kelas_id_idx" ON "ekologi_tanamans"("tenant_id", "kelas_id");

-- 7. ekologi_aksi_logs
CREATE TABLE IF NOT EXISTS "ekologi_aksi_logs" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "tahun_pelajaran_id" TEXT NOT NULL,
  "semester_id" TEXT NOT NULL,
  "siswa_id" TEXT NOT NULL,
  "kelas_id" TEXT NOT NULL,
  "tanggal" DATE NOT NULL,
  "aspek_prlh" "EkologiAspekPrlh" NOT NULL,
  "judul_aksi" VARCHAR(160) NOT NULL,
  "deskripsi" TEXT,
  "foto_sebelum_url" TEXT,
  "foto_sesudah_url" TEXT,
  "status" "EkologiAksiStatus" NOT NULL DEFAULT 'PENDING',
  "poin" INTEGER NOT NULL DEFAULT 10,
  "catatan_verifikasi" VARCHAR(255),
  "verified_by_id" TEXT,
  "verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ekologi_aksi_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ekologi_aksi_logs_tenant_id_tahun_pelajaran_id_semester_id_status_idx" ON "ekologi_aksi_logs"("tenant_id", "tahun_pelajaran_id", "semester_id", "status");
CREATE INDEX IF NOT EXISTS "ekologi_aksi_logs_tenant_id_kelas_id_tanggal_idx" ON "ekologi_aksi_logs"("tenant_id", "kelas_id", "tanggal");
CREATE INDEX IF NOT EXISTS "ekologi_aksi_logs_tenant_id_siswa_id_idx" ON "ekologi_aksi_logs"("tenant_id", "siswa_id");

-- 8. ekologi_rekap_semesters
CREATE TABLE IF NOT EXISTS "ekologi_rekap_semesters" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "siswa_id" TEXT NOT NULL,
  "kelas_id" TEXT,
  "tahun_pelajaran_id" TEXT NOT NULL,
  "semester_id" TEXT NOT NULL,
  "total_aksi_verified" INTEGER NOT NULL DEFAULT 0,
  "total_sampah_kg" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "rata_skor_zona" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "skor_tanaman" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "skor_akhir" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "predikat" TEXT NOT NULL DEFAULT 'B',
  "deskripsi_rapor" TEXT,
  "is_locked" BOOLEAN NOT NULL DEFAULT false,
  "locked_at" TIMESTAMP(3),
  "locked_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ekologi_rekap_semesters_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ekologi_rekap_semesters_tenant_id_siswa_id_tahun_pelajaran_id_semester_id_key" ON "ekologi_rekap_semesters"("tenant_id", "siswa_id", "tahun_pelajaran_id", "semester_id");
CREATE INDEX IF NOT EXISTS "ekologi_rekap_semesters_tenant_id_kelas_id_tahun_pelajaran_id_semester_id_idx" ON "ekologi_rekap_semesters"("tenant_id", "kelas_id", "tahun_pelajaran_id", "semester_id");

-- Foreign Keys (idempotent)
DO $$ BEGIN ALTER TABLE "ekologi_configs" ADD CONSTRAINT "ekologi_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_configs" ADD CONSTRAINT "ekologi_configs_tahun_pelajaran_id_fkey" FOREIGN KEY ("tahun_pelajaran_id") REFERENCES "TahunPelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_configs" ADD CONSTRAINT "ekologi_configs_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "Semester"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ekologi_zonas" ADD CONSTRAINT "ekologi_zonas_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_zonas" ADD CONSTRAINT "ekologi_zonas_kelas_id_fkey" FOREIGN KEY ("kelas_id") REFERENCES "Kelas"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ekologi_kaders" ADD CONSTRAINT "ekologi_kaders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_kaders" ADD CONSTRAINT "ekologi_kaders_siswa_id_fkey" FOREIGN KEY ("siswa_id") REFERENCES "Siswa"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_kaders" ADD CONSTRAINT "ekologi_kaders_kelas_id_fkey" FOREIGN KEY ("kelas_id") REFERENCES "Kelas"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_kaders" ADD CONSTRAINT "ekologi_kaders_tahun_pelajaran_id_fkey" FOREIGN KEY ("tahun_pelajaran_id") REFERENCES "TahunPelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ekologi_inspeksi_zonas" ADD CONSTRAINT "ekologi_inspeksi_zonas_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_inspeksi_zonas" ADD CONSTRAINT "ekologi_inspeksi_zonas_zona_id_fkey" FOREIGN KEY ("zona_id") REFERENCES "ekologi_zonas"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ekologi_bank_sampah_logs" ADD CONSTRAINT "ekologi_bank_sampah_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_bank_sampah_logs" ADD CONSTRAINT "ekologi_bank_sampah_logs_siswa_id_fkey" FOREIGN KEY ("siswa_id") REFERENCES "Siswa"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_bank_sampah_logs" ADD CONSTRAINT "ekologi_bank_sampah_logs_kelas_id_fkey" FOREIGN KEY ("kelas_id") REFERENCES "Kelas"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ekologi_tanamans" ADD CONSTRAINT "ekologi_tanamans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_tanamans" ADD CONSTRAINT "ekologi_tanamans_zona_id_fkey" FOREIGN KEY ("zona_id") REFERENCES "ekologi_zonas"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_tanamans" ADD CONSTRAINT "ekologi_tanamans_siswa_id_fkey" FOREIGN KEY ("siswa_id") REFERENCES "Siswa"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ekologi_aksi_logs" ADD CONSTRAINT "ekologi_aksi_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_aksi_logs" ADD CONSTRAINT "ekologi_aksi_logs_siswa_id_fkey" FOREIGN KEY ("siswa_id") REFERENCES "Siswa"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_aksi_logs" ADD CONSTRAINT "ekologi_aksi_logs_kelas_id_fkey" FOREIGN KEY ("kelas_id") REFERENCES "Kelas"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ekologi_rekap_semesters" ADD CONSTRAINT "ekologi_rekap_semesters_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_rekap_semesters" ADD CONSTRAINT "ekologi_rekap_semesters_siswa_id_fkey" FOREIGN KEY ("siswa_id") REFERENCES "Siswa"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_rekap_semesters" ADD CONSTRAINT "ekologi_rekap_semesters_kelas_id_fkey" FOREIGN KEY ("kelas_id") REFERENCES "Kelas"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_rekap_semesters" ADD CONSTRAINT "ekologi_rekap_semesters_tahun_pelajaran_id_fkey" FOREIGN KEY ("tahun_pelajaran_id") REFERENCES "TahunPelajaran"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ekologi_rekap_semesters" ADD CONSTRAINT "ekologi_rekap_semesters_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "Semester"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
