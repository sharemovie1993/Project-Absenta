-- Add logo_url column to JenisKegiatanMaster for Ekstrakurikuler & Organisasi logo
ALTER TABLE "JenisKegiatanMaster"
ADD COLUMN IF NOT EXISTS "logo_url" TEXT;
