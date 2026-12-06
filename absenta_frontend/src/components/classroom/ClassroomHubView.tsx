import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  Link2,
  Megaphone,
  MessageCircle,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Send,
  Table as TableIcon,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  classroomApi,
  type ClassroomAttachment,
  type ClassroomCourseCard,
  type ClassroomStreamItem,
} from '@/api/classroom.api';
import { AcademicFilterToolbar, useAcademicFilter } from '@/components/common/academic-filter';
import { PersonPhoto } from '@/components/ui/PersonPhoto';
import { formatDate, formatDateTime } from '@/utils/date.utils';
import { cn, resolveMediaUrl } from '@/lib/utils';

// Code-splitting modal berat agar initial bundle & TTI Classroom ringan (CWV Optimization)
const BahanAjarReaderModal = lazy(() =>
  import('@/components/kurikulum/bahan-ajar/BahanAjarReaderModal').then((m) => ({
    default: m.BahanAjarReaderModal,
  }))
);
const ClassroomBookQuizModal = lazy(() =>
  import('./ClassroomBookQuizModal').then((m) => ({
    default: m.ClassroomBookQuizModal,
  }))
);
const ClassroomCreateItemModal = lazy(() =>
  import('./ClassroomCreateItemModal').then((m) => ({
    default: m.ClassroomCreateItemModal,
  }))
);
const ClassroomGradingDrawer = lazy(() =>
  import('./ClassroomGradingDrawer').then((m) => ({
    default: m.ClassroomGradingDrawer,
  }))
);
const ClassroomGradebookTab = lazy(() =>
  import('./ClassroomGradebookTab').then((m) => ({
    default: m.ClassroomGradebookTab,
  }))
);

const COURSE_GRADIENTS = [
  'from-indigo-600 via-blue-600 to-cyan-600',
  'from-emerald-600 via-teal-600 to-cyan-700',
  'from-purple-600 via-violet-600 to-indigo-700',
  'from-rose-600 via-pink-600 to-orange-500',
  'from-amber-600 via-orange-600 to-rose-600',
  'from-sky-600 via-blue-700 to-indigo-800',
];

const TASK_CARD_THEMES = [
  'bg-indigo-50/55 dark:bg-indigo-950/25 border-indigo-200/80 dark:border-indigo-800/60 border-l-4 border-l-indigo-500',
  'bg-emerald-50/55 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-800/60 border-l-4 border-l-emerald-500',
  'bg-amber-50/55 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/60 border-l-4 border-l-amber-500',
  'bg-rose-50/55 dark:bg-rose-950/25 border-rose-200/80 dark:border-rose-800/60 border-l-4 border-l-rose-500',
  'bg-sky-50/55 dark:bg-sky-950/25 border-sky-200/80 dark:border-sky-800/60 border-l-4 border-l-sky-500',
  'bg-violet-50/55 dark:bg-violet-950/25 border-violet-200/80 dark:border-violet-800/60 border-l-4 border-l-violet-500',
];

const HARI_SHORT_LABEL: Record<string, string> = {
  SENIN: 'Sen',
  SELASA: 'Sel',
  RABU: 'Rab',
  KAMIS: 'Kam',
  JUMAT: 'Jum',
  SABTU: 'Sab',
  MINGGU: 'Min',
};

const HARI_FULL_LABEL: Record<string, string> = {
  SENIN: 'Senin',
  SELASA: 'Selasa',
  RABU: 'Rabu',
  KAMIS: 'Kamis',
  JUMAT: 'Jumat',
  SABTU: 'Sabtu',
  MINGGU: 'Minggu',
};

export interface ClassroomHubViewProps {
  guruId?: string;
  onNavigateCbt?: () => void;
}

export const ClassroomHubView: React.FC<ClassroomHubViewProps> = React.memo(({
  guruId,
  onNavigateCbt,
}) => {
  const queryClient = useQueryClient();
  const [selectedCourse, setSelectedCourse] = useState<{ kelas_id: string; mapel_id: string } | null>(null);
  const [studentFilter, setStudentFilter] = useState<'all' | 'today' | 'tasks'>('all');
  const [roomTab, setRoomTab] = useState<'stream' | 'classwork' | 'cbt' | 'gradebook' | 'progress'>('stream');
  const [topicFilter, setTopicFilter] = useState<string>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ClassroomStreamItem | null>(null);
  const [gradingItemId, setGradingItemId] = useState<string | null>(null);
  const [activeQuizItem, setActiveQuizItem] = useState<ClassroomStreamItem | null>(null);
  const [readerModal, setReaderModal] = useState<{ isOpen: boolean; perangkatId?: string }>({ isOpen: false });
  const [filePreview, setFilePreview] = useState<{
    isOpen: boolean;
    nama: string;
    url: string;
    isImage: boolean;
    gallery?: Array<{ nama: string; url: string }>;
    activeIndex?: number;
  }>({
    isOpen: false,
    nama: '',
    url: '',
    isImage: false,
  });

  const handleOpenAttachment = (
    att: ClassroomAttachment,
    itemPerangkatId?: string | null,
    siblingAttachments?: ClassroomAttachment[]
  ) => {
    const cleanUrl = String(att.url || '').trim();
    if (att.tipe === 'PERANGKAT_AJAR' && itemPerangkatId) {
      setReaderModal({ isOpen: true, perangkatId: itemPerangkatId });
      return;
    }
    if (cleanUrl === 'INTERNAL_DIGITAL_READER' && itemPerangkatId) {
      setReaderModal({ isOpen: true, perangkatId: itemPerangkatId });
      return;
    }
    const resolvedUrl = resolveMediaUrl(cleanUrl) || cleanUrl;
    const lower = cleanUrl.split('?')[0].toLowerCase();
    const isImage = /\.(png|jpe?g|webp|gif)$/.test(lower);
    const isPdf = /\.pdf$/.test(lower);
    if (isImage) {
      const imageGallery = (siblingAttachments || [att])
        .filter((a) => a.tipe === 'FILE' && /\.(png|jpe?g|webp|gif)$/i.test(String(a.url || '').split('?')[0]))
        .map((a) => ({ nama: a.nama, url: resolveMediaUrl(a.url) || a.url }));
      const idx = Math.max(0, imageGallery.findIndex((g) => g.url === resolvedUrl));
      setFilePreview({
        isOpen: true,
        nama: att.nama,
        url: resolvedUrl,
        isImage: true,
        gallery: imageGallery.length > 1 ? imageGallery : undefined,
        activeIndex: idx,
      });
      return;
    }
    if (isPdf) {
      setFilePreview({ isOpen: true, nama: att.nama, url: resolvedUrl, isImage: false });
      return;
    }
    if (resolvedUrl) {
      window.open(resolvedUrl, '_blank', 'noopener,noreferrer');
    }
  };

  // Navigasi keyboard (Escape, ArrowLeft, ArrowRight) untuk Lightbox Pratinjau Foto
  useEffect(() => {
    if (!filePreview.isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFilePreview({ isOpen: false, nama: '', url: '', isImage: false });
      } else if (e.key === 'ArrowLeft' && filePreview.gallery && filePreview.gallery.length > 1) {
        const total = filePreview.gallery.length;
        const nextIdx = ((filePreview.activeIndex ?? 0) - 1 + total) % total;
        const nextItem = filePreview.gallery[nextIdx];
        setFilePreview((prev) => ({ ...prev, nama: nextItem.nama, url: nextItem.url, activeIndex: nextIdx }));
      } else if (e.key === 'ArrowRight' && filePreview.gallery && filePreview.gallery.length > 1) {
        const total = filePreview.gallery.length;
        const nextIdx = ((filePreview.activeIndex ?? 0) + 1) % total;
        const nextItem = filePreview.gallery[nextIdx];
        setFilePreview((prev) => ({ ...prev, nama: nextItem.nama, url: nextItem.url, activeIndex: nextIdx }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filePreview.isOpen, filePreview.gallery, filePreview.activeIndex]);

  // SSOT Konteks Akademik (Tahun Pelajaran & Semester)
  const academicFilter = useAcademicFilter({
    enableTp: true,
    enableSemester: true,
  });
  const selectedTpId = academicFilter.values.tahunPelajaranId || undefined;
  const selectedSemId = academicFilter.values.semesterId || undefined;

  // Reset ruang kelas terpilih HANYA jika pengguna benar-benar mengganti TP/Semester
  const prevPeriodRef = useRef<string | null>(null);
  useEffect(() => {
    const key = `${selectedTpId || ''}::${selectedSemId || ''}`;
    if (prevPeriodRef.current !== null && prevPeriodRef.current !== key) {
      setSelectedCourse(null);
    }
    prevPeriodRef.current = key;
  }, [selectedTpId, selectedSemId]);

  // Student inline submission state
  const [activeSubmitItemId, setActiveSubmitItemId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [answerAttachments, setAnswerAttachments] = useState<ClassroomAttachment[]>([]);
  const [answerLinkUrl, setAnswerLinkUrl] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);

  // Comment state per item
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const { data: coursesRes, isLoading: loadingCourses } = useQuery({
    queryKey: ['classroom-my-courses', guruId || '', selectedTpId || '', selectedSemId || ''],
    queryFn: () =>
      classroomApi.getMyCourses({
        ...(guruId ? { guru_id: guruId } : {}),
        ...(selectedTpId ? { tahun_pelajaran_id: selectedTpId } : {}),
        ...(selectedSemId ? { semester_id: selectedSemId } : {}),
      }),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const { data: streamRes, isLoading: loadingStream } = useQuery({
    queryKey: ['classroom-stream', selectedCourse?.kelas_id, selectedCourse?.mapel_id, selectedTpId || '', selectedSemId || ''],
    queryFn: () =>
      classroomApi.getCourseStream(selectedCourse!.kelas_id, selectedCourse!.mapel_id, {
        ...(selectedTpId ? { tahun_pelajaran_id: selectedTpId } : {}),
        ...(selectedSemId ? { semester_id: selectedSemId } : {}),
      }),
    enabled: Boolean(selectedCourse?.kelas_id && selectedCourse?.mapel_id),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const coursesData = coursesRes?.data;
  const courses: ClassroomCourseCard[] = coursesData?.courses || [];
  const roleMode = coursesData?.role_mode || 'siswa';
  const isArchiveMode = coursesData?.is_academic_active === false || streamRes?.data?.is_academic_active === false;
  const todayHariLabel = coursesData?.today_hari
    ? HARI_FULL_LABEL[coursesData.today_hari] || coursesData.today_hari
    : '';

  const { todayCourses, otherCourses, taskCourses } = useMemo(() => {
    const today = courses
      .filter((c) => c.is_today)
      .sort((a, b) => (a.today_time_range || '99:99').localeCompare(b.today_time_range || '99:99') || a.nama_mapel.localeCompare(b.nama_mapel));
    const other = courses.filter((c) => !c.is_today);
    const tasks = courses.filter((c) => c.pending_tasks > 0);
    return { todayCourses: today, otherCourses: other, taskCourses: tasks };
  }, [courses]);

  const parallelCourses = useMemo(() => {
    if (!selectedCourse) return [];
    return courses.filter((c) => c.mapel_id === selectedCourse.mapel_id);
  }, [courses, selectedCourse]);

  const stream = streamRes?.data;
  const uniqueTopics = useMemo(
    () =>
      Array.from(
        new Set((stream?.items || []).map((i) => (i.topik || '').trim()).filter(Boolean))
      ),
    [stream?.items]
  );
  const filteredStreamItems = useMemo(() => {
    const all = stream?.items || [];
    if (topicFilter === 'ALL') return all;
    return all.filter((i) => (i.topik || '').trim() === topicFilter);
  }, [stream?.items, topicFilter]);

  const submitMutation = useMutation({
    mutationFn: (itemId: string) =>
      classroomApi.submitAssignment(itemId, {
        jawaban_teks: answerText.trim() || undefined,
        lampiran: answerAttachments,
      }),
    onSuccess: () => {
      toast.success('Tugas berhasil diserahkan!');
      setActiveSubmitItemId(null);
      setAnswerText('');
      setAnswerAttachments([]);
      setAnswerLinkUrl('');
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
      queryClient.invalidateQueries({ queryKey: ['classroom-my-courses'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal menyerahkan tugas.');
    },
  });

  const commentMutation = useMutation({
    mutationFn: ({ itemId, isi }: { itemId: string; isi: string }) => classroomApi.addComment(itemId, isi),
    onSuccess: (_, vars) => {
      setCommentDrafts((prev) => ({ ...prev, [vars.itemId]: '' }));
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Gagal mengirim komentar.');
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: (itemId: string) => classroomApi.deleteItem(itemId),
    onSuccess: () => {
      toast.success('Konten dihapus.');
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
      queryClient.invalidateQueries({ queryKey: ['classroom-my-courses'] });
    },
  });

  const togglePinMutation = useMutation({
    mutationFn: (itemId: string) => classroomApi.togglePin(itemId),
    onSuccess: (resp) => {
      toast.success(resp?.data?.is_pinned ? 'Kiriman disematkan di paling atas.' : 'Sematan dilepas.');
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
    },
  });

  const publishDraftMutation = useMutation({
    mutationFn: (itemId: string) => classroomApi.publishDraft(itemId),
    onSuccess: () => {
      toast.success('Konten berhasil diterbitkan ke siswa.');
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
      queryClient.invalidateQueries({ queryKey: ['classroom-my-courses'] });
    },
  });

  const markReadMutation = useMutation({
    mutationFn: (itemId: string) => classroomApi.markRead(itemId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
    },
  });

  const handleOpenSubmit = (item: ClassroomStreamItem) => {
    setActiveSubmitItemId(item.id);
    setAnswerText(item.my_submission?.jawaban_teks || '');
    setAnswerAttachments(
      Array.isArray(item.my_submission?.lampiran_json) ? item.my_submission.lampiran_json : []
    );
    setAnswerLinkUrl('');
  };

  const handleStudentFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 8 - answerAttachments.length);
    if (remainingSlots === 0) {
      toast.error('Maksimal 8 lampiran jawaban.');
      e.target.value = '';
      return;
    }

    const validFiles: File[] = [];
    for (const file of files) {
      if (file.type.startsWith('video/') || /\.(mp4|mov|mkv|avi|webm|m4v|3gp)$/i.test(file.name)) {
        toast.error(`"${file.name}" ditolak — upload file video langsung tidak diperbolehkan. Unggah ke TikTok/YouTube/IG/FB/Drive lalu tempel linknya.`);
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast.error(`"${file.name}" melebihi batas maksimal 10MB.`);
        continue;
      }
      validFiles.push(file);
    }

    const toUpload = validFiles.slice(0, remainingSlots);
    if (toUpload.length === 0) {
      e.target.value = '';
      return;
    }

    try {
      setUploadingFile(true);
      const uploaded: ClassroomAttachment[] = [];
      for (const file of toUpload) {
        const res = await classroomApi.uploadFile(file);
        if (res?.data) uploaded.push(res.data);
      }
      if (uploaded.length > 0) {
        setAnswerAttachments((prev) => [...prev, ...uploaded]);
        toast.success(
          uploaded.length === 1
            ? `Berkas "${uploaded[0].nama}" terunggah.`
            : `${uploaded.length} foto/berkas jawaban terunggah.`
        );
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal mengunggah berkas.');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleAddAnswerLink = () => {
    const url = answerLinkUrl.trim();
    if (!url) return;
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    setAnswerAttachments((prev) => [...prev, { nama: normalized, url: normalized, tipe: 'LINK' }]);
    setAnswerLinkUrl('');
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 1: COURSE GRID (DAFTAR RUANG KELAS)
  // ═══════════════════════════════════════════════════════════════════════════
  if (!selectedCourse) {
    const renderCourseCard = (course: ClassroomCourseCard, idx: number) => {
      const grad = COURSE_GRADIENTS[idx % COURSE_GRADIENTS.length];
      const scheduleLabel =
        roleMode === 'siswa' && !course.is_today && course.schedule_days && course.schedule_days.length > 0
          ? course.schedule_days.map((d) => HARI_SHORT_LABEL[d] || d).join(', ')
          : null;

      return (
        <button
          key={`${course.kelas_id}::${course.mapel_id}`}
          type="button"
          onClick={() => {
            setSelectedCourse({ kelas_id: course.kelas_id, mapel_id: course.mapel_id });
            setRoomTab('stream');
          }}
          className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs hover:shadow-md hover:border-indigo-300 dark:hover:border-indigo-700 transition-all cursor-pointer flex flex-col"
        >
          <div className={cn('p-4 bg-gradient-to-br text-white relative', grad)}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/80">
                    {course.nama_kelas}
                  </span>
                  {roleMode === 'siswa' && course.is_today && (
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-400/25 border border-emerald-200/40 text-[9px] font-black uppercase tracking-wide text-emerald-50 inline-flex items-center gap-1">
                      <Calendar className="w-2.5 h-2.5" />
                      Hari Ini{course.today_time_range ? ` • ${course.today_time_range}` : ''}
                    </span>
                  )}
                </div>
                <h4 className="text-sm sm:text-base font-black truncate mt-0.5">
                  {course.nama_mapel}
                </h4>
              </div>
              {roleMode === 'siswa' && course.pending_tasks > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black shrink-0 shadow-xs">
                  {course.pending_tasks} Tugas
                </span>
              )}
              {roleMode === 'guru' && course.ungraded_count > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black shrink-0 shadow-xs">
                  {course.ungraded_count} Perlu Nilai
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 mt-3">
              <PersonPhoto
                name={course.nama_guru}
                foto={course.guru_foto}
                variant="circle"
                size="sm"
                className="border-white/50"
              />
              <span className="text-xs font-semibold text-white/95 truncate">
                {roleMode === 'guru' ? `${course.total_siswa} Siswa Terdaftar` : course.nama_guru}
              </span>
            </div>
          </div>

          <div className="p-3.5 flex-1 flex flex-col justify-between gap-2 text-xs">
            <div className="space-y-1">
              {course.next_deadline_title ? (
                <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 truncate flex items-center gap-1">
                  <Clock className="w-3 h-3 shrink-0" />
                  Tenggat: {course.next_deadline_title}
                </p>
              ) : course.last_material ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Terbaru: {course.last_material}
                </p>
              ) : (
                <p className="text-[11px] text-slate-400 italic">Belum ada kiriman materi/tugas</p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] font-bold text-slate-500">
              <span className="truncate">
                {typeof course.total_meetings === 'number' && course.total_meetings > 0
                  ? `${course.total_meetings} Pertemuan • `
                  : ''}
                {course.total_tasks} Tugas &bull; {course.total_items} Kiriman
                {scheduleLabel ? ` • ${scheduleLabel}` : ''}
              </span>
              <span className="text-indigo-600 dark:text-indigo-400 group-hover:translate-x-0.5 transition-transform shrink-0">
                Masuk →
              </span>
            </div>
          </div>
        </button>
      );
    };

    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-indigo-600" />
                <span>Absenta Classroom</span>
              </h3>
              <p className="text-xs text-slate-500">
                {roleMode === 'guru'
                  ? 'Kelola materi, tugas multi-kelas, penilaian, dan sinkronisasi ke Buku Nilai secara terpadu.'
                  : 'Ruang kelas digital otomatis untuk semua mata pelajaran Anda — materi jurnal, tugas, & CBT di satu tempat.'}
              </p>
            </div>
            <div className="shrink-0 self-start sm:self-auto">
              <AcademicFilterToolbar {...academicFilter.toolbarProps} variant="compact" />
            </div>
          </div>

          {isArchiveMode && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs font-semibold">
              Mode Arsip (Read-Only): Anda sedang melihat Classroom pada periode akademik non-aktif (TP {coursesData?.tahun_pelajaran} &bull; {coursesData?.semester}).
            </div>
          )}

          {roleMode === 'siswa' && courses.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setStudentFilter('all')}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5',
                  studentFilter === 'all'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                )}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Semua Mapel
                <span className={cn('px-1.5 py-0.2 rounded-full text-[10px]', studentFilter === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700')}>
                  {courses.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStudentFilter('today')}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5',
                  studentFilter === 'today'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                )}
              >
                <Calendar className="w-3.5 h-3.5" />
                Hari Ini{todayHariLabel ? ` (${todayHariLabel})` : ''}
                <span className={cn('px-1.5 py-0.2 rounded-full text-[10px]', studentFilter === 'today' ? 'bg-white/20 text-white' : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300')}>
                  {todayCourses.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStudentFilter('tasks')}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5',
                  studentFilter === 'tasks'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                )}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Ada Tugas
                <span className={cn('px-1.5 py-0.2 rounded-full text-[10px]', studentFilter === 'tasks' ? 'bg-white/20 text-white' : taskCourses.length > 0 ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300' : 'bg-slate-200 dark:bg-slate-700')}>
                  {taskCourses.length}
                </span>
              </button>
            </div>
          )}
        </div>

        {loadingCourses ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-44 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
            ))}
          </div>
        ) : courses.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
            <BookOpen className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              Belum ada ruang kelas aktif pada Tahun Pelajaran ini.
            </p>
            <p className="text-xs text-slate-400">
              Ruang kelas akan otomatis muncul begitu Jadwal KBM rombel Anda diterbitkan oleh Kurikulum.
            </p>
          </div>
        ) : roleMode === 'siswa' && studentFilter === 'today' ? (
          todayCourses.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Tidak ada jadwal KBM hari ini{todayHariLabel ? ` (${todayHariLabel})` : ''}.
              </p>
              <p className="text-xs text-slate-400">
                Anda tetap bisa membuka materi atau mengerjakan tugas melalui tab Semua Mapel.
              </p>
              <button
                type="button"
                onClick={() => setStudentFilter('all')}
                className="mt-2 px-3.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100 cursor-pointer"
              >
                Lihat Semua Mapel
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {todayCourses.map((course, idx) => renderCourseCard(course, idx))}
            </div>
          )
        ) : roleMode === 'siswa' && studentFilter === 'tasks' ? (
          taskCourses.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Semua tugas sudah beres!
              </p>
              <p className="text-xs text-slate-400">
                Tidak ada tugas yang belum dikumpulkan pada seluruh mata pelajaran Anda.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {taskCourses.map((course, idx) => renderCourseCard(course, idx))}
            </div>
          )
        ) : roleMode === 'siswa' && todayCourses.length > 0 ? (
          <div className="space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Jadwal Hari Ini{todayHariLabel ? ` • ${todayHariLabel}` : ''} ({todayCourses.length} Mapel)
                </h4>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {todayCourses.map((course, idx) => renderCourseCard(course, idx))}
              </div>
            </div>

            {otherCourses.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" />
                    Mata Pelajaran Lainnya Minggu Ini ({otherCourses.length} Mapel)
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {otherCourses.map((course, idx) => renderCourseCard(course, idx + todayCourses.length))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {courses.map((course, idx) => renderCourseCard(course, idx))}
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 2: DETAIL RUANG KELAS (4 TABS ALA GOOGLE CLASSROOM)
  // ═══════════════════════════════════════════════════════════════════════════
  const isGuru = (stream?.role_mode || roleMode) === 'guru';
  const taskItems = (stream?.items || []).filter((i) => i.tipe === 'TUGAS');

  return (
    <div className="space-y-4">
      {/* Banner Header Ruang Kelas */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => setSelectedCourse(null)}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer shrink-0"
              title="Kembali ke Daftar Kelas"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/80 block">
                {stream?.course.nama_kelas || 'Ruang Kelas'} &bull; {stream?.course.total_siswa ?? 0} Siswa
              </span>
              <h3 className="text-base sm:text-xl font-black truncate">
                {stream?.course.nama_mapel || 'Memuat Ruang Kelas...'}
              </h3>
              <div className="flex items-center gap-2 mt-1.5">
                <PersonPhoto
                  name={stream?.course.nama_guru}
                  foto={stream?.course.guru_foto}
                  variant="circle"
                  size="sm"
                  className="border-white/60 w-6 h-6 text-[10px]"
                />
                <p className="text-xs text-white/95 font-semibold truncate">
                  Pengampu: {stream?.course.nama_guru || '-'}
                </p>
              </div>
            </div>
          </div>

          {isGuru && !isArchiveMode && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 text-xs font-black shadow-xs cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              Buat Tugas / Materi
            </button>
          )}
          {isArchiveMode && (
            <span className="px-3 py-1.5 rounded-xl bg-amber-400/20 border border-amber-200/40 text-amber-100 text-[11px] font-bold shrink-0 self-start sm:self-auto">
              Arsip (Read-Only)
            </span>
          )}
        </div>

        {/* Strip Telemetri Progres Pertemuan KBM (Read-Only dari SesiAbsensi) */}
        {stream?.kbm_progress && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/15 border border-white/20 text-white">
              <Calendar className="w-3.5 h-3.5 text-emerald-200" />
              {stream.kbm_progress.total_meetings > 0
                ? `Pertemuan ke-${stream.kbm_progress.total_meetings}`
                : 'Belum Ada Pertemuan KBM'}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/15 border border-white/20 text-white/95">
              <BookOpen className="w-3.5 h-3.5 text-sky-200" />
              Jurnal Materi: {stream.kbm_progress.jurnal_filled_count}/{stream.kbm_progress.total_meetings}
            </span>
            {stream.kbm_progress.last_meeting_date && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/15 border border-white/20 text-white/90">
                <Clock className="w-3.5 h-3.5 text-amber-200" />
                Terakhir: {formatDate(stream.kbm_progress.last_meeting_date)}
              </span>
            )}
            {isGuru && stream.kbm_progress.class_avg_hadir_pct != null && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-400/20 border border-emerald-200/40 text-emerald-50">
                <Users className="w-3.5 h-3.5" />
                Rata-rata Hadir Kelas: {stream.kbm_progress.class_avg_hadir_pct}%
              </span>
            )}
            {!isGuru && stream.my_progress?.hadir_pct != null && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-400/20 border border-emerald-200/40 text-emerald-50">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Hadir Saya: {stream.kbm_progress.my_hadir_count ?? 0}/{stream.kbm_progress.my_total_absen ?? 0} ({stream.my_progress.hadir_pct}%)
              </span>
            )}
            {stream.curriculum_roadmap?.has_plan && stream.curriculum_roadmap.total_alokasi_jp > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/15 border border-white/20 text-white/95">
                <ClipboardList className="w-3.5 h-3.5 text-violet-200" />
                Target Promes/ATP: {stream.curriculum_roadmap.total_alokasi_jp} JP
              </span>
            )}
          </div>
        )}

        {/* 4 Tab Navigasi Ruang Kelas */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
          {(
            [
              { id: 'stream', label: 'Aliran Kelas', icon: Megaphone },
              { id: 'classwork', label: `Tugas & Materi (${taskItems.length})`, icon: ClipboardList },
              { id: 'cbt', label: `Kuis & CBT (${stream?.cbt_exams.length ?? 0})`, icon: FileText },
              ...(isGuru ? [{ id: 'gradebook', label: 'Rekap Nilai', icon: TableIcon }] : []),
              ...(!isGuru ? [{ id: 'progress', label: 'Progres Saya', icon: GraduationCap }] : []),
            ] as Array<{ id: typeof roomTab; label: string; icon: any }>
          ).map((t) => {
            const Icon = t.icon;
            const active = roomTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setRoomTab(t.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0',
                  active ? 'bg-white text-indigo-700 shadow-xs' : 'bg-white/15 text-white hover:bg-white/25'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loadingStream ? (
        <div className="h-56 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
      ) : roomTab === 'stream' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Kolom Utama Aliran (8) */}
          <div className="lg:col-span-8 space-y-3">
            {uniqueTopics.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setTopicFilter('ALL')}
                  className={cn(
                    'px-2.5 py-1 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors',
                    topicFilter === 'ALL'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  )}
                >
                  Semua Topik
                </button>
                {uniqueTopics.map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => setTopicFilter(tp)}
                    className={cn(
                      'px-2.5 py-1 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors',
                      topicFilter === tp
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    {tp}
                  </button>
                ))}
              </div>
            )}

            {filteredStreamItems.length === 0 && (stream?.kbm_sessions || []).length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
                Belum ada kiriman di aliran kelas ini.
              </div>
            ) : (
              filteredStreamItems.map((item, itemIdx) => (
                <div
                  key={item.id}
                  className={cn(
                    'border rounded-2xl p-4 shadow-2xs space-y-3 transition-colors',
                    TASK_CARD_THEMES[itemIdx % TASK_CARD_THEMES.length]
                  )}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {item.is_pinned && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9.5px] font-black inline-flex items-center gap-0.5">
                            <Pin className="w-2.5 h-2.5" /> Disematkan
                          </span>
                        )}
                        {isGuru && item.status === 'DRAFT' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[9.5px] font-black uppercase">
                            Draft
                          </span>
                        )}
                        {isGuru && item.is_scheduled && item.published_at && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[9.5px] font-black">
                            Terjadwal: {formatDateTime(item.published_at)}
                          </span>
                        )}
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-black uppercase',
                            item.tipe === 'TUGAS'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              : item.tipe === 'MATERI'
                              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                          )}
                        >
                          {item.tipe}
                        </span>
                        {item.topik && (
                          <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold">
                            {item.topik}
                          </span>
                        )}
                        {item.tenggat_waktu && (
                          <span className="text-[10.5px] font-bold text-slate-500">
                            Tenggat: {formatDateTime(item.tenggat_waktu)}
                            {!item.izinkan_terlambat ? ' (Terkunci)' : ''}
                          </span>
                        )}
                        {item.target_sumatif_slot && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                            SUM {item.target_sumatif_slot}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white mt-1">
                        {item.judul}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {isGuru && (item.status === 'DRAFT' || item.is_scheduled) && !isArchiveMode && (
                        <button
                          type="button"
                          onClick={() => publishDraftMutation.mutate(item.id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Terbitkan
                        </button>
                      )}
                      {isGuru && (item.tipe !== 'TUGAS' || item.wajib_kumpul === false) && (
                        <span className="px-2 py-1 rounded-lg bg-white/80 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[10.5px] font-bold">
                          Dibaca {item.read_count ?? 0}/{stream?.course.total_siswa ?? 0}
                        </span>
                      )}
                      {!isGuru && (item.tipe !== 'TUGAS' || item.wajib_kumpul === false) && (
                        item.my_read_at ? (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Sudah Dibaca
                          </span>
                        ) : !isArchiveMode ? (
                          <button
                            type="button"
                            disabled={markReadMutation.isPending}
                            onClick={() => markReadMutation.mutate(item.id)}
                            className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Tandai Dibaca
                          </button>
                        ) : null
                      )}
                      {item.tipe === 'TUGAS' && item.wajib_kumpul === false && (
                        <span className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
                          Tugas Baca / Mandiri
                        </span>
                      )}
                      {isGuru && item.tipe === 'TUGAS' && (item.quiz_questions?.length || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveQuizItem(item)}
                          className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/80 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                        >
                          <BookOpen className="w-3 h-3" />
                          Pratinjau PG ({item.quiz_questions!.length})
                        </button>
                      )}
                      {isGuru && item.tipe === 'TUGAS' && item.wajib_kumpul !== false && (
                        <button
                          type="button"
                          onClick={() => setGradingItemId(item.id)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Nilai ({item.submission_stats?.submitted ?? 0}/{item.submission_stats?.total_siswa ?? 0})
                        </button>
                      )}
                      {isGuru && !isArchiveMode && (
                        <>
                          <button
                            type="button"
                            onClick={() => togglePinMutation.mutate(item.id)}
                            className={cn(
                              'p-1.5 rounded-lg cursor-pointer',
                              item.is_pinned
                                ? 'text-indigo-600 bg-indigo-100/80 dark:bg-indigo-950/60'
                                : 'text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
                            )}
                            title={item.is_pinned ? 'Lepas sematan' : 'Sematkan di atas'}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingItem(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer"
                            title="Edit konten"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteItemMutation.mutate(item.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Hapus kiriman"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {!isGuru && item.tipe === 'TUGAS' && item.wajib_kumpul !== false && (!isArchiveMode || item.my_submission) && (
                        (item.quiz_questions?.length || 0) > 0 ? (
                          <button
                            type="button"
                            onClick={() => setActiveQuizItem(item)}
                            className={cn(
                              'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1',
                              item.my_submission
                                ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200/80'
                                : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                            )}
                          >
                            <BookOpen className="w-3 h-3" />
                            {item.my_submission
                              ? `Nilai PG: ${item.my_submission.nilai ?? 0} (Lihat)`
                              : `Baca & Kerjakan PG (${item.quiz_questions!.length})`}
                          </button>
                        ) : (
                        <button
                          type="button"
                          disabled={isArchiveMode}
                          onClick={() => !isArchiveMode && handleOpenSubmit(item)}
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-[11px] font-bold',
                            isArchiveMode ? 'cursor-default opacity-80' : 'cursor-pointer',
                            item.my_submission?.status === 'DINILAI'
                              ? 'bg-emerald-100 text-emerald-700'
                              : item.my_submission
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                          )}
                        >
                          {item.my_submission?.status === 'DINILAI'
                            ? `Nilai: ${item.my_submission.nilai}`
                            : item.my_submission
                            ? isArchiveMode
                              ? 'Sudah Dikumpulkan'
                              : 'Perbarui Jawaban'
                            : 'Kerjakan / Kumpul'}
                        </button>
                        )
                      )}
                    </div>
                  </div>

                  {item.deskripsi && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                      {item.deskripsi}
                    </p>
                  )}

                  {(item.lampiran.length > 0 || item.perangkat_ajar_id) && (
                    <div className="space-y-2">
                      {/* Galeri Foto Lampiran (Slide / Catatan Papan Tulis) — Klik untuk Live Preview */}
                      {item.lampiran.some((a) => a.tipe === 'FILE' && /\.(png|jpe?g|webp|gif)$/i.test(a.url.split('?')[0])) && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                          {item.lampiran.map((att, i) => {
                            const isImg = att.tipe === 'FILE' && /\.(png|jpe?g|webp|gif)$/i.test(att.url.split('?')[0]);
                            if (!isImg) return null;
                            return (
                              <button
                                key={`img-${i}`}
                                type="button"
                                onClick={() => handleOpenAttachment(att, item.perangkat_ajar_id, item.lampiran)}
                                className="group relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 aspect-[4/3] bg-slate-100 dark:bg-slate-800 cursor-pointer"
                                title={`Pratinjau ${att.nama}`}
                              >
                                <img
                                  src={resolveMediaUrl(att.url)}
                                  alt={att.nama}
                                  loading="lazy"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                                <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-slate-900/70 text-white text-[9px] font-bold inline-flex items-center gap-0.5">
                                  <Eye className="w-2.5 h-2.5" /> Lihat
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2">
                        {item.perangkat_ajar_id && !item.lampiran.some((a) => a.tipe === 'PERANGKAT_AJAR') && (
                          <button
                            type="button"
                            onClick={() => setReaderModal({ isOpen: true, perangkatId: item.perangkat_ajar_id! })}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Buka Live Preview Modul</span>
                          </button>
                        )}
                        {item.lampiran.map((att, i) => {
                          const isImg = att.tipe === 'FILE' && /\.(png|jpe?g|webp|gif)$/i.test(att.url.split('?')[0]);
                          if (isImg) return null;
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleOpenAttachment(att, item.perangkat_ajar_id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-indigo-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                            >
                              {att.tipe === 'PERANGKAT_AJAR' ? (
                                <Eye className="w-3 h-3 text-emerald-600" />
                              ) : att.tipe === 'FILE' ? (
                                <Paperclip className="w-3 h-3" />
                              ) : (
                                <Link2 className="w-3 h-3" />
                              )}
                              <span className="truncate max-w-[200px]">{att.nama}</span>
                              {att.tipe === 'PERANGKAT_AJAR' ? (
                                <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-black">
                                  PREVIEW
                                </span>
                              ) : (
                                <ExternalLink className="w-3 h-3 opacity-60" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Feedback Guru ke Siswa */}
                  {!isGuru && item.my_submission?.feedback_guru && (
                    <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 text-xs text-emerald-800 dark:text-emerald-200">
                      <strong>Catatan Guru:</strong> {item.my_submission.feedback_guru}
                    </div>
                  )}

                  {/* Form Serahkan Jawaban Siswa */}
                  {!isGuru && activeSubmitItemId === item.id && (() => {
                    const isVideoTask =
                      /cara pengumpulan[^\n]*(tiktok|youtube|instagram|facebook|video)|buat video|tugas video|vlog/i.test(
                        `${item.judul} ${item.deskripsi || ''}`
                      );
                    return (
                    <div className="p-3 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/70 dark:border-indigo-900/50 space-y-2.5">
                      {isVideoTask && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                          Tugas Video: Cukup tempelkan tautan video (TikTok / YouTube / Instagram / Facebook / Google Drive) — unggah file dinonaktifkan.
                        </div>
                      )}
                      <textarea
                        rows={3}
                        value={answerText}
                        onChange={(e) => setAnswerText(e.target.value)}
                        placeholder={
                          isVideoTask
                            ? 'Tuliskan catatan singkat / judul video (opsional), lalu tempelkan tautan video di bawah...'
                            : 'Ketik jawaban Anda di sini (opsional jika mengunggah berkas/link)...'
                        }
                        className="w-full text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!isVideoTask && (
                          <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold cursor-pointer">
                            <Upload className="w-3 h-3 text-indigo-600" />
                            {uploadingFile ? 'Mengunggah...' : 'Unggah File (maks 10MB)'}
                            <input
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                              multiple
                              className="hidden"
                              onChange={handleStudentFileUpload}
                              disabled={uploadingFile}
                            />
                          </label>
                        )}
                        <input
                          type="text"
                          value={answerLinkUrl}
                          onChange={(e) => setAnswerLinkUrl(e.target.value)}
                          placeholder="Tempel link YouTube / TikTok / IG / FB / Drive..."
                          className="flex-1 min-w-[160px] text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={handleAddAnswerLink}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                        >
                          + Link
                        </button>
                      </div>
                      {answerAttachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {answerAttachments.map((att, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 text-[11px] font-semibold"
                            >
                              <span className="truncate max-w-[160px]">{att.nama}</span>
                              <button
                                type="button"
                                onClick={() => setAnswerAttachments((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-rose-500 cursor-pointer"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveSubmitItemId(null)}
                          className="px-3 py-1 rounded-lg text-xs font-bold text-slate-500 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={submitMutation.isPending}
                          onClick={() => submitMutation.mutate(item.id)}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" />
                          Serahkan Tugas
                        </button>
                      </div>
                    </div>
                    );
                  })()}

                  {/* Diskusi Komentar Kelas */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    {item.comments.length > 0 && (
                      <div className="space-y-1.5">
                        {item.comments.map((c) => (
                          <div key={c.id} className="text-[11px] flex items-center gap-2">
                            <PersonPhoto
                              name={c.author_name}
                              foto={c.author_foto}
                              variant="circle"
                              size="sm"
                              className="w-6 h-6 text-[10px]"
                            />
                            <div className="min-w-0">
                              <span
                                className={cn(
                                  'font-bold mr-1.5',
                                  c.author_role === 'GURU' ? 'text-indigo-600' : 'text-slate-700 dark:text-slate-200'
                                )}
                              >
                                {c.author_name}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300">{c.isi}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {!isArchiveMode && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const text = (commentDrafts[item.id] || '').trim();
                          if (!text) return;
                          commentMutation.mutate({ itemId: item.id, isi: text });
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <input
                          type="text"
                          value={commentDrafts[item.id] || ''}
                          onChange={(e) => setCommentDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                          placeholder="Tulis pertanyaan atau komentar kelas..."
                          className="flex-1 text-[11px] px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700"
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-indigo-600 text-[11px] font-bold cursor-pointer"
                        >
                          Kirim
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Kolom Samping (4): Riwayat Materi Jurnal KBM (Otomatis dari Meja Kelas) */}
          <div className="lg:col-span-4 space-y-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                Materi Pertemuan (Dari Jurnal KBM)
              </h4>
              {(stream?.kbm_sessions || []).length === 0 ? (
                <p className="text-[11px] text-slate-400">Belum ada materi pertemuan yang tercatat di Jurnal KBM.</p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {stream!.kbm_sessions.map((s) => (
                    <div
                      key={s.sesi_id}
                      className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        {s.pertemuan_ke ? (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-black">
                            Pertemuan #{s.pertemuan_ke}
                          </span>
                        ) : <span />}
                        <span className="text-[10px] font-bold text-slate-400">
                          {formatDate(s.tanggal)}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{s.judul_materi}</p>
                      {s.deskripsi && <p className="text-[11px] text-slate-500 line-clamp-2">{s.deskripsi}</p>}
                      {s.file_tugas_url && (
                        <a
                          href={s.file_tugas_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                        >
                          <Paperclip className="w-3 h-3" /> Unduh LKPD / Modul
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : roomTab === 'classwork' ? (
        <div className="space-y-4">
          {/* Peta Kurikulum: Prota, Promes & ATP (Opsional — hanya tampil bila guru menyusun Prota/Promes/ATP) */}
          {stream?.curriculum_roadmap?.has_plan && (
            <div className="bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-emerald-900/50 rounded-2xl p-4 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  Peta Kurikulum (Prota, Promes &amp; ATP)
                </h4>
                {stream.curriculum_roadmap.total_alokasi_jp > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold">
                    Alokasi Semester: {stream.curriculum_roadmap.total_alokasi_jp} JP
                  </span>
                )}
              </div>

              {stream.curriculum_roadmap.prota_promes_docs.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {stream.curriculum_roadmap.prota_promes_docs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setReaderModal({ isOpen: true, perangkatId: doc.id })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50/70 hover:bg-emerald-100/80 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 text-xs font-bold text-emerald-800 dark:text-emerald-200 cursor-pointer"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase">
                        {doc.jenis}
                      </span>
                      <span className="truncate max-w-[220px]">{doc.judul}</span>
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {stream.curriculum_roadmap.atp_list.map((atp) => (
                <div key={atp.id} className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {atp.nama_atp} {atp.fase ? `(Fase ${atp.fase})` : ''}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                    {atp.tujuan.map((tp) => (
                      <div
                        key={tp.id}
                        className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 flex items-start gap-2"
                      >
                        <CheckCircle2
                          className={cn(
                            'w-3.5 h-3.5 mt-0.5 shrink-0',
                            tp.is_completed ? 'text-emerald-500' : 'text-slate-300 dark:text-slate-600'
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-400">
                              {tp.kode_tp}
                            </span>
                            <span className="text-[10px] font-bold text-slate-400">{tp.alokasi_jp} JP</span>
                          </div>
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {tp.judul_materi}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Modul Perangkat Ajar */}
          {(stream?.perangkat_ajar || []).length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Modul &amp; Bahan Ajar Mapel
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {stream!.perangkat_ajar.map((pa) => (
                  <button
                    key={pa.id}
                    type="button"
                    onClick={() => setReaderModal({ isOpen: true, perangkatId: pa.id })}
                    className="p-3 rounded-xl bg-slate-50 hover:bg-indigo-50/60 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer text-left"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9px] font-black uppercase shrink-0">
                        {pa.jenis}
                      </span>
                      <span className="truncate">{pa.judul}</span>
                    </div>
                    <Eye className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Daftar Tugas */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Daftar Tugas ({taskItems.length})
            </h4>
            {taskItems.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">Belum ada tugas pada mata pelajaran ini.</p>
            ) : (
              <div className="space-y-2.5">
                {taskItems.map((t, tIdx) => (
                  <div
                    key={t.id}
                    className={cn(
                      'p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors',
                      TASK_CARD_THEMES[tIdx % TASK_CARD_THEMES.length]
                    )}
                  >
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">{t.judul}</p>
                      <p className="text-[11px] text-slate-400">
                        {t.tenggat_waktu ? `Tenggat: ${formatDateTime(t.tenggat_waktu)}` : 'Tanpa tenggat'}
                      </p>
                    </div>
                    {t.wajib_kumpul === false ? (
                      <span className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-xs font-bold self-start sm:self-auto">
                        Tugas Baca / Mandiri
                      </span>
                    ) : isGuru ? (
                      <div className="flex items-center gap-1.5 self-start sm:self-auto">
                        {!isArchiveMode && (
                          <button
                            type="button"
                            onClick={() => setEditingItem(t)}
                            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setGradingItemId(t.id)}
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Lihat &amp; Nilai ({t.submission_stats?.submitted ?? 0}/{t.submission_stats?.total_siswa ?? 0})
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isArchiveMode && !(t.quiz_questions?.length && t.my_submission)}
                        onClick={() => {
                          if ((t.quiz_questions?.length || 0) > 0) {
                            setActiveQuizItem(t);
                            return;
                          }
                          if (isArchiveMode) return;
                          setRoomTab('stream');
                          handleOpenSubmit(t);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer self-start sm:self-auto disabled:opacity-60"
                      >
                        {t.my_submission?.status === 'DINILAI'
                          ? `Nilai: ${t.my_submission.nilai}`
                          : t.my_submission
                          ? 'Sudah Dikumpulkan'
                          : (t.quiz_questions?.length || 0) > 0
                          ? `Baca & Kerjakan PG (${t.quiz_questions!.length})`
                          : 'Kerjakan Tugas'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : roomTab === 'cbt' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Jadwal Kuis &amp; Ujian CBT Mapel Ini
            </h4>
            {onNavigateCbt && (
              <button
                type="button"
                onClick={onNavigateCbt}
                className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                Buka Portal CBT →
              </button>
            )}
          </div>
          {(stream?.cbt_exams || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">Belum ada jadwal ujian CBT untuk mapel ini.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stream!.cbt_exams.map((c) => (
                <div key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 dark:text-slate-100">{c.nama_sesi}</p>
                    <p className="text-[11px] text-slate-400">
                      {formatDateTime(c.waktu_mulai)} &bull; {c.durasi_menit} menit
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!isGuru && c.my_status === 'FINISHED' && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-black">
                        Selesai • Nilai: {c.my_score ?? 0}
                      </span>
                    )}
                    {!isGuru && c.my_status === 'IN_PROGRESS' && (
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10.5px] font-black">
                        Sedang Dikerjakan
                      </span>
                    )}
                    {!isGuru && (!c.my_status || c.my_status === 'STANDBY') && (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10.5px] font-bold">
                        Belum Dikerjakan
                      </span>
                    )}
                    {isGuru && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold">
                        {c.class_finished_count ?? 0}/{stream?.course.total_siswa ?? 0} Selesai
                        {c.class_avg_score != null ? ` • Rata-rata ${c.class_avg_score}` : ''}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                      {c.status_sesi}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : roomTab === 'gradebook' && isGuru && stream ? (
        <Suspense fallback={<div className="h-56 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />}>
          <ClassroomGradebookTab
            kelasId={stream.course.kelas_id}
            namaKelas={stream.course.nama_kelas}
            mapelId={stream.course.mapel_id}
            namaMapel={stream.course.nama_mapel}
            tahunPelajaranId={selectedTpId}
            semesterId={selectedSemId}
          />
        </Suspense>
      ) : (
        /* Progres Saya (Siswa) */
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs">
            <span className="text-[11px] font-bold text-slate-400 block">Kehadiran Mapel</span>
            <span className="text-2xl font-black text-emerald-600">
              {stream?.my_progress?.hadir_pct != null ? `${stream.my_progress.hadir_pct}%` : '—'}
            </span>
            <span className="text-[10.5px] text-slate-500 block mt-0.5">
              Alpa: {stream?.my_progress?.alpa_count ?? 0}×
            </span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs">
            <span className="text-[11px] font-bold text-slate-400 block">Tugas Selesai</span>
            <span className="text-2xl font-black text-indigo-600">
              {stream?.my_progress?.tasks_completed ?? 0}/{stream?.my_progress?.tasks_total ?? 0}
            </span>
            <span className="text-[10.5px] text-slate-500 block mt-0.5">Pengumpulan Classroom</span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs">
            <span className="text-[11px] font-bold text-slate-400 block">Rata-Rata Tugas</span>
            <span className="text-2xl font-black text-blue-600">
              {stream?.my_progress?.avg_task_score != null ? stream.my_progress.avg_task_score : '—'}
            </span>
            <span className="text-[10.5px] text-slate-500 block mt-0.5">Tugas yang sudah dinilai</span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs">
            <span className="text-[11px] font-bold text-slate-400 block">Nilai Rapor / Sumatif</span>
            <span className="text-2xl font-black text-slate-800 dark:text-slate-100">
              {stream?.my_progress?.rapor_nilai != null ? stream.my_progress.rapor_nilai : '—'}
            </span>
            <span className="text-[10.5px] text-slate-500 block mt-0.5">Semester aktif</span>
          </div>
        </div>
      )}

      {/* Modals Guru (Lazy-loaded untuk CWV optimal) */}
      <Suspense fallback={null}>
        {isGuru && stream && (createOpen || Boolean(editingItem)) && (
          <ClassroomCreateItemModal
            key={editingItem?.id || 'create-new'}
            isOpen={createOpen || Boolean(editingItem)}
            onClose={() => {
              setCreateOpen(false);
              setEditingItem(null);
            }}
            editingItem={editingItem}
            defaultKelasId={stream.course.kelas_id}
            defaultTingkat={
              courses.find(
                (c) => c.kelas_id === stream.course.kelas_id && c.mapel_id === stream.course.mapel_id
              )?.tingkat ?? null
            }
            mapelId={stream.course.mapel_id}
            mapelNama={stream.course.nama_mapel}
            parallelCourses={parallelCourses}
            perangkatAjarList={stream.perangkat_ajar}
            atpTujuanList={(stream.curriculum_roadmap?.atp_list || []).flatMap((a) => a.tujuan)}
            existingTopics={uniqueTopics}
          />
        )}
        {isGuru && gradingItemId && (
          <ClassroomGradingDrawer
            itemId={gradingItemId}
            onClose={() => setGradingItemId(null)}
          />
        )}

        {/* Lembar Bacaan & Latihan PG Interaktif (Gaya Buku Bacaan + Auto-Grade) */}
        {activeQuizItem && (
          <ClassroomBookQuizModal
            key={activeQuizItem.id}
            item={
              (stream?.items || []).find((it) => it.id === activeQuizItem.id) || activeQuizItem
            }
            isGuru={isGuru}
            isArchiveMode={isArchiveMode}
            onClose={() => setActiveQuizItem(null)}
          />
        )}

        {/* Live Preview Modul & Bahan Ajar (Guru & Siswa — terisolasi penuh pada mode Siswa) */}
        {stream && readerModal.isOpen && (
          <BahanAjarReaderModal
            isOpen={readerModal.isOpen}
            onClose={() => setReaderModal({ isOpen: false })}
            perangkatId={readerModal.perangkatId}
            mapelId={stream.course.mapel_id}
            mapelNama={stream.course.nama_mapel}
            kelasNama={stream.course.nama_kelas}
            isolatedMode={!isGuru}
          />
        )}
      </Suspense>

      {/* Live Preview Lampiran PDF / Gambar Langsung di Classroom */}
      {filePreview.isOpen && (
        <div className="fixed inset-0 z-[160] bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl w-full max-w-4xl h-[90dvh] sm:h-[85dvh] flex flex-col overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                  {filePreview.nama}
                </h4>
                <p className="text-[11px] text-slate-500">Pratinjau Lampiran Classroom</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={filePreview.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Buka Tab Baru
                </a>
                <button
                  type="button"
                  onClick={() => setFilePreview({ isOpen: false, nama: '', url: '', isImage: false })}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 dark:bg-slate-950 overflow-auto flex items-center justify-center p-2 relative">
              {filePreview.isImage ? (
                <>
                  {filePreview.gallery && filePreview.gallery.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const total = filePreview.gallery!.length;
                        const nextIdx = ((filePreview.activeIndex ?? 0) - 1 + total) % total;
                        const nextItem = filePreview.gallery![nextIdx];
                        setFilePreview((prev) => ({ ...prev, nama: nextItem.nama, url: nextItem.url, activeIndex: nextIdx }));
                      }}
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white shadow-lg cursor-pointer z-10"
                      title="Foto sebelumnya"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                  )}
                  <img
                    src={filePreview.url}
                    alt={filePreview.nama}
                    className="max-w-full max-h-full object-contain rounded-lg shadow-sm"
                  />
                  {filePreview.gallery && filePreview.gallery.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const total = filePreview.gallery!.length;
                          const nextIdx = ((filePreview.activeIndex ?? 0) + 1) % total;
                          const nextItem = filePreview.gallery![nextIdx];
                          setFilePreview((prev) => ({ ...prev, nama: nextItem.nama, url: nextItem.url, activeIndex: nextIdx }));
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white shadow-lg cursor-pointer z-10"
                        title="Foto berikutnya"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                      <span className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-slate-900/75 text-white text-xs font-bold">
                        Foto {(filePreview.activeIndex ?? 0) + 1} / {filePreview.gallery.length}
                      </span>
                    </>
                  )}
                </>
              ) : (
                <iframe
                  src={filePreview.url}
                  title={filePreview.nama}
                  className="w-full h-full rounded-lg border-0 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

ClassroomHubView.displayName = 'ClassroomHubView';
