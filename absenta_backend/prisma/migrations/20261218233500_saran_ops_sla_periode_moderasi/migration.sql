-- Kotak Saran: SLA, periode akademik opsional, moderasi antispam
ALTER TABLE "saran_kotak"
  ADD COLUMN IF NOT EXISTS "sla_jam" INTEGER NOT NULL DEFAULT 72,
  ADD COLUMN IF NOT EXISTS "ikat_periode" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "periode_label" VARCHAR(80);

ALTER TABLE "saran_masuk"
  ADD COLUMN IF NOT EXISTS "sla_due_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "sla_reminded_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "eskalasi_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "notif_petugas_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "tahun_pelajaran_id" TEXT,
  ADD COLUMN IF NOT EXISTS "tahun_pelajaran" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "semester_id" TEXT,
  ADD COLUMN IF NOT EXISTS "semester_nama" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "flag_moderasi" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "flag_alasan" VARCHAR(200);

CREATE INDEX IF NOT EXISTS "saran_masuk_status_sla_due_at_idx" ON "saran_masuk"("status", "sla_due_at");

-- Tiket lama yang masih terbuka: beri SLA berdasarkan sla_jam kotaknya
UPDATE "saran_masuk" m
SET "sla_due_at" = m."created_at" + (k."sla_jam" || ' hours')::interval
FROM "saran_kotak" k
WHERE m."kotak_id" = k."id" AND m."sla_due_at" IS NULL AND m."status" IN ('BARU','DITELAAH','DIPROSES');
