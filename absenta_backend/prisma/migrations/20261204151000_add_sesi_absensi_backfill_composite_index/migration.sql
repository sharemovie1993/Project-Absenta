-- Composite Index Multi-Tenant untuk mempercepat lookup & backfill SesiAbsensi per (tenant, kelas, mapel, jenis_kegiatan, tanggal)
CREATE INDEX IF NOT EXISTS "SesiAbsensi_tenant_id_kelas_id_mapel_id_jenis_kegiatan_tan_idx"
ON "SesiAbsensi"("tenant_id", "kelas_id", "mapel_id", "jenis_kegiatan", "tanggal");
