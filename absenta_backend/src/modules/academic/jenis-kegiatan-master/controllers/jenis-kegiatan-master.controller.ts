import { appLogger } from '@/utils/app-logger';
import { JenisKegiatanMasterService, CreateJKMInput, UpdateJKMInput } from '../services/jenis-kegiatan-master.service';
import {
  createJenisKegiatanMasterSchema,
  updateJenisKegiatanMasterSchema,
  generateJurusanEskulSchema,
  updateStrukturOrganisasiEskulSchema,
  createEskulJurnalSchema,
  updateEskulJurnalSchema,
  createEskulProkerSchema,
  updateEskulProkerSchema,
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
      const tahunPelajaranId = request.query?.tahun_pelajaran_id as string | undefined
      const result = await service.getStrukturOrganisasi(id, tenantId, tahunPelajaranId)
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
      const result = await service.updateStrukturOrganisasi(
        id,
        tenantId,
        parsed.positions,
        {
          ...user,
          organizationalScope: (request as any).organizationalScope,
        },
        parsed.tahun_pelajaran_id || undefined
      )
      return reply.status(200).send({ success: true, message: 'Struktur organisasi eskul berhasil disimpan', data: result })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      if (error?.name === 'ZodError') {
        return reply.status(400).send({ success: false, message: error.errors?.[0]?.message || 'Format struktur tidak valid', data: null })
      }
      return reply.status(error?.statusCode || 400).send({ success: false, message: error?.message || 'Gagal menyimpan struktur organisasi eskul', data: null })
    }
  },

  async setRegistrationLock(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const isLocked = Boolean(request.body?.is_registration_locked)
      const result = await service.setRegistrationLock(id, tenantId, isLocked, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(200).send({
        success: true,
        message: isLocked ? 'Pendaftaran siswa berhasil dikunci' : 'Pendaftaran siswa berhasil dibuka',
        data: result,
      })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      return reply.status(error?.statusCode || 400).send({
        success: false,
        message: error?.message || 'Gagal mengubah kunci pendaftaran eskul',
        data: null,
      })
    }
  },

  async updateLogo(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const logoData = typeof request.body?.logo_data === 'string' ? request.body.logo_data.trim() : ''
      if (!logoData) {
        return reply.status(400).send({ success: false, message: 'Data gambar logo wajib diisi', data: null })
      }
      const result = await service.updateLogo(id, tenantId, logoData, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(200).send({
        success: true,
        message: 'Logo organisasi berhasil diperbarui',
        data: result,
      })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      return reply.status(error?.statusCode || 400).send({
        success: false,
        message: error?.message || 'Gagal memperbarui logo organisasi',
        data: null,
      })
    }
  },

  async removeLogo(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const result = await service.updateLogo(id, tenantId, null, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(200).send({
        success: true,
        message: 'Logo organisasi berhasil dihapus',
        data: result,
      })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      return reply.status(error?.statusCode || 400).send({
        success: false,
        message: error?.message || 'Gagal menghapus logo organisasi',
        data: null,
      })
    }
  },

  async listJurnal(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const rows = await service.listJurnal(id, tenantId, {
        tahun_pelajaran_id: request.query?.tahun_pelajaran_id,
        semester_id: request.query?.semester_id,
      })
      return reply.status(200).send({ success: true, message: 'Jurnal kegiatan eskul berhasil dimuat', data: rows })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      return reply.status(error?.statusCode || 500).send({ success: false, message: error?.message || 'Gagal memuat jurnal', data: null })
    }
  },

  async createJurnal(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const parsed = createEskulJurnalSchema.parse(request.body)
      const created = await service.createJurnal(id, tenantId, parsed, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(201).send({ success: true, message: 'Jurnal latihan berhasil dicatat', data: created })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      if (error?.name === 'ZodError') {
        return reply.status(400).send({ success: false, message: error.errors?.[0]?.message || 'Input jurnal tidak valid', data: null })
      }
      return reply.status(error?.statusCode || 400).send({ success: false, message: error?.message || 'Gagal mencatat jurnal', data: null })
    }
  },

  async updateJurnal(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id, jurnalId } = request.params
      const parsed = updateEskulJurnalSchema.parse(request.body)
      const updated = await service.updateJurnal(id, jurnalId, tenantId, parsed, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(200).send({ success: true, message: 'Jurnal latihan berhasil diperbarui', data: updated })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      if (error?.name === 'ZodError') {
        return reply.status(400).send({ success: false, message: error.errors?.[0]?.message || 'Input jurnal tidak valid', data: null })
      }
      return reply.status(error?.statusCode || 400).send({ success: false, message: error?.message || 'Gagal memperbarui jurnal', data: null })
    }
  },

  async deleteJurnal(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id, jurnalId } = request.params
      await service.deleteJurnal(id, jurnalId, tenantId, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(200).send({ success: true, message: 'Jurnal latihan berhasil dihapus', data: null })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      return reply.status(error?.statusCode || 400).send({ success: false, message: error?.message || 'Gagal menghapus jurnal', data: null })
    }
  },

  async listProker(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const rows = await service.listProker(id, tenantId, {
        tahun_pelajaran_id: request.query?.tahun_pelajaran_id,
        semester_id: request.query?.semester_id,
      })
      return reply.status(200).send({ success: true, message: 'Program kerja eskul berhasil dimuat', data: rows })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      return reply.status(error?.statusCode || 500).send({ success: false, message: error?.message || 'Gagal memuat program kerja', data: null })
    }
  },

  async createProker(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id } = request.params
      const parsed = createEskulProkerSchema.parse(request.body)
      const created = await service.createProker(id, tenantId, parsed, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(201).send({ success: true, message: 'Program kerja & agenda berhasil ditambahkan', data: created })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      if (error?.name === 'ZodError') {
        return reply.status(400).send({ success: false, message: error.errors?.[0]?.message || 'Input program kerja tidak valid', data: null })
      }
      return reply.status(error?.statusCode || 400).send({ success: false, message: error?.message || 'Gagal menambahkan program kerja', data: null })
    }
  },

  async updateProker(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id, prokerId } = request.params
      const parsed = updateEskulProkerSchema.parse(request.body)
      const updated = await service.updateProker(id, prokerId, tenantId, parsed, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(200).send({ success: true, message: 'Program kerja berhasil diperbarui', data: updated })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      if (error?.name === 'ZodError') {
        return reply.status(400).send({ success: false, message: error.errors?.[0]?.message || 'Input program kerja tidak valid', data: null })
      }
      return reply.status(error?.statusCode || 400).send({ success: false, message: error?.message || 'Gagal memperbarui program kerja', data: null })
    }
  },

  async deleteProker(request: any, reply: any) {
    try {
      const user = request.user!
      const tenantId = (request as any).tenantId || user.tenantId
      const { id, prokerId } = request.params
      await service.deleteProker(id, prokerId, tenantId, {
        ...user,
        organizationalScope: (request as any).organizationalScope,
      })
      return reply.status(200).send({ success: true, message: 'Program kerja berhasil dihapus', data: null })
    } catch (error: any) {
      appLogger.error({ err: error }, 'Controller error')
      return reply.status(error?.statusCode || 400).send({ success: false, message: error?.message || 'Gagal menghapus program kerja', data: null })
    }
  },
}
