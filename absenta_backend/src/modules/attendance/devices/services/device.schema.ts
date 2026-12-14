import { z } from 'zod';

export const createDeviceSchema = z.object({
  device_id: z.string().min(1, 'device_id wajib diisi'),
  name: z.string().min(1, 'Nama perangkat wajib diisi'),
  kelas_id: z.string().optional().nullable(),
  target_mode: z.enum(['GERBANG', 'UNIFIED_KEGIATAN', 'KELAS']).optional().nullable(),
  firmware_version: z.string().optional().nullable(),
});

export const updateDeviceSchema = createDeviceSchema.partial();

export const heartbeatSchema = z.object({
  device_id: z.string().min(1, 'device_id wajib diisi'),
  battery: z.number().optional().nullable(),
  version: z.string().optional().nullable(),
});

export const deviceTapSchema = z.object({
  device_id: z.string().min(1, 'device_id wajib diisi'),
  rfid: z.string().min(1, 'rfid wajib diisi'),
  arah: z.enum(['MASUK', 'PULANG', 'AUTO']).optional(),
  waktu_tap: z.string().optional().nullable(),
  is_offline_sync: z.boolean().optional(),
  battery: z.number().optional().nullable(),
  version: z.string().optional().nullable(),
});
