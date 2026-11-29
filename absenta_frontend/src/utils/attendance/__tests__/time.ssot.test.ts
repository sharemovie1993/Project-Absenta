jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(),
  useQueryClient: jest.fn(),
}));
jest.mock('@/store/authStore', () => ({
  useAuthStore: jest.fn(),
}));
jest.mock('@/hooks/useSocket', () => ({
  useSocket: jest.fn(),
}));
jest.mock('@/api/cbt.api', () => ({
  cbtApi: {},
  cbtQueryKeys: {},
}));

import {
  formatLocalTimeFromISO,
  getServerNowDate,
  getServerNowMs,
  getServerTimeOffsetMs,
  getTimezoneLabel,
  getVirtualDate,
  isSameLocalDay,
  localDateTimeInputToISO,
  syncServerClockFromTimestamp,
  toLocalDate,
} from '../time';
import { isStudentExamInFocusWindow } from '@/components/cbt/cbtModeHelper';

describe('Frontend Time SSOT, Server Clock Offset & Multi-Timezone Helpers', () => {
  let activeTz = 'Asia/Jakarta';
  let virtualDateStr: string | null = null;

  beforeEach(() => {
    activeTz = 'Asia/Jakarta';
    virtualDateStr = null;
    (window as any).__SERVER_TIME_OFFSET__ = 0;
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation((key: string) => {
      if (key === 'active_timezone') return activeTz;
      if (key === 'DEBUG_VIRTUAL_DATE') return virtualDateStr;
      return null;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    (window as any).__SERVER_TIME_OFFSET__ = 0;
  });

  it('calibrates __SERVER_TIME_OFFSET__ consistently across numeric, string, ISO, and Date inputs', () => {
    jest.useFakeTimers();
    const clientNow = new Date('2026-11-30T01:15:00.000Z').getTime(); // klien lebih cepat 15 menit
    const trueServer = new Date('2026-11-30T01:00:00.000Z').getTime();
    jest.setSystemTime(clientNow);

    syncServerClockFromTimestamp(String(trueServer));
    expect(getServerTimeOffsetMs()).toBe(15 * 60 * 1000);
    expect(getServerNowMs()).toBe(trueServer);
    expect(getVirtualDate().getTime()).toBe(trueServer);

    // Klien lebih lambat 10 menit
    const slowClient = new Date('2026-11-30T00:50:00.000Z').getTime();
    jest.setSystemTime(slowClient);
    syncServerClockFromTimestamp(new Date(trueServer).toISOString());
    expect(getServerTimeOffsetMs()).toBe(-10 * 60 * 1000);
    expect(getServerNowMs()).toBe(trueServer);
    expect(getServerNowDate().toISOString()).toBe('2026-11-30T01:00:00.000Z');
  });

  it('avoids UTC date-shift bugs for early-morning WIB schedules (06:30 WIB)', () => {
    activeTz = 'Asia/Jakarta';
    const earlyMorningWib = new Date('2026-11-29T23:30:00.000Z'); // 2026-11-30 06:30 WIB
    const nightWib = new Date('2026-11-30T15:00:00.000Z'); // 2026-11-30 22:00 WIB

    expect(toLocalDate(earlyMorningWib)).toBe('2026-11-30');
    expect(isSameLocalDay(earlyMorningWib, nightWib)).toBe(true);
    expect(formatLocalTimeFromISO('2026-11-29T23:30:00.000Z')).toBe('06:30');
    expect(getTimezoneLabel()).toBe('WIB');
  });

  it('converts datetime-local inputs & ISO timestamps accurately for WITA and WIT', () => {
    activeTz = 'Asia/Makassar';
    expect(getTimezoneLabel()).toBe('WITA');
    const witaIso = localDateTimeInputToISO('2026-11-30T08:00');
    expect(witaIso).toBe('2026-11-30T00:00:00.000Z');
    expect(formatLocalTimeFromISO(witaIso)).toBe('08:00');

    activeTz = 'Asia/Jayapura';
    expect(getTimezoneLabel()).toBe('WIT');
    const witIso = localDateTimeInputToISO('2026-11-30T09:00');
    expect(witIso).toBe('2026-11-30T00:00:00.000Z');
    expect(formatLocalTimeFromISO(witIso)).toBe('09:00');
  });

  it('uses server-calibrated clock inside isStudentExamInFocusWindow even when device clock is skewed', () => {
    jest.useFakeTimers();
    const realServerMs = new Date('2026-11-30T01:30:00.000Z').getTime(); // 08:30 WIB (masuk jam ujian)
    const skewedDeviceMs = new Date('2026-11-29T23:30:00.000Z').getTime(); // jam HP mundur 2 jam
    jest.setSystemTime(skewedDeviceMs);
    syncServerClockFromTimestamp(realServerMs);

    const exam = {
      status_peserta: 'BELUM_MULAI',
      status_jadwal: 'DRAFT',
      tanggal_mulai: '2026-11-30T01:00:00.000Z', // 08:00 WIB
      tanggal_selesai: '2026-11-30T02:30:00.000Z', // 09:30 WIB
    };

    // Jika pakai jam device mentah akan false; dengan default getServerNowMs() harus true
    expect(isStudentExamInFocusWindow(exam, skewedDeviceMs)).toBe(false);
    expect(isStudentExamInFocusWindow(exam)).toBe(true);
  });
});
