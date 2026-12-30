import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Filter,
  FolderOpen,
  MessageCircle,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Users,
} from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { UniversalSendWaModal } from '@/components/ui/UniversalSendWaModal';
import { SiswaOnboardingModal } from '@/components/academic/siswa/SiswaOnboardingModal';
import {
  getSiswaBiodataAnalytics,
  type SiswaBiodataStudentItem,
  type SiswaDocumentAnalyticsStudentItem,
} from '@/api/academic/siswa.api';

interface WalasBiodataAnalyticsPanelProps {
  kelasId?: string;
  kelasNama?: string;
  waliKelasNama?: string;
}

export const WalasBiodataAnalyticsPanel: React.FC<WalasBiodataAnalyticsPanelProps> = React.memo(({
  kelasId,
  kelasNama = 'Kelas Binaan',
  waliKelasNama = 'Wali Kelas',
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'incomplete' | 'all' | 'complete'>('incomplete');
  const [selectedMissingField, setSelectedMissingField] = useState<string>('ALL');
  const [docSearch, setDocSearch] = useState('');
  const [docStatusFilter, setDocStatusFilter] = useState<'incomplete' | 'zero' | 'all' | 'complete'>('incomplete');
  const [selectedMissingDoc, setSelectedMissingDoc] = useState<string>('ALL');
  const [editSiswaId, setEditSiswaId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const [waModal, setWaModal] = useState<{
    isOpen: boolean;
    title: string;
    subtitle: string;
    defaultRecipientType: 'GROUP' | 'INDIVIDUAL';
    defaultRecipientTarget?: string;
    defaultRecipientLabel?: string;
    defaultMessage: string;
  }>({
    isOpen: false,
    title: '',
    subtitle: '',
    defaultRecipientType: 'GROUP',
    defaultMessage: '',
  });

  const { data: res, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['walas-biodata-analytics', kelasId],
    queryFn: () => getSiswaBiodataAnalytics(kelasId),
    enabled: Boolean(kelasId),
    staleTime: 60 * 1000,
  });

  const analytics = res?.data;
  const summary = analytics?.summary || {
    totalSiswa: 0,
    completeCount: 0,
    incompleteCount: 0,
    percent: 100,
  };
  const fieldBreakdown = analytics?.fieldBreakdown || [];
  const students = analytics?.students || [];

  const docAnalytics = analytics?.documentsAnalytics;
  const docSummary = docAnalytics?.summary || {
    totalSiswa: summary.totalSiswa,
    completeCount: 0,
    incompleteCount: summary.totalSiswa,
    zeroDocCount: 0,
    percent: 0,
  };
  const docBreakdown = docAnalytics?.docBreakdown || [];
  const docStudents = docAnalytics?.students || [];

  const incompleteDocStudents = useMemo(
    () => docStudents.filter((s) => !s.isComplete),
    [docStudents]
  );

  const filteredDocStudents = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return docStudents.filter((s) => {
      if (docStatusFilter === 'incomplete' && s.isComplete) return false;
      if (docStatusFilter === 'zero' && (s.totalDocsAny > 0 || Boolean(s.foto))) return false;
      if (docStatusFilter === 'complete' && !s.isComplete) return false;
      if (selectedMissingDoc !== 'ALL' && !s.missingDocs.includes(selectedMissingDoc)) {
        return false;
      }
      if (!q) return true;
      return (
        s.nama_siswa.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q) ||
        s.missingDocs.some((d) => d.toLowerCase().includes(q))
      );
    });
  }, [docStudents, docStatusFilter, selectedMissingDoc, docSearch]);

  const incompleteStudents = useMemo(
    () => students.filter((s) => !s.isComplete),
    [students]
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter === 'incomplete' && s.isComplete) return false;
      if (statusFilter === 'complete' && !s.isComplete) return false;
      if (selectedMissingField !== 'ALL' && !s.missingFields.includes(selectedMissingField)) {
        return false;
      }
      if (!q) return true;
      return (
        s.nama_siswa.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q) ||
        s.missingFields.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [students, statusFilter, selectedMissingField, search]);

  const handleOpenGroupRecap = () => {
    const topMissingFields = fieldBreakdown
      .filter((f) => f.missingCount > 0)
      .slice(0, 5)
      .map((f) => `• ${f.label}: ${f.missingCount} siswa`)
      .join('\n');

    const studentLines = incompleteStudents
      .slice(0, 25)
      .map(
        (s, idx) =>
          `${idx + 1}. *${s.nama_siswa}* (${s.filledCount}/${s.totalFields}) — Kurang: _${s.missingFields.join(', ')}_`
      )
      .join('\n');

    const moreText =
      incompleteStudents.length > 25
        ? `\n...dan ${incompleteStudents.length - 25} siswa lainnya.`
        : '';

    const msg = [
      `📋 *REKAP KELENGKAPAN BIODATA SISWA — ${kelasNama}*`,
      ``,
      `Assalamu'alaikum / Salam sejahtera.`,
      `Progres kelengkapan biodata kelas saat ini: *${summary.completeCount}/${summary.totalSiswa} siswa tuntas (${summary.percent}%)* untuk kebutuhan *Sampul Rapor & Buku Induk*.`,
      ``,
      topMissingFields ? `*Data paling banyak belum terisi:*\n${topMissingFields}\n` : '',
      incompleteStudents.length > 0
        ? `*Daftar Siswa yang Belum Lengkap (${incompleteStudents.length} Siswa):*\n${studentLines}${moreText}\n`
        : `Alhamdulillah, seluruh siswa kelas *${kelasNama}* sudah tuntas 100%!`,
      `Mohon Ananda / Orang Tua segera melengkapi data melalui Portal Siswa Absenta.`,
      ``,
      `Terima kasih.`,
      `— ${waliKelasNama} (Wali Kelas ${kelasNama})`,
    ]
      .filter(Boolean)
      .join('\n');

    setWaModal({
      isOpen: true,
      title: `Kirim Rekap Biodata ke Grup WA — ${kelasNama}`,
      subtitle: 'Rekap daftar siswa & butir biodata yang masih kurang siap dikirim ke Grup Kelas Binaan',
      defaultRecipientType: 'GROUP',
      defaultMessage: msg,
    });
  };

  const handleOpenIndividualWa = (student: SiswaBiodataStudentItem) => {
    const phone = student.parent_phone || student.no_hp || undefined;
    const msg = [
      `Assalamu'alaikum / Salam hormat, Bapak/Ibu Orang Tua/Wali dari *${student.nama_siswa}* (${kelasNama}).`,
      ``,
      `Kami menginformasikan bahwa kelengkapan biodata Ananda untuk *Sampul Rapor & Buku Induk* baru terisi *${student.filledCount}/${student.totalFields} data (${student.percent}%)* .`,
      ``,
      `*Data yang masih perlu dilengkapi:*`,
      ...student.missingFields.map((f, i) => `${i + 1}. ${f}`),
      ``,
      `Mohon bantuannya untuk melengkapi data tersebut melalui Portal Siswa Absenta atau menginfokan ke Wali Kelas.`,
      ``,
      `Terima kasih.`,
      `— ${waliKelasNama} (Wali Kelas ${kelasNama})`,
    ].join('\n');

    setWaModal({
      isOpen: true,
      title: `Pengingat Biodata • ${student.nama_siswa}`,
      subtitle: 'Kirim rincian biodata yang kurang secara personal via WhatsApp',
      defaultRecipientType: 'INDIVIDUAL',
      defaultRecipientTarget: phone,
      defaultRecipientLabel: `${student.nama_siswa}${phone ? ` (${phone})` : ' (No. WA belum ada)'}`,
      defaultMessage: msg,
    });
  };

  const handleOpenDocGroupRecap = () => {
    const topMissingDocs = docBreakdown
      .filter((d) => d.missingCount > 0)
      .map((d) => `• ${d.label}: ${d.missingCount} siswa belum upload`)
      .join('\n');

    const studentLines = incompleteDocStudents
      .slice(0, 25)
      .map(
        (s, idx) =>
          `${idx + 1}. *${s.nama_siswa}* (${s.uploadedCount}/${s.totalRequiredDocs}) — Belum: _${s.missingDocs.join(', ')}_`
      )
      .join('\n');

    const moreText =
      incompleteDocStudents.length > 25
        ? `\n...dan ${incompleteDocStudents.length - 25} siswa lainnya.`
        : '';

    const msg = [
      `📂 *REKAP KELENGKAPAN BERKAS SISWA — ${kelasNama}*`,
      ``,
      `Assalamu'alaikum / Salam sejahtera.`,
      `Progres kelengkapan berkas digital kelas saat ini: *${docSummary.completeCount}/${docSummary.totalSiswa} siswa lengkap (${docSummary.percent}%)* (KK, Akta Kelahiran, Ijazah SMP, Foto Formal).`,
      ``,
      topMissingDocs ? `*Berkas yang paling banyak belum diunggah:*\n${topMissingDocs}\n` : '',
      incompleteDocStudents.length > 0
        ? `*Daftar Siswa Belum Lengkap Berkas (${incompleteDocStudents.length} Siswa):*\n${studentLines}${moreText}\n`
        : `Alhamdulillah, seluruh siswa kelas *${kelasNama}* sudah melengkapi berkas digital 100%!`,
      `Mohon Ananda / Orang Tua segera mengunggah berkas melalui menu *Dokumen* di Portal Siswa Absenta.`,
      ``,
      `Terima kasih.`,
      `— ${waliKelasNama} (Wali Kelas ${kelasNama})`,
    ]
      .filter(Boolean)
      .join('\n');

    setWaModal({
      isOpen: true,
      title: `Kirim Rekap Berkas Siswa ke Grup WA — ${kelasNama}`,
      subtitle: 'Rekap daftar siswa yang belum mengunggah berkas digital siap dikirim ke Grup Kelas',
      defaultRecipientType: 'GROUP',
      defaultMessage: msg,
    });
  };

  const handleOpenDocIndividualWa = (student: SiswaDocumentAnalyticsStudentItem) => {
    const phone = student.parent_phone || student.no_hp || undefined;
    const msg = [
      `Assalamu'alaikum / Salam hormat, Bapak/Ibu Orang Tua/Wali dari *${student.nama_siswa}* (${kelasNama}).`,
      ``,
      `Kami menginformasikan bahwa berkas digital Ananda baru lengkap *${student.uploadedCount}/${student.totalRequiredDocs} berkas (${student.percent}%)* .`,
      ``,
      `*Berkas yang belum diunggah:*`,
      ...student.missingDocs.map((d, i) => `${i + 1}. ${d}`),
      ``,
      `Mohon bantuannya untuk mengunggah berkas tersebut melalui menu *Dokumen* di Portal Siswa Absenta.`,
      ``,
      `Terima kasih.`,
      `— ${waliKelasNama} (Wali Kelas ${kelasNama})`,
    ].join('\n');

    setWaModal({
      isOpen: true,
      title: `Pengingat Upload Berkas • ${student.nama_siswa}`,
      subtitle: 'Kirim rincian berkas yang belum diunggah secara personal via WhatsApp',
      defaultRecipientType: 'INDIVIDUAL',
      defaultRecipientTarget: phone,
      defaultRecipientLabel: `${student.nama_siswa}${phone ? ` (${phone})` : ' (No. WA belum ada)'}`,
      defaultMessage: msg,
    });
  };

  if (isLoading) {
    return (
      <Card className="p-8 text-center text-xs text-slate-400">
        Menganalisis kelengkapan biodata siswa {kelasNama}...
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* ==================== BLOK A: KELENGKAPAN BIODATA ==================== */}
      <section className="space-y-4">
      {/* Header & Summary Strip */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/70 dark:from-indigo-950/30 dark:via-slate-900 dark:to-emerald-950/20 border border-indigo-200/70 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-black uppercase tracking-wider">
              Blok A • Biodata
            </span>
            <ClipboardCheck className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              Analitik Kelengkapan Biodata — {kelasNama}
            </h3>
            <Badge variant={summary.incompleteCount === 0 ? 'success' : 'warning'} className="text-[10px]">
              {summary.percent}% Tuntas
            </Badge>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <strong>{summary.completeCount}</strong> dari <strong>{summary.totalSiswa}</strong> siswa tuntas 10 butir data wajib Sampul Rapor &amp; Buku Induk.{' '}
            {summary.incompleteCount > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {summary.incompleteCount} siswa masih kurang data.
              </span>
            ) : (
              <span className="text-emerald-600 font-semibold">Seluruh siswa sudah lengkap!</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-8 px-2.5 text-xs rounded-xl"
          >
            <RefreshCw size={13} className={isFetching ? 'animate-spin' : ''} />
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleOpenGroupRecap}
            className="h-8 px-3 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl gap-1.5"
          >
            <Send size={13} />
            <span>Kirim Rekap ke Grup Kelas</span>
          </Button>
        </div>
      </div>

      {/* Analitik Per Butir Data yang Kurang */}
      {fieldBreakdown.some((f) => f.missingCount > 0) && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Filter size={12} className="text-indigo-500" />
              <span>Analitik Butir Data yang Belum Terisi (Klik untuk saring siswa)</span>
            </span>
            {selectedMissingField !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedMissingField('ALL')}
                className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                Reset Filter Atribut
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {fieldBreakdown
              .filter((f) => f.missingCount > 0)
              .map((f) => {
                const active = selectedMissingField === f.label;
                return (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() =>
                      setSelectedMissingField(active ? 'ALL' : f.label)
                    }
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                      active
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/60 hover:bg-rose-100'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
                        active ? 'bg-white/20 text-white' : 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {f.missingCount}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Search & Status Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'incomplete', label: `Belum Tuntas (${summary.incompleteCount})` },
            { id: 'all', label: `Semua (${summary.totalSiswa})` },
            { id: 'complete', label: `Sudah Tuntas (${summary.completeCount})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as any)}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama siswa / butir kurang..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Daftar Siswa + Kekurangan Eksak */}
      {filteredStudents.length === 0 ? (
        <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
          Tidak ada siswa yang sesuai filter saat ini.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredStudents.map((s) => (
            <div
              key={s.id}
              className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <PersonPhoto name={s.nama_siswa} foto={s.foto} variant="circle" size="sm" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {s.nama_siswa}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">NIS {s.nis}</span>
                    {s.isComplete ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                        <CheckCircle2 size={10} /> 10/10 Lengkap
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold">
                        <AlertCircle size={10} /> {s.filledCount}/{s.totalFields} ({s.percent}%)
                      </span>
                    )}
                  </div>

                  {!s.isComplete && (
                    <div className="flex flex-wrap gap-1">
                      <span className="text-[10px] font-semibold text-slate-400 mr-0.5">Kurang:</span>
                      {s.missingFields.map((f) => (
                        <span
                          key={f}
                          className="px-1.5 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-[10px] font-semibold"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!s.isComplete && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => handleOpenIndividualWa(s)}
                    className="h-7 px-2.5 text-[11px] font-bold text-emerald-700 border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 rounded-xl gap-1"
                  >
                    <MessageCircle size={12} />
                    <span>Kirim WA</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setEditSiswaId(s.id)}
                  className="h-7 px-2.5 text-[11px] font-bold text-indigo-700 border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 rounded-xl gap-1"
                  title={`Edit biodata lengkap ${s.nama_siswa}`}
                >
                  <Pencil size={12} />
                  <span>Edit Biodata</span>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      </section>

      {/* ==================== BLOK B: KELENGKAPAN BERKAS SISWA ==================== */}
      <section className="space-y-4 pt-2 border-t-2 border-dashed border-slate-200 dark:border-slate-800">
        {/* Header & Summary Strip Blok B */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50/80 via-white to-sky-50/70 dark:from-amber-950/25 dark:via-slate-900 dark:to-sky-950/20 border border-amber-200/70 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-md bg-amber-600 text-white text-[10px] font-black uppercase tracking-wider">
                Blok B • Berkas Siswa
              </span>
              <FolderOpen className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Analitik Kelengkapan Upload Berkas — {kelasNama}
              </h3>
              <Badge variant={docSummary.incompleteCount === 0 ? 'success' : 'warning'} className="text-[10px]">
                {docSummary.percent}% Lengkap
              </Badge>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <strong>{docSummary.completeCount}</strong> dari <strong>{docSummary.totalSiswa}</strong> siswa telah melengkapi 4 berkas pokok (KK, Akta Kelahiran, Ijazah SMP, Foto Formal).{' '}
              {docSummary.incompleteCount > 0 ? (
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  {docSummary.incompleteCount} siswa belum lengkap
                  {docSummary.zeroDocCount > 0 ? ` (${docSummary.zeroDocCount} belum upload sama sekali).` : '.'}
                </span>
              ) : (
                <span className="text-emerald-600 font-semibold">Seluruh berkas siswa sudah lengkap!</span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleOpenDocGroupRecap}
              className="h-8 px-3 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-xl gap-1.5"
            >
              <Send size={13} />
              <span>Kirim Rekap Berkas ke Grup</span>
            </Button>
          </div>
        </div>

        {/* Analitik Per Jenis Berkas yang Belum Diupload */}
        {docBreakdown.some((d) => d.missingCount > 0) && (
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FileText size={12} className="text-amber-500" />
                <span>Analitik Berkas yang Belum Diupload (Klik untuk saring siswa)</span>
              </span>
              {selectedMissingDoc !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedMissingDoc('ALL')}
                  className="text-[11px] font-bold text-amber-600 hover:underline cursor-pointer"
                >
                  Reset Filter Berkas
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {docBreakdown
                .filter((d) => d.missingCount > 0)
                .map((d) => {
                  const active = selectedMissingDoc === d.label;
                  return (
                    <button
                      key={d.code}
                      type="button"
                      onClick={() => setSelectedMissingDoc(active ? 'ALL' : d.label)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                        active
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60 hover:bg-amber-100'
                      }`}
                    >
                      <span>{d.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono ${
                          active ? 'bg-white/20 text-white' : 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {d.missingCount}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* Filter Status & Search Blok B */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: 'incomplete', label: `Belum Lengkap (${docSummary.incompleteCount})` },
              { id: 'zero', label: `Belum Upload (${docSummary.zeroDocCount})` },
              { id: 'all', label: `Semua (${docSummary.totalSiswa})` },
              { id: 'complete', label: `Sudah Lengkap (${docSummary.completeCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDocStatusFilter(tab.id as any)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  docStatusFilter === tab.id
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={docSearch}
              onChange={(e) => setDocSearch(e.target.value)}
              placeholder="Cari nama siswa / berkas kurang..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* Daftar Siswa Blok B */}
        {filteredDocStudents.length === 0 ? (
          <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
            Tidak ada siswa yang sesuai filter berkas saat ini.
          </div>
        ) : (
          <div className="space-y-2">
            {filteredDocStudents.map((s) => (
              <div
                key={s.id}
                className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <PersonPhoto name={s.nama_siswa} foto={s.foto} variant="circle" size="sm" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {s.nama_siswa}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">NIS {s.nis}</span>
                      {s.isComplete ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                          <CheckCircle2 size={10} /> {s.uploadedCount}/{s.totalRequiredDocs} Lengkap
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-bold">
                          <AlertCircle size={10} /> {s.uploadedCount}/{s.totalRequiredDocs} Berkas ({s.percent}%)
                        </span>
                      )}
                      {s.totalDocsAny > 0 && (
                        <span className="text-[10px] font-semibold text-slate-400">
                          • Total {s.totalDocsAny} file terunggah
                        </span>
                      )}
                    </div>

                    {!s.isComplete && (
                      <div className="flex flex-wrap gap-1">
                        <span className="text-[10px] font-semibold text-slate-400 mr-0.5">Belum upload:</span>
                        {s.missingDocs.map((d) => (
                          <span
                            key={d}
                            className="px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 text-[10px] font-semibold"
                          >
                            {d}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!s.isComplete && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => handleOpenDocIndividualWa(s)}
                      className="h-7 px-2.5 text-[11px] font-bold text-emerald-700 border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 rounded-xl gap-1"
                    >
                      <MessageCircle size={12} />
                      <span>Kirim WA</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <UniversalSendWaModal
        isOpen={waModal.isOpen}
        onClose={() => setWaModal((prev) => ({ ...prev, isOpen: false }))}
        title={waModal.title}
        subtitle={waModal.subtitle}
        defaultRecipientType={waModal.defaultRecipientType}
        defaultRecipientTarget={waModal.defaultRecipientTarget}
        defaultRecipientLabel={waModal.defaultRecipientLabel}
        defaultMessage={waModal.defaultMessage}
      />

      {/* Pintasan Edit Biodata Lengkap (form yang sama dengan Siswa & Admin) */}
      {editSiswaId && (
        <SiswaOnboardingModal
          isOpen={Boolean(editSiswaId)}
          onClose={() => setEditSiswaId(null)}
          siswaId={editSiswaId}
          mode="edit"
          activeSection="all"
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ['walas-biodata-analytics', kelasId] });
          }}
        />
      )}
    </div>
  );
});

WalasBiodataAnalyticsPanel.displayName = 'WalasBiodataAnalyticsPanel';
export default WalasBiodataAnalyticsPanel;
