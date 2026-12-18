-- CreateTable
CREATE TABLE IF NOT EXISTS "pkks_siklus" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "tahun_pelajaran_id" TEXT NOT NULL,
    "semester_id" TEXT NOT NULL,
    "judul_periode" VARCHAR(160) NOT NULL,
    "status_siklus" VARCHAR(30) NOT NULL DEFAULT 'PERENCANAAN',
    "kepsek_nama" VARCHAR(150),
    "kepsek_nip" VARCHAR(60),
    "pengawas_nama" VARCHAR(150),
    "pengawas_nip" VARCHAR(60),
    "pengawas_jabatan" VARCHAR(120),
    "pejabat_penilai_nama" VARCHAR(150),
    "pejabat_penilai_nip" VARCHAR(60),
    "pejabat_penilai_jabatan" VARCHAR(120),
    "sub_indikator_d3" VARCHAR(20) NOT NULL DEFAULT 'D3_1',
    "target_perilaku" JSONB,
    "rencana_kompetensi" JSONB,
    "perilaku_berakhlak" JSONB,
    "baseline_tanggal" TIMESTAMP(3),
    "baseline_fokus_diskusi" TEXT,
    "baseline_catatan_observasi" TEXT,
    "baseline_status" VARCHAR(20) NOT NULL DEFAULT 'BELUM',
    "midline_tanggal" TIMESTAMP(3),
    "midline_rencana_tindak_lanjut" TEXT,
    "midline_pelaksanaan_catatan" TEXT,
    "midline_kotak_saran_id" TEXT,
    "midline_status" VARCHAR(20) NOT NULL DEFAULT 'BELUM',
    "endline_tanggal" TIMESTAMP(3),
    "endline_refleksi_capaian" TEXT,
    "endline_tantangan" TEXT,
    "endline_rencana_berkelanjutan" TEXT,
    "endline_kotak_saran_id" TEXT,
    "endline_status" VARCHAR(20) NOT NULL DEFAULT 'BELUM',
    "rating_praktik_kinerja" VARCHAR(40),
    "rating_perilaku_kerja" VARCHAR(40),
    "predikat_kinerja" VARCHAR(40),
    "catatan_tim_kinerja" TEXT,
    "visitasi_enabled" BOOLEAN NOT NULL DEFAULT false,
    "visitasi_token" VARCHAR(80),
    "visitasi_kode_akses" VARCHAR(30),
    "visitasi_expires_at" TIMESTAMP(3),
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pkks_siklus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "pkks_bukti_dukung" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "siklus_id" TEXT NOT NULL,
    "kategori" VARCHAR(40) NOT NULL,
    "judul" VARCHAR(220) NOT NULL,
    "deskripsi" TEXT,
    "sumber_modul" VARCHAR(40) NOT NULL DEFAULT 'MANUAL',
    "referensi_data" JSONB,
    "file_url" TEXT,
    "tautan_eksternal" TEXT,
    "status_verifikasi" VARCHAR(25) NOT NULL DEFAULT 'SIAP',
    "catatan_pengawas" TEXT,
    "uploaded_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pkks_bukti_dukung_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "pkks_visitasi_catatan" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "siklus_id" TEXT NOT NULL,
    "nama_pengawas" VARCHAR(150) NOT NULL,
    "jabatan_pengawas" VARCHAR(120),
    "tahap" VARCHAR(30) NOT NULL DEFAULT 'UMUM',
    "isi_catatan" TEXT NOT NULL,
    "rekomendasi" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pkks_visitasi_catatan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "pkks_siklus_visitasi_token_key" ON "pkks_siklus"("visitasi_token");
CREATE UNIQUE INDEX IF NOT EXISTS "pkks_siklus_tenant_id_tahun_pelajaran_id_semester_id_key" ON "pkks_siklus"("tenant_id", "tahun_pelajaran_id", "semester_id");
CREATE INDEX IF NOT EXISTS "pkks_siklus_tenant_id_status_siklus_idx" ON "pkks_siklus"("tenant_id", "status_siklus");
CREATE INDEX IF NOT EXISTS "pkks_bukti_dukung_tenant_id_siklus_id_kategori_idx" ON "pkks_bukti_dukung"("tenant_id", "siklus_id", "kategori");
CREATE INDEX IF NOT EXISTS "pkks_visitasi_catatan_tenant_id_siklus_id_created_at_idx" ON "pkks_visitasi_catatan"("tenant_id", "siklus_id", "created_at");

-- AddForeignKey (idempotent)
DO $$ BEGIN
    ALTER TABLE "pkks_siklus" ADD CONSTRAINT "pkks_siklus_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "pkks_siklus" ADD CONSTRAINT "pkks_siklus_tahun_pelajaran_id_fkey" FOREIGN KEY ("tahun_pelajaran_id") REFERENCES "TahunPelajaran"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "pkks_siklus" ADD CONSTRAINT "pkks_siklus_semester_id_fkey" FOREIGN KEY ("semester_id") REFERENCES "Semester"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "pkks_bukti_dukung" ADD CONSTRAINT "pkks_bukti_dukung_siklus_id_fkey" FOREIGN KEY ("siklus_id") REFERENCES "pkks_siklus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "pkks_visitasi_catatan" ADD CONSTRAINT "pkks_visitasi_catatan_siklus_id_fkey" FOREIGN KEY ("siklus_id") REFERENCES "pkks_siklus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
