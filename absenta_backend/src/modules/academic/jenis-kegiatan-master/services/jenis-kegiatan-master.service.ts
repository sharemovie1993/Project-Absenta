import { prisma } from '@/utils/prisma'
import { RoleName, JenisKegiatan } from '../../../../constants/enums'
import { isSystemSuperAdmin } from '@/utils/rbac'
import { cacheInvalidationService } from '@/utils/cache-invalidation.service'
import { cacheService } from '@/utils/cache.service'
import { storageService } from '@/infra/storage/storage.service'
import { clearDashboardActionHubCache } from '@/modules/dashboard/services/sub/dashboard-action-hub.service'
import { extractPelatihGuruIds, resolveUserEskulAccess } from '../utils/eskul-access.helper'
import { organizationalContextCache } from '@/modules/auth/services/organizational-context-cache'

export interface CreateJKMInput { nama: string; tipe: JenisKegiatan; urutan?: number | null; aktif?: boolean; jurusan_id?: string | null }
export interface UpdateJKMInput { nama?: string; tipe?: JenisKegiatan; urutan?: number | null; aktif?: boolean; jurusan_id?: string | null }

export interface JenisKegiatanMasterResponse {
  id: string
  tenant_id: string
  nama: string
  tipe: JenisKegiatan
  urutan?: number | null
  aktif: boolean
  logo_url?: string | null
  jurusan_id?: string | null
  Jurusan?: { id: string; nama: string; kode?: string | null; singkatan?: string | null } | null
  created_at: Date
  updated_at: Date
}

export interface PaginationParams { page: number; limit: number; search?: string; tipe?: JenisKegiatan; jurusan_id?: string }
export interface PaginatedJKMResponse {
  data: JenisKegiatanMasterResponse[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

const PLATFORM_DEFAULT_JENIS_KEGIATAN: Array<{ nama: string; tipe: JenisKegiatan; urutan: number }> = [
  { nama: 'Ketarunaan', tipe: JenisKegiatan.PEMBIASAAN, urutan: 0 },
  { nama: 'KBM', tipe: JenisKegiatan.KBM, urutan: 1 },
  { nama: 'Upacara', tipe: JenisKegiatan.PEMBIASAAN, urutan: 2 },
  { nama: 'Apel Datang', tipe: JenisKegiatan.PEMBIASAAN, urutan: 3 },
  { nama: 'Apel Pulang', tipe: JenisKegiatan.PEMBIASAAN, urutan: 4 },
  { nama: 'Duha', tipe: JenisKegiatan.PEMBIASAAN, urutan: 5 },

  { nama: 'Pramuka', tipe: JenisKegiatan.ESKUL, urutan: 6 },
  { nama: 'Paskibra', tipe: JenisKegiatan.ESKUL, urutan: 13 },
  { nama: 'PMR', tipe: JenisKegiatan.ESKUL, urutan: 14 },
  { nama: 'Rohis', tipe: JenisKegiatan.ESKUL, urutan: 15 },
  { nama: 'Olahraga', tipe: JenisKegiatan.ESKUL, urutan: 16 },
  { nama: 'OSIS', tipe: JenisKegiatan.ESKUL, urutan: 17 },
  { nama: 'Seni', tipe: JenisKegiatan.ESKUL, urutan: 18 },
  { nama: 'Jurnalistik', tipe: JenisKegiatan.ESKUL, urutan: 19 },
  { nama: 'Jurusan', tipe: JenisKegiatan.ESKUL, urutan: 20 },
]

export async function seedDefaultJenisKegiatanForTenant(tenantId: string): Promise<void> {
  for (const def of PLATFORM_DEFAULT_JENIS_KEGIATAN) {
    await prisma.jenisKegiatanMaster.upsert({
      where: {
        tenant_id_nama: {
          tenant_id: tenantId,
          nama: def.nama,
        },
      },
      update: {
        tipe: def.tipe,
        urutan: def.urutan,
        aktif: true,
      },
      create: {
        tenant_id: tenantId,
        nama: def.nama,
        tipe: def.tipe,
        urutan: def.urutan,
        aktif: true,
      },
    })
  }
}

const JURUSAN_SELECT = {
  Jurusan: {
    select: {
      id: true,
      nama: true,
      kode: true,
      singkatan: true,
    },
  },
} as const

export class JenisKegiatanMasterService {
  async getGrouped(role: RoleName, tenantId?: string): Promise<Array<{ kategori: JenisKegiatan; items: JenisKegiatanMasterResponse[] }>> {
    const where: any = {}
    if (!isSystemSuperAdmin(role, tenantId)) where.tenant_id = tenantId
    const items = await prisma.jenisKegiatanMaster.findMany({
      where,
      include: JURUSAN_SELECT,
      orderBy: [{ tipe: 'asc' }, { urutan: 'asc' }, { nama: 'asc' }],
    })
    const grouped = new Map<JenisKegiatan, JenisKegiatanMasterResponse[]>()
    for (const item of items as JenisKegiatanMasterResponse[]) {
      const key = item.tipe
      const arr = grouped.get(key) || []
      arr.push(item)
      grouped.set(key, arr)
    }
    return Array.from(grouped.entries()).map(([kategori, items]) => ({ kategori, items }))
  }

  async getAll(role: RoleName, tenantId?: string, params?: PaginationParams): Promise<PaginatedJKMResponse> {
    const where: any = {}
    if (!isSystemSuperAdmin(role, tenantId)) where.tenant_id = tenantId
    if (params?.search) {
      where.OR = [
        { nama: { contains: params.search, mode: 'insensitive' } },
        { tipe: { equals: params.search as any } }
      ]
    }
    if (params?.tipe) where.tipe = params.tipe
    if (params?.jurusan_id) where.jurusan_id = params.jurusan_id
    const page = params?.page || 1
    const limit = params?.limit || 10
    const skip = (page - 1) * limit
    const total = await prisma.jenisKegiatanMaster.count({ where })
    const items = await prisma.jenisKegiatanMaster.findMany({
      where,
      include: JURUSAN_SELECT,
      orderBy: [{ urutan: 'asc' }, { nama: 'asc' }],
      skip,
      take: limit,
    })
    return { data: items as JenisKegiatanMasterResponse[], pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }
  }

  async getById(id: string, role: RoleName, tenantId?: string): Promise<JenisKegiatanMasterResponse | null> {
    const where: any = { id }
    if (!isSystemSuperAdmin(role, tenantId)) where.tenant_id = tenantId
    const found = await prisma.jenisKegiatanMaster.findFirst({ where, include: JURUSAN_SELECT })
    return found as JenisKegiatanMasterResponse | null
  }

  async create(input: CreateJKMInput, tenantId: string): Promise<JenisKegiatanMasterResponse> {
    const duplicate = await prisma.jenisKegiatanMaster.findFirst({ where: { tenant_id: tenantId, nama: input.nama.trim() } })
    if (duplicate) throw new Error('Jenis Kegiatan name already exists in this tenant')
    const normalizedJurusanId = input.tipe === JenisKegiatan.ESKUL ? (input.jurusan_id || null) : null
    const created = await prisma.jenisKegiatanMaster.create({
      data: {
        tenant_id: tenantId,
        nama: input.nama.trim(),
        tipe: input.tipe,
        urutan: input.urutan ?? null,
        aktif: input.aktif ?? true,
        jurusan_id: normalizedJurusanId,
      },
      include: JURUSAN_SELECT,
    })
    await cacheInvalidationService.invalidateAttendanceCache(tenantId)
    await cacheInvalidationService.invalidateStrukturTree(tenantId)
    return created as JenisKegiatanMasterResponse
  }

  async update(id: string, input: UpdateJKMInput, role: RoleName, tenantId?: string): Promise<JenisKegiatanMasterResponse> {
    const where: any = { id }
    if (!isSystemSuperAdmin(role, tenantId)) where.tenant_id = tenantId
    const existing = await prisma.jenisKegiatanMaster.findFirst({ where })
    if (!existing) throw new Error('Jenis Kegiatan not found or not in the same tenant')
    const nextNama = input.nama ? input.nama.trim() : undefined
    if (nextNama && nextNama !== existing.nama) {
      const dupeNama = await prisma.jenisKegiatanMaster.findFirst({
        where: { tenant_id: existing.tenant_id, nama: nextNama, id: { not: id } },
      })
      if (dupeNama) throw new Error('Jenis Kegiatan name already exists in this tenant')
    }
    const effectiveTipe = input.tipe ?? (existing.tipe as JenisKegiatan)
    const nextJurusanId =
      effectiveTipe !== JenisKegiatan.ESKUL
        ? null
        : input.jurusan_id !== undefined
        ? input.jurusan_id || null
        : undefined
    const updated = await prisma.jenisKegiatanMaster.update({
      where: { id },
      data: {
        ...(nextNama && { nama: nextNama }),
        ...(input.tipe && { tipe: input.tipe }),
        ...(input.urutan !== undefined && { urutan: input.urutan }),
        ...(input.aktif !== undefined && { aktif: input.aktif }),
        ...(nextJurusanId !== undefined && { jurusan_id: nextJurusanId }),
      },
      include: JURUSAN_SELECT,
    })
    await cacheInvalidationService.invalidateAttendanceCache(existing.tenant_id)
    await cacheInvalidationService.invalidateStrukturTree(existing.tenant_id)
    return updated as JenisKegiatanMasterResponse
  }

  async remove(id: string, role: RoleName, tenantId?: string): Promise<void> {
    const where: any = { id }
    if (!isSystemSuperAdmin(role, tenantId)) where.tenant_id = tenantId
    const existing = await prisma.jenisKegiatanMaster.findFirst({ where })
    if (!existing) throw new Error('Jenis Kegiatan not found or not in the same tenant')
    await prisma.jenisKegiatanMaster.delete({ where: { id } })
    await cacheInvalidationService.invalidateAttendanceCache(existing.tenant_id)
    await cacheInvalidationService.invalidateStrukturTree(existing.tenant_id)
  }

  /**
   * Sinkronisasi aman preset default platform (hanya menambahkan yang belum ada, tidak menimpa kustomisasi sekolah)
   */
  async syncDefaults(tenantId: string): Promise<{ added: string[]; skipped: number }> {
    const existing = await prisma.jenisKegiatanMaster.findMany({
      where: { tenant_id: tenantId },
      select: { nama: true },
    })
    const existingLower = new Set(existing.map((e) => e.nama.trim().toLowerCase()))
    const added: string[] = []

    for (const def of PLATFORM_DEFAULT_JENIS_KEGIATAN) {
      if (existingLower.has(def.nama.trim().toLowerCase())) continue
      await prisma.jenisKegiatanMaster.create({
        data: {
          tenant_id: tenantId,
          nama: def.nama,
          tipe: def.tipe,
          urutan: def.urutan,
          aktif: true,
        },
      })
      added.push(def.nama)
    }

    if (added.length > 0) {
      await cacheInvalidationService.invalidateAttendanceCache(tenantId)
      await cacheInvalidationService.invalidateStrukturTree(tenantId)
    }

    return { added, skipped: PLATFORM_DEFAULT_JENIS_KEGIATAN.length - added.length }
  }

  /**
   * Generator opt-in Eskul Binaan Jurusan (SMK): hanya membuat eskul untuk jurusan yang dipilih sekolah
   * dengan nama natural (mis. "Robotik" -> TOI, "Barista" -> PHT).
   */
  async generateJurusanEskul(
    tenantId: string,
    items: Array<{ jurusan_id: string; nama: string }>
  ): Promise<{ created: JenisKegiatanMasterResponse[]; skipped: string[] }> {
    const validJurusans = await prisma.jurusan.findMany({
      where: { tenant_id: tenantId, id: { in: items.map((i) => i.jurusan_id) } },
      select: { id: true },
    })
    const validJurusanSet = new Set(validJurusans.map((j) => j.id))

    const existing = await prisma.jenisKegiatanMaster.findMany({
      where: { tenant_id: tenantId },
      select: { nama: true, urutan: true },
    })
    const existingLower = new Set(existing.map((e) => e.nama.trim().toLowerCase()))
    let nextUrutan = existing.reduce((max, e) => Math.max(max, e.urutan ?? 0), 20) + 1

    const created: JenisKegiatanMasterResponse[] = []
    const skipped: string[] = []

    for (const item of items) {
      const cleanName = item.nama.trim()
      if (!validJurusanSet.has(item.jurusan_id) || !cleanName) {
        skipped.push(cleanName || item.jurusan_id)
        continue
      }
      if (existingLower.has(cleanName.toLowerCase())) {
        skipped.push(cleanName)
        continue
      }
      const row = await prisma.jenisKegiatanMaster.create({
        data: {
          tenant_id: tenantId,
          nama: cleanName,
          tipe: JenisKegiatan.ESKUL,
          urutan: nextUrutan++,
          aktif: true,
          jurusan_id: item.jurusan_id,
        },
        include: JURUSAN_SELECT,
      })
      existingLower.add(cleanName.toLowerCase())
      created.push(row as JenisKegiatanMasterResponse)
    }

    if (created.length > 0) {
      await cacheInvalidationService.invalidateAttendanceCache(tenantId)
      await cacheInvalidationService.invalidateStrukturTree(tenantId)
    }

    return { created, skipped }
  }

  /**
   * Ambil Struktur Organisasi Kepengurusan Siswa terisolasi untuk 1 Ekstrakurikuler per Tahun Pelajaran
   */
  async getStrukturOrganisasi(id: string, tenantId: string, tahunPelajaranId?: string) {
    const item = await prisma.jenisKegiatanMaster.findFirst({
      where: { id, tenant_id: tenantId },
      select: {
        id: true,
        nama: true,
        tipe: true,
        jurusan_id: true,
        struktur_organisasi_json: true,
        Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } },
      },
    })
    if (!item) throw new Error('Ekstrakurikuler tidak ditemukan')
    const raw = (item.struktur_organisasi_json as any) || null
    const byTp = raw?.by_tp && typeof raw.by_tp === 'object' ? raw.by_tp : null

    let resolvedPositions: any[] | null = null
    let resolvedUpdatedAt: string | null = raw?.updated_at || null

    if (tahunPelajaranId && byTp) {
      const tpEntry = byTp[tahunPelajaranId]
      if (tpEntry && Array.isArray(tpEntry.positions)) {
        resolvedPositions = tpEntry.positions
        resolvedUpdatedAt = tpEntry.updated_at || resolvedUpdatedAt
      } else {
        resolvedPositions = null
      }
    } else if (Array.isArray(raw?.positions)) {
      resolvedPositions = raw.positions
    }

    return {
      jenis_kegiatan_id: item.id,
      nama: item.nama,
      tipe: item.tipe,
      tahun_pelajaran_id: tahunPelajaranId || null,
      jurusan: item.Jurusan || null,
      positions: resolvedPositions,
      updated_at: resolvedUpdatedAt,
    }
  }

  /**
   * Guard Isolasi Ketat Per Ekstrakurikuler:
   * - Admin / Kepsek / Kesiswaan / Kurikulum berhak mengelola semua eskul.
   * - Guru Pembina HANYA boleh mengubah Struktur, Jurnal, & Proker pada eskul yang dibinanya.
   */
  private async assertCanManageEskul(id: string, tenantId: string, currentUser?: any) {
    const item = await prisma.jenisKegiatanMaster.findFirst({
      where: { id, tenant_id: tenantId },
      select: { id: true, nama: true, tipe: true },
    })
    if (!item) {
      const err: any = new Error('Ekstrakurikuler tidak ditemukan')
      err.statusCode = 404
      throw err
    }

    if (currentUser) {
      const role = String(currentUser.roleName || currentUser.role?.name || currentUser.role || '').toUpperCase()
      const isPrivileged = [
        'ADMIN',
        'SUPERADMIN',
        'KEPALA_SEKOLAH',
        'KESISWAAN',
        'KURIKULUM',
        'WAKIL_KURIKULUM',
      ].includes(role)

      if (!isPrivileged) {
        const userId = String(currentUser.id || currentUser.userId || currentUser.user_id || '').trim()
        const orgPositions: string[] = Array.isArray(currentUser.organizationalScope?.positions)
          ? currentUser.organizationalScope.positions.map((p: any) => String(p?.code || p || '').toUpperCase())
          : []
        const isKesiswaanDiv = orgPositions.includes('KESISWAAN') || orgPositions.includes('KURIKULUM')

        if (!isKesiswaanDiv) {
          const access = userId ? await resolveUserEskulAccess(tenantId, userId) : null
          const hasAccess = Boolean(access && access.allEskulIds.includes(id))

          if (!hasAccess) {
            const err: any = new Error(
              `Akses ditolak: Anda tidak terdaftar sebagai Pembina atau Pelatih pada ekstrakurikuler ${item.nama}.`
            )
            err.statusCode = 403
            throw err
          }
        }
      }
    }

    return item
  }

  /**
   * Unggah / Hapus Logo Resmi Organisasi atau Ekstrakurikuler (SSOT pada JenisKegiatanMaster.logo_url).
   * Diizinkan bagi Admin/Kesiswaan/Waka serta Pembina/Pelatih pada ekstrakurikuler terkait.
   */
  async updateLogo(
    id: string,
    tenantId: string,
    logoData: string | null,
    currentUser?: any
  ): Promise<JenisKegiatanMasterResponse> {
    await this.assertCanManageEskul(id, tenantId, currentUser)

    let finalLogoUrl: string | null = null

    if (logoData !== null) {
      if (logoData.startsWith('data:image/')) {
        const commaIdx = logoData.indexOf(',')
        if (commaIdx === -1) {
          throw new Error('Format data gambar logo tidak valid')
        }
        const header = logoData.substring(0, commaIdx)
        const base64Body = logoData.substring(commaIdx + 1)
        const mimeMatch = header.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64$/i)
        const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : ''

        const allowedMimes: Record<string, string> = {
          'image/png': 'png',
          'image/jpeg': 'jpg',
          'image/jpg': 'jpg',
          'image/webp': 'webp',
        }
        const ext = allowedMimes[mimeType]
        if (!ext) {
          throw new Error('Format logo harus berupa PNG, JPG, atau WebP')
        }

        const buffer = Buffer.from(base64Body, 'base64')
        if (buffer.length > 2 * 1024 * 1024) {
          throw new Error('Ukuran file logo maksimal 2 MB')
        }

        const fileName = `${id.slice(0, 8)}_${Date.now()}.${ext}`
        const storageKey = `uploads/tenants/${tenantId}/eskul-logos/${fileName}`
        await storageService.uploadBuffer(storageKey, buffer, { contentType: mimeType })
        finalLogoUrl = `/api/${storageKey}`
      } else if (logoData.startsWith('/api/uploads/') || logoData.startsWith('https://')) {
        finalLogoUrl = logoData
      } else {
        throw new Error('Format logo tidak didukung')
      }
    }

    const updated = await prisma.jenisKegiatanMaster.update({
      where: { id },
      data: { logo_url: finalLogoUrl },
      include: { Jurusan: { select: { id: true, nama: true, kode: true, singkatan: true } } },
    })

    await Promise.all([
      cacheInvalidationService.invalidateAttendanceCache(tenantId).catch(() => {}),
      cacheService.delete(`pub:calendar_ekskul:v2:${tenantId}`).catch(() => {}),
      cacheService.deletePattern(`public-portal:${tenantId}:eskul:*`).catch(() => {}),
    ])
    clearDashboardActionHubCache(tenantId)

    return updated as JenisKegiatanMasterResponse
  }

  /**
   * Simpan Struktur Organisasi Kepengurusan Siswa terisolasi untuk 1 Ekstrakurikuler.
   */
  async updateStrukturOrganisasi(
    id: string,
    tenantId: string,
    positions: any[],
    currentUser?: any,
    tahunPelajaranId?: string
  ) {
    const item = await this.assertCanManageEskul(id, tenantId, currentUser)
    const existingRow = await prisma.jenisKegiatanMaster.findFirst({
      where: { id, tenant_id: tenantId },
      select: { struktur_organisasi_json: true },
    })

    let targetTpId = tahunPelajaranId || null
    if (!targetTpId) {
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: tenantId, is_active: true },
        select: { id: true },
      })
      targetTpId = activeTp?.id || null
    }

    const nowIso = new Date().toISOString()
    const updatedBy = currentUser?.id || currentUser?.userId || null
    const prevRaw = ((existingRow?.struktur_organisasi_json as any) || {}) as Record<string, any>
    const prevByTp = prevRaw.by_tp && typeof prevRaw.by_tp === 'object' ? { ...prevRaw.by_tp } : {}

    if (targetTpId) {
      prevByTp[targetTpId] = {
        positions,
        updated_at: nowIso,
        updated_by_user_id: updatedBy,
      }
    }

    const payload = {
      ...prevRaw,
      by_tp: prevByTp,
      positions,
      updated_at: nowIso,
      updated_by_user_id: updatedBy,
    }

    await prisma.jenisKegiatanMaster.update({
      where: { id },
      data: {
        struktur_organisasi_json: payload as any,
      },
    })

    // Sinkronkan Pelatih Guru Internal ke OrganizationalAssignment (PEMBINA_ESKUL • flag PELATIH_ESKUL)
    // serta invalidasi cache konteks organisasi guru terkait.
    try {
      const pelatihPos = positions.find((p: any) => p?.category === 'PELATIH' || p?.roleCode === 'PELATIH')
      const resolvedPelatihGurus: Array<{ id: string; user_id: string }> = []

      if (pelatihPos) {
        const explicitGuruIds = Array.isArray(pelatihPos.assignedGuruIds)
          ? pelatihPos.assignedGuruIds.filter((gid: unknown): gid is string => typeof gid === 'string' && Boolean(gid.trim()))
          : []
        const rawNames = Array.isArray(pelatihPos.assignedStudentNames)
          ? pelatihPos.assignedStudentNames
              .map((n: unknown) => String(n || '').replace(/\s+/g, ' ').trim())
              .filter(Boolean)
          : []

        const allTenantGurus = await prisma.guru.findMany({
          where: { tenant_id: tenantId, User: { status: 'AKTIF' } },
          select: { id: true, user_id: true, nama_guru: true },
        })

        const matchedSet = new Set<string>()
        for (const gid of explicitGuruIds) {
          const found = allTenantGurus.find((g) => g.id === gid)
          if (found?.user_id && !matchedSet.has(found.id)) {
            matchedSet.add(found.id)
            resolvedPelatihGurus.push({ id: found.id, user_id: String(found.user_id) })
          }
        }
        for (const rawName of rawNames) {
          const lower = rawName.toLowerCase()
          const found = allTenantGurus.find(
            (g) => g.nama_guru.replace(/\s+/g, ' ').trim().toLowerCase() === lower
          )
          if (found?.user_id && !matchedSet.has(found.id)) {
            matchedSet.add(found.id)
            resolvedPelatihGurus.push({ id: found.id, user_id: String(found.user_id) })
          }
        }
      }

      const pembinaPos = await prisma.organizationalPosition.findFirst({
        where: { tenant_id: tenantId, code: 'PEMBINA_ESKUL' },
        select: { id: true },
      })

      const affectedUserIds = new Set<string>(resolvedPelatihGurus.map((g) => g.user_id))

      if (pembinaPos) {
        const currentCoachUserIds = new Set(resolvedPelatihGurus.map((g) => g.user_id))

        // Nonaktifkan assignment PELATIH_ESKUL lama yang sudah dilepas dari posisi Pelatih
        const existingCoachAssigns = await prisma.organizationalAssignment.findMany({
          where: {
            tenant_id: tenantId,
            position_id: pembinaPos.id,
            jenis_kegiatan_id: id,
            assignment_flag: 'PELATIH_ESKUL',
            is_active: true,
          },
          select: { id: true, user_id: true },
        })

        const removedCoachAssignIds: string[] = []
        for (const a of existingCoachAssigns) {
          const uid = String(a.user_id)
          affectedUserIds.add(uid)
          if (!currentCoachUserIds.has(uid)) {
            removedCoachAssignIds.push(a.id)
          }
        }

        if (removedCoachAssignIds.length > 0) {
          await prisma.organizationalAssignment.updateMany({
            where: { id: { in: removedCoachAssignIds } },
            data: { is_active: false, end_date: new Date(), updated_at: new Date() },
          })
        }

        // Upsert PELATIH_ESKUL untuk guru internal yang belum menjadi Pembina resmi di eskul ini
        const coachTitle = String(pelatihPos?.roleTitle || 'Pelatih Ekstrakurikuler').trim() || 'Pelatih Ekstrakurikuler'
        for (const g of resolvedPelatihGurus) {
          const existingAssign = await prisma.organizationalAssignment.findUnique({
            where: {
              user_id_position_id_jenis_kegiatan_id: {
                user_id: g.user_id,
                position_id: pembinaPos.id,
                jenis_kegiatan_id: id,
              },
            },
            select: { id: true, is_active: true, assignment_flag: true },
          })

          if (!existingAssign) {
            await prisma.organizationalAssignment.create({
              data: {
                tenant_id: tenantId,
                position_id: pembinaPos.id,
                user_id: g.user_id,
                jenis_kegiatan_id: id,
                ...(targetTpId ? { tahun_pelajaran_id: targetTpId } : {}),
                is_active: true,
                is_leader: false,
                assignment_flag: 'PELATIH_ESKUL',
                custom_title: coachTitle,
                start_date: new Date(),
              },
            })
          } else if (!existingAssign.is_active || existingAssign.assignment_flag === 'PELATIH_ESKUL') {
            await prisma.organizationalAssignment.update({
              where: { id: existingAssign.id },
              data: {
                is_active: true,
                end_date: null,
                ...(targetTpId ? { tahun_pelajaran_id: targetTpId } : {}),
                assignment_flag: 'PELATIH_ESKUL',
                custom_title: coachTitle,
                updated_at: new Date(),
              },
            })
          }
        }
      }

      const oldPositions = Array.isArray(prevRaw.positions) ? prevRaw.positions : []
      const tpOldPositions = targetTpId && Array.isArray(prevByTp[targetTpId]?.positions)
        ? prevByTp[targetTpId].positions
        : []
      const extraGuruIds = Array.from(
        new Set([
          ...extractPelatihGuruIds(oldPositions),
          ...extractPelatihGuruIds(tpOldPositions),
          ...extractPelatihGuruIds(positions),
        ])
      )
      if (extraGuruIds.length > 0) {
        const gurus = await prisma.guru.findMany({
          where: { id: { in: extraGuruIds }, tenant_id: tenantId },
          select: { user_id: true },
        })
        gurus.forEach((g) => {
          if (g.user_id) affectedUserIds.add(String(g.user_id))
        })
      }

      const userIdList = Array.from(affectedUserIds)
      if (userIdList.length > 0) {
        await Promise.all(userIdList.map((uid) => organizationalContextCache.invalidateUser(uid)))
      }
      await cacheInvalidationService.invalidateStrukturTree(tenantId, userIdList)
    } catch {
      // Cache & assignment sync non-blocking
    }

    return {
      jenis_kegiatan_id: item.id,
      nama: item.nama,
      tahun_pelajaran_id: targetTpId,
      positions,
      updated_at: nowIso,
    }
  }

  // ==========================================
  // JURNAL LATIHAN & DOKUMENTASI ESKUL (PER ESKUL)
  // ==========================================

  async listJurnal(jenisKegiatanId: string, tenantId: string, filters?: { tahun_pelajaran_id?: string; semester_id?: string }) {
    return prisma.eskulJurnalKegiatan.findMany({
      where: {
        tenant_id: tenantId,
        jenis_kegiatan_id: jenisKegiatanId,
        ...(filters?.tahun_pelajaran_id ? { tahun_pelajaran_id: filters.tahun_pelajaran_id } : {}),
        ...(filters?.semester_id ? { semester_id: filters.semester_id } : {}),
      },
      orderBy: [{ tanggal: 'desc' }, { created_at: 'desc' }],
    })
  }

  async createJurnal(jenisKegiatanId: string, tenantId: string, input: any, currentUser?: any) {
    await this.assertCanManageEskul(jenisKegiatanId, tenantId, currentUser)
    const creatorName =
      currentUser?.guru_profile?.nama_guru ||
      currentUser?.full_name ||
      currentUser?.name ||
      'Pembina Eskul'
    return prisma.eskulJurnalKegiatan.create({
      data: {
        tenant_id: tenantId,
        jenis_kegiatan_id: jenisKegiatanId,
        tahun_pelajaran_id: input.tahun_pelajaran_id || null,
        semester_id: input.semester_id || null,
        tanggal: new Date(input.tanggal),
        materi: input.materi.trim(),
        ringkasan: input.ringkasan || null,
        catatan_evaluasi: input.catatan_evaluasi || null,
        lokasi: input.lokasi || null,
        jumlah_hadir: Number(input.jumlah_hadir) || 0,
        foto_urls: Array.isArray(input.foto_urls) ? input.foto_urls : [],
        created_by_user_id: currentUser?.id || currentUser?.userId || null,
        created_by_nama: creatorName,
      },
    })
  }

  async updateJurnal(jenisKegiatanId: string, jurnalId: string, tenantId: string, input: any, currentUser?: any) {
    await this.assertCanManageEskul(jenisKegiatanId, tenantId, currentUser)
    const existing = await prisma.eskulJurnalKegiatan.findFirst({
      where: { id: jurnalId, tenant_id: tenantId, jenis_kegiatan_id: jenisKegiatanId },
    })
    if (!existing) {
      const err: any = new Error('Jurnal kegiatan tidak ditemukan')
      err.statusCode = 404
      throw err
    }
    return prisma.eskulJurnalKegiatan.update({
      where: { id: jurnalId },
      data: {
        ...(input.tanggal ? { tanggal: new Date(input.tanggal) } : {}),
        ...(input.materi ? { materi: input.materi.trim() } : {}),
        ...(input.ringkasan !== undefined ? { ringkasan: input.ringkasan } : {}),
        ...(input.catatan_evaluasi !== undefined ? { catatan_evaluasi: input.catatan_evaluasi } : {}),
        ...(input.lokasi !== undefined ? { lokasi: input.lokasi } : {}),
        ...(input.jumlah_hadir !== undefined ? { jumlah_hadir: Number(input.jumlah_hadir) || 0 } : {}),
        ...(input.foto_urls !== undefined ? { foto_urls: Array.isArray(input.foto_urls) ? input.foto_urls : [] } : {}),
      },
    })
  }

  async deleteJurnal(jenisKegiatanId: string, jurnalId: string, tenantId: string, currentUser?: any) {
    await this.assertCanManageEskul(jenisKegiatanId, tenantId, currentUser)
    const existing = await prisma.eskulJurnalKegiatan.findFirst({
      where: { id: jurnalId, tenant_id: tenantId, jenis_kegiatan_id: jenisKegiatanId },
    })
    if (!existing) {
      const err: any = new Error('Jurnal kegiatan tidak ditemukan')
      err.statusCode = 404
      throw err
    }
    await prisma.eskulJurnalKegiatan.delete({ where: { id: jurnalId } })
  }

  // ==========================================
  // PROGRAM KERJA & AGENDA EVENT ESKUL (PER ESKUL)
  // ==========================================

  async listProker(jenisKegiatanId: string, tenantId: string, filters?: { tahun_pelajaran_id?: string; semester_id?: string }) {
    return prisma.eskulProgramKerja.findMany({
      where: {
        tenant_id: tenantId,
        jenis_kegiatan_id: jenisKegiatanId,
        ...(filters?.tahun_pelajaran_id ? { tahun_pelajaran_id: filters.tahun_pelajaran_id } : {}),
        ...(filters?.semester_id ? { semester_id: filters.semester_id } : {}),
      },
      orderBy: [{ tanggal_mulai: 'asc' }, { created_at: 'desc' }],
    })
  }

  async createProker(jenisKegiatanId: string, tenantId: string, input: any, currentUser?: any) {
    await this.assertCanManageEskul(jenisKegiatanId, tenantId, currentUser)
    const creatorName =
      currentUser?.guru_profile?.nama_guru ||
      currentUser?.full_name ||
      currentUser?.name ||
      'Pembina Eskul'
    return prisma.eskulProgramKerja.create({
      data: {
        tenant_id: tenantId,
        jenis_kegiatan_id: jenisKegiatanId,
        tahun_pelajaran_id: input.tahun_pelajaran_id || null,
        semester_id: input.semester_id || null,
        judul: input.judul.trim(),
        kategori: input.kategori || 'LATIHAN_RUTIN',
        deskripsi: input.deskripsi || null,
        tanggal_mulai: new Date(input.tanggal_mulai),
        tanggal_selesai: input.tanggal_selesai ? new Date(input.tanggal_selesai) : null,
        lokasi: input.lokasi || null,
        penanggung_jawab: input.penanggung_jawab || null,
        estimasi_biaya: Number(input.estimasi_biaya) || 0,
        status: input.status || 'RENCANA',
        foto_url: input.foto_url || null,
        tampil_di_siswa: input.tampil_di_siswa !== false,
        created_by_user_id: currentUser?.id || currentUser?.userId || null,
        created_by_nama: creatorName,
      },
    })
  }

  async updateProker(jenisKegiatanId: string, prokerId: string, tenantId: string, input: any, currentUser?: any) {
    await this.assertCanManageEskul(jenisKegiatanId, tenantId, currentUser)
    const existing = await prisma.eskulProgramKerja.findFirst({
      where: { id: prokerId, tenant_id: tenantId, jenis_kegiatan_id: jenisKegiatanId },
    })
    if (!existing) {
      const err: any = new Error('Program kerja tidak ditemukan')
      err.statusCode = 404
      throw err
    }
    return prisma.eskulProgramKerja.update({
      where: { id: prokerId },
      data: {
        ...(input.judul ? { judul: input.judul.trim() } : {}),
        ...(input.kategori ? { kategori: input.kategori } : {}),
        ...(input.deskripsi !== undefined ? { deskripsi: input.deskripsi } : {}),
        ...(input.tanggal_mulai ? { tanggal_mulai: new Date(input.tanggal_mulai) } : {}),
        ...(input.tanggal_selesai !== undefined ? { tanggal_selesai: input.tanggal_selesai ? new Date(input.tanggal_selesai) : null } : {}),
        ...(input.lokasi !== undefined ? { lokasi: input.lokasi } : {}),
        ...(input.penanggung_jawab !== undefined ? { penanggung_jawab: input.penanggung_jawab } : {}),
        ...(input.estimasi_biaya !== undefined ? { estimasi_biaya: Number(input.estimasi_biaya) || 0 } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.foto_url !== undefined ? { foto_url: input.foto_url } : {}),
        ...(input.tampil_di_siswa !== undefined ? { tampil_di_siswa: Boolean(input.tampil_di_siswa) } : {}),
      },
    })
  }

  async deleteProker(jenisKegiatanId: string, prokerId: string, tenantId: string, currentUser?: any) {
    await this.assertCanManageEskul(jenisKegiatanId, tenantId, currentUser)
    const existing = await prisma.eskulProgramKerja.findFirst({
      where: { id: prokerId, tenant_id: tenantId, jenis_kegiatan_id: jenisKegiatanId },
    })
    if (!existing) {
      const err: any = new Error('Program kerja tidak ditemukan')
      err.statusCode = 404
      throw err
    }
    await prisma.eskulProgramKerja.delete({ where: { id: prokerId } })
  }

  /**
   * Mengunci / membuka registrasi mandiri siswa pada ekstrakurikuler tertentu (Hak Pembina Eskul / Admin / Kesiswaan)
   */
  async setRegistrationLock(id: string, tenantId: string, isLocked: boolean, currentUser?: any) {
    await this.assertCanManageEskul(id, tenantId, currentUser)
    const updated = await prisma.jenisKegiatanMaster.update({
      where: { id },
      data: { is_registration_locked: Boolean(isLocked) },
    })
    await cacheInvalidationService.invalidateAcademicCache(tenantId)
    return updated
  }
}
