import { appLogger } from '@/utils/app-logger';
import { defineCronJob } from '@/infra/jobEngine';
import { raporProgressBroadcastService } from '@/modules/rapor/services/sub/rapor-progress-broadcast.service';

export const RAPOR_PROGRESS_WA_BROADCAST_JOB_NAME = 'rapor-progress-wa-broadcast-dispatcher';

/**
 * Dispatcher terjadwal (evaluasi setiap menit dalam timezone lokal tenant)
 * untuk mengirim ringkasan progres input nilai rapor + tautan publik bertoken ke Grup WA sekolah.
 */
export default defineCronJob({
  name: RAPOR_PROGRESS_WA_BROADCAST_JOB_NAME,
  schedule: '*/1 * * * *',
  lockTtlSeconds: 55,
  async run() {
    const result = await raporProgressBroadcastService.dispatchDueTenantBroadcasts();
    if (result.sentCount > 0) {
      appLogger.info(
        {
          job: RAPOR_PROGRESS_WA_BROADCAST_JOB_NAME,
          processed: result.processedCount,
          sent: result.sentCount,
          skipped: result.skippedCount,
        },
        `[RaporProgressBroadcast] Berhasil mengirim ${result.sentCount} siaran papan pantau rapor ke Grup WA`
      );
    }
  },
});
