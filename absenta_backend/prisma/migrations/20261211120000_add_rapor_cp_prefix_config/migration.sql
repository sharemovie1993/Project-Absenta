-- Add cp_prefix_config (ambang & redaksi prefix CP) on RaporSetting
ALTER TABLE "RaporSetting"
ADD COLUMN IF NOT EXISTS "cp_prefix_config" JSONB;
