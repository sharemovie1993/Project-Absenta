// @ts-nocheck
import { HubinService } from '../../services/hubin.service';
import { FastifyRequest, FastifyReply } from 'fastify';
import { appLogger } from '@/utils/app-logger';
import { prisma } from '@/utils/prisma';

export class HubinPenilaianController {
  private hubinService = new HubinService();
  async updatePenilaian(request: AuthenticatedRequest, reply: any) {
    try {
      const data = await this.hubinService.updatePenilaian(
        request.tenantId!, 
        request.params.id, 
        request.body.nilai, 
        request.user.id,
        request.organizationalScope
      );
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }


  async getSettings(request: AuthenticatedRequest, reply: any) {
    try {
      const { tahun_pelajaran_id } = (request.query || {}) as any;
      const data = await this.hubinService.getSettings(request.tenantId!, tahun_pelajaran_id);
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async getAllSettingsSummary(request: AuthenticatedRequest, reply: any) {
    try {
      const data = await this.hubinService.getAllSettingsSummary(request.tenantId!);
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async updateSettings(request: AuthenticatedRequest, reply: any) {
    try {
      const data = await this.hubinService.updateSettings(
        request.tenantId!,
        request.body,
        request.user?.id
      );
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }


  async getTefaOrders(request: AuthenticatedRequest, reply: any) {
    try {
      const { search, statusProyek, page, limit } = request.query;
      const data = await this.hubinService.getTefaOrders(request.tenantId!, {
        search,
        statusProyek,
        page: page ? parseInt(page) : undefined,
        limit: limit ? parseInt(limit) : undefined
      });
      return reply.status(200).send({ success: true, ...data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async createTefaOrder(request: AuthenticatedRequest, reply: any) {
    try {
      const data = await this.hubinService.createTefaOrder(request.tenantId!, request.body, request.user.id);
      return reply.status(201).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async updateTefaOrder(request: AuthenticatedRequest, reply: any) {
    try {
      const data = await this.hubinService.updateTefaOrder(request.tenantId!, request.params.id, request.body, request.user.id);
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async deleteTefaOrder(request: AuthenticatedRequest, reply: any) {
    try {
      await this.hubinService.deleteTefaOrder(request.tenantId!, request.params.id, request.user.id);
      return reply.status(200).send({ success: true, message: 'TEFA order deleted' });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async getRecentActivity(request: AuthenticatedRequest, reply: any) {
    try {
      const data = await this.hubinService.getRecentActivity(request.tenantId!);
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  // --- PKL ASSESSMENT & SERTIFIKAT ---
  async upsertNilaiPklBatch(request: AuthenticatedRequest, reply: any) {
    try {
      const { scores, tahun_pelajaran_id, semester_id } = request.body || {};
      if (!Array.isArray(scores)) {
        return reply.status(400).send({ success: false, message: 'scores (array) wajib diisi' });
      }
      const enhancedScores = scores.map((s: any) => ({
        ...s,
        tahun_pelajaran_id: s.tahun_pelajaran_id || tahun_pelajaran_id,
        semester_id: s.semester_id || semester_id,
      }));
      const data = await this.hubinService.upsertNilaiPklBatch(request.tenantId!, enhancedScores);
      return reply.status(200).send({ 
        success: true, 
        message: 'Batch nilai & sertifikat PKL berhasil disimpan dan disinkronkan ke Rapor', 
        data 
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async getRekapPklSiswa(request: AuthenticatedRequest, reply: any) {
    try {
      const { kelas_id, status, search, tahun_pelajaran_id, semester_id, pembimbing_id } = request.query as any;
      const data = await this.hubinService.getRekapPklSiswa(
        request.tenantId!, 
        { 
          kelas_id, 
          status, 
          search,
          tahun_pelajaran_id,
          semester_id,
          pembimbing_id,
        },
        request.user?.id,
        request.organizationalScope
      );
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async upsertSettingDeskripsiPkl(request: AuthenticatedRequest, reply: any) {
    try {
      const { mitra_id, jurusan_id, tahun_pelajaran_id, deskripsi_tp } = request.body;
      if (!mitra_id || !deskripsi_tp) {
        return reply.status(400).send({ success: false, message: 'mitra_id dan deskripsi_tp wajib diisi' });
      }
      const data = await this.hubinService.upsertSettingDeskripsiPkl(request.tenantId!, {
        mitra_id,
        jurusan_id,
        tahun_pelajaran_id,
        deskripsi_tp,
      });
      return reply.status(200).send({ success: true, message: 'Setting deskripsi TP PKL berhasil disimpan', data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async rolloverSettingDeskripsiPkl(request: AuthenticatedRequest, reply: any) {
    try {
      const { jurusan_id, to_tahun_pelajaran_id, from_tahun_pelajaran_id } = request.body || {};
      const result = await this.hubinService.rolloverSettingDeskripsiPkl(request.tenantId!, {
        jurusan_id,
        to_tahun_pelajaran_id,
        from_tahun_pelajaran_id,
      });
      return reply.status(200).send({ success: true, ...result });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async getSettingDeskripsiPklList(request: AuthenticatedRequest, reply: any) {
    try {
      const { mitra_id, jurusan_id, tahun_pelajaran_id } = request.query as any;
      const data = await this.hubinService.getSettingDeskripsiPklList(request.tenantId!, mitra_id, jurusan_id, tahun_pelajaran_id);
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async deleteSettingDeskripsiPkl(request: AuthenticatedRequest, reply: any) {
    try {
      const { id } = request.params as any;
      const data = await this.hubinService.deleteSettingDeskripsiPkl(request.tenantId!, id);
      return reply.status(200).send({ success: true, message: 'Deskripsi TP berhasil dihapus', data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async getKaprogSummary(request: AuthenticatedRequest, reply: any) {
    try {
      const { jurusan_id, tahun_pelajaran_id, semester_id } = (request.query || {}) as any;
      const data = await this.hubinService.getKaprogPklSummary(
        request.tenantId!,
        request.user?.id || (request.user as any)?.userId,
        jurusan_id,
        request.organizationalScope,
        {
          tahunPelajaranId: tahun_pelajaran_id,
          semesterId: semester_id
        }
      );
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async getKaprogDirectory(request: AuthenticatedRequest, reply: any) {
    try {
      const data = await this.hubinService.getKaprogDirectory(request.tenantId!);
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async getSertifikatPklData(request: AuthenticatedRequest, reply: any) {
    try {
      const { id } = request.params;
      const data = await this.hubinService.getSertifikatPklData(request.tenantId!, id);
      if (!data?.sertifikat_eligibility?.eligible) {
        return reply.status(403).send({
          success: false,
          message: `Sertifikat PKL belum memenuhi syarat: ${data?.sertifikat_eligibility?.reason || 'Data penilaian belum lengkap'}`,
          eligibility: data?.sertifikat_eligibility,
        });
      }
      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  }

  async submitPklSanggah(request: AuthenticatedRequest, reply: any) {
    try {
      const { id } = request.params as any;
      const userId = request.user?.id || (request.user as any)?.userId;
      const userName = (request.user as any)?.full_name || (request.user as any)?.email || 'Guru';
      const data = await this.hubinService.submitPklSanggah(request.tenantId!, id, userId, userName, request.body as any);
      return reply.status(200).send({ success: true, message: 'Sanggah berhasil dicatat & siswa dikecualikan dari tagihan WA', data });
    } catch (error: any) {
      return reply.status(400).send({ success: false, message: error.message });
    }
  }

  async reviewPklSanggah(request: AuthenticatedRequest, reply: any) {
    try {
      const { id } = request.params as any;
      const userId = request.user?.id || (request.user as any)?.userId;
      const userName = (request.user as any)?.full_name || (request.user as any)?.email || 'Admin/Hubin';
      const data = await this.hubinService.reviewPklSanggah(request.tenantId!, id, userId, userName, request.body as any);
      return reply.status(200).send({ success: true, message: 'Status sanggah berhasil diperbarui', data });
    } catch (error: any) {
      return reply.status(400).send({ success: false, message: error.message });
    }
  }
}
