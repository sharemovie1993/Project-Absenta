import React, { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon,
  Trophy,
  Users,
  Clock,
  Download,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { publicPortalApi, PublicCalendarAndEkskul } from '../../../api/public-portal.api';
import { resolveProfilePhotoUrl } from '../../../lib/utils';
import { KalenderAkademikSemesterBoard } from '../../../components/kurikulum/kalender/KalenderAkademikDocumentSheet';
import type { CalendarEvent } from '../../../components/kurikulum/kalender/EventFormModal';
import { buildPublicPortalPath, resolvePublicPortalSlug } from '../../../utils/publicPortalUrl';

interface PublicPortalCalendarEkskulProps {
  data: PublicCalendarAndEkskul | null;
  schoolName: string;
  tenantSlug?: string;
}

function slugifyEskul(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const DAY_ORDER: Record<string, number> = {
  SENIN: 1,
  SELASA: 2,
  RABU: 3,
  KAMIS: 4,
  JUMAT: 5,
  SABTU: 6,
  MINGGU: 7,
};

function getDayRank(day: string): number {
  return DAY_ORDER[day.trim().toUpperCase()] ?? 99;
}

function sortDays(days: string[] = []): string[] {
  return [...days]
    .map((d) => d.trim())
    .filter(Boolean)
    .sort((a, b) => getDayRank(a) - getDayRank(b));
}

function getEarliestDayRank(days: string[] = []): number {
  const valid = days.map(getDayRank).filter((r) => r < 99);
  return valid.length > 0 ? Math.min(...valid) : 99;
}

export const PublicPortalCalendarEkskul: React.FC<PublicPortalCalendarEkskulProps> = ({
  data,
  schoolName,
  tenantSlug,
}) => {
  const defaultSemester = new Date().getMonth() >= 6 ? 'ganjil' : 'genap';
  const [selectedSemester, setSelectedSemester] = useState<'ganjil' | 'genap'>(defaultSemester);
  const queryClient = useQueryClient();
  const effectiveSlug = tenantSlug || resolvePublicPortalSlug();

  const prefetchEskul = useCallback(
    (rawKey: string) => {
      import('./PublicEskulShowcasePage').catch(() => {});
      queryClient
        .prefetchQuery({
          queryKey: ['public-eskul-detail', effectiveSlug, rawKey, 'semester', null],
          queryFn: async () => {
            const res = await publicPortalApi.getEskulDetail(effectiveSlug, rawKey, {
              range: 'semester',
              month: null,
            });
            if (!res.success || !res.data) throw new Error('Not found');
            return res.data;
          },
          staleTime: 3 * 60 * 1000,
        })
        .catch(() => {});
    },
    [queryClient, effectiveSlug]
  );

  const mappedEvents = useMemo<CalendarEvent[]>(() => {
    if (!data?.calendar) return [];
    return data.calendar.map((c) => ({
      id: c.id,
      judul: c.judul,
      jenis: c.jenis,
      tanggal_mulai: c.tanggal_mulai,
      tanggal_selesai: c.tanggal_selesai || c.tanggal_mulai,
      keterangan: c.keterangan || '',
    }));
  }, [data]);

  const { pembiasaanList, ekskulList } = useMemo(() => {
    const items = (data?.ekskul || []).filter((ek) => {
      const tipeUpper = String(ek.tipe || '').trim().toUpperCase();
      const namaTrim = String(ek.nama || '').trim();
      if (tipeUpper === 'KBM' || tipeUpper.startsWith('KBM')) return false;
      if (/^kbm(\b|\s|\d|[-_]|$)/i.test(namaTrim)) return false;
      return true;
    });
    const sortBySchedule = (a: (typeof items)[number], b: (typeof items)[number]) => {
      const dayDiff = getEarliestDayRank(a.jadwal_hari) - getEarliestDayRank(b.jadwal_hari);
      if (dayDiff !== 0) return dayDiff;
      const timeA = a.waktu_mulai && a.waktu_mulai !== '-' ? a.waktu_mulai : '99:99';
      const timeB = b.waktu_mulai && b.waktu_mulai !== '-' ? b.waktu_mulai : '99:99';
      if (timeA !== timeB) return timeA.localeCompare(timeB);
      return a.nama.localeCompare(b.nama);
    };

    const pembiasaan = items
      .filter((ek) => ek.tipe === 'PEMBIASAAN')
      .map((ek) => ({ ...ek, jadwal_hari: sortDays(ek.jadwal_hari) }))
      .sort(sortBySchedule);

    const ekskul = items
      .filter((ek) => ek.tipe !== 'PEMBIASAAN')
      .map((ek) => ({ ...ek, jadwal_hari: sortDays(ek.jadwal_hari) }))
      .sort(sortBySchedule);

    return { pembiasaanList: pembiasaan, ekskulList: ekskul };
  }, [data?.ekskul]);

  if (!data || (data.calendar.length === 0 && data.ekskul.length === 0)) {
    return null;
  }

  const handleDownloadIcs = () => {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      `PRODID:-//${schoolName}//Kalender Akademik//ID`,
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];

    for (const ev of data.calendar) {
      const dtStart = ev.tanggal_mulai.replace(/-/g, '');
      const dtEnd = ev.tanggal_selesai.replace(/-/g, '');
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${ev.id}@absenta.id`);
      lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
      lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
      lines.push(`SUMMARY:${ev.judul}`);
      if (ev.keterangan) {
        lines.push(`DESCRIPTION:${ev.keterangan.replace(/\n/g, ' ')}`);
      }
      lines.push('END:VEVENT');
    }

    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Kalender-Akademik-${schoolName.replace(/\s+/g, '-')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section id="kalender" className="py-20 bg-white border-t border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-20">
        {/* Part 1: Kalender Akademik Interaktif */}
        {data.calendar.length > 0 && (
          <div className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold">
                  <CalendarIcon className="w-3.5 h-3.5" />
                  <span>Agenda Resmi Tahun Pelajaran {data.tahun_ajaran}</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                  Kalender Akademik & Kegiatan Sekolah
                </h2>
                <p className="text-sm text-slate-500 max-w-2xl">
                  Jadwal resmi pelaksanaan ujian, kegiatan pembelajaran, praktik industri, hingga libur akademik bagi siswa dan orang tua.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleDownloadIcs}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 shadow-sm transition-all"
                >
                  <Download className="w-3.5 h-3.5 text-blue-400" />
                  <span>Sinkronkan ke Google Calendar (.ics)</span>
                </button>
              </div>
            </div>

            {/* Semester Toggle (Kalender KOSP) */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedSemester('ganjil')}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  selectedSemester === 'ganjil'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Semester Ganjil (Juli – Desember)
              </button>
              <button
                type="button"
                onClick={() => setSelectedSemester('genap')}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  selectedSemester === 'genap'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Semester Genap (Januari – Juni)
              </button>
            </div>

            {/* Komponen Kalender Akademik Resmi KOSP */}
            <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-sm">
              <KalenderAkademikSemesterBoard
                semester={selectedSemester}
                events={mappedEvents}
                tahunPelajaranNama={data.tahun_ajaran}
                responsive
              />
            </div>
          </div>
        )}

        {/* Part 2: Ekstrakurikuler & Pengembangan Karakter Siswa */}
        {data.ekskul.length > 0 && (
          <div className="space-y-8 pt-6 border-t border-slate-100">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                <Trophy className="w-3.5 h-3.5" />
                <span>Pengembangan Bakat, Minat & Karakter</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Unit Kegiatan Ekstrakurikuler & Pembiasaan
              </h2>
              <p className="text-sm text-slate-500">
                Wadah aktualisasi talenta kepemimpinan, sains terapan, olahraga, seni budaya, dan ketakwaan peserta didik.
              </p>
            </div>

            <div className="space-y-10">
              {[
                {
                  key: 'PEMBIASAAN',
                  title: 'Pembiasaan Karakter & Ketarunaan',
                  subtitle: 'Diurutkan berdasarkan hari pelaksanaan (Senin – Minggu)',
                  countLabel: `${pembiasaanList.length} Program`,
                  items: pembiasaanList,
                  isPembiasaan: true,
                },
                {
                  key: 'EKSKUL',
                  title: 'Unit Kegiatan Ekstrakurikuler',
                  subtitle: 'Diurutkan berdasarkan hari jadwal latihan (Senin – Minggu)',
                  countLabel: `${ekskulList.length} Ekskul`,
                  items: ekskulList,
                  isPembiasaan: false,
                },
              ]
                .filter((grp) => grp.items.length > 0)
                .map((grp) => (
                  <div key={grp.key} className="space-y-4">
                    <div
                      className={`flex items-center justify-between border-b pb-2.5 ${
                        grp.isPembiasaan ? 'border-amber-200/80' : 'border-emerald-200/80'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center ${
                            grp.isPembiasaan
                              ? 'bg-amber-50 border-amber-200 text-amber-600'
                              : 'bg-blue-50 border-blue-200 text-blue-600'
                          }`}
                        >
                          {grp.isPembiasaan ? (
                            <Sparkles className="w-4 h-4" />
                          ) : (
                            <BookOpen className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-slate-900">{grp.title}</h3>
                          <p className="text-xs text-slate-500">{grp.subtitle}</p>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${
                          grp.isPembiasaan
                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        }`}
                      >
                        {grp.countLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                      {grp.items.map((ek) => {
                        const hasTime = Boolean(
                          ek.waktu_mulai &&
                            ek.waktu_mulai.trim() !== '-' &&
                            ek.waktu_mulai.trim() !== ''
                        );
                        const rawEskulKey = slugifyEskul(ek.nama) || ek.id;
                        const eskulKey = encodeURIComponent(rawEskulKey);
                        const detailPath = buildPublicPortalPath(tenantSlug, `/eskul/${eskulKey}`);

                        return (
                          <Link
                            key={ek.id}
                            to={detailPath}
                            onMouseEnter={() => prefetchEskul(rawEskulKey)}
                            onFocus={() => prefetchEskul(rawEskulKey)}
                            onTouchStart={() => prefetchEskul(rawEskulKey)}
                            className={`group bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-lg hover:-translate-y-0.5 active:scale-[0.99] transition-all flex flex-col justify-between gap-4 cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                              grp.isPembiasaan ? 'hover:border-amber-400' : 'hover:border-blue-400'
                            }`}
                          >
                            <div className="space-y-3">
                              <div className="flex items-center justify-between">
                                <div
                                  className={`w-10 h-10 rounded-xl flex items-center justify-center border overflow-hidden shrink-0 ${
                                    ek.logo_url
                                      ? 'bg-white border-slate-200 p-1'
                                      : grp.isPembiasaan
                                      ? 'bg-amber-50 text-amber-600 border-amber-200'
                                      : 'bg-blue-50 text-blue-600 border-blue-200'
                                  }`}
                                >
                                  {ek.logo_url ? (
                                    <img
                                      src={resolveProfilePhotoUrl(ek.logo_url)}
                                      alt={`Logo ${ek.nama}`}
                                      loading="lazy"
                                      className="w-full h-full object-contain"
                                    />
                                  ) : grp.isPembiasaan ? (
                                    <Sparkles className="w-5 h-5" />
                                  ) : (
                                    <BookOpen className="w-5 h-5" />
                                  )}
                                </div>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                    grp.isPembiasaan
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {grp.isPembiasaan ? 'PEMBIASAAN KARAKTER' : 'EKSTRAKURIKULER'}
                                </span>
                              </div>

                              <h4
                                className={`text-sm font-bold text-slate-900 transition-colors leading-snug ${
                                  grp.isPembiasaan
                                    ? 'group-hover:text-amber-700'
                                    : 'group-hover:text-blue-600'
                                }`}
                              >
                                {ek.nama}
                              </h4>

                              <div className="space-y-1.5 text-xs text-slate-600">
                                <div className="flex items-center gap-1.5">
                                  <CalendarIcon className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                  <span className="truncate font-medium">
                                    {ek.jadwal_hari.length > 0
                                      ? `Hari: ${ek.jadwal_hari.join(', ')}`
                                      : grp.isPembiasaan
                                      ? 'Terjadwal Rutin'
                                      : 'Jadwal Menyesuaikan'}
                                  </span>
                                </div>
                                {hasTime && (
                                  <div className="flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                    <span>
                                      Pukul {ek.waktu_mulai} - {ek.waktu_selesai || 'Selesai'} WIB
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                              <span className="text-slate-600 font-semibold flex items-center gap-1">
                                <Users
                                  className={`w-3.5 h-3.5 ${
                                    grp.isPembiasaan ? 'text-amber-600' : 'text-blue-600'
                                  }`}
                                />
                                {grp.isPembiasaan ? 'Program Sekolah' : `${ek.jumlah_anggota} Anggota`}
                              </span>
                              <span
                                className={`font-bold text-[11px] group-hover:translate-x-0.5 transition-transform ${
                                  grp.isPembiasaan ? 'text-amber-700' : 'text-blue-600'
                                }`}
                              >
                                {grp.isPembiasaan ? 'Ringkasan Analitik →' : 'Profil & Anggota →'}
                              </span>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
