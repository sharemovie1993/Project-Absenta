import { defineCronJob } from '../infra/jobEngine';
import { runSaranSlaSweep } from '../modules/saran/services/saran-ops.service';

export default defineCronJob({
  name: 'saranSlaSweep',
  schedule: '*/30 * * * *', // setiap 30 menit
  async run() {
    await runSaranSlaSweep();
  },
});
