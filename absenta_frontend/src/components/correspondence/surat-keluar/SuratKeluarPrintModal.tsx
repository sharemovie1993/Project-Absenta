import React, { useState, useCallback, useMemo, useEffect, useLayoutEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  UniversalDocumentSignatures,
} from '@/components/ui/PrintHeader';
import { useDocumentSigners, type SignerPerson } from '@/hooks/useDocumentSigners';
import { Edit2, PenTool, FileCheck2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { Guru } from '@/types/academic';

export interface SuratKeluarPrintDocument {
  id?: string;
  nomor_surat?: string;
  judul?: string;
  tujuan_surat?: string;
  tanggal_surat?: string;
  kategori_surat?: string;
  isi_ringkas?: string;
  status?: string;
  guru?: Guru | null;
}

type SignatureMode = 'dual_kuasa' | 'single_kepsek' | 'manual';

interface SuratKeluarPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: SuratKeluarPrintDocument | null;
  onEdit?: () => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatNarrativeText(text: string): string {
  return escapeHtml(text)
    .replace(/PIHAK PERTAMA\s*\(Pemberi Kuasa\)/gi, '<strong>PIHAK PERTAMA (Pemberi Kuasa)</strong>')
    .replace(/PIHAK KEDUA\s*\(Penerima Kuasa\)/gi, '<strong>PIHAK KEDUA (Penerima Kuasa)</strong>')
    .replace(/PIHAK PERTAMA(?!\s*\()/g, '<strong>PIHAK PERTAMA</strong>')
    .replace(/PIHAK KEDUA(?!\s*\()/g, '<strong>PIHAK KEDUA</strong>');
}

/**
 * Ekstrak nama & NIK/NIP Penerima Kuasa dari isi surat jika user belum memilih Guru di picker.
 */
function extractReceiverFromBody(raw: string): { name?: string; nik?: string; role?: string } {
  const plain = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ');

  const nameMatch = plain.match(/Nama\s+Lengkap\s*:\s*([^\n]+)/i);
  const nikMatch = plain.match(/NIK\s*(?:\(No\.\s*KTP\))?\s*:\s*([^\n]+)/i);
  const roleMatch = plain.match(/Jabatan\s*:\s*([^\n]+)/i);

  const clean = (val?: string) => {
    const v = (val || '').trim();
    if (!v || v === '-' || /^\[.*\]$/.test(v)) return undefined;
    return v;
  };

  return {
    name: clean(nameMatch?.[1]),
    nik: clean(nikMatch?.[1]),
    role: clean(roleMatch?.[1]),
  };
}

const DEFAULT_LETTER_FONT = "'Times New Roman', Times, Georgia, serif";

/**
 * Preset kepadatan tipografi bertingkat untuk Auto-Fit 1 Halaman A4 True WYSIWYG.
 * Menggunakan penyusutan font & spasi alami (BUKAN CSS zoom/transform) agar:
 * - Margin kiri-kanan tetap 100% penuh dan simetris
 * - Bebas kerning collapse di html2canvas
 * - Identik 1:1 antara Pratinjau Modal, Cetak Browser (window.print), dan Unduh PDF
 */
const A4_DENSITY_PRESETS = [
  { fontSizePt: 11.5, lineHeight: 1.5, pMarginPx: 8, bodyMarginTopPx: 14, sigMarginTopPx: 22, sigSpaceMm: 18, label: 'Normal (11.5pt)' },
  { fontSizePt: 11, lineHeight: 1.42, pMarginPx: 6, bodyMarginTopPx: 12, sigMarginTopPx: 18, sigSpaceMm: 16, label: 'Rapi (11pt)' },
  { fontSizePt: 10.5, lineHeight: 1.36, pMarginPx: 5, bodyMarginTopPx: 10, sigMarginTopPx: 14, sigSpaceMm: 14, label: 'Padat (10.5pt)' },
  { fontSizePt: 10, lineHeight: 1.3, pMarginPx: 4, bodyMarginTopPx: 8, sigMarginTopPx: 10, sigSpaceMm: 12, label: 'Kompak (10pt)' },
  { fontSizePt: 9.5, lineHeight: 1.24, pMarginPx: 3, bodyMarginTopPx: 6, sigMarginTopPx: 8, sigSpaceMm: 11, label: 'Sangat Kompak (9.5pt)' },
  { fontSizePt: 9, lineHeight: 1.18, pMarginPx: 2, bodyMarginTopPx: 4, sigMarginTopPx: 6, sigSpaceMm: 10, label: 'Ultra Kompak (9pt)' },
] as const;

// Tinggi maksimal area konten di dalam kertas A4 296mm (1118.7px) dikurangi padding atas 13mm (49px), bawah 9mm (34px), dan footer kompak (~28px)
const A4_MAX_CONTENT_HEIGHT_PX = 1000;

/**
 * Deteksi jenis font dominan yang dipilih pengguna pada redaksi surat (dari editor TinyMCE).
 * Jika redaksi tidak menentukan font eksplisit, gunakan standar Tata Naskah Dinas (Times New Roman).
 * Blok TTD SSOT akan otomatis menyelaraskan jenis font-nya ke hasil deteksi ini.
 */
function detectDominantFontFamily(rawHtml?: string | null): string {
  if (!rawHtml) return DEFAULT_LETTER_FONT;
  const counts = new Map<string, number>();
  const regex = /font-family\s*:\s*([^;"]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rawHtml)) !== null) {
    const family = match[1].trim().replace(/!important/gi, '').trim();
    if (!family || /inherit|initial|unset/i.test(family)) continue;
    counts.set(family, (counts.get(family) || 0) + 1);
  }
  if (counts.size === 0) return DEFAULT_LETTER_FONT;
  let topFont = DEFAULT_LETTER_FONT;
  let maxCount = 0;
  for (const [font, count] of counts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      topFont = font;
    }
  }
  return topFont;
}

/**
 * Format redaksi surat agar mematuhi Tata Naskah Dinas resmi:
 * - Jika sudah berupa HTML terstruktur (memiliki <table>), pertahankan HTML-nya dan bersihkan TTD lama jika pakai UniversalDocumentSignatures.
 * - Jika berupa plain-text / <p>+<br/> mentah dari template lama, otomatis tata ulang menjadi:
 *   Judul Centered Bold+Underline, tabel Key-Value borderless sejajar titik dua (:), paragraf justify + indentasi 32px,
 *   dan hapus blok TTD mentah di bawah agar digantikan oleh UniversalDocumentSignatures SSOT!
 */
function formatLetterBodyForUniversalPrint(raw: string | undefined, useUniversalSignatures: boolean): string {
  const input = (raw || '').trim();
  if (!input) {
    return '<p style="color:#64748b;font-style:italic;">Belum ada redaksi isi surat.</p>';
  }

  // Jika sudah HTML kaya yang memiliki tabel tata letak resmi
  if (/<table[\s>]/i.test(input)) {
    if (!useUniversalSignatures) return input;
    // Hapus blok tabel TTD bawaan jika UniversalDocumentSignatures aktif agar tidak dobel
    return input.replace(/<table[^>]*class="[^"]*surat-ttd-table[^"]*"[\s\S]*?<\/table>/gi, '').trim();
  }

  // Konversi HTML sederhana (<p>, <br/>) atau plain text ke daftar baris bersih
  const plainText = input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\r/g, '');

  const rawBlocks = plainText
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const outputParts: string[] = [];

  for (let idx = 0; idx < rawBlocks.length; idx++) {
    const block = rawBlocks[idx];
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    // Deteksi & skip blok TTD mentah di bagian akhir saat UniversalDocumentSignatures aktif
    if (useUniversalSignatures && idx >= rawBlocks.length - 3) {
      const joined = lines.join(' ');
      const isRawSignatureBlock =
        /(Penerima Kuasa|Pemberi Kuasa|Kepala\s+SMK|Kepala\s+SMA|Kepala\s+Sekolah)/i.test(joined) &&
        lines.length <= 6 &&
        !/(Yang bertanda tangan|memberikan kuasa|Demikian surat)/i.test(joined);
      const isTrailingOnlyDate =
        lines.length === 1 &&
        /^\d{1,2}\s+(Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+\d{4}$/i.test(lines[0]);
      const isTrailingParenthesisName =
        lines.length <= 2 &&
        (/^\(.*\)\s*\(.*\)$/.test(lines[0]) || /^NIK\.\s*.*NIP\./i.test(lines[0]));

      if (isRawSignatureBlock || isTrailingOnlyDate || isTrailingParenthesisName) {
        continue;
      }
    }

    // 1. Deteksi Judul Surat Resmi di blok pertama (SURAT KUASA..., SURAT EDARAN, KEPUTUSAN KEPALA...)
    if (
      idx === 0 &&
      /^(SURAT\s+(KUASA|EDARAN|TUGAS|PERNYATAAN|KETERANGAN|PERINTAH|UNDANGAN)|KEPUTUSAN\s+KEPALA)/i.test(lines[0])
    ) {
      const titleLine = escapeHtml(lines[0]);
      const subLines = lines.slice(1).map((l) => `<div style="font-size:11.5pt;margin-top:2px;">${escapeHtml(l)}</div>`).join('');
      outputParts.push(
        `<div style="text-align:center;margin:6px 0 20px 0;">
          <div style="font-size:13pt;font-weight:700;text-decoration:underline;letter-spacing:0.4px;">${titleLine}</div>
          ${subLines}
        </div>`
      );
      continue;
    }

    // 2. Pisahkan baris narasi pembuka + baris Key : Value di dalam satu blok
    const flushKvRows = (kvRows: Array<{ label: string; value: string }>) => {
      if (kvRows.length === 0) return;
      const rowsHtml = kvRows
        .map(({ label, value }) => {
          const isImportant = /^(Nama|Nama Lengkap|Nama Domain|Perihal)$/i.test(label);
          const valHtml = isImportant ? `<strong>${escapeHtml(value)}</strong>` : escapeHtml(value);
          return `<tr>
            <td style="width:155px;border:none;padding:2px 0;vertical-align:top;">${escapeHtml(label)}</td>
            <td style="width:14px;border:none;padding:2px 0;vertical-align:top;">:</td>
            <td style="border:none;padding:2px 0;vertical-align:top;">${valHtml}</td>
          </tr>`;
        })
        .join('');
      outputParts.push(
        `<table class="surat-kv-table" data-borderless="true" style="width:100%;border-collapse:collapse;border:none;margin:4px 0 12px 24px;">${rowsHtml}</table>`
      );
    };

    const kvBuffer: Array<{ label: string; value: string }> = [];
    const textBuffer: string[] = [];

    const flushText = () => {
      if (textBuffer.length === 0) return;
      const combined = textBuffer.join(' ');
      const shouldIndent =
        combined.length > 65 &&
        !/^(Kepada Yth\.|Dengan hormat|Assalamu|Yang bertanda tangan|Hormat kami)/i.test(combined);
      const isAddressBlock = /^(Kepada Yth\.|di Tempat)/i.test(textBuffer[0]);
      if (isAddressBlock) {
        outputParts.push(
          `<p style="margin:0 0 12px 0;line-height:1.5;">${textBuffer.map((l) => escapeHtml(l)).join('<br/>')}</p>`
        );
      } else {
        outputParts.push(
          `<p style="margin:0 0 10px 0;text-align:justify;line-height:1.55;${shouldIndent ? 'text-indent:32px;' : ''}">${formatNarrativeText(combined)}</p>`
        );
      }
      textBuffer.length = 0;
    };

    for (const line of lines) {
      const kvMatch = line.match(/^([A-Za-z0-9\s./()-]{2,28})\s*:\s*(.+)$/);
      if (kvMatch && !/^(http|https)/i.test(kvMatch[1].trim())) {
        flushText();
        kvBuffer.push({ label: kvMatch[1].trim(), value: kvMatch[2].trim() });
      } else {
        flushKvRows(kvBuffer);
        kvBuffer.length = 0;
        textBuffer.push(line);
      }
    }
    flushKvRows(kvBuffer);
    flushText();
  }

  return outputParts.join('\n');
}

export const SuratKeluarPrintModal: React.FC<SuratKeluarPrintModalProps> = ({
  isOpen,
  onClose,
  document: docData,
  onEdit,
}) => {
  const [showLogoDaerah, setShowLogoDaerah] = useState(true);
  const [showLogoSekolah, setShowLogoSekolah] = useState(true);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [fitOnePage, setFitOnePage] = useState(true);
  const [densityIndex, setDensityIndex] = useState(0);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const isSuratKuasa = useMemo(() => {
    const text = `${docData?.judul || ''} ${docData?.isi_ringkas || ''}`;
    return /surat\s+kuasa|penerima\s+kuasa/i.test(text);
  }, [docData?.judul, docData?.isi_ringkas]);

  const [signatureMode, setSignatureMode] = useState<SignatureMode>('single_kepsek');

  useEffect(() => {
    if (isOpen) {
      setSignatureMode(isSuratKuasa ? 'dual_kuasa' : 'single_kepsek');
      setDensityIndex(0);
    }
  }, [isOpen, isSuratKuasa]);

  const signers = useDocumentSigners({
    customDate: docData?.tanggal_surat,
  });

  const receiverSigner: SignerPerson = useMemo(() => {
    const g = docData?.guru as unknown as Record<string, unknown> | null | undefined;
    if (g && g.nama_guru) {
      const nik = String(g.nik || '').trim();
      const nip = String(g.nip || '').trim();
      return {
        roleTitle: String(g.jabatan || g.jenis_ptk || '').trim(),
        personName: String(g.nama_guru),
        nip: nik ? `NIK. ${nik}` : nip || undefined,
        isAssigned: true,
      };
    }
    const extracted = extractReceiverFromBody(docData?.isi_ringkas || '');
    return {
      roleTitle: extracted.role || '',
      personName: extracted.name || '................................',
      nip: extracted.nik ? `NIK. ${extracted.nik}` : undefined,
      isAssigned: Boolean(extracted.name),
    };
  }, [docData?.guru, docData?.isi_ringkas]);

  const useUniversalSignatures = signatureMode !== 'manual';

  const activeFontFamily = useMemo(
    () => detectDominantFontFamily(docData?.isi_ringkas),
    [docData?.isi_ringkas]
  );

  const safeBodyHtml = useMemo(() => {
    let raw = docData?.isi_ringkas || '';
    const finalNomor = (docData?.nomor_surat || '').trim();
    if (finalNomor && raw) {
      raw = raw.replace(/\{\{\s*nomor_surat\s*\}\}|\[Nomor\s+Surat\]/gi, finalNomor);
    }
    const formatted = formatLetterBodyForUniversalPrint(raw, useUniversalSignatures);
    // Security Hardening: XSS sanitization sebelum dangerouslySetInnerHTML
    return formatted
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
      .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '');
  }, [docData?.isi_ringkas, docData?.nomor_surat, useUniversalSignatures]);

  const activeDensity = fitOnePage ? A4_DENSITY_PRESETS[densityIndex] : A4_DENSITY_PRESETS[0];

  // Reset kepadatan ke Normal (0) setiap kali konten / mode TTD / toggle 1-halaman berubah
  useEffect(() => {
    setDensityIndex(0);
  }, [safeBodyHtml, signatureMode, fitOnePage, showLogoDaerah, showLogoSekolah]);

  // Auto-Fit 1 Halaman A4: ukur tinggi riil konten; jika melebihi batas 1 halaman A4,
  // turunkan kepadatan tipografi secara bertahap hingga pas 1 halaman (identik di Preview, Print, & PDF).
  useLayoutEffect(() => {
    if (!isOpen || !fitOnePage) return;
    const el = contentRef.current;
    if (!el) return;

    const checkOverflow = () => {
      const currentHeight = el.scrollHeight;
      if (currentHeight > A4_MAX_CONTENT_HEIGHT_PX && densityIndex < A4_DENSITY_PRESETS.length - 1) {
        setDensityIndex((prev) => Math.min(prev + 1, A4_DENSITY_PRESETS.length - 1));
      }
    };

    checkOverflow();
    const timer = window.setTimeout(checkOverflow, 120);
    return () => window.clearTimeout(timer);
  }, [isOpen, fitOnePage, densityIndex, safeBodyHtml, signatureMode, showLogoDaerah, showLogoSekolah]);

  const buildPdfBlob = useCallback(async (): Promise<Blob | null> => {
    const deskCanvas = document.getElementById('print-desk-canvas-area');
    const prevZoom = deskCanvas ? deskCanvas.style.zoom : '';

    try {
      // LANGKAH 2: Matikan zoom DOM riil & paksa reflow sinkron
      if (deskCanvas) {
        deskCanvas.style.zoom = '1';
        deskCanvas.style.transform = 'none';
        void deskCanvas.offsetHeight;
      }

      // LANGKAH 3: Tunggu rasterisasi font & jeda settle repaint tick 120ms
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      await new Promise((resolve) => setTimeout(resolve, 120));

      const sheetElements = document.querySelectorAll<HTMLElement>('.print-sheet');
      if (!sheetElements || sheetElements.length === 0) {
        return null;
      }

      const html2canvas = (await import('html2canvas-pro')).default;
      const { jsPDF } = await import('jspdf');

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pdfWidth = 210;

      for (let i = 0; i < sheetElements.length; i++) {
        if (i > 0) {
          pdf.addPage('a4', 'portrait');
        }

        const sheetElement = sheetElements[i];

        // LANGKAH 4: Render canvas dengan onclone sanitizer (Anti-Kerning Collapse)
        const canvas = await html2canvas(sheetElement, {
          scale: 2.0,
          useCORS: true,
          allowTaint: true,
          backgroundColor: '#ffffff',
          logging: false,
          onclone: (clonedDoc) => {
            const clonedDesk = clonedDoc.getElementById('print-desk-canvas-area');
            if (clonedDesk) {
              clonedDesk.style.zoom = '1';
              clonedDesk.style.transform = 'none';
            }
            const clonedSheets = clonedDoc.querySelectorAll<HTMLElement>('.print-sheet');
            clonedSheets.forEach((s) => {
              s.style.zoom = '1';
              s.style.transform = 'none';
              s.style.letterSpacing = 'normal';
              s.style.fontVariantLigatures = 'none';
              s.style.border = 'none';
              s.style.boxShadow = 'none';
              s.style.outline = 'none';
            });
          },
        });

        // LANGKAH 5: Preservasi Rasio Aspek (Anti-Gepeng & Anti-Bloat, True WYSIWYG 1 Halaman)
        const imgData = canvas.toDataURL('image/jpeg', 0.88);
        const pdfHeight = 297;
        const canvasRatio = canvas.height / canvas.width;
        const imgHeight = pdfWidth * canvasRatio;

        if (fitOnePage || imgHeight <= pdfHeight + 1) {
          const finalHeight = Math.min(imgHeight, pdfHeight);
          pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, finalHeight, undefined, 'FAST');
        } else {
          let heightLeft = imgHeight;
          let position = 0;
          pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight, undefined, 'FAST');
          heightLeft -= pdfHeight;

          while (heightLeft > 0) {
            position -= pdfHeight;
            pdf.addPage('a4', 'portrait');
            pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeight, undefined, 'FAST');
            heightLeft -= pdfHeight;
          }
        }
      }

      return pdf.output('blob');
    } finally {
      if (deskCanvas) {
        deskCanvas.style.zoom = prevZoom;
      }
    }
  }, [fitOnePage]);

  const handleDownloadPdf = useCallback(async () => {
    if (!docData || isExportingPdf) return;
    setIsExportingPdf(true);
    toast.loading('Menyiapkan dokumen PDF True WYSIWYG...', { id: 'surat-keluar-pdf' });

    try {
      const blob = await buildPdfBlob();
      if (!blob) {
        toast.error('Lembar dokumen tidak ditemukan', { id: 'surat-keluar-pdf' });
        return;
      }

      const safeTitle = (docData.judul || docData.nomor_surat || 'Surat_Keluar')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 60);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeTitle}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success('Dokumen PDF berhasil diunduh!', { id: 'surat-keluar-pdf' });
    } catch (err) {
      console.error('[SuratKeluarPrintModal] PDF export failed:', err);
      toast.error('Gagal mengekspor PDF surat keluar', { id: 'surat-keluar-pdf' });
    } finally {
      setIsExportingPdf(false);
    }
  }, [docData, isExportingPdf, buildPdfBlob]);

  if (!isOpen || !docData) return null;

  const docTitle = docData.judul || 'Surat Keluar Resmi';
  const docSubtitle = [
    docData.nomor_surat ? `No: ${docData.nomor_surat}` : null,
    docData.tujuan_surat ? `Tujuan: ${docData.tujuan_surat}` : null,
  ]
    .filter(Boolean)
    .join(' • ');

  return (
    <UniversalDocumentModal
      isOpen={isOpen}
      onClose={onClose}
      title={docTitle}
      subtitle={docSubtitle || 'Pratinjau Cetak Surat Keluar Resmi (Universal Document Printing)'}
      size="5xl"
      orientation="portrait"
      allowLogoToggles={true}
      showLogoDaerah={showLogoDaerah}
      showLogoSekolah={showLogoSekolah}
      onToggleLogoDaerah={() => setShowLogoDaerah((prev) => !prev)}
      onToggleLogoSekolah={() => setShowLogoSekolah((prev) => !prev)}
      onDownloadPdf={handleDownloadPdf}
      downloadPdfText={isExportingPdf ? 'Memproses PDF...' : 'Unduh PDF'}
      allowSendWa={true}
      onGenerateWaPdf={async () => {
        const blob = await buildPdfBlob();
        if (!blob) throw new Error('Gagal menyiapkan PDF');
        return blob;
      }}
      defaultWaFilename={`${(docData.judul || 'Surat_Keluar').replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`}
      defaultWaCaption={`Yth. ${docData.tujuan_surat || 'Penerima'}, berikut kami sampaikan dokumen resmi *${docTitle}*${docData.nomor_surat ? ` (No: ${docData.nomor_surat})` : ''}.`}
      subHeader={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-500 flex items-center gap-1">
              <PenTool className="w-3.5 h-3.5 text-emerald-600" />
              Blok TTD (Universal SSOT):
            </span>
            {(
              [
                { id: 'dual_kuasa', label: '2 Pihak (Penerima & Pemberi Kuasa)' },
                { id: 'single_kepsek', label: '1 Pihak (Kepala Sekolah)' },
                { id: 'manual', label: 'Manual di Redaksi' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSignatureMode(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  signatureMode === opt.id
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setFitOnePage((prev) => !prev)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1.5 transition cursor-pointer ${
              fitOnePage
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
            }`}
            title="Otomatis menyesuaikan kepadatan tipografi agar surat pas 1 halaman A4 baik di Pratinjau, Cetak Browser, maupun PDF"
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            {fitOnePage ? `Pas 1 Halaman A4 • ${activeDensity.label}` : 'Mode Multi-Halaman Bebas'}
          </button>
        </div>
      }
      extraActions={
        onEdit ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onEdit}
            className="gap-1.5 text-xs font-semibold"
          >
            <Edit2 className="w-3.5 h-3.5" />
            Edit Redaksi
          </Button>
        ) : undefined
      }
    >
      <PrintDocumentSheet
        orientation="portrait"
        pageNumber={1}
        totalPages={1}
        compactFooter={true}
        footerText={docData.nomor_surat ? `Dokumen Resmi • ${docData.nomor_surat}` : 'Dokumen Resmi Sekolah'}
        className={`surat-keluar-print-sheet ${fitOnePage ? 'surat-keluar-single-page' : ''}`}
        style={{
          width: '210mm',
          minWidth: '210mm',
          maxWidth: '210mm',
          minHeight: '296mm',
          height: fitOnePage ? '296mm' : undefined,
          maxHeight: fitOnePage ? '296mm' : undefined,
          overflow: fitOnePage ? 'hidden' : undefined,
          padding: '13mm 18mm 9mm 18mm',
        }}
      >
        <div ref={contentRef} className="surat-keluar-content-root">
          {/* 1. Kop Surat Resmi Bawaan Universal Document Printing */}
          <PrintHeader
            variant="portrait"
            showLogoDaerah={showLogoDaerah}
            showLogoSekolah={showLogoSekolah}
          />

          {/* 2. Redaksi Isi Surat (Tata Naskah Dinas Resmi) */}
          <div
            className="text-slate-900 surat-keluar-body-content"
            style={{
              marginTop: `${activeDensity.bodyMarginTopPx}px`,
              fontFamily: activeFontFamily,
              fontSize: `${activeDensity.fontSizePt}pt`,
              lineHeight: activeDensity.lineHeight,
              letterSpacing: 'normal',
            }}
            dangerouslySetInnerHTML={{ __html: safeBodyHtml }}
          />

          {/* 3. Blok Tanda Tangan Resmi SSOT — otomatis selaras mengikuti jenis font & kepadatan redaksi */}
          <div
            className="surat-keluar-signatures-wrap"
            style={{
              fontFamily: activeFontFamily,
              marginTop: `${activeDensity.sigMarginTopPx}px`,
            }}
          >
            {signatureMode === 'dual_kuasa' && (
              <UniversalDocumentSignatures
                layout="dual_custom"
                customDate={docData.tanggal_surat}
                showTitimangsa={true}
                spacingHeightMm={activeDensity.sigSpaceMm}
                className="mt-0"
                fontFamilyClass="[font-family:inherit]"
                signerLeft={receiverSigner}
                signerRight={signers.kepsek}
                overrideSignerLeft={{
                  headerPrefix: 'Penerima Kuasa,',
                }}
                overrideSignerRight={{
                  headerPrefix: 'Pemberi Kuasa,',
                }}
              />
            )}

            {signatureMode === 'single_kepsek' && (
              <UniversalDocumentSignatures
                layout="single_kepsek"
                customDate={docData.tanggal_surat}
                showTitimangsa={true}
                spacingHeightMm={activeDensity.sigSpaceMm}
                className="mt-0"
                fontFamilyClass="[font-family:inherit]"
              />
            )}
          </div>
        </div>

        <style>{`
          .surat-keluar-print-sheet {
            padding: 13mm 18mm 9mm 18mm !important;
            box-sizing: border-box !important;
          }
          .surat-keluar-body-content {
            font-family: ${activeFontFamily};
          }
          .surat-keluar-body-content p,
          .surat-keluar-body-content div,
          .surat-keluar-body-content span,
          .surat-keluar-body-content strong,
          .surat-keluar-body-content b,
          .surat-keluar-body-content u,
          .surat-keluar-body-content em,
          .surat-keluar-body-content i,
          .surat-keluar-body-content h1,
          .surat-keluar-body-content h2,
          .surat-keluar-body-content h3,
          .surat-keluar-body-content h4,
          .surat-keluar-body-content h5,
          .surat-keluar-body-content h6,
          .surat-keluar-body-content table,
          .surat-keluar-body-content thead,
          .surat-keluar-body-content tbody,
          .surat-keluar-body-content tfoot,
          .surat-keluar-body-content tr,
          .surat-keluar-body-content td,
          .surat-keluar-body-content th,
          .surat-keluar-body-content ul,
          .surat-keluar-body-content ol,
          .surat-keluar-body-content li {
            font-family: inherit;
          }
          .surat-keluar-signatures-wrap,
          .surat-keluar-signatures-wrap * {
            font-family: ${activeFontFamily} !important;
          }
          .surat-keluar-body-content,
          .surat-keluar-body-content p,
          .surat-keluar-body-content div,
          .surat-keluar-body-content td,
          .surat-keluar-body-content th,
          .surat-keluar-body-content li {
            font-size: ${activeDensity.fontSizePt}pt !important;
            line-height: ${activeDensity.lineHeight} !important;
            color: #0f172a;
          }
          .surat-keluar-signatures-wrap,
          .surat-keluar-signatures-wrap p,
          .surat-keluar-signatures-wrap div,
          .surat-keluar-signatures-wrap span {
            font-size: ${activeDensity.fontSizePt}pt !important;
            line-height: ${Math.max(1.2, activeDensity.lineHeight - 0.1)} !important;
            color: #0f172a;
          }
          .surat-keluar-body-content p {
            margin: 0 0 ${activeDensity.pMarginPx}px 0 !important;
          }
          .surat-keluar-body-content table {
            width: 100%;
            border-collapse: collapse;
            margin: 4px 0 ${activeDensity.pMarginPx}px 0 !important;
          }
          .surat-keluar-body-content table:not(.surat-kv-table):not(.surat-ttd-table):not([data-borderless="true"]) th,
          .surat-keluar-body-content table:not(.surat-kv-table):not(.surat-ttd-table):not([data-borderless="true"]) td {
            border: 1px solid #334155;
            padding: 4px 8px;
            vertical-align: top;
          }
          .surat-keluar-body-content table.surat-kv-table,
          .surat-keluar-body-content table.surat-kv-table td,
          .surat-keluar-body-content table.surat-ttd-table,
          .surat-keluar-body-content table.surat-ttd-table td,
          .surat-keluar-body-content table[data-borderless="true"],
          .surat-keluar-body-content table[data-borderless="true"] td {
            border: none !important;
            vertical-align: top;
          }
          .surat-keluar-body-content ul,
          .surat-keluar-body-content ol {
            padding-left: 24px;
            margin: 4px 0 ${activeDensity.pMarginPx}px 0 !important;
          }
          .surat-keluar-body-content li {
            margin-bottom: 2px;
          }
          @media print {
            @page {
              size: A4 portrait;
              margin: 0mm !important;
            }
            .surat-keluar-print-sheet {
              width: 210mm !important;
              min-width: 210mm !important;
              max-width: 210mm !important;
              padding: 13mm 18mm 9mm 18mm !important;
              margin: 0 !important;
              box-sizing: border-box !important;
            }
            .surat-keluar-print-sheet.surat-keluar-single-page {
              height: 296mm !important;
              min-height: 296mm !important;
              max-height: 296mm !important;
              overflow: hidden !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
              page-break-after: auto !important;
              break-after: auto !important;
            }
          }
        `}</style>
      </PrintDocumentSheet>
    </UniversalDocumentModal>
  );
};
