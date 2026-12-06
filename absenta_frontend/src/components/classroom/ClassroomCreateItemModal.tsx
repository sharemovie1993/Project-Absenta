import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Calendar,
  ClipboardList,
  Database,
  Image as ImageIcon,
  Link2,
  Paperclip,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  classroomApi,
  type ClassroomAttachment,
  type ClassroomCourseCard,
  type ClassroomQuizQuestion,
  type ClassroomStreamItem,
} from '@/api/classroom.api';
import { formatLocalDateTime } from '@/utils/attendance/time';
import { cn, resolveMediaUrl } from '@/lib/utils';

export interface ClassroomTaskPreset {
  id: string;
  emoji: string;
  label: string;
  wajibKumpul: boolean;
  defaultTitle: string;
  titlePlaceholder: string;
  instructionTemplate: string;
}

interface VideoPlatformVariant {
  id: string;
  label: string;
  uploadInstruction: string;
}

const VIDEO_PLATFORM_VARIANTS: VideoPlatformVariant[] = [
  {
    id: 'all',
    label: 'Semua Platform',
    uploadInstruction:
      '📤 Cara Pengumpulan: Unggah video ke YouTube, TikTok, Instagram (Reels), Facebook, atau Google Drive (pastikan link dapat diakses publik/guru), lalu tempelkan tautannya di kolom Link Jawaban Classroom.',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    uploadInstruction:
      '📤 Cara Pengumpulan (TikTok): Unggah video vertikal (9:16) ke akun TikTok Anda (pastikan akun tidak diprivat agar guru dapat menilai), lalu salin & tempelkan tautan video TikTok di kolom Link Jawaban Classroom.',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    uploadInstruction:
      '📤 Cara Pengumpulan (YouTube): Unggah video ke YouTube / YouTube Shorts dengan visibilitas Publik atau Tidak Publik (Unlisted), lalu salin & tempelkan tautan YouTube di kolom Link Jawaban Classroom.',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    uploadInstruction:
      '📤 Cara Pengumpulan (Instagram): Unggah video sebagai Instagram Reels / Feed (pastikan akun tidak dikunci/privat selama masa penilaian), lalu salin & tempelkan tautan postingan di kolom Link Jawaban Classroom.',
  },
  {
    id: 'facebook',
    label: 'Facebook',
    uploadInstruction:
      '📤 Cara Pengumpulan (Facebook): Unggah video ke Facebook Video / Reels dengan pengaturan privasi Publik agar dapat dibuka guru, lalu salin & tempelkan tautannya di kolom Link Jawaban Classroom.',
  },
  {
    id: 'drive',
    label: 'Google Drive',
    uploadInstruction:
      '📤 Cara Pengumpulan (Google Drive): Unggah file video (MP4) ke Google Drive, ubah akses berbagi menjadi "Siapa saja yang memiliki link", lalu tempelkan tautannya di kolom Link Jawaban Classroom.',
  },
];

const CLASSROOM_TASK_PRESETS: ClassroomTaskPreset[] = [
  {
    id: 'video',
    emoji: '🎬',
    label: 'Buat Video / Vlog',
    wajibKumpul: true,
    defaultTitle: 'Tugas Video Praktik',
    titlePlaceholder: 'Contoh: Video Praktik / Presentasi Singkat (2–3 Menit)',
    instructionTemplate: [
      '🎯 Tujuan: Buat video praktik/presentasi sesuai topik materi.',
      '⏱️ Durasi disarankan: 1–4 menit, suara dan gambar jelas.',
      VIDEO_PLATFORM_VARIANTS[0].uploadInstruction,
      '📊 Kriteria Penilaian: Penguasaan materi (40%), kejelasan penyampaian (30%), kreativitas & kerapian visual (30%).',
    ].join('\n'),
  },
  {
    id: 'menulis',
    emoji: '✍️',
    label: 'Menulis / Merangkum',
    wajibKumpul: true,
    defaultTitle: 'Tugas Menulis & Merangkum Materi',
    titlePlaceholder: 'Contoh: Rangkuman Materi Bab 2 / Esai Reflektif',
    instructionTemplate: [
      '🎯 Tujuan: Tuliskan rangkuman atau esai berdasarkan materi yang dipelajari.',
      '📝 Struktur: Judul, Poin-poin Penting / Pembahasan, dan Kesimpulan pribadi.',
      '📤 Cara Pengumpulan: Ketik langsung di kolom Jawaban Teks Classroom, atau unggah foto buku catatan / file PDF/DOCX.',
      '📊 Kriteria Penilaian: Kelengkapan isi (50%), sistematika bahasa (30%), orisinalitas (20%).',
    ].join('\n'),
  },
  {
    id: 'menggambar',
    emoji: '🎨',
    label: 'Menggambar / Desain',
    wajibKumpul: true,
    defaultTitle: 'Tugas Menggambar / Desain',
    titlePlaceholder: 'Contoh: Sketsa Gambar Teknik / Poster / Mind Map',
    instructionTemplate: [
      '🎯 Tujuan: Buat karya gambar, sketsa, peta konsep, atau desain grafis sesuai tema.',
      '📐 Ketentuan: Cantumkan nama lengkap & kelas di sudut karya.',
      '📤 Cara Pengumpulan: Foto karya dengan pencahayaan jelas (JPG/PNG) atau ekspor hasil desain (PNG/PDF) lalu unggah ke Classroom.',
      '📊 Kriteria Penilaian: Kesesuaian tema (40%), kerapian & proporsi (30%), kreativitas (30%).',
    ].join('\n'),
  },
  {
    id: 'praktik',
    emoji: '📄',
    label: 'Laporan Praktik / LKPD',
    wajibKumpul: true,
    defaultTitle: 'Laporan Praktik / LKPD',
    titlePlaceholder: 'Contoh: Laporan Praktikum Bengkel / Lab Pertemuan 4',
    instructionTemplate: [
      '🎯 Tujuan: Susun laporan hasil kegiatan praktik / pengerjaan LKPD.',
      '📋 Format Laporan: 1) Tujuan Praktik, 2) Alat & Bahan, 3) Langkah Kerja, 4) Hasil & Foto Dokumentasi, 5) Kesimpulan.',
      '📤 Cara Pengumpulan: Unggah berkas laporan dalam format PDF/DOCX atau foto lembar kerja yang rapi.',
      '📊 Kriteria Penilaian: Ketepatan prosedur (40%), analisis hasil (40%), kelengkapan dokumentasi (20%).',
    ].join('\n'),
  },
  {
    id: 'presentasi',
    emoji: '📊',
    label: 'Slide Presentasi',
    wajibKumpul: true,
    defaultTitle: 'Tugas Slide Presentasi',
    titlePlaceholder: 'Contoh: Slide Presentasi Kelompok (Canva / PowerPoint)',
    instructionTemplate: [
      '🎯 Tujuan: Buat bahan presentasi yang ringkas dan menarik (5–8 slide).',
      '📑 Isi Wajib: Slide Sampul (Nama/Kelompok), Poin Materi Inti, Contoh Kasus/Penerapan, dan Kesimpulan.',
      '📤 Cara Pengumpulan: Unggah file PPTX/PDF atau tempelkan link Canva (pastikan akses publik/view aktif).',
      '📊 Kriteria Penilaian: Kedalaman materi (50%), desain & keterbacaan slide (30%), kerapian (20%).',
    ].join('\n'),
  },
  {
    id: 'audio',
    emoji: '🎧',
    label: 'Rekaman Audio / Speaking',
    wajibKumpul: true,
    defaultTitle: 'Tugas Rekaman Audio / Speaking',
    titlePlaceholder: 'Contoh: Rekaman Speaking / Membaca Teks / Podcast',
    instructionTemplate: [
      '🎯 Tujuan: Rekam suara Anda sesuai naskah atau topik yang ditugaskan.',
      '🎙️ Ketentuan: Gunakan tempat yang tenang agar pelafalan dan intonasi terdengar jelas.',
      '📤 Cara Pengumpulan: Simpan rekaman di Google Drive (aktifkan akses lihat) lalu tempel linknya di kolom jawaban Classroom.',
      '📊 Kriteria Penilaian: Pelafalan & intonasi (50%), kelancaran (30%), ketepatan isi (20%).',
    ].join('\n'),
  },
  {
    id: 'projek',
    emoji: '💻',
    label: 'Projek / Portofolio',
    wajibKumpul: true,
    defaultTitle: 'Tugas Projek / Portofolio',
    titlePlaceholder: 'Contoh: Projek Mini Aplikasi / Produk Kreatif',
    instructionTemplate: [
      '🎯 Tujuan: Selesaikan projek mandiri/kelompok sesuai spesifikasi yang diberikan.',
      '📦 Kelengkapan: Sertakan deskripsi singkat cara kerja/hasil projek pada kolom jawaban teks.',
      '📤 Cara Pengumpulan: Unggah file arsip (ZIP/PDF) atau tempelkan link repositori (GitHub/Figma/Drive).',
      '📊 Kriteria Penilaian: Fungsionalitas/hasil akhir (50%), inovasi (30%), dokumentasi (20%).',
    ].join('\n'),
  },
  {
    id: 'pg',
    emoji: '📝',
    label: 'Latihan Pilihan Ganda (PG)',
    wajibKumpul: true,
    defaultTitle: 'Latihan Pilihan Ganda (PG)',
    titlePlaceholder: 'Contoh: Latihan Pemahaman Teks Bab 1 (Pilihan Ganda)',
    instructionTemplate: [
      '📖 Bacalah uraian teks dan amati gambar di bawah ini dengan saksama, lalu pilih jawaban yang paling tepat pada setiap soal Pilihan Ganda.',
      '⚡ Nilai Anda akan langsung muncul otomatis setelah menekan tombol Kumpulkan.',
    ].join('\n'),
  },
  {
    id: 'membaca',
    emoji: '📖',
    label: 'Membaca & Memahami',
    wajibKumpul: false,
    defaultTitle: 'Tugas Membaca & Memahami Materi',
    titlePlaceholder: 'Contoh: Baca Modul Bab 1 Sebelum Pertemuan Berikutnya',
    instructionTemplate: [
      '🎯 Tujuan: Pelajari dan pahami materi pada modul/lampiran sebelum sesi kelas berikutnya.',
      '📌 Fokus Belajar: Catat minimal 3 poin penting dan 1 pertanyaan untuk didiskusikan di kelas.',
      'ℹ️ Catatan: Tugas ini bersifat mandiri (tidak perlu mengumpulkan file/jawaban di Classroom).',
    ].join('\n'),
  },
];

export interface ClassroomPerangkatOption {
  id: string;
  judul: string;
  jenis: string;
  file_url: string;
  fase?: string | null;
}

export interface ClassroomAtpTujuanOption {
  id: string;
  kode_tp: string;
  judul_materi: string;
  deskripsi_tp: string;
  alokasi_jp: number;
}

export interface ClassroomCreateItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultKelasId: string;
  defaultTingkat?: number | null;
  mapelId: string;
  mapelNama: string;
  parallelCourses: ClassroomCourseCard[];
  perangkatAjarList?: ClassroomPerangkatOption[];
  atpTujuanList?: ClassroomAtpTujuanOption[];
  existingTopics?: string[];
  editingItem?: ClassroomStreamItem | null;
}

export const ClassroomCreateItemModal: React.FC<ClassroomCreateItemModalProps> = ({
  isOpen,
  onClose,
  defaultKelasId,
  defaultTingkat = null,
  mapelId,
  mapelNama,
  parallelCourses,
  perangkatAjarList = [],
  atpTujuanList = [],
  existingTopics = [],
  editingItem = null,
}) => {
  const queryClient = useQueryClient();
  const isEditing = Boolean(editingItem?.id);
  const [tipe, setTipe] = useState<'TUGAS' | 'MATERI' | 'PENGUMUMAN'>(editingItem?.tipe || 'TUGAS');
  const [topik, setTopik] = useState(editingItem?.topik || '');
  const [judul, setJudul] = useState(editingItem?.judul || '');
  const [deskripsi, setDeskripsi] = useState(editingItem?.deskripsi || '');
  const [selectedKelasIds, setSelectedKelasIds] = useState<string[]>([defaultKelasId]);
  const [showAllGrades, setShowAllGrades] = useState(false);
  const [selectedPerangkatId, setSelectedPerangkatId] = useState<string>(editingItem?.perangkat_ajar_id || '');
  const [selectedAtpTpId, setSelectedAtpTpId] = useState<string>('');
  const [selectedTaskPresetId, setSelectedTaskPresetId] = useState<string>(
    (editingItem?.quiz_questions?.length || 0) > 0 ? 'pg' : ''
  );
  const [videoPlatformId, setVideoPlatformId] = useState<string>('all');
  const [wajibKumpul, setWajibKumpul] = useState<boolean>(editingItem ? editingItem.wajib_kumpul !== false : true);
  const [izinkanTerlambat, setIzinkanTerlambat] = useState<boolean>(
    editingItem ? editingItem.izinkan_terlambat !== false : true
  );
  const [publishMode, setPublishMode] = useState<'NOW' | 'SCHEDULED' | 'DRAFT'>(() => {
    if (editingItem?.status === 'DRAFT') return 'DRAFT';
    if (editingItem?.is_scheduled) return 'SCHEDULED';
    return 'NOW';
  });
  const [scheduledAt, setScheduledAt] = useState<string>(() => {
    if (!editingItem?.published_at) return '';
    const d = new Date(editingItem.published_at);
    return Number.isNaN(d.getTime()) ? '' : formatLocalDateTime(d);
  });
  const [sourceItemId, setSourceItemId] = useState<string | null>(null);
  const [selectedCbtBankId, setSelectedCbtBankId] = useState<string>('');
  const [quizQuestions, setQuizQuestions] = useState<ClassroomQuizQuestion[]>(
    () => (editingItem?.quiz_questions || []).map((q) => ({ ...q, opsi: { ...q.opsi }, kunci: q.kunci || 'A' }))
  );

  const { data: reusableRes } = useQuery({
    queryKey: ['classroom-reusable-items', mapelId],
    queryFn: () => classroomApi.getReusableItems(mapelId),
    enabled: isOpen && Boolean(mapelId),
    staleTime: 2 * 60 * 1000,
  });
  const reusableItems = reusableRes?.data || [];

  const { data: cbtBankRes } = useQuery({
    queryKey: ['classroom-cbt-bank-questions', mapelId],
    queryFn: () => classroomApi.getCbtBankQuestions(mapelId),
    enabled: isOpen && tipe === 'TUGAS' && Boolean(mapelId),
    staleTime: 2 * 60 * 1000,
  });
  const cbtBanks = cbtBankRes?.data || [];

  const handleImportFromCbtBank = (bankId: string) => {
    const bank = cbtBanks.find((b) => b.id === bankId);
    if (!bank || bank.questions.length === 0) return;
    setWajibKumpul(true);
    setSelectedTaskPresetId('pg');
    setQuizQuestions((prev) => {
      const existingIds = new Set(prev.map((q) => q.id));
      const toAdd = bank.questions.filter((q) => !existingIds.has(q.id));
      return [...prev, ...toAdd];
    });
    setSelectedCbtBankId('');
    toast.success(`${bank.questions.length} soal PG diimpor dari Bank Soal "${bank.judul}".`);
  };

  const handleReuseItem = (reuseId: string) => {
    if (!reuseId) {
      setSourceItemId(null);
      return;
    }
    const found = reusableItems.find((r) => r.id === reuseId);
    if (!found) return;
    setSourceItemId(found.id);
    setTipe(found.tipe);
    setTopik(found.topik || '');
    setJudul(found.judul);
    setDeskripsi(found.deskripsi || '');
    setWajibKumpul(found.wajib_kumpul);
    setIzinkanTerlambat(found.izinkan_terlambat !== false);
    setSkorMaks(String(found.skor_maksimal || 100));
    setLampiran(found.lampiran || []);
    setSelectedPerangkatId(found.perangkat_ajar_id || '');
    setQuizQuestions(found.quiz_questions || []);
    if ((found.quiz_questions || []).length > 0) {
      setSelectedTaskPresetId('pg');
    }
    toast.success(`Konten "${found.judul}" dimuat dari TP ${found.tahun_pelajaran} (${found.semester}). Silakan sesuaikan tenggat & terbitkan.`);
  };

  const addEmptyQuizQuestion = () => {
    setQuizQuestions((prev) => [
      ...prev,
      {
        id: `q_${Date.now()}_${prev.length + 1}`,
        pertanyaan: '',
        opsi: { A: '', B: '', C: '', D: '' },
        kunci: 'A',
        pembahasan: '',
      },
    ]);
  };

  const updateQuizQuestion = (idx: number, updater: (q: ClassroomQuizQuestion) => ClassroomQuizQuestion) => {
    setQuizQuestions((prev) => prev.map((q, i) => (i === idx ? updater(q) : q)));
  };
  const [tenggat, setTenggat] = useState<string>(() => {
    if (!editingItem?.tenggat_waktu) return '';
    const d = new Date(editingItem.tenggat_waktu);
    return Number.isNaN(d.getTime()) ? '' : formatLocalDateTime(d);
  });
  const [skorMaks, setSkorMaks] = useState<string>(String(editingItem?.skor_maksimal || 100));
  const [sumatifSlot, setSumatifSlot] = useState<string>(
    editingItem?.target_sumatif_slot ? String(editingItem.target_sumatif_slot) : ''
  );
  const [lampiran, setLampiran] = useState<ClassroomAttachment[]>(() => editingItem?.lampiran || []);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [uploading, setUploading] = useState(false);

  const sameGradeCourses = defaultTingkat != null
    ? parallelCourses.filter((c) => c.tingkat === defaultTingkat || c.kelas_id === defaultKelasId)
    : parallelCourses;
  const visibleParallelCourses = showAllGrades ? parallelCourses : sameGradeCourses;
  const hasOtherGrades = parallelCourses.length > sameGradeCourses.length;

  const handleSelectPerangkat = (perangkatId: string) => {
    setSelectedPerangkatId(perangkatId);
    if (!perangkatId) return;
    const found = perangkatAjarList.find((p) => p.id === perangkatId);
    if (!found) return;
    setJudul((curr) => (curr.trim() ? curr : found.judul));
    if (found.file_url) {
      setLampiran((prev) => {
        if (prev.some((a) => a.url === found.file_url)) return prev;
        return [...prev, { nama: `${found.judul} (${found.jenis})`, url: found.file_url, tipe: 'PERANGKAT_AJAR' }];
      });
    }
  };

  const activeTaskPreset = CLASSROOM_TASK_PRESETS.find((p) => p.id === selectedTaskPresetId) || null;

  const handleSelectTaskPreset = (preset: ClassroomTaskPreset) => {
    if (selectedTaskPresetId === preset.id) {
      setSelectedTaskPresetId('');
      return;
    }
    const prevPreset = CLASSROOM_TASK_PRESETS.find((p) => p.id === selectedTaskPresetId);
    setSelectedTaskPresetId(preset.id);
    if (preset.id === 'video') setVideoPlatformId('all');
    if (preset.id === 'pg' && quizQuestions.length === 0) {
      addEmptyQuizQuestion();
    }
    setWajibKumpul(preset.wajibKumpul);
    setJudul((curr) => {
      const trimmed = curr.trim();
      const prevAutoPrefix = prevPreset ? `${prevPreset.defaultTitle}` : '';
      const wasPrevAuto =
        Boolean(prevPreset) &&
        (trimmed === `${prevAutoPrefix} — ${mapelNama}` ||
          (prevPreset!.id === 'video' && trimmed.startsWith('Tugas Video ') && trimmed.endsWith(`— ${mapelNama}`)));
      if (!trimmed || wasPrevAuto) {
        return `${preset.defaultTitle} — ${mapelNama}`;
      }
      return curr;
    });
    setDeskripsi((curr) => {
      const trimmed = curr.trim();
      const wasPrevPreset = prevPreset && (
        trimmed === prevPreset.instructionTemplate.trim() ||
        (prevPreset.id === 'video' && trimmed.startsWith('🎯 Tujuan: Buat video praktik/presentasi'))
      );
      if (!trimmed || wasPrevPreset) {
        return preset.instructionTemplate;
      }
      return curr;
    });
  };

  const handleSelectVideoPlatform = (variant: VideoPlatformVariant) => {
    setVideoPlatformId(variant.id);
    setJudul((curr) => {
      const trimmed = curr.trim();
      if (!trimmed || (trimmed.startsWith('Tugas Video ') && trimmed.endsWith(`— ${mapelNama}`))) {
        return variant.id === 'all'
          ? `Tugas Video Praktik — ${mapelNama}`
          : `Tugas Video ${variant.label} — ${mapelNama}`;
      }
      return curr;
    });
    setDeskripsi((curr) => {
      if (!curr.trim()) {
        const base = CLASSROOM_TASK_PRESETS[0].instructionTemplate;
        return base.replace(/^📤 Cara Pengumpulan[^\n]*/m, variant.uploadInstruction);
      }
      if (/^📤 Cara Pengumpulan[^\n]*/m.test(curr)) {
        return curr.replace(/^📤 Cara Pengumpulan[^\n]*/m, variant.uploadInstruction);
      }
      return `${curr.trim()}\n${variant.uploadInstruction}`;
    });
  };

  const handleSelectAtpTujuan = (tpId: string) => {
    setSelectedAtpTpId(tpId);
    if (!tpId) return;
    const found = atpTujuanList.find((t) => t.id === tpId);
    if (!found) return;
    setJudul(`${found.kode_tp}: ${found.judul_materi}`);
    if (!deskripsi.trim() && found.deskripsi_tp) {
      setDeskripsi(found.deskripsi_tp);
    }
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const resolvedStatus = publishMode === 'DRAFT' ? 'DRAFT' : 'PUBLISHED';
      const resolvedPublishedAt = publishMode === 'SCHEDULED' && scheduledAt ? scheduledAt : null;

      if (isEditing && editingItem) {
        return classroomApi.updateItem(editingItem.id, {
          topik: topik.trim() || null,
          judul: judul.trim(),
          deskripsi: deskripsi.trim(),
          lampiran,
          perangkat_ajar_id: selectedPerangkatId || null,
          wajib_kumpul: tipe === 'TUGAS' ? (quizQuestions.length > 0 ? true : wajibKumpul) : false,
          izinkan_terlambat: izinkanTerlambat,
          quiz_questions: tipe === 'TUGAS' ? quizQuestions : undefined,
          tenggat_waktu: tipe === 'TUGAS' ? (tenggat || null) : null,
          status: resolvedStatus,
          published_at: resolvedPublishedAt,
          skor_maksimal: tipe === 'TUGAS' && (wajibKumpul || quizQuestions.length > 0) ? Number(skorMaks) || 100 : 0,
          target_sumatif_slot: tipe === 'TUGAS' && (wajibKumpul || quizQuestions.length > 0) && sumatifSlot ? Number(sumatifSlot) : null,
        });
      }
      return classroomApi.createItems({
        kelas_ids: selectedKelasIds.length > 0 ? selectedKelasIds : [defaultKelasId],
        mapel_id: mapelId,
        tipe,
        topik: topik.trim() || null,
        judul: judul.trim(),
        deskripsi: deskripsi.trim() || undefined,
        lampiran,
        perangkat_ajar_id: selectedPerangkatId || null,
        source_item_id: sourceItemId,
        wajib_kumpul: tipe === 'TUGAS' ? (quizQuestions.length > 0 ? true : wajibKumpul) : false,
        izinkan_terlambat: izinkanTerlambat,
        quiz_questions: tipe === 'TUGAS' && quizQuestions.length > 0 ? quizQuestions : undefined,
        tenggat_waktu: tipe === 'TUGAS' && tenggat ? tenggat : null,
        status: resolvedStatus,
        published_at: resolvedPublishedAt,
        skor_maksimal: tipe === 'TUGAS' && (wajibKumpul || quizQuestions.length > 0) ? Number(skorMaks) || 100 : undefined,
        target_sumatif_slot: tipe === 'TUGAS' && (wajibKumpul || quizQuestions.length > 0) && sumatifSlot ? Number(sumatifSlot) : null,
      });
    },
    onSuccess: (resp) => {
      if (isEditing) {
        toast.success('Perubahan konten Classroom berhasil disimpan.');
      } else {
        const cnt = resp?.data?.count || 1;
        toast.success(
          publishMode === 'DRAFT'
            ? `Draft berhasil disimpan (${cnt} kelas).`
            : publishMode === 'SCHEDULED'
            ? `Konten berhasil dijadwalkan terbit (${cnt} kelas).`
            : `${tipe === 'TUGAS' ? 'Tugas' : tipe === 'MATERI' ? 'Materi' : 'Pengumuman'} berhasil diterbitkan ke ${cnt} kelas.`
        );
      }
      queryClient.invalidateQueries({ queryKey: ['classroom-stream'] });
      queryClient.invalidateQueries({ queryKey: ['classroom-my-courses'] });
      if (!isEditing) {
        setTopik('');
        setJudul('');
        setDeskripsi('');
        setLampiran([]);
        setTenggat('');
        setScheduledAt('');
        setPublishMode('NOW');
        setSelectedPerangkatId('');
        setSourceItemId(null);
        setQuizQuestions([]);
        setSelectedTaskPresetId('');
      }
      onClose();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menerbitkan konten.');
    },
  });

  if (!isOpen) return null;

  const toggleKelas = (kId: string) => {
    setSelectedKelasIds((prev) =>
      prev.includes(kId) ? (prev.length > 1 ? prev.filter((id) => id !== kId) : prev) : [...prev, kId]
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 8 - lampiran.length);
    if (remainingSlots === 0) {
      toast.error('Maksimal 8 lampiran per kiriman Classroom.');
      e.target.value = '';
      return;
    }

    const validFiles: File[] = [];
    for (const file of files) {
      if (file.type.startsWith('video/') || /\.(mp4|mov|mkv|avi|webm|m4v|3gp)$/i.test(file.name)) {
        toast.error(`"${file.name}" ditolak — upload file video langsung tidak diperbolehkan. Gunakan link YouTube/TikTok/IG/FB/Drive.`);
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast.error(`"${file.name}" melebihi batas maksimal 10MB.`);
        continue;
      }
      validFiles.push(file);
    }

    const toUpload = validFiles.slice(0, remainingSlots);
    if (validFiles.length > remainingSlots) {
      toast.error(`Hanya ${remainingSlots} berkas pertama yang diunggah (maksimal 8 lampiran).`);
    }
    if (toUpload.length === 0) {
      e.target.value = '';
      return;
    }

    try {
      setUploading(true);
      const uploaded: ClassroomAttachment[] = [];
      for (const file of toUpload) {
        const res = await classroomApi.uploadFile(file);
        if (res?.data) uploaded.push(res.data);
      }
      if (uploaded.length > 0) {
        setLampiran((prev) => [...prev, ...uploaded]);
        toast.success(
          uploaded.length === 1
            ? `Berkas "${uploaded[0].nama}" siap dilampirkan.`
            : `${uploaded.length} foto/berkas berhasil diunggah & siap dilampirkan.`
        );
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Gagal mengunggah berkas.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAddLink = () => {
    const url = linkUrl.trim();
    if (!url) return;
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    setLampiran((prev) => [...prev, { nama: linkTitle.trim() || normalized, url: normalized, tipe: 'LINK' }]);
    setLinkTitle('');
    setLinkUrl('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 lg:p-6">
      <div className="w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Sticky Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              {isEditing ? 'Edit Konten Classroom' : 'Buat Konten Classroom'}
            </h3>
            <p className="text-[11px] text-slate-500">{mapelNama}</p>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            {/* Tipe Konten (Terkunci saat mode Edit) */}
            {!isEditing && (
              <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                {(['TUGAS', 'MATERI', 'PENGUMUMAN'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTipe(t)}
                    className={cn(
                      'px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap',
                      tipe === t
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    )}
                  >
                    {t === 'TUGAS' ? 'Tugas Siswa' : t === 'MATERI' ? 'Materi / Modul' : 'Pengumuman'}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              aria-label="Tutup modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable 2-Column Body (Lega di Desktop, Single Column di Mobile) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* ── KOLOM KIRI (7): KONTEN UTAMA (Judul, Topik, Instruksi, Soal PG, Lampiran) ── */}
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                    Judul *
                  </label>
                  <input
                    type="text"
                    value={judul}
                    onChange={(e) => setJudul(e.target.value)}
                    placeholder={
                      tipe === 'TUGAS'
                        ? activeTaskPreset?.titlePlaceholder || 'Contoh: Latihan Praktik Bab 3'
                        : 'Contoh: Modul PDF & Video Pengantar'
                    }
                    className="w-full text-xs sm:text-sm font-semibold px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                    Bab / Topik (Opsional)
                  </label>
                  <input
                    type="text"
                    list="classroom-topic-suggestions"
                    value={topik}
                    onChange={(e) => setTopik(e.target.value)}
                    placeholder="Contoh: Bab 1"
                    className="w-full text-xs sm:text-sm px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  {existingTopics.length > 0 && (
                    <datalist id="classroom-topic-suggestions">
                      {existingTopics.map((tp) => (
                        <option key={tp} value={tp} />
                      ))}
                    </datalist>
                  )}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                  Instruksi / Bahan Bacaan / Penjelasan
                </label>
                <textarea
                  rows={5}
                  value={deskripsi}
                  onChange={(e) => setDeskripsi(e.target.value)}
                  placeholder="Tuliskan bahan bacaan, petunjuk pengerjaan, rubrik, atau catatan materi..."
                  className="w-full text-xs sm:text-[13px] leading-relaxed px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Builder Soal Pilihan Ganda (PG) Internal — Auto-Grade & Siap Reuse */}
              {tipe === 'TUGAS' && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <ClipboardList className="w-3.5 h-3.5 text-indigo-600" />
                      Soal Pilihan Ganda (Opsional — Auto-Grade &amp; Tampil Gaya Buku Bacaan)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setWajibKumpul(true);
                        addEmptyQuizQuestion();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3 h-3" /> Tambah Soal PG
                    </button>
                  </div>

                  {cbtBanks.length > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 p-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50">
                      <span className="text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 shrink-0">
                        <Database className="w-3 h-3" /> Impor Bank Soal CBT:
                      </span>
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        <select
                          value={selectedCbtBankId}
                          onChange={(e) => setSelectedCbtBankId(e.target.value)}
                          className="flex-1 min-w-0 text-[11px] font-semibold px-2 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900"
                        >
                          <option value="">— Pilih Bank Soal PG —</option>
                          {cbtBanks.map((b) => (
                            <option key={b.id} value={b.id}>
                              [{b.kode_bank}] {b.judul} ({b.questions.length} PG)
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!selectedCbtBankId}
                          onClick={() => handleImportFromCbtBank(selectedCbtBankId)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-bold cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          Impor
                        </button>
                      </div>
                    </div>
                  )}

                  {quizQuestions.length > 0 && (
                    <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                      {quizQuestions.map((q, qIdx) => (
                        <div
                          key={q.id}
                          className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-black text-indigo-600">Soal #{qIdx + 1}</span>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10.5px] font-bold text-slate-500">Kunci:</span>
                              {(['A', 'B', 'C', 'D', 'E'] as const).map((k) => (
                                <button
                                  key={k}
                                  type="button"
                                  onClick={() => updateQuizQuestion(qIdx, (cur) => ({ ...cur, kunci: k }))}
                                  className={cn(
                                    'w-6 h-6 rounded-md text-[10.5px] font-black cursor-pointer border',
                                    q.kunci === k
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                  )}
                                >
                                  {k}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => setQuizQuestions((prev) => prev.filter((_, i) => i !== qIdx))}
                                className="p-1 text-rose-500 hover:text-rose-600 cursor-pointer"
                                title="Hapus soal"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <textarea
                            rows={2}
                            value={q.pertanyaan}
                            onChange={(e) => updateQuizQuestion(qIdx, (cur) => ({ ...cur, pertanyaan: e.target.value }))}
                            placeholder={`Tulis pertanyaan nomor ${qIdx + 1}...`}
                            className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                          />

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {(['A', 'B', 'C', 'D', 'E'] as const).map((optKey) => (
                              <div key={optKey} className="flex items-center gap-1.5">
                                <span className="w-5 text-center text-[11px] font-black text-slate-500">{optKey}.</span>
                                <input
                                  type="text"
                                  value={q.opsi[optKey] || ''}
                                  onChange={(e) =>
                                    updateQuizQuestion(qIdx, (cur) => ({
                                      ...cur,
                                      opsi: { ...cur.opsi, [optKey]: e.target.value },
                                    }))
                                  }
                                  placeholder={optKey === 'E' ? 'Opsi E (opsional)' : `Jawaban ${optKey}`}
                                  className="flex-1 text-xs px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                                />
                              </div>
                            ))}
                          </div>

                          <input
                            type="text"
                            value={q.pembahasan || ''}
                            onChange={(e) => updateQuizQuestion(qIdx, (cur) => ({ ...cur, pembahasan: e.target.value }))}
                            placeholder="Catatan / pembahasan guru (opsional)"
                            className="w-full text-[11px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-amber-50/40 dark:bg-slate-800"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Lampiran Foto (Multi), File & Link */}
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {selectedTaskPresetId === 'video'
                      ? 'Lampiran Tugas Video (Hanya Tautan YouTube / TikTok / IG / FB / Drive)'
                      : 'Lampiran (Foto Slide/Catatan, File maks 10MB, atau Link)'}
                  </span>
                  {selectedTaskPresetId !== 'video' && (
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 cursor-pointer">
                        <ImageIcon className="w-3 h-3" />
                        {uploading ? 'Mengunggah...' : 'Unggah Foto (Multi)'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          multiple
                          className="hidden"
                          onChange={handleFileUpload}
                          disabled={uploading}
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        {uploading ? 'Mengunggah...' : 'Unggah File'}
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                          multiple
                          className="hidden"
                          onChange={handleFileUpload}
                          disabled={uploading}
                        />
                      </label>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                  <input
                    type="text"
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                    placeholder="Judul link (opsional)"
                    className="w-full sm:w-40 text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    <input
                      type="text"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="flex-1 min-w-0 text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={handleAddLink}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3 h-3" /> Link
                    </button>
                  </div>
                </div>

                {lampiran.length > 0 && (
                  <div className="space-y-2">
                    {/* Grid Pratinjau Foto yang Dilampirkan */}
                    {lampiran.some((a) => a.tipe === 'FILE' && /\.(png|jpe?g|webp|gif)$/i.test(a.url.split('?')[0])) && (
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                        {lampiran.map((att, idx) => {
                          const isImg = att.tipe === 'FILE' && /\.(png|jpe?g|webp|gif)$/i.test(att.url.split('?')[0]);
                          if (!isImg) return null;
                          return (
                            <div key={idx} className="relative group rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 aspect-square bg-slate-100 dark:bg-slate-800">
                              <img src={resolveMediaUrl(att.url)} alt={att.nama} className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={() => setLampiran((prev) => prev.filter((_, i) => i !== idx))}
                                className="absolute top-1 right-1 p-1 rounded-full bg-rose-600/90 text-white opacity-90 hover:opacity-100 cursor-pointer shadow-xs"
                                title="Hapus foto"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Daftar Non-Foto (PDF / Office / Perangkat Ajar / Link) */}
                    <div className="space-y-1">
                      {lampiran.map((att, idx) => {
                        const isImg = att.tipe === 'FILE' && /\.(png|jpe?g|webp|gif)$/i.test(att.url.split('?')[0]);
                        if (isImg) return null;
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 text-xs"
                          >
                            <span className="inline-flex items-center gap-1.5 truncate font-semibold text-slate-700 dark:text-slate-200">
                              {att.tipe === 'FILE' ? <Paperclip className="w-3 h-3 text-indigo-500" /> : <Link2 className="w-3 h-3 text-emerald-500" />}
                              <span className="truncate">{att.nama}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setLampiran((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-rose-500 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ── KOLOM KANAN (5): PENGATURAN, PRESET, REUSE & INTEGRASI ── */}
            <div className="lg:col-span-5 space-y-3.5 lg:border-l lg:border-slate-100 lg:dark:border-slate-800 lg:pl-5">
              {/* 1-Klik Reuse Tugas / Materi dari Periode Akademik Sebelumnya */}
              {!isEditing && reusableItems.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 space-y-1">
                  <label className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reuse dari Periode Sebelumnya (Opsional)
                  </label>
                  <select
                    value={sourceItemId || ''}
                    onChange={(e) => handleReuseItem(e.target.value)}
                    className="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                  >
                    <option value="">— Buat konten baru dari awal —</option>
                    {reusableItems.map((r) => (
                      <option key={r.id} value={r.id}>
                        [{r.tipe}{r.quiz_questions.length > 0 ? ` • ${r.quiz_questions.length} PG` : ''}] {r.judul} — TP {r.tahun_pelajaran} ({r.semester})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Multi-Kelas Broadcast (default difilter ke tingkat yang sama agar tidak salah kirim) */}
              {!isEditing && visibleParallelCourses.length > 1 && (
                <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                      Sebar ke Kelas Paralel{defaultTingkat != null && !showAllGrades ? ` Tingkat ${defaultTingkat}` : ''} ({selectedKelasIds.length} dipilih):
                    </label>
                    {hasOtherGrades && (
                      <button
                        type="button"
                        onClick={() => setShowAllGrades((v) => !v)}
                        className="text-[10.5px] font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        {showAllGrades ? `Hanya Tingkat ${defaultTingkat}` : 'Tampilkan semua tingkat'}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {visibleParallelCourses.map((c) => {
                      const active = selectedKelasIds.includes(c.kelas_id);
                      return (
                        <button
                          key={c.kelas_id}
                          type="button"
                          onClick={() => toggleKelas(c.kelas_id)}
                          className={cn(
                            'px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border transition-colors',
                            active
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                          )}
                        >
                          {c.nama_kelas}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Preset Jenis Tugas & Pengaturan Pengumpulan/Penilaian */}
              {tipe === 'TUGAS' && (
                <div className="space-y-3">
                  {/* Template Cepat Jenis Tugas */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Preset Jenis Tugas (1-Klik isi judul &amp; panduan):
                      </label>
                      {selectedTaskPresetId && (
                        <button
                          type="button"
                          onClick={() => setSelectedTaskPresetId('')}
                          className="text-[10.5px] font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CLASSROOM_TASK_PRESETS.map((preset) => {
                        const active = selectedTaskPresetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectTaskPreset(preset)}
                            className={cn(
                              'px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer inline-flex items-center gap-1',
                              active
                                ? preset.wajibKumpul
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                  : 'bg-sky-600 text-white border-sky-600 shadow-xs'
                                : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30'
                            )}
                          >
                            <span>{preset.emoji}</span>
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    {selectedTaskPresetId === 'video' && (
                      <div className="p-2.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 space-y-1.5">
                        <span className="text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 block">
                          Platform Upload Video:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {VIDEO_PLATFORM_VARIANTS.map((v) => {
                            const active = videoPlatformId === v.id;
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() => handleSelectVideoPlatform(v)}
                                className={cn(
                                  'px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer',
                                  active
                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                                    : 'bg-white dark:bg-slate-900 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70'
                                )}
                              >
                                {v.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Pilihan Tegas: Wajib Kumpul Jawaban vs Tugas Baca / Mandiri */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setWajibKumpul(true)}
                      className={cn(
                        'p-2.5 rounded-xl border text-left transition-all cursor-pointer',
                        wajibKumpul
                          ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-400 dark:border-indigo-600 ring-1 ring-indigo-400/40'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                      )}
                    >
                      <p className={cn('text-xs font-black', wajibKumpul ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-200')}>
                        Wajib Kumpulkan
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Tombol kirim &amp; penilaian terbuka.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWajibKumpul(false)}
                      className={cn(
                        'p-2.5 rounded-xl border text-left transition-all cursor-pointer',
                        !wajibKumpul
                          ? 'bg-sky-50/80 dark:bg-sky-950/40 border-sky-400 dark:border-sky-600 ring-1 ring-sky-400/40'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                      )}
                    >
                      <p className={cn('text-xs font-black', !wajibKumpul ? 'text-sky-700 dark:text-sky-300' : 'text-slate-700 dark:text-slate-200')}>
                        Tugas Baca / Mandiri
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Tanpa pengumpulan &amp; nilai.
                      </p>
                    </button>
                  </div>

                  {/* Tenggat, Skor & Target Sumatif */}
                  <div className="space-y-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        {wajibKumpul ? 'Tenggat Pengumpulan' : 'Target Selesai Membaca (Opsional)'}
                      </label>
                      <input
                        type="datetime-local"
                        value={tenggat}
                        onChange={(e) => setTenggat(e.target.value)}
                        className="w-full text-xs px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                      />
                    </div>
                    {(wajibKumpul || quizQuestions.length > 0) && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                            Skor Maksimal
                          </label>
                          <input
                            type="number"
                            min={10}
                            max={1000}
                            value={skorMaks}
                            onChange={(e) => setSkorMaks(e.target.value)}
                            className="w-full text-xs px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                            Target Sumatif Rapor
                          </label>
                          <select
                            value={sumatifSlot}
                            onChange={(e) => setSumatifSlot(e.target.value)}
                            className="w-full text-xs px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100"
                          >
                            <option value="">Tidak ditautkan</option>
                            <option value="1">Sumatif 1 (SUM 1)</option>
                            <option value="2">Sumatif 2 (SUM 2)</option>
                            <option value="3">Sumatif 3 (SUM 3)</option>
                            <option value="4">Sumatif 4 (SUM 4)</option>
                          </select>
                        </div>
                      </div>
                    )}
                    {(wajibKumpul || quizQuestions.length > 0) && (
                      <label className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={izinkanTerlambat}
                          onChange={(e) => setIzinkanTerlambat(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          {izinkanTerlambat
                            ? 'Izinkan kumpul terlambat (ditandai Terlambat)'
                            : 'Kunci otomatis setelah tenggat habis'}
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Jadwal Terbit / Draft */}
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-2">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  Waktu Publikasi Konten
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'NOW', label: 'Sekarang' },
                      { id: 'SCHEDULED', label: 'Jadwalkan' },
                      { id: 'DRAFT', label: 'Simpan Draft' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPublishMode(m.id)}
                      className={cn(
                        'py-1.5 px-2 rounded-lg text-[10.5px] font-bold border cursor-pointer transition-colors',
                        publishMode === m.id
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                {publishMode === 'SCHEDULED' && (
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  />
                )}
              </div>

              {/* Integrasi 1-Klik ATP / Promes (Opsional) */}
              {tipe !== 'PENGUMUMAN' && atpTujuanList.length > 0 && (
                <div className="p-2.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 space-y-1">
                  <label className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" />
                    Ambil Topik dari ATP / Promes (Opsional)
                  </label>
                  <select
                    value={selectedAtpTpId}
                    onChange={(e) => handleSelectAtpTujuan(e.target.value)}
                    className="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                  >
                    <option value="">— Ketik manual / tidak pilih dari ATP —</option>
                    {atpTujuanList.map((tp) => (
                      <option key={tp.id} value={tp.id}>
                        {tp.kode_tp} — {tp.judul_materi} ({tp.alokasi_jp} JP)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Integrasi 1-Klik Perangkat Ajar (Opsional) */}
              {tipe !== 'PENGUMUMAN' && perangkatAjarList.length > 0 && (
                <div className="p-2.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 space-y-1">
                  <label className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" />
                    Tautkan Perangkat Ajar (Opsional)
                  </label>
                  <select
                    value={selectedPerangkatId}
                    onChange={(e) => handleSelectPerangkat(e.target.value)}
                    className="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                  >
                    <option value="">— Ketik manual / tidak ditautkan —</option>
                    {perangkatAjarList.map((pa) => (
                      <option key={pa.id} value={pa.id}>
                        [{pa.jenis}] {pa.judul}{pa.fase ? ` (Fase ${pa.fase})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-6 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 shrink-0">
          <span className="hidden sm:inline text-[11px] font-semibold text-slate-400">
            {isEditing
              ? 'Perubahan langsung diperbarui di ruang kelas siswa.'
              : selectedKelasIds.length > 1
              ? `Akan diterbitkan ke ${selectedKelasIds.length} kelas paralel sekaligus.`
              : 'Siap diterbitkan ke ruang kelas.'}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!judul.trim() || createMutation.isPending}
              onClick={() => createMutation.mutate()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shadow-xs"
            >
              <Send className="w-3.5 h-3.5" />
              {createMutation.isPending
                ? isEditing
                  ? 'Menyimpan...'
                  : 'Memproses...'
                : isEditing
                ? 'Simpan Perubahan'
                : publishMode === 'DRAFT'
                ? 'Simpan Draft'
                : publishMode === 'SCHEDULED'
                ? 'Jadwalkan Terbit'
                : 'Terbitkan Sekarang'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
