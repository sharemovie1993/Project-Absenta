import { appLogger } from '@/utils/app-logger';
import { JenisKegiatanMasterService, CreateJKMInput, UpdateJKMInput } from '../services/jenis-kegiatan-master.service';
import {
  createJenisKegiatanMasterSchema,
  updateJenisKegiatanMasterSchema,
  generateJurusanEskulSchema,
  updateStrukturOrganisasiEskulSchema,
} from '../services/jenis-kegiatan-master.schema';

const service = new JenisKegiatanMasterService()

export const jenisKegiatanMasterController = {
  async getGrouped(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const result = await service.getGrouped(user.roleName, tenantId)
      return reply.status(200).send({ success: true, message: 'Jenis Kegiatan grouped by kategori', data: result })
    } catch (error) {
      appLogger.error({ err: error }, 'Controller error');
      return reply.status(500).send({ success: false, message: 'Internal server error', data: null })
    }
  },

  async getAll(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const page = parseInt(request.query.page as string) || 1
      const limit = parseInt(request.query.limit as string) || 10
      const search = request.query.search as string
      const result = await service.getAll(user.roleName, tenantId, {
        page,
        limit,
        search,
        tipe: request.query.tipe,
        jurusan_id: request.query.jurusan_id as string | undefined,
      })
      return reply.status(200).send({ success: true, message: 'Jenis Kegiatan retrieved successfully', data: result.data, pagination: result.pagination })
    } catch (error) {
      appLogger.error({ err: error }, 'Controller error');
      return reply.status(500).send({ success: false, message: 'Internal server error', data: null })
    }
  },

  async getById(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const found = await service.getById(id, user.roleName, tenantId)
      if (!found) return reply.status(404).send({ success: false, message: 'Jenis Kegiatan not found', data: null })
      return reply.status(200).send({ success: true, message: 'Jenis Kegiatan retrieved successfully', data: found })
    } catch (error) {
      appLogger.error({ err: error }, 'Controller error');
      return reply.status(500).send({ success: false, message: 'Internal server error', data: null })
    }
  },

  async create(request: any, reply: any) {
    try {
      const user = request.user!
      const parsedBody = createJenisKegiatanMasterSchema.parse(request.body);
      const body: CreateJKMInput = parsedBody;
      const created = await service.create(body, user.tenantId)
      return reply.status(201).send({ success: true, message: 'Jenis Kegiatan created successfully', data: created })
    } catch (error) {
      appLogger.error({ err: error }, 'Controller error');
      if (error instanceof Error && error.message.includes('already exists')) {
        return reply.status(400).send({ success: false, message: error.message, data: null })
      }
      return reply.status(500).send({ success: false, message: 'Internal server error', data: null })
    }
  },

  async update(request: any, reply: any) {
    try {
      const user = request.user!
      const { id } = request.params
      const parsedBody = updateJenisKegiatanMasterSchema.parse(request.body);
      const body: UpdateJKMInput = parsedBody;
      const updated = await service.update(id, body, user.roleName, user.tenantId)
      return reply.status(200).send({ success: true, message: 'Jenis Kegiatan updated successfully', data: updated })
    } catch (error) {
      appLogger.error({ err: error }, 'Controller error');
      if (error instanceof Error && (error.message.includes('not found') || error.message.includes('already exists'))) {
        return reply.status(400).send({ success: false, message: error.message, data: null })
      }
      return reply.status(500).send({ success: false, message: 'Internal server error', data: null })
    }
  },

  async remove(request: any, reply: any) {
    try {
      const user = request.user!
      const { id } = request.params
      await service.remove(id, user.roleName, user.tenantId)
      return reply.status(200).send({ success: true, message: 'Jenis Kegiatan deleted successfully', data: null })
    } catch (error) {
      appLogger.error({ err: error }, 'Controller error');
      if (error instanceof Error && error.message.includes('not found')) {
        return reply.status(400).send({ success: false, message: error.message, data: null })
      }
      return reply.status(500).send({ success: false, message: 'Internal server error', data: null })
    }
  },

  async syncDefaults(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const result = await service.syncDefaults(tenantId)
      const msg =
        result.added.length > 0
          ? `Berhasil menambahkan ${result.added.length} kegiatan default: ${result.added.join(', ')}`
          : 'Semua jenis kegiatan default sudah lengkap'
      return reply.status(200).send({ success: true, message: msg, data: result })
    } catch (error) {
      appLogger.error({ err: error }, 'Controller error')
      return reply.status(500).send({ success: false, message: 'Internal server error', data: null })
    }
  },

  async generateJurusanEskul(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const parsed = generateJurusanEskulSchema.parse(request.body)
      const result = await service.generateJurusanEskul(tenantId, parsed.items)
      const msg =
        result.created.length > 0
          ? `Berhasil membuat ${result.created.length} eskul binaan jurusan${result.skipped.length > 0 ? ` (${result.skipped.length} dilewati karena sudah ada)` : ''}`
          : 'Tidak ada eskul baru dibuat (semua nama sudah terdaftar)'
      return reply.status(201).send({ success: true, message: msg, data: result })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      if (error?.name === 'ZodError') {
        return reply.status(400).send({ success: false, message: error.errors?.[0]?.message || 'Input tidak valid', data: null })
      }
      return reply.status(500).send({ success: false, message: 'Internal server error', data: null })
    }
  },

  async getStrukturOrganisasi(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const result = await service.getStrukturOrganisasi(id, tenantId)
      return reply.status(200).send({ success: true, message: 'Struktur organisasi eskul berhasil dimuat', data: result })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      return reply.status(error?.statusCode || 404).send({ success: false, message: error?.message || 'Ekstrakurikuler tidak ditemukan', data: null })
    }
  },

  async updateStrukturOrganisasi(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const parsed = updateStrukturOrganisasiEskulSchema.parse(request.body)
      const result = await service.updateStrukturOrganisasi(id, tenantId, parsed.positions, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(200).send({ success: true, message: 'Struktur organisasi eskul berhasil disimpan', data: result })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      if (error?.name === 'ZodError') {
        return reply.status(400).send({ success: false, message: error.errors?.[0]?.message || 'Format struktur tidak valid', data: null })
      }
      return reply.status(error?.statusCode || 400).send({ success: false, message: error?.message || 'Gagal menyimpan struktur organisasi eskul', data: null })
    }
  },
}
