import { defineCronJob } from '../infra/jobEngine';
import { appLogger } from '../utils/app-logger';
import { RapatService } from '../modules/academic/rapat/services/rapat.service';

/**
 * Auto-Close Rapat Sekolah Kadaluarsa
 * Menutup otomatis rapat berstatus DIJADWALKAN / BERLANGSUNG yang sudah melewati
 * 12 jam setelah jam selesai (atau H+1 apabila jam selesai tidak diset).
 */
export default defineCronJob({
  name: 'rapatAutoClose',
  schedule: '15 * * * *', // Setiap jam menit ke-15
  lockTtlSeconds: 180,
  async run() {
    const result = await RapatService.autoCloseExpiredMeetings(undefined, true);
    if (result.closedCount > 0) {
      appLogger.info(
        {
          job: 'rapatAutoClose',
          closedCount: result.closedCount,
          affectedTenants: result.affectedTenants.length,
        },
        'rapatAutoClose: menutup rapat kadaluarsa otomatis'
      );
    }
  },
});
