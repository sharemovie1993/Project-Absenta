-- Migration: add no_kk to Siswa
ALTER TABLE "Siswa" ADD COLUMN IF NOT EXISTS "no_kk" TEXT;
