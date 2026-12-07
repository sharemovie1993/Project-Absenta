import { appLogger } from '@/utils/app-logger';
import { defineCronJob } from '@/infra/jobEngine';
import { waKlasemenBroadcastService } from '@/modules/whatsapp/services/wa-klasemen-broadcast.service';

export const KLASEMEN_WA_BROADCAST_JOB_NAME = 'klasemen-wa-broadcast-dispatcher';

/**
 * Dispatcher terjadwal (evaluasi setiap menit dalam timezone lokal tenant)
 * untuk mengirim Klasemen Pendidik Top N + Smart Diff & Highlight Pergeseran ke Grup WA sekolah.
 */
export default defineCronJob({
  name: KLASEMEN_WA_BROADCAST_JOB_NAME,
  schedule: '*/1 * * * *',
  lockTtlSeconds: 55,
  async run() {
    const result = await waKlasemenBroadcastService.dispatchDueTenantBroadcasts();
    if (result.sentCount > 0) {
      appLogger.info(
        {
          job: KLASEMEN_WA_BROADCAST_JOB_NAME,
          processed: result.processedCount,
          sent: result.sentCount,
          skipped: result.skippedCount,
        },
        `[WaKlasemenBroadcast] Berhasil mengirim ${result.sentCount} siaran klasemen ke grup WA`
      );
    }
  },
});
