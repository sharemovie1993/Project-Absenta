import { prisma } from '@/utils/prisma';
import { determineDataScope } from '@/middlewares/dataScope';
import { waGatewayService } from '@/services/wa-gateway.service';
import { getRedisConnection } from '@/queue/redis';
import { UploadService } from '@/modules/upload/services/upload.service';

const ppidUploadService = new UploadService();

function getTenantId(request: any): string | undefined {
  return request.tenantId ?? request.user?.tenantId ?? request.user?.tenant_id;
}

async function invalidatePpidPublicCache(tenantId: string) {
  try {
    const redis = getRedisConnection();
    await redis?.del?.(`pub:ppid_docs:${tenantId}`);
  } catch {
    // Non-blocking cache invalidation
  }
}

export async function ppidRoutes(fastify: any) {
  // ── 0. UPLOAD FILE PDF / DOKUMEN KE STORAGE SERVICE ─────────────────────────
  fastify.post('/upload', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const data = await request.file();
        if (!data) {
          reply.status(400);
          return { success: false, message: 'Tidak ada file yang diunggah.' };
        }

        const allowedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
        if (!allowedMimeTypes.includes(data.mimetype)) {
          reply.status(400);
          return { success: false, message: 'Format file tidak didukung. Gunakan PDF, JPG, PNG, atau WEBP.' };
        }

        const saved = await ppidUploadService.saveFile(data, { tenantId });
        return {
          success: true,
          message: 'Dokumen PPID berhasil diunggah ke storage.',
          data: {
            url: saved.url,
            filename: data.filename,
            mimetype: data.mimetype,
            size_bytes: saved.sizeBytes,
          },
        };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal mengunggah file PPID.' };
      }
    },
  });

  // ── 1. PROFIL & MAKLUMAT PPID ──────────────────────────────────────────────
  fastify.get('/profile', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const [profile, sekolah] = await Promise.all([
          prisma.ppidProfile.findUnique({ where: { tenant_id: tenantId } }),
          prisma.sekolah.findFirst({
            where: { tenant_id: tenantId },
            select: { nama: true, kepala_sekolah: true, alamat: true, email: true },
          }),
        ]);

        return {
          success: true,
          data: profile || {
            tenant_id: tenantId,
            atasan_ppid_nama: sekolah?.kepala_sekolah || 'Kepala Sekolah',
            ketua_ppid_jabatan: 'Waka Hubin / Humas & Kepala TU',
            alamat_layanan: sekolah?.alamat || '',
            jam_layanan: 'Senin - Jumat, 08.00 - 15.00 WIB',
            email_ppid: sekolah?.email || '',
            no_wa_ppid: '',
            maklumat_pelayanan:
              'Dengan ini kami menyatakan sanggup menyelenggarakan pelayanan informasi publik sesuai standar pelayanan yang telah ditetapkan dan siap memberikan informasi secara cepat, tepat waktu, dan transparan.',
          },
        };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal memuat profil PPID.' };
      }
    },
  });

  fastify.put('/profile', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const body = request.body || {};
        const data = {
          nomor_sk: body.nomor_sk || null,
          tanggal_sk: body.tanggal_sk ? new Date(body.tanggal_sk) : null,
          atasan_ppid_nama: body.atasan_ppid_nama || null,
          ketua_ppid_nama: body.ketua_ppid_nama || null,
          ketua_ppid_jabatan: body.ketua_ppid_jabatan || null,
          maklumat_pelayanan: body.maklumat_pelayanan || null,
          alamat_layanan: body.alamat_layanan || null,
          jam_layanan: body.jam_layanan || null,
          email_ppid: body.email_ppid || null,
          no_wa_ppid: body.no_wa_ppid || null,
          tata_cara_permohonan: body.tata_cara_permohonan || null,
        };

        const profile = await prisma.ppidProfile.upsert({
          where: { tenant_id: tenantId },
          create: { tenant_id: tenantId, ...data },
          update: data,
        });

        await invalidatePpidPublicCache(tenantId);
        return { success: true, message: 'Profil PPID berhasil diperbarui.', data: profile };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal menyimpan profil PPID.' };
      }
    },
  });

  // ── 2. DAFTAR INFORMASI PUBLIK (DIP) ───────────────────────────────────────
  fastify.get('/documents', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const { klasifikasi, kategori_bidang, tahun, search } = request.query || {};
        const where: any = { tenant_id: tenantId };
        if (klasifikasi && klasifikasi !== 'ALL') where.klasifikasi = String(klasifikasi);
        if (kategori_bidang && kategori_bidang !== 'ALL') where.kategori_bidang = String(kategori_bidang);
        if (tahun && tahun !== 'ALL') where.tahun = Number(tahun);
        if (search) {
          where.OR = [
            { judul: { contains: String(search), mode: 'insensitive' } },
            { nomor_dokumen: { contains: String(search), mode: 'insensitive' } },
            { ringkasan: { contains: String(search), mode: 'insensitive' } },
          ];
        }

        const documents = await prisma.ppidDocument.findMany({
          where,
          orderBy: [{ tahun: 'desc' }, { created_at: 'desc' }],
        });

        return { success: true, data: documents };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal memuat Daftar Informasi Publik.' };
      }
    },
  });

  fastify.post('/documents', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        const userId = request.user?.id;
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const body = request.body || {};
        if (!body.judul || !body.nomor_dokumen) {
          reply.status(400);
          return { success: false, message: 'Nomor dokumen dan judul wajib diisi.' };
        }

        const doc = await prisma.ppidDocument.create({
          data: {
            tenant_id: tenantId,
            nomor_dokumen: String(body.nomor_dokumen).trim(),
            judul: String(body.judul).trim(),
            ringkasan: body.ringkasan ? String(body.ringkasan) : null,
            klasifikasi: String(body.klasifikasi || 'BERKALA'),
            kategori_bidang: String(body.kategori_bidang || 'PROFIL_SEKOLAH'),
            tahun: Number(body.tahun) || new Date().getFullYear(),
            penanggung_jawab: body.penanggung_jawab ? String(body.penanggung_jawab) : null,
            file_url: body.file_url ? String(body.file_url) : null,
            is_published: body.is_published !== undefined ? Boolean(body.is_published) : true,
            created_by: userId || null,
          },
        });

        await invalidatePpidPublicCache(tenantId);
        return { success: true, message: 'Dokumen informasi publik berhasil ditambahkan.', data: doc };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal menambah dokumen PPID.' };
      }
    },
  });

  fastify.put('/documents/:id', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        const { id } = request.params || {};
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const existing = await prisma.ppidDocument.findFirst({ where: { id, tenant_id: tenantId } });
        if (!existing) {
          reply.status(404);
          return { success: false, message: 'Dokumen PPID tidak ditemukan.' };
        }

        const body = request.body || {};
        const updated = await prisma.ppidDocument.update({
          where: { id },
          data: {
            nomor_dokumen: body.nomor_dokumen !== undefined ? String(body.nomor_dokumen).trim() : existing.nomor_dokumen,
            judul: body.judul !== undefined ? String(body.judul).trim() : existing.judul,
            ringkasan: body.ringkasan !== undefined ? (body.ringkasan ? String(body.ringkasan) : null) : existing.ringkasan,
            klasifikasi: body.klasifikasi !== undefined ? String(body.klasifikasi) : existing.klasifikasi,
            kategori_bidang: body.kategori_bidang !== undefined ? String(body.kategori_bidang) : existing.kategori_bidang,
            tahun: body.tahun !== undefined ? Number(body.tahun) : existing.tahun,
            penanggung_jawab: body.penanggung_jawab !== undefined ? (body.penanggung_jawab ? String(body.penanggung_jawab) : null) : existing.penanggung_jawab,
            file_url: body.file_url !== undefined ? (body.file_url ? String(body.file_url) : null) : existing.file_url,
            is_published: body.is_published !== undefined ? Boolean(body.is_published) : existing.is_published,
          },
        });

        await invalidatePpidPublicCache(tenantId);
        return { success: true, message: 'Dokumen PPID berhasil diperbarui.', data: updated };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal memperbarui dokumen PPID.' };
      }
    },
  });

  fastify.delete('/documents/:id', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        const { id } = request.params || {};
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const deleted = await prisma.ppidDocument.deleteMany({ where: { id, tenant_id: tenantId } });
        if (deleted.count === 0) {
          reply.status(404);
          return { success: false, message: 'Dokumen PPID tidak ditemukan.' };
        }

        await invalidatePpidPublicCache(tenantId);
        return { success: true, message: 'Dokumen PPID berhasil dihapus.' };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal menghapus dokumen PPID.' };
      }
    },
  });

  // ── 3. PERMOHONAN INFORMASI PUBLIK & KEBERATAN ─────────────────────────────
  fastify.get('/requests', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const { status, search } = request.query || {};
        const where: any = { tenant_id: tenantId };
        if (status && status !== 'ALL') where.status = String(status);
        if (search) {
          where.OR = [
            { nomor_registrasi: { contains: String(search), mode: 'insensitive' } },
            { nama_pemohon: { contains: String(search), mode: 'insensitive' } },
            { rincian_informasi: { contains: String(search), mode: 'insensitive' } },
          ];
        }

        const [requests, groupedCounts] = await Promise.all([
          prisma.ppidRequest.findMany({
            where,
            orderBy: { created_at: 'desc' },
          }),
          prisma.ppidRequest.groupBy({
            by: ['status'],
            where: { tenant_id: tenantId },
            _count: { status: true },
          }),
        ]);

        const counts: Record<string, number> = {
          MENUNGGU: 0,
          DIPROSES: 0,
          SELESAI: 0,
          DITOLAK: 0,
          KEBERATAN: 0,
        };
        let total = 0;
        for (const g of groupedCounts) {
          counts[g.status] = g._count.status;
          total += g._count.status;
        }

        return {
          success: true,
          data: requests,
          summary: { total, ...counts },
        };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal memuat permohonan PPID.' };
      }
    },
  });

  fastify.patch('/requests/:id/process', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        const userId = request.user?.id;
        const { id } = request.params || {};
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const existing = await prisma.ppidRequest.findFirst({ where: { id, tenant_id: tenantId } });
        if (!existing) {
          reply.status(404);
          return { success: false, message: 'Tiket permohonan PPID tidak ditemukan.' };
        }

        const body = request.body || {};
        const nextStatus = body.status ? String(body.status) : existing.status;

        const updated = await prisma.ppidRequest.update({
          where: { id },
          data: {
            status: nextStatus,
            tanggapan_admin: body.tanggapan_admin !== undefined ? (body.tanggapan_admin ? String(body.tanggapan_admin) : null) : existing.tanggapan_admin,
            dokumen_balasan_url: body.dokumen_balasan_url !== undefined ? (body.dokumen_balasan_url ? String(body.dokumen_balasan_url) : null) : existing.dokumen_balasan_url,
            tanggapan_atasan: body.tanggapan_atasan !== undefined ? (body.tanggapan_atasan ? String(body.tanggapan_atasan) : null) : existing.tanggapan_atasan,
            handled_by: userId || existing.handled_by,
            handled_at: new Date(),
          },
        });

        // Kirim notifikasi WA non-blocking ke pemohon
        if (updated.no_hp && body.notify_wa !== false) {
          setImmediate(async () => {
            try {
              const sekolah = await prisma.sekolah.findFirst({
                where: { tenant_id: tenantId },
                select: { nama: true },
              });
              const schoolName = sekolah?.nama || 'Sekolah';
              const msg = [
                `📋 *PEMBARUAN STATUS PPID — ${schoolName}*`,
                ``,
                `Yth. *${updated.nama_pemohon}*,`,
                `Permohonan informasi publik Anda dengan nomor registrasi *${updated.nomor_registrasi}* kini berstatus: *${updated.status}*.`,
                updated.tanggapan_admin ? `\n📝 *Tanggapan PPID:*\n${updated.tanggapan_admin}` : '',
                updated.tanggapan_atasan ? `\n⚖️ *Tanggapan Atasan PPID:*\n${updated.tanggapan_atasan}` : '',
                updated.dokumen_balasan_url ? `\n📎 *Dokumen Lampiran:* ${updated.dokumen_balasan_url}` : '',
                ``,
                `_Layanan Keterbukaan Informasi Publik (PPID) ${schoolName}._`,
              ]
                .filter(Boolean)
                .join('\n');

              await waGatewayService.sendMessageSoft(tenantId, updated.no_hp, msg);
            } catch {
              // Silent fail for non-blocking WA notification
            }
          });
        }

        return { success: true, message: 'Permohonan PPID berhasil diperbarui.', data: updated };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal memproses permohonan PPID.' };
      }
    },
  });

  fastify.delete('/requests/:id', {
    preHandler: [determineDataScope()],
    handler: async (request: any, reply: any) => {
      try {
        const tenantId = getTenantId(request);
        const { id } = request.params || {};
        if (!tenantId) {
          reply.status(401);
          return { success: false, message: 'Autentikasi tenant tidak valid.' };
        }

        const deleted = await prisma.ppidRequest.deleteMany({ where: { id, tenant_id: tenantId } });
        if (deleted.count === 0) {
          reply.status(404);
          return { success: false, message: 'Tiket permohonan PPID tidak ditemukan.' };
        }
        return { success: true, message: 'Tiket permohonan PPID berhasil dihapus.' };
      } catch (err: any) {
        reply.status(500);
        return { success: false, message: err.message || 'Gagal menghapus tiket PPID.' };
      }
    },
  });
}
