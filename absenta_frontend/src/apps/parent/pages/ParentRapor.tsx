import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  GraduationCap,
  Lock,
  Printer,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useParentAuthStore } from '../../../store/parentAuthStore';
import {
  getStudentRapor,
  getStudentRaporPeriods,
  type ParentRaporYearOption,
} from '../../../api/parent.api';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { isPklRaporMapel, resolveRaporKelompok } from '@/utils/print/rapor/raporKelompok';
import { generateRaporPdfFromData } from '@/utils/print/rapor/renderRaporCk';
import {
  formatEkskulKeterangan,
  formatKokurikulerParts,
  getMapelCanonicalPriority,
} from '@/utils/print/rapor/raporShared';

const RaporSemesterPrintModal = lazy(() =>
  import('@/components/rapor/cetak-rapor/RaporSemesterPrintModal').then((m) => ({
    default: m.RaporSemesterPrintModal,
  }))
);

const WATERMARK_ORANG_TUA = 'SALINAN DIGITAL PORTAL ORANG TUA';

export default function ParentRapor({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate();
  const { getSelectedStudent } = useParentAuthStore();
  const student = getSelectedStudent();

  const [selectedTp, setSelectedTp] = useState('');
  const [selectedSem, setSelectedSem] = useState('');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  // 1. Fetch Periode Tahun Pelajaran & Semester Khusus Portal Orang Tua
  const { data: periodsData, isLoading: isLoadingPeriods } = useQuery({
    queryKey: ['parent-rapor-periods', student?.siswa_id],
    queryFn: () => getStudentRaporPeriods(student!.siswa_id),
    enabled: Boolean(student?.siswa_id),
    staleTime: 60 * 1000,
  });

  const years = useMemo<ParentRaporYearOption[]>(() => {
    return periodsData?.years || [];
  }, [periodsData]);

  // Reset saat anak yang dipantau berganti
  useEffect(() => {
    setSelectedTp('');
    setSelectedSem('');
    setIsPrintModalOpen(false);
  }, [student?.siswa_id]);

  // Auto-pilih periode aktif saat data periode selesai dimuat
  useEffect(() => {
    if (!periodsData || years.length === 0) return;
    if (!selectedTp) {
      const defaultTp = periodsData.active_tahun_pelajaran_id || years[0]?.id || '';
      setSelectedTp(defaultTp);
      const tpObj = years.find((y) => y.id === defaultTp) || years[0];
      const defaultSem =
        periodsData.active_semester_id && tpObj?.semesters?.some((s) => s.id === periodsData.active_semester_id)
          ? periodsData.active_semester_id
          : tpObj?.semesters?.find((s) => s.is_active)?.id || tpObj?.semesters?.[0]?.id || '';
      setSelectedSem(defaultSem);
    }
  }, [periodsData, years, selectedTp]);

  const currentYearObj = useMemo(() => {
    return years.find((y) => y.id === selectedTp) || null;
  }, [years, selectedTp]);

  const availableSemesters = useMemo(() => {
    return currentYearObj?.semesters || [];
  }, [currentYearObj]);

  const handleChangeTp = (tpId: string) => {
    setSelectedTp(tpId);
    const nextYear = years.find((y) => y.id === tpId);
    const nextSem =
      nextYear?.semesters?.find((s) => s.is_active)?.id ||
      nextYear?.semesters?.[0]?.id ||
      '';
    setSelectedSem(nextSem);
  };

  // 2. Fetch Rapor Detail (terproteksi Controlled Release backend)
  const { data: rapor, isLoading: isLoadingRapor } = useQuery({
    queryKey: ['parent-rapor', student?.siswa_id, selectedTp, selectedSem],
    queryFn: () => getStudentRapor(student!.siswa_id, selectedTp, selectedSem),
    enabled: Boolean(student?.siswa_id && selectedTp && selectedSem),
  });

  const isPublished = Boolean(rapor?.published === true && rapor?.status === 'PUBLISHED');
  const allowPdfDownload = rapor?.allow_pdf_download !== false;

  // Era & Jenjang untuk pengelompokan mapel konsisten dengan Rapor Cetak Resmi
  const effectiveTahunNama =
    rapor?.tahun_pelajaran?.tahun || currentYearObj?.tahun || '2025/2026';
  const effectiveSemesterNama =
    rapor?.semester?.nama_semester ||
    availableSemesters.find((s) => s.id === selectedSem)?.nama_semester ||
    '';

  const startYearMatch = String(effectiveTahunNama).match(/([12]\d{3})/);
  const startYear = startYearMatch ? parseInt(startYearMatch[1], 10) : 2025;
  const isLegacyEra = startYear < 2025;

  const jenjangRaw = String(
    rapor?.sekolah?.jenjang || rapor?.siswa?.jenjang || ''
  ).toUpperCase();
  const tingkatNum = Number(rapor?.siswa?.tingkat || 10);
  const isJenjangSmk =
    jenjangRaw.includes('SMK') ||
    jenjangRaw.includes('MAK') ||
    (!jenjangRaw && tingkatNum >= 10);

  // Filter PKL dari tabel akademik & kelompokkan per rumpun Kurikulum
  const academicItems = useMemo(() => {
    if (!isPublished || !Array.isArray(rapor?.nilai_akademik)) return [];
    return rapor.nilai_akademik.filter(
      (m: any) => m?.is_active !== false && !isPklRaporMapel(m.mapel_name, m.mapel_code)
    );
  }, [isPublished, rapor?.nilai_akademik]);

  const groupedAcademic = useMemo(() => {
    const map = new Map<string, any[]>();
    academicItems.forEach((m: any) => {
      const grp = resolveRaporKelompok(isLegacyEra, m.kelompok_mapel, m.mapel_name, isJenjangSmk);
      if (!map.has(grp)) map.set(grp, []);
      map.get(grp)!.push(m);
    });

    const order = isLegacyEra
      ? ['Kelompok Umum', 'Kelompok Kejuruan']
      : ['Mata Pelajaran Umum', 'Mata Pelajaran Kejuruan', 'Mata Pelajaran Pilihan', 'Muatan Lokal'];

    return order
      .map((grpName) => {
        const items = [...(map.get(grpName) || [])];
        items.sort((a, b) => {
          const uA = typeof a.urutan === 'number' && a.urutan > 0 ? a.urutan : 999;
          const uB = typeof b.urutan === 'number' && b.urutan > 0 ? b.urutan : 999;
          if (uA !== uB) return uA - uB;
          const pA = getMapelCanonicalPriority(
            a.mapel_name || '',
            grpName,
            isJenjangSmk ? 'SMK' : 'SMA',
            a.urutan
          );
          const pB = getMapelCanonicalPriority(
            b.mapel_name || '',
            grpName,
            isJenjangSmk ? 'SMK' : 'SMA',
            b.urutan
          );
          if (pA !== pB) return pA - pB;
          return (a.mapel_name || '').localeCompare(b.mapel_name || '');
        });
        return { grpName, items };
      })
      .filter((g) => g.items.length > 0);
  }, [academicItems, isLegacyEra, isJenjangSmk]);

  // KPI dihitung HANYA dari mapel yang benar-benar sudah memiliki nilai (tidak pernah menghitung mapel kosong sebagai 0!)
  const kpiStats = useMemo(() => {
    const graded = academicItems.filter(
      (m: any) => Boolean(m.has_nilai) || (typeof m.nilai_akhir === 'number' && m.nilai_akhir > 0)
    );
    const ungradedCount = academicItems.length - graded.length;
    const totalScore = graded.reduce((acc: number, curr: any) => acc + Number(curr.nilai_akhir || 0), 0);
    const average = graded.length > 0 ? totalScore / graded.length : null;
    const passedCount = graded.filter(
      (m: any) => Number(m.nilai_akhir || 0) >= Number(m.kkm || 75)
    ).length;
    const needGuidanceCount = graded.length - passedCount;

    return {
      totalMapel: academicItems.length,
      gradedCount: graded.length,
      ungradedCount,
      average,
      passedCount,
      needGuidanceCount,
    };
  }, [academicItems]);

  const handleDirectDownloadPdf = () => {
    if (!rapor || !isPublished || isDownloadingPdf) return;
    if (!allowPdfDownload) {
      toast.error('Unduhan PDF dinonaktifkan oleh sekolah untuk periode ini.');
      return;
    }
    setIsDownloadingPdf(true);
    try {
      const { blobUrl, filename } = generateRaporPdfFromData({
        data: rapor,
        sekolah: rapor.sekolah || null,
        tenantInfo: rapor.tenant_info || null,
        raporSettings: rapor.rapor_settings || null,
        tahunPelajaranNama: effectiveTahunNama,
        semesterNama: effectiveSemesterNama,
        watermarkText: WATERMARK_ORANG_TUA,
      });
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
      toast.success('Salinan digital PDF e-Rapor berhasil diunduh.');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyusun PDF e-Rapor.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const printModalStudent = useMemo(() => {
    if (!student?.siswa_id || !rapor?.siswa) return null;
    return {
      id: student.siswa_id,
      nama_siswa: rapor.siswa.nama_siswa || student.nama_siswa,
      nis: rapor.siswa.nis || (student as any).nis || '',
      nisn: rapor.siswa.nisn || '',
      nama_kelas: rapor.siswa.kelas || student.kelas || '',
      rank: '—',
      rata_rata: kpiStats.average ?? 0,
      sakit: rapor.absensi?.sakit ?? 0,
      izin: rapor.absensi?.izin ?? 0,
      alpa: rapor.absensi?.alpa ?? 0,
      catatan_wali: rapor.catatan_wali || '',
      keputusan_transisi: rapor.keputusan_transisi || '',
      catatan_kokurikuler: rapor.catatan_kokurikuler || '',
    } as any;
  }, [student, rapor, kpiStats.average]);

  const formatPublishedDate = (iso?: string | null) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  return (
    <div className={embedded ? 'space-y-3' : 'min-h-screen bg-slate-50 dark:bg-slate-950 pb-14 p-3'}>
      {!embedded && (
        <div className="flex items-center justify-between mb-4 max-w-5xl mx-auto">
          <Button
            onClick={() => navigate('/parent-app/dashboard')}
            variant="ghost"
            className="text-xs font-bold text-slate-500"
          >
            ← KEMBALI
          </Button>
          <h1 className="text-base font-black text-slate-800 dark:text-white uppercase tracking-wider">
            E-Rapor Online
          </h1>
          <div className="w-14" />
        </div>
      )}

      <div className={embedded ? 'space-y-3' : 'max-w-5xl mx-auto space-y-3'}>
        {/* Header & Selector Periode + Tombol Versi Cetak A4 / PDF */}
        <Card
          noPadding
          className="p-3 sm:p-3.5 border border-slate-200/80 dark:border-slate-800 shadow-sm dark:bg-slate-900/50"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
              <div className="space-y-1">
                <label className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  <Calendar className="w-3 h-3 text-indigo-500" />
                  <span>Tahun Pelajaran</span>
                </label>
                <select
                  value={selectedTp}
                  onChange={(e) => handleChangeTp(e.target.value)}
                  disabled={isLoadingPeriods || years.length === 0}
                  className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-xl text-xs font-bold py-2 px-2.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                >
                  {years.length === 0 && <option value="">Memuat tahun pelajaran...</option>}
                  {years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.tahun} {y.is_active ? '(Aktif)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  <BookOpen className="w-3 h-3 text-indigo-500" />
                  <span>Semester</span>
                </label>
                <select
                  value={selectedSem}
                  onChange={(e) => setSelectedSem(e.target.value)}
                  disabled={isLoadingPeriods || availableSemesters.length === 0}
                  className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-xl text-xs font-bold py-2 px-2.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                >
                  {availableSemesters.length === 0 && <option value="">Pilih semester...</option>}
                  {availableSemesters.map((s) => {
                    const statusLabel =
                      s.publish_status === 'PUBLISHED'
                        ? '• Terbit'
                        : s.publish_status === 'HELD'
                        ? '• Konsultasi Walas'
                        : '• Belum Rilis';
                    return (
                      <option key={s.id} value={s.id}>
                        {s.nama_semester} {statusLabel}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {isPublished && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsPrintModalOpen(true)}
                  className="h-8.5 px-3 rounded-xl border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Pratinjau Lembar Rapor (A4)</span>
                </Button>

                {allowPdfDownload && (
                  <Button
                    type="button"
                    onClick={handleDirectDownloadPdf}
                    disabled={isDownloadingPdf}
                    className="h-8.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isDownloadingPdf ? 'Menyusun PDF...' : 'Unduh PDF'}</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        </Card>

        {/* Loading State */}
        {isLoadingPeriods || isLoadingRapor ? (
          <Card noPadding className="p-6 sm:p-8 text-center border border-slate-200/80 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-400 animate-pulse">
              Memuat status &amp; rincian e-Rapor...
            </div>
          </Card>
        ) : !rapor || rapor.status === 'UNPUBLISHED' ? (
          <Card
            noPadding
            className="p-6 sm:p-8 text-center flex flex-col items-center justify-center space-y-2.5 border border-slate-200/80 dark:border-slate-800"
          >
            <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
              <Lock className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-black text-slate-800 dark:text-slate-100">
              Rapor Belum Dipublikasikan
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md leading-relaxed">
              {rapor?.message ||
                'e-Rapor untuk periode ini belum dirilis oleh Wali Kelas. Nilai akhir akan tampil secara otomatis setelah seluruh penilaian diverifikasi sekolah.'}
            </p>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <Clock className="w-3.5 h-3.5" />
              <span>Menunggu Publikasi Wali Kelas</span>
            </div>
          </Card>
        ) : rapor.status === 'HELD' ? (
          <Card
            noPadding
            className="p-6 sm:p-8 text-center flex flex-col items-center justify-center space-y-2.5 border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20"
          >
            <div className="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-black text-amber-900 dark:text-amber-200">
              Konsultasi Hasil Belajar Diperlukan
            </h4>
            <p className="text-xs text-amber-800/90 dark:text-amber-300/90 max-w-md leading-relaxed">
              {rapor.message ||
                'Hasil belajar anak Anda memerlukan diskusi langsung bersama Wali Kelas terlebih dahulu. Silakan hubungi Wali Kelas melalui menu Chat Wali Kelas atau temui di sekolah.'}
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {/* Banner Info Rilis & Identitas Rapor */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 text-xs">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  e-Rapor {effectiveSemesterNama} ({effectiveTahunNama}) • Kelas{' '}
                  <strong>{rapor.siswa?.kelas || student?.kelas || '-'}</strong>
                  {rapor.published_at ? ` • Dirilis ${formatPublishedDate(rapor.published_at)}` : ''}
                </span>
              </div>
              <Badge className="bg-white/90 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold self-start sm:self-auto">
                Salinan Digital Orang Tua
              </Badge>
            </div>

            {/* Banner Keputusan Kenaikan Kelas / Kelulusan (Khusus Genap) */}
            {rapor.is_genap && rapor.keputusan_transisi && (
              <Card
                noPadding
                className="p-3 border border-indigo-200 dark:border-indigo-800/70 bg-gradient-to-r from-indigo-50 to-emerald-50/70 dark:from-indigo-950/40 dark:to-emerald-950/30 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      Keputusan Akhir Semester Genap
                    </div>
                    <div className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                      {rapor.keputusan_transisi}
                    </div>
                  </div>
                </div>
              </Card>
            )}

            {/* 4 KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <Card
                noPadding
                className="p-3 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                    Rata-rata Nilai
                  </h3>
                  <p className="text-lg sm:text-xl font-black text-slate-800 dark:text-white leading-tight">
                    {kpiStats.average !== null ? kpiStats.average.toFixed(1) : '-'}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Dari {kpiStats.gradedCount} mapel dinilai
                  </p>
                </div>
                <TrendingUp className="w-5 h-5 text-emerald-500 shrink-0" />
              </Card>

              <Card
                noPadding
                className="p-3 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                    Ketuntasan KKTP
                  </h3>
                  <p className="text-lg sm:text-xl font-black text-slate-800 dark:text-white leading-tight">
                    {kpiStats.passedCount}/{kpiStats.gradedCount}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {kpiStats.needGuidanceCount > 0
                      ? `${kpiStats.needGuidanceCount} perlu bimbingan`
                      : kpiStats.ungradedCount > 0
                      ? `${kpiStats.ungradedCount} menunggu nilai`
                      : 'Semua tercapai'}
                  </p>
                </div>
                <CheckCircle2
                  className={`w-5 h-5 shrink-0 ${
                    kpiStats.needGuidanceCount > 0 ? 'text-amber-500' : 'text-emerald-500'
                  }`}
                />
              </Card>

              <Card
                noPadding
                className="p-3 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-0.5"
              >
                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  Absensi Rapor (S / I / A)
                </h3>
                <div className="flex items-baseline gap-1.5 text-lg sm:text-xl font-black text-slate-800 dark:text-white leading-tight">
                  <span>{rapor.absensi?.sakit ?? 0}</span>
                  <span className="text-slate-300 font-normal">/</span>
                  <span>{rapor.absensi?.izin ?? 0}</span>
                  <span className="text-slate-300 font-normal">/</span>
                  <span className={(rapor.absensi?.alpa ?? 0) > 0 ? 'text-rose-500' : ''}>
                    {rapor.absensi?.alpa ?? 0}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400">Hari ketidakhadiran</p>
              </Card>

              <Card
                noPadding
                className="p-3 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                    Ekstrakurikuler
                  </h3>
                  <p className="text-lg sm:text-xl font-black text-slate-800 dark:text-white leading-tight">
                    {rapor.ekskul?.length ?? 0}
                  </p>
                  <p className="text-[10px] text-slate-400">Kegiatan diikuti</p>
                </div>
                <Award className="w-5 h-5 text-indigo-500 shrink-0" />
              </Card>
            </div>

            {/* Rincian Nilai Akademik Terkelompok + Capaian Kompetensi */}
            <Card
              noPadding
              className="p-3 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                <h3 className="text-xs font-black uppercase text-slate-600 dark:text-slate-300 tracking-wider flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Rincian Nilai &amp; Capaian Kompetensi</span>
                </h3>
                <span className="text-[11px] font-semibold text-slate-400">
                  {academicItems.length} Mata Pelajaran
                </span>
              </div>

              {groupedAcademic.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 italic">
                  Belum ada daftar mata pelajaran yang tercatat untuk periode ini.
                </div>
              ) : (
                <div className="space-y-3">
                  {groupedAcademic.map(({ grpName, items }, grpIdx) => (
                    <div key={grpName} className="space-y-1.5">
                      <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-slate-100/80 dark:bg-slate-800/70">
                        <span className="text-[10.5px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                          {String.fromCharCode(65 + grpIdx)}. {grpName}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500">
                          {items.length} Mapel
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-1.5">
                        {items.map((item: any, idx: number) => {
                          const hasScore =
                            Boolean(item.has_nilai) ||
                            (typeof item.nilai_akhir === 'number' && item.nilai_akhir > 0);
                          const scoreVal = Number(item.nilai_akhir ?? 0);
                          const kkmVal = Number(item.kkm || 75);
                          const isPassed = hasScore && scoreVal >= kkmVal;
                          const descText =
                            (item.capaian_kompetensi || item.catatan_kompetensi || '').trim();

                          return (
                            <div
                              key={item.mapel_id || `${grpName}-${idx}`}
                              className="px-3 py-2 rounded-xl bg-slate-50/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                            >
                              <div className="space-y-0.5 flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[11px] font-bold text-slate-400">
                                    {idx + 1}.
                                  </span>
                                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                    {item.mapel_name || '-'}
                                  </h4>
                                  <span className="text-[10px] font-semibold text-slate-400">
                                    KKTP {kkmVal}
                                  </span>
                                </div>
                                {descText ? (
                                  <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-snug">
                                    {descText}
                                  </p>
                                ) : (
                                  <p className="text-[11px] text-slate-400 italic leading-snug">
                                    {hasScore
                                      ? 'Deskripsi capaian kompetensi belum ditambahkan guru.'
                                      : 'Nilai akhir mata pelajaran sedang dalam proses pengisian guru.'}
                                  </p>
                                )}
                              </div>

                              <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-1.5 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-slate-200/60 dark:border-slate-800">
                                {hasScore ? (
                                  <>
                                    <div className="flex items-baseline gap-1.5">
                                      <span
                                        className={`text-lg font-black leading-none ${
                                          isPassed
                                            ? 'text-indigo-600 dark:text-indigo-400'
                                            : 'text-amber-600 dark:text-amber-400'
                                        }`}
                                      >
                                        {scoreVal}
                                      </span>
                                      {item.predikat && item.predikat !== '-' && (
                                        <span className="text-[10.5px] font-extrabold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                                          {item.predikat}
                                        </span>
                                      )}
                                    </div>
                                    <Badge
                                      className={`border-none text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                        isPassed
                                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                      }`}
                                    >
                                      {isPassed ? 'Tercapai' : 'Perlu Bimbingan'}
                                    </Badge>
                                  </>
                                ) : (
                                  <Badge className="bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-none text-[10px] font-bold px-2 py-0.5 rounded-full">
                                    Belum Dinilai
                                  </Badge>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Kokurikuler, Ekstrakurikuler & Catatan Wali Kelas */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
              {rapor.tampilkan_kokurikuler && rapor.catatan_kokurikuler && (
                <Card
                  noPadding
                  className="p-3 sm:p-3.5 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-2"
                >
                  <h3 className="text-xs font-black uppercase text-slate-600 dark:text-slate-300 tracking-wider flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Kokurikuler</span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {(() => {
                      const kokuParts = formatKokurikulerParts(rapor.catatan_kokurikuler);
                      return (
                        <>
                          {kokuParts.body}
                          {kokuParts.boldSuffix && (
                            <strong className="font-bold text-slate-800 dark:text-slate-100">
                              {kokuParts.boldSuffix}
                            </strong>
                          )}
                        </>
                      );
                    })()}
                  </p>
                </Card>
              )}

              <Card
                noPadding
                className="p-3 sm:p-3.5 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-2"
              >
                <h3 className="text-xs font-black uppercase text-slate-600 dark:text-slate-300 tracking-wider flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                  <Award className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Ekstrakurikuler</span>
                </h3>
                {rapor.ekskul && rapor.ekskul.length > 0 ? (
                  <div className="space-y-1.5">
                    {rapor.ekskul?.map((e, i) => {
                      const ekParts = formatEkskulKeterangan(e);
                      return (
                        <div
                          key={`${e.nama_ekskul}-${i}`}
                          className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                              {e.nama_ekskul}
                            </span>
                            {e.predikat && (
                              <Badge className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-none text-[10px] font-bold">
                                Predikat {e.predikat}
                              </Badge>
                            )}
                          </div>
                          {ekParts.fullText && ekParts.fullText !== '-' && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                              {ekParts.body}
                              {ekParts.boldSuffix && (
                                <strong className="font-bold text-slate-700 dark:text-slate-200">
                                  {ekParts.boldSuffix}
                                </strong>
                              )}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">
                    Belum ada catatan kegiatan ekstrakurikuler pada semester ini.
                  </p>
                )}
              </Card>

              <Card
                noPadding
                className={`p-3 sm:p-3.5 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-2 ${
                  !(rapor.tampilkan_kokurikuler && rapor.catatan_kokurikuler) ? 'lg:col-span-1' : 'lg:col-span-2'
                }`}
              >
                <h3 className="text-xs font-black uppercase text-slate-600 dark:text-slate-300 tracking-wider flex items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                  <FileText className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Catatan Wali Kelas</span>
                  {rapor.wali_kelas_nama && (
                    <span className="ml-auto text-[11px] font-semibold normal-case text-slate-400">
                      {rapor.wali_kelas_nama}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed italic">
                  &ldquo;
                  {rapor.catatan_wali?.trim() ||
                    'Pertahankan semangat belajar, kedisiplinan, dan terus kembangkan potensi diri di semester berikutnya.'}
                  &rdquo;
                </p>
              </Card>
            </div>
          </div>
        )}
      </div>

      {/* Modal Pratinjau Lembar Rapor Resmi (A4) — Mode Read-Only Ber-Watermark */}
      {isPrintModalOpen && isPublished && printModalStudent && (
        <Suspense fallback={null}>
          <RaporSemesterPrintModal
            isOpen={isPrintModalOpen}
            onClose={() => setIsPrintModalOpen(false)}
            selectedStudent={printModalStudent}
            initialTahunPelajaranId={selectedTp}
            initialSemesterId={selectedSem}
            tahunPelajaranNama={effectiveTahunNama}
            semesterNama={effectiveSemesterNama}
            isJenjangSmk={isJenjangSmk}
            externalRaporData={rapor}
            externalSettingsData={rapor?.rapor_settings}
            externalSekolah={rapor?.sekolah}
            externalTenantInfo={rapor?.tenant_info}
            watermarkText={WATERMARK_ORANG_TUA}
            allowDownloadPdf={allowPdfDownload}
          />
        </Suspense>
      )}
    </div>
  );
}
