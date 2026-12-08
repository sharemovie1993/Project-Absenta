import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { 
  CheckCircle2, 
  Clock, 
  User, 
  Users, 
  QrCode, 
  ChevronDown, 
  ChevronUp, 
  Sparkles, 
  AlertCircle,
  Radio
} from 'lucide-react';
import { getPresensiTerpaduSesi } from '../../../api/attendanceGerbang.api';
import { Modal, Badge, Button, PersonPhoto } from '../../ui';
import { ModuleSopTrigger } from '../../common/ModuleSopTrigger';
import { SmartStudentPicker, type Student } from '../../common/SmartStudentPicker';
import { SesiAttendanceList, type SesiAttendanceRecord, type SesiDetail } from './SesiAttendanceList';
import { cn } from '../../../lib/utils';

interface SesiScanningModalProps {
  isOpen: boolean;
  onClose: () => void;
  scannerInputRef: React.RefObject<HTMLInputElement>;
  scannerInput: string;
  setScannerInput: (val: string) => void;
  scanLoading: boolean;
  onSubmitScan: (
    overrideId?: string,
    isGuruFromUniversal?: boolean,
    directStudentData?: Student | null
  ) => unknown;
  inputModalSesiId: string;
  sessionAttendanceRecords: SesiAttendanceRecord[];
  currentSession?: SesiDetail;
  kelasLabel: string;
}

interface LastTappedFeedback {
  id: string;
  nama: string;
  nis?: string;
  kelas?: string;
  foto?: string | null;
  status: string;
  waktuTap: string;
  isGuru?: boolean;
}

const SesiScanningModalComponent: React.FC<SesiScanningModalProps> = ({
  isOpen,
  onClose,
  scannerInputRef,
  scannerInput,
  setScannerInput,
  scanLoading,
  onSubmitScan,
  inputModalSesiId,
  sessionAttendanceRecords,
  currentSession,
  kelasLabel,
}) => {
  const [showFullList, setShowFullList] = useState<boolean>(false);
  const [lastTapped, setLastTapped] = useState<LastTappedFeedback | null>(null);

  // Reaktif dengan React Query — Kabel Tunggal Presensi Terpadu Detail
  const { data: presensiRes } = useQuery({
    queryKey: ['sesi-detail-attendance', inputModalSesiId],
    queryFn: () => getPresensiTerpaduSesi(inputModalSesiId),
    enabled: isOpen && !!inputModalSesiId,
    refetchInterval: 5000, // 5 detik auto refresh selama modal scan terbuka
  });

  const records: SesiAttendanceRecord[] = useMemo(() => {
    const raw = presensiRes?.data || presensiRes;
    const fetchedList = Array.isArray(raw?.data) ? raw.data : (Array.isArray(raw) ? raw : []);
    return fetchedList.length > 0 ? fetchedList : (sessionAttendanceRecords || []);
  }, [presensiRes, sessionAttendanceRecords]);

  // Hitung ringkasan cepat
  const stats = useMemo(() => {
    let hadir = 0;
    let terlambat = 0;
    let izinSakit = 0;
    let belumTap = 0;

    records.forEach((r) => {
      const s = String(r.status || '').toUpperCase();
      if (s === 'HADIR' || s === 'TEPAT_WAKTU') hadir++;
      else if (s === 'TERLAMBAT') terlambat++;
      else if (s === 'IZIN' || s === 'SAKIT' || s === 'DISPEN') izinSakit++;
      else belumTap++;
    });

    return {
      total: records.length,
      hadir,
      terlambat,
      izinSakit,
      belumTap,
    };
  }, [records]);

  // Auto-focus input saat modal dibuka & otomatis kembalikan fokus kursor ke field scan setelah setiap scan selesai
  useEffect(() => {
    if (!isOpen) {
      setLastTapped(null);
      return;
    }
    if (scanLoading) return;

    const timer = setTimeout(() => {
      if (scannerInputRef.current) {
        scannerInputRef.current.focus();
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [isOpen, scanLoading, scannerInputRef]);

  const sessionLabel = currentSession?.mapel_nama || (currentSession as any)?.jenis_kegiatan_nama || (currentSession as any)?.jenis_kegiatan || 'Sesi KBM';
  const kelasInfo = (currentSession as any)?.kelas_nama || (currentSession as any)?.Kelas?.nama_kelas || kelasLabel || '';

  const applyApiResultToLastTapped = (apiRes: any, fallback: LastTappedFeedback) => {
    if (!apiRes) return;
    const payload = apiRes?.data || apiRes;
    const sObj =
      payload?.Siswa ||
      payload?.siswa ||
      payload?.SiswaAkademik?.Siswa ||
      payload?.student ||
      null;
    const gObj = payload?.Guru || payload?.guru || null;
    if (!sObj && !gObj) return;

    const resolvedName =
      sObj?.nama_siswa || sObj?.nama || gObj?.nama_guru || gObj?.nama || fallback.nama;
    const resolvedNis = sObj?.nis || sObj?.nisn || gObj?.nip || fallback.nis;
    const resolvedKelas =
      sObj?.Kelas?.nama_kelas || payload?.Kelas?.nama_kelas || fallback.kelas;
    const resolvedFoto =
      sObj?.foto || sObj?.foto_url || gObj?.foto || gObj?.foto_url || fallback.foto;

    setLastTapped((prev) => ({
      ...(prev || fallback),
      nama: resolvedName,
      nis: resolvedNis,
      kelas: resolvedKelas,
      foto: resolvedFoto,
      isGuru: Boolean(gObj && !sObj),
    }));
  };

  const handleStudentSelect = async (item: Student) => {
    const isGuru = (item as unknown as { _type?: string })._type === 'guru';
    const now = new Date();
    const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' WIB';

    const matchedRec = records.find(
      (r) => r.siswa_id === item.id || r.id === item.id || (item.nis && (r.nis === item.nis || r.Siswa?.nis === item.nis))
    );
    const resolvedFoto =
      (item as any).foto ||
      (item as any).foto_url ||
      (matchedRec?.Siswa as any)?.foto ||
      (matchedRec as any)?.foto ||
      null;

    const initialFeedback: LastTappedFeedback = {
      id: item.id,
      nama: item.nama || (item as any).nama_siswa || (item as any).nama_guru || 'Siswa',
      nis: item.nis || (item as any).nip || '',
      kelas: item.kelas || kelasInfo,
      foto: resolvedFoto,
      status: 'HADIR',
      waktuTap: timeStr,
      isGuru,
    };
    setLastTapped(initialFeedback);

    const apiRes = await Promise.resolve(onSubmitScan(item.id, isGuru, item));
    applyApiResultToLastTapped(apiRes, initialFeedback);
  };

  const handleRawEnter = async (rawToken: string) => {
    const trimmed = (rawToken || '').trim();
    if (!trimmed) return;
    const now = new Date();
    const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' WIB';

    const matched = records.find(r => 
      r.nis === trimmed || 
      (r.Siswa && r.Siswa.nis === trimmed) || 
      (r.Siswa as any)?.no_rfid === trimmed ||
      (r as any)?.no_rfid === trimmed ||
      r.siswa_id === trimmed || 
      r.id === trimmed
    );

    const sNama = matched?.Siswa?.nama_siswa || (matched as any)?.nama_siswa || `Kartu: ${trimmed}`;
    const sNis = matched?.Siswa?.nis || (matched as any)?.nis || trimmed;
    const sFoto = (matched?.Siswa as any)?.foto || (matched as any)?.foto || (matched as any)?.foto_url || null;

    const initialFeedback: LastTappedFeedback = {
      id: matched?.id || trimmed,
      nama: sNama,
      nis: sNis,
      kelas: kelasInfo,
      foto: sFoto,
      status: 'HADIR',
      waktuTap: timeStr,
      isGuru: false,
    };
    setLastTapped(initialFeedback);

    const apiRes = await Promise.resolve(
      onSubmitScan(trimmed, false, matched ? { id: matched.siswa_id || matched.id, nama_siswa: sNama, nis: sNis } : null)
    );
    applyApiResultToLastTapped(apiRes, initialFeedback);
  };

  const modalTitle = (
    <div className="flex items-center gap-2 whitespace-nowrap overflow-hidden">
      <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
        <QrCode size={16} />
      </div>
      <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white shrink-0">
        Terminal Scan RFID • <span className="text-blue-600 dark:text-blue-400">{sessionLabel}</span> {kelasInfo ? `(${kelasInfo})` : ''}
      </span>
      <ModuleSopTrigger moduleKey="kbm_absensi" buttonLabel="SOP" />
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      size="3xl"
      className="max-h-[96vh] w-[96vw] max-w-3xl mx-auto"
      contentClassName="max-h-[90vh] p-4 sm:p-6"
    >
      <div className="space-y-4">
        {/* ── 1. SCANNER INPUT (AUTO-FOCUS RFID / BARCODE) ── */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <Radio size={14} className="text-emerald-500 animate-pulse" />
              Scanner Aktif & Siap Menerima Tap Kartu RFID / Barcode
            </span>
            {scanLoading && (
              <span className="text-emerald-600 dark:text-emerald-400 font-extrabold flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                Merekam presensi...
              </span>
            )}
          </div>

          <SmartStudentPicker
            id="session-scanner-input"
            ref={scannerInputRef}
            value={scannerInput}
            onChange={setScannerInput}
            onEnter={handleRawEnter}
            placeholder="Tempelkan kartu RFID, scan barcode, atau ketik NIS / Nama..."
            disabled={scanLoading}
            mode="universal"
            onSelect={handleStudentSelect}
            scope="global"
          />
        </div>

        {/* ── 2. HERO FEEDBACK CARD (SISWA TERAKHIR DI-TAP) ── */}
        <div className="pt-1">
          <AnimatePresence mode="wait">
            {lastTapped ? (
              <motion.div
                key={lastTapped.id + lastTapped.waktuTap}
                initial={{ opacity: 0, scale: 0.95, y: -5 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-emerald-500/5 border-2 border-emerald-500/40 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative shrink-0">
                    <PersonPhoto
                      name={lastTapped.nama}
                      foto={lastTapped.foto}
                      variant="portrait"
                      size="sm"
                      badgeLabel={lastTapped.isGuru ? 'Guru' : 'Siswa'}
                    />
                    <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-emerald-500 text-white border-2 border-white dark:border-slate-900 flex items-center justify-center shadow-xs">
                      <CheckCircle2 size={12} />
                    </span>
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider">
                        TAP BERHASIL
                      </span>
                      {lastTapped.nis && (
                        <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                          NIS: {lastTapped.nis}
                        </span>
                      )}
                      {lastTapped.kelas && (
                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          • {lastTapped.kelas}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                      {lastTapped.nama}
                    </h4>
                  </div>
                </div>

                <div className="flex sm:flex-col items-end justify-between sm:justify-center shrink-0 border-t sm:border-t-0 sm:border-l border-emerald-500/20 pt-2 sm:pt-0 sm:pl-4">
                  <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                    Waktu Tap
                  </span>
                  <span className="text-xs sm:text-sm font-mono font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                    <Clock size={13} />
                    {lastTapped.waktuTap}
                  </span>
                </div>
              </motion.div>
            ) : (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 text-center space-y-1.5">
                <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-500 flex items-center justify-center mx-auto">
                  <Radio size={16} />
                </div>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Belum ada siswa yang melakukan tap pada sesi ini
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Silakan tempelkan kartu RFID siswa pada scanner untuk mencatat presensi secara otomatis.
                </p>
              </div>
            )}
          </AnimatePresence>
        </div>

        {/* ── 3. QUICK STATS SUMMARY & TOGGLE DAFTAR LENGKAP ── */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-mono font-extrabold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              Total: <strong>{stats.total}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-xs font-mono font-black border border-emerald-300 dark:border-emerald-700">
              Hadir: {stats.hadir}
            </span>
            {stats.terlambat > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-xs font-mono font-black border border-amber-300 dark:border-amber-700">
                Telat: {stats.terlambat}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 text-xs font-mono font-bold border border-slate-200 dark:border-slate-700">
              Belum Tap: <strong>{stats.belumTap}</strong>
            </span>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowFullList(!showFullList)}
            className="h-8 px-3 rounded-xl text-xs font-bold border-slate-300 dark:border-slate-700 flex items-center justify-center gap-1.5 cursor-pointer hover:bg-slate-100"
          >
            {showFullList ? (
              <>
                <ChevronUp size={14} />
                <span>Sembunyikan Daftar Siswa</span>
              </>
            ) : (
              <>
                <ChevronDown size={14} />
                <span>Lihat Daftar Siswa ({stats.total})</span>
              </>
            )}
          </Button>
        </div>

        {/* ── 4. COLLAPSIBLE STUDENT LIST ── */}
        <AnimatePresence>
          {showFullList && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="pt-2 overflow-hidden border-t border-slate-100 dark:border-slate-800"
            >
              <div className="max-h-[40vh] sm:max-h-[380px] overflow-y-auto pr-1 custom-scrollbar">
                <SesiAttendanceList 
                  records={records} 
                  sesi={currentSession}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Modal>
  );
};

SesiScanningModalComponent.displayName = 'SesiScanningModal';
export const SesiScanningModal = React.memo(SesiScanningModalComponent);
