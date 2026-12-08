import { appLogger } from '@/utils/app-logger';
import { defineCronJob } from '@/infra/jobEngine';
import { waComplianceBroadcastService } from '@/modules/whatsapp/services/wa-compliance-broadcast.service';

export const COMPLIANCE_WA_BROADCAST_JOB_NAME = 'compliance-wa-broadcast-dispatcher';

/**
 * Dispatcher terjadwal (evaluasi setiap menit dalam timezone lokal tenant)
 * untuk mengirim Sapaan Bot Kepatuhan Platform ("Kemana aja nih terakhir sentuh >= 7 hari lalu") ke Grup WA sekolah.
 */
export default defineCronJob({
  name: COMPLIANCE_WA_BROADCAST_JOB_NAME,
  schedule: '*/1 * * * *',
  lockTtlSeconds: 55,
  async run() {
    const result = await waComplianceBroadcastService.dispatchDueTenantBroadcasts();
    if (result.sentCount > 0) {
      appLogger.info(
        {
          job: COMPLIANCE_WA_BROADCAST_JOB_NAME,
          processed: result.processedCount,
          sent: result.sentCount,
          skipped: result.skippedCount,
        },
        `[WaComplianceBroadcast] Berhasil mengirim ${result.sentCount} sapaan Bot Kepatuhan ke grup WA`
      );
    }
  },
});
