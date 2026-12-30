/**
 * 📋 Job Registry — Auto-Discovery Barrel
 *
 * Import semua job di sini. Setiap job yang di-import akan otomatis
 * mendaftar dirinya ke JobEngine via defineCronJob().
 *
 * Untuk menambah job baru:
 *   1. Buat file src/jobs/namaJob.job.ts dengan export default defineCronJob({...})
 *   2. Tambah 1 baris import di bawah ini
 *   3. SELESAI — job otomatis terjadwal dan muncul di UI
 */

// ── Observability & Maintenance ──────────────────────────────────────────────
import './alert.job';
import './failedJobCleanup.job';
import './logRetention.job';
import './metricAggregation.job';
import './tenantBackupPurge.job';
import './heartbeatSync.job';

// ── Risk & Analytics ─────────────────────────────────────────────────────────
import './ewsSnapshot.job';

// ── Billing & Subscription ────────────────────────────────────────────────────
import './subscriptionRenewal.job';
import './billingHealthScan.job';
import './licensePullSync.job';

// ── Trial & Notification ──────────────────────────────────────────────────────
import './trial-reminder.job';
import './saranSla.job';
import './trialExpiration.job';
import './trialNotification.job';

// ── Attendance ────────────────────────────────────────────────────────────────
import './attendanceAutoClose.job';
import './attendanceAutoSession.job';
import './attendanceDigest.job';

// ── Easy Tunnel ───────────────────────────────────────────────────────────────
import './customDomainVerify.job';
import './easyTunnelAutoHealing.job';

// ── Sarpras ───────────────────────────────────────────────────────────────────
import './sarprasOverdueReminder.job';

// ── Piket Guru Reminders (SaaS Dynamic Minute Dispatcher) ─────────────────────
import './piketScheduleDispatcher.job';

// ── Pembina Upacara Reminders (SaaS Dynamic Minute Dispatcher) ────────────────
import './upacaraScheduleDispatcher.job';

// ── Hubin & PKL Lifecycle ─────────────────────────────────────────────────────
import './pklStatusScheduler.job';

// ── Daily Executive Briefing (19:00 WIB Dispatcher) ───────────────────────────
import './dailyExecutiveBriefing.job';

// ── Klasemen Pendidik WA Broadcast (Dynamic Tenant Schedule) ─────────────────
import './klasemenWaBroadcast.job';

// ── Bot Kepatuhan Platform 360° WA Group Broadcast (Dynamic Tenant Schedule) ─
import './complianceWaBroadcast.job';

// ── Papan Pantau Progres Rapor WA Group Broadcast (Dynamic Tenant Schedule) ─
import './raporProgressWaBroadcast.job';

// ── Manajemen Rapat Auto-Close (12 Jam Pasca Selesai / H+1) ─────────────────
import './rapatAutoClose.job';



