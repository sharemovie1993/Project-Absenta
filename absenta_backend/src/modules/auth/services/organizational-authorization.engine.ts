import { prisma } from '@/utils/prisma';
import { organizationalContextCache } from './organizational-context-cache';
import { STRUKTUR_CAPABILITIES } from '@/config/position-capabilities';
import { resolvePelatihEskulIdsForGuru } from '@/modules/academic/jenis-kegiatan-master/utils/eskul-access.helper';
import {
  CHAIRMAN_DELEGATION_CONFIG_KEY,
  parseChairmanDelegationConfig,
  resolveDelegatedChairmanCapabilities,
} from '@/modules/cooperative/settings/chairman-delegation';

export interface OrganizationalContext {
  positions: Array<{
    id: string;
    tenant_id: string;
    code: string;
    name: string;
    scope_type: string;
    unit_type: string | null;
  }>;
  kelas_ids: string[];
  unit_ids: string[];
  tenant_wide: boolean;
}

export class OrganizationalAuthorizationEngine {
  private isAssignmentActiveNow(assignment: {
    is_active: boolean;
    start_date: Date | null;
    end_date: Date | null;
    tahun_pelajaran_id?: string | null;
    TahunPelajaran?: { is_active: boolean } | null;
  }): boolean {
    if (!assignment.is_active) return false;
    // Hardening: Jika penugasan struktural terikat pada Tahun Pelajaran, TP tersebut HARUS aktif
    if (assignment.tahun_pelajaran_id && assignment.TahunPelajaran && !assignment.TahunPelajaran.is_active) {
      return false;
    }
    const now = new Date();
    if (assignment.start_date && assignment.start_date.getTime() > now.getTime()) return false;
    if (assignment.end_date && assignment.end_date.getTime() < now.getTime()) return false;
    return true;
  }

  async resolveOrganizationalContext(userId: string): Promise<OrganizationalContext> {
    return organizationalContextCache.getOrSet<OrganizationalContext>(userId, async () => {
      // 1. Fetch Structural Assignments (Wali Kelas, etc)
      const raw = await prisma.organizationalAssignment.findMany({
        where: { user_id: userId },
        include: {
          Position: { select: { id: true, tenant_id: true, code: true, name: true, scope_type: true, unit_type: true } },
          TahunPelajaran: { select: { id: true, is_active: true } },
        },
      });

      // 2. Fetch Teaching Assignments (Based on Schedule di Tahun Pelajaran Aktif)
      const guru = await prisma.guru.findFirst({
        where: { user_id: userId },
        select: { id: true, tenant_id: true, nama_guru: true }
      });

      let teachingKelasIds: string[] = [];
      let pelatihEskulIds: string[] = [];
      if (guru) {
        const [schedules, unitAssignments, resolvedPelatihIds] = await Promise.all([
          prisma.jadwalKBM.findMany({
            where: {
              TahunPelajaran: { is_active: true },
              OR: [
                { guru_id: guru.id },
                { guru_pelaksana_id: guru.id },
                { UnitPengajaran: { is: { guru_id: guru.id, is_active: true } } },
              ],
            },
            select: { kelas_id: true }
          }),
          prisma.unitPengajaran.findMany({
            where: {
              guru_id: guru.id,
              is_active: true,
              kelas_id: { not: null },
              TahunPelajaran: { is_active: true },
            },
            select: { kelas_id: true },
          }),
          resolvePelatihEskulIdsForGuru(guru.tenant_id, { id: guru.id, nama_guru: guru.nama_guru }).catch(() => [] as string[]),
        ]);
        teachingKelasIds = Array.from(
          new Set([
            ...schedules.map((s) => s.kelas_id).filter(Boolean),
            ...unitAssignments.map((u) => u.kelas_id).filter((id): id is string => Boolean(id)),
          ])
        );
        pelatihEskulIds = resolvedPelatihIds;
      }

      const active = raw.filter((a: any) =>
        this.isAssignmentActiveNow({
          is_active: Boolean(a.is_active),
          start_date: a.start_date ?? null,
          end_date: a.end_date ?? null,
          tahun_pelajaran_id: a.tahun_pelajaran_id ?? null,
          TahunPelajaran: a.TahunPelajaran ?? null,
        })
      );

      const positions = new Map<string, OrganizationalContext['positions'][number]>();
      const kelasIds = new Set<string>(teachingKelasIds); // Initialize with teaching classes
      const unitIds = new Set<string>();
      let tenantWide = false;

      for (const a of active as any[]) {
        const p = a.Position;
        if (p?.id) {
          positions.set(String(p.id), {
            id: String(p.id),
            tenant_id: String(p.tenant_id),
            code: String(p.code),
            name: String(p.name),
            scope_type: String(p.scope_type),
            unit_type: p.unit_type ? String(p.unit_type) : null,
          });
        }
        if (a.kelas_id) kelasIds.add(String(a.kelas_id));
        if (a.unit_id) unitIds.add(String(a.unit_id));

        const posCode = String(p?.code || '').trim().toUpperCase();
        const posName = String(p?.name || '').trim().toUpperCase();
        const isBkStructural =
          /^(BPBK|BK|GURU_BK|KOORDINATOR_BK|STAF_BK|KONSELOR|KONSELING)/.test(posCode) ||
          posCode.includes('BPBK') ||
          posName.includes('KONSELING') ||
          posName.includes('BP/BK') ||
          posName.includes('BPBK');

        if ((!a.kelas_id && !a.unit_id) || (isBkStructural && !a.kelas_id)) {
          tenantWide = true;
        }
      }

      // 2b. Sinkronisasi Context PEMBINA_ESKUL bagi Pelatih Guru Internal
      // Memastikan seluruh capability, position_codes, & scope Pelatih 100% selevel Pembina
      if (guru && pelatihEskulIds.length > 0 && !Array.from(positions.values()).some((p) => p.code === 'PEMBINA_ESKUL')) {
        const pembinaPos = await prisma.organizationalPosition.findFirst({
          where: { tenant_id: guru.tenant_id, code: 'PEMBINA_ESKUL', is_active: true },
          select: { id: true, tenant_id: true, code: true, name: true, scope_type: true, unit_type: true },
        });
        if (pembinaPos) {
          positions.set(String(pembinaPos.id), {
            id: String(pembinaPos.id),
            tenant_id: String(pembinaPos.tenant_id),
            code: String(pembinaPos.code),
            name: String(pembinaPos.name),
            scope_type: String(pembinaPos.scope_type),
            unit_type: pembinaPos.unit_type ? String(pembinaPos.unit_type) : null,
          });
          tenantWide = true;
        }
      }

      // 3. Prioritaskan kelas utama siswa jika user adalah Siswa
      const siswa = await prisma.siswa.findFirst({
        where: { user_id: userId },
        select: { kelas_id: true }
      });

      const rawKelasList = Array.from(kelasIds);
      if (siswa?.kelas_id && rawKelasList.includes(String(siswa.kelas_id))) {
        const index = rawKelasList.indexOf(String(siswa.kelas_id));
        if (index > 0) {
          rawKelasList.splice(index, 1);
          rawKelasList.unshift(String(siswa.kelas_id));
        }
      }

      return {
        positions: Array.from(positions.values()),
        kelas_ids: rawKelasList,
        unit_ids: Array.from(unitIds),
        tenant_wide: tenantWide,
      };
    });
  }

  async resolveOrganizationalCapabilities(userId: string): Promise<string[]> {
    const ctx = await this.resolveOrganizationalContext(userId);
    const capSet = new Set<string>();

    // 1. Smart Otorisasi: Inject default capabilities based on position codes
    for (const pos of ctx.positions) {
      const defaultCaps = STRUKTUR_CAPABILITIES[pos.code];
      if (Array.isArray(defaultCaps)) {
        defaultCaps.forEach(c => capSet.add(String(c)));
      }
    }

    // 2. Hybrid Otorisasi: Fetch additional / override capabilities from database
    if (ctx.positions.length > 0) {
      const positionIds = ctx.positions.map((p) => p.id);
      const dbCaps = await prisma.organizationalCapability.findMany({
        where: { position_id: { in: positionIds } },
        select: { permission_id: true },
      });

      dbCaps.forEach((c: any) => {
        if (c.permission_id) capSet.add(String(c.permission_id));
      });
    }

    // 2a. Tenant-Level Delegasi Wewenang Ketua Koperasi (Prerogatif Ketua per Tenant)
    if (ctx.positions.length > 0) {
      try {
        const tenantIds = Array.from(
          new Set(ctx.positions.map((p) => p.tenant_id).filter(Boolean))
        );
        if (tenantIds.length > 0) {
          const delegationConfigs = await prisma.config.findMany({
            where: {
              tenant_id: { in: tenantIds },
              key: CHAIRMAN_DELEGATION_CONFIG_KEY,
            },
            select: { tenant_id: true, value: true },
          });

          for (const cfg of delegationConfigs) {
            const parsed = parseChairmanDelegationConfig(cfg.value);
            if (!parsed.enabled) continue;
            const tenantPosCodes = ctx.positions
              .filter((p) => p.tenant_id === cfg.tenant_id)
              .map((p) => p.code);
            const delegatedCaps = resolveDelegatedChairmanCapabilities(parsed, tenantPosCodes);
            delegatedCaps.forEach((c) => capSet.add(c));
          }
        }
      } catch {
        // Jangan gagalkan resolusi otorisasi jika config delegasi gagal dibaca
      }
    }

    // 2b. Smart Otorisasi Persona: Auto-grant Hubin capabilities jika role/jabatan/email adalah Hubin/Hubinmas/Humas
    try {
      const userAccount = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          email: true,
          Role: { select: { name: true } },
          Guru: { select: { jabatan: true } }
        }
      });

      const userRoleName = userAccount?.Role?.name?.toUpperCase() || '';
      const guruJabatan = userAccount?.Guru?.jabatan?.toUpperCase() || '';
      const userEmail = (userAccount?.email || '').toLowerCase();

      if (
        userRoleName.includes('HUBIN') ||
        userRoleName.includes('HUMAS') ||
        guruJabatan.includes('HUBIN') ||
        guruJabatan.includes('HUMAS') ||
        userEmail.startsWith('hubin') ||
        userEmail.includes('hubinmas')
      ) {
        const defaultHubinCaps = STRUKTUR_CAPABILITIES['HUBIN'] || [];
        defaultHubinCaps.forEach(c => capSet.add(String(c)));
      }
    } catch {}

    // 3. Dynamic Piket Otorisasi: Auto-grant piket capabilities if teacher is assigned in JadwalPiketGuru today
    const guru = await prisma.guru.findFirst({
      where: { user_id: userId },
      select: { id: true, tenant_id: true, nama_guru: true }
    });

    if (guru) {
      // Base Teaching & Teacher Dashboard Capabilities (Jadwal Mengajar, Beban JP, Presensi KBM, Jurnal)
      capSet.add('dashboard.view.guru');
      capSet.add('academic.teaching.view');
      capSet.add('academic.teaching.rekap');
      capSet.add('academic.schedules.view.list');
      capSet.add('academic.structures.view.list');
      capSet.add('academic.structures.view.detail');
      capSet.add('academic.structures.view.tree');
      capSet.add('academic.subjects.view.list');
      capSet.add('academic.teachers.view.list');
      capSet.add('academic.teachers.view.detail');
      capSet.add('academic.students.view.list');
      capSet.add('academic.students.view.detail');
      capSet.add('attendance.schedules.view.list');
      capSet.add('attendance.sessions.view.list');
      capSet.add('attendance.sessions.view.detail');
      capSet.add('attendance.sessions.tap');
      capSet.add('attendance.sessions.update.attendance');
      capSet.add('attendance.sessions.update.journal');
      capSet.add('attendance.recap.view.daily');
      capSet.add('attendance.recap.view.monthly');
      capSet.add('dashboard.view.teacher.attendance');
      capSet.add('attendance.reports.view');
      capSet.add('documents.upload');
      capSet.add('documents.view.list');
      capSet.add('documents.view.detail');

      const todayDays = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'] as const;
      const now = new Date();
      const hariIni = todayDays[now.getDay()];

      const piketCount = await prisma.jadwalPiketGuru.count({
        where: {
          guru_id: guru.id,
        },
      });

      if (piketCount > 0) {
        capSet.add('attendance.piket.view');

        const isGuruPiketToday = await prisma.jadwalPiketGuru.findFirst({
          where: {
            guru_id: guru.id,
            hari: hariIni as any,
          },
          select: { id: true }
        });

        if (isGuruPiketToday) {
          capSet.add('attendance.piket.manage');
        }
      }

      // Pembimbing & Penguji Sidang PKL:
      // Guru yang di-ploting sebagai pembimbing PKL aktif di Tahun Pelajaran aktif
      const activeTp = await prisma.tahunPelajaran.findFirst({
        where: { tenant_id: guru.tenant_id, is_active: true },
        select: { id: true },
      });

      const activePklWhere: any = {
        tenant_id: guru.tenant_id,
        pembimbing_id: guru.id,
        status: 'AKTIF',
      };
      if (activeTp?.id) {
        activePklWhere.OR = [
          { Siswa: { tahun_pelajaran_id: activeTp.id } },
          { SiswaAkademik: { tahun_pelajaran_id: activeTp.id } },
        ];
      }

      const activePengujiWhere: any = {
        tenant_id: guru.tenant_id,
        status: 'AKTIF',
        nilai_json: {
          path: ['penguji_id'],
          equals: guru.id,
        },
      };
      if (activeTp?.id) {
        activePengujiWhere.OR = [
          { Siswa: { tahun_pelajaran_id: activeTp.id } },
          { SiswaAkademik: { tahun_pelajaran_id: activeTp.id } },
        ];
      }

      const [pklCount, pengujiCount] = await Promise.all([
        prisma.siswaPkl.count({
          where: activePklWhere,
        }),
        prisma.siswaPkl.count({
          where: activePengujiWhere,
        }),
      ]);

      if (pklCount > 0 || pengujiCount > 0) {
        capSet.add('hubin.pkl.manage');
        capSet.add('hubin.guidance.manage');
        capSet.add('hubin.pkl.view.list');
        capSet.add('hubin.logbook.manage');
        capSet.add('hubin.absensi.verify');
        capSet.add('hubin.absensi.view.history');
        capSet.add('hubin.absensi.recap');
      }

      // Dynamic Pelatih Eskul fallback (posisi PEMBINA_ESKUL sudah disuntikkan via resolveOrganizationalContext di atas,
      // namun tetap pastikan default PEMBINA_ESKUL capabilities hadir bila master OrganizationalPosition belum ada)
      try {
        const pelatihEskulIds = await resolvePelatihEskulIdsForGuru(
          guru.tenant_id,
          { id: guru.id, nama_guru: guru.nama_guru },
          activeTp?.id
        );
        if (pelatihEskulIds.length > 0) {
          const pembinaDefaultCaps = STRUKTUR_CAPABILITIES['PEMBINA_ESKUL'] || [];
          pembinaDefaultCaps.forEach((c) => capSet.add(String(c)));
        }
      } catch {
        // Jangan gagalkan resolusi capability jika lookup pelatih gagal
      }

      // Dynamic Pengawas / Proktor CBT Authorization:
      // Guru yang terploting di jadwal ujian CBT sebagai Pengawas 1, Pengawas 2, atau Proktor
      const pengawasCbtCount = await prisma.cbtJadwalUjian.count({
        where: {
          tenant_id: guru.tenant_id,
          NOT: { nama_sesi: { contains: '[REMEDIAL', mode: 'insensitive' } },
          OR: [
            { setting_keamanan: { path: ['pengawas_1_id'], equals: guru.id } },
            { setting_keamanan: { path: ['pengawas_2_id'], equals: guru.id } },
            { setting_keamanan: { path: ['proktor_id'], equals: guru.id } },
          ],
        },
      });

      if (pengawasCbtCount > 0) {
        capSet.add('cbt.sesi.monitor');
        capSet.add('cbt.jadwal.view');
      }

      // Dynamic Wali Kelas Otorisasi: Auto-grant Dapodik View & Walas Dashboard jika user adalah Wali Kelas
      if (ctx.positions.some(p => ['WALIKELAS', 'WALI_KELAS', 'WALI'].includes(p.code))) {
        capSet.add('academic.dapodik.view');
        capSet.add('dashboard.view.walikelas');
        capSet.add('academic.homeroom.manage');
      }
    }

    // 4. Base Self-Service Capabilities (Overview, Notifications & Profile)
    capSet.add('dashboard.view.overview');
    capSet.add('notify.view.my');
    capSet.add('notify.view.preferences');
    capSet.add('notify.update.preferences');
    capSet.add('notify.view.stats');

    return Array.from(capSet).filter(Boolean);
  }

  async resolveDataScope(userId: string): Promise<OrganizationalContext> {
    return this.resolveOrganizationalContext(userId);
  }

}

export const organizationalAuthorizationEngine = new OrganizationalAuthorizationEngine();
