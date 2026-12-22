import { prisma } from '@/utils/prisma';
import {
  prokerDivisiService,
  type ProkerActorContext,
  type ProkerDivisionCode,
} from '../services/proker-divisi.service';

function mapPositionCodeToProkerDivision(code: string): ProkerDivisionCode | null {
  const c = code.toUpperCase();
  if (c === 'KEPALA_SEKOLAH') return 'KEPSEK';
  if (c.includes('BKK')) return 'BKK';
  if (c.includes('BENDAHARA') || c === 'TU_KEUANGAN') return 'BENDAHARA';
  if (c.includes('TOOLMAN') || c.includes('BENGKEL') || c.includes('LAB')) return 'TOOLMAN';
  if (c.includes('WALI_KELAS') || c.includes('WALAS')) return 'WALIKELAS';
  if (c.includes('KOPERASI')) return 'KOPERASI';
  if (c.includes('TARUNA')) return 'KETARUNAAN';
  if (c.includes('EKOLOGI') || c.includes('ADIWIYATA')) return 'EKOLOGI';
  if (c.includes('DHUHA') || c.includes('ROHIS') || c.includes('KEAGAMAAN')) return 'DHUHA';
  if (c.includes('KURIKULUM')) return 'KURIKULUM';
  if (c.includes('KESISWAAN') || c.includes('OSIS') || c.includes('ESKUL') || c.includes('EKSKUL')) {
    return 'KESISWAAN';
  }
  if (c.includes('HUBIN') || c.includes('PKL')) return 'HUBIN';
  if (c.includes('SARPRAS')) return 'SARPRAS';
  if (c.includes('BK') || c.includes('KONSEL')) return 'BPBK';
  if (c.includes('KAPROG') || c.includes('KAJUR')) return 'KAPROG';
  if (c.startsWith('TU_')) return 'TU';
  return null;
}

export class ProkerDivisiController {
  private async resolveActor(request: any, tenantId: string): Promise<ProkerActorContext> {
    const user = request.user || {};
    const userId: string | null = user.id || user.userId || null;
    const fullName: string | null = user.full_name || user.fullName || user.username || null;

    const rawRole =
      user.roleName ||
      user.role_name ||
      user.Role?.name ||
      (typeof user.role === 'string' ? user.role : user.role?.name);
    let roleUpper = String(rawRole || '').trim().toUpperCase();

    if (!roleUpper && userId) {
      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: userId },
          include: { Role: { select: { name: true } } },
        });
        roleUpper = String((dbUser as any)?.Role?.name || '').trim().toUpperCase();
      } catch {
        // ignore
      }
    }

    if (
      roleUpper === 'SUPERADMIN' ||
      roleUpper === 'SUPER_ADMIN' ||
      roleUpper === 'ADMIN' ||
      roleUpper === 'ADMIN_SEKOLAH'
    ) {
      return { userId, fullName, canApprove: true, allowedDivisions: 'ALL' };
    }

    const divisions = new Set<ProkerDivisionCode>();
    let canApprove = false;

    if (userId) {
      try {
        const assignments = await prisma.organizationalAssignment.findMany({
          where: { tenant_id: tenantId, user_id: userId, is_active: true },
          include: { Position: { select: { code: true } } },
        });
        for (const asg of assignments) {
          const code = String(asg.Position?.code || '').toUpperCase();
          if (!code) continue;
          if (code === 'KEPALA_SEKOLAH') canApprove = true;
          const div = mapPositionCodeToProkerDivision(code);
          if (div) divisions.add(div);
        }
      } catch {
        // ignore
      }
    }

    if (canApprove || roleUpper.includes('KEPSEK')) {
      return { userId, fullName, canApprove: true, allowedDivisions: 'ALL' };
    }

    if (divisions.size === 0 && roleUpper.includes('TU')) {
      divisions.add('TU');
    }

    return {
      userId,
      fullName,
      canApprove: false,
      allowedDivisions: divisions.size > 0 ? Array.from(divisions) : ['KURIKULUM'],
    };
  }

  public async getList(request: any, reply: any) {
    const tenantId = request.tenantId || request.user?.tenant_id;
    if (!tenantId) return reply.status(400).send({ success: false, message: 'Tenant ID tidak ditemukan' });

    const actor = await this.resolveActor(request, tenantId);
    const q = request.query || {};
    const result = await prokerDivisiService.getList(
      tenantId,
      {
        division_code: q.division_code,
        tahun_pelajaran_id: q.tahun_pelajaran_id,
        semester: q.semester,
        approval_status: q.approval_status,
        status_pelaksanaan: q.status_pelaksanaan,
        unit_id: q.unit_id,
        search: q.search,
      },
      actor
    );

    return reply.send({
      success: true,
      ...result,
      actor: {
        can_approve: actor.canApprove,
        allowed_divisions: actor.allowedDivisions,
      },
    });
  }

  public async create(request: any, reply: any) {
    const tenantId = request.tenantId || request.user?.tenant_id;
    if (!tenantId) return reply.status(400).send({ success: false, message: 'Tenant ID tidak ditemukan' });

    const actor = await this.resolveActor(request, tenantId);
    try {
      const data = await prokerDivisiService.create(tenantId, request.body || {}, actor);
      return reply.status(201).send({
        success: true,
        data,
        message:
          data.approval_status === 'APPROVED'
            ? 'Program kerja berhasil disahkan'
            : data.approval_status === 'PENDING_APPROVAL'
            ? 'Program kerja berhasil diajukan ke Kepala Sekolah'
            : 'Draft program kerja berhasil disimpan',
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal menyimpan program kerja' });
    }
  }

  public async createBatch(request: any, reply: any) {
    const tenantId = request.tenantId || request.user?.tenant_id;
    if (!tenantId) return reply.status(400).send({ success: false, message: 'Tenant ID tidak ditemukan' });

    const actor = await this.resolveActor(request, tenantId);
    const items = Array.isArray(request.body?.items) ? request.body.items : [];
    try {
      const result = await prokerDivisiService.createBatch(tenantId, items, actor);
      return reply.status(201).send({
        success: true,
        data: result,
        message:
          result.inserted_count > 0
            ? `${result.inserted_count} program kerja dari preset berhasil ditambahkan ke Draft`
            : 'Semua preset yang dipilih sudah ada pada daftar program kerja',
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal menambahkan preset' });
    }
  }

  public async update(request: any, reply: any) {
    const tenantId = request.tenantId || request.user?.tenant_id;
    if (!tenantId) return reply.status(400).send({ success: false, message: 'Tenant ID tidak ditemukan' });

    const actor = await this.resolveActor(request, tenantId);
    try {
      const data = await prokerDivisiService.update(tenantId, request.params?.id, request.body || {}, actor);
      return reply.send({ success: true, data, message: 'Program kerja berhasil diperbarui' });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal memperbarui program kerja' });
    }
  }

  public async submit(request: any, reply: any) {
    const tenantId = request.tenantId || request.user?.tenant_id;
    if (!tenantId) return reply.status(400).send({ success: false, message: 'Tenant ID tidak ditemukan' });

    const actor = await this.resolveActor(request, tenantId);
    try {
      const data = await prokerDivisiService.submitForApproval(tenantId, request.params?.id, actor);
      return reply.send({
        success: true,
        data,
        message: 'Program kerja berhasil diajukan ke Kepala Sekolah untuk pengesahan (ACC)',
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal mengajukan program kerja' });
    }
  }

  public async review(request: any, reply: any) {
    const tenantId = request.tenantId || request.user?.tenant_id;
    if (!tenantId) return reply.status(400).send({ success: false, message: 'Tenant ID tidak ditemukan' });

    const body = request.body || {};
    const action = String(body.action || '').toUpperCase();
    if (action !== 'APPROVE' && action !== 'REJECT') {
      return reply.status(400).send({ success: false, message: 'Aksi review harus APPROVE atau REJECT' });
    }

    const actor = await this.resolveActor(request, tenantId);
    try {
      const data = await prokerDivisiService.review(
        tenantId,
        request.params?.id,
        action as 'APPROVE' | 'REJECT',
        body.rejection_note,
        actor
      );
      return reply.send({
        success: true,
        data,
        message:
          action === 'APPROVE'
            ? 'Program kerja berhasil disahkan (ACC) Kepala Sekolah'
            : 'Program kerja dikembalikan ke divisi untuk revisi',
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal memproses pengesahan' });
    }
  }

  public async remove(request: any, reply: any) {
    const tenantId = request.tenantId || request.user?.tenant_id;
    if (!tenantId) return reply.status(400).send({ success: false, message: 'Tenant ID tidak ditemukan' });

    const actor = await this.resolveActor(request, tenantId);
    try {
      await prokerDivisiService.remove(tenantId, request.params?.id, actor);
      return reply.send({ success: true, message: 'Program kerja berhasil dihapus' });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({ success: false, message: err?.message || 'Gagal menghapus program kerja' });
    }
  }
}

export const prokerDivisiController = new ProkerDivisiController();
