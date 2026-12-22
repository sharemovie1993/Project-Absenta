import { prisma } from '@/utils/prisma';
import { cacheService } from '@/utils/cache.service';
import { waGatewayService } from '@/services/wa-gateway.service';

const PPID_PUBLIC_CACHE_TTL = 300; // 5 menit

async function resolvePublicTenantId(request: any): Promise<string | null> {
  const { tenantSlug } = request.params || {};
  if (tenantSlug) {
    const t = await prisma.tenant.findFirst({
      where: { OR: [{ subdomain: String(tenantSlug) }, { id: String(tenantSlug) }] },
      select: { id: true },
    });
    if (t?.id) return t.id;
  }

  const headerTenantId = request.headers?.['x-tenant-id'];
  if (headerTenantId) return String(headerTenantId);

  const host = String(request.headers?.['x-forwarded-host'] || request.headers?.host || '').split(':')[0];
  if (host && host.includes('.')) {
    const sub = host.split('.')[0];
    if (sub && sub !== 'api' && sub !== 'www' && sub !== 'localhost') {
      const t = await prisma.tenant.findFirst({
        where: { OR: [{ subdomain: sub }, { custom_domain: host }] },
        select: { id: true },
      });
      if (t?.id) return t.id;
    }
  }

  const firstTenant = await prisma.tenant.findFirst({ select: { id: true } });
  return firstTenant?.id || null;
}

export async function ppidPublicRoutes(fastify: any) {
  const publicConfig = {
    skipAuth: true,
    public: true,
    rateLimit: {
      max: 120,
      timeWindow: '1 minute',
    },
  };

  // ── 1. OVERVIEW PUBLIK (PROFIL + DOKUMEN DIP TERKLASIFIKASI) ───────────────
  const handleGetOverview = async (request: any, reply: any) => {
    try {
      const tenantId = await resolvePublicTenantId(request);
      if (!tenantId) {
        reply.status(404);
        return { success: false, message: 'Sekolah tidak ditemukan.' };
      }

      const cacheKey = `ppid:public:overview:${tenantId}`;
      try {
        const cached = await cacheService.get<any>(cacheKey);
        if (cached) return cached;
      } catch {
        // Lanjutkan ke query database
      }

      const [profile, sekolah, documents] = await Promise.all([
        prisma.ppidProfile.findUnique({ where: { tenant_id: tenantId } }),
        prisma.sekolah.findFirst({
          where: { tenant_id: tenantId },
          select: { nama: true, kepala_sekolah: true, alamat: true, email: true },
        }),
        prisma.ppidDocument.findMany({
          where: {
            tenant_id: tenantId,
            is_published: true,
            workflow_status: 'DISETUJUI',
            klasifikasi: { not: 'DIKECUALIKAN' },
          },
          orderBy: [{ tahun: 'desc' }, { created_at: 'desc' }],
        }),
      ]);

      const payload = {
        success: true,
        data: {
          profile: profile || {
            atasan_ppid_nama: sekolah?.kepala_sekolah || 'Kepala Sekolah',
            ketua_ppid_jabatan: 'Ketua PPID / Waka Hubin & TU',
            alamat_layanan: sekolah?.alamat || '',
            jam_layanan: 'Senin - Jumat, 08.00 - 15.00 WIB',
            email_ppid: sekolah?.email || '',
            no_wa_ppid: '',
            maklumat_pelayanan:
              'Kami berkomitmen memberikan pelayanan informasi publik yang transparan, akurat, dan tepat waktu sesuai UU No. 14 Tahun 2008.',
          },
          documents,
        },
      };

      try {
        await cacheService.set(cacheKey, payload, PPID_PUBLIC_CACHE_TTL);
      } catch {
        // Abaikan kegagalan penulisan cache
      }
      return payload;
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: err.message || 'Gagal memuat informasi PPID publik.' };
    }
  };

  fastify.get('/overview', { config: publicConfig }, handleGetOverview);
  fastify.get('/:tenantSlug/overview', { config: publicConfig }, handleGetOverview);

  // ── 2. CATAT UNDUHAN DOKUMEN DIP ───────────────────────────────────────────
  const handleDownloadCount = async (request: any, reply: any) => {
    try {
      const { docId } = request.params || {};
      if (!docId) {
        reply.status(400);
        return { success: false };
      }
      await prisma.ppidDocument.updateMany({
        where: { id: String(docId), is_published: true },
        data: { download_count: { increment: 1 } },
      });
      return { success: true };
    } catch {
      return { success: false };
    }
  };

  fastify.post('/documents/:docId/download', { config: publicConfig }, handleDownloadCount);
  fastify.post('/:tenantSlug/documents/:docId/download', { config: publicConfig }, handleDownloadCount);

  // ── 3. AJUKAN PERMOHONAN INFORMASI PUBLIK ──────────────────────────────────
  const handleSubmitRequest = async (request: any, reply: any) => {
    try {
      const tenantId = await resolvePublicTenantId(request);
      if (!tenantId) {
        reply.status(404);
        return { success: false, message: 'Sekolah tidak ditemukan.' };
      }

      const body = request.body || {};
      if (!body.nama_pemohon || !body.no_hp || !body.rincian_informasi || !body.tujuan_penggunaan) {
        reply.status(400);
        return { success: false, message: 'Nama pemohon, nomor HP/WA, rincian informasi, dan tujuan penggunaan wajib diisi.' };
      }

      const year = new Date().getFullYear();
      const randomCode = Math.floor(1000 + Math.random() * 9000);
      const nomorRegistrasi = `REG-PPID-${year}-${randomCode}`;
      const slaDeadline = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // ~10 hari kerja

      const created = await prisma.ppidRequest.create({
        data: {
          tenant_id: tenantId,
          nomor_registrasi: nomorRegistrasi,
          nama_pemohon: String(body.nama_pemohon).trim(),
          nik_identitas: body.nik_identitas ? String(body.nik_identitas).trim() : null,
          no_hp: String(body.no_hp).trim(),
          email: body.email ? String(body.email).trim() : null,
          instansi_pemohon: body.instansi_pemohon ? String(body.instansi_pemohon).trim() : null,
          rincian_informasi: String(body.rincian_informasi).trim(),
          tujuan_penggunaan: String(body.tujuan_penggunaan).trim(),
          cara_memperoleh: String(body.cara_memperoleh || 'SOFTCOPY'),
          status: 'MENUNGGU',
          sla_deadline: slaDeadline,
        },
      });

      // Kirim WA konfirmasi nomor registrasi ke pemohon
      setImmediate(async () => {
        try {
          const sekolah = await prisma.sekolah.findFirst({
            where: { tenant_id: tenantId },
            select: { nama: true },
          });
          const schoolName = sekolah?.nama || 'Sekolah';
          const deadlineText = slaDeadline.toLocaleDateString('id-ID', { dateStyle: 'long' });
          const msg = [
            `✅ *BUKTI REGISTRASI PERMOHONAN INFORMASI PPID — ${schoolName}*`,
            ``,
            `Yth. *${created.nama_pemohon}*,`,
            `Permohonan informasi publik Anda telah kami terima dan tercatat di sistem PPID.`,
            ``,
            `🎫 *No. Registrasi:* ${created.nomor_registrasi}`,
            `📌 *Status:* MENUNGGU VERIFIKASI`,
            `⏳ *Estimasi Batas SLA (10 Hari Kerja):* ${deadlineText}`,
            ``,
            `Simpan nomor registrasi di atas untuk melacak status permohonan melalui Portal Sekolah.`,
            `_Terima kasih — PPID ${schoolName}._`,
          ].join('\n');
          await waGatewayService.sendMessageSoft(tenantId, created.no_hp, msg);
        } catch {
          // Non-blocking
        }
      });

      return {
        success: true,
        message: 'Permohonan informasi publik berhasil dikirim.',
        data: {
          nomor_registrasi: created.nomor_registrasi,
          status: created.status,
          sla_deadline: created.sla_deadline,
        },
      };
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: err.message || 'Gagal mengirim permohonan PPID.' };
    }
  };

  fastify.post('/requests', { config: publicConfig }, handleSubmitRequest);
  fastify.post('/:tenantSlug/requests', { config: publicConfig }, handleSubmitRequest);

  // ── 4. LACAK STATUS TIKET PERMOHONAN ───────────────────────────────────────
  const handleTrackRequest = async (request: any, reply: any) => {
    try {
      const tenantId = await resolvePublicTenantId(request);
      const { regNo } = request.params || {};
      if (!tenantId || !regNo) {
        reply.status(400);
        return { success: false, message: 'Nomor registrasi tidak valid.' };
      }

      const item = await prisma.ppidRequest.findFirst({
        where: {
          tenant_id: tenantId,
          nomor_registrasi: String(regNo).trim().toUpperCase(),
        },
        select: {
          nomor_registrasi: true,
          nama_pemohon: true,
          rincian_informasi: true,
          status: true,
          tanggapan_admin: true,
          dokumen_balasan_url: true,
          alasan_keberatan: true,
          tanggapan_atasan: true,
          sla_deadline: true,
          created_at: true,
          handled_at: true,
        },
      });

      if (!item) {
        reply.status(404);
        return { success: false, message: 'Nomor registrasi PPID tidak ditemukan.' };
      }

      return { success: true, data: item };
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: err.message || 'Gagal melacak tiket PPID.' };
    }
  };

  fastify.get('/requests/track/:regNo', { config: publicConfig }, handleTrackRequest);
  fastify.get('/:tenantSlug/requests/track/:regNo', { config: publicConfig }, handleTrackRequest);

  // ── 5. AJUKAN KEBERATAN KE ATASAN PPID ─────────────────────────────────────
  const handleSubmitObjection = async (request: any, reply: any) => {
    try {
      const tenantId = await resolvePublicTenantId(request);
      const { regNo } = request.params || {};
      const { alasan_keberatan } = request.body || {};

      if (!tenantId || !regNo || !alasan_keberatan) {
        reply.status(400);
        return { success: false, message: 'Nomor registrasi dan alasan keberatan wajib diisi.' };
      }

      const existing = await prisma.ppidRequest.findFirst({
        where: { tenant_id: tenantId, nomor_registrasi: String(regNo).trim().toUpperCase() },
      });
      if (!existing) {
        reply.status(404);
        return { success: false, message: 'Nomor registrasi PPID tidak ditemukan.' };
      }

      const updated = await prisma.ppidRequest.update({
        where: { id: existing.id },
        data: {
          status: 'KEBERATAN',
          alasan_keberatan: String(alasan_keberatan).trim(),
          tanggal_keberatan: new Date(),
        },
      });

      return {
        success: true,
        message: 'Pengajuan keberatan berhasil diteruskan ke Atasan PPID.',
        data: {
          nomor_registrasi: updated.nomor_registrasi,
          status: updated.status,
        },
      };
    } catch (err: any) {
      reply.status(500);
      return { success: false, message: err.message || 'Gagal mengajukan keberatan PPID.' };
    }
  };

  fastify.post('/requests/:regNo/objection', { config: publicConfig }, handleSubmitObjection);
  fastify.post('/:tenantSlug/requests/:regNo/objection', { config: publicConfig }, handleSubmitObjection);
}
