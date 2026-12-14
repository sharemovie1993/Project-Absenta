-- Add is_registration_locked to JenisKegiatanMaster so Pembina Eskul can lock/unlock student self-registration
ALTER TABLE "JenisKegiatanMaster"
  ADD COLUMN IF NOT EXISTS "is_registration_locked" BOOLEAN NOT NULL DEFAULT false;
