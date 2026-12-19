-- Buku Kas Umum (BKU), Realisasi Belanja, Pajak & SPJ Bendahara BOS / BOPD

CREATE TABLE IF NOT EXISTS "bku_transaksi" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "tahun_pelajaran_id" TEXT NOT NULL,
    "rkas_anggaran_id" TEXT,
    "sumber_dana" VARCHAR(30) NOT NULL DEFAULT 'BOS_REGULER',
    "jenis" VARCHAR(20) NOT NULL DEFAULT 'PENGELUARAN',
    "metode" VARCHAR(20) NOT NULL DEFAULT 'BANK',
    "tanggal" TIMESTAMP(3) NOT NULL,
    "triwulan" INTEGER NOT NULL DEFAULT 1,
    "nomor_bukti" VARCHAR(80),
    "uraian" VARCHAR(300) NOT NULL,
    "nominal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "pajak_ppn" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "pajak_pph" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ntpn_pajak" VARCHAR(60),
    "bukti_url" TEXT,
    "catatan" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bku_transaksi_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "bku_transaksi_tenant_id_tahun_pelajaran_id_sumber_dana_idx"
    ON "bku_transaksi"("tenant_id", "tahun_pelajaran_id", "sumber_dana");
CREATE INDEX IF NOT EXISTS "bku_transaksi_tenant_id_tanggal_idx"
    ON "bku_transaksi"("tenant_id", "tanggal");
CREATE INDEX IF NOT EXISTS "bku_transaksi_rkas_anggaran_id_idx"
    ON "bku_transaksi"("rkas_anggaran_id");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'bku_transaksi_rkas_anggaran_id_fkey'
    ) THEN
        ALTER TABLE "bku_transaksi"
            ADD CONSTRAINT "bku_transaksi_rkas_anggaran_id_fkey"
            FOREIGN KEY ("rkas_anggaran_id") REFERENCES "rkas_anggaran"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
