-- CreateTable
CREATE TABLE "saran_kotak" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "nama" VARCHAR(150) NOT NULL,
    "deskripsi" TEXT,
    "ikon" VARCHAR(40),
    "warna" VARCHAR(20),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "buka_pada" TIMESTAMP(3),
    "tutup_pada" TIMESTAMP(3),
    "audiens" TEXT[] DEFAULT ARRAY['PUBLIK']::TEXT[],
    "mode_anonim" VARCHAR(20) NOT NULL DEFAULT 'OPSIONAL',
    "izinkan_lampiran" BOOLEAN NOT NULL DEFAULT false,
    "form_schema" JSONB,
    "boleh_tayang_portal" BOOLEAN NOT NULL DEFAULT false,
    "batas_kirim_per_hari" INTEGER NOT NULL DEFAULT 5,
    "notif_wa" BOOLEAN NOT NULL DEFAULT false,
    "template_notif" TEXT,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saran_kotak_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saran_kategori" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "kotak_id" TEXT NOT NULL,
    "nama" VARCHAR(120) NOT NULL,
    "unit_tujuan" VARCHAR(80),
    "petugas_user_id" TEXT,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saran_kategori_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saran_masuk" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "kotak_id" TEXT NOT NULL,
    "kategori_id" TEXT,
    "kode_tiket" VARCHAR(40) NOT NULL,
    "judul" VARCHAR(200),
    "isi" TEXT NOT NULL,
    "jawaban" JSONB,
    "tipe_pengirim" VARCHAR(20) NOT NULL DEFAULT 'UMUM',
    "is_anonim" BOOLEAN NOT NULL DEFAULT false,
    "pengirim_user_id" TEXT,
    "nama_pengirim" VARCHAR(150),
    "kontak_pengirim" VARCHAR(120),
    "lampiran_url" TEXT,
    "status" VARCHAR(30) NOT NULL DEFAULT 'BARU',
    "prioritas" VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
    "unit_tujuan" VARCHAR(80),
    "ditugaskan_ke" TEXT,
    "tayang_portal" BOOLEAN NOT NULL DEFAULT false,
    "selesai_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saran_masuk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saran_tanggapan" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "saran_id" TEXT NOT NULL,
    "isi" TEXT NOT NULL,
    "is_internal" BOOLEAN NOT NULL DEFAULT false,
    "oleh_user_id" TEXT,
    "oleh_nama" VARCHAR(150),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saran_tanggapan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saran_petugas" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "kotak_id" TEXT NOT NULL,
    "kategori_id" TEXT,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saran_petugas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saran_kotak_tenant_id_is_active_idx" ON "saran_kotak"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "saran_kotak_tenant_id_slug_key" ON "saran_kotak"("tenant_id", "slug");

-- CreateIndex
CREATE INDEX "saran_kategori_tenant_id_kotak_id_idx" ON "saran_kategori"("tenant_id", "kotak_id");

-- CreateIndex
CREATE UNIQUE INDEX "saran_masuk_kode_tiket_key" ON "saran_masuk"("kode_tiket");

-- CreateIndex
CREATE INDEX "saran_masuk_tenant_id_kotak_id_status_idx" ON "saran_masuk"("tenant_id", "kotak_id", "status");

-- CreateIndex
CREATE INDEX "saran_masuk_tenant_id_created_at_idx" ON "saran_masuk"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "saran_masuk_pengirim_user_id_idx" ON "saran_masuk"("pengirim_user_id");

-- CreateIndex
CREATE INDEX "saran_tanggapan_tenant_id_saran_id_idx" ON "saran_tanggapan"("tenant_id", "saran_id");

-- CreateIndex
CREATE INDEX "saran_petugas_tenant_id_user_id_idx" ON "saran_petugas"("tenant_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "saran_petugas_kotak_id_kategori_id_user_id_key" ON "saran_petugas"("kotak_id", "kategori_id", "user_id");

-- AddForeignKey
ALTER TABLE "saran_kotak" ADD CONSTRAINT "saran_kotak_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saran_kategori" ADD CONSTRAINT "saran_kategori_kotak_id_fkey" FOREIGN KEY ("kotak_id") REFERENCES "saran_kotak"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saran_masuk" ADD CONSTRAINT "saran_masuk_kotak_id_fkey" FOREIGN KEY ("kotak_id") REFERENCES "saran_kotak"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saran_masuk" ADD CONSTRAINT "saran_masuk_kategori_id_fkey" FOREIGN KEY ("kategori_id") REFERENCES "saran_kategori"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saran_tanggapan" ADD CONSTRAINT "saran_tanggapan_saran_id_fkey" FOREIGN KEY ("saran_id") REFERENCES "saran_masuk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saran_petugas" ADD CONSTRAINT "saran_petugas_kotak_id_fkey" FOREIGN KEY ("kotak_id") REFERENCES "saran_kotak"("id") ON DELETE CASCADE ON UPDATE CASCADE;

