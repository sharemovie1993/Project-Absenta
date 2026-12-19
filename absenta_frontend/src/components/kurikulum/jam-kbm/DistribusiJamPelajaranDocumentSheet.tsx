import React, { useMemo } from 'react';
import {
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
  type PrintHeaderTenantInfo,
} from '@/components/ui/PrintHeader';
import { cn } from '@/lib/utils';
import type { ShiftConfig, ShiftItem, TimeSlot, BreakItem } from './JamKBMTypes';

export interface DistribusiJamPelajaranDocumentSheetProps {
  shift: ShiftItem;
  isMultiShift?: boolean;
  includeSaturday?: boolean;
  groupIdenticalDays?: boolean;
  tahunPelajaranNama?: string;
  tahunPelajaranId?: string;
  semesterNama?: string;
  tenantInfo?: PrintHeaderTenantInfo;
  showKop?: boolean;
  showLogoDaerah?: boolean;
  showLogoSekolah?: boolean;
  wakaKurikulumNama?: string;
  wakaKurikulumNip?: string;
  kepalaSekolahNama?: string;
  kepalaSekolahNip?: string;
  kotaTitimangsa?: string;
  tanggalTitimangsa?: string;
  pageNumber?: number;
  totalPages?: number;
}

const ALL_DAYS = [
  { key: 'SENIN', label: 'Senin' },
  { key: 'SELASA', label: 'Selasa' },
  { key: 'RABU', label: 'Rabu' },
  { key: 'KAMIS', label: 'Kamis' },
  { key: 'JUMAT', label: "Jum'at" },
  { key: 'SABTU', label: 'Sabtu' },
] as const;

interface DayTimelineItem {
  type: 'SLOT' | 'BREAK';
  slotNum?: number;
  duration?: number;
  start: string;
  end: string;
}

interface DayGroup {
  dayLabel: string;
  subLabel?: string;
  items: DayTimelineItem[];
  duration: number;
}

/**
 * Helper SSOT: Deteksi otomatis Single Shift (1 lembar) vs Multi Shift (2+ lembar)
 */
export function resolveActiveShiftsForPrint(shiftConfig?: ShiftConfig | null): {
  isMultiShift: boolean;
  shifts: ShiftItem[];
} {
  const list = shiftConfig?.shifts || [];
  const isMultiShift =
    shiftConfig?.operational_mode === 'MULTI' ||
    (shiftConfig?.operational_mode !== 'SINGLE' && list.length > 1);

  if (isMultiShift && list.length > 1) {
    return { isMultiShift: true, shifts: list };
  }
  return {
    isMultiShift: false,
    shifts: [
      list[0] || {
        id: 'reguler',
        name: 'Reguler',
        slot_duration: 45,
        slots: [],
        breaks: [],
      },
    ],
  };
}

function getDaySchedule(shift: ShiftItem, dayKey: string) {
  if (!shift) return { slots: [] as TimeSlot[], breaks: [] as BreakItem[], duration: 45 };
  if (shift.day_patterns?.[dayKey]) {
    const dp = shift.day_patterns[dayKey];
    return {
      slots: dp.slots && dp.slots.length > 0 ? dp.slots : shift.slots || [],
      breaks: dp.breaks ?? shift.breaks ?? [],
      duration: dp.slot_duration ?? shift.slot_duration ?? 45,
    };
  }
  return {
    slots: shift.slots || [],
    breaks: shift.breaks || [],
    duration: shift.slot_duration || 45,
  };
}

function getDayTimelineItems(shift: ShiftItem, dayKey: string): DayTimelineItem[] {
  const sch = getDaySchedule(shift, dayKey);
  const items: DayTimelineItem[] = [];
  const slots = sch.slots || [];

  slots.forEach((slot, idx) => {
    items.push({
      type: 'SLOT',
      slotNum: slot.slot,
      start: slot.start,
      end: slot.end,
      duration: sch.duration,
    });

    const brk = (sch.breaks || []).find((b) => b.afterSlot === slot.slot);
    if (brk) {
      const nextSlot = slots[idx + 1];
      items.push({
        type: 'BREAK',
        duration: brk.duration,
        start: slot.end,
        end: nextSlot ? nextSlot.start : '',
      });
    }
  });

  return items;
}

function formatDayGroupLabel(days: Array<{ key: string; label: string }>): string {
  if (days.length === 1) return days[0].label.toUpperCase();
  if (days.length === 2) return `${days[0].label.toUpperCase()} & ${days[1].label.toUpperCase()}`;

  const dayIndices = days?.map((d) => ALL_DAYS.findIndex((ad) => ad.key === d.key)) || [];
  let isConsecutive = true;
  for (let i = 1; i < dayIndices.length; i++) {
    if (dayIndices[i] !== dayIndices[i - 1] + 1) {
      isConsecutive = false;
      break;
    }
  }
  if (isConsecutive) {
    return `${days[0].label.toUpperCase()} – ${days[days.length - 1].label.toUpperCase()}`;
  }
  return days?.map((d) => d.label.toUpperCase()).join(', ') || '';
}

export const DistribusiJamPelajaranDocumentSheet: React.FC<DistribusiJamPelajaranDocumentSheetProps> = React.memo(
  ({
    shift,
    isMultiShift = false,
    includeSaturday,
    groupIdenticalDays = true,
    tahunPelajaranNama = '2025/2026',
    tahunPelajaranId,
    semesterNama = '',
    tenantInfo,
    showKop = true,
    showLogoDaerah = true,
    showLogoSekolah = true,
    wakaKurikulumNama = 'Wakasek Bidang Kurikulum',
    wakaKurikulumNip = '-',
    kepalaSekolahNama = 'Kepala Sekolah',
    kepalaSekolahNip = '-',
    kotaTitimangsa = 'Purwakarta',
    tanggalTitimangsa,
    pageNumber = 1,
    totalPages = 1,
  }) => {
    const resolvedIncludeSaturday = useMemo(() => {
      if (typeof includeSaturday === 'boolean') return includeSaturday;
      if (tenantInfo?.hari_sekolah === 6) return true;
      const sat = shift?.day_patterns?.['SABTU'];
      return Boolean(sat && sat.slots && sat.slots.length > 0);
    }, [includeSaturday, tenantInfo?.hari_sekolah, shift]);

    const dayGroups = useMemo<DayGroup[]>(() => {
      const activeDays = resolvedIncludeSaturday
        ? [...ALL_DAYS]
        : ALL_DAYS.filter((d) => d.key !== 'SABTU');

      if (!groupIdenticalDays) {
        return activeDays
          ?.map((d) => {
            const sch = getDaySchedule(shift, d.key);
            return {
              dayLabel: d.label.toUpperCase(),
              items: getDayTimelineItems(shift, d.key),
              duration: sch.duration,
            };
          })
          .filter((g) => g.items.length > 0) || [];
      }

      const grouped: Array<{
        sig: string;
        days: Array<{ key: string; label: string }>;
        items: DayTimelineItem[];
        duration: number;
      }> = [];

      activeDays.forEach((d) => {
        const sch = getDaySchedule(shift, d.key);
        const items = getDayTimelineItems(shift, d.key);
        if (items.length === 0) return;
        const sig = JSON.stringify(items);
        const existing = grouped.find((g) => g.sig === sig);
        if (existing) {
          existing.days.push({ key: d.key, label: d.label });
        } else {
          grouped.push({
            sig,
            days: [{ key: d.key, label: d.label }],
            items,
            duration: sch.duration,
          });
        }
      });

      return (
        grouped?.map((g) => ({
          dayLabel: formatDayGroupLabel(g.days),
          subLabel: g.days.length > 2 ? g.days?.map((d) => d.label).join(', ') : undefined,
          items: g.items,
          duration: g.duration,
        })) || []
      );
    }, [shift, resolvedIncludeSaturday, groupIdenticalDays]);

    const resolvedDate =
      tanggalTitimangsa ||
      new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

    return (
      <PrintDocumentSheet
        orientation="portrait"
        pageNumber={pageNumber}
        totalPages={totalPages}
        footerText={`Pedoman Resmi Distribusi Jam Pelajaran KBM — ${tenantInfo?.name || 'Satuan Pendidikan'}`}
        className="text-black font-serif !p-4 sm:!p-5 print:!border-none print:!shadow-none"
        style={{ letterSpacing: 'normal' }}
      >
        {showKop && (
          <PrintHeader
            variant="portrait"
            showLogoDaerah={showLogoDaerah}
            showLogoSekolah={showLogoSekolah}
            tenantInfo={tenantInfo}
            className="mb-2"
          />
        )}

        <div className="text-center mb-2.5">
          <h2 className="text-xs sm:text-sm font-black uppercase underline">
            DISTRIBUSI JAM PELAJARAN (JP) &amp; WAKTU BEL KBM
          </h2>
          <p className="text-[10px] font-bold uppercase mt-0.5">
            TAHUN PELAJARAN {tahunPelajaranNama}{' '}
            {semesterNama ? `– SEMESTER ${semesterNama.toUpperCase()}` : ''}
          </p>
          {isMultiShift && (
            <div className="inline-block mt-1 px-2.5 py-0.5 rounded-md border border-black text-[9px] font-black uppercase bg-slate-50">
              {shift.name}
            </div>
          )}
        </div>

        {/* Tabel Distribusi Jam Pelajaran */}
        <div className="w-full border border-black mb-2.5 overflow-hidden text-[10px]">
          <div className="grid grid-cols-[176px_1fr] bg-slate-100 border-b-2 border-black font-black text-center text-[10.5px]">
            <div className="border-r border-black py-1 uppercase">HARI</div>
            <div className="py-1 uppercase">WAKTU</div>
          </div>

          {dayGroups.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 italic bg-white">
              Belum ada slot jam pelajaran yang dikonfigurasi pada pengaturan Jam KBM.
            </div>
          ) : (
            dayGroups?.map((group, gIdx) => (
              <div
                key={`${group.dayLabel}-${gIdx}`}
                className={cn(
                  'grid grid-cols-[176px_1fr] w-full',
                  gIdx < dayGroups.length - 1 && 'border-b-2 border-black'
                )}
              >
                <div className="border-r border-black bg-slate-50/90 flex flex-col items-center justify-center p-2 text-center select-none">
                  <div className="font-black text-xs text-black">{group.dayLabel}</div>
                  {group.subLabel && (
                    <div className="text-[8px] text-slate-600 font-sans font-normal mt-0.5">
                      {group.subLabel}
                    </div>
                  )}
                  <div className="text-[8.5px] text-slate-500 font-sans font-normal mt-1 pt-0.5 border-t border-slate-300 w-full">
                    <div>{group.items.filter((x) => x.type === 'SLOT').length} JP</div>
                    <div>{group.duration} mnt / JP</div>
                  </div>
                </div>

                <div className="flex flex-col w-full">
                  {group.items?.map((item, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        'flex items-center justify-between px-3 py-0.5 text-[9.5px]',
                        item.type === 'BREAK' ? 'bg-amber-50/70 font-bold' : '',
                        idx < group.items.length - 1 && 'border-b border-black/60'
                      )}
                    >
                      <span
                        className={cn(
                          'font-bold',
                          item.type === 'BREAK' ? 'text-amber-900 uppercase text-[9px]' : 'text-slate-900'
                        )}
                      >
                        {item.type === 'BREAK'
                          ? `ISTIRAHAT (${item.duration} Menit)`
                          : `Jam Pelajaran Ke-${item.slotNum} (JP ${item.slotNum})`}
                      </span>
                      <span
                        className={cn(
                          'font-mono font-bold text-[10px]',
                          item.type === 'BREAK' ? 'text-amber-950 font-black' : 'text-slate-900'
                        )}
                      >
                        {item.start} – {item.end}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Ketentuan KBM */}
        <div className="border border-black rounded-sm p-2 mb-2.5 text-[8.5px] leading-snug bg-slate-50/40">
          <span className="font-bold uppercase block mb-0.5">Ketentuan Pelaksanaan KBM:</span>
          <ol className="list-decimal pl-4 space-y-0">
            <li>
              Durasi standar 1 Jam Pelajaran (JP) = <strong>{shift?.slot_duration ?? 45} Menit</strong>.
            </li>
            <li>
              Setiap hari Senin wajib mengikuti Upacara Bendera / Apel Pagi sebelum KBM JP ke-1 dimulai.
            </li>
            <li>
              Bapak/Ibu Guru dimohon hadir di dalam ruang kelas tepat waktu pada saat bel pergantian jam berbunyi.
            </li>
            <li>
              Waktu istirahat digunakan untuk pemulihan energi dan ibadah, tidak diperkenankan memperpanjang waktu di luar jadwal resmi.
            </li>
          </ol>
        </div>

        <div className="w-full page-break-inside-avoid">
          <UniversalDocumentSignatures
            layout="dual_unit_kepsek"
            tahunPelajaranId={tahunPelajaranId}
            titimangsaCity={kotaTitimangsa}
            titimangsaDate={resolvedDate}
            overrideSignerLeft={{
              roleTitle: 'Wakil Kepala Sekolah Bidang Kurikulum',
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

DistribusiJamPelajaranDocumentSheet.displayName = 'DistribusiJamPelajaranDocumentSheet';
export default DistribusiJamPelajaranDocumentSheet;
