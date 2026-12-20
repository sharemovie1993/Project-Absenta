/**
 * dailyExecutiveBriefing.job.ts
 * Cron Job otomatis pengiriman Daily Executive Briefing ke Kepala Sekolah setiap pukul 19:00 WIB.
 *
 * Logika:
 * 1. Berjalan setiap hari pada jam 19:00 WIB (0 19 * * *).
 * 2. Memindai seluruh tenant aktif yang memiliki WhatsApp Gateway terhubung.
 * 3. Menghasilkan ringkasan eksekutif makro lintas divisi (Kesiswaan, KBM, PKL, dll).
 * 4. Menghasilkan token publik aman (TTL 48 jam) dan mengirimkannya via WhatsApp ke Kepala Sekolah.
 */

import { Hari } from '@prisma/client';
import { defineCronJob } from '../infra/jobEngine';
import { appLogger } from '../utils/app-logger';
import { prisma } from '../utils/prisma';
import { dailyBriefingService } from '../modules/daily-briefing/services/daily-briefing.service';
import { WhatsappService } from '../modules/whatsapp/services/whatsapp.service';
import { resolveKbmOperationalFilter } from '../modules/attendance/helpers/kbm-operational-period.helper';

const whatsappService = new WhatsappService();

const DAY_INDEX_TO_HARI: Hari[] = [
  'MINGGU',
  'SENIN',
  'SELASA',
  'RABU',
  'KAMIS',
  'JUMAT',
  'SABTU',
];

function getTodayWibInfo(): { dateOnlyUtc: Date; ymd: string; hariEnum: Hari } {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const y = nowWib.getUTCFullYear();
  const m = String(nowWib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nowWib.getUTCDate()).padStart(2, '0');
  const ymd = `${y}-${m}-${d}`;
  const dateOnlyUtc = new Date(`${ymd}T00:00:00.000Z`);
  const hariEnum = DAY_INDEX_TO_HARI[dateOnlyUtc.getUTCDay()];
  return { dateOnlyUtc, ymd, hariEnum };
}

export default defineCronJob({
  name: 'dailyExecutiveBriefing',
  schedule: '0 19 * * *', // Dievaluasi setiap hari pukul 19:00 WIB, namun selektif hanya hari sekolah efektif
  lockTtlSeconds: 300,    // Lock 5 menit untuk batch processing
  async run() {
    const { dateOnlyUtc, ymd, hariEnum } = getTodayWibInfo();
    appLogger.info(
      { job: 'dailyExecutiveBriefing', tanggal: ymd, hari: hariEnum },
      `Memulai siklus Daily Executive Briefing (19:00 WIB) · ${hariEnum}, ${ymd}...`
    );

    try {
      const activeTenants = await prisma.tenant.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true, name: true, hari_sekolah: true },
      });

      appLogger.info(
        { job: 'dailyExecutiveBriefing', count: activeTenants.length },
        `Memproses ${activeTenants.length} tenant aktif...`
      );

      let successCount = 0;
      let skippedCount = 0;
      let failedCount = 0;

      for (const tenant of activeTenants) {
        try {
          // Guard 1: Cek Hari Sekolah Tenant (default Senin-Jumat jika kosong)
          const effectiveSchoolDays: Hari[] =
            Array.isArray(tenant.hari_sekolah) && tenant.hari_sekolah.length > 0
              ? tenant.hari_sekolah
              : ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT'];

          if (!effectiveSchoolDays.includes(hariEnum)) {
            skippedCount++;
            appLogger.info(
              { job: 'dailyExecutiveBriefing', tenantId: tenant.id, hari: hariEnum },
              `[Briefing] Dilewati untuk ${tenant.name}: ${hariEnum} bukan hari sekolah.`
            );
            continue;
          }

          // Guard 2: Cek Kejadian Khusus Global (Libur Darurat / Non-KBM Global)
          const globalLibur = await prisma.absensiKejadianKhusus.findFirst({
            where: {
              tenant_id: tenant.id,
              tanggal: dateOnlyUtc,
              kelas_id: null,
              mode_kejadian: { in: ['LIBUR', 'NON_KBM'] },
            },
            select: { keterangan: true, mode_kejadian: true },
          });
          if (globalLibur) {
            skippedCount++;
            appLogger.info(
              { job: 'dailyExecutiveBriefing', tenantId: tenant.id, reason: globalLibur.keterangan, mode: globalLibur.mode_kejadian },
              `[Briefing] Dilewati untuk ${tenant.name}: Sekolah ${globalLibur.mode_kejadian} global (${globalLibur.keterangan || 'Kejadian Khusus'}).`
            );
            continue;
          }

          // Guard 3: Cek Kalender Akademik (Hari Libur / Cuti Bersama / Non-KBM Terjadwal)
          const academicHoliday = await prisma.kalenderAkademik.findFirst({
            where: {
              tenant_id: tenant.id,
              tanggal_mulai: { lte: dateOnlyUtc },
              tanggal_selesai: { gte: dateOnlyUtc },
              OR: [
                { jenis: { startsWith: 'LIBUR' } },
                { jenis: { startsWith: 'CUTI' } },
                { jenis: { in: ['NON_KBM', 'PEMBAGIAN_RAPOR', 'CLASSMEETING'] } },
              ],
            },
            select: { judul: true, jenis: true },
          });
          if (academicHoliday) {
            skippedCount++;
            appLogger.info(
              { job: 'dailyExecutiveBriefing', tenantId: tenant.id, holiday: academicHoliday.judul, jenis: academicHoliday.jenis },
              `[Briefing] Dilewati untuk ${tenant.name}: Agenda non-KBM/Libur Kalender Akademik (${academicHoliday.judul} - ${academicHoliday.jenis}).`
            );
            continue;
          }

          // Guard 4: Cek Periode Operasional KBM (Jadwal NON_KBM seluruh sekolah)
          const globalNonKbmPeriod = await prisma.periodeOperasionalKbm.findFirst({
            where: {
              tenant_id: tenant.id,
              aktif: true,
              tipe: 'NON_KBM',
              target_semua_kelas: true,
              tanggal_mulai: { lte: dateOnlyUtc },
              tanggal_selesai: { gte: dateOnlyUtc },
            },
            select: { nama: true, tipe: true },
          });
          if (globalNonKbmPeriod) {
            skippedCount++;
            appLogger.info(
              { job: 'dailyExecutiveBriefing', tenantId: tenant.id, period: globalNonKbmPeriod.nama },
              `[Briefing] Dilewati untuk ${tenant.name}: Periode Operasional Non-KBM aktif (${globalNonKbmPeriod.nama}).`
            );
            continue;
          }

          // Guard 5: SSOT Ketersediaan Jadwal KBM Aktif Hari Ini (setelah difilter Periode PKL/Blok/Non-KBM & CBT)
          const activeYear = await prisma.tahunPelajaran.findFirst({
            where: { tenant_id: tenant.id, is_active: true },
            select: { id: true },
          });
          const activeSemester = activeYear
            ? await prisma.semester.findFirst({
                where: { tenant_id: tenant.id, is_active: true, tahun_pelajaran_id: activeYear.id },
                select: { id: true },
              })
            : null;

          if (activeYear && activeSemester) {
            const [rawKbmSchedules, kbmOpFilter] = await Promise.all([
              prisma.jadwalKBM.findMany({
                where: {
                  tenant_id: tenant.id,
                  tahun_pelajaran_id: activeYear.id,
                  semester_id: activeSemester.id,
                  hari: hariEnum,
                  jenis_kegiatan: 'KBM',
                  Kelas: { is_active: true },
                },
                include: {
                  Kelas: { select: { id: true, tingkat: true } },
                  Mapel: { select: { id: true, nama_mapel: true, kelompok_mapel: true } },
                },
              }),
              resolveKbmOperationalFilter(tenant.id, ymd),
            ]);

            const activeKbmSchedules = kbmOpFilter.filterActiveSchedules(rawKbmSchedules);
            if (activeKbmSchedules.length === 0) {
              skippedCount++;
              appLogger.info(
                {
                  job: 'dailyExecutiveBriefing',
                  tenantId: tenant.id,
                  hari: hariEnum,
                  rawCount: rawKbmSchedules.length,
                },
                `[Briefing] Dilewati untuk ${tenant.name}: Tidak ada jadwal KBM aktif pada ${hariEnum}, ${ymd} (raw=${rawKbmSchedules.length}, setelah filter Non-KBM/PKL/CBT=0).`
              );
              continue;
            }
          }

          // Guard 6: Cek apakah WA Gateway aktif untuk tenant ini
          const waConfig = await whatsappService.getConfig(tenant.id);
          if (!waConfig || !waConfig.is_active) {
            skippedCount++;
            continue;
          }

          // Kirim laporan harian ke Kepala Sekolah
          const result = await dailyBriefingService.sendBriefingViaWhatsapp(
            tenant.id,
            'KEPALA_SEKOLAH'
          );

          if (result.success) {
            successCount++;
            appLogger.info(
              { job: 'dailyExecutiveBriefing', tenantId: tenant.id, recipient: result.recipient },
              `[Briefing] Berhasil dikirim ke Kepsek ${tenant.name} (${result.recipient})`
            );
          } else {
            failedCount++;
            appLogger.warn(
              { job: 'dailyExecutiveBriefing', tenantId: tenant.id, reason: result.message },
              `[Briefing] Dilewati / Gagal untuk ${tenant.name}: ${result.message}`
            );
          }
        } catch (err: any) {
          failedCount++;
          appLogger.error(
            { job: 'dailyExecutiveBriefing', tenantId: tenant.id, err: err.message },
            `[Briefing] Error saat memproses tenant ${tenant.name}`
          );
        }
      }

      appLogger.info(
        { job: 'dailyExecutiveBriefing', successCount, skippedCount, failedCount },
        `Siklus Daily Executive Briefing selesai: ${successCount} terkirim, ${skippedCount} dilewati, ${failedCount} gagal.`
      );
    } catch (error: any) {
      appLogger.error({ job: 'dailyExecutiveBriefing', err: error.message }, 'Gagal menjalankan dailyExecutiveBriefing job');
    }
  },
});

/**
 * Pemicu manual siklus briefing (dapat dipanggil dari controller atau testing)
 */
export async function runDailyExecutiveBriefingCycle() {
  const { jobEngine } = await import('../infra/jobEngine');
  await jobEngine.triggerJob('dailyExecutiveBriefing');
}
