import React from 'react';
import { createRoot } from 'react-dom/client';
import html2canvas from 'html2canvas-pro';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { PrintableCard } from './PrintableCard';
import { CardBackPrint } from './CardBackPrint';
import type { StudentCardConfig } from './types';

export type CardImageFormat = 'png' | 'jpeg';

export interface ExportProgress {
    current: number;
    total: number;
    label: string;
}

const sanitizeFilename = (raw: string): string =>
    (raw || 'siswa')
        .replace(/[<>:"/\\|?*]+/g, '')
        .replace(/\s+/g, '_')
        .slice(0, 60);

const waitForImagesAndQr = async (container: HTMLElement): Promise<void> => {
    // Beri jeda singkat agar useEffect QRCode.toDataURL selesai me-render <img>
    await new Promise((r) => setTimeout(r, 220));
    const imgs = Array.from(container.querySelectorAll('img'));
    await Promise.all(
        imgs.map((img) => {
            if (img.complete && img.naturalWidth > 0) return Promise.resolve();
            return new Promise<void>((resolve) => {
                const timer = setTimeout(resolve, 2500);
                img.onload = () => { clearTimeout(timer); resolve(); };
                img.onerror = () => { clearTimeout(timer); resolve(); };
            });
        })
    );
};

const renderElementToBlob = async (
    element: HTMLElement,
    format: CardImageFormat
): Promise<Blob> => {
    const canvas = await html2canvas(element, {
        scale: 4,
        useCORS: true,
        allowTaint: true,
        backgroundColor: format === 'jpeg' ? '#ffffff' : null,
        logging: false,
    });
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('Gagal mengonversi canvas ke gambar'))),
            mime,
            format === 'jpeg' ? 0.96 : undefined
        );
    });
};

const captureReactNode = async (
    node: React.ReactElement,
    format: CardImageFormat,
    widthMM: number,
    heightMM: number
): Promise<Blob> => {
    const host = document.createElement('div');
    host.style.position = 'fixed';
    host.style.left = '-99999px';
    host.style.top = '0';
    host.style.width = `${widthMM}mm`;
    host.style.height = `${heightMM}mm`;
    host.style.backgroundColor = '#ffffff';
    host.style.pointerEvents = 'none';
    host.style.zIndex = '-1';
    document.body.appendChild(host);

    const root = createRoot(host);
    try {
        root.render(node);
        await waitForImagesAndQr(host);
        const targetEl = (host.firstElementChild as HTMLElement) || host;
        return await renderElementToBlob(targetEl, format);
    } finally {
        root.unmount();
        host.remove();
    }
};

export async function exportStudentCardsAsImages({
    students,
    config,
    sekolah,
    format,
    onProgress,
}: {
    students: any[];
    config: StudentCardConfig;
    sekolah: any;
    format: CardImageFormat;
    onProgress?: (p: ExportProgress) => void;
}): Promise<void> {
    if (!students || students.length === 0) return;

    const isVertical = config.template === 'vertical';
    const baseW = config.card_width || 85.6;
    const baseH = config.card_height || 54;
    const widthMM = isVertical ? baseH : baseW;
    const heightMM = isVertical ? baseW : baseH;
    const ext = format === 'jpeg' ? 'jpg' : 'png';
    const includeBack = Boolean(config.show_back_side);
    const totalSteps = students.length + (includeBack ? 1 : 0);

    // Jika hanya 1 siswa dan tanpa sisi belakang, langsung download file gambar tunggal
    if (students.length === 1 && !includeBack) {
        const s = students[0];
        const nama = s.nama_siswa || s.nama_guru || s.nama || 'kartu';
        const kode = s.nis || s.nip || s.nisn || s.id || '001';
        onProgress?.({ current: 1, total: 1, label: `Merender ${nama}...` });
        const blob = await captureReactNode(
            React.createElement(PrintableCard, { student: s, config, sekolah }),
            format,
            widthMM,
            heightMM
        );
        saveAs(blob, `${sanitizeFilename(kode)}_${sanitizeFilename(nama)}.${ext}`);
        return;
    }

    const zip = new JSZip();

    for (let i = 0; i < students.length; i++) {
        const s = students[i];
        const nama = s.nama_siswa || s.nama_guru || s.nama || `Kartu_${i + 1}`;
        const kode = s.nis || s.nip || s.nisn || `${i + 1}`;
        const kelasRaw = s.Kelas?.nama_kelas || s.kelas?.nama_kelas || s.kelas?.nama || '';
        onProgress?.({ current: i + 1, total: totalSteps, label: `Merender (${i + 1}/${students.length}): ${nama}` });

        const blob = await captureReactNode(
            React.createElement(PrintableCard, { student: s, config, sekolah }),
            format,
            widthMM,
            heightMM
        );

        const fileName = `${sanitizeFilename(kode)}_${sanitizeFilename(nama)}.${ext}`;
        if (kelasRaw) {
            zip.folder(sanitizeFilename(kelasRaw))?.file(fileName, blob);
        } else {
            zip.file(fileName, blob);
        }
    }

    if (includeBack) {
        onProgress?.({ current: totalSteps, total: totalSteps, label: 'Merender Sisi Belakang Kartu...' });
        const backBlob = await captureReactNode(
            React.createElement(CardBackPrint, { config }),
            format,
            widthMM,
            heightMM
        );
        zip.file(`00_Sisi_Belakang.${ext}`, backBlob);
    }

    onProgress?.({ current: totalSteps, total: totalSteps, label: 'Mengemas file ZIP...' });
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const dateTag = new Date().toISOString().slice(0, 10);
    saveAs(zipBlob, `Kartu_Absenta_${ext.toUpperCase()}_${students.length}_Kartu_${dateTag}.zip`);
}
