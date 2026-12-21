import React, { useMemo } from 'react';
import {
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
  type PrintHeaderTenantInfo,
} from '@/components/ui/PrintHeader';
import type { CalendarEvent } from './EventFormModal';
import { formatDate } from '@/utils/layoutUtils';
import { cn } from '@/lib/utils';

export interface KalenderAkademikDocumentSheetProps {
  semester: 'ganjil' | 'genap';
  events: CalendarEvent[];
  tahunPelajaranNama?: string;
  tahunPelajaranId?: string;
  tenantInfo?: PrintHeaderTenantInfo;
  showKop?: boolean;
  showLogoDaerah?: boolean;
  showLogoSekolah?: boolean;
  wakaKurikulumNama?: string;
  wakaKurikulumNip?: string;
  kepalaSekolahNama?: string;
  kepalaSekolahNip?: string;
  kotaTitimangsa?: string;
  titimangsaDate?: string;
  pageNumber?: number;
  totalPages?: number;
}

interface MonthDef {
  name: string;
  year: number;
  monthIndex: number;
}

function formatDateToYYYYMMDD(d: Date | string): string {
  const dateObj = new Date(d);
  if (Number.isNaN(dateObj.getTime())) return '';
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseSchoolYear(tpNama?: string): { startYear: number; endYear: number } {
  if (tpNama) {
    const match = tpNama.match(/(\d{4})\s*[/-]\s*(\d{4})/);
    if (match) {
      return { startYear: parseInt(match[1], 10), endYear: parseInt(match[2], 10) };
    }
    const singleMatch = tpNama.match(/(\d{4})/);
    if (singleMatch) {
      const y = parseInt(singleMatch[1], 10);
      return { startYear: y, endYear: y + 1 };
    }
  }
  const now = new Date();
  const currentYear = now.getFullYear();
  const startYear = now.getMonth() >= 6 ? currentYear : currentYear - 1;
  return { startYear, endYear: startYear + 1 };
}

function buildMonthDays(year: number, monthIndex: number): (number | null)[] {
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const adjFirstDay = firstDay === 0 ? 6 : firstDay - 1;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const days: (number | null)[] = [];
  for (let i = 0; i < adjFirstDay; i++) days.push(null);
  for (let d = 1; d <= daysInMonth; d++) days.push(d);
  while (days.length < 42) days.push(null);
  return days;
}

function getEventsOnDate(events: CalendarEvent[], year: number, monthIndex: number, day: number): CalendarEvent[] {
  const dateStr = formatDateToYYYYMMDD(new Date(year, monthIndex, day));
  return (events || []).filter((e) => {
    const startStr = formatDateToYYYYMMDD(e.tanggal_mulai);
    const endStr = formatDateToYYYYMMDD(e.tanggal_selesai || e.tanggal_mulai);
    return dateStr >= startStr && dateStr <= endStr;
  });
}

function getDayCellStyle(dayEvents: CalendarEvent[], isSunday: boolean): { bgClass: string; textClass: string } {
  if (dayEvents.length > 0) {
    if (dayEvents.some((e) => e.jenis === 'LIBUR_NASIONAL')) {
      return { bgClass: 'bg-red-500 font-black', textClass: 'text-white' };
    }
    if (dayEvents.some((e) => e.jenis === 'LIBUR_SEKOLAH')) {
      return { bgClass: 'bg-amber-400 font-black', textClass: 'text-slate-950' };
    }
    if (dayEvents.some((e) => e.jenis === 'PTS' || e.jenis === 'PAS')) {
      return { bgClass: 'bg-blue-600 font-black', textClass: 'text-white' };
    }
    if (dayEvents.some((e) => e.jenis === 'KEGIATAN')) {
      return { bgClass: 'bg-emerald-600 font-black', textClass: 'text-white' };
    }
    return { bgClass: 'bg-slate-500 font-bold', textClass: 'text-white' };
  }
  if (isSunday) {
    return { bgClass: 'bg-red-50/70', textClass: 'text-red-600 font-bold' };
  }
  return { bgClass: 'bg-white', textClass: 'text-slate-800' };
}

function getJenisLabel(jenis: string): string {
  switch (jenis) {
    case 'LIBUR_NASIONAL':
      return 'Libur Nasional';
    case 'LIBUR_SEKOLAH':
      return 'Libur Sekolah';
    case 'PTS':
      return 'STS';
    case 'PAS':
      return 'SAS';
    case 'KEGIATAN':
      return 'Kegiatan Sekolah';
    case 'MINGGU_EFEKTIF':
      return 'Minggu Efektif';
    default:
      return 'Lainnya';
  }
}

const DAY_NAMES = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

const PrintMonthCard: React.FC<{ month: MonthDef; events: CalendarEvent[] }> = React.memo(
  ({ month, events }) => {
    const days = useMemo(() => buildMonthDays(month.year, month.monthIndex), [month.year, month.monthIndex]);

    return (
      <div className="border border-black/40 rounded overflow-hidden flex flex-col bg-white">
        <div className="bg-slate-800 text-white text-center font-bold uppercase py-1 text-[10px]">
          {month.name} {month.year}
        </div>
        <div className="grid grid-cols-7 border-b border-black/20 bg-slate-100 text-[8.5px] font-bold text-center text-slate-700">
          {DAY_NAMES?.map((dn, idx) => (
            <div key={dn} className={cn('py-0.5', idx === 6 && 'text-red-600')}>
              {dn}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 text-center text-[8.5px]">
          {days?.map((day, idx) => {
            const isSunday = idx % 7 === 6;
            if (!day) {
              return <div key={idx} className="py-0.5 border-t border-black/5 bg-slate-50/40">&nbsp;</div>;
            }
            const dayEvents = getEventsOnDate(events, month.year, month.monthIndex, day);
            const { bgClass, textClass } = getDayCellStyle(dayEvents, isSunday);
            const tooltip = dayEvents.length > 0 ? dayEvents.map((e) => e.judul).join(' • ') : undefined;
            return (
              <div
                key={idx}
                title={tooltip}
                className={cn('py-0.5 border-t border-black/5', bgClass, textClass, tooltip && 'cursor-help')}
              >
                {day}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
);
PrintMonthCard.displayName = 'PrintMonthCard';

export interface KalenderAkademikSemesterBoardProps {
  semester: 'ganjil' | 'genap';
  events: CalendarEvent[];
  tahunPelajaranNama?: string;
  /** Gunakan grid responsif untuk tampilan Web Sekolah; false untuk lembar cetak A4 KOSP. */
  responsive?: boolean;
}

export const KalenderAkademikSemesterBoard: React.FC<KalenderAkademikSemesterBoardProps> = React.memo(
  ({ semester, events = [], tahunPelajaranNama = '2025/2026', responsive = false }) => {
    const { startYear, endYear } = useMemo(() => parseSchoolYear(tahunPelajaranNama), [tahunPelajaranNama]);

    const months = useMemo<MonthDef[]>(() => {
      if (semester === 'ganjil') {
        return [
          { name: 'Juli', year: startYear, monthIndex: 6 },
          { name: 'Agustus', year: startYear, monthIndex: 7 },
          { name: 'September', year: startYear, monthIndex: 8 },
          { name: 'Oktober', year: startYear, monthIndex: 9 },
          { name: 'November', year: startYear, monthIndex: 10 },
          { name: 'Desember', year: startYear, monthIndex: 11 },
        ];
      }
      return [
        { name: 'Januari', year: endYear, monthIndex: 0 },
        { name: 'Februari', year: endYear, monthIndex: 1 },
        { name: 'Maret', year: endYear, monthIndex: 2 },
        { name: 'April', year: endYear, monthIndex: 3 },
        { name: 'Mei', year: endYear, monthIndex: 4 },
        { name: 'Juni', year: endYear, monthIndex: 5 },
      ];
    }, [semester, startYear, endYear]);

    const semesterEvents = useMemo(() => {
      const rangeStart = semester === 'ganjil' ? `${startYear}-07-01` : `${endYear}-01-01`;
      const rangeEnd = semester === 'ganjil' ? `${startYear}-12-31` : `${endYear}-06-30`;
      return (events || [])
        .filter((ev) => {
          const s = formatDateToYYYYMMDD(ev.tanggal_mulai);
          const e = formatDateToYYYYMMDD(ev.tanggal_selesai || ev.tanggal_mulai);
          return e >= rangeStart && s <= rangeEnd;
        })
        .sort((a, b) => formatDateToYYYYMMDD(a.tanggal_mulai).localeCompare(formatDateToYYYYMMDD(b.tanggal_mulai)));
    }, [events, semester, startYear, endYear]);

    const semesterLabel = semester === 'ganjil' ? 'SEMESTER GANJIL' : 'SEMESTER GENAP';

    return (
      <div>
        {/* Grid 6 Bulan */}
        <div
          className={cn(
            'grid gap-2.5 my-2.5',
            responsive ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4' : 'grid-cols-3'
          )}
        >
          {months?.map((m) => (
            <PrintMonthCard key={`${m.name}-${m.year}`} month={m} events={events} />
          ))}
        </div>

        {/* Legenda Warna */}
        <div
          className={cn(
            'flex flex-wrap items-center justify-center gap-3 py-1.5 px-2 border border-black/20 rounded bg-slate-50 font-bold text-black mb-2.5',
            responsive ? 'text-xs py-2.5 px-4 gap-5' : 'text-[8.5px]'
          )}
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-500 inline-block" /> Libur Nasional
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block" /> Libur Sekolah
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" /> STS / SAS
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" /> Kegiatan Sekolah
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-50 border border-red-300 inline-block" /> Hari Minggu
          </span>
        </div>

        {/* Tabel Agenda Semester */}
        <div className="border border-black/30 rounded overflow-hidden my-2">
          <div
            className={cn(
              'bg-slate-100 px-3 py-1.5 font-bold text-black border-b border-black/20 flex items-center justify-between',
              responsive ? 'text-xs' : 'text-[10px]'
            )}
          >
            <span className="uppercase">AGENDA &amp; KEGIATAN {semesterLabel}</span>
            <span className={cn('font-normal text-slate-600', responsive ? 'text-[11px]' : 'text-[9px]')}>
              {semesterEvents.length} Kegiatan Terjadwal
            </span>
          </div>
          {semesterEvents.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500 italic bg-white">
              Tidak ada event khusus yang tercatat pada {semesterLabel}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className={cn('w-full border-collapse bg-white', responsive ? 'text-xs' : 'text-[9px]')}>
                <thead>
                  <tr className="bg-slate-50 text-black border-b border-black/20">
                    <th className="p-1.5 text-center w-8 border-r border-black/20">No</th>
                    <th className="p-1.5 text-left w-40 border-r border-black/20">Rentang Tanggal</th>
                    <th className="p-1.5 text-left border-r border-black/20">Agenda / Kegiatan Sekolah</th>
                    <th className="p-1.5 text-center w-28 border-r border-black/20">Kategori</th>
                    <th className="p-1.5 text-left w-44">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {semesterEvents?.map((ev, idx) => (
                    <tr key={ev.id || idx} className="border-b border-black/10 text-black last:border-b-0">
                      <td className="p-1.5 text-center border-r border-black/10">{idx + 1}</td>
                      <td className="p-1.5 border-r border-black/10 font-medium">
                        {formatDate(ev.tanggal_mulai)}
                        {ev.tanggal_selesai && ev.tanggal_selesai !== ev.tanggal_mulai
                          ? ` s.d. ${formatDate(ev.tanggal_selesai)}`
                          : ''}
                      </td>
                      <td className="p-1.5 border-r border-black/10 font-bold">{ev.judul}</td>
                      <td
                        className={cn(
                          'p-1.5 text-center border-r border-black/10 uppercase font-semibold',
                          responsive ? 'text-[10px]' : 'text-[8px]'
                        )}
                      >
                        {getJenisLabel(ev.jenis)}
                      </td>
                      <td className={cn('p-1.5 text-slate-700 italic', responsive ? 'text-[11px]' : 'text-[8px]')}>
                        {ev.keterangan || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }
);
KalenderAkademikSemesterBoard.displayName = 'KalenderAkademikSemesterBoard';

export const KalenderAkademikDocumentSheet: React.FC<KalenderAkademikDocumentSheetProps> = React.memo(
  ({
    semester,
    events = [],
    tahunPelajaranNama = '2025/2026',
    tahunPelajaranId,
    tenantInfo,
    showKop = true,
    showLogoDaerah = true,
    showLogoSekolah = true,
    wakaKurikulumNama = 'Wakasek Bidang Kurikulum',
    wakaKurikulumNip = '-',
    kepalaSekolahNama = 'Kepala Sekolah',
    kepalaSekolahNip = '-',
    kotaTitimangsa = 'Purwakarta',
    titimangsaDate,
    pageNumber = 1,
    totalPages = 1,
  }) => {
    const { startYear, endYear } = useMemo(() => parseSchoolYear(tahunPelajaranNama), [tahunPelajaranNama]);

    const resolvedDate =
      titimangsaDate ||
      (semester === 'ganjil' ? `14 Juli ${startYear}` : `5 Januari ${endYear}`);
    const semesterLabel = semester === 'ganjil' ? 'SEMESTER GANJIL' : 'SEMESTER GENAP';
    const rangeLabel =
      semester === 'ganjil' ? `JULI - DESEMBER ${startYear}` : `JANUARI - JUNI ${endYear}`;

    return (
      <PrintDocumentSheet
        orientation="portrait"
        pageNumber={pageNumber}
        totalPages={totalPages}
        footerText={`Kalender Akademik Sekolah TP ${tahunPelajaranNama} — ${semester === 'ganjil' ? 'Semester Ganjil' : 'Semester Genap'}`}
        style={{ letterSpacing: 'normal' }}
      >
        {showKop && (
          <PrintHeader
            variant="portrait"
            tenantInfo={tenantInfo}
            showLogoDaerah={showLogoDaerah}
            showLogoSekolah={showLogoSekolah}
            className="mb-2"
          />
        )}

        <div className="text-center my-2.5 space-y-0.5">
          <h1 className="text-sm font-black uppercase text-black">
            KALENDER AKADEMIK &amp; PENDIDIKAN SEKOLAH
          </h1>
          <p className="text-xs font-bold text-black uppercase">
            {semesterLabel} — TAHUN PELAJARAN {tahunPelajaranNama} ({rangeLabel})
          </p>
        </div>

        <KalenderAkademikSemesterBoard
          semester={semester}
          events={events}
          tahunPelajaranNama={tahunPelajaranNama}
        />

        <div className="pt-1 mt-3 break-inside-avoid text-black">
          <UniversalDocumentSignatures
            layout="dual_unit_kepsek"
            tahunPelajaranId={tahunPelajaranId}
            titimangsaCity={kotaTitimangsa}
            titimangsaDate={resolvedDate}
            overrideSignerLeft={{
              roleTitle: 'Wakasek Bidang Kurikulum',
              personName: wakaKurikulumNama,
              nip: wakaKurikulumNip,
            }}
            overrideSignerRight={{
              personName: kepalaSekolahNama,
              nip: kepalaSekolahNip,
            }}
            spacingHeightMm={14}
          />
        </div>
      </PrintDocumentSheet>
    );
  }
);

KalenderAkademikDocumentSheet.displayName = 'KalenderAkademikDocumentSheet';
export default KalenderAkademikDocumentSheet;
