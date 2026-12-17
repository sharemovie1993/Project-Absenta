import React, { useMemo } from 'react';
import {
  PrintDocumentSheet,
  UniversalDocumentSignatures,
  PrintHeader,
  usePrintHeaderData,
} from '@/components/ui/PrintHeader';
import type { MapelMatrixData } from './MapelMultiChannelMatrixTable';
import type { RekapSemesterSiswaData, SemesterChannelBucket } from '@/api/attendanceGerbang.api';
import { PersonPhoto } from '@/components/ui/PersonPhoto';

export interface TrackingSiswaDocumentSheetProps {
  siswaNama: string;
  siswaNis: string;
  siswaFoto?: string | null;
  includeOrtuTtd?: boolean;
  kelasId?: string;
  kelasNama?: string;
  jurusanNama?: string;
  tahunPelajaran?: string;
  tahunPelajaranId?: string;
  semesterId?: string;
  bulan: string; // YYYY-MM
  viewMode?: 'MATRIX' | 'SEMESTER';
  semesterData?: RekapSemesterSiswaData;
  matrixData?: MapelMatrixData;
  channelSummary?: {
    gerbang?: {
      total_hadir: number;
      total_terlambat: number;
      total_tap_gantung: number;
    };
    pembiasaan?: {
      total_hadir: number;
      total_alpa: number;
    };
    kbm?: {
      persentase: number;
      total_sesi: number;
      hadir_sesi: number;
      alpa_sesi: number;
    };
    pkl?: {
      is_active: boolean;
      total_hadir: number;
      mitra_nama?: string | null;
    };
    anomali_count?: number;
  };
  orientation?: 'portrait' | 'landscape';
  showLogoDaerah?: boolean;
  showLogoSekolah?: boolean;
  customWalasNama?: string;
  customWalasNip?: string;
  customOrtuNama?: string;
  customKepsekNama?: string;
  customKepsekNip?: string;
  customTitimangsa?: string;
  waliKelasNama?: string;
  waliKelasNip?: string;
  selectedDate?: string;
  onDateClick?: (date: string) => void;
}

const EXACT_COLOR: React.CSSProperties = {
  WebkitPrintColorAdjust: 'exact',
  printColorAdjust: 'exact',
};

const pctTone = (pct: number): { bg: string; fg: string } => {
  if (pct >= 85) return { bg: '#d1fae5', fg: '#065f46' };
  if (pct >= 70) return { bg: '#fef3c7', fg: '#92400e' };
  return { bg: '#fee2e2', fg: '#991b1b' };
};

export const TrackingSiswaDocumentSheet: React.FC<TrackingSiswaDocumentSheetProps> = ({
  siswaNama,
  siswaNis,
  siswaFoto,
  includeOrtuTtd = false,
  kelasId,
  kelasNama = 'Kelas',
  jurusanNama,
  tahunPelajaran = '2026/2027',
  tahunPelajaranId,
  semesterId,
  bulan,
  viewMode = 'MATRIX',
  semesterData,
  matrixData,
  channelSummary,
  orientation = 'landscape',
  showLogoDaerah = true,
  showLogoSekolah = true,
  customWalasNama: propWalasNama,
  customWalasNip: propWalasNip,
  customOrtuNama = 'Orang Tua / Wali Siswa',
  customKepsekNama: propKepsekNama,
  customKepsekNip: propKepsekNip,
  customTitimangsa: propTitimangsa,
  waliKelasNama = 'Wali Kelas',
  waliKelasNip = '',
  selectedDate,
  onDateClick,
}) => {
  // Hook SSOT Kop Surat Dinas & Sekolah
  const { tenantInfo, rawSekolah } = usePrintHeaderData();
  const sekolahMeta = rawSekolah as unknown as {
    kepala_sekolah?: string;
    nama_kepala_sekolah?: string;
    nip_kepala?: string;
    nip_kepala_sekolah?: string;
    kota?: string;
    kabupaten?: string;
  } | null;
  const tenantMeta = tenantInfo as unknown as {
    gerbang_enabled?: boolean;
    nama_kepsek?: string;
  } | null;
  const isGerbangEnabled = tenantMeta?.gerbang_enabled !== false;
  const rawKepsekNama =
    sekolahMeta?.kepala_sekolah ||
    sekolahMeta?.nama_kepala_sekolah ||
    tenantMeta?.nama_kepsek ||
    'Kepala Sekolah';
  const rawNipKepsek =
    sekolahMeta?.nip_kepala || sekolahMeta?.nip_kepala_sekolah || '';
  const rawKotaSekolah =
    sekolahMeta?.kota || sekolahMeta?.kabupaten || 'Purwakarta';
  const rawTanggal = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const activeWalasNama = propWalasNama || waliKelasNama || '';
  const activeWalasNip = propWalasNip ?? waliKelasNip;
  const activeKepsekNama = propKepsekNama || rawKepsekNama;
  const activeKepsekNip = propKepsekNip ?? rawNipKepsek;
  const activeTitimangsa = propTitimangsa || `${rawKotaSekolah}, ${rawTanggal}`;

  const cleanWalasOverride =
    activeWalasNama && activeWalasNama.trim() !== '' && activeWalasNama.trim() !== 'Wali Kelas'
      ? activeWalasNama
      : undefined;
  const cleanKepsekOverride =
    activeKepsekNama && activeKepsekNama.trim() !== '' && activeKepsekNama.trim() !== 'Kepala Sekolah'
      ? activeKepsekNama
      : undefined;

  // Format Bulan Bahasa Indonesia
  const bulanFormatted = useMemo(() => {
    if (!bulan) return 'Bulan Berjalan';
    if (/^\d{4}-\d{2}/.test(bulan)) {
      const [y, m] = bulan.split('-');
      const date = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
      return date.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    }
    return bulan;
  }, [bulan]);

  const records = matrixData?.records || [];
  const mapelList = matrixData?.mapel_list || [];
  const summaryPerMapel = matrixData?.summary_per_mapel || {};

  const rowCount =
    viewMode === 'SEMESTER'
      ? (semesterData?.subjects?.length || 0) + (isGerbangEnabled && semesterData?.gerbang ? 2 : 0) + 2
      : mapelList.length + (isGerbangEnabled ? 3 : 0) + 4;
  const isCompactLandscape = orientation === 'landscape' && rowCount >= 11;

  return (
    <PrintDocumentSheet
      pageNumber={1}
      totalPages={1}
      orientation={orientation}
      compactFooter={true}
      className={isCompactLandscape ? '!px-7 !py-4' : '!px-8 !py-5'}
      footerText={`Laporan Presensi Multi-Channel Siswa: ${siswaNama} (${siswaNis || '-'}) — Dicetak otomatis via Absenta.ID Super Smart School`}
    >
      <div className={isCompactLandscape ? 'space-y-1.5 text-slate-900' : 'space-y-2 text-slate-900'} style={EXACT_COLOR}>
        {/* 1. KOP SURAT DINAS & SEKOLAH */}
        <PrintHeader
          variant={orientation}
          showLogoDaerah={showLogoDaerah}
          showLogoSekolah={showLogoSekolah}
          className={isCompactLandscape ? '!mb-1 !pb-1' : '!mb-2 !pb-1.5'}
        />

        {/* 2. JUDUL DOKUMEN & SUBJUDUL */}
        <div className={isCompactLandscape ? 'text-center py-0.5' : 'text-center py-1'}>
          <h3 className={isCompactLandscape ? 'text-[12px] font-black uppercase tracking-wider underline' : 'text-[13px] font-black uppercase tracking-wider underline'}>
            {viewMode === 'SEMESTER'
              ? 'LEMBAR AKUMULASI PRESENSI 1 SEMESTER SISWA'
              : 'LEMBAR PELACAKAN PRESENSI MULTI-CHANNEL SISWA'}
          </h3>
          <p className="text-[9.5px] font-bold uppercase text-slate-600">
            {viewMode === 'SEMESTER'
              ? `Semester: ${semesterData?.semester_nama || 'Semester Aktif'} | Tahun Pelajaran: ${tahunPelajaran}`
              : `Periode: ${bulanFormatted} | Tahun Pelajaran: ${tahunPelajaran}`}
          </p>
        </div>

        {/* 3. IDENTITAS SISWA & RINGKASAN METRIK */}
        <div className="grid grid-cols-[1.2fr_1.8fr] gap-2 p-1.5 bg-slate-50 border border-slate-400 rounded-lg text-[9px]">
          {/* Profil */}
          <div className="flex items-center gap-2.5 min-w-0">
            <PersonPhoto
              name={siswaNama}
              foto={siswaFoto}
              variant="portrait"
              size="sm"
              className={
                isCompactLandscape
                  ? '!w-9 !h-11 !rounded-md border-slate-400'
                  : '!w-11 !h-14 !rounded-md border-slate-400'
              }
            />
            <div className="space-y-0.5 min-w-0">
              <div className="flex">
                <span className="w-24 shrink-0 font-bold">Nama Siswa</span>
                <span className="font-black uppercase break-words leading-tight">: {siswaNama}</span>
              </div>
              <div className="flex">
                <span className="w-24 shrink-0 font-bold">NIS / NISN</span>
                <span className="font-mono">: {siswaNis || '-'}</span>
              </div>
              <div className="flex">
                <span className="w-24 shrink-0 font-bold">Kelas / Rombel</span>
                <span className="break-words leading-tight">
                  : {kelasNama} {jurusanNama ? `(${jurusanNama})` : ''}
                </span>
              </div>
            </div>
          </div>

          {/* Rekap Multi-Channel KPI */}
          {viewMode === 'SEMESTER' ? (
            <div className="grid grid-cols-4 gap-1 text-center border-l border-slate-400 pl-2">
              <div className="p-1 bg-white border border-slate-300 rounded">
                <div className="text-[7.5px] font-bold text-slate-500 uppercase">Sesi KBM</div>
                <div className="text-[9.5px] font-black">{semesterData?.summary.persentase_kehadiran ?? 100}%</div>
                <div className="text-[7px] text-slate-500">
                  {(semesterData?.summary.hadir ?? 0) + (semesterData?.summary.terlambat ?? 0)}/{semesterData?.summary.total_hari_efektif ?? 0} JP
                </div>
              </div>
              <div className="p-1 bg-white border border-slate-300 rounded">
                <div className="text-[7.5px] font-bold text-slate-500 uppercase">Pembiasaan</div>
                <div className="text-[9.5px] font-black">{semesterData?.pembiasaan.persentase ?? 100}%</div>
                <div className="text-[7px] text-slate-500">
                  {(semesterData?.pembiasaan.hadir ?? 0) + (semesterData?.pembiasaan.terlambat ?? 0)}/{semesterData?.pembiasaan.total ?? 0} Sesi
                </div>
              </div>
              <div className="p-1 bg-white border border-slate-300 rounded">
                <div className="text-[7.5px] font-bold text-slate-500 uppercase">Sakit / Izin</div>
                <div className="text-[9.5px] font-black">
                  {semesterData?.summary.sakit ?? 0} S / {semesterData?.summary.izin ?? 0} I
                </div>
                <div className="text-[7px] text-slate-500">1 Semester</div>
              </div>
              <div className="p-1 bg-white border border-slate-300 rounded">
                <div className="text-[7.5px] font-bold text-slate-500 uppercase">Total Alpa</div>
                <div className="text-[9.5px] font-black">{semesterData?.summary.alpa ?? 0} Sesi</div>
                <div className="text-[7px] text-slate-500">Tanpa Ket.</div>
              </div>
            </div>
          ) : (
          <div className="grid grid-cols-4 gap-1 text-center border-l border-slate-400 pl-2">
            <div className="p-1 bg-white border border-slate-300 rounded">
              <div className="text-[7.5px] font-bold text-slate-500 uppercase">Gerbang</div>
              <div className="text-[9.5px] font-black">{channelSummary?.gerbang?.total_hadir ?? 0} H</div>
              <div className="text-[7px] text-slate-500">{channelSummary?.gerbang?.total_terlambat ?? 0} Telat</div>
            </div>
            <div className="p-1 bg-white border border-slate-300 rounded">
              <div className="text-[7.5px] font-bold text-slate-500 uppercase">Pembiasaan</div>
              <div className="text-[9.5px] font-black">{channelSummary?.pembiasaan?.total_hadir ?? 0} Sesi</div>
              <div className="text-[7px] text-slate-500">{channelSummary?.pembiasaan?.total_alpa ?? 0} Alpa</div>
            </div>
            <div className="p-1 bg-white border border-slate-300 rounded">
              <div className="text-[7.5px] font-bold text-slate-500 uppercase">Sesi KBM</div>
              <div className="text-[9.5px] font-black">{channelSummary?.kbm?.persentase ?? 100}%</div>
              <div className="text-[7px] text-slate-500">
                {channelSummary?.kbm?.hadir_sesi ?? 0}/{channelSummary?.kbm?.total_sesi ?? 0} JP
              </div>
            </div>
            <div className="p-1 bg-white border border-slate-300 rounded">
              <div className="text-[7.5px] font-bold text-slate-500 uppercase">DU/DI PKL</div>
              <div className="text-[9.5px] font-black">
                {channelSummary?.pkl?.is_active ? `${channelSummary.pkl.total_hadir} H` : 'Non-PKL'}
              </div>
              <div className="text-[7px] text-slate-500 break-words">
                {channelSummary?.pkl?.is_active ? (channelSummary.pkl.mitra_nama || 'DU/DI') : 'Normal'}
              </div>
            </div>
          </div>
          )}
        </div>

        {/* 4. TABEL MATRIKS MULTI-CHANNEL (31 HARI ATAU 1 SEMESTER) */}
        <div className="overflow-x-auto">
          {viewMode === 'SEMESTER' && semesterData ? (
            <table className={isCompactLandscape ? 'w-full border-collapse border border-slate-500 text-[7.5px] leading-tight' : 'w-full border-collapse border border-slate-500 text-[8px] leading-tight'}>
              <thead>
                <tr className="bg-slate-100 font-bold text-center">
                  <th className="border border-slate-500 px-2 py-1 text-left w-48 uppercase">
                    Channel / Mata Pelajaran
                  </th>
                  {semesterData.months?.map((mKey) => {
                    const [yy, mm] = mKey.split('-');
                    const mName = new Date(Number(yy), Number(mm) - 1, 1)
                      .toLocaleDateString('id-ID', { month: 'short' })
                      .toUpperCase();
                    return (
                      <th key={mKey} className="border border-slate-500 px-1 py-0.5">
                        <div>{mName}</div>
                        <div className="text-[6.5px] font-normal text-slate-600">{yy}</div>
                      </th>
                    );
                  })}
                  <th className="border border-slate-500 px-2 py-1 w-24 uppercase">
                    Total 1 Sem
                  </th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const mCount = semesterData.months?.length || 0;
                  const cellPad = isCompactLandscape ? 'px-1 py-[2px]' : 'px-1 py-1';
                  const namePad = isCompactLandscape ? 'px-2 py-[2px] pl-3 font-medium' : 'px-2 py-1 pl-3 font-medium';
                  const renderPrintCell = (b?: SemesterChannelBucket) => {
                    if (!b || b.total === 0) return <span className="text-slate-400">-</span>;
                    const hadirEff = b.hadir + b.terlambat;
                    const tone = pctTone(b.persentase);
                    if (isCompactLandscape) {
                      return (
                        <span
                          className="inline-flex items-center justify-center gap-1 rounded px-1.5 py-[1px] leading-tight"
                          style={{ backgroundColor: tone.bg, color: tone.fg, ...EXACT_COLOR }}
                        >
                          <span className="font-black">{b.persentase}%</span>
                          <span className="text-[6.5px] opacity-90">
                            ({hadirEff}/{b.total}{b.alpa > 0 ? `·${b.alpa}A` : ''})
                          </span>
                        </span>
                      );
                    }
                    return (
                      <div
                        className="rounded px-1 py-0.5"
                        style={{ backgroundColor: tone.bg, color: tone.fg, ...EXACT_COLOR }}
                      >
                        <div className="font-black">{b.persentase}%</div>
                        <div className="text-[6.5px]">
                          {hadirEff}/{b.total}
                          {b.alpa > 0 ? ` · ${b.alpa}A` : ''}
                        </div>
                      </div>
                    );
                  };
                  const renderPrintTotal = (b?: SemesterChannelBucket) => {
                    if (!b || b.total === 0) return '0/0 (100%)';
                    const tone = pctTone(b.persentase);
                    return (
                      <span
                        className="inline-block rounded px-1.5 py-[1px]"
                        style={{ backgroundColor: tone.bg, color: tone.fg, ...EXACT_COLOR }}
                      >
                        {`${b.hadir + b.terlambat}/${b.total} (${b.persentase}%)`}
                      </span>
                    );
                  };

                  return (
                    <>
                      {isGerbangEnabled && semesterData.gerbang && (
                        <>
                          <tr className="bg-slate-100 font-bold">
                            <td colSpan={mCount + 2} className="border border-slate-500 px-2 py-0.5 text-[7px] uppercase">
                              1. Pintu Gerbang Sekolah
                            </td>
                          </tr>
                          <tr>
                            <td className={`border border-slate-500 ${namePad}`}>
                              Tap Masuk Gerbang
                            </td>
                            {semesterData.months?.map((mKey) => (
                              <td key={`pg-${mKey}`} className={`border border-slate-500 ${cellPad} text-center`}>
                                {renderPrintCell(semesterData.gerbang?.by_month?.[mKey])}
                              </td>
                            ))}
                            <td className={`border border-slate-500 ${cellPad} text-center font-bold`}>
                              {renderPrintTotal(semesterData.gerbang)}
                            </td>
                          </tr>
                        </>
                      )}

                      <tr className="bg-slate-100 font-bold">
                        <td colSpan={mCount + 2} className="border border-slate-500 px-2 py-0.5 text-[7px] uppercase">
                          {isGerbangEnabled ? '2.' : '1.'} Pembiasaan &amp; Kegiatan
                        </td>
                      </tr>
                      <tr>
                        <td className={`border border-slate-500 ${namePad}`}>
                          Sesi Kegiatan / Pembiasaan
                        </td>
                        {semesterData.months?.map((mKey) => (
                          <td key={`pp-${mKey}`} className={`border border-slate-500 ${cellPad} text-center`}>
                            {renderPrintCell(semesterData.pembiasaan?.by_month?.[mKey])}
                          </td>
                        ))}
                        <td className={`border border-slate-500 ${cellPad} text-center font-bold`}>
                          {renderPrintTotal(semesterData.pembiasaan)}
                        </td>
                      </tr>

                      <tr className="bg-slate-100 font-bold">
                        <td colSpan={mCount + 2} className="border border-slate-500 px-2 py-0.5 text-[7px] uppercase">
                          {isGerbangEnabled ? '3.' : '2.'} Sesi Belajar KBM per Mata Pelajaran
                        </td>
                      </tr>
                      {semesterData.subjects?.map((sub) => (
                        <tr key={sub.mapel_id}>
                          <td className={`border border-slate-500 ${namePad}`}>
                            {sub.nama_mapel}
                          </td>
                          {semesterData.months?.map((mKey) => (
                            <td key={`ps-${sub.mapel_id}-${mKey}`} className={`border border-slate-500 ${cellPad} text-center`}>
                              {renderPrintCell(sub.by_month?.[mKey])}
                            </td>
                          ))}
                          <td className={`border border-slate-500 ${cellPad} text-center font-bold`}>
                            {renderPrintTotal(sub)}
                          </td>
                        </tr>
                      ))}
                    </>
                  );
                })()}
              </tbody>
            </table>
          ) : (
          <table className="w-full border-collapse border border-slate-500 text-[7.5px] leading-tight">
            <thead>
              <tr className="bg-slate-100 font-bold text-center">
                <th className="border border-slate-500 px-1 py-1 text-left w-36 uppercase">
                  Channel / Mata Pelajaran
                </th>
                {records?.map((r) => {
                  const isSelected = selectedDate === r.date;
                  return (
                    <th
                      key={r.date}
                      onClick={() => onDateClick?.(r.date)}
                      className={`border border-slate-500 w-[18px] py-0.5 select-none ${
                        onDateClick ? 'cursor-pointer hover:bg-indigo-100 transition-colors' : ''
                      } ${
                        isSelected
                          ? 'bg-indigo-600 text-white font-black'
                          : r.is_weekend
                          ? 'bg-rose-50 text-rose-600'
                          : ''
                      }`}
                      title={onDateClick ? `Klik untuk melihat linimasa tanggal ${r.date}` : undefined}
                    >
                      <div>{String(r.day).padStart(2, '0')}</div>
                      <div className={`text-[6px] font-normal uppercase ${isSelected ? 'text-indigo-100' : 'text-slate-500'}`}>
                        {r.day_name.slice(0, 3)}
                      </div>
                    </th>
                  );
                })}
                <th className="border border-slate-500 px-1 py-1 w-14">
                  Rekap
                </th>
              </tr>
            </thead>
            <tbody>
              {/* ── KATEGORI 1: GERBANG ── */}
              {isGerbangEnabled && (
                <>
              <tr className="bg-slate-100 font-bold">
                <td
                  colSpan={records.length + 2}
                  className="border border-slate-500 px-1.5 py-0.5 text-indigo-700 text-[7px] uppercase tracking-wider"
                >
                  1. Pintu Gerbang Sekolah
                </td>
              </tr>
              <tr>
                <td className="border border-slate-500 px-1.5 py-0.5 font-medium pl-3">
                  Tap Masuk
                </td>
                {records?.map((r) => {
                  const status = r.gerbang?.datang_status;
                  const waktu = r.gerbang?.datang_waktu;
                  return (
                    <td
                      key={r.date}
                      className={`border border-slate-500 text-center font-mono text-[6.5px] ${
                        r.is_weekend ? 'bg-slate-50' : ''
                      }`}
                    >
                      {status === 'HADIR' ? (
                        <span className="text-emerald-700 font-semibold">
                          {waktu ? waktu.slice(0, 5) : 'H'}
                        </span>
                      ) : status === 'TERLAMBAT' ? (
                        <span className="text-amber-700 font-bold">
                          {waktu ? waktu.slice(0, 5) : 'T'}
                        </span>
                      ) : (
                        <span className="text-slate-300">·</span>
                      )}
                    </td>
                  );
                })}
                <td className="border border-slate-500 text-center font-semibold">
                  {channelSummary?.gerbang?.total_hadir ?? 0} Hadir
                </td>
              </tr>
              <tr>
                <td className="border border-slate-500 px-1.5 py-0.5 font-medium pl-3">
                  Tap Pulang
                </td>
                {records?.map((r) => {
                  const status = r.gerbang?.pulang_status;
                  const waktu = r.gerbang?.pulang_waktu;
                  const isGantung = r.gerbang?.is_tap_gantung;
                  return (
                    <td
                      key={r.date}
                      className={`border border-slate-500 text-center font-mono text-[6.5px] ${
                        r.is_weekend ? 'bg-slate-50' : ''
                      }`}
                    >
                      {status === 'HADIR' ? (
                        <span className="text-emerald-700 font-semibold">
                          {waktu ? waktu.slice(0, 5) : 'H'}
                        </span>
                      ) : isGantung ? (
                        <span className="text-amber-700 font-bold" title="Tap Gantung">
                          !
                        </span>
                      ) : (
                        <span className="text-slate-300">·</span>
                      )}
                    </td>
                  );
                })}
                <td className="border border-slate-500 text-center text-[7px] text-slate-500">
                  {channelSummary?.gerbang?.total_tap_gantung ?? 0} Gantung
                </td>
              </tr>
                </>
              )}

              {/* ── KATEGORI 2: PEMBIASAAN ── */}
              <tr className="bg-slate-100 font-bold">
                <td
                  colSpan={records.length + 2}
                  className="border border-slate-500 px-1.5 py-0.5 text-emerald-700 text-[7px] uppercase tracking-wider"
                >
                  2. Pembiasaan Pagi (Dhuha / Upacara / Apel)
                </td>
              </tr>
              <tr>
                <td className="border border-slate-500 px-1.5 py-0.5 font-medium pl-3">
                  Presensi Pembiasaan
                </td>
                {records?.map((r) => {
                  const st = r.pembiasaan?.status;
                  return (
                    <td
                      key={r.date}
                      className={`border border-slate-500 text-center font-bold text-[7px] ${
                        r.is_weekend ? 'bg-slate-50' : ''
                      }`}
                    >
                      {st === 'HADIR' ? (
                        <span className="text-emerald-700">H</span>
                      ) : st === 'ALPA' ? (
                        <span className="text-rose-600">A</span>
                      ) : (
                        <span className="text-slate-300 font-normal">·</span>
                      )}
                    </td>
                  );
                })}
                <td className="border border-slate-500 text-center font-semibold">
                  {channelSummary?.pembiasaan?.total_hadir ?? 0} Sesi
                </td>
              </tr>

              {/* ── KATEGORI 3: SESI KBM PER MATA PELAJARAN ── */}
              <tr className="bg-slate-100 font-bold">
                <td
                  colSpan={records.length + 2}
                  className="border border-slate-500 px-1.5 py-0.5 text-amber-700 text-[7px] uppercase tracking-wider"
                >
                  3. Sesi Belajar KBM per Mata Pelajaran
                </td>
              </tr>
              {mapelList?.map((mapel) => {
                const stat = summaryPerMapel[mapel.id];
                return (
                  <tr key={mapel.id}>
                    <td className="border border-slate-500 px-1.5 py-0.5 pl-3 font-medium">
                      {mapel.nama_mapel}
                    </td>
                    {records?.map((r) => {
                      const sess = r.mapel_sessions[mapel.id];
                      if (!sess) {
                        return (
                          <td
                            key={r.date}
                            className={`border border-slate-500 text-center text-slate-300 font-mono text-[7px] ${
                              r.is_weekend ? 'bg-slate-50' : ''
                            }`}
                          >
                            ·
                          </td>
                        );
                      }
                      const st = sess.status?.toUpperCase() || 'H';
                      const isHadir = st === 'HADIR' || st === 'H';
                      const isTelat = st === 'TERLAMBAT' || st === 'T';
                      const isSakit = st === 'SAKIT' || st === 'S';
                      const isIzin = st === 'IZIN' || st === 'I';
                      const isAlpa = st === 'ALPA' || st === 'A';

                      return (
                        <td
                          key={r.date}
                          className={`border border-slate-500 text-center font-bold text-[7px] ${
                            r.is_weekend ? 'bg-slate-50' : ''
                          }`}
                        >
                          {isHadir ? (
                            <span className="text-emerald-700">H</span>
                          ) : isTelat ? (
                            <span className="text-amber-700">T</span>
                          ) : isSakit ? (
                            <span className="text-blue-700">S</span>
                          ) : isIzin ? (
                            <span className="text-sky-700">I</span>
                          ) : isAlpa ? (
                            <span className="text-rose-600">A</span>
                          ) : (
                            <span>{st.slice(0, 1)}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="border border-slate-500 text-center font-semibold text-[7px]">
                      {stat ? `${stat.persentase}%` : '-'}
                    </td>
                  </tr>
                );
              })}

              {/* ── KATEGORI 4: STATUS HARIAN & ANOMALI ── */}
              <tr className="bg-slate-100 font-bold">
                <td
                  colSpan={records.length + 2}
                  className="border border-slate-500 px-1.5 py-0.5 text-rose-700 text-[7px] uppercase tracking-wider"
                >
                  4. Status Akhir Harian & Indikasi Anomali
                </td>
              </tr>
              <tr>
                <td className="border border-slate-500 px-1.5 py-0.5 font-medium pl-3">
                  Status Akhir
                </td>
                {records?.map((r) => {
                  const st = r.final_status;
                  const isLibur = r.is_weekend || st === 'LIBUR';
                  return (
                    <td
                      key={r.date}
                      className={`border border-slate-500 text-center font-bold text-[7px] ${
                        isLibur ? 'bg-slate-100 text-slate-400' : ''
                      }`}
                    >
                      {st === 'HADIR' ? (
                        <span className="text-emerald-700">H</span>
                      ) : st === 'TERLAMBAT' ? (
                        <span className="text-amber-700">T</span>
                      ) : st === 'SAKIT' ? (
                        <span className="text-blue-700">S</span>
                      ) : st === 'IZIN' ? (
                        <span className="text-sky-700">I</span>
                      ) : st === 'ALPA' ? (
                        <span className="text-rose-600">A</span>
                      ) : isLibur ? (
                        <span className="text-slate-300">·</span>
                      ) : (
                        <span>-</span>
                      )}
                    </td>
                  );
                })}
                <td className="border border-slate-500 text-center font-bold">
                  {channelSummary?.kbm?.persentase ?? 100}%
                </td>
              </tr>
            </tbody>
          </table>
          )}
        </div>

        {/* 5. LEGENDA SIMBOL KECIL */}
        <div className="flex items-center gap-3 text-[7px] text-slate-600 font-semibold pt-0.5 flex-wrap">
          <span className="font-bold uppercase tracking-wider">Keterangan Simbol:</span>
          <span>
            <strong className="text-emerald-700">H</strong>: Hadir
          </span>
          <span>
            <strong className="text-amber-700">T</strong>: Terlambat
          </span>
          <span>
            <strong className="text-blue-700">S</strong>: Sakit
          </span>
          <span>
            <strong className="text-sky-700">I</strong>: Izin
          </span>
          <span>
            <strong className="text-rose-600">A</strong>: Alpa
          </span>
          <span>
            <strong className="text-slate-400">·</strong>: Tidak Ada Jadwal/Non-Aktif
          </span>
        </div>

        {/* 6. TANDA TANGAN MENGGUNAKAN UNIVERSAL SIGNATURE ENGINE */}
        <div className={isCompactLandscape ? 'pt-1 w-full page-break-inside-avoid' : 'pt-2 w-full page-break-inside-avoid'}>
          {includeOrtuTtd ? (
            <UniversalDocumentSignatures
              layout="triangle_rapor"
              kelasId={kelasId}
              tahunPelajaranId={tahunPelajaranId}
              semesterId={semesterId}
              titimangsaDate={activeTitimangsa}
              showTitimangsa={false}
              overrideSignerLeft={{
                roleTitle: `Mengetahui,\nWali Kelas ${kelasNama}`,
                personName: cleanWalasOverride,
                nip: activeWalasNip || undefined,
              }}
              overrideSignerRight={{
                roleTitle: `${activeTitimangsa}\n${customOrtuNama || 'Orang Tua / Wali Siswa'}`,
                personName: '( .................................................... )',
              }}
              overrideSignerCenter={{
                roleTitle: 'Mengesahkan,\nKepala Sekolah',
                personName: cleanKepsekOverride,
                nip: activeKepsekNip || undefined,
              }}
              spacingHeightMm={isCompactLandscape ? 9 : 12}
            />
          ) : (
            <UniversalDocumentSignatures
              layout="dual_kepsek_walas"
              kelasId={kelasId}
              tahunPelajaranId={tahunPelajaranId}
              semesterId={semesterId}
              titimangsaDate={activeTitimangsa}
              showTitimangsa={true}
              overrideSignerLeft={{
                roleTitle: 'Kepala Sekolah',
                personName: cleanKepsekOverride,
                nip: activeKepsekNip || undefined,
              }}
              overrideSignerRight={{
                roleTitle: `Wali Kelas ${kelasNama}`,
                personName: cleanWalasOverride,
                nip: activeWalasNip || undefined,
                topDate: propTitimangsa || undefined,
              }}
              spacingHeightMm={isCompactLandscape ? 10 : 14}
            />
          )}
        </div>
      </div>
    </PrintDocumentSheet>
  );
};

export default TrackingSiswaDocumentSheet;
