import { cacheService } from '@/utils/cache.service';
import { prisma } from '@/utils/prisma';
import { getTenantTimezone } from '@/utils/timezone.utils';
import type { DataScope } from '@/types/fastify';
import {
  type AnalyticsScope,
  type EwsPolicyConfig,
  EWS_PRESETS,
  resolveEwsPolicy,
  resolveAnalyticsWindow,
  computeAttendanceRate,
  calculateDelta,
  computeLivePunctuality,
  computeAbsenceMix,
  evaluateStudentsHolistic,
  mergeHolisticSignals,
  flagPartialTrailingBucket,
  evaluateTeachersHolistic,
  buildTeacherImpactMap,
  round1,
} from './holistic-analytics.engine';
import { HolisticAnalyticsRepository } from './holistic-analytics.repository';

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function normalizeScope(raw?: string): AnalyticsScope {
  const s = String(raw || '1M').toUpperCase();
  if (s === '1W' || s === '1M' || s === '1S' || s === '1Y') return s;
  return '1M';
}

export class DashboardHolisticAnalyticsService {
  private static readonly EWS_POLICY_CONFIG_KEY = 'holistic_ews_policy';

  /**
   * Ambil kebijakan bobot & ambang tindakan EWS per tenant (zero-config: fallback ke preset STANDAR).
   */
  static async getEwsPolicy(tenantId: string): Promise<EwsPolicyConfig> {
    const row = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: this.EWS_POLICY_CONFIG_KEY },
      select: { value: true },
    });
    if (!row?.value) return resolveEwsPolicy(null);
    try {
      return resolveEwsPolicy(JSON.parse(row.value));
    } catch {
      return resolveEwsPolicy(null);
    }
  }

  /**
   * Simpan kebijakan bobot & ambang tindakan EWS per tenant + invalidasi cache analitik holistik.
   */
  static async updateEwsPolicy(tenantId: string, raw: Partial<EwsPolicyConfig>): Promise<EwsPolicyConfig> {
    const normalized = resolveEwsPolicy(raw);
    const serialized = JSON.stringify(normalized);
    const existing = await prisma.config.findFirst({
      where: { tenant_id: tenantId, key: this.EWS_POLICY_CONFIG_KEY },
      select: { id: true },
    });

    if (existing) {
      await prisma.config.update({
        where: { id: existing.id },
        data: { value: serialized },
      });
    } else {
      await prisma.config.create({
        data: {
          tenant_id: tenantId,
          key: this.EWS_POLICY_CONFIG_KEY,
          value: serialized,
          description: 'Kebijakan bobot & ambang tindakan EWS Analitik Holistik per sekolah',
        },
      });
    }

    await cacheService.deletePattern(`dashboard:holistic:student:*:${tenantId}:*`).catch(() => {});
    return normalized;
  }

  static getEwsPresets() {
    return EWS_PRESETS;
  }

  /**
   * Executive Holistic Analytics — Objek Siswa (Akademik KBM + Non-Akademik Ketarunaan/Kegiatan)
   */
  static async getStudentHolisticAnalytics(
    tenantId: string,
    query: {
      scope?: string;
      tingkat?: string | number;
      jurusan_id?: string;
      kelas_id?: string;
    },
    dataScope?: DataScope
  ) {
    const scope = normalizeScope(query.scope);
    const window = resolveAnalyticsWindow(scope);
    const tingkat = query.tingkat ? Number(query.tingkat) : undefined;
    const jurusanId = query.jurusan_id || undefined;
    const kelasId = query.kelas_id || undefined;
    const isTenantWide = Boolean(dataScope?.tenantWide);
    const allowedKelasIds =
      !isTenantWide && dataScope && Array.isArray(dataScope.kelasIds) && dataScope.kelasIds.length > 0
        ? dataScope.kelasIds
        : null;

    const tenantTz = await getTenantTimezone(tenantId);
    const scopeFingerprint = allowedKelasIds ? `k:${allowedKelasIds.slice(0, 5).join(',')}:${allowedKelasIds.length}` : 'all';
    const cacheKey = `dashboard:holistic:student:v6:${tenantId}:${scope}:${tingkat || ''}:${jurusanId || ''}:${kelasId || ''}:${scopeFingerprint}`;

    return cacheService.getOrSet(
      cacheKey,
      async () => {
        const baseFilter = {
          tenantId,
          startDate: window.startDate,
          endDate: window.endDate,
          tingkat,
          jurusanId,
          kelasId,
          allowedKelasIds,
          timezone: tenantTz,
        };
        const prevFilter = {
          ...baseFilter,
          startDate: window.prevStartDate,
          endDate: window.prevEndDate,
        };

        const [currentSummary, prevSummary, studentRows, breakdowns, pillars, ewsPolicy] = await Promise.all([
          HolisticAnalyticsRepository.fetchStudentPeriodSummary(baseFilter),
          HolisticAnalyticsRepository.fetchStudentPeriodSummary(prevFilter),
          HolisticAnalyticsRepository.fetchStudentAggregates(baseFilter),
          HolisticAnalyticsRepository.fetchStudentBreakdowns(baseFilter, window.bucketGranularity),
          HolisticAnalyticsRepository.fetchHolisticThreePillars(baseFilter),
          this.getEwsPolicy(tenantId),
        ]);

        const kbmRate = computeAttendanceRate(currentSummary.kbm);
        const nonKbmRate = computeAttendanceRate(currentSummary.non_kbm);
        const prevKbmRate = computeAttendanceRate(prevSummary.kbm);
        const prevNonKbmRate = computeAttendanceRate(prevSummary.non_kbm);

        const combinedCounts = {
          hadir: currentSummary.kbm.hadir + currentSummary.non_kbm.hadir,
          sakit: currentSummary.kbm.sakit + currentSummary.non_kbm.sakit,
          izin: currentSummary.kbm.izin + currentSummary.non_kbm.izin,
          alpa: currentSummary.kbm.alpa + currentSummary.non_kbm.alpa,
          dispen: currentSummary.kbm.dispen + currentSummary.non_kbm.dispen,
        };

        const punctuality = computeLivePunctuality({
          totalRecords: currentSummary.total_records,
          liveRecords: currentSummary.live_records,
          liveLateRecords: currentSummary.live_late_records,
          totalLateMinutes: currentSummary.total_late_minutes,
        });

        const dailyAbsenceTotals = breakdowns.byJurusan.reduce(
          (acc, u) => {
            acc.hadir += Number(u.hadir_count || 0);
            acc.sakit += Number(u.sakit_count || 0);
            acc.izin += Number(u.izin_count || 0);
            acc.alpa += Number(u.alpa_count || 0);
            acc.dispen += Number(u.dispen_count || 0);
            return acc;
          },
          { hadir: 0, sakit: 0, izin: 0, alpa: 0, dispen: 0 }
        );
        const dailyAbsSum =
          dailyAbsenceTotals.sakit +
          dailyAbsenceTotals.izin +
          dailyAbsenceTotals.alpa +
          dailyAbsenceTotals.dispen;
        const absenceMix = computeAbsenceMix(dailyAbsSum > 0 ? dailyAbsenceTotals : combinedCounts);
        const { quadrants, ewsList, streakAlertCount } = evaluateStudentsHolistic(studentRows, ewsPolicy);
        const signalsMap = await HolisticAnalyticsRepository.fetchStudentSignalsBulk(
          tenantId,
          studentRows.map((s) => s.siswa_id),
          window.startDate,
          window.endDate
        );
        const { ewsList: mergedEws, summary: holistic360 } = mergeHolisticSignals(
          ewsList,
          studentRows,
          signalsMap,
          ewsPolicy
        );
        const topEws = mergedEws.slice(0, 100);
        const topEwsIds = topEws.map((item) => item.siswa_id);

        // Enrich kontak orang tua (untuk WA 1-klik Walas) serta status pembinaan Walas & rujukan BK
        const [contactRows, rujukanRows] = topEwsIds.length > 0
          ? await Promise.all([
              prisma.siswa.findMany({
                where: { id: { in: topEwsIds }, tenant_id: tenantId },
                select: {
                  id: true,
                  no_hp: true,
                  no_hp_ayah: true,
                  no_hp_ibu: true,
                  no_hp_ortu: true,
                },
              }),
              prisma.rujukanKasus.findMany({
                where: {
                  siswa_id: { in: topEwsIds },
                  tenant_id: tenantId,
                  deleted_at: null,
                  tanggal: { gte: window.startDate },
                },
                select: {
                  siswa_id: true,
                  rujukan_ke: true,
                  status: true,
                },
              }).catch(() => []),
            ])
          : [[], []];

        const phoneBySiswa = new Map<string, string | null>();
        for (const c of contactRows) {
          const phone = c.no_hp_ibu || c.no_hp_ayah || c.no_hp_ortu || c.no_hp || null;
          phoneBySiswa.set(c.id, phone ? String(phone).trim() : null);
        }

        const walasPembinaanBySiswa = new Map<string, number>();
        const bkReferralPendingBySiswa = new Map<string, number>();
        for (const r of rujukanRows) {
          const target = String(r.rujukan_ke || '').toLowerCase();
          if (target.includes('wali kelas')) {
            walasPembinaanBySiswa.set(r.siswa_id, (walasPembinaanBySiswa.get(r.siswa_id) || 0) + 1);
          } else if (r.status === 'DIUSULKAN' || r.status === 'DISETUJUI') {
            bkReferralPendingBySiswa.set(r.siswa_id, (bkReferralPendingBySiswa.get(r.siswa_id) || 0) + 1);
          }
        }

        const enrichedEws = topEws.map((item) => {
          const extra = signalsMap.get(item.siswa_id);
          return {
            ...item,
            pelanggaran_poin: extra?.pelanggaran_poin ?? 0,
            pelanggaran_count: extra?.pelanggaran_count ?? 0,
            bk_active_count: extra?.bk_active_count ?? 0,
            bk_total_count: extra?.bk_total_count ?? 0,
            mapel_merah_count: extra?.mapel_merah_count ?? 0,
            parent_phone: phoneBySiswa.get(item.siswa_id) ?? null,
            walas_pembinaan_count: walasPembinaanBySiswa.get(item.siswa_id) ?? 0,
            bk_referral_pending_count: bkReferralPendingBySiswa.get(item.siswa_id) ?? 0,
          };
        });

        const toPillar = (p: { hadir: number; total: number }) => ({
          hadir: p.hadir,
          total: p.total,
          pct: p.total > 0 ? round1((p.hadir / p.total) * 100) : null,
        });
        const nonKbmBreakdown = {
          ketarunaan: toPillar(currentSummary.non_kbm_pillars.ketarunaan),
          ekskul: toPillar(currentSummary.non_kbm_pillars.ekskul),
          pembiasaan: toPillar(currentSummary.non_kbm_pillars.pembiasaan),
        };

        const rawTrend = breakdowns.trend.map((b) => ({
          bucket: b.bucket,
          kbm_pct: b.kbm_total > 0 ? round1((b.kbm_hadir / b.kbm_total) * 100) : null,
          non_kbm_pct: b.non_kbm_total > 0 ? round1((b.non_kbm_hadir / b.non_kbm_total) * 100) : null,
          kbm_total: b.kbm_total,
          non_kbm_total: b.non_kbm_total,
        }));
        const trend = flagPartialTrailingBucket(rawTrend);

        const mapDisparity = (list: typeof breakdowns.byKelas) =>
          list
            .filter((u) => u.unit_id !== 'unknown' && u.unit_nama.trim() !== '' && u.unit_nama.trim() !== '-')
            .map((u) => ({
              ...u,
              hadir_pct: u.total_records > 0 ? round1((u.hadir_count / u.total_records) * 100) : 0,
              alpa_pct: u.total_records > 0 ? round1((u.alpa_count / u.total_records) * 100) : 0,
            }));

        const mapelRisk = breakdowns.byMapel.map((m) => ({
          ...m,
          hadir_pct: m.total_records > 0 ? round1((m.hadir_count / m.total_records) * 100) : 0,
          alpa_pct: m.total_records > 0 ? round1((m.alpa_count / m.total_records) * 100) : 0,
        }));

        const dayRisk = breakdowns.byDay
          .filter((d) => d.day_of_week >= 1 && d.day_of_week <= 6)
          .map((d) => ({
            day_of_week: d.day_of_week,
            day_name: DAY_NAMES_ID[d.day_of_week] || '-',
            total_records: d.total_records,
            alpa_count: d.alpa_count,
            alpa_pct: d.total_records > 0 ? round1((d.alpa_count / d.total_records) * 100) : 0,
          }))
          .sort((a, b) => b.alpa_pct - a.alpa_pct);

        return {
          meta: {
            scope,
            label: window.label,
            start_date: window.startDate.toISOString().slice(0, 10),
            end_date: window.endDate.toISOString().slice(0, 10),
            total_students_evaluated: studentRows.length,
            total_records: currentSummary.total_records,
          },
          kpi: {
            kbm_hadir_pct: kbmRate,
            kbm_delta_pct: calculateDelta(kbmRate, prevKbmRate),
            non_kbm_hadir_pct: nonKbmRate,
            non_kbm_delta_pct: calculateDelta(nonKbmRate, prevNonKbmRate),
            at_risk_count: quadrants.Q4_AT_RISK,
            bolos_indication_count: quadrants.Q3_INDIKASI_BOLOS,
            streak_alert_count: streakAlertCount,
            attention_360_count: holistic360.attention_360_students,
          },
          holistic_360: holistic360,
          pillars,
          non_kbm_breakdown: nonKbmBreakdown,
          punctuality,
          absence_mix: absenceMix,
          quadrants,
          ews: enrichedEws,
          ews_policy: ewsPolicy,
          trend,
          disparity: {
            by_kelas: mapDisparity(breakdowns.byKelas),
            by_jurusan: mapDisparity(breakdowns.byJurusan),
          },
          mapel_risk: mapelRisk,
          day_risk: dayRisk,
        };
      },
      window.ttlSeconds
    );
  }

  /**
   * Executive Holistic Analytics — Objek Guru (KBM Mengajar + Kedisiplinan Gerbang)
   */
  static async getTeacherHolisticAnalytics(
    tenantId: string,
    query: {
      scope?: string;
      jurusan_id?: string;
    },
    dataScope?: DataScope
  ) {
    const scope = normalizeScope(query.scope);
    const window = resolveAnalyticsWindow(scope);
    const jurusanId = query.jurusan_id || undefined;
    const isTenantWide = Boolean(dataScope?.tenantWide);
    const allowedKelasIds =
      !isTenantWide && dataScope && Array.isArray(dataScope.kelasIds) && dataScope.kelasIds.length > 0
        ? dataScope.kelasIds
        : null;

    const [tenantRow, tenantTz] = await Promise.all([
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { gerbang_enabled: true },
      }),
      getTenantTimezone(tenantId),
    ]);
    const gerbangEnabled = tenantRow?.gerbang_enabled !== false;

    const scopeFingerprint = allowedKelasIds ? `k:${allowedKelasIds.slice(0, 5).join(',')}:${allowedKelasIds.length}` : 'all';
    const cacheKey = `dashboard:holistic:teacher:${tenantId}:${scope}:${jurusanId || ''}:${scopeFingerprint}:gb:${gerbangEnabled ? 1 : 0}`;

    return cacheService.getOrSet(
      cacheKey,
      async () => {
        const baseFilter = {
          tenantId,
          startDate: window.startDate,
          endDate: window.endDate,
          jurusanId,
          allowedKelasIds,
          gerbangEnabled,
          timezone: tenantTz,
        };
        const prevFilter = {
          ...baseFilter,
          startDate: window.prevStartDate,
          endDate: window.prevEndDate,
        };

        const [currentRaw, prevRaw] = await Promise.all([
          HolisticAnalyticsRepository.fetchTeacherHolisticRaw(baseFilter, window.bucketGranularity),
          HolisticAnalyticsRepository.fetchTeacherHolisticRaw(prevFilter, window.bucketGranularity),
        ]);

        const totalJpRencana = currentRaw.teachers.reduce((acc, t) => acc + t.jp_rencana, 0);
        const totalJpTerlaksana = currentRaw.teachers.reduce((acc, t) => acc + t.jp_terlaksana, 0);
        const totalJpMissed = Math.max(0, totalJpRencana - totalJpTerlaksana);
        const realisasiJpPct = totalJpRencana > 0 ? round1((totalJpTerlaksana / totalJpRencana) * 100) : null;

        const prevJpRencana = prevRaw.teachers.reduce((acc, t) => acc + t.jp_rencana, 0);
        const prevJpTerlaksana = prevRaw.teachers.reduce((acc, t) => acc + t.jp_terlaksana, 0);
        const prevRealisasiJpPct = prevJpRencana > 0 ? round1((prevJpTerlaksana / prevJpRencana) * 100) : null;

        const kbmHadirPct = computeAttendanceRate(currentRaw.totals.kbm);
        const prevKbmHadirPct = computeAttendanceRate(prevRaw.totals.kbm);

        const punctuality = computeLivePunctuality({
          totalRecords: currentRaw.totals.total_records,
          liveRecords: currentRaw.totals.live_records,
          liveLateRecords: currentRaw.totals.live_late_records,
          totalLateMinutes: currentRaw.totals.total_late_minutes,
          backfillSiswaRecords: currentRaw.totals.backfill_siswa_records,
          backfillKurikulumRecords: currentRaw.totals.backfill_kurikulum_records,
        });

        const absenceMix = computeAbsenceMix(currentRaw.totals.kbm);
        const { quadrants, teachers } = evaluateTeachersHolistic(currentRaw.teachers);
        const impactMap = buildTeacherImpactMap(currentRaw.impactMap, 15);

        const trend = currentRaw.trend.map((b) => ({
          bucket: b.bucket,
          jp_terlaksana: b.jp_terlaksana,
          jp_missed: b.jp_missed,
          hadir_pct: b.total_count > 0 ? round1((b.hadir_count / b.total_count) * 100) : 0,
        }));

        const dayRisk = currentRaw.byDay
          .filter((d) => d.day_of_week >= 1 && d.day_of_week <= 6)
          .map((d) => ({
            day_of_week: d.day_of_week,
            day_name: DAY_NAMES_ID[d.day_of_week] || '-',
            total_records: d.total_records,
            non_hadir_count: d.non_hadir_count,
            non_hadir_pct: d.total_records > 0 ? round1((d.non_hadir_count / d.total_records) * 100) : 0,
          }))
          .sort((a, b) => b.non_hadir_pct - a.non_hadir_pct);

        return {
          meta: {
            scope,
            label: window.label,
            start_date: window.startDate.toISOString().slice(0, 10),
            end_date: window.endDate.toISOString().slice(0, 10),
            total_teachers_evaluated: teachers.length,
            total_records: currentRaw.totals.total_records,
            gerbang_enabled: gerbangEnabled,
          },
          kpi: {
            realisasi_jp_pct: realisasiJpPct,
            realisasi_jp_delta_pct: calculateDelta(realisasiJpPct, prevRealisasiJpPct),
            total_jp_rencana: totalJpRencana,
            total_jp_terlaksana: totalJpTerlaksana,
            total_jp_missed: totalJpMissed,
            kbm_hadir_pct: kbmHadirPct,
            kbm_delta_pct: calculateDelta(kbmHadirPct, prevKbmHadirPct),
            affected_classes_count: new Set(impactMap.map((i) => i.kelas_id)).size,
          },
          punctuality,
          absence_mix: absenceMix,
          quadrants,
          teachers,
          impact_map: impactMap,
          trend,
          day_risk: dayRisk,
        };
      },
      window.ttlSeconds
    );
  }
}
