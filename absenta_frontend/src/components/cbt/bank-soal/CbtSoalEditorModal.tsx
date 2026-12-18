import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '@/components/ui';
import {
  UploadCloud,
  Trash2,
  CheckCircle2,
  ImageIcon,
  Copy,
  Plus,
  Check,
  Circle,
  MessageSquare,
  Save,
  X,
  Sparkles,
  FileText,
} from 'lucide-react';
import axiosInstance from '@/lib/axiosInstance';
import { useQueryClient } from '@tanstack/react-query';
import { cbtQueryKeys } from '@/api/cbt.api';
import toast from 'react-hot-toast';
import { z } from 'zod';
import type {
  CbtJenisSoal,
  CbtMenjodohkanNode,
  CbtSoal,
  CbtUnitPengajaranSummary,
  OpsiJawaban,
} from '@/types/cbt.types';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import { getOptionBadgeColor } from '../common/CbtOptionsRenderer';
import {
  CBT_JENIS_SOAL_LIST,
  normalizeBenarSalahPayload,
  normalizeChoiceOptions,
  normalizeMenjodohkanPayload,
  normalizeTextConfigPayload,
  parseCbtKeyValueMap,
  parseCbtMultiCodes,
  serializeCbtKeyValueMap,
  serializeCbtMultiCodes,
} from '../common/cbtQuestionTypeHelper';
import {
  parseFullQuestionText,
  parseOptionDroppedText,
  extractDragDropPayload,
} from './cbtTextDragDropHelper';

export interface CbtInlineSoalCardProps {
  bankSoalId: string;
  soal?: CbtSoal | null;
  nomorUrut: number;
  initialRawText?: string;
  availableUnits?: CbtUnitPengajaranSummary[];
  onSaved: (savedMode: 'stay' | 'add-next') => void;
  onCancel?: () => void;
  onDelete?: () => void;
  autoFocus?: boolean;
}

const soalSchema = z.object({
  nomor_urut: z.number().int().min(1, 'Nomor urut minimal 1'),
  konten_pertanyaan: z.string(),
  bobot: z.number().min(0.1, 'Bobot minimal 0.1'),
});

const BS_LABEL_PRESETS: Array<{ benar: string; salah: string }> = [
  { benar: 'Benar', salah: 'Salah' },
  { benar: 'Sesuai', salah: 'Tidak Sesuai' },
  { benar: 'Setuju', salah: 'Tidak Setuju' },
  { benar: 'Fakta', salah: 'Opini' },
];

const DEFAULT_OPTIONS: OpsiJawaban[] = [
  { kode: 'A', teks: '', gambar_url: null },
  { kode: 'B', teks: '', gambar_url: null },
  { kode: 'C', teks: '', gambar_url: null },
  { kode: 'D', teks: '', gambar_url: null },
  { kode: 'E', teks: '', gambar_url: null },
];

export const CbtInlineSoalCard: React.FC<CbtInlineSoalCardProps> = ({
  bankSoalId,
  soal,
  nomorUrut: initialNomorUrut,
  initialRawText,
  availableUnits = [],
  onSaved,
  onCancel,
  onDelete,
  autoFocus = true,
}) => {
  const queryClient = useQueryClient();
  const [nomorUrut, setNomorUrut] = useState<number>(soal?.nomor_urut || initialNomorUrut);
  const [jenisSoal, setJenisSoal] = useState<CbtJenisSoal>(soal?.jenis_soal || 'PG');
  const [unitPengajaranId, setUnitPengajaranId] = useState<string>(soal?.unit_pengajaran_id || '');
  const [kontenPertanyaan, setKontenPertanyaan] = useState(soal?.konten_pertanyaan || '');
  const [gambarStimulusUrl, setGambarStimulusUrl] = useState<string | null>(
    soal?.gambar_stimulus_url || null
  );
  const [bobot, setBobot] = useState<number>(Number(soal?.bobot) || 1.0);
  const [kunciJawaban, setKunciJawaban] = useState<'A' | 'B' | 'C' | 'D' | 'E'>(
    (['A', 'B', 'C', 'D', 'E'].includes(String(soal?.kunci_jawaban || ''))
      ? (soal?.kunci_jawaban as 'A' | 'B' | 'C' | 'D' | 'E')
      : 'A')
  );
  const [multiKunciCodes, setMultiKunciCodes] = useState<string[]>(() =>
    soal?.jenis_soal === 'PG_KOMPLEKS' ? parseCbtMultiCodes(soal?.kunci_jawaban) : ['A']
  );
  const [pembahasan, setPembahasan] = useState(soal?.pembahasan || '');
  const [opsiJawaban, setOpsiJawaban] = useState<OpsiJawaban[]>(() => {
    const existingOpts = normalizeChoiceOptions(soal?.opsi_jawaban_json);
    return existingOpts.length > 0
      ? existingOpts?.map((o) => ({ ...o })) || []
      : DEFAULT_OPTIONS?.map((o) => ({ ...o })) || [];
  });

  // State khusus BENAR_SALAH
  const [bsLabelBenar, setBsLabelBenar] = useState<string>(() =>
    soal?.jenis_soal === 'BENAR_SALAH'
      ? normalizeBenarSalahPayload(soal.opsi_jawaban_json).label_benar
      : 'Benar'
  );
  const [bsLabelSalah, setBsLabelSalah] = useState<string>(() =>
    soal?.jenis_soal === 'BENAR_SALAH'
      ? normalizeBenarSalahPayload(soal.opsi_jawaban_json).label_salah
      : 'Salah'
  );
  const [bsRows, setBsRows] = useState<Array<{ kode: string; teks: string; kunci: 'B' | 'S' }>>(() => {
    if (soal?.jenis_soal === 'BENAR_SALAH') {
      const p = normalizeBenarSalahPayload(soal.opsi_jawaban_json);
      const km = parseCbtKeyValueMap(soal.kunci_jawaban);
      return (
        p.pernyataan?.map((item, idx) => ({
          kode: `P${idx + 1}`,
          teks: item.teks || '',
          kunci: km[item.kode] === 'S' ? 'S' : 'B',
        })) || []
      );
    }
    return [
      { kode: 'P1', teks: '', kunci: 'B' },
      { kode: 'P2', teks: '', kunci: 'S' },
    ];
  });

  // State khusus MENJODOHKAN
  const [matchPremis, setMatchPremis] = useState<
    Array<{ kode: string; teks: string; targetKode: string }>
  >(() => {
    if (soal?.jenis_soal === 'MENJODOHKAN') {
      const mp = normalizeMenjodohkanPayload(soal.opsi_jawaban_json);
      const km = parseCbtKeyValueMap(soal.kunci_jawaban);
      return (
        mp.premis?.map((l, idx) => ({
          kode: l.kode || `L${idx + 1}`,
          teks: l.teks || '',
          targetKode: km[l.kode] || mp.pasangan[idx]?.kode || 'R1',
        })) || []
      );
    }
    return [
      { kode: 'L1', teks: '', targetKode: 'R1' },
      { kode: 'L2', teks: '', targetKode: 'R2' },
    ];
  });
  const [matchPasangan, setMatchPasangan] = useState<CbtMenjodohkanNode[]>(() => {
    if (soal?.jenis_soal === 'MENJODOHKAN') {
      const mp = normalizeMenjodohkanPayload(soal.opsi_jawaban_json);
      if (mp.pasangan.length >= 2) return mp.pasangan;
    }
    return [
      { kode: 'R1', teks: '', gambar_url: null },
      { kode: 'R2', teks: '', gambar_url: null },
      { kode: 'R3', teks: '', gambar_url: null },
    ];
  });

  // State khusus ISIAN_SINGKAT & URAIAN
  const [shortKeyText, setShortKeyText] = useState<string>(() =>
    soal?.jenis_soal === 'ISIAN_SINGKAT' ? soal.kunci_jawaban || '' : ''
  );
  const [shortCaseSensitive, setShortCaseSensitive] = useState<boolean>(() =>
    soal?.jenis_soal === 'ISIAN_SINGKAT'
      ? Boolean(normalizeTextConfigPayload(soal.opsi_jawaban_json).case_sensitive)
      : false
  );
  const [essayRubrik, setEssayRubrik] = useState<string>(() =>
    soal?.jenis_soal === 'URAIAN' && soal.kunci_jawaban !== '(Koreksi Manual Guru)'
      ? soal.kunci_jawaban || ''
      : ''
  );
  const [textPlaceholder, setTextPlaceholder] = useState<string>(() =>
    soal?.jenis_soal === 'ISIAN_SINGKAT' || soal?.jenis_soal === 'URAIAN'
      ? normalizeTextConfigPayload(soal.opsi_jawaban_json).placeholder || ''
      : ''
  );

  const [uploadingStimulus, setUploadingStimulus] = useState(false);
  const [uploadingOpsiIndex, setUploadingOpsiIndex] = useState<number | null>(null);
  const [dragTarget, setDragTarget] = useState<'card' | 'question' | 'pembahasan' | number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPembahasanBox, setShowPembahasanBox] = useState(Boolean(soal?.pembahasan));

  const fileInputStimulusRef = useRef<HTMLInputElement>(null);
  const questionInputRef = useRef<HTMLTextAreaElement>(null);
  const pembahasanInputRef = useRef<HTMLTextAreaElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // 📝 Auto-resize field pertanyaan mengikuti konten teks secara dinamis (seperti Google Forms)
  const adjustQuestionHeight = useCallback(() => {
    const el = questionInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 44)}px`;
  }, []);

  const adjustPembahasanHeight = useCallback(() => {
    const el = pembahasanInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 38)}px`;
  }, []);

  useEffect(() => {
    adjustQuestionHeight();
  }, [kontenPertanyaan, adjustQuestionHeight]);

  useEffect(() => {
    if (showPembahasanBox) {
      adjustPembahasanHeight();
    }
  }, [pembahasan, showPembahasanBox, adjustPembahasanHeight]);

  useEffect(() => {
    window.addEventListener('resize', adjustQuestionHeight);
    return () => window.removeEventListener('resize', adjustQuestionHeight);
  }, [adjustQuestionHeight]);

  useEffect(() => {
    const nextJenis: CbtJenisSoal = soal?.jenis_soal || 'PG';
    setNomorUrut(soal?.nomor_urut || initialNomorUrut);
    setJenisSoal(nextJenis);
    setUnitPengajaranId(soal?.unit_pengajaran_id || '');
    setKontenPertanyaan(soal?.konten_pertanyaan || '');
    setGambarStimulusUrl(soal?.gambar_stimulus_url || null);
    setBobot(Number(soal?.bobot) || 1.0);
    setKunciJawaban(
      ['A', 'B', 'C', 'D', 'E'].includes(String(soal?.kunci_jawaban || ''))
        ? (soal?.kunci_jawaban as 'A' | 'B' | 'C' | 'D' | 'E')
        : 'A'
    );
    setMultiKunciCodes(
      nextJenis === 'PG_KOMPLEKS'
        ? parseCbtMultiCodes(soal?.kunci_jawaban).length > 0
          ? parseCbtMultiCodes(soal?.kunci_jawaban)
          : ['A']
        : ['A']
    );
    setPembahasan(soal?.pembahasan || '');
    setShowPembahasanBox(Boolean(soal?.pembahasan));
    const existingOpts = normalizeChoiceOptions(soal?.opsi_jawaban_json);
    setOpsiJawaban(
      existingOpts.length > 0
        ? existingOpts?.map((o) => ({ ...o })) || []
        : DEFAULT_OPTIONS?.map((o) => ({ ...o })) || []
    );

    if (nextJenis === 'BENAR_SALAH' && soal) {
      const p = normalizeBenarSalahPayload(soal.opsi_jawaban_json);
      const km = parseCbtKeyValueMap(soal.kunci_jawaban);
      setBsLabelBenar(p.label_benar);
      setBsLabelSalah(p.label_salah);
      setBsRows(
        p.pernyataan?.map((item, idx) => ({
          kode: `P${idx + 1}`,
          teks: item.teks || '',
          kunci: km[item.kode] === 'S' ? 'S' : 'B',
        })) || []
      );
    }

    if (nextJenis === 'MENJODOHKAN' && soal) {
      const mp = normalizeMenjodohkanPayload(soal.opsi_jawaban_json);
      const km = parseCbtKeyValueMap(soal.kunci_jawaban);
      setMatchPasangan(
        mp.pasangan.length >= 2
          ? mp.pasangan
          : [
              { kode: 'R1', teks: '', gambar_url: null },
              { kode: 'R2', teks: '', gambar_url: null },
            ]
      );
      setMatchPremis(
        mp.premis?.map((l, idx) => ({
          kode: l.kode || `L${idx + 1}`,
          teks: l.teks || '',
          targetKode: km[l.kode] || mp.pasangan[idx]?.kode || 'R1',
        })) || []
      );
    }

    if (nextJenis === 'ISIAN_SINGKAT' && soal) {
      setShortKeyText(soal.kunci_jawaban || '');
      const cfg = normalizeTextConfigPayload(soal.opsi_jawaban_json);
      setShortCaseSensitive(Boolean(cfg.case_sensitive));
      setTextPlaceholder(cfg.placeholder || '');
    }

    if (nextJenis === 'URAIAN' && soal) {
      setEssayRubrik(
        soal.kunci_jawaban && soal.kunci_jawaban !== '(Koreksi Manual Guru)'
          ? soal.kunci_jawaban
          : ''
      );
      setTextPlaceholder(normalizeTextConfigPayload(soal.opsi_jawaban_json).placeholder || '');
    }
  }, [soal, initialNomorUrut]);

  useEffect(() => {
    if (autoFocus) {
      setTimeout(() => {
        cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        questionInputRef.current?.focus();
      }, 60);
    }
  }, [autoFocus]);

  // Helper konversi Data URL (base64) menjadi File
  const dataUrlToFile = (dataUrl: string, filename: string): File | null => {
    try {
      const arr = dataUrl.split(',');
      const mimeMatch = arr[0]?.match(/:(.*?);/);
      if (!mimeMatch || !arr[1]) return null;
      const mime = mimeMatch[1];
      const bstr = atob(arr[1]);
      let n = bstr.length;
      const u8arr = new Uint8Array(n);
      while (n--) {
        u8arr[n] = bstr.charCodeAt(n);
      }
      return new File([u8arr], filename, { type: mime });
    } catch {
      return null;
    }
  };

  // Helper ekstrak BANYAK file gambar dari Clipboard (Ctrl+V Multi-File / HTML <img> / Screenshot)
  const extractImagesFromClipboard = async (
    clipboardData?: DataTransfer | null
  ): Promise<{ files: File[]; wordLocalMultiImageDetected: boolean }> => {
    const resultFiles: File[] = [];
    if (!clipboardData) return { files: resultFiles, wordLocalMultiImageDetected: false };

    // 1. Cek daftar file langsung di clipboard (misal Copy beberapa file gambar dari Explorer)
    if (clipboardData.files && clipboardData.files.length > 0) {
      const imageFiles = Array.from(clipboardData.files).filter((f) =>
        f.type.startsWith('image/')
      );
      resultFiles.push(...imageFiles);
    }

    // 2. Cek items jika files masih kosong
    if (resultFiles.length === 0 && clipboardData.items) {
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i];
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) resultFiles.push(f);
        }
      }
    }

    // 3. Cek text/html apabila menyalin beberapa gambar dari dokumen (Google Docs / Web / Word)
    const html = clipboardData.getData('text/html') || '';
    let wordLocalMultiImageDetected = false;
    if (html && /<img\b/i.test(html)) {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        const imgs = Array.from(doc.querySelectorAll('img'));

        if (imgs.length > 1) {
          const htmlFiles: File[] = [];
          let localFileCount = 0;

          for (let i = 0; i < imgs.length; i++) {
            const src = imgs[i].getAttribute('src') || '';
            if (src.startsWith('data:image/')) {
              const converted = dataUrlToFile(src, `paste-opt-${i + 1}.png`);
              if (converted) htmlFiles.push(converted);
            } else if (src.startsWith('file://')) {
              localFileCount++;
            } else if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:')) {
              try {
                const resp = await fetch(src);
                const blob = await resp.blob();
                if (blob.type.startsWith('image/')) {
                  htmlFiles.push(new File([blob], `paste-opt-${i + 1}.png`, { type: blob.type }));
                }
              } catch {
                // Abaikan jika gagal fetch CORS
              }
            }
          }

          if (htmlFiles.length > 1) {
            return { files: htmlFiles, wordLocalMultiImageDetected: false };
          }
          if (localFileCount > 1) {
            wordLocalMultiImageDetected = true;
          }
        }
      } catch {
        // Fallback ke resultFiles
      }
    }

    return { files: resultFiles, wordLocalMultiImageDetected };
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes >= 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  /**
   * Smart Client-Side Image Compression (WebP + Proportional Max Dimension)
   * Dilakukan 1x saat guru upload/paste agar file di server sudah ringan (~80-180 KB)
   * dan langsung cepat dimuat oleh ratusan HP siswa saat ujian serentak.
   */
  const compressImageForCbt = (
    file: File,
    maxDimension: number = 1280,
    quality: number = 0.84
  ): Promise<File> => {
    if (
      !file.type.startsWith('image/') ||
      file.type === 'image/svg+xml' ||
      file.type === 'image/gif'
    ) {
      return Promise.resolve(file);
    }

    return new Promise((resolve) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();

      img.onload = () => {
        URL.revokeObjectURL(objectUrl);

        let targetWidth = img.naturalWidth || img.width;
        let targetHeight = img.naturalHeight || img.height;

        if (!targetWidth || !targetHeight) {
          resolve(file);
          return;
        }

        const needsResize = targetWidth > maxDimension || targetHeight > maxDimension;

        // Jika gambar sudah sangat kecil (<= 30 KB) dan dimensinya tidak melebihi batas, biarkan apa adanya
        // agar potongan rumus kecil (Snipping Tool) tidak mengalami generation loss
        if (!needsResize && file.size <= 30 * 1024) {
          resolve(file);
          return;
        }

        if (needsResize) {
          if (targetWidth >= targetHeight) {
            targetHeight = Math.round((targetHeight * maxDimension) / targetWidth);
            targetWidth = maxDimension;
          } else {
            targetWidth = Math.round((targetWidth * maxDimension) / targetHeight);
            targetHeight = maxDimension;
          }
        }

        // Formula/Table Aware Quality: jika rasio melebar/memanjang atau tinggi kecil (ciri khas rumus/tabel),
        // naikkan kualitas WebP ke 0.90 agar indeks/pangkat kecil tetap tajam di semua jenjang
        const aspectRatio = targetWidth / Math.max(1, targetHeight);
        const isFormulaOrTableStrip =
          aspectRatio >= 2.2 || aspectRatio <= 0.45 || targetHeight <= 240;
        const effectiveQuality = isFormulaOrTableStrip ? Math.max(quality, 0.9) : quality;

        try {
          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(file);
            return;
          }

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

          canvas.toBlob(
            (blob) => {
              if (!blob) {
                resolve(file);
                return;
              }
              // Gunakan hasil kompresi jika lebih ringan dari file asli
              if (blob.size < file.size) {
                const baseName = file.name.replace(/\.[^.]+$/, '') || `cbt-img-${Date.now()}`;
                const compressedFile = new File([blob], `${baseName}.webp`, {
                  type: 'image/webp',
                  lastModified: Date.now(),
                });
                resolve(compressedFile);
              } else {
                resolve(file);
              }
            },
            'image/webp',
            effectiveQuality
          );
        } catch {
          resolve(file);
        }
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      };

      img.src = objectUrl;
    });
  };

  // Upload Gambar Stimulus Soal (dari File Input, Paste Ctrl+V, atau Drag & Drop)
  const uploadStimulusFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar (PNG, JPG, WEBP)');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error('Ukuran sumber gambar maksimal 15 MB');
      return;
    }

    try {
      setUploadingStimulus(true);
      const originalSize = file.size;
      const processedFile = await compressImageForCbt(file, 1280, 0.84);

      const formData = new FormData();
      formData.append('file', processedFile);

      const res = await axiosInstance.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const url = res.data?.data?.url || res.data?.url;
      if (url) {
        setGambarStimulusUrl(url);
        const savedInfo =
          originalSize > 300 * 1024 && processedFile.size < originalSize
            ? ` (dikompres ${formatFileSize(originalSize)} → ${formatFileSize(processedFile.size)})`
            : '';
        toast.success(`Gambar soal berhasil disisipkan${savedInfo}`);
      }
    } catch {
      toast.error('Gagal mengunggah gambar');
    } finally {
      setUploadingStimulus(false);
      if (fileInputStimulusRef.current) {
        fileInputStimulusRef.current.value = '';
      }
    }
  };

  const handleUploadStimulus = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadStimulusFile(file);
  };

  // Upload Gambar Opsi (A, B, C, D, E)
  const handleUploadOpsi = async (index: number, file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('File harus berupa gambar (PNG, JPG, WEBP)');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error('Ukuran sumber gambar opsi maksimal 15 MB');
      return;
    }

    try {
      setUploadingOpsiIndex(index);
      const originalSize = file.size;
      const processedFile = await compressImageForCbt(file, 800, 0.82);

      const formData = new FormData();
      formData.append('file', processedFile);

      const res = await axiosInstance.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const url = res.data?.data?.url || res.data?.url;
      if (url) {
        setOpsiJawaban((prev) =>
          prev?.map((opt, i) => (i === index ? { ...opt, gambar_url: url } : opt)) || []
        );
        const savedInfo =
          originalSize > 300 * 1024 && processedFile.size < originalSize
            ? ` (${formatFileSize(originalSize)} → ${formatFileSize(processedFile.size)})`
            : '';
        toast.success(`Gambar opsi ${opsiJawaban[index]?.kode || ''} berhasil disisipkan${savedInfo}`);
      }
    } catch {
      toast.error('Gagal mengunggah gambar opsi');
    } finally {
      setUploadingOpsiIndex(null);
    }
  };

  // Upload Banyak Gambar Opsi Sekaligus (Otomatis sebar ke Opsi A, B, C, D, E)
  const handleUploadMultiOpsi = async (startIndex: number, files: File[]) => {
    const validFiles = files
      .filter((f) => f.type.startsWith('image/') && f.size <= 15 * 1024 * 1024)
      .slice(0, 5 - startIndex);

    if (validFiles.length === 0) {
      toast.error('Tidak ada file gambar valid (PNG/JPG maks 15 MB)');
      return;
    }

    if (validFiles.length === 1) {
      await handleUploadOpsi(startIndex, validFiles[0]);
      return;
    }

    const allCodes: ('A' | 'B' | 'C' | 'D' | 'E')[] = ['A', 'B', 'C', 'D', 'E'];

    // Pastikan jumlah slot opsi cukup untuk menampung seluruh gambar yang di-drop/paste
    setOpsiJawaban((prev) => {
      const neededCount = Math.min(5, Math.max(prev.length, startIndex + validFiles.length));
      const nextList: OpsiJawaban[] = [];
      for (let i = 0; i < neededCount; i++) {
        nextList.push(prev[i] || { kode: allCodes[i], teks: '', gambar_url: null });
      }
      return nextList;
    });

    try {
      setUploadingOpsiIndex(startIndex);
      const uploadedUrls = await Promise.all(
        validFiles?.map(async (file) => {
          const processedFile = await compressImageForCbt(file, 800, 0.82);
          const formData = new FormData();
          formData.append('file', processedFile);
          const res = await axiosInstance.post('/upload', formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          return (res.data?.data?.url || res.data?.url || null) as string | null;
        }) || []
      );

      setOpsiJawaban((prev) =>
        prev?.map((opt, idx) => {
          const offset = idx - startIndex;
          if (offset >= 0 && offset < uploadedUrls.length && uploadedUrls[offset]) {
            return { ...opt, gambar_url: uploadedUrls[offset] };
          }
          return opt;
        }) || []
      );

      const successCount = uploadedUrls.filter(Boolean).length;
      toast.success(`${successCount} gambar otomatis disebar ke Opsi ${allCodes.slice(startIndex, startIndex + successCount).join(', ')}`);
    } catch {
      toast.error('Gagal mengunggah beberapa gambar opsi');
    } finally {
      setUploadingOpsiIndex(null);
    }
  };

  const handleOpsiTeksChange = (index: number, text: string) => {
    setOpsiJawaban((prev) =>
      prev?.map((opt, i) => (i === index ? { ...opt, teks: text } : opt)) || []
    );
  };

  /**
   * Smart Paste pada Opsi (Mendukung Multi-Gambar, Screenshot Ctrl+V & Multi-Line List):
   */
  const handleOpsiPaste = async (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const rawText = e.clipboardData?.getData('text/plain') || '';
    const hasFilesOrHtmlImg =
      (e.clipboardData?.files && e.clipboardData.files.length > 0) ||
      /<img\b/i.test(e.clipboardData?.getData('text/html') || '');

    // 1. Jika clipboard berisi gambar (1 atau banyak gambar sekaligus)
    if (hasFilesOrHtmlImg) {
      e.preventDefault();
      const { files: imageFiles, wordLocalMultiImageDetected } = await extractImagesFromClipboard(
        e.clipboardData
      );
      if (wordLocalMultiImageDetected && imageFiles.length <= 1) {
        toast.error(
          'MS Word Desktop menggabungkan multi-gambar di clipboard. Silakan Drag & Drop 5 file gambar atau klik ikon Gambar di Opsi A untuk pilih 5 gambar sekaligus.',
          { duration: 5000 }
        );
        return;
      }
      if (imageFiles.length > 0) {
        await handleUploadMultiOpsi(index, imageFiles);
        return;
      }
    }

    // 2. Cek apakah yang di-paste adalah teks multi-baris
    if (!rawText) return;

    // Pecah per baris, buang baris kosong (misal spasi antar paragraf dari MS Word)
    let lines =
      rawText
        .split(/\r?\n/)
        ?.map((line) => line.trim())
        .filter((line) => line.length > 0) || [];

    // Jika hanya 1 baris tapi memiliki pola "A. ... B. ... C. ..." dalam 1 baris
    if (lines.length === 1 && /\b[A-Ea-e][.)]\s+.+\s+[B-Eb-e][.)]\s+/.test(lines[0])) {
      lines =
        lines[0]
          .split(/(?=\b[A-Ea-e][.)]\s+)/)
          ?.map((s) => s.trim())
          .filter(Boolean) || [];
    }

    if (lines.length <= 1) return;

    // Bersihkan prefix huruf/bullet di awal baris jika ada (contoh: "A. ", "a) ", "(A) ", "• ", "- ")
    const cleanedLines =
      lines?.map((line) =>
        line
          .replace(/^(?:[A-Ea-e][.)\]:-]\s+|\([A-Ea-e1-5]\)\s+|[1-5][.)\]:-]\s+|[•●▪◦*-]\s+)/, '')
          .trim()
      ) || [];

    e.preventDefault();

    const allCodes: ('A' | 'B' | 'C' | 'D' | 'E')[] = ['A', 'B', 'C', 'D', 'E'];
    setOpsiJawaban((prev) => {
      const neededCount = Math.min(5, Math.max(prev.length, index + cleanedLines.length));
      const nextList: OpsiJawaban[] = [];

      for (let i = 0; i < neededCount; i++) {
        const existing = prev[i] || { kode: allCodes[i], teks: '', gambar_url: null };
        const lineOffset = i - index;
        if (lineOffset >= 0 && lineOffset < cleanedLines.length) {
          nextList.push({
            ...existing,
            kode: allCodes[i],
            teks: cleanedLines[lineOffset],
          });
        } else {
          nextList.push({
            ...existing,
            kode: allCodes[i],
          });
        }
      }

      return nextList;
    });

    const pastedCount = Math.min(cleanedLines.length, 5 - index);
    toast.success(`${pastedCount} opsi jawaban otomatis terisi per baris`);
  };

  /**
   * 🌟 Smart Question Parser & Ingestion Engine:
   * Menganalisis teks yang di-paste atau di-drag dari browser, Word, PDF, ChatGPT, dll.
   * Mendeteksi otomatis:
   * - Pertanyaan soal (membersihkan nomor urut 1., 1), Soal 1.)
   * - Opsi A, B, C, D, E (menghapus prefix A., a), (A), [A])
   * - Kunci jawaban (Kunci: A, Jawaban: B, atau tanda *A)
   * - Pembahasan / Penjelasan soal
   */
  const applySmartQuestionText = useCallback((rawText: string, source: 'drag' | 'paste' = 'drag') => {
    const parsed = parseFullQuestionText(rawText);
    if (!parsed) return;

    if (parsed.isFullQuestion) {
      setKontenPertanyaan((prev) => (prev ? `${prev}\n${parsed.question}` : parsed.question));

      const allCodes: ('A' | 'B' | 'C' | 'D' | 'E')[] = ['A', 'B', 'C', 'D', 'E'];
      setOpsiJawaban((prev) => {
        const neededCount = Math.min(5, Math.max(prev.length, parsed.options.length));
        const nextList: OpsiJawaban[] = [];
        for (let i = 0; i < neededCount; i++) {
          const existing = prev[i] || { kode: allCodes[i], teks: '', gambar_url: null };
          nextList.push({
            ...existing,
            kode: allCodes[i],
            teks: i < parsed.options.length ? parsed.options[i].teks : existing.teks,
          });
        }
        return nextList;
      });

      if (parsed.kunciJawaban) {
        setKunciJawaban(parsed.kunciJawaban);
      }

      if (parsed.pembahasan) {
        setPembahasan(parsed.pembahasan);
        setShowPembahasanBox(true);
      }

      const keyInfo = parsed.kunciJawaban ? ` & Kunci Jawaban (${parsed.kunciJawaban})` : '';
      toast.success(
        source === 'drag'
          ? `Soal, ${parsed.options.length} opsi${keyInfo} berhasil diekstrak via Drag & Drop!`
          : `Soal, ${parsed.options.length} opsi${keyInfo} otomatis terisi dari paste!`
      );
    } else {
      setKontenPertanyaan((prev) => (prev ? `${prev}\n${parsed.question}` : parsed.question));
      if (parsed.kunciJawaban) setKunciJawaban(parsed.kunciJawaban);
      if (parsed.pembahasan) {
        setPembahasan(parsed.pembahasan);
        setShowPembahasanBox(true);
      }
      toast.success(`Teks pertanyaan berhasil dimasukkan via ${source === 'drag' ? 'Drag & Drop' : 'paste'}`);
    }
  }, []);

  // Ekstraksi otomatis saat pertama kali dibuka dari drag-drop di luar card
  useEffect(() => {
    if (initialRawText && !soal) {
      applySmartQuestionText(initialRawText, 'drag');
    }
  }, [initialRawText, soal, applySmartQuestionText]);

  /**
   * Smart Paste pada kotak Pertanyaan (Mendukung Paste Gambar Screenshot Ctrl+V & Paket Soal + Opsi):
   */
  const handleQuestionPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    // 1. Cek apakah yang di-paste adalah gambar (Screenshot / Copy Image)
    const hasFiles = e.clipboardData?.files && e.clipboardData.files.length > 0;
    if (hasFiles) {
      const firstImg = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
      if (firstImg) {
        e.preventDefault();
        await uploadStimulusFile(firstImg);
        return;
      }
    }

    // 2. Cek apakah yang di-paste adalah teks Pertanyaan + Opsi A-E
    const rawText = e.clipboardData?.getData('text/plain') || '';
    if (!rawText) return;

    const parsed = parseFullQuestionText(rawText);
    if (parsed && parsed.isFullQuestion) {
      e.preventDefault();
      applySmartQuestionText(rawText, 'paste');
    }
  };

  /**
   * Handler Drag & Drop Teks / Gambar pada Level Kartu Soal Utuh
   */
  const handleCardDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);

    const payload = await extractDragDropPayload(e);

    if (payload.imageFile) {
      await uploadStimulusFile(payload.imageFile);
      toast.success('Gambar stimulus berhasil diunggah via Drag & Drop');
    }

    if (payload.text) {
      applySmartQuestionText(payload.text, 'drag');
    }
  };

  /**
   * Handler Drag & Drop Teks / Gambar pada Kolom Pertanyaan
   */
  const handleQuestionDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);

    const payload = await extractDragDropPayload(e);

    if (payload.imageFile) {
      await uploadStimulusFile(payload.imageFile);
      toast.success('Gambar stimulus berhasil diunggah via Drag & Drop');
    }

    if (payload.text) {
      applySmartQuestionText(payload.text, 'drag');
    }
  };

  /**
   * Handler Drag & Drop Teks / Gambar pada Salah Satu Opsi Jawaban (A, B, C, D, E)
   */
  const handleOptionDrop = async (index: number, e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);

    const payload = await extractDragDropPayload(e);

    // Jika yang di-drop adalah file gambar
    const droppedFiles = Array.from(e.dataTransfer?.files || []);
    const imgFiles = droppedFiles.filter((f) => f.type.startsWith('image/'));
    if (imgFiles.length > 0) {
      handleUploadMultiOpsi(index, imgFiles);
      return;
    }

    if (payload.text) {
      const parsedOpt = parseOptionDroppedText(payload.text, index);
      if (parsedOpt.items.length > 0) {
        setOpsiJawaban((prev) => {
          const next = [...prev];
          parsedOpt.items.forEach((item) => {
            while (next.length <= item.index && next.length < 5) {
              const code = (['A', 'B', 'C', 'D', 'E'][next.length]) as 'A' | 'B' | 'C' | 'D' | 'E';
              next.push({ kode: code, teks: '', gambar_url: null });
            }
            if (next[item.index]) {
              next[item.index] = { ...next[item.index], teks: item.text };
            }
          });
          return next;
        });

        if (parsedOpt.isMulti) {
          toast.success(`${parsedOpt.items.length} opsi jawaban terisi otomatis dari Drag & Drop!`);
        } else {
          toast.success(`Opsi ${parsedOpt.items[0].kode} berhasil diperbarui via Drag & Drop`);
        }
      }
    }
  };

  /**
   * Handler Drag & Drop Teks pada Kolom Pembahasan
   */
  const handlePembahasanDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);

    const payload = await extractDragDropPayload(e);
    if (payload.text) {
      setPembahasan((prev) => (prev ? `${prev}\n${payload.text}` : payload.text));
      toast.success('Teks pembahasan berhasil dimasukkan via Drag & Drop');
    }
  };

  const handleRemoveOpsiGambar = (index: number) => {
    setOpsiJawaban((prev) =>
      prev?.map((opt, i) => (i === index ? { ...opt, gambar_url: null } : opt)) || []
    );
  };

  const handleAddOption = () => {
    if (opsiJawaban.length >= 5) {
      toast.error('Maksimal 5 opsi jawaban (A–E)');
      return;
    }
    const nextCodes: ('A' | 'B' | 'C' | 'D' | 'E')[] = ['A', 'B', 'C', 'D', 'E'];
    const nextCode = nextCodes[opsiJawaban.length];
    setOpsiJawaban((prev) => [...prev, { kode: nextCode, teks: '', gambar_url: null }]);
  };

  const handleRemoveOption = (index: number) => {
    if (opsiJawaban.length <= 2) {
      toast.error('Minimal harus ada 2 opsi jawaban');
      return;
    }
    const targetCode = opsiJawaban[index].kode;
    const remaining = opsiJawaban.filter((_, i) => i !== index);
    const reindexed =
      remaining?.map((opt, i) => ({
        ...opt,
        kode: (['A', 'B', 'C', 'D', 'E'][i]) as 'A' | 'B' | 'C' | 'D' | 'E',
      })) || [];
    setOpsiJawaban(reindexed);
    if (kunciJawaban === targetCode) {
      setKunciJawaban('A');
    }
    setMultiKunciCodes((prev) => {
      const validSet = new Set(reindexed?.map((r) => r.kode) || []);
      const filtered = prev.filter((c) => c !== targetCode && validSet.has(c as 'A' | 'B' | 'C' | 'D' | 'E'));
      return filtered.length > 0 ? filtered : ['A'];
    });
  };

  const toggleMultiKunci = (kode: string) => {
    setMultiKunciCodes((prev) => {
      if (prev.includes(kode)) {
        return prev.length > 1 ? prev.filter((c) => c !== kode) : prev;
      }
      return [...prev, kode].sort();
    });
  };

  const handleSave = async (mode: 'stay' | 'add-next' | 'duplicate') => {
    const trimmedQuestion = kontenPertanyaan.trim();
    if (!trimmedQuestion && !gambarStimulusUrl) {
      toast.error('Isi teks pertanyaan atau sisipkan gambar soal terlebih dahulu');
      return;
    }

    const validation = soalSchema.safeParse({
      nomor_urut: Number(nomorUrut),
      konten_pertanyaan: trimmedQuestion,
      bobot: Number(bobot),
    });

    if (!validation.success) {
      toast.error(
        (validation.error.issues || [])?.map((err) => err.message).join(', ') || 'Data soal belum lengkap'
      );
      return;
    }

    let resolvedOpsiJson: unknown = opsiJawaban;
    let resolvedKunci = String(kunciJawaban);

    if (jenisSoal === 'PG' || jenisSoal === 'PG_KOMPLEKS') {
      const emptyOptions = (opsiJawaban || []).filter(
        (opt) => !(opt?.teks || '').trim() && !opt?.gambar_url
      );
      if (emptyOptions.length > 0) {
        toast.error(
          `Opsi ${emptyOptions?.map((o) => o.kode).join(', ')} belum diisi teks atau gambar`
        );
        return;
      }
      resolvedOpsiJson = opsiJawaban;
      if (jenisSoal === 'PG_KOMPLEKS') {
        const validSet = new Set(opsiJawaban?.map((o) => o.kode) || []);
        const validSelected = multiKunciCodes.filter((c) => validSet.has(c as 'A' | 'B' | 'C' | 'D' | 'E'));
        if (validSelected.length === 0) {
          toast.error('Pilih minimal 1 kunci jawaban benar pada Pilihan Ganda Kompleks');
          return;
        }
        resolvedKunci = serializeCbtMultiCodes(validSelected);
      } else {
        resolvedKunci = kunciJawaban;
      }
    } else if (jenisSoal === 'BENAR_SALAH') {
      const filledRows = bsRows.filter((r) => Boolean(r.teks.trim()));
      if (filledRows.length === 0) {
        toast.error('Isi minimal 1 baris pernyataan untuk soal Benar/Salah');
        return;
      }
      const pernyataan =
        filledRows?.map((r, idx) => ({
          kode: `P${idx + 1}`,
          teks: r.teks.trim(),
          gambar_url: null,
        })) || [];
      const keyMap: Record<string, string> = {};
      filledRows.forEach((r, idx) => {
        keyMap[`P${idx + 1}`] = r.kunci;
      });
      resolvedOpsiJson = {
        label_benar: bsLabelBenar.trim() || 'Benar',
        label_salah: bsLabelSalah.trim() || 'Salah',
        pernyataan,
      };
      resolvedKunci = serializeCbtKeyValueMap(
        keyMap,
        pernyataan?.map((p) => p.kode) || []
      );
    } else if (jenisSoal === 'MENJODOHKAN') {
      const filledRight = matchPasangan.filter((r) => Boolean(r.teks.trim()));
      const filledLeft = matchPremis.filter((l) => Boolean(l.teks.trim()));
      if (filledLeft.length < 2 || filledRight.length < 2) {
        toast.error('Soal Menjodohkan membutuhkan minimal 2 Premis Kiri dan 2 Pilihan Pasangan Kanan');
        return;
      }
      const rightRemap = new Map<string, string>();
      const normalizedPasangan =
        filledRight?.map((r, idx) => {
          const newCode = `R${idx + 1}`;
          rightRemap.set(r.kode, newCode);
          return { kode: newCode, teks: r.teks.trim(), gambar_url: null };
        }) || [];

      const keyMap: Record<string, string> = {};
      const normalizedPremis: Array<{ kode: string; teks: string; gambar_url: null }> = [];
      for (let i = 0; i < filledLeft.length; i += 1) {
        const newLeftCode = `L${i + 1}`;
        const mappedTarget = rightRemap.get(filledLeft[i].targetKode);
        if (!mappedTarget) {
          toast.error(`Premis #${i + 1} belum dipasangkan ke pilihan kanan yang valid`);
          return;
        }
        normalizedPremis.push({ kode: newLeftCode, teks: filledLeft[i].teks.trim(), gambar_url: null });
        keyMap[newLeftCode] = mappedTarget;
      }
      resolvedOpsiJson = {
        premis: normalizedPremis,
        pasangan: normalizedPasangan,
      };
      resolvedKunci = serializeCbtKeyValueMap(
        keyMap,
        normalizedPremis?.map((p) => p.kode) || []
      );
    } else if (jenisSoal === 'ISIAN_SINGKAT') {
      const variants = shortKeyText
        .split('|')
        ?.map((v) => v.trim())
        .filter(Boolean) || [];
      if (variants.length === 0) {
        toast.error('Isi minimal 1 kunci jawaban singkat yang diterima');
        return;
      }
      resolvedOpsiJson = {
        placeholder: textPlaceholder.trim() || null,
        case_sensitive: shortCaseSensitive,
      };
      resolvedKunci = variants.join(' | ');
    } else if (jenisSoal === 'URAIAN') {
      resolvedOpsiJson = {
        placeholder: textPlaceholder.trim() || null,
        max_chars: 4000,
      };
      resolvedKunci = essayRubrik.trim() || '(Koreksi Manual Guru)';
    }

    try {
      setIsSubmitting(true);

      const payload = {
        nomor_urut: mode === 'duplicate' ? Number(nomorUrut) + 1 : Number(nomorUrut),
        unit_pengajaran_id: unitPengajaranId || null,
        jenis_soal: jenisSoal,
        konten_pertanyaan: trimmedQuestion || 'Perhatikan gambar berikut:',
        gambar_stimulus_url: gambarStimulusUrl,
        bobot: Number(bobot),
        opsi_jawaban_json: resolvedOpsiJson,
        kunci_jawaban: resolvedKunci,
        pembahasan: pembahasan.trim() || null,
      };

      if (soal && mode !== 'duplicate') {
        await axiosInstance.put(`/cbt/soal/${soal.id}`, payload);
        toast.success(`Soal #${nomorUrut} disimpan`);
      } else {
        await axiosInstance.post(`/cbt/bank-soal/${bankSoalId}/soal`, payload);
        toast.success(
          mode === 'duplicate'
            ? `Soal berhasil diduplikasi ke #${payload.nomor_urut}`
            : `Soal #${payload.nomor_urut} ditambahkan`
        );
      }

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: cbtQueryKeys.soalList(bankSoalId),
          exact: false,
          refetchType: 'all',
        }),
        queryClient.invalidateQueries({
          queryKey: cbtQueryKeys.bankSoal(),
          exact: false,
          refetchType: 'all',
        }),
        queryClient.invalidateQueries({
          queryKey: ['cbt-bank-soal-for-teacher-duty'],
          exact: false,
          refetchType: 'all',
        }),
        queryClient.invalidateQueries({
          queryKey: ['teacher-cbt-duty-status'],
          exact: false,
          refetchType: 'all',
        }),
      ]);

      if (mode === 'add-next' && !soal) {
        setNomorUrut((prev) => prev + 1);
        setKontenPertanyaan('');
        setGambarStimulusUrl(null);
        setPembahasan('');
        setShowPembahasanBox(false);
        setKunciJawaban('A');
        setMultiKunciCodes(['A']);
        setOpsiJawaban(DEFAULT_OPTIONS?.map((o) => ({ ...o })) || []);
        setBsRows([
          { kode: 'P1', teks: '', kunci: 'B' },
          { kode: 'P2', teks: '', kunci: 'S' },
        ]);
        setMatchPremis([
          { kode: 'L1', teks: '', targetKode: 'R1' },
          { kode: 'L2', teks: '', targetKode: 'R2' },
        ]);
        setMatchPasangan([
          { kode: 'R1', teks: '', gambar_url: null },
          { kode: 'R2', teks: '', gambar_url: null },
          { kode: 'R3', teks: '', gambar_url: null },
        ]);
        setShortKeyText('');
        setEssayRubrik('');
        setTimeout(() => {
          cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          questionInputRef.current?.focus();
        }, 60);
      }

      onSaved(mode === 'add-next' ? 'add-next' : 'stay');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Gagal menyimpan butir soal';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      ref={cardRef}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (dragTarget === null) setDragTarget('card');
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragTarget(null);
      }}
      onDrop={handleCardDrop}
      className={cn(
        'bg-white dark:bg-slate-900 rounded-xl sm:rounded-2xl shadow-md p-4 sm:p-5 space-y-4 transition-all relative',
        dragTarget === 'card'
          ? 'border-2 border-dashed border-indigo-500 bg-indigo-50/20 dark:bg-indigo-950/20 ring-4 ring-indigo-500/20'
          : 'border border-indigo-200 dark:border-indigo-800 border-l-[6px] border-l-indigo-600'
      )}
    >
      {/* ── Visual Banner saat Teks / Gambar di-drag melayang di atas kartu soal ── */}
      {dragTarget === 'card' && (
        <div className="p-3 rounded-xl border-2 border-dashed border-indigo-400 bg-indigo-50/95 dark:bg-indigo-950/90 text-indigo-800 dark:text-indigo-200 text-xs font-bold flex items-center justify-center gap-2 animate-pulse shadow-sm">
          <Sparkles size={16} className="text-indigo-600 dark:text-indigo-400" />
          <span>Lepaskan teks soal dari browser/aplikasi di sini (Otomatis deteksi Pertanyaan, Opsi A–E, & Kunci)</span>
        </div>
      )}

      {/* ── 1. HEADER BAR: Nomor Soal, Pemilih Jenis Soal AKM, & Kunci Aktif ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-black text-xs font-mono shrink-0 shadow-2xs">
            {nomorUrut}
          </span>
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
            {soal ? `Edit Soal #${nomorUrut}` : `Soal Baru #${nomorUrut}`}
          </span>

          <select
            value={jenisSoal}
            onChange={(e) => {
              const nextType = e.target.value as CbtJenisSoal;
              setJenisSoal(nextType);
              if (nextType === 'URAIAN' && !soal && bobot === 1) {
                setBobot(5);
              }
            }}
            aria-label="Jenis Soal CBT"
            className="px-2.5 py-1 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
          >
            {CBT_JENIS_SOAL_LIST?.map((jt) => (
              <option key={jt.value} value={jt.value}>
                {jt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold whitespace-nowrap shrink-0">
            <CheckCircle2 size={12} />
            <span>
              {jenisSoal === 'PG'
                ? `Kunci: ${kunciJawaban}`
                : jenisSoal === 'PG_KOMPLEKS'
                  ? `Kunci: ${multiKunciCodes.join(', ')}`
                  : jenisSoal === 'BENAR_SALAH'
                    ? `${bsRows.length} Pernyataan`
                    : jenisSoal === 'MENJODOHKAN'
                      ? `${matchPremis.length} Pasang`
                      : jenisSoal === 'ISIAN_SINGKAT'
                        ? 'Auto-Koreksi'
                        : 'Koreksi Guru'}
            </span>
          </span>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Tutup mode edit"
              aria-label="Tutup mode edit soal"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {/* ── 2. PERTANYAAN + TOMBOL GAMBAR STIMULUS (SUPPORT PASTE & DRAG-DROP TEKS/GAMBAR) ── */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (dragTarget !== 'question') setDragTarget('question');
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (dragTarget === 'question') setDragTarget(null);
        }}
        onDrop={handleQuestionDrop}
        className={cn(
          'space-y-2 rounded-xl transition-all',
          dragTarget === 'question' &&
            'ring-2 ring-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 p-2'
        )}
      >
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <textarea
              ref={questionInputRef}
              id={`soal-konten-${nomorUrut}`}
              rows={1}
              value={kontenPertanyaan}
              onChange={(e) => setKontenPertanyaan(e.target.value)}
              onInput={(e) => {
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.max(el.scrollHeight, 44)}px`;
              }}
              onPaste={handleQuestionPaste}
              placeholder="Tulis pertanyaan soal atau tarik (drag & drop) teks/gambar dari browser, Word, PDF, atau ChatGPT..."
              className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl bg-slate-50/90 hover:bg-slate-100/70 focus:bg-white dark:bg-slate-800/60 dark:focus:bg-slate-900 text-slate-900 dark:text-white border-b-2 border-b-slate-200 dark:border-b-slate-700 focus:border-b-indigo-600 focus:outline-none transition-all resize-none overflow-hidden min-h-[44px] leading-relaxed"
              aria-label="Pertanyaan Soal"
            />
          </div>

          <button
            type="button"
            onClick={() => fileInputStimulusRef.current?.click()}
            className={cn(
              'p-2.5 rounded-xl border transition-colors cursor-pointer shrink-0',
              gambarStimulusUrl
                ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-800'
                : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 hover:bg-slate-50 dark:hover:bg-slate-800'
            )}
            title="Sisipkan gambar soal"
            aria-label="Sisipkan gambar pertanyaan"
          >
            <ImageIcon size={17} />
          </button>
          <input
            ref={fileInputStimulusRef}
            type="file"
            accept="image/*"
            onChange={handleUploadStimulus}
            disabled={uploadingStimulus}
            className="hidden"
            aria-label="Unggah Gambar Stimulus Soal"
          />
        </div>

        {uploadingStimulus ? (
          <div className="p-2.5 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 flex items-center justify-center gap-2 text-xs font-bold text-indigo-700">
            <UploadCloud size={15} className="animate-bounce" />
            <span>Mengunggah gambar...</span>
          </div>
        ) : gambarStimulusUrl ? (
          <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 flex items-start justify-between gap-3">
            <img
              src={resolveProfilePhotoUrl(gambarStimulusUrl)}
              alt="Stimulus soal"
              className="max-h-36 object-contain rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setGambarStimulusUrl(null)}
              className="text-rose-500 hover:text-rose-600 text-xs h-7 px-2 shrink-0"
            >
              <Trash2 size={13} className="mr-1" /> Hapus
            </Button>
          </div>
        ) : null}
      </div>

      {/* ── 3A. OPSI PILIHAN GANDA & PG KOMPLEKS A–E ── */}
      {(jenisSoal === 'PG' || jenisSoal === 'PG_KOMPLEKS') && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-200">
              {jenisSoal === 'PG_KOMPLEKS'
                ? 'Pilihan Jawaban Kompleks (Centang semua huruf kunci yang benar)'
                : 'Pilihan Jawaban'}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {jenisSoal === 'PG_KOMPLEKS'
                ? 'Klik beberapa huruf untuk multi-kunci • Skor proporsional AKM'
                : 'Klik huruf untuk kunci • Mendukung Drag & Drop teks'}
            </span>
          </div>

          {opsiJawaban?.map((opt, index) => {
            const isKey =
              jenisSoal === 'PG_KOMPLEKS'
                ? multiKunciCodes.includes(opt.kode)
                : kunciJawaban === opt.kode;
            const isDragOverThisOption = dragTarget === index;
            return (
              <div
                key={opt.kode}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragTarget !== index) setDragTarget(index);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragTarget === index) setDragTarget(null);
                }}
                onDrop={(e) => handleOptionDrop(index, e)}
                className={cn(
                  'rounded-xl px-2.5 py-1.5 transition-all flex flex-col gap-1.5',
                  isDragOverThisOption
                    ? 'ring-2 ring-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-400'
                    : isKey
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-300/80 dark:border-emerald-800/80'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 border border-transparent'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      jenisSoal === 'PG_KOMPLEKS'
                        ? toggleMultiKunci(opt.kode)
                        : setKunciJawaban(opt.kode)
                    }
                    className={cn(
                      'w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition-all border shadow-2xs',
                      jenisSoal === 'PG_KOMPLEKS' ? 'rounded-lg' : 'rounded-full',
                      getOptionBadgeColor(opt.kode, isKey)
                    )}
                    title={`Jadikan Opsi ${opt.kode} sebagai Kunci Jawaban`}
                    aria-label={`Jadikan Opsi ${opt.kode} sebagai Kunci Jawaban`}
                  >
                    {isKey ? <Check size={13} className="stroke-[2.5]" /> : opt.kode}
                  </button>

                  <div className="flex-1 min-w-0">
                    <input
                      type="text"
                      value={opt.teks}
                      onChange={(e) => handleOpsiTeksChange(index, e.target.value)}
                      onPaste={(e) => handleOpsiPaste(index, e)}
                      placeholder={`Pilihan ${opt.kode} (Ketik / Drag & Drop teks di sini)...`}
                      className={cn(
                        'w-full py-1 px-1.5 text-xs sm:text-sm font-medium bg-transparent border-b border-b-slate-200 dark:border-b-slate-700 focus:border-b-indigo-600 focus:outline-none transition-colors',
                        isKey && 'font-bold text-emerald-950 dark:text-emerald-200'
                      )}
                      aria-label={`Teks Pilihan Jawaban ${opt.kode}`}
                    />
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <label
                      className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 cursor-pointer transition-colors"
                      title={`Sisipkan 1 atau beberapa gambar sekaligus mulai dari Opsi ${opt.kode}`}
                      aria-label={`Sisipkan gambar untuk Opsi ${opt.kode}`}
                    >
                      <ImageIcon size={14} />
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={(e) => {
                          const selectedFiles = Array.from(e.target.files || []);
                          if (selectedFiles.length > 0) {
                            handleUploadMultiOpsi(index, selectedFiles);
                          }
                          e.target.value = '';
                        }}
                        disabled={uploadingOpsiIndex !== null}
                        className="hidden"
                        aria-label={`Unggah Gambar Opsi ${opt.kode}`}
                      />
                    </label>

                    {opsiJawaban.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveOption(index)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Hapus opsi"
                        aria-label={`Hapus Opsi ${opt.kode}`}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {uploadingOpsiIndex === index ? (
                  <div className="ml-8 flex items-center gap-1.5 text-[11px] font-bold text-indigo-600">
                    <UploadCloud size={13} className="animate-bounce" />
                    <span>Mengunggah gambar opsi {opt.kode}...</span>
                  </div>
                ) : opt.gambar_url ? (
                  <div className="ml-8 flex items-center gap-2">
                    <img
                      src={resolveProfilePhotoUrl(opt.gambar_url)}
                      alt={`Opsi ${opt.kode}`}
                      className="h-12 w-auto object-contain rounded border border-slate-200 bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveOpsiGambar(index)}
                      className="p-1 text-slate-400 hover:text-rose-500 rounded text-[10px] flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 size={11} /> Hapus
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}

          {opsiJawaban.length < 5 && (
            <div className="flex items-center gap-2 pt-1 pl-2">
              <Circle size={15} className="text-slate-300 dark:text-slate-600" />
              <button
                type="button"
                onClick={handleAddOption}
                className="text-xs font-bold text-slate-500 hover:text-indigo-600 transition-colors flex items-center gap-1 cursor-pointer py-0.5"
              >
                <Plus size={13} />
                <span>Tambahkan opsi</span>
              </button>
            </div>
          )}
          <div className="pt-0.5 px-1 flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <Sparkles size={11} className="text-indigo-500 shrink-0" />
              <span>
                Mendukung <strong>Drag &amp; Drop</strong> dan <strong>Paste</strong> teks soal lengkap dari Word, PDF, Browser, atau ChatGPT.
              </span>
            </span>
          </div>
        </div>
      )}

      {/* ── 3B. TABEL PERNYATAAN BENAR / SALAH (AKM) ── */}
      {jenisSoal === 'BENAR_SALAH' && (
        <div className="space-y-3 p-3 rounded-xl border border-teal-200/80 dark:border-teal-900/50 bg-teal-50/30 dark:bg-teal-950/15">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Tabel Pernyataan &amp; Kunci (Skor Proporsional per Baris)
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10.5px] text-slate-500">Preset Kolom:</span>
              {BS_LABEL_PRESETS?.map((pr) => (
                <button
                  key={`${pr.benar}-${pr.salah}`}
                  type="button"
                  onClick={() => {
                    setBsLabelBenar(pr.benar);
                    setBsLabelSalah(pr.salah);
                  }}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold hover:border-teal-500 cursor-pointer"
                >
                  {pr.benar} / {pr.salah}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                Judul Kolom 1 (Kode B)
              </label>
              <input
                type="text"
                value={bsLabelBenar}
                onChange={(e) => setBsLabelBenar(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-rose-700 dark:text-rose-300 mb-1">
                Judul Kolom 2 (Kode S)
              </label>
              <input
                type="text"
                value={bsLabelSalah}
                onChange={(e) => setBsLabelSalah(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
              />
            </div>
          </div>

          <div className="space-y-2">
            {bsRows?.map((row, rIdx) => (
              <div
                key={`bs-${rIdx}`}
                className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              >
                <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-black flex items-center justify-center shrink-0">
                  {rIdx + 1}
                </span>
                <input
                  type="text"
                  value={row.teks}
                  onChange={(e) =>
                    setBsRows((prev) =>
                      prev?.map((it, i) => (i === rIdx ? { ...it, teks: e.target.value } : it)) || []
                    )
                  }
                  onPaste={(e) => {
                    const txt = e.clipboardData?.getData('text/plain') || '';
                    const lines =
                      txt
                        .split(/\r?\n/)
                        ?.map((l) => l.trim())
                        .filter(Boolean) || [];
                    if (lines.length > 1) {
                      e.preventDefault();
                      setBsRows((prev) => {
                        const next = [...prev];
                        for (let i = 0; i < lines.length && rIdx + i < 12; i += 1) {
                          const slot = rIdx + i;
                          const cleaned = lines[i].replace(/^\d+[.)\]:-]\s+/, '').trim();
                          if (next[slot]) {
                            next[slot] = { ...next[slot], teks: cleaned };
                          } else {
                            next.push({ kode: `P${slot + 1}`, teks: cleaned, kunci: 'B' });
                          }
                        }
                        return next;
                      });
                      toast.success(`${lines.length} baris pernyataan terisi otomatis`);
                    }
                  }}
                  placeholder={`Tulis pernyataan ke-${rIdx + 1} (bisa paste daftar multi-baris)...`}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium"
                />
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setBsRows((prev) =>
                        prev?.map((it, i) => (i === rIdx ? { ...it, kunci: 'B' } : it)) || []
                      )
                    }
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition-all',
                      row.kunci === 'B'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
                    )}
                  >
                    {bsLabelBenar || 'B'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setBsRows((prev) =>
                        prev?.map((it, i) => (i === rIdx ? { ...it, kunci: 'S' } : it)) || []
                      )
                    }
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition-all',
                      row.kunci === 'S'
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500'
                    )}
                  >
                    {bsLabelSalah || 'S'}
                  </button>
                  {bsRows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setBsRows((prev) => prev.filter((_, i) => i !== rIdx))}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      title="Hapus pernyataan"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {bsRows.length < 12 && (
            <button
              type="button"
              onClick={() =>
                setBsRows((prev) => [
                  ...prev,
                  { kode: `P${prev.length + 1}`, teks: '', kunci: 'B' },
                ])
              }
              className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
            >
              <Plus size={13} /> Tambah Baris Pernyataan
            </button>
          )}
        </div>
      )}

      {/* ── 3C. MENJODOHKAN (PREMIS KIRI ↔ PASANGAN KANAN) ── */}
      {jenisSoal === 'MENJODOHKAN' && (
        <div className="space-y-3 p-3 rounded-xl border border-sky-200/80 dark:border-sky-900/50 bg-sky-50/30 dark:bg-sky-950/15">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Premis Kiri + Pemilih Kunci */}
            <div className="lg:col-span-7 space-y-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                1. Premis / Pernyataan Kiri &amp; Kunci Pasangan
              </div>
              {matchPremis?.map((l, lIdx) => (
                <div
                  key={`left-${lIdx}`}
                  className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-md bg-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">
                      {lIdx + 1}
                    </span>
                    <input
                      type="text"
                      value={l.teks}
                      onChange={(e) =>
                        setMatchPremis((prev) =>
                          prev?.map((it, i) => (i === lIdx ? { ...it, teks: e.target.value } : it)) || []
                        )
                      }
                      placeholder={`Teks premis kiri #${lIdx + 1}...`}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium"
                    />
                    {matchPremis.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setMatchPremis((prev) => prev.filter((_, i) => i !== lIdx))}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Hapus premis"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 pl-8">
                    <span className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                      Kunci Pasangan →
                    </span>
                    <select
                      value={l.targetKode}
                      onChange={(e) =>
                        setMatchPremis((prev) =>
                          prev?.map((it, i) =>
                            i === lIdx ? { ...it, targetKode: e.target.value } : it
                          ) || []
                        )
                      }
                      className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 text-xs font-bold text-emerald-900 dark:text-emerald-200"
                    >
                      {matchPasangan?.map((r, rIdx) => (
                        <option key={r.kode} value={r.kode}>
                          {String.fromCharCode(65 + rIdx)}. {r.teks || `(Pilihan ${String.fromCharCode(65 + rIdx)} belum diisi)`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
              {matchPremis.length < 10 && (
                <button
                  type="button"
                  onClick={() =>
                    setMatchPremis((prev) => [
                      ...prev,
                      {
                        kode: `L${prev.length + 1}`,
                        teks: '',
                        targetKode: matchPasangan[0]?.kode || 'R1',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  <Plus size={13} /> Tambah Premis Kiri
                </button>
              )}
            </div>

            {/* Pilihan Pasangan & Pengecoh Kanan */}
            <div className="lg:col-span-5 space-y-2">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                2. Pilihan Pasangan Kanan (Termasuk Pengecoh)
              </div>
              {matchPasangan?.map((r, rIdx) => (
                <div
                  key={`right-${rIdx}`}
                  className="flex items-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                >
                  <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-black flex items-center justify-center shrink-0">
                    {String.fromCharCode(65 + rIdx)}
                  </span>
                  <input
                    type="text"
                    value={r.teks}
                    onChange={(e) =>
                      setMatchPasangan((prev) =>
                        prev?.map((it, i) => (i === rIdx ? { ...it, teks: e.target.value } : it)) || []
                      )
                    }
                    placeholder={`Pilihan pasangan ${String.fromCharCode(65 + rIdx)}...`}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium"
                  />
                  {matchPasangan.length > 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const removedCode = r.kode;
                        const remaining = matchPasangan.filter((_, i) => i !== rIdx);
                        setMatchPasangan(remaining);
                        if (remaining.length > 0) {
                          setMatchPremis((prev) =>
                            prev?.map((p) =>
                              p.targetKode === removedCode
                                ? { ...p, targetKode: remaining[0].kode }
                                : p
                            ) || []
                          );
                        }
                      }}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      title="Hapus pilihan pasangan"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}
              {matchPasangan.length < 12 && (
                <button
                  type="button"
                  onClick={() =>
                    setMatchPasangan((prev) => [
                      ...prev,
                      { kode: `R${Date.now() % 10000}`, teks: '', gambar_url: null },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                >
                  <Plus size={13} /> Tambah Pasangan / Pengecoh
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── 3D. ISIAN SINGKAT (AUTO-KOREKSI MULTI-VARIASI) ── */}
      {jenisSoal === 'ISIAN_SINGKAT' && (
        <div className="space-y-2.5 p-3 rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/30 dark:bg-amber-950/15">
          <div>
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
              Kunci Jawaban Singkat (Pisahkan variasi yang diterima dengan tanda <code>|</code>)
            </label>
            <input
              type="text"
              value={shortKeyText}
              onChange={(e) => setShortKeyText(e.target.value)}
              placeholder="Contoh: Soekarno | Ir. Soekarno | Bung Karno   (atau angka: 12.5)"
              className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Sistem otomatis mencocokkan jawaban siswa (termasuk toleransi koma/titik desimal pada angka seperti <code>12,5</code> dan <code>12.5</code>).
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={shortCaseSensitive}
                onChange={(e) => setShortCaseSensitive(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-amber-600"
              />
              <span>Peka huruf besar/kecil (Case-Sensitive)</span>
            </label>

            <input
              type="text"
              value={textPlaceholder}
              onChange={(e) => setTextPlaceholder(e.target.value)}
              placeholder="Placeholder kotak siswa (opsional)..."
              className="w-full sm:w-64 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
        </div>
      )}

      {/* ── 3E. URAIAN / ESAI PANJANG (KOREKSI MANUAL GURU) ── */}
      {jenisSoal === 'URAIAN' && (
        <div className="space-y-2.5 p-3 rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/30 dark:bg-rose-950/15">
          <div>
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
              Pedoman Penskoran / Rubrik Kunci Esai (Hanya Tampil untuk Guru Saat Mengoreksi)
            </label>
            <textarea
              rows={3}
              value={essayRubrik}
              onChange={(e) => setEssayRubrik(e.target.value)}
              placeholder="Tuliskan poin-poin jawaban ideal atau rubrik pemberian skor 0 s.d. Bobot Maksimal..."
              className="w-full px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs leading-relaxed text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
          <div>
            <input
              type="text"
              value={textPlaceholder}
              onChange={(e) => setTextPlaceholder(e.target.value)}
              placeholder="Petunjuk di dalam kotak jawaban siswa (opsional, misal: Jelaskan minimal 3 alasan...)"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
        </div>
      )}

      {/* ── 4. PEMBAHASAN (OPSIONAL) ── */}
      {showPembahasanBox && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (dragTarget !== 'pembahasan') setDragTarget('pembahasan');
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (dragTarget === 'pembahasan') setDragTarget(null);
          }}
          onDrop={handlePembahasanDrop}
          className={cn(
            'pt-1 transition-all rounded-xl',
            dragTarget === 'pembahasan' && 'ring-2 ring-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30 p-1.5'
          )}
        >
          <textarea
            ref={pembahasanInputRef}
            id={`soal-pembahasan-${nomorUrut}`}
            rows={1}
            value={pembahasan}
            onChange={(e) => setPembahasan(e.target.value)}
            onInput={(e) => {
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = `${Math.max(el.scrollHeight, 38)}px`;
            }}
            placeholder="Tulis pembahasan soal atau drag & drop teks penjelasan dari sumber lain..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-indigo-600 resize-none overflow-hidden transition-all min-h-[38px] leading-normal"
            aria-label="Catatan Pembahasan Soal"
          />
        </div>
      )}

      {/* ── 5. INLINE FOOTER TOOLBAR ── */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center justify-between sm:justify-start gap-2.5">
          <button
            type="button"
            onClick={() => setShowPembahasanBox((prev) => !prev)}
            className={cn(
              'px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5',
              showPembahasanBox
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:border-indigo-800'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
            )}
          >
            <MessageSquare size={13} />
            <span>Pembahasan</span>
          </button>

          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
            <input
              type="number"
              step="0.5"
              min={0.5}
              value={bobot}
              onChange={(e) => setBobot(Number(e.target.value))}
              className="w-12 px-1.5 py-1 text-center font-mono font-black text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:border-indigo-600"
              aria-label="Bobot Nilai"
            />
            <span className="text-[11px] text-slate-500">Poin</span>
          </div>

          {availableUnits.length > 0 && (
            <select
              value={unitPengajaranId}
              onChange={(e) => setUnitPengajaranId(e.target.value)}
              aria-label="Unit Pengajaran Butir Soal"
              className="max-w-[190px] text-[11px] font-semibold px-2 py-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
              title="Tagging unit materi untuk analisis nilai per unit"
            >
              <option value="">Umum / Semua Unit</option>
              {availableUnits?.map((u) => (
                <option key={u.id} value={u.id}>
                  Unit: {u.nama_unit}{u.Guru?.nama_guru ? ` (${u.Guru.nama_guru})` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center justify-end gap-1.5 pt-1 sm:pt-0">
          {soal && (
            <button
              type="button"
              onClick={() => handleSave('duplicate')}
              disabled={isSubmitting}
              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
              title="Duplikat Soal Ini"
              aria-label="Duplikat Soal"
            >
              <Copy size={15} />
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={isSubmitting}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer"
              title="Hapus Soal Ini"
              aria-label="Hapus Soal"
            >
              <Trash2 size={15} />
            </button>
          )}

          {onCancel && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCancel}
              disabled={isSubmitting}
              className="text-xs h-8 px-3"
            >
              Batal
            </Button>
          )}

          <Button
            type="button"
            variant={soal ? 'primary' : 'outline'}
            size="sm"
            onClick={() => handleSave('stay')}
            disabled={isSubmitting}
            className={cn(
              'text-xs h-8 px-3 font-bold flex items-center gap-1 shadow-2xs cursor-pointer',
              soal && 'bg-indigo-600 hover:bg-indigo-700 text-white'
            )}
          >
            <Save size={13} />
            <span>{isSubmitting ? 'Menyimpan...' : 'Simpan'}</span>
          </Button>

          {!soal && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => handleSave('add-next')}
              disabled={isSubmitting}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-8 px-3.5 flex items-center gap-1 shrink-0 whitespace-nowrap shadow-2xs cursor-pointer"
            >
              <Plus size={14} />
              <span>Simpan & Lanjut</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
