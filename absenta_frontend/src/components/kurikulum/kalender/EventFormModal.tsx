import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { z } from 'zod';
import { AlertCircle, Calendar as CalendarIcon } from 'lucide-react';
import {
  Button,
  Input,
  Modal,
  ModalFooter,
  Textarea,
  SearchableSelect,
  SimpleFormField,
} from '../../ui';
import { TahunPelajaranSelect } from '../../common';
import { cn } from '@/lib/utils';
import { JENIS_OPTIONS } from './constants';

export interface CalendarEvent {
  id: string;
  tenant_id: string;
  tahun_pelajaran_id: string;
  judul: string;
  jenis: string;
  tanggal_mulai: string;
  tanggal_selesai: string;
  keterangan?: string | null;
  TahunPelajaran?: { nama: string };
  CreatedBy?: { full_name: string };
}

export interface CalendarPreset {
  id: string;
  judul: string;
  jenis: string;
  keterangan?: string | null;
}

export interface CalendarStats {
  total_events: number;
  hari_libur: number;
  hari_ujian: number;
  hari_kegiatan: number;
  minggu_efektif?: number;
  calculated_minggu_efektif?: number;
  calculated_minggu_efektif_s1?: number;
  calculated_minggu_efektif_s2?: number;
}

interface EventFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editTarget: CalendarEvent | null;
  tahunOptions: { value: string; label: string }[];
  dbPresets: CalendarPreset[];
  onSubmit: (data: z.infer<typeof eventSchema>) => void;
  isPending: boolean;
  defaultTahunPelajaranId?: string;
  defaultDateStr?: string;
}

const eventSchema = z
  .object({
    judul: z.string().min(3, 'Judul minimal 3 karakter'),
    jenis: z.string().min(1, 'Jenis event wajib dipilih'),
    tahun_pelajaran_id: z.string().min(1, 'Tahun pelajaran wajib dipilih'),
    tanggal_mulai: z.string().min(1, 'Tanggal mulai wajib diisi'),
    tanggal_selesai: z.string().min(1, 'Tanggal selesai wajib diisi'),
    keterangan: z.string().optional(),
  })
  .refine((d) => d.tanggal_selesai >= d.tanggal_mulai, {
    message: 'Tanggal selesai tidak boleh sebelum tanggal mulai',
    path: ['tanggal_selesai'],
  });

function getTodayLocalYYYYMMDD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysYYYYMMDD(baseDateStr: string, offsetDays: number): string {
  const parts = baseDateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return baseDateStr;
  const dt = new Date(parts[0], parts[1] - 1, parts[2] + offsetDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computeInclusiveDays(startStr: string, endStr: string): number | null {
  if (!startStr || !endStr || endStr < startStr) return null;
  const s = startStr.split('-').map(Number);
  const e = endStr.split('-').map(Number);
  if (s.length !== 3 || e.length !== 3 || s.some(isNaN) || e.some(isNaN)) return null;
  const startUtc = Date.UTC(s[0], s[1] - 1, s[2]);
  const endUtc = Date.UTC(e[0], e[1] - 1, e[2]);
  return Math.floor((endUtc - startUtc) / 86_400_000) + 1;
}

export const EventFormModal: React.FC<EventFormModalProps> = React.memo(({
  isOpen,
  onClose,
  editTarget,
  dbPresets,
  onSubmit,
  isPending,
  defaultTahunPelajaranId = '',
  defaultDateStr = '',
}) => {
  const [form, setForm] = useState<z.infer<typeof eventSchema>>({
    judul: '',
    jenis: 'KEGIATAN',
    tahun_pelajaran_id: defaultTahunPelajaranId,
    tanggal_mulai: defaultDateStr,
    tanggal_selesai: defaultDateStr,
    keterangan: '',
  });

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [selectedPreset, setSelectedPreset] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;

    if (editTarget) {
      setForm({
        judul: editTarget.judul,
        jenis: editTarget.jenis,
        tahun_pelajaran_id: editTarget.tahun_pelajaran_id,
        tanggal_mulai: editTarget.tanggal_mulai?.split('T')[0] ?? '',
        tanggal_selesai: editTarget.tanggal_selesai?.split('T')[0] ?? '',
        keterangan: editTarget.keterangan ?? '',
      });
    } else {
      const initialDate = defaultDateStr || '';
      setForm({
        judul: '',
        jenis: 'KEGIATAN',
        tahun_pelajaran_id: defaultTahunPelajaranId,
        tanggal_mulai: initialDate,
        tanggal_selesai: initialDate,
        keterangan: '',
      });
    }
    setFormErrors({});
    setSelectedPreset('');
  }, [isOpen, editTarget, defaultTahunPelajaranId, defaultDateStr]);

  const safePresets = useMemo(() => {
    if (Array.isArray(dbPresets)) return dbPresets;
    if (Array.isArray((dbPresets as any)?.data)) return (dbPresets as any).data;
    return [];
  }, [dbPresets]);

  const handleSelectPreset = useCallback(
    (val: string) => {
      setSelectedPreset(val);
      if (!val) return;
      const preset = safePresets.find((p: CalendarPreset) => p.id === val);
      if (preset) {
        setForm((f) => ({
          ...f,
          judul: preset.judul,
          jenis: preset.jenis,
          keterangan: preset.keterangan ?? '',
        }));
        setFormErrors((prev) => ({ ...prev, judul: '', jenis: '' }));
      }
    },
    [safePresets]
  );

  const handleStartDateChange = useCallback((newStart: string) => {
    setForm((f) => ({
      ...f,
      tanggal_mulai: newStart,
      tanggal_selesai:
        newStart && (!f.tanggal_selesai || f.tanggal_selesai < newStart)
          ? newStart
          : f.tanggal_selesai,
    }));
    setFormErrors((prev) => ({ ...prev, tanggal_mulai: '', tanggal_selesai: '' }));
  }, []);

  const handleEndDateChange = useCallback((newEnd: string) => {
    setForm((f) => ({ ...f, tanggal_selesai: newEnd }));
    setFormErrors((prev) => ({ ...prev, tanggal_selesai: '' }));
  }, []);

  const handleSetToday = useCallback(() => {
    const today = getTodayLocalYYYYMMDD();
    setForm((f) => ({
      ...f,
      tanggal_mulai: today,
      tanggal_selesai: !f.tanggal_selesai || f.tanggal_selesai < today ? today : f.tanggal_selesai,
    }));
    setFormErrors((prev) => ({ ...prev, tanggal_mulai: '', tanggal_selesai: '' }));
  }, []);

  const handleQuickDuration = useCallback((totalDays: number) => {
    setForm((f) => {
      const start = f.tanggal_mulai || getTodayLocalYYYYMMDD();
      return {
        ...f,
        tanggal_mulai: start,
        tanggal_selesai: addDaysYYYYMMDD(start, Math.max(0, totalDays - 1)),
      };
    });
    setFormErrors((prev) => ({ ...prev, tanggal_mulai: '', tanggal_selesai: '' }));
  }, []);

  const handleFormSubmit = useCallback(
    (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const parsed = eventSchema.safeParse(form);
      if (!parsed.success) {
        const errors: Record<string, string> = {};
        parsed.error.issues.forEach((err: z.ZodIssue) => {
          if (err.path[0]) errors[String(err.path[0])] = err.message;
        });
        setFormErrors(errors);
        return;
      }
      onSubmit(parsed.data);
    },
    [form, onSubmit]
  );

  const presetOptions = useMemo(() => {
    return safePresets.map((p: CalendarPreset) => {
      const j = JENIS_OPTIONS.find((o) => o.value === p.jenis);
      const labelSuffix = j ? ` (${j.label})` : '';
      return {
        value: p.id,
        label: `${p.judul}${labelSuffix}`,
      };
    });
  }, [safePresets]);

  const mappedJenisOptions = useMemo(() => {
    return JENIS_OPTIONS?.map((j) => ({ value: j.value, label: j.label })) ?? [];
  }, []);

  const isDateRangeInvalid = Boolean(
    form.tanggal_mulai && form.tanggal_selesai && form.tanggal_selesai < form.tanggal_mulai
  );

  const durationDays = useMemo(
    () => computeInclusiveDays(form.tanggal_mulai, form.tanggal_selesai),
    [form.tanggal_mulai, form.tanggal_selesai]
  );

  const quickDurationPresets = [
    { label: '1 Hari', days: 1 },
    { label: '3 Hari', days: 3 },
    { label: '5 Hari', days: 5 },
    { label: '1 Minggu', days: 7 },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editTarget ? 'Edit Event Kalender' : 'Tambah Event Kalender'}
      size="md"
    >
      <div className="-mt-2.5 sm:-mt-4 -mx-3 sm:-mx-6 mb-3 h-1.5 bg-emerald-600" />

      <form onSubmit={handleFormSubmit} className="flex flex-col gap-3 sm:gap-3.5 min-w-0">
        <SimpleFormField label="Tahun Pelajaran" required error={formErrors.tahun_pelajaran_id}>
          <TahunPelajaranSelect
            value={form.tahun_pelajaran_id}
            onValueChange={(v) => {
              setForm((f) => ({ ...f, tahun_pelajaran_id: v }));
              setFormErrors((prev) => ({ ...prev, tahun_pelajaran_id: '' }));
            }}
            placeholder="Pilih tahun pelajaran"
            autoSelectActive
          />
        </SimpleFormField>

        {!editTarget && presetOptions.length > 0 && (
          <SimpleFormField
            label="Pilih dari Preset Event (Autofill Cepat)"
            description="Memilih preset mengisi otomatis judul, jenis, & keterangan. Tetap bisa diubah manual."
          >
            <SearchableSelect
              options={presetOptions}
              value={selectedPreset}
              onValueChange={handleSelectPreset}
              placeholder="Pilih Preset Event Kalender SMK"
              clearable
              aria-label="Pilih Preset Event Kalender"
            />
          </SimpleFormField>
        )}

        <SimpleFormField label="Nama / Judul Event" required error={formErrors.judul}>
          <Input
            id="kal-judul"
            value={form.judul}
            onChange={(e) => {
              setForm((f) => ({ ...f, judul: e.target.value }));
              setFormErrors((prev) => ({ ...prev, judul: '' }));
            }}
            placeholder="cth. Libur Idul Fitri, STS Semester Ganjil"
            aria-label="Nama atau Judul Event"
            className="h-10 sm:h-9 text-sm sm:text-xs"
            required
          />
        </SimpleFormField>

        <SimpleFormField label="Jenis Event" required error={formErrors.jenis}>
          <SearchableSelect
            options={mappedJenisOptions}
            value={form.jenis}
            onValueChange={(v) => {
              setForm((f) => ({ ...f, jenis: v }));
              setFormErrors((prev) => ({ ...prev, jenis: '' }));
            }}
            placeholder="Pilih jenis event"
            aria-label="Pilih Jenis Event"
          />
        </SimpleFormField>

        {/* Blok Tanggal (Input Native Ketik Manual ala CBT + Quick Presets + Mobile Support) */}
        <div className="p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <CalendarIcon className="w-3.5 h-3.5 text-emerald-600" />
              Rentang Tanggal
              {durationDays !== null && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                  {durationDays} Hari
                </span>
              )}
            </span>

            <button
              type="button"
              onClick={handleSetToday}
              className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer px-1.5 py-0.5 rounded"
            >
              Hari Ini
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 min-w-0">
            <div className="space-y-1 min-w-0">
              <label
                htmlFor="kal-tgl-mulai"
                className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block"
              >
                Tanggal Mulai <span className="text-red-500">*</span>
              </label>
              <input
                id="kal-tgl-mulai"
                type="date"
                value={form.tanggal_mulai}
                onChange={(e) => handleStartDateChange(e.target.value)}
                aria-label="Tanggal Mulai"
                required
                className={cn(
                  'block w-full min-w-0 max-w-full h-10 sm:h-9 px-3 py-2 text-sm sm:text-xs font-medium rounded-lg border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2',
                  formErrors.tanggal_mulai
                    ? 'border-rose-400 focus:ring-rose-500'
                    : 'border-slate-300 dark:border-slate-700 focus:ring-emerald-500'
                )}
              />
              {formErrors.tanggal_mulai && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                  {formErrors.tanggal_mulai}
                </p>
              )}
            </div>

            <div className="space-y-1 min-w-0">
              <label
                htmlFor="kal-tgl-selesai"
                className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 block"
              >
                Tanggal Selesai <span className="text-red-500">*</span>
              </label>
              <input
                id="kal-tgl-selesai"
                type="date"
                min={form.tanggal_mulai || undefined}
                value={form.tanggal_selesai}
                onChange={(e) => handleEndDateChange(e.target.value)}
                aria-label="Tanggal Selesai"
                required
                className={cn(
                  'block w-full min-w-0 max-w-full h-10 sm:h-9 px-3 py-2 text-sm sm:text-xs font-medium rounded-lg border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2',
                  formErrors.tanggal_selesai || isDateRangeInvalid
                    ? 'border-rose-400 focus:ring-rose-500'
                    : 'border-slate-300 dark:border-slate-700 focus:ring-emerald-500'
                )}
              />
              {(formErrors.tanggal_selesai || isDateRangeInvalid) && (
                <p className="flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                  <AlertCircle size={12} className="shrink-0" />
                  <span>
                    {formErrors.tanggal_selesai || 'Tanggal selesai tidak boleh sebelum tanggal mulai'}
                  </span>
                </p>
              )}
            </div>
          </div>

          {/* Preset Durasi Cepat (Tap-friendly untuk HP) */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-0.5">
              Durasi Cepat:
            </span>
            {quickDurationPresets.map((p) => {
              const isSelected = durationDays === p.days;
              return (
                <button
                  key={p.days}
                  type="button"
                  onClick={() => handleQuickDuration(p.days)}
                  className={cn(
                    'px-2.5 py-1 text-[11px] font-bold rounded-md border transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-700'
                  )}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        <SimpleFormField label="Keterangan (opsional)" error={formErrors.keterangan}>
          <Textarea
            id="kal-ket"
            value={form.keterangan}
            onChange={(e) => setForm((f) => ({ ...f, keterangan: e.target.value }))}
            placeholder="Informasi tambahan..."
            rows={2}
            aria-label="Keterangan opsional"
            className="text-sm sm:text-xs"
          />
        </SimpleFormField>

        <ModalFooter className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2 pt-3 mt-1">
          <Button
            type="button"
            variant="toolbarOutline"
            size="toolbar"
            onClick={onClose}
            className="w-full sm:w-auto h-10 sm:h-9 justify-center"
          >
            Batal
          </Button>
          <Button
            type="submit"
            variant="toolbarPrimary"
            size="toolbar"
            disabled={isPending || isDateRangeInvalid}
            className="w-full sm:w-auto h-10 sm:h-9 justify-center"
          >
            {isPending ? 'Menyimpan...' : 'Simpan'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
});

export default EventFormModal;
