-- Modul Perencanaan Satuan Pendidikan (RKJM, RKT & RKAS — SSOT Pilar 2 PKKS)

CREATE TABLE IF NOT EXISTS "rkjm_program" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "periode_mulai" INTEGER NOT NULL,
    "periode_selesai" INTEGER NOT NULL,
    "kode_snp" VARCHAR(40) NOT NULL,
    "indikator_pbd" VARCHAR(40),
    "nama_program" VARCHAR(220) NOT NULL,
    "sasaran" TEXT,
    "indikator_kinerja" TEXT,
    "penanggung_jawab" VARCHAR(80),
    "target_tahun_1" BOOLEAN NOT NULL DEFAULT true,
    "target_tahun_2" BOOLEAN NOT NULL DEFAULT true,
    "target_tahun_3" BOOLEAN NOT NULL DEFAULT true,
    "target_tahun_4" BOOLEAN NOT NULL DEFAULT true,
    "status" VARCHAR(20) NOT NULL DEFAULT 'AKTIF',
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rkjm_program_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "rkjm_program_tenant_id_periode_mulai_periode_selesai_idx"
    ON "rkjm_program"("tenant_id", "periode_mulai", "periode_selesai");
CREATE INDEX IF NOT EXISTS "rkjm_program_tenant_id_kode_snp_idx"
    ON "rkjm_program"("tenant_id", "kode_snp");

CREATE TABLE IF NOT EXISTS "rkt_kegiatan" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "tahun_pelajaran_id" TEXT NOT NULL,
    "rkjm_program_id" TEXT,
    "kode_snp" VARCHAR(40) NOT NULL,
    "indikator_pbd" VARCHAR(40),
    "nama_kegiatan" VARCHAR(220) NOT NULL,
    "tujuan" TEXT,
    "indikator_keberhasilan" TEXT,
    "penanggung_jawab" VARCHAR(80),
    "bulan_pelaksanaan" JSONB,
    "status" VARCHAR(20) NOT NULL DEFAULT 'RENCANA',
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rkt_kegiatan_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "rkt_kegiatan_tenant_id_tahun_pelajaran_id_idx"
    ON "rkt_kegiatan"("tenant_id", "tahun_pelajaran_id");
CREATE INDEX IF NOT EXISTS "rkt_kegiatan_tenant_id_kode_snp_idx"
    ON "rkt_kegiatan"("tenant_id", "kode_snp");
CREATE INDEX IF NOT EXISTS "rkt_kegiatan_rkjm_program_id_idx"
    ON "rkt_kegiatan"("rkjm_program_id");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'rkt_kegiatan_rkjm_program_id_fkey'
    ) THEN
        ALTER TABLE "rkt_kegiatan"
            ADD CONSTRAINT "rkt_kegiatan_rkjm_program_id_fkey"
            FOREIGN KEY ("rkjm_program_id") REFERENCES "rkjm_program"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "rkas_anggaran" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "tahun_pelajaran_id" TEXT NOT NULL,
    "rkt_kegiatan_id" TEXT NOT NULL,
    "kode_rekening" VARCHAR(50),
    "uraian" VARCHAR(250) NOT NULL,
    "sumber_dana" VARCHAR(30) NOT NULL DEFAULT 'BOS_REGULER',
    "volume" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "satuan" VARCHAR(40) NOT NULL DEFAULT 'Paket',
    "harga_satuan" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total_anggaran" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tw1" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tw2" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tw3" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tw4" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "realisasi" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" VARCHAR(20) NOT NULL DEFAULT 'RENCANA',
    "catatan" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rkas_anggaran_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "rkas_anggaran_tenant_id_tahun_pelajaran_id_idx"
    ON "rkas_anggaran"("tenant_id", "tahun_pelajaran_id");
CREATE INDEX IF NOT EXISTS "rkas_anggaran_tenant_id_sumber_dana_idx"
    ON "rkas_anggaran"("tenant_id", "sumber_dana");
CREATE INDEX IF NOT EXISTS "rkas_anggaran_rkt_kegiatan_id_idx"
    ON "rkas_anggaran"("rkt_kegiatan_id");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'rkas_anggaran_rkt_kegiatan_id_fkey'
    ) THEN
        ALTER TABLE "rkas_anggaran"
            ADD CONSTRAINT "rkas_anggaran_rkt_kegiatan_id_fkey"
            FOREIGN KEY ("rkt_kegiatan_id") REFERENCES "rkt_kegiatan"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
