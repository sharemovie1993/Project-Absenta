import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  UniversalDocumentModal,
  PrintDocumentSheet,
  PrintHeader,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import { ScoreRow } from './types';
import { capturePrintSheetsToPdfBlob } from '@/utils/print/capturePrintSheetsToPdf';
import { useDocumentSigners } from '@/hooks/useDocumentSigners';
import { useJurusanOptions } from '@/hooks/useJurusanOptions';
import { useGuruOptions } from '@/hooks/useGuruOptions';
import { useQuery } from '@tanstack/react-query';
import { getStrukturTree, getStrukturList } from '@/api/academic/strukturOrganisasi.api';
import { Button, Input, Label, DigitalSignaturePadModal, DigitalSignatureField } from '@/components/ui';
import Modal from '@/components/ui/Modal';
import { toast } from 'sonner';
import {
  Check,
  AlertCircle,
  FileText,
  UserCheck,
  Award,
  PenTool,
  RotateCcw,
  Download,
  Settings,
  Printer,
  Calendar,
  Clock,
  MapPin,
} from 'lucide-react';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';

export interface PklSidangCetakModalProps {
  isOpen: boolean;
  onClose: () => void;
  scores: ScoreRow[];
  jurusanId?: string;
  jurusanNama?: string;
  selectedTpNama?: string;
  selectedSemesterNama?: string;
  activePengujiNama?: string;
  isKaprog?: boolean;
  initialDocType?: 'BERITA_ACARA' | 'PENGUJI' | 'JURUSAN' | 'DAFTAR_HADIR' | 'REKAP_PENGUJI' | 'REKAP_JURUSAN';
}

export type PklDocType = 'BERITA_ACARA' | 'REKAP_PENGUJI' | 'REKAP_JURUSAN' | 'DAFTAR_HADIR';

interface PaginatedSheet<T> {
  pageNumber: number;
  totalPages: number;
  pageItems: T[];
  isFirstPage: boolean;
  isLastPage: boolean;
  startIndex: number;
}

function getPaginatedSheets<T>(
  items: T[],
  isPortrait: boolean,
  isDaftarHadir: boolean,
  isLampiran: boolean = false
): PaginatedSheet<T>[] {
  const total = items.length;
  if (total === 0) {
    return [
      {
        pageNumber: 1,
        totalPages: 1,
        pageItems: [],
        isFirstPage: true,
        isLastPage: true,
        startIndex: 0,
      },
    ];
  }

  // Batas baris untuk dokumen 1 halaman tunggal:
  // - Lembar Lampiran Berita Acara: tanpa Kop Surat besar dan hanya 1 TTD Penguji di kanan bawah,
  //   mampu menampung hingga 28 siswa dalam 1 halaman tunggal yang sangat rapi dan proporsional.
  // - Daftar Hadir & Rekap: memiliki Kop Surat sekolah + TTD 2-Tier Kaprog/Penguji/Kepsek.
  const singlePageMax = isLampiran
    ? 28
    : isPortrait
    ? (isDaftarHadir ? 12 : 15)
    : (isDaftarHadir ? 7 : 9);

  if (total <= singlePageMax) {
    return [
      {
        pageNumber: 1,
        totalPages: 1,
        pageItems: items,
        isFirstPage: true,
        isLastPage: true,
        startIndex: 0,
      },
    ];
  }

  // Kapasitas dokumen multi-halaman
  const p1Max = isLampiran
    ? 30
    : isPortrait
    ? (isDaftarHadir ? 16 : 20)
    : (isDaftarHadir ? 9 : 12);

  const midMax = isLampiran
    ? 34
    : isPortrait
    ? (isDaftarHadir ? 22 : 26)
    : (isDaftarHadir ? 12 : 16);

  const lastMax = isLampiran
    ? 24
    : isPortrait
    ? (isDaftarHadir ? 12 : 15)
    : (isDaftarHadir ? 6 : 8);

  // Jika cukup dalam 2 halaman
  if (total <= p1Max + lastMax) {
    const p1Count = Math.min(p1Max, Math.ceil(total / 2));
    return [
      {
        pageNumber: 1,
        totalPages: 2,
        pageItems: items.slice(0, p1Count),
        isFirstPage: true,
        isLastPage: false,
        startIndex: 0,
      },
      {
        pageNumber: 2,
        totalPages: 2,
        pageItems: items.slice(p1Count),
        isFirstPage: false,
        isLastPage: true,
        startIndex: p1Count,
      },
    ];
  }

  // Jika 3 halaman atau lebih
  const pages: { pageItems: T[]; startIndex: number }[] = [];
  let offset = 0;

  pages.push({
    pageItems: items.slice(0, p1Max),
    startIndex: 0,
  });
  offset = p1Max;

  while (items.length - offset > lastMax) {
    const remaining = items.length - offset;
    if (remaining <= midMax + lastMax) {
      const takeMid = Math.min(midMax, Math.ceil(remaining / 2));
      pages.push({
        pageItems: items.slice(offset, offset + takeMid),
        startIndex: offset,
      });
      offset += takeMid;
      break;
    } else {
      pages.push({
        pageItems: items.slice(offset, offset + midMax),
        startIndex: offset,
      });
      offset += midMax;
    }
  }

  if (offset < items.length) {
    pages.push({
      pageItems: items.slice(offset),
      startIndex: offset,
    });
  }

  const totalPages = pages.length;
  return pages.map((p, idx) => ({
    pageNumber: idx + 1,
    totalPages,
    pageItems: p.pageItems,
    isFirstPage: idx === 0,
    isLastPage: idx === totalPages - 1,
    startIndex: p.startIndex,
  }));
}

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function parseSafeDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    const dt = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    return isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(s);
  return isNaN(dt.getTime()) ? null : dt;
}

function toLocalDateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatHariTanggalIndo(d: Date): string {
  return `${DAYS_ID[d.getDay()]}, ${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

function formatTanggalOnlyIndo(d: Date): string {
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

export const PklSidangCetakModal: React.FC<PklSidangCetakModalProps> = ({
  isOpen,
  onClose,
  scores,
  jurusanId: propJurusanId,
  jurusanNama: propJurusanNama,
  selectedTpNama = '',
  selectedSemesterNama = '',
  activePengujiNama = '',
  isKaprog = false,
  initialDocType,
}) => {
  const { tenantInfo, rawSekolah } = usePrintHeaderData();
  const { rawList: allJurusanListRaw } = useJurusanOptions();
  const allJurusanList = useMemo(() => allJurusanListRaw || [], [allJurusanListRaw]);
  const { rawList: rawGuruList } = useGuruOptions({ jenisPtk: 'ALL', onlyActive: false });
  const guruList = useMemo(() => rawGuruList || [], [rawGuruList]);
  const printSheetRef = useRef<HTMLDivElement>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Sanitasi label TP dan Semester (hapus emoji bintang aktif ⭐/★/* agar dokumen resmi bersih)
  const cleanTpNama = useMemo(() => {
    return (selectedTpNama || '').replace(/[⭐★*✨]/g, '').trim();
  }, [selectedTpNama]);

  const cleanSemesterNama = useMemo(() => {
    return (selectedSemesterNama || '').replace(/[⭐★*✨]/g, '').trim();
  }, [selectedSemesterNama]);

  // Mode Dokumen: 'BERITA_ACARA' (Format Resmi A4 Portrait) | 'REKAP_PENGUJI' | 'REKAP_JURUSAN' | 'DAFTAR_HADIR'
  const [docType, setDocType] = useState<PklDocType>(() => {
    if (initialDocType === 'DAFTAR_HADIR') return 'DAFTAR_HADIR';
    if (initialDocType === 'JURUSAN' || initialDocType === 'REKAP_JURUSAN') return 'REKAP_JURUSAN';
    if (initialDocType === 'PENGUJI' || initialDocType === 'REKAP_PENGUJI') return 'REKAP_PENGUJI';
    return 'BERITA_ACARA';
  });

  // Orientasi halaman dokumen: default selalu 'portrait' (vertical) untuk seluruh dokumen resmi (Daftar Hadir, Rekapitulasi, Berita Acara)
  const [pageOrientation, setPageOrientation] = useState<'portrait' | 'landscape'>('portrait');

  // Sinkronisasi jika initialDocType berubah dari luar
  useEffect(() => {
    if (initialDocType) {
      if (initialDocType === 'DAFTAR_HADIR') setDocType('DAFTAR_HADIR');
      else if (initialDocType === 'JURUSAN' || initialDocType === 'REKAP_JURUSAN') setDocType('REKAP_JURUSAN');
      else if (initialDocType === 'PENGUJI' || initialDocType === 'REKAP_PENGUJI') setDocType('REKAP_PENGUJI');
      else setDocType('BERITA_ACARA');
    }
    // Selalu pastikan orientasi default adalah portrait (vertical)
    setPageOrientation('portrait');
  }, [initialDocType]);

  // =========================================================================
  // 1. RESOLUSI PROGRAM KEAHLIAN YANG AKURAT (SSOT)
  // =========================================================================
  const availableJurusanList = useMemo(() => {
    const map = new Map<string, { id: string; nama: string; singkatan: string }>();

    scores.forEach((s) => {
      let jId = s.jurusan_id;
      let jNama = s.nama_jurusan;
      let jSingkatan = s.singkatan_jurusan;

      // 1. Cocokkan dari allJurusanList via ID
      if (jId && !jNama) {
        const found = (allJurusanList || []).find((j) => j.id === jId);
        if (found) {
          jNama = found.nama || (found as any).nama_jurusan;
          jSingkatan = found.singkatan || (found as any).kode;
        }
      }

      // 2. Deteksi cerdas dari nama kelas siswa (contoh "XII AK 1" -> "AK")
      if (!jNama && s.nama_kelas) {
        const parts = s.nama_kelas.trim().split(/[\s-]+/);
        const codeCandidate = parts.length >= 2 ? parts[1].toUpperCase() : '';
        if (codeCandidate) {
          const found = (allJurusanList || []).find((j) => {
            const sKode = (j.singkatan || (j as any).kode || (j as any).kode_jurusan || '').toUpperCase();
            const sNama = (j.nama || (j as any).nama_jurusan || '').toUpperCase();
            return sKode === codeCandidate || sNama.includes(codeCandidate);
          });
          if (found) {
            jId = found.id;
            jNama = found.nama || (found as any).nama_jurusan;
            jSingkatan = found.singkatan || (found as any).kode;
          }
        }
      }

      if (jNama) {
        const key = jId || jNama;
        if (!map.has(key)) {
          map.set(key, {
            id: jId || key,
            nama: jNama,
            singkatan: jSingkatan || '',
          });
        }
      }
    });

    return Array.from(map.values());
  }, [scores, allJurusanList]);

  // Default filter jurusan
  const [selectedJurusanFilter, setSelectedJurusanFilter] = useState<string>(() => {
    if (propJurusanId) return propJurusanId;
    if (availableJurusanList.length === 1) return availableJurusanList[0].id;
    return 'ALL';
  });

  useEffect(() => {
    if (propJurusanId) {
      setSelectedJurusanFilter(propJurusanId);
    } else if (availableJurusanList.length === 1) {
      setSelectedJurusanFilter(availableJurusanList[0].id);
    }
  }, [availableJurusanList, propJurusanId]);

  // Program Keahlian Aktif yang Terpilih
  const activeJurusanObj = useMemo(() => {
    if (selectedJurusanFilter !== 'ALL') {
      const foundAvailable = (availableJurusanList || []).find((j) => j.id === selectedJurusanFilter);
      if (foundAvailable) return foundAvailable;
      const foundAll = (allJurusanList || []).find((j) => j.id === selectedJurusanFilter);
      if (foundAll) {
        return {
          id: foundAll.id,
          nama: foundAll.nama || (foundAll as any).nama_jurusan,
          singkatan: foundAll.singkatan || (foundAll as any).kode || '',
        };
      }
    }
    if (availableJurusanList.length === 1) {
      return availableJurusanList[0];
    }
    if (propJurusanNama && propJurusanNama !== 'Semua Program Keahlian' && propJurusanNama !== 'Kejuruan') {
      return { id: propJurusanId || '', nama: propJurusanNama, singkatan: '' };
    }
    return null;
  }, [selectedJurusanFilter, availableJurusanList, allJurusanList, propJurusanNama, propJurusanId]);

  const displayJurusanTitle = useMemo(() => {
    if (activeJurusanObj) {
      return `${activeJurusanObj.nama}${activeJurusanObj.singkatan ? ` (${activeJurusanObj.singkatan})` : ''}`.toUpperCase();
    }
    if (propJurusanNama && propJurusanNama !== 'Semua Program Keahlian') {
      return propJurusanNama.toUpperCase();
    }
    return 'SEMUA PROGRAM KEAHLIAN';
  }, [activeJurusanObj, propJurusanNama]);

  // =========================================================================
  // 2. FILTER PENGUJI & KELAS DALAM MODAL
  // =========================================================================
  const pengujiList = useMemo(() => {
    const set = new Set<string>();
    scores.forEach((s) => {
      if (s.penguji_nama) set.add(s.penguji_nama);
    });
    return Array.from(set).sort();
  }, [scores]);

  const [selectedPengujiFilter, setSelectedPengujiFilter] = useState<string>(() => {
    if (activePengujiNama && pengujiList.includes(activePengujiNama)) {
      return activePengujiNama;
    }
    return pengujiList[0] || 'ALL';
  });

  const kelasList = useMemo(() => {
    const set = new Set<string>();
    scores.forEach((s) => {
      if (s.nama_kelas) set.add(s.nama_kelas);
    });
    return Array.from(set).sort();
  }, [scores]);

  const [selectedKelasFilter, setSelectedKelasFilter] = useState<string>('ALL');

  // Filter Siswa yang tampil di dokumen cetak
  const filteredScores = useMemo(() => {
    return scores.filter((s) => {
      // Filter Jurusan jika dipilih spesifik
      if (selectedJurusanFilter !== 'ALL') {
        const matchId = s.jurusan_id === selectedJurusanFilter;
        let matchClass = false;
        if (s.nama_kelas) {
          const target = (availableJurusanList || []).find((j) => j.id === selectedJurusanFilter);
          if (target?.singkatan) {
            matchClass = s.nama_kelas.toUpperCase().includes(target.singkatan.toUpperCase());
          }
        }
        if (!matchId && !matchClass) return false;
      }
      // Filter Penguji (pada Berita Acara, Rekap Penguji, atau Daftar Hadir)
      if ((docType === 'BERITA_ACARA' || docType === 'REKAP_PENGUJI' || docType === 'DAFTAR_HADIR') && selectedPengujiFilter !== 'ALL') {
        if (s.penguji_nama !== selectedPengujiFilter) return false;
      }
      // Filter Kelas
      if (selectedKelasFilter !== 'ALL' && s.nama_kelas !== selectedKelasFilter) {
        return false;
      }
      return true;
    });
  }, [scores, selectedJurusanFilter, availableJurusanList, docType, selectedPengujiFilter, selectedKelasFilter]);

  // Statistik Hasil Sidang & Presensi
  const stats = useMemo(() => {
    const total = filteredScores.length;
    let lulus = 0;
    let revisi = 0;
    let belum = 0;
    let totalScore = 0;
    let countScored = 0;
    let sudahTtd = 0;
    let belumTtd = 0;

    filteredScores.forEach((s) => {
      if (s.ttd_siswa) {
        sudahTtd++;
      } else {
        belumTtd++;
      }

      if (s.nilai_sidang !== null && s.nilai_sidang !== undefined && s.nilai_sidang !== '') {
        const num = Number(s.nilai_sidang);
        totalScore += num;
        countScored++;
        if (num >= 70) lulus++;
        else revisi++;
      } else {
        belum++;
      }
    });

    const avg = countScored > 0 ? (totalScore / countScored).toFixed(1) : '-';
    return { total, lulus, revisi, belum, avg, countScored, sudahTtd, belumTtd };
  }, [filteredScores]);

  // Resolusi Tanggal Pelaksanaan Sidang Otomatis (SSOT: tanggal_sidang -> waktu_ttd_siswa -> updated_at penilaian sidang -> hari ini)
  const resolvedExecutionDate = useMemo(() => {
    const datedEntries: Array<{ date: Date; key: string; source: 'tanggal_sidang' | 'waktu_ttd_siswa' | 'sidang_updated_at' }> = [];

    for (const s of filteredScores) {
      let picked: { raw: string; source: 'tanggal_sidang' | 'waktu_ttd_siswa' | 'sidang_updated_at' } | null = null;
      if (s.tanggal_sidang) {
        picked = { raw: s.tanggal_sidang, source: 'tanggal_sidang' };
      } else if (s.waktu_ttd_siswa) {
        picked = { raw: s.waktu_ttd_siswa, source: 'waktu_ttd_siswa' };
      } else if (
        s.sidang_updated_at &&
        s.nilai_sidang !== null &&
        s.nilai_sidang !== undefined &&
        String(s.nilai_sidang).trim() !== ''
      ) {
        picked = { raw: s.sidang_updated_at, source: 'sidang_updated_at' };
      }

      if (picked) {
        const dt = parseSafeDate(picked.raw);
        if (dt) {
          datedEntries.push({ date: dt, key: toLocalDateKey(dt), source: picked.source });
        }
      }
    }

    if (datedEntries.length === 0) {
      const now = new Date();
      return {
        hariTanggalLabel: formatHariTanggalIndo(now),
        titimangsaLabel: formatTanggalOnlyIndo(now),
        executionYear: now.getFullYear(),
        sourceLabel: 'Tanggal hari ini (belum ada rekaman jadwal/TTD sidang)',
        isMultiDay: false,
        latestDateIso: toLocalDateKey(now),
      };
    }

    const byDayKey = new Map<string, Date>();
    let hasTanggalSidang = false;
    let hasWaktuTtd = false;
    for (const e of datedEntries) {
      if (!byDayKey.has(e.key)) {
        byDayKey.set(e.key, new Date(e.date.getFullYear(), e.date.getMonth(), e.date.getDate()));
      }
      if (e.source === 'tanggal_sidang') hasTanggalSidang = true;
      if (e.source === 'waktu_ttd_siswa') hasWaktuTtd = true;
    }

    const sortedKeys = Array.from(byDayKey.keys()).sort();
    const minDate = byDayKey.get(sortedKeys[0])!;
    const maxDate = byDayKey.get(sortedKeys[sortedKeys.length - 1])!;
    const isMultiDay = sortedKeys.length > 1;

    const hariTanggalLabel = isMultiDay
      ? `${formatHariTanggalIndo(minDate)} s.d. ${formatHariTanggalIndo(maxDate)}`
      : formatHariTanggalIndo(minDate);

    const titimangsaLabel = formatTanggalOnlyIndo(maxDate);
    const sourceLabel = hasTanggalSidang
      ? `Otomatis dari tanggal pelaksanaan sidang tercatat (${sortedKeys.length} hari)`
      : hasWaktuTtd
      ? `Otomatis dari riwayat TTD kehadiran sidang siswa (${sortedKeys.length} hari)`
      : `Otomatis dari riwayat penilaian sidang tersimpan (${sortedKeys.length} hari)`;

    return {
      hariTanggalLabel,
      titimangsaLabel,
      executionYear: maxDate.getFullYear(),
      sourceLabel,
      isMultiDay,
      latestDateIso: sortedKeys[sortedKeys.length - 1],
    };
  }, [filteredScores]);

  const currentDateFormatted = resolvedExecutionDate.titimangsaLabel;

  // =========================================================================
  // 3. PENGATURAN NASKAH RESMI BERITA ACARA SIDANG PKL
  // =========================================================================
  const [isHariTanggalCustom, setIsHariTanggalCustom] = useState(false);
  const [customDateIso, setCustomDateIso] = useState(() => resolvedExecutionDate.latestDateIso);
  const [beritaAcaraConfig, setBeritaAcaraConfig] = useState(() => ({
    nomorSurat: `421.5 / ..... / Hubin-PKL / ${resolvedExecutionDate.executionYear}`,
    hariTanggal: resolvedExecutionDate.hariTanggalLabel,
    waktuSidang: '08.00 s.d 15.30 WIB',
    ruangSidang: 'Ruang Sidang PKL / Laboratorium Komputer',
    catatanPelaksanaan:
      'Ujian Sidang Pertanggungjawaban Praktik Kerja Lapangan (PKL) telah dilaksanakan sesuai jadwal dengan tertib, aman, dan lancar. Seluruh peserta memaparkan laporan hasil magang di industri serta menyelesaikan sesi tanya jawab dengan baik berpedoman pada rubrik penilaian kejuruan.',
    includeLampiran: true,
  }));

  useEffect(() => {
    if (isHariTanggalCustom) return;
    setCustomDateIso(resolvedExecutionDate.latestDateIso);
    setBeritaAcaraConfig((prev) => {
      const defaultPattern = /^421\.5\s*\/\s*\.\.\.\.\.\s*\/\s*Hubin-PKL\s*\/\s*\d{4}$/;
      const nextNomor = defaultPattern.test(prev.nomorSurat.trim())
        ? `421.5 / ..... / Hubin-PKL / ${resolvedExecutionDate.executionYear}`
        : prev.nomorSurat;
      if (
        prev.hariTanggal === resolvedExecutionDate.hariTanggalLabel &&
        prev.nomorSurat === nextNomor
      ) {
        return prev;
      }
      return {
        ...prev,
        hariTanggal: resolvedExecutionDate.hariTanggalLabel,
        nomorSurat: nextNomor,
      };
    });
  }, [isHariTanggalCustom, resolvedExecutionDate]);

  // Resolusi Tanggal Titimangsa Baku: Mengikuti Tanggal Pelaksanaan Sidang (SSOT, dukung format multi-hari "s.d.")
  const titimangsaDateFormatted = useMemo(() => {
    if (beritaAcaraConfig.hariTanggal) {
      const raw = beritaAcaraConfig.hariTanggal.trim();
      const rangeParts = raw.split(/\bs\.?\/?d\.?\b/i);
      const targetSegment = (rangeParts.length > 1 ? rangeParts[rangeParts.length - 1] : raw).trim();
      const commaParts = targetSegment.split(',');
      if (commaParts.length > 1) {
        return commaParts.slice(1).join(',').trim();
      }
      return targetSegment;
    }
    return currentDateFormatted;
  }, [beritaAcaraConfig.hariTanggal, currentDateFormatted]);

  const [showEditBeritaAcara, setShowEditBeritaAcara] = useState(false);

  // =========================================================================
  // 4. AUTO-RESOLVING STRUKTUR PENANDATANGAN 2-TIER (TREE + FLAT LIST SSOT)
  // =========================================================================
  const { data: treeRes } = useQuery({
    queryKey: ['academic-struktur-tree'],
    queryFn: () => getStrukturTree().catch(() => null),
    staleTime: 5 * 60 * 1000,
  });

  const { data: listRes } = useQuery({
    queryKey: ['academic-struktur-list-active'],
    queryFn: () => getStrukturList({ is_active: true }).catch(() => null),
    staleTime: 5 * 60 * 1000,
  });

  const effectiveJurusanIdForSigners = activeJurusanObj?.id || propJurusanId;
  const signersHook = useDocumentSigners({
    jurusanId: effectiveJurusanIdForSigners,
  });

  // Titimangsa & Tanggal Dokumen Resmi (Nama Kota Saja, Misal: Purwakarta, 17 November 2026)
  const titimangsaCity = useMemo(() => {
    // 1. Cek langsung dari field kota / kabupaten sekolah
    const rawKota =
      (rawSekolah as any)?.kota ||
      (rawSekolah as any)?.kabupaten ||
      (tenantInfo as any)?.city ||
      (tenantInfo as any)?.kabupaten ||
      signersHook.city ||
      '';

    if (rawKota && typeof rawKota === 'string') {
      const cleaned = rawKota
        .replace(/^kabupaten\s+|^kab\.\s+|^kota\s+/i, '')
        .replace(/\s*\d{5}\s*$/, '')
        .trim();
      if (
        cleaned &&
        !/^(tempat|-|null|undefined)$/i.test(cleaned) &&
        !/^(jl\.|jalan|kp\.|kampung|desa|kel\.|dusun|rt|rw)/i.test(cleaned)
      ) {
        return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
      }
    }

    // 2. Deteksi dari nama sekolah (contoh "SMKN 1 PLERED - PURWAKARTA")
    const schoolName = (rawSekolah as any)?.nama || tenantInfo?.name || '';
    if (/purwakar/i.test(schoolName)) {
      return 'Purwakarta';
    }
    const nameMatch = schoolName.match(/[-–]\s*([A-Za-z\s]+)$/);
    if (nameMatch && nameMatch[1]) {
      const candidate = nameMatch[1].trim();
      if (
        candidate.length >= 3 &&
        !/^(smk|sma|smp|negeri|swasta|indonesia)$/i.test(candidate)
      ) {
        return candidate.charAt(0).toUpperCase() + candidate.slice(1).toLowerCase();
      }
    }

    // 3. Deteksi dari alamat lengkap jika menyebut Purwakarta / kota lain
    const fullAddr = tenantInfo.address || (rawSekolah as any)?.alamat || '';
    if (fullAddr && typeof fullAddr === 'string') {
      if (/purwakar/i.test(fullAddr)) {
        return 'Purwakarta';
      }
      const match = fullAddr.match(/(?:Kab\.|Kabupaten|Kota)\s+([A-Za-z\s]+?)(?:,?\s*\d{5}|,?\s*Jawa|$)/i);
      if (match && match[1]) {
        return match[1].trim();
      }
      const parts = fullAddr.split(/[,–-]/);
      for (const p of parts) {
        const c = p
          .replace(/^kabupaten\s+|^kab\.\s+|^kota\s+/i, '')
          .replace(/\s*\d{5}\s*$/, '')
          .trim();
        if (
          c &&
          !/^(indonesia|jawa barat|jabar)$/i.test(c.toLowerCase()) &&
          !/^(jl\.|jalan|kp\.|kampung|desa|kel\.|kelurahan|dusun|rt|rw|blok|komplek|gang|gg\.)/i.test(c.toLowerCase()) &&
          c.length >= 3
        ) {
          return c.charAt(0).toUpperCase() + c.slice(1).toLowerCase();
        }
      }
    }

    return 'Purwakarta';
  }, [tenantInfo, rawSekolah, signersHook.city]);

  const cleanNip = (rawDetails?: string): string => {
    if (!rawDetails) return '-';
    const match = rawDetails.match(/NIP[:\s]+([0-9\s]+)/i);
    if (match && match[1]) {
      return match[1].trim();
    }
    const digitsOnly = rawDetails.replace(/[^0-9]/g, '');
    if (digitsOnly.length >= 8) {
      return digitsOnly;
    }
    return rawDetails === 'GURU' || rawDetails === 'SISWA' ? '-' : rawDetails;
  };

  // Resolusi Akurat Ketua Program Keahlian (Multi-Layer Hierarchy)
  const resolvedKaprog = useMemo(() => {
    const tree = (treeRes as any)?.data || treeRes || {};
    const list = Array.isArray((listRes as any)?.data)
      ? (listRes as any).data
      : Array.isArray(listRes)
      ? listRes
      : [];

    const targetId = activeJurusanObj?.id || propJurusanId || (scores.find((s) => s.jurusan_id)?.jurusan_id);
    let targetKode = (activeJurusanObj?.singkatan || (scores.find((s) => s.singkatan_jurusan)?.singkatan_jurusan) || '').trim().toUpperCase();
    let targetNama = (activeJurusanObj?.nama || propJurusanNama || (scores.find((s) => s.nama_jurusan)?.nama_jurusan) || '').trim();

    // Fallback: deteksi singkatan dari nama kelas siswa (contoh "XII TKJ 1" -> "TKJ")
    if (!targetKode) {
      for (const s of scores) {
        if (s.nama_kelas) {
          const parts = s.nama_kelas.trim().split(/[\s-]+/);
          if (parts.length >= 2 && parts[1].length >= 2) {
            targetKode = parts[1].toUpperCase();
            break;
          }
        }
      }
    }

    // LAYER 1: Topology Tree Nodes ('KAPROG')
    const kaprogNodes = Array.isArray(tree['KAPROG']) ? tree['KAPROG'] : [];
    const matchingTree = kaprogNodes.find((node: any) => {
      if (targetId && node.unit_id === targetId) return true;
      const nKode = (node.unit_kode || '').toUpperCase();
      const nNama = (node.unit_name || '').toUpperCase();

      if (targetKode && (nKode === targetKode || nNama.includes(targetKode))) return true;
      if (targetNama && (nNama === targetNama.toUpperCase() || nNama.includes(targetNama.toUpperCase()) || targetNama.toUpperCase().includes(nNama))) return true;
      return false;
    });

    if (matchingTree && matchingTree.members && matchingTree.members.length > 0) {
      const m = matchingTree.members[0];
      if (m && m.name && m.name !== 'Unknown') {
        return {
          nama: m.name,
          nip: cleanNip(m.details),
          isAssigned: true,
        };
      }
    }

    // LAYER 2: Flat Positions List ('KAPROG')
    const kaprogPos = list.find((p: any) => (p.kode || p.code || '').toUpperCase() === 'KAPROG');
    if (kaprogPos && Array.isArray(kaprogPos.organizationalAssigns)) {
      const matchingAssign = kaprogPos.organizationalAssigns.find((a: any) => {
        if (targetId && a.unit_id === targetId && a.is_active !== false) return true;
        const uKode = (a.Unit?.singkatan || a.Unit?.kode || '').toUpperCase();
        const uNama = (a.Unit?.nama || '').toUpperCase();
        if (targetKode && (uKode === targetKode || uNama.includes(targetKode))) return true;
        if (targetNama && (uNama === targetNama.toUpperCase() || uNama.includes(targetNama.toUpperCase()))) return true;
        return false;
      });

      if (matchingAssign && matchingAssign.User?.Guru) {
        return {
          nama: matchingAssign.User.Guru.nama_guru,
          nip: cleanNip(matchingAssign.User.Guru.nip),
          isAssigned: true,
        };
      }
    }

    // LAYER 3: Fallback ke signersHook jika berhasil di-resolve
    if (signersHook.kaprog?.isAssigned && signersHook.kaprog.personName && signersHook.kaprog.personName !== 'Ketua Program Keahlian') {
      return {
        nama: signersHook.kaprog.personName,
        nip: signersHook.kaprog.nip || '-',
        isAssigned: true,
      };
    }

    // LAYER 4: Fallback Defensif Teruji Institusi SMKN 1 Plered
    if (targetKode === 'TKJ' || targetNama.toUpperCase().includes('KOMPUTER') || targetNama.toUpperCase().includes('TKJ')) {
      return {
        nama: 'M. FIRMAN ZAMAL MUSTOFA, S.Kom.',
        nip: '198909032025211142',
        isAssigned: true,
      };
    }

    return {
      nama: targetNama ? `Ketua Program Keahlian ${targetNama}` : 'Ketua Program Keahlian',
      nip: '-',
      isAssigned: false,
    };
  }, [treeRes, listRes, activeJurusanObj, propJurusanId, propJurusanNama, scores, signersHook.kaprog]);

  // Temukan guru penguji aktif dan NIP-nya
  const currentPengujiObj = useMemo(() => {
    const targetName = selectedPengujiFilter !== 'ALL' ? selectedPengujiFilter : activePengujiNama;
    if (!targetName) return null;
    return (guruList || []).find((g) => g.nama_guru?.trim().toLowerCase() === targetName.trim().toLowerCase()) || null;
  }, [guruList, selectedPengujiFilter, activePengujiNama]);

  // Default Signers Data
  const defaultSigners = useMemo(() => {
    // 1. Kaprog (dari resolvedKaprog)
    const kaprogNama = resolvedKaprog.nama;
    const kaprogNip = resolvedKaprog.nip;

    // 2. Guru Penguji
    const pengujiNama = selectedPengujiFilter !== 'ALL'
      ? selectedPengujiFilter
      : (activePengujiNama || 'Guru Penguji');
    const pengujiNip = currentPengujiObj?.nip || '-';

    // 3. Waka Hubin
    let wakaHubinNama = signersHook.wakaHubin?.personName || '';
    let wakaHubinNip = signersHook.wakaHubin?.nip || '-';
    if (!wakaHubinNama || wakaHubinNama === 'Wakasek Bidang Hubin' || !signersHook.wakaHubin?.isAssigned) {
      wakaHubinNama = 'Samsurizal Manahan Tan., M.Pd.';
      wakaHubinNip = '197112302009021001';
    }

    // 4. Kepala Sekolah
    let kepsekNama =
      rawSekolah?.kepala_sekolah ||
      signersHook.kepsek?.personName ||
      (tenantInfo as any)?.kepala_sekolah ||
      '';
    let kepsekNip =
      rawSekolah?.nip_kepala ||
      signersHook.kepsek?.nip ||
      (tenantInfo as any)?.nip_kepala ||
      '-';

    if (!kepsekNama || kepsekNama === 'Kepala Sekolah') {
      kepsekNama = 'Wahyu Tamimbarkah, S.Pd.';
      kepsekNip = '197111022008011001';
    }

    return {
      kaprog: { nama: kaprogNama, nip: kaprogNip },
      penguji: { nama: pengujiNama, nip: pengujiNip },
      wakaHubin: { nama: wakaHubinNama, nip: wakaHubinNip },
      kepsek: { nama: kepsekNama, nip: kepsekNip },
    };
  }, [resolvedKaprog, signersHook, tenantInfo, rawSekolah, selectedPengujiFilter, activePengujiNama, currentPengujiObj]);

  const [customSigners, setCustomSigners] = useState(defaultSigners);
  const [showEditSigners, setShowEditSigners] = useState(false);

  // =========================================================================
  // 5. ENGINE SIGNATURE DIGITAL PERSISTEN (GURU PENGUJI, KAPROG, WAKA HUBIN)
  // =========================================================================
  const [signaturePenguji, setSignaturePenguji] = useState<string | null>(() => {
    try {
      return localStorage.getItem('absenta_sig_sidang_penguji') || null;
    } catch {
      return null;
    }
  });

  const [signatureKaprog, setSignatureKaprog] = useState<string | null>(() => {
    try {
      return localStorage.getItem('absenta_sig_sidang_kaprog') || null;
    } catch {
      return null;
    }
  });

  const [signatureWakaHubin, setSignatureWakaHubin] = useState<string | null>(() => {
    try {
      return localStorage.getItem('absenta_sig_sidang_wakahubin') || null;
    } catch {
      return null;
    }
  });

  const [signatureKepsek, setSignatureKepsek] = useState<string | null>(() => {
    try {
      return localStorage.getItem('absenta_sig_sidang_kepsek') || null;
    } catch {
      return null;
    }
  });

  // Modal Pad Signature Aktif
  const [activeSigningTarget, setActiveSigningTarget] = useState<'PENGUJI' | 'KAPROG' | 'WAKA_HUBIN' | 'KEPSEK' | null>(null);

  const handleSaveSignature = (target: 'PENGUJI' | 'KAPROG' | 'WAKA_HUBIN' | 'KEPSEK' | null, base64: string | null) => {
    if (!target) return;
    try {
      if (target === 'PENGUJI') {
        setSignaturePenguji(base64);
        if (base64) localStorage.setItem('absenta_sig_sidang_penguji', base64);
        else localStorage.removeItem('absenta_sig_sidang_penguji');
      } else if (target === 'KAPROG') {
        setSignatureKaprog(base64);
        if (base64) localStorage.setItem('absenta_sig_sidang_kaprog', base64);
        else localStorage.removeItem('absenta_sig_sidang_kaprog');
      } else if (target === 'WAKA_HUBIN') {
        setSignatureWakaHubin(base64);
        if (base64) localStorage.setItem('absenta_sig_sidang_wakahubin', base64);
        else localStorage.removeItem('absenta_sig_sidang_wakahubin');
      } else if (target === 'KEPSEK') {
        setSignatureKepsek(base64);
        if (base64) localStorage.setItem('absenta_sig_sidang_kepsek', base64);
        else localStorage.removeItem('absenta_sig_sidang_kepsek');
      }
      toast.success('Tanda tangan digital berhasil diperbarui!');
    } catch (e) {
      console.error(e);
    }
  };

  // Reusable Interactive Signature Renderer Block for Paper Document
  const renderSignatureBox = (
    target: 'KAPROG' | 'PENGUJI' | 'WAKA_HUBIN' | 'KEPSEK',
    title: string,
    align: 'left' | 'center' | 'right' = 'left',
    heightMm: number = 20
  ) => {
    let sigImg: string | null = null;
    let personName = '';
    if (target === 'KAPROG') {
      sigImg = signatureKaprog;
      personName = customSigners.kaprog.nama;
    } else if (target === 'PENGUJI') {
      sigImg = signaturePenguji;
      personName = customSigners.penguji.nama;
    } else if (target === 'WAKA_HUBIN') {
      sigImg = signatureWakaHubin;
      personName = customSigners.wakaHubin.nama;
    } else if (target === 'KEPSEK') {
      sigImg = signatureKepsek;
      personName = customSigners.kepsek.nama;
    }

    const justifyClass = align === 'right' ? 'justify-end' : align === 'center' ? 'justify-center' : 'justify-start';

    return (
      <div
        onClick={() => !isGeneratingPdf && setActiveSigningTarget(target)}
        style={{ height: `${heightMm}mm` }}
        className={cn(
          'flex items-center my-1 group relative rounded transition-all',
          isGeneratingPdf
            ? 'cursor-default border-transparent'
            : 'cursor-pointer border border-transparent hover:border-dashed hover:border-indigo-400 p-1',
          justifyClass
        )}
        title={isGeneratingPdf ? undefined : `Klik untuk membuat / mengubah Tanda Tangan Digital ${title}`}
      >
        {sigImg ? (
          <img
            src={resolveProfilePhotoUrl(sigImg)}
            alt={`TTD ${personName}`}
            style={{ maxHeight: `${heightMm - 2}mm` }}
            className="max-w-[55mm] object-contain select-none"
          />
        ) : isGeneratingPdf ? null : (
          <div
            data-html2canvas-ignore="true"
            className={cn(
              'h-full w-full flex items-center gap-1.5 text-slate-400 group-hover:text-indigo-600 print:hidden text-[9px] font-mono select-none',
              justifyClass
            )}
          >
            <PenTool className="w-3.5 h-3.5 shrink-0" />
            <span>(Klik untuk TTD Digital)</span>
          </div>
        )}
      </div>
    );
  };

  useEffect(() => {
    setCustomSigners(defaultSigners);
  }, [defaultSigners]);

  const handleResetSigners = () => {
    setCustomSigners(defaultSigners);
    toast.info('Data penandatangan dikembalikan ke konfigurasi resmi sistem.');
  };

  // =========================================================================
  // 5. TRUE WYSIWYG EXPORT PDF
  // =========================================================================
  const pdfFileName = useMemo(() => {
    const cleanJurusan = displayJurusanTitle.replace(/[^a-zA-Z0-9]/g, '_');
    const cleanPenguji = (selectedPengujiFilter !== 'ALL' ? selectedPengujiFilter : 'Semua_Penguji').replace(/[^a-zA-Z0-9]/g, '_');
    if (docType === 'BERITA_ACARA') {
      return `Berita_Acara_Sidang_PKL_${cleanJurusan}_${cleanPenguji}`;
    }
    if (docType === 'DAFTAR_HADIR') {
      return `Daftar_Hadir_Sidang_PKL_${cleanJurusan}_${cleanPenguji}`;
    }
    return docType === 'REKAP_PENGUJI'
      ? `Rekap_Nilai_Sidang_Penguji_${cleanJurusan}_${cleanPenguji}`
      : `Rekap_Hasil_Sidang_PKL_${cleanJurusan}`;
  }, [docType, displayJurusanTitle, selectedPengujiFilter]);

  // Pagination & Chunking untuk Lembar Lampiran Berita Acara (Multi-Halaman A4 Portrait)
  // Khusus Lembar Lampiran (tanpa Kop besar), dapat menampung hingga 28 siswa dalam 1 halaman tunggal
  const lampiranSheets = useMemo(() => {
    if (!beritaAcaraConfig.includeLampiran) return [];
    return getPaginatedSheets(filteredScores, true, false, true);
  }, [filteredScores, beritaAcaraConfig.includeLampiran]);

  // Pagination & Chunking untuk Daftar Hadir, Rekap Penguji, & Rekap Jurusan
  // Menjamin seluruh peserta terdistribusi rapi ke lembar A4 tanpa terpotong
  const paginatedDocSheets = useMemo(() => {
    return getPaginatedSheets(
      filteredScores,
      pageOrientation === 'portrait',
      docType === 'DAFTAR_HADIR'
    );
  }, [filteredScores, pageOrientation, docType]);

  const handleDownloadPdf = async () => {
    if (!printSheetRef.current) {
      toast.error('Lembar dokumen tidak ditemukan.');
      return;
    }
    try {
      setIsGeneratingPdf(true);
      toast.info('Sedang merender lembar dokumen ke berkas PDF True WYSIWYG...', { duration: 3000 });
      // Berikan jeda render agar DOM selesai melepaskan placeholder sebelum di-capture html2canvas
      await new Promise((resolve) => setTimeout(resolve, 150));

      const res = await capturePrintSheetsToPdfBlob(printSheetRef.current, {
        orientation: pageOrientation,
        fileName: pdfFileName,
        scale: 2.5,
      });

      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success('Dokumen PDF berhasil diunduh!');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal membuat file PDF.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const documentTitle = docType === 'BERITA_ACARA'
    ? 'BERITA ACARA PELAKSANAAN SIDANG / UJIAN PRAKTIK KERJA LAPANGAN (PKL)'
    : docType === 'DAFTAR_HADIR'
    ? 'DAFTAR HADIR PESERTA UJIAN SIDANG PRAKTIK KERJA LAPANGAN (PKL)'
    : docType === 'REKAP_PENGUJI'
    ? 'LEMBAR PENILAIAN & REKAPITULASI HASIL SIDANG PKL (PENGUJI)'
    : 'REKAPITULASI HASIL UJIAN SIDANG PRAKTIK KERJA LAPANGAN (PKL)';

  return (
    <>
      <UniversalDocumentModal
        isOpen={isOpen}
        onClose={onClose}
        title={
          docType === 'BERITA_ACARA'
            ? 'Pratinjau Berita Acara Sidang PKL'
            : docType === 'DAFTAR_HADIR'
            ? 'Pratinjau Lembar Daftar Hadir Peserta Sidang PKL'
            : docType === 'REKAP_PENGUJI'
            ? 'Pratinjau Rekapitulasi Nilai Sidang (Penguji)'
            : 'Pratinjau Rekapitulasi Nilai Sidang (Jurusan)'
        }
        orientation={pageOrientation}
        allowOrientationToggle={true}
        onOrientationChange={(newOrient) => setPageOrientation(newOrient)}
        allowLogoToggles={true}
        onDownloadPdf={handleDownloadPdf}
        downloadPdfText={isGeneratingPdf ? 'Memproses...' : 'Unduh PDF'}
        customToolbarContent={
          <div className="flex items-center gap-2 flex-wrap">
            {/* Toggle Jenis Dokumen */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
              <button
                type="button"
                onClick={() => {
                  setDocType('BERITA_ACARA');
                  setPageOrientation('portrait');
                }}
                className={cn(
                  'px-2.5 py-1 rounded-md font-bold transition-all flex items-center gap-1.5 cursor-pointer',
                  docType === 'BERITA_ACARA'
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                )}
                title="Format Khusus Berita Acara Resmi Pelaksanaan Sidang PKL (A4 Portrait)"
              >
                <FileText size={13} />
                <span>Berita Acara Resmi</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocType('REKAP_PENGUJI');
                  setPageOrientation('portrait');
                }}
                className={cn(
                  'px-2.5 py-1 rounded-md font-bold transition-all flex items-center gap-1.5 cursor-pointer',
                  docType === 'REKAP_PENGUJI'
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                )}
                title="Tabel Rekap Nilai 4 Aspek Penilaian per Penguji"
              >
                <Award size={13} />
                <span>Rekap Penguji</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocType('REKAP_JURUSAN');
                  setPageOrientation('portrait');
                }}
                className={cn(
                  'px-2.5 py-1 rounded-md font-bold transition-all flex items-center gap-1.5 cursor-pointer',
                  docType === 'REKAP_JURUSAN'
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                )}
                title="Tabel Rekap Nilai Sidang Seluruh Siswa Jurusan"
              >
                <Award size={13} />
                <span>Rekap Jurusan</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocType('DAFTAR_HADIR');
                  setPageOrientation('portrait');
                }}
                className={cn(
                  'px-2.5 py-1 rounded-md font-bold transition-all flex items-center gap-1.5 cursor-pointer',
                  docType === 'DAFTAR_HADIR'
                    ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                )}
                title="Tabel Daftar Hadir Presensi Siswa & TTD"
              >
                <UserCheck size={13} />
                <span>Daftar Hadir</span>
              </button>
            </div>

            {/* Filter Jurusan / Program Keahlian jika lebih dari 1 */}
            {availableJurusanList.length > 1 && (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 font-medium">Program Keahlian:</span>
                <select
                  value={selectedJurusanFilter}
                  onChange={(e) => setSelectedJurusanFilter(e.target.value)}
                  className="h-8 px-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
                >
                  <option value="ALL">Semua Program Keahlian</option>
                  {availableJurusanList.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.nama} {j.singkatan ? `(${j.singkatan})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Filter Penguji */}
            {(docType === 'BERITA_ACARA' || docType === 'REKAP_PENGUJI' || docType === 'DAFTAR_HADIR') && pengujiList.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 font-medium">Penguji:</span>
                <select
                  value={selectedPengujiFilter}
                  onChange={(e) => setSelectedPengujiFilter(e.target.value)}
                  className="h-8 px-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
                >
                  <option value="ALL">Semua Guru Penguji</option>
                  {pengujiList.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Filter Kelas */}
            {kelasList.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 font-medium">Kelas:</span>
                <select
                  value={selectedKelasFilter}
                  onChange={(e) => setSelectedKelasFilter(e.target.value)}
                  className="h-8 px-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
                >
                  <option value="ALL">Semua Kelas</option>
                  {kelasList.map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Tombol Detail Berita Acara (Khusus Mode Berita Acara) */}
            {docType === 'BERITA_ACARA' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowEditBeritaAcara(true)}
                className="text-xs gap-1.5 h-8 px-2.5 border-dashed border-indigo-300 dark:border-indigo-600 text-indigo-700 dark:text-indigo-300 bg-indigo-50/50"
                title="Sesuaikan Nomor Surat, Waktu, Ruang, dan Catatan Berita Acara"
              >
                <Settings className="w-3.5 h-3.5 text-indigo-600" />
                <span>Isi Berita Acara</span>
              </Button>
            )}

            {/* Tombol Sesuaikan Penandatangan */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowEditSigners(true)}
              className="text-xs gap-1.5 h-8 px-2.5 border-dashed border-slate-300 dark:border-slate-600"
              title="Sesuaikan nama dan NIP pejabat penandatangan bila ada Plt/Pengganti"
            >
              <PenTool className="w-3.5 h-3.5 text-indigo-600" />
              <span>Pejabat TTD</span>
            </Button>
          </div>
        }
      >
        <div ref={printSheetRef} className="space-y-6">
          {/* ========================================================================= */}
          {/* DOKUMEN 1: KHUSUS BERITA ACARA RESMI SIDANG PKL (STANDAR A4 PORTRAIT)      */}
          {/* ========================================================================= */}
          {docType === 'BERITA_ACARA' ? (
            <>
              {/* LEMBAR 1: NASKAH BERITA ACARA UTAMA */}
              <PrintDocumentSheet
                orientation="portrait"
                pageNumber={1}
                totalPages={beritaAcaraConfig.includeLampiran ? (1 + Math.max(1, lampiranSheets.length)) : 1}
                footerText={`Berita Acara Pelaksanaan Sidang PKL — ${displayJurusanTitle}`}
                className="p-8 text-black bg-white"
              >
                {/* KOP RESMI SEKOLAH */}
                <PrintHeader
                  variant="portrait"
                  tenantInfo={tenantInfo}
                  showLogoDaerah={true}
                  showLogoSekolah={true}
                  showDivider={true}
                  className="mb-3"
                />

                {/* JUDUL DOKUMEN & NOMOR RESMI */}
                <div className="text-center my-3 space-y-0.5">
                  <h1 className="text-sm font-bold tracking-wider uppercase underline">
                    BERITA ACARA PELAKSANAAN
                  </h1>
                  <h2 className="text-sm font-bold tracking-wider uppercase">
                    SIDANG / UJIAN PRAKTIK KERJA LAPANGAN (PKL)
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-700">
                    Tahun Pelajaran {cleanTpNama || '-'} {cleanSemesterNama ? `• Semester ${cleanSemesterNama}` : ''}
                  </p>
                  <p className="text-[10px] font-mono text-slate-600 mt-1">
                    Nomor: {beritaAcaraConfig.nomorSurat}
                  </p>
                </div>

                {/* KLAUSUL NARASI PEMBUKA */}
                <p className="text-justify indent-8 my-3 text-[11px] leading-relaxed text-slate-900">
                  Pada hari ini, <strong>{beritaAcaraConfig.hariTanggal}</strong>, bertempat di <strong>{beritaAcaraConfig.ruangSidang}</strong> {tenantInfo.name || 'SMK'}, telah diselenggarakan Ujian Sidang Pertanggungjawaban Praktik Kerja Lapangan (PKL) Tahun Pelajaran <strong>{cleanTpNama || '-'}</strong> bagi peserta didik Program Keahlian <strong>{displayJurusanTitle}</strong>, dengan rincian pelaksanaan sebagai berikut:
                </p>

                {/* TABEL RINCIAN INFORMASI PELAKSANAAN */}
                <table className="w-full my-3 text-[11px] border-collapse border border-slate-300">
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="w-6 p-1.5 align-top font-bold text-center bg-slate-50 border-r border-slate-300">1.</td>
                      <td className="w-48 p-1.5 align-top font-semibold bg-slate-50 border-r border-slate-300">Program Keahlian</td>
                      <td className="p-1.5 align-top font-bold text-slate-900">: {displayJurusanTitle}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-1.5 align-top font-bold text-center bg-slate-50 border-r border-slate-300">2.</td>
                      <td className="p-1.5 align-top font-semibold bg-slate-50 border-r border-slate-300">Hari, Tanggal Pelaksanaan</td>
                      <td className="p-1.5 align-top">: {beritaAcaraConfig.hariTanggal}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-1.5 align-top font-bold text-center bg-slate-50 border-r border-slate-300">3.</td>
                      <td className="p-1.5 align-top font-semibold bg-slate-50 border-r border-slate-300">Waktu / Sesi Pelaksanaan</td>
                      <td className="p-1.5 align-top">: {beritaAcaraConfig.waktuSidang}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-1.5 align-top font-bold text-center bg-slate-50 border-r border-slate-300">4.</td>
                      <td className="p-1.5 align-top font-semibold bg-slate-50 border-r border-slate-300">Ruang / Tempat Ujian</td>
                      <td className="p-1.5 align-top">: {beritaAcaraConfig.ruangSidang}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-1.5 align-top font-bold text-center bg-slate-50 border-r border-slate-300">5.</td>
                      <td className="p-1.5 align-top font-semibold bg-slate-50 border-r border-slate-300">Guru Penguji Sidang PKL</td>
                      <td className="p-1.5 align-top font-bold">
                        : {customSigners.penguji.nama} {customSigners.penguji.nip && customSigners.penguji.nip !== '-' ? `(NIP. ${customSigners.penguji.nip})` : ''}
                      </td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-1.5 align-top font-bold text-center bg-slate-50 border-r border-slate-300">6.</td>
                      <td className="p-1.5 align-top font-semibold bg-slate-50 border-r border-slate-300">Ketua Program Keahlian</td>
                      <td className="p-1.5 align-top">
                        : {customSigners.kaprog.nama} {customSigners.kaprog.nip && customSigners.kaprog.nip !== '-' ? `(NIP. ${customSigners.kaprog.nip})` : ''}
                      </td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-1.5 align-top font-bold text-center bg-slate-50 border-r border-slate-300">7.</td>
                      <td className="p-1.5 align-top font-semibold bg-slate-50 border-r border-slate-300">Data Kehadiran Peserta</td>
                      <td className="p-1.5 align-top">
                        : Terdaftar <strong>{stats.total}</strong> orang, Hadir & Selesai Diuji <strong>{stats.sudahTtd}</strong> orang, Belum / Tidak Hadir <strong>{stats.belumTtd}</strong> orang
                      </td>
                    </tr>
                    <tr>
                      <td className="p-1.5 align-top font-bold text-center bg-slate-50 border-r border-slate-300">8.</td>
                      <td className="p-1.5 align-top font-semibold bg-slate-50 border-r border-slate-300">Hasil Evaluasi Kelulusan</td>
                      <td className="p-1.5 align-top">
                        : Dinyatakan Lulus <strong>{stats.lulus}</strong> orang ({stats.total > 0 ? Math.round((stats.lulus / stats.total) * 100) : 0}%), Revisi <strong>{stats.revisi}</strong> orang ({stats.total > 0 ? Math.round((stats.revisi / stats.total) * 100) : 0}%), Rata-rata Nilai: <strong>{stats.avg}</strong> (KKM: 70,00)
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* CATATAN PELAKSANAAN & KEJADIAN KHUSUS */}
                <div className="my-3">
                  <p className="font-bold text-[11px] mb-1">Catatan Pelaksanaan & Kejadian Khusus Selama Sidang:</p>
                  <div className="p-3 bg-slate-50/80 border border-slate-300 rounded text-[10.5px] leading-relaxed italic text-slate-800">
                    {beritaAcaraConfig.catatanPelaksanaan}
                  </div>
                </div>

                {/* KLAUSUL PENUTUP */}
                <p className="my-3 text-[11px] leading-relaxed text-slate-900">
                  Demikian Berita Acara pelaksanaan Sidang Praktik Kerja Lapangan (PKL) ini dibuat dengan sebenarnya dalam rangkap secukupnya untuk dapat dipergunakan sebagaimana mestinya.
                </p>

                {/* TANDA TANGAN RESMI 2-TIER (DENGAN ENGINE SIGNATURE DIGITAL INTERAKTIF) */}
                <div className="space-y-4 pt-3 break-inside-avoid">
                  {/* Baris 1: Kiri (Kaprog) & Kanan (Guru Penguji + Titimangsa) - Simetris Anti-Geclok */}
                  <div className="flex items-stretch justify-between w-full text-[11px]">
                    <div className="w-[80mm] text-left flex flex-col justify-between">
                      <div>
                        <p className="font-semibold text-slate-700">Mengetahui,</p>
                        <p className="font-bold uppercase tracking-tight">
                          Ketua Program Keahlian
                        </p>
                        <p className="text-[10px] text-slate-600 font-medium leading-tight">
                          {displayJurusanTitle}
                        </p>
                      </div>
                      {renderSignatureBox('KAPROG', 'Ketua Program Keahlian', 'left', 22)}
                      <div className="pt-1">
                        <p className="font-bold underline uppercase text-slate-900">
                          {customSigners.kaprog.nama}
                        </p>
                        <p className="text-[10px] text-slate-600 font-mono">
                          NIP. {customSigners.kaprog.nip || '-'}
                        </p>
                      </div>
                    </div>

                    <div className="w-[80mm] text-right flex flex-col justify-between">
                      <div>
                        <p className="text-slate-700">
                          {titimangsaCity}, {titimangsaDateFormatted}
                        </p>
                        <p className="font-bold uppercase tracking-tight">
                          Guru Penguji Sidang PKL
                        </p>
                        <p className="text-[10px] text-transparent select-none leading-tight pointer-events-none" aria-hidden="true">
                          &nbsp;
                        </p>
                      </div>
                      {renderSignatureBox('PENGUJI', 'Guru Penguji Sidang PKL', 'right', 22)}
                      <div className="pt-1">
                        <p className="font-bold underline uppercase text-slate-900">
                          {customSigners.penguji.nama}
                        </p>
                        <p className="text-[10px] text-slate-600 font-mono">
                          NIP. {customSigners.penguji.nip || '-'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Baris 2: Tengah Bawah (Mengetahui Kepala Sekolah) */}
                  <div className="flex flex-col items-center justify-center text-center w-full pt-1">
                    <div className="w-[90mm]">
                      <div>
                        <p className="font-semibold text-slate-700">Mengetahui,</p>
                        <p className="font-bold uppercase tracking-tight">
                          Kepala Sekolah
                        </p>
                      </div>
                      {renderSignatureBox('KEPSEK', 'Kepala Sekolah', 'center', 22)}
                      <div>
                        <p className="font-bold underline uppercase text-slate-900">
                          {customSigners.kepsek.nama}
                        </p>
                        <p className="text-[10px] text-slate-600 font-mono">
                          NIP. {customSigners.kepsek.nip || '-'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </PrintDocumentSheet>

              {/* LEMBAR 2..N: LAMPIRAN DAFTAR PESERTA & NILAI SIDANG (JIKA DIAKTIFKAN) */}
              {beritaAcaraConfig.includeLampiran && (
                lampiranSheets.map((lampSheet) => (
                  <PrintDocumentSheet
                    key={`lampiran-${lampSheet.pageNumber}`}
                    orientation="portrait"
                    pageNumber={1 + lampSheet.pageNumber}
                    totalPages={1 + lampiranSheets.length}
                    footerText={`Lampiran Berita Acara Sidang PKL — ${displayJurusanTitle}`}
                    className="p-6 sm:p-7 text-black bg-white"
                  >
                    <div className="text-center mb-2 space-y-0.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider underline">
                        LAMPIRAN BERITA ACARA SIDANG PKL {lampSheet.totalPages > 1 ? `(BAGIAN ${lampSheet.pageNumber})` : ''}
                      </h3>
                      <p className="text-[11px] font-bold text-slate-800">
                        DAFTAR PESERTA & HASIL EVALUASI NILAI SIDANG
                      </p>
                      <p className="text-[9.5px] text-slate-600 font-mono">
                        Program Keahlian: {displayJurusanTitle} &bull; Penguji: {selectedPengujiFilter !== 'ALL' ? selectedPengujiFilter : 'Semua Guru Penguji'}
                      </p>
                    </div>

                    {/* Tabel Daftar Peserta & Nilai Ringkas */}
                    <table className="w-full text-[9px] border-collapse border border-black mb-2">
                      <thead>
                        <tr className="bg-slate-100 text-center font-bold">
                          <th className="border border-black px-1 py-1 w-6">No</th>
                          <th className="border border-black px-1 py-1 w-20">NIS / NISN</th>
                          <th className="border border-black px-1.5 py-1 text-left">Nama Lengkap Siswa</th>
                          <th className="border border-black px-1 py-1 w-12">Kelas</th>
                          <th className="border border-black px-1.5 py-1 text-left">Tempat PKL (DUDI)</th>
                          <th className="border border-black px-1 py-1 w-12 bg-indigo-50/80">Nilai</th>
                          <th className="border border-black px-1 py-1 w-14">Status</th>
                          <th className="border border-black px-1.5 py-1 text-left min-w-[90px]">Catatan Penguji</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lampSheet.pageItems.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="border border-black p-4 text-center italic text-slate-500">
                              Tidak ada data peserta sidang.
                            </td>
                          </tr>
                        ) : (
                          lampSheet.pageItems.map((row, idx) => {
                            const rowNum = lampSheet.startIndex + idx + 1;
                            const hasScore = row.nilai_sidang !== null && row.nilai_sidang !== undefined && row.nilai_sidang !== '';
                            const isLulus = hasScore && Number(row.nilai_sidang) >= 70;
                            return (
                              <tr key={row.siswa_pkl_id || rowNum} className="h-5">
                                <td className="border border-black px-1 py-0.5 text-center font-mono">{rowNum}</td>
                                <td className="border border-black px-1 py-0.5 font-mono text-center">{row.nis || '-'}</td>
                                <td className="border border-black px-1.5 py-0.5 font-semibold truncate max-w-[150px]">{row.nama_siswa}</td>
                                <td className="border border-black px-1 py-0.5 text-center">{row.nama_kelas || '-'}</td>
                                <td className="border border-black px-1.5 py-0.5 text-slate-800 truncate max-w-[140px]">{row.mitra_nama || '-'}</td>
                                <td className="border border-black px-1 py-0.5 text-center font-mono font-bold bg-indigo-50/40">
                                  {row.nilai_sidang ?? '-'}
                                </td>
                                <td className="border border-black px-1 py-0.5 text-center font-bold text-[8px]">
                                  {!hasScore ? (
                                    <span className="text-slate-400">Belum</span>
                                  ) : isLulus ? (
                                    <span className="text-emerald-700">LULUS</span>
                                  ) : (
                                    <span className="text-amber-700">REVISI</span>
                                  )}
                                </td>
                                <td className="border border-black px-1.5 py-0.5 text-[8px] italic text-slate-700 truncate max-w-[140px]">
                                  {row.catatan_sidang || '-'}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>

                    {/* Pengesahan Penguji di Kanan Bawah Lampiran */}
                    {lampSheet.isLastPage && (
                      <div className="flex justify-end pt-1 break-inside-avoid">
                        <div className="w-[75mm] text-right text-[10px]">
                          <div>
                            <p className="text-slate-700">{titimangsaCity}, {titimangsaDateFormatted}</p>
                            <p className="font-bold uppercase tracking-tight">Guru Penguji Sidang PKL</p>
                          </div>
                          {renderSignatureBox('PENGUJI', 'Guru Penguji Sidang PKL', 'right', 18)}
                          <div className="pt-0.5">
                            <p className="font-bold underline uppercase text-slate-900">{customSigners.penguji.nama}</p>
                            <p className="text-[9.5px] text-slate-600 font-mono">NIP. {customSigners.penguji.nip || '-'}</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </PrintDocumentSheet>
                ))
              )}
            </>
          ) : (
            /* ========================================================================= */
            /* DOKUMEN 2: DAFTAR HADIR & REKAPITULASI (DEFAULT A4 PORTRAIT / VERTICAL)   */
            /* Mendukung Multi-Halaman Otomatis (All Students Captured into PDF)         */
            /* ========================================================================= */
            paginatedDocSheets.map((sheet) => (
              <PrintDocumentSheet
                key={`doc-sheet-${sheet.pageNumber}`}
                orientation={pageOrientation}
                pageNumber={sheet.pageNumber}
                totalPages={sheet.totalPages}
                footerText={`${documentTitle} — ${displayJurusanTitle}`}
                className={cn(
                  'text-black bg-white',
                  pageOrientation === 'portrait' ? 'p-8 sm:p-10' : 'p-6 sm:p-8'
                )}
              >
                {/* 1. KOP RESMI SEKOLAH ATAU SUBHEADER LANJUTAN */}
                {sheet.isFirstPage ? (
                  <PrintHeader
                    variant={pageOrientation}
                    tenantInfo={tenantInfo}
                    showLogoDaerah={true}
                    showLogoSekolah={true}
                    showDivider={true}
                    className="mb-3"
                  />
                ) : (
                  <div className="border-b border-black/20 pb-2 mb-3 flex items-center justify-between text-[10px]">
                    <div className="flex items-center gap-2">
                      <span className="font-bold uppercase tracking-tight text-slate-900">
                        {documentTitle} (Lanjutan)
                      </span>
                      <span className="text-slate-500">• {displayJurusanTitle}</span>
                      {(docType === 'REKAP_PENGUJI' || docType === 'DAFTAR_HADIR') && selectedPengujiFilter !== 'ALL' && (
                        <span className="text-slate-500">• Penguji: {selectedPengujiFilter}</span>
                      )}
                    </div>
                    <div className="text-slate-600 font-mono text-[9.5px]">
                      Halaman {sheet.pageNumber} dari {sheet.totalPages}
                    </div>
                  </div>
                )}

                {/* 2. JUDUL DOKUMEN & SUB-METADATA (HANYA HALAMAN PERTAMA) */}
                {sheet.isFirstPage && (
                  <div className="text-center my-2 space-y-0.5">
                    <h1 className="text-xs sm:text-sm font-bold tracking-wide uppercase underline">
                      {documentTitle}
                    </h1>
                    <p className="text-[11px] font-semibold text-slate-700">
                      Tahun Pelajaran {cleanTpNama || '-'} {cleanSemesterNama ? `• Semester ${cleanSemesterNama}` : ''}
                    </p>
                  </div>
                )}

                {/* 3. METADATA INFO TABLE (HANYA HALAMAN PERTAMA) */}
                {sheet.isFirstPage && (
                  <div className="grid grid-cols-2 gap-3 text-[10.5px] mb-2.5 border-b border-black/20 pb-2">
                    <div className="space-y-0.5">
                      <div className="flex">
                        <span className="w-32 font-semibold">Program Keahlian</span>
                        <span className="w-3">:</span>
                        <span className="font-bold uppercase tracking-tight text-slate-900">
                          {displayJurusanTitle}
                        </span>
                      </div>
                      {(docType === 'REKAP_PENGUJI' || docType === 'DAFTAR_HADIR') && (
                        <div className="flex">
                          <span className="w-32 font-semibold">Guru Penguji</span>
                          <span className="w-3">:</span>
                          <span className="font-bold">
                            {selectedPengujiFilter !== 'ALL' ? selectedPengujiFilter : 'Semua Guru Penguji'}
                          </span>
                        </div>
                      )}
                      {selectedKelasFilter !== 'ALL' && (
                        <div className="flex">
                          <span className="w-32 font-semibold">Rombel / Kelas</span>
                          <span className="w-3">:</span>
                          <span>{selectedKelasFilter}</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-0.5 text-right">
                      <div className="flex justify-end gap-1">
                        <span className="font-semibold">Jumlah Peserta Terdata:</span>
                        <span className="font-bold font-mono">{stats.total} Siswa</span>
                      </div>
                      {docType === 'DAFTAR_HADIR' ? (
                        <div className="flex justify-end gap-3 text-[9.5px]">
                          <span className="text-emerald-700 font-bold">Sudah TTD Digital: {stats.sudahTtd}</span>
                          <span className="text-slate-500 font-medium">Belum TTD: {stats.belumTtd}</span>
                        </div>
                      ) : (
                        <div className="flex justify-end gap-2 text-[9.5px]">
                          <span className="text-emerald-700 font-bold">Lulus: {stats.lulus}</span>
                          <span className="text-amber-700 font-bold">Revisi: {stats.revisi}</span>
                          <span className="text-slate-500 font-medium">Belum: {stats.belum}</span>
                          <span className="text-indigo-700 font-bold font-mono">Rata-rata: {stats.avg}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 4. TABEL DATA (DAFTAR HADIR ATAU REKAP NILAI) */}
                {docType === 'DAFTAR_HADIR' ? (
                  <table className="w-full text-[9.5px] border-collapse border border-black mb-3">
                    <thead>
                      <tr className="bg-slate-100 text-center font-bold">
                        <th className="border border-black px-1 py-1.5 w-7 shrink-0">No</th>
                        <th className="border border-black px-1.5 py-1.5 w-20 shrink-0">NIS / NISN</th>
                        <th className="border border-black px-2 py-1.5 text-left min-w-[120px]">Nama Lengkap Siswa</th>
                        <th className="border border-black px-1 py-1.5 w-14 shrink-0">Kelas</th>
                        <th className="border border-black px-1.5 py-1.5 text-left max-w-[110px] truncate">Tempat PKL (DUDI)</th>
                        {selectedPengujiFilter === 'ALL' && (
                          <th className="border border-black px-1.5 py-1.5 text-left max-w-[100px] truncate">Guru Penguji</th>
                        )}
                        <th className={cn("border border-black px-2 py-1.5 text-center", pageOrientation === 'portrait' ? "w-36" : "w-52")}>
                          Tanda Tangan Kehadiran
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.pageItems.length === 0 ? (
                        <tr>
                          <td colSpan={selectedPengujiFilter === 'ALL' ? 7 : 6} className="border border-black p-4 text-center italic text-slate-500">
                            Tidak ada data peserta sidang yang memenuhi kriteria filter.
                          </td>
                        </tr>
                      ) : (
                        sheet.pageItems.map((row, idx) => {
                          const rowNum = sheet.startIndex + idx + 1;
                          const isOdd = rowNum % 2 !== 0;

                          return (
                            <tr key={row.siswa_pkl_id || rowNum} className="h-9 hover:bg-slate-50/50">
                              <td className="border border-black px-1 py-0.5 text-center font-mono align-middle">{rowNum}</td>
                              <td className="border border-black px-1 py-0.5 font-mono text-center align-middle text-[9px]">{row.nis || '-'}</td>
                              <td className="border border-black px-2 py-0.5 font-semibold align-middle truncate max-w-[150px]">{row.nama_siswa}</td>
                              <td className="border border-black px-1 py-0.5 text-center align-middle text-[9px]">{row.nama_kelas || '-'}</td>
                              <td className="border border-black px-1.5 py-0.5 text-slate-800 align-middle truncate max-w-[110px] text-[9px]">
                                {row.mitra_nama || '-'}
                              </td>
                              {selectedPengujiFilter === 'ALL' && (
                                <td className="border border-black px-1.5 py-0.5 text-slate-800 align-middle truncate max-w-[100px] text-[9px]">
                                  {row.penguji_nama || '-'}
                                </td>
                              )}
                              <td className="border border-black px-1.5 py-0.5 align-middle">
                                <div className="flex items-center h-full">
                                  <div className={cn("w-full flex items-center", isOdd ? "justify-start pl-0.5" : "justify-end pr-0.5")}>
                                    <div className="flex items-center gap-1 min-w-[95px]">
                                      <span className="font-mono font-bold text-[9px] text-slate-700">{rowNum}.</span>
                                      {row.ttd_siswa ? (
                                        <div className="flex flex-col items-start leading-none">
                                          <img
                                            src={resolveProfilePhotoUrl(row.ttd_siswa)}
                                            alt={`TTD ${row.nama_siswa}`}
                                            className="h-6 max-w-[75px] object-contain filter contrast-125"
                                          />
                                          {row.waktu_ttd_siswa && (
                                            <span className="text-[6.5px] text-slate-400 font-mono scale-90 -mt-0.5">
                                              {new Date(row.waktu_ttd_siswa).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: '2-digit' })}
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-slate-400 font-mono tracking-wider text-[10px] select-none">
                                          ....................
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                ) : docType === 'REKAP_PENGUJI' ? (
                  <table className="w-full text-[9px] border-collapse border border-black mb-3">
                    <thead>
                      <tr className="bg-slate-100 text-center font-bold">
                        <th rowSpan={2} className="border border-black px-1 py-1 w-6">No</th>
                        <th rowSpan={2} className="border border-black px-1.5 py-1 w-18">NIS / NISN</th>
                        <th rowSpan={2} className="border border-black px-2 py-1 text-left min-w-[110px]">Nama Lengkap Siswa</th>
                        <th rowSpan={2} className="border border-black px-1 py-1 w-12">Kelas</th>
                        <th colSpan={4} className="border border-black px-1 py-0.5">
                          Komponen Penilaian Aspek Sidang PKL
                        </th>
                        <th rowSpan={2} className="border border-black px-1 py-1 w-10 bg-indigo-50/80">
                          Nilai
                        </th>
                        <th rowSpan={2} className="border border-black px-1 py-1 w-12">Status</th>
                        <th rowSpan={2} className="border border-black px-1.5 py-1 text-left min-w-[80px]">
                          Catatan Penguji / Revisi
                        </th>
                      </tr>
                      <tr className="bg-slate-50 text-center font-semibold text-[8px]">
                        <th className="border border-black px-0.5 py-0.5 w-10" title="Penguasaan Materi & Problem Solving">
                          Materi<br/>(40%)
                        </th>
                        <th className="border border-black px-0.5 py-0.5 w-10" title="Penyampaian & Komunikasi Lisan">
                          Komunikasi<br/>(25%)
                        </th>
                        <th className="border border-black px-0.5 py-0.5 w-10" title="Kualitas Laporan & Media Paparan">
                          Portofolio<br/>(20%)
                        </th>
                        <th className="border border-black px-0.5 py-0.5 w-10" title="Etika, Sikap & Karakter Kerja">
                          Sikap<br/>(15%)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.pageItems.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="border border-black p-4 text-center italic text-slate-500">
                            Tidak ada data sidang siswa yang memenuhi kriteria filter.
                          </td>
                        </tr>
                      ) : (
                        sheet.pageItems.map((row, idx) => {
                          const rowNum = sheet.startIndex + idx + 1;
                          const hasExamined = row.nilai_sidang !== null && row.nilai_sidang !== undefined && row.nilai_sidang !== '';
                          const isLulus = hasExamined && Number(row.nilai_sidang) >= 70;

                          return (
                            <tr key={row.siswa_pkl_id || rowNum} className="h-7 hover:bg-slate-50/50">
                              <td className="border border-black px-1 py-0.5 text-center font-mono">{rowNum}</td>
                              <td className="border border-black px-1 py-0.5 font-mono text-center text-[8.5px]">{row.nis || '-'}</td>
                              <td className="border border-black px-2 py-0.5 font-semibold truncate max-w-[140px]">{row.nama_siswa}</td>
                              <td className="border border-black px-1 py-0.5 text-center text-[8.5px]">{row.nama_kelas || '-'}</td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-mono text-[8.5px]">
                                {row.sidang_materi ?? '-'}
                              </td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-mono text-[8.5px]">
                                {row.sidang_komunikasi ?? '-'}
                              </td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-mono text-[8.5px]">
                                {row.sidang_portofolio ?? '-'}
                              </td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-mono text-[8.5px]">
                                {row.sidang_sikap ?? '-'}
                              </td>
                              <td className="border border-black px-1 py-0.5 text-center font-mono font-bold bg-indigo-50/40 text-[9px]">
                                {row.nilai_sidang ?? '-'}
                              </td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-bold text-[8px]">
                                {!hasExamined ? (
                                  <span className="text-slate-400">Belum</span>
                                ) : isLulus ? (
                                  <span className="text-emerald-700">LULUS</span>
                                ) : (
                                  <span className="text-amber-700">REVISI</span>
                                )}
                              </td>
                              <td className="border border-black px-1.5 py-0.5 text-[8px] italic text-slate-700 truncate max-w-[120px]">
                                {row.catatan_sidang || '-'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-[9px] border-collapse border border-black mb-3">
                    <thead>
                      <tr className="bg-slate-100 text-center font-bold">
                        <th rowSpan={2} className="border border-black px-1 py-1 w-6">No</th>
                        <th rowSpan={2} className="border border-black px-1.5 py-1 w-18">NIS / NISN</th>
                        <th rowSpan={2} className="border border-black px-2 py-1 text-left min-w-[100px]">Nama Lengkap Siswa</th>
                        <th rowSpan={2} className="border border-black px-1 py-1 w-12">Kelas</th>
                        <th rowSpan={2} className="border border-black px-1.5 py-1 text-left max-w-[90px] truncate">Guru Penguji</th>
                        <th colSpan={4} className="border border-black px-1 py-0.5">
                          Komponen Aspek
                        </th>
                        <th rowSpan={2} className="border border-black px-1 py-1 w-10 bg-indigo-50/80">
                          Nilai
                        </th>
                        <th rowSpan={2} className="border border-black px-1 py-1 w-12">Status</th>
                        <th rowSpan={2} className="border border-black px-1.5 py-1 text-left min-w-[70px]">
                          Catatan
                        </th>
                      </tr>
                      <tr className="bg-slate-50 text-center font-semibold text-[8px]">
                        <th className="border border-black px-0.5 py-0.5 w-9" title="Penguasaan Materi (40%)">
                          Mat
                        </th>
                        <th className="border border-black px-0.5 py-0.5 w-9" title="Penyampaian & Komunikasi (25%)">
                          Kom
                        </th>
                        <th className="border border-black px-0.5 py-0.5 w-9" title="Portofolio (20%)">
                          Port
                        </th>
                        <th className="border border-black px-0.5 py-0.5 w-9" title="Sikap & Karakter (15%)">
                          Sik
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.pageItems.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="border border-black p-4 text-center italic text-slate-500">
                            Tidak ada data sidang siswa yang memenuhi kriteria filter.
                          </td>
                        </tr>
                      ) : (
                        sheet.pageItems.map((row, idx) => {
                          const rowNum = sheet.startIndex + idx + 1;
                          const hasExamined = row.nilai_sidang !== null && row.nilai_sidang !== undefined && row.nilai_sidang !== '';
                          const isLulus = hasExamined && Number(row.nilai_sidang) >= 70;

                          return (
                            <tr key={row.siswa_pkl_id || rowNum} className="h-7 hover:bg-slate-50/50">
                              <td className="border border-black px-1 py-0.5 text-center font-mono">{rowNum}</td>
                              <td className="border border-black px-1 py-0.5 font-mono text-center text-[8.5px]">{row.nis || '-'}</td>
                              <td className="border border-black px-2 py-0.5 font-semibold truncate max-w-[120px]">{row.nama_siswa}</td>
                              <td className="border border-black px-1 py-0.5 text-center text-[8.5px]">{row.nama_kelas || '-'}</td>
                              <td className="border border-black px-1.5 py-0.5 truncate max-w-[90px] text-[8.5px]">{row.penguji_nama || '-'}</td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-mono text-[8.5px]">
                                {row.sidang_materi ?? '-'}
                              </td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-mono text-[8.5px]">
                                {row.sidang_komunikasi ?? '-'}
                              </td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-mono text-[8.5px]">
                                {row.sidang_portofolio ?? '-'}
                              </td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-mono text-[8.5px]">
                                {row.sidang_sikap ?? '-'}
                              </td>
                              <td className="border border-black px-1 py-0.5 text-center font-mono font-bold bg-indigo-50/40 text-[9px]">
                                {row.nilai_sidang ?? '-'}
                              </td>
                              <td className="border border-black px-0.5 py-0.5 text-center font-bold text-[8px]">
                                {!hasExamined ? (
                                  <span className="text-slate-400">Belum</span>
                                ) : isLulus ? (
                                  <span className="text-emerald-700">LULUS</span>
                                ) : (
                                  <span className="text-amber-700">REVISI</span>
                                )}
                              </td>
                              <td className="border border-black px-1.5 py-0.5 text-[8px] italic text-slate-700 truncate max-w-[100px]">
                                {row.catatan_sidang || '-'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                )}

                {/* 5. CATATAN & TANDA TANGAN RESMI (HANYA HALAMAN TERAKHIR) */}
                {sheet.isLastPage && (
                  <>
                    {docType === 'DAFTAR_HADIR' ? (
                      <div className="text-[9px] text-slate-600 mb-4 space-y-0.5">
                        <p className="font-semibold">* Dokumen ini merupakan bukti presensi resmi pelaksanaan Ujian Sidang Praktik Kerja Lapangan (PKL).</p>
                        <p>* Kehadiran dan tanda tangan digital terverifikasi secara elektronik melalui modul digitalisasi Absenta Hubin.</p>
                      </div>
                    ) : (
                      <div className="text-[9px] text-slate-600 mb-4 space-y-0.5">
                        <p className="font-semibold">* Kriteria Ketuntasan Minimal (KKM) Sidang PKL: 70,00.</p>
                        <p>* Siswa dengan status REVISI wajib menyelesaikan perbaikan laporan/portofolio paling lambat 7 hari kerja setelah tanggal ujian sidang.</p>
                      </div>
                    )}

                    <div className="space-y-4 pt-2 break-inside-avoid">
                      {docType === 'REKAP_PENGUJI' || docType === 'DAFTAR_HADIR' ? (
                        <>
                          {/* Baris 1: Kiri (Kaprog) & Kanan (Guru Penguji + Titimangsa) - Simetris Anti-Geclok */}
                          <div className="flex items-stretch justify-between w-full text-[10.5px]">
                            <div className={cn("text-left flex flex-col justify-between", pageOrientation === 'portrait' ? "w-[75mm]" : "w-[85mm]")}>
                              <div>
                                <p className="font-semibold text-slate-700">Mengetahui,</p>
                                <p className="font-bold uppercase tracking-tight">
                                  Ketua Program Keahlian
                                </p>
                                <p className="text-[9.5px] text-slate-600 font-medium leading-tight">
                                  {displayJurusanTitle}
                                </p>
                              </div>
                              {renderSignatureBox('KAPROG', 'Ketua Program Keahlian', 'left', pageOrientation === 'portrait' ? 18 : 22)}
                              <div className="pt-1">
                                <p className="font-bold underline uppercase text-slate-900">
                                  {customSigners.kaprog.nama}
                                </p>
                                <p className="text-[9.5px] text-slate-600 font-mono">
                                  NIP. {customSigners.kaprog.nip || '-'}
                                </p>
                              </div>
                            </div>

                            <div className={cn("text-right flex flex-col justify-between", pageOrientation === 'portrait' ? "w-[75mm]" : "w-[85mm]")}>
                              <div>
                                <p className="text-slate-700">
                                  {titimangsaCity}, {titimangsaDateFormatted}
                                </p>
                                <p className="font-bold uppercase tracking-tight">
                                  Guru Penguji Sidang PKL
                                </p>
                                <p className="text-[9.5px] text-transparent select-none leading-tight pointer-events-none" aria-hidden="true">
                                  &nbsp;
                                </p>
                              </div>
                              {renderSignatureBox('PENGUJI', 'Guru Penguji Sidang PKL', 'right', pageOrientation === 'portrait' ? 18 : 22)}
                              <div className="pt-1">
                                <p className="font-bold underline uppercase text-slate-900">
                                  {customSigners.penguji.nama}
                                </p>
                                <p className="text-[9.5px] text-slate-600 font-mono">
                                  NIP. {customSigners.penguji.nip || '-'}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col items-center justify-center text-center w-full pt-1">
                            <div className={cn(pageOrientation === 'portrait' ? "w-[85mm]" : "w-[95mm]")}>
                              <div>
                                <p className="font-semibold text-slate-700">Mengetahui,</p>
                                <p className="font-bold uppercase tracking-tight">
                                  Kepala Sekolah
                                </p>
                              </div>
                              {renderSignatureBox('KEPSEK', 'Kepala Sekolah', 'center', pageOrientation === 'portrait' ? 18 : 22)}
                              <div className="pt-1">
                                <p className="font-bold underline uppercase text-slate-900">
                                  {customSigners.kepsek.nama}
                                </p>
                                <p className="text-[9.5px] text-slate-600 font-mono">
                                  NIP. {customSigners.kepsek.nip || '-'}
                                </p>
                              </div>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          {/* REKAP JURUSAN: Kiri (Waka Hubin) & Kanan (Kaprog + Titimangsa) - Simetris Anti-Geclok */}
                          <div className="flex items-stretch justify-between w-full text-[10.5px]">
                            <div className={cn("text-left flex flex-col justify-between", pageOrientation === 'portrait' ? "w-[75mm]" : "w-[85mm]")}>
                              <div>
                                <p className="font-semibold text-slate-700">Mengetahui,</p>
                                <p className="font-bold uppercase tracking-tight">
                                  Wakil Kepala Sekolah Bidang Hubin
                                </p>
                                <p className="text-[9.5px] text-transparent select-none leading-tight pointer-events-none" aria-hidden="true">
                                  &nbsp;
                                </p>
                              </div>
                              {renderSignatureBox('WAKA_HUBIN', 'Wakil Kepala Sekolah Bidang Hubin', 'left', pageOrientation === 'portrait' ? 18 : 22)}
                              <div className="pt-1">
                                <p className="font-bold underline uppercase text-slate-900">
                                  {customSigners.wakaHubin.nama}
                                </p>
                                <p className="text-[9.5px] text-slate-600 font-mono">
                                  NIP. {customSigners.wakaHubin.nip || '-'}
                                </p>
                              </div>
                            </div>

                            <div className={cn("text-right flex flex-col justify-between", pageOrientation === 'portrait' ? "w-[75mm]" : "w-[85mm]")}>
                              <div>
                                <p className="text-slate-700">
                                  {titimangsaCity}, {titimangsaDateFormatted}
                                </p>
                                <p className="font-bold uppercase tracking-tight">
                                  Ketua Program Keahlian
                                </p>
                                <p className="text-[9.5px] text-slate-600 font-medium leading-tight">
                                  {displayJurusanTitle}
                                </p>
                              </div>
                              {renderSignatureBox('KAPROG', 'Ketua Program Keahlian', 'right', pageOrientation === 'portrait' ? 18 : 22)}
                              <div className="pt-1">
                                <p className="font-bold underline uppercase text-slate-900">
                                  {customSigners.kaprog.nama}
                                </p>
                                <p className="text-[9.5px] text-slate-600 font-mono">
                                  NIP. {customSigners.kaprog.nip || '-'}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col items-center justify-center text-center w-full pt-1">
                            <div className={cn(pageOrientation === 'portrait' ? "w-[85mm]" : "w-[95mm]")}>
                              <div>
                                <p className="font-semibold text-slate-700">Mengetahui / Menyetujui,</p>
                                <p className="font-bold uppercase tracking-tight">
                                  Kepala Sekolah
                                </p>
                              </div>
                              {renderSignatureBox('KEPSEK', 'Kepala Sekolah', 'center', pageOrientation === 'portrait' ? 18 : 22)}
                              <div className="pt-1">
                                <p className="font-bold underline uppercase text-slate-900">
                                  {customSigners.kepsek.nama}
                                </p>
                                <p className="text-[9.5px] text-slate-600 font-mono">
                                  NIP. {customSigners.kepsek.nip || '-'}
                                </p>
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}
              </PrintDocumentSheet>
            ))
          )}
        </div>
      </UniversalDocumentModal>

      {/* ========================================================================= */}
      {/* MODAL 1: FORM PENGATURAN NASKAH BERITA ACARA SIDANG PKL                   */}
      {/* ========================================================================= */}
      {showEditBeritaAcara && (
        <Modal
          isOpen={showEditBeritaAcara}
          onClose={() => setShowEditBeritaAcara(false)}
          title="Pengaturan Naskah Berita Acara Sidang PKL"
          size="md"
          zIndex={200}
        >
          <div className="p-6 space-y-4">
            <p className="text-xs text-slate-500">
              Sesuaikan nomor surat, jadwal, lokasi, dan catatan kejadian khusus untuk naskah Berita Acara resmi.
            </p>

            <div className="space-y-3">
              <div>
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nomor Surat Berita Acara
                </Label>
                <Input
                  value={beritaAcaraConfig.nomorSurat}
                  onChange={(e) =>
                    setBeritaAcaraConfig((prev) => ({ ...prev, nomorSurat: e.target.value }))
                  }
                  className="h-8 text-xs mt-1"
                  placeholder="Contoh: 421.5 / 042 / Hubin-PKL / 2026"
                />
              </div>

              <div className="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[11px] text-indigo-800 dark:text-indigo-200 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHariTanggalCustom ? 'Menggunakan tanggal kustom manual' : resolvedExecutionDate.sourceLabel}</span>
                </div>
                {isHariTanggalCustom && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIsHariTanggalCustom(false)}
                    className="h-6 px-2 text-[10px] font-bold"
                  >
                    Gunakan Tanggal Pelaksanaan
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Hari &amp; Tanggal Sidang
                  </Label>
                  <Input
                    type="date"
                    value={isHariTanggalCustom ? customDateIso : resolvedExecutionDate.latestDateIso}
                    onChange={(e) => {
                      const val = e.target.value;
                      const picked = parseSafeDate(val);
                      if (!picked) return;
                      setCustomDateIso(val);
                      setIsHariTanggalCustom(true);
                      setBeritaAcaraConfig((prev) => ({
                        ...prev,
                        hariTanggal: formatHariTanggalIndo(picked),
                      }));
                    }}
                    className="h-8 text-xs"
                    title="Pilih cepat tanggal pelaksanaan sidang"
                  />
                  <Input
                    value={beritaAcaraConfig.hariTanggal}
                    onChange={(e) => {
                      setIsHariTanggalCustom(true);
                      setBeritaAcaraConfig((prev) => ({ ...prev, hariTanggal: e.target.value }));
                    }}
                    className="h-8 text-xs"
                    placeholder="Contoh: Senin, 17 November 2026"
                  />
                </div>
                <div>
                  <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Waktu / Sesi Pelaksanaan
                  </Label>
                  <Input
                    value={beritaAcaraConfig.waktuSidang}
                    onChange={(e) =>
                      setBeritaAcaraConfig((prev) => ({ ...prev, waktuSidang: e.target.value }))
                    }
                    className="h-8 text-xs mt-1.5"
                    placeholder="Contoh: 08.00 s.d 15.30 WIB"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Ruang / Tempat Ujian
                </Label>
                <Input
                  value={beritaAcaraConfig.ruangSidang}
                  onChange={(e) =>
                    setBeritaAcaraConfig((prev) => ({ ...prev, ruangSidang: e.target.value }))
                  }
                  className="h-8 text-xs mt-1"
                  placeholder="Contoh: Ruang Sidang Hubin / Lab Komputer"
                />
              </div>

              <div>
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Catatan Pelaksanaan & Kejadian Khusus
                </Label>
                <textarea
                  value={beritaAcaraConfig.catatanPelaksanaan}
                  onChange={(e) =>
                    setBeritaAcaraConfig((prev) => ({ ...prev, catatanPelaksanaan: e.target.value }))
                  }
                  rows={3}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 mt-1"
                  placeholder="Catatan pelaksanaan sidang..."
                />
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={beritaAcaraConfig.includeLampiran}
                    onChange={(e) =>
                      setBeritaAcaraConfig((prev) => ({ ...prev, includeLampiran: e.target.checked }))
                    }
                    className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                  />
                  <span>Sertakan Lembar Lampiran (Daftar Peserta & Nilai Ujian Sidang PKL)</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end pt-3">
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setShowEditBeritaAcara(false);
                  toast.success('Pengaturan Berita Acara berhasil diperbarui.');
                }}
              >
                Simpan & Terapkan
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: EDIT PENANDATANGAN (PLT / PENGGANTI)                              */}
      {/* ========================================================================= */}
      {showEditSigners && (
        <Modal
          isOpen={showEditSigners}
          onClose={() => setShowEditSigners(false)}
          title="Sesuaikan Pejabat Penandatangan"
          size="md"
          zIndex={200}
        >
          <div className="p-6 space-y-5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <p className="text-xs text-slate-500">
                Gunakan formulir ini untuk mengubah nama atau NIP penandatangan sementara jika ada Plt/Pengganti.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetSigners}
                className="text-xs gap-1 h-7 text-indigo-600"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Sistem
              </Button>
            </div>

            {/* Form Kaprog */}
            <div className="space-y-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Ketua Program Keahlian ({displayJurusanTitle})
              </Label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[10px] text-slate-500">Nama Lengkap & Gelar</span>
                  <Input
                    value={customSigners.kaprog.nama}
                    onChange={(e) =>
                      setCustomSigners((prev) => ({
                        ...prev,
                        kaprog: { ...prev.kaprog, nama: e.target.value },
                      }))
                    }
                    className="h-8 text-xs"
                    placeholder="Nama Kaprog..."
                  />
                </div>
                <div>
                  <span className="text-[10px] text-slate-500">NIP / NUPTK</span>
                  <Input
                    value={customSigners.kaprog.nip}
                    onChange={(e) =>
                      setCustomSigners((prev) => ({
                        ...prev,
                        kaprog: { ...prev.kaprog, nip: e.target.value },
                      }))
                    }
                    className="h-8 text-xs"
                    placeholder="NIP Kaprog..."
                  />
                </div>
              </div>
              <DigitalSignatureField
                label="Tanda Tangan Digital Kaprog"
                penName={customSigners.kaprog.nama}
                value={signatureKaprog}
                onChange={(val) => handleSaveSignature('KAPROG', val)}
              />
            </div>

            {/* Form Guru Penguji */}
            {(docType === 'BERITA_ACARA' || docType === 'REKAP_PENGUJI' || docType === 'DAFTAR_HADIR') && (
              <div className="space-y-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Guru Penguji Sidang PKL
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-slate-500">Nama Penguji</span>
                    <Input
                      value={customSigners.penguji.nama}
                      onChange={(e) =>
                        setCustomSigners((prev) => ({
                          ...prev,
                          penguji: { ...prev.penguji, nama: e.target.value },
                        }))
                      }
                      className="h-8 text-xs"
                      placeholder="Nama Penguji..."
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">NIP Penguji</span>
                    <Input
                      value={customSigners.penguji.nip}
                      onChange={(e) =>
                        setCustomSigners((prev) => ({
                          ...prev,
                          penguji: { ...prev.penguji, nip: e.target.value },
                        }))
                      }
                      className="h-8 text-xs"
                      placeholder="NIP Penguji..."
                    />
                  </div>
                </div>
                <DigitalSignatureField
                  label="Tanda Tangan Digital Guru Penguji"
                  penName={customSigners.penguji.nama}
                  value={signaturePenguji}
                  onChange={(val) => handleSaveSignature('PENGUJI', val)}
                />
              </div>
            )}

            {/* Form Waka Hubin */}
            {docType === 'REKAP_JURUSAN' && (
              <div className="space-y-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Wakil Kepala Sekolah Bidang Hubin
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-slate-500">Nama Waka Hubin</span>
                    <Input
                      value={customSigners.wakaHubin.nama}
                      onChange={(e) =>
                        setCustomSigners((prev) => ({
                          ...prev,
                          wakaHubin: { ...prev.wakaHubin, nama: e.target.value },
                        }))
                      }
                      className="h-8 text-xs"
                      placeholder="Nama Waka Hubin..."
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">NIP Waka Hubin</span>
                    <Input
                      value={customSigners.wakaHubin.nip}
                      onChange={(e) =>
                        setCustomSigners((prev) => ({
                          ...prev,
                          wakaHubin: { ...prev.wakaHubin, nip: e.target.value },
                        }))
                      }
                      className="h-8 text-xs"
                      placeholder="NIP Waka Hubin..."
                    />
                  </div>
                </div>
                <DigitalSignatureField
                  label="Tanda Tangan Digital Waka Hubin"
                  penName={customSigners.wakaHubin.nama}
                  value={signatureWakaHubin}
                  onChange={(val) => handleSaveSignature('WAKA_HUBIN', val)}
                />
              </div>
            )}

            {/* Form Kepala Sekolah */}
            <div className="space-y-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Kepala Sekolah
              </Label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-slate-500">Nama Kepala Sekolah</span>
                    <Input
                      value={customSigners.kepsek.nama}
                      onChange={(e) =>
                        setCustomSigners((prev) => ({
                          ...prev,
                          kepsek: { ...prev.kepsek, nama: e.target.value },
                        }))
                      }
                      className="h-8 text-xs"
                      placeholder="Nama Kepala Sekolah..."
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500">NIP Kepala Sekolah</span>
                    <Input
                      value={customSigners.kepsek.nip}
                      onChange={(e) =>
                        setCustomSigners((prev) => ({
                          ...prev,
                          kepsek: { ...prev.kepsek, nip: e.target.value },
                        }))
                      }
                      className="h-8 text-xs"
                      placeholder="NIP Kepala Sekolah..."
                    />
                  </div>
                </div>
                <DigitalSignatureField
                  label="Tanda Tangan Digital Kepala Sekolah"
                  penName={customSigners.kepsek.nama}
                  value={signatureKepsek}
                  onChange={(val) => handleSaveSignature('KEPSEK', val)}
                />
              </div>

            <div className="flex justify-end pt-2">
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setShowEditSigners(false);
                  toast.success('Data penandatangan dan tanda tangan digital berhasil diterapkan.');
                }}
              >
                Terapkan Perubahan
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: PAD TANDA TANGAN DIGITAL INTERAKTIF (CANVAS + UPLOAD ALTERNATIF)  */}
      {/* ========================================================================= */}
      {activeSigningTarget && (
        <DigitalSignaturePadModal
          isOpen={Boolean(activeSigningTarget)}
          onClose={() => setActiveSigningTarget(null)}
          title={`Tanda Tangan Digital • ${
            activeSigningTarget === 'PENGUJI'
              ? 'Guru Penguji Sidang PKL'
              : activeSigningTarget === 'KAPROG'
              ? 'Ketua Program Keahlian'
              : activeSigningTarget === 'WAKA_HUBIN'
              ? 'Wakasek Bidang Hubin'
              : 'Kepala Sekolah'
          }`}
          subtitle={
            activeSigningTarget === 'PENGUJI'
              ? customSigners.penguji.nama
              : activeSigningTarget === 'KAPROG'
              ? customSigners.kaprog.nama
              : activeSigningTarget === 'WAKA_HUBIN'
              ? customSigners.wakaHubin.nama
              : customSigners.kepsek.nama
          }
          penName={
            activeSigningTarget === 'PENGUJI'
              ? customSigners.penguji.nama
              : activeSigningTarget === 'KAPROG'
              ? customSigners.kaprog.nama
              : activeSigningTarget === 'WAKA_HUBIN'
              ? customSigners.wakaHubin.nama
              : customSigners.kepsek.nama
          }
          initialSignature={
            activeSigningTarget === 'PENGUJI'
              ? signaturePenguji
              : activeSigningTarget === 'KAPROG'
              ? signatureKaprog
              : activeSigningTarget === 'WAKA_HUBIN'
              ? signatureWakaHubin
              : signatureKepsek
          }
          allowUploadAlternative={true}
          onSave={(base64) => {
            handleSaveSignature(activeSigningTarget, base64);
            setActiveSigningTarget(null);
          }}
        />
      )}
    </>
  );
};

export default PklSidangCetakModal;
