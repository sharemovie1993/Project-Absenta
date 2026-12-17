import { rekapImplService } from './rekap-impl.service';
import { DataScope } from '../../../../types/fastify';

export class KelasRekapService {
  private static instance: KelasRekapService;

  public static getInstance(): KelasRekapService {
    if (!KelasRekapService.instance) {
      KelasRekapService.instance = new KelasRekapService();
    }
    return KelasRekapService.instance;
  }

  async getRekapHarianKelas(kelasId: string, tanggal: string, tenantId: string, tahunPelajaranId?: string) {
    return rekapImplService.getRekapHarianKelas(kelasId, tanggal, tenantId, tahunPelajaranId);
  }

  async getRekapBulananKelas(kelasId: string, bulan: string, tenantId: string, tahunPelajaranId?: string, scope?: DataScope, jenisKegiatan?: string) {
    return rekapImplService.getRekapBulananKelas(kelasId, bulan, tenantId, tahunPelajaranId, scope, jenisKegiatan);
  }

  async getRekapSemesterKelas(kelasId: string, tenantId: string, semesterId?: string, tahunPelajaranId?: string, scope?: DataScope, jenisKegiatan?: string) {
    return rekapImplService.getRekapSemesterKelas(kelasId, tenantId, semesterId, tahunPelajaranId, scope, jenisKegiatan);
  }

  async getRekapBulananSekolah(tenantId: string, bulan: string, jurusanId?: string) {
    return rekapImplService.getRekapBulananSekolah(tenantId, bulan, jurusanId);
  }

  async resolveWaliKelasInfo(kelasId: string, tenantId: string) {
    return rekapImplService.resolveWaliKelasInfo(kelasId, tenantId);
  }

  async getRekapBulananMapel(kelasId: string, mapelId: string, bulan: string, tenantId: string, tahunPelajaranId?: string, unitPengajaranId?: string) {
    return rekapImplService.getRekapBulananMapel(kelasId, mapelId, bulan, tenantId, tahunPelajaranId, unitPengajaranId);
  }

  async getRekapSemesterMapel(kelasId: string, mapelId: string, tenantId: string, semesterId?: string, tahunPelajaranId?: string, unitPengajaranId?: string) {
    return rekapImplService.getRekapSemesterMapel(kelasId, mapelId, tenantId, semesterId, tahunPelajaranId, unitPengajaranId);
  }

  async getKelasCohortLineage(kelasId: string, tenantId: string, tahunPelajaranId?: string) {
    return rekapImplService.getKelasCohortLineage(kelasId, tenantId, tahunPelajaranId);
  }
}

export const kelasRekapService = KelasRekapService.getInstance();
