import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  User, 
  MapPin, 
  Users, 
  CheckCircle2, 
  Sparkles, 
  ArrowRight, 
  ArrowLeft, 
  Save, 
  X, 
  ShieldCheck, 
  Ruler, 
  Weight, 
  CreditCard, 
  Phone, 
  Calendar,
  AlertCircle,
  Heart,
  Edit3,
  Camera,
  Upload,
  RotateCcw
} from 'lucide-react';
import { uploadSiswaDocument } from '@/api/memberDocs.api';
import { FieldDocumentTrigger } from '@/components/documents/FieldDocumentTrigger';
import { resolveProfilePhotoUrl } from '@/lib/utils';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { jenisKegiatanMasterApi } from '@/api/academic/jenisKegiatanMaster.api';
import { createSiswa, updateSiswa, updateSiswaMe, getSiswaById, siswaQueryKeys } from '@/api/academic/siswa.api';
import { useSiswaMe, useUpdateSiswaMe, SISWA_ME_QUERY_KEY } from '@/hooks/useSiswaMe';
import { useCapabilities } from '@/hooks/useCapabilities';
import { 
  AGAMA_OPTIONS, 
  TRANSPORTASI_OPTIONS, 
  PEKERJAAN_OPTIONS, 
  PENDIDIKAN_OPTIONS,
  PENGHASILAN_OPTIONS,
  HUBUNGAN_WALI_OPTIONS,
  PROVINSI_INDONESIA_OPTIONS,
  STATUS_SISWA_OPTIONS,
  getKelasForDropdown,
  getProvinsiOptions,
  getKabupatenOptions,
  getKecamatanOptions,
  getKelurahanOptions,
  getSmartKodePos,
  DropdownOption
} from '@/api/dropdown.api';
import { 
  useProvinsiOptions, 
  useKabupatenOptions, 
  useKecamatanOptions, 
  useKelurahanOptions 
} from '@/hooks/useWilayahOptions';
import toast from 'react-hot-toast';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { formatAllCaps, formatAutoCapitalize, formatBiodataText } from '@/utils/biodataTextFormatter';

// ─── Live Webcam Capture Modal Component ─────────────────────────────────────

interface WebcamModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
}

const WebcamModal: React.FC<WebcamModalProps> = ({ isOpen, onClose, onCapture }) => {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null);

  // Discover connected video input devices
  React.useEffect(() => {
    if (!isOpen) return;
    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then((devices) => {
        const inputs = devices.filter((d) => d.kind === 'videoinput');
        setVideoDevices(inputs);
      }).catch(console.error);
    }
  }, [isOpen]);

  // Start video stream when facingMode or currentDeviceId changes
  React.useEffect(() => {
    if (!isOpen) return;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    setCameraError(null);

    const constraints: MediaTrackConstraints = currentDeviceId
      ? { deviceId: { exact: currentDeviceId } }
      : { facingMode: facingMode, width: { ideal: 640 }, height: { ideal: 640 } };

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: constraints })
        .then((stream) => {
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        })
        .catch((err) => {
          console.error('Camera access error:', err);
          setCameraError('Gagal mengakses kamera. Pastikan izin kamera telah diberikan di browser Anda.');
        });
    } else {
      setCameraError('Browser ini tidak mendukung fitur kamera live.');
    }

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, facingMode, currentDeviceId]);

  const handleSwitchCamera = () => {
    if (videoDevices.length > 1) {
      const currentIndex = videoDevices.findIndex((d) => d.deviceId === currentDeviceId);
      const nextIndex = (currentIndex + 1) % videoDevices.length;
      setCurrentDeviceId(videoDevices[nextIndex].deviceId);
    } else {
      setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
      setCurrentDeviceId(null);
    }
  };

  const isUserFacing = facingMode === 'user' && !currentDeviceId;

  const handleTakeSnap = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 640;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      if (isUserFacing) {
        // Mirror image horizontally for natural selfie view
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) {
          const file = new File([blob], `pas_foto_${Date.now()}.jpg`, { type: 'image/jpeg' });
          onCapture(file);
          onClose();
        }
      }, 'image/jpeg', 0.9);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 max-w-md w-full text-center space-y-4 shadow-2xl relative">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-white font-extrabold text-sm">
            <Camera size={18} className="text-emerald-400" />
            <span>Kamera Live (Ambil Pas Foto)</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSwitchCamera}
              title="Ganti / Switch Kamera (Depan / Belakang / Kamera Lain)"
              className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 hover:text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-slate-700 transition-all shadow-xs"
            >
              <RotateCcw size={13} />
              <span>Switch Kamera</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="relative aspect-square w-full rounded-2xl bg-black overflow-hidden border-2 border-emerald-500/50 shadow-inner flex items-center justify-center">
          {cameraError ? (
            <div className="p-4 text-xs font-bold text-rose-400 text-center space-y-2">
              <AlertCircle size={24} className="mx-auto" />
              <p>{cameraError}</p>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={cn("w-full h-full object-cover", isUserFacing && "transform -scale-x-100")}
            />
          )}
        </div>

        <div className="flex justify-center gap-3 pt-1">
          <Button variant="outline" onClick={onClose} className="rounded-xl text-xs font-bold border-slate-700 text-slate-300">
            Batal
          </Button>

          {!cameraError && (
            <button
              type="button"
              onClick={handleTakeSnap}
              className="h-10 px-5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 shadow-lg cursor-pointer transition-all active:scale-95"
            >
              <Camera size={16} />
              <span>📸 Jepret Foto</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export { calculateProfileCompleteness, type SectionEditType } from './profileCompleteness';
import { calculateProfileCompleteness, type SectionEditType } from './profileCompleteness';
import { useJenjang } from '@/hooks/useJenjang';

export interface SiswaOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  siswa?: any;
  siswaData?: any;
  siswaId?: string;
  mode?: 'create' | 'edit';
  initialRegistrationType?: 'BARU' | 'PINDAHAN';
  onSuccess?: () => void;
  initialStep?: number;
  activeSection?: SectionEditType;
}

export const SiswaOnboardingModal: React.FC<SiswaOnboardingModalProps> = ({
  isOpen,
  onClose,
  siswa: siswaProp,
  siswaData,
  siswaId: siswaIdProp,
  mode = 'edit',
  initialRegistrationType = 'BARU',
  onSuccess,
  initialStep = 1,
  activeSection = 'all',
}) => {
  const queryClient = useQueryClient();
  const { jenjang } = useJenjang();
  const [step, setStep] = useState<number>(initialStep);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { isAdmin, isKurikulum, isKesiswaan, isWaliKelas, isKaprog, isSiswa, can } = useCapabilities();
  const isStaffEditor = !isSiswa && (isAdmin || isKurikulum || isKesiswaan || isWaliKelas || isKaprog || can('academic.students.update') || can('academic.students.create'));
  const isCreateMode = mode === 'create';

  const { siswaProfile: siswaFromHook } = useSiswaMe();

  const { data: fetchedSiswaById } = useQuery({
    queryKey: siswaQueryKeys.detail(siswaIdProp || ''),
    queryFn: () => getSiswaById(siswaIdProp!),
    enabled: Boolean(isOpen && !isCreateMode && siswaIdProp && !siswaProp && !siswaData),
    staleTime: 2 * 60 * 1000,
  });

  const { data: kelasOptions = [] } = useQuery({
    queryKey: ['kelas-dropdown-onboarding-modal'],
    queryFn: () => getKelasForDropdown().catch(() => []),
    enabled: Boolean(isOpen && isStaffEditor),
    staleTime: 5 * 60 * 1000,
  });

  const siswa = useMemo(() => {
    if (isCreateMode) return null;
    return siswaProp || siswaData || fetchedSiswaById || (!siswaIdProp ? siswaFromHook : null) || null;
  }, [isCreateMode, siswaProp, siswaData, fetchedSiswaById, siswaIdProp, siswaFromHook]);

  const studentName = useMemo(() => {
    return siswa?.nama_siswa || siswa?.nama || siswa?.name || '';
  }, [siswa]);

  const studentNisn = useMemo(() => {
    return siswa?.nisn || siswa?.nis || '';
  }, [siswa]);

  const studentKelas = useMemo(() => {
    return siswa?.Kelas?.nama_kelas || siswa?.nama_kelas || siswa?.kelas || '';
  }, [siswa]);

  const renderFieldStatusBadge = (_value: any) => {
    return null;
  };

  useEffect(() => {
    if (isOpen) {
      setStep(initialStep);
    }
  }, [isOpen, initialStep]);

  const initialEmptyForm = {
    nama_siswa: '',
    nis: '',
    nik: '',
    no_kk: '',
    nisn: '',
    no_rfid: '',
    email: '',
    kelas_id: '',
    kelas_awal_id: '',
    jenis_pendaftaran: initialRegistrationType || 'BARU',
    no_surat_pindah: '',
    alasan_pindah: '',
    status: 'AKTIF',
    tanggal_masuk: '',
    tanggal_keluar: '',
    alasan_keluar: '',
    tempat_lahir: '',
    tanggal_lahir: '',
    jenis_kelamin: 'L',
    no_hp: '',
    tinggi_badan: '' as number | string,
    berat_badan: '' as number | string,
    anak_ke: '' as number | string,
    agama: 'Islam',
    hobi: '',
    cita_cita: '',
    sekolah_asal: '',
    no_ijazah_smp: '',
    kebutuhan_khusus: '',
    penerima_kps: false,
    penerima_kip: false,
    no_kip: '',
    catatan: '',

    alamat: '',
    dusun: '',
    kelurahan: '',
    kecamatan: '',
    kabupaten: '',
    provinsi: 'Jawa Barat',
    rt: '',
    rw: '',
    kode_pos: '',
    lintang: '',
    bujur: '',
    koordinat: '',
    transportasi: '',

    is_osis: false,
    is_mpk: false,
    ekskul_1: '',
    ekskul_2: '',

    nama_ayah: '',
    nik_ayah: '',
    pekerjaan_ayah: '',
    pendidikan_ayah: '',
    penghasilan_ayah: '',
    no_hp_ayah: '',
    nama_ibu: '',
    nik_ibu: '',
    pekerjaan_ibu: '',
    pendidikan_ibu: '',
    penghasilan_ibu: '',
    no_hp_ibu: '',
    nama_wali: '',
    nik_wali: '',
    hubungan_wali: '',
    pekerjaan_wali: '',
    penghasilan_wali: '',
    no_hp_wali: '',
    no_hp_ortu: '',
    alamat_ortu: '',
  };

  // Form State
  const [formData, setFormData] = useState(initialEmptyForm);

  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [showWebcamModal, setShowWebcamModal] = useState(false);

  // TanStack Query Hooks untuk data wilayah
  const { options: provinsiOptions } = useProvinsiOptions();
  const { options: kabupatenOptions, isLoading: loadingKabupaten } = useKabupatenOptions(formData.provinsi);
  const { options: kecamatanOptions, isLoading: loadingKecamatan } = useKecamatanOptions(formData.kabupaten);
  const { options: kelurahanOptions, isLoading: loadingKelurahan } = useKelurahanOptions(formData.kecamatan, formData.kabupaten);

  // TanStack Query Hook untuk data Master Ekstrakurikuler (Modul Anggota & Ekskul)
  const eskulQuery = useQuery({
    queryKey: ['jenis-kegiatan-eskul-options'],
    queryFn: async () => {
      const res = await jenisKegiatanMasterApi.getAll({ limit: 100 });
      const eskulOnly = (res.data ?? []).filter(e => e.tipe === 'ESKUL' && e.aktif);
      return eskulOnly.map(e => ({
        value: e.nama,
        label: e.nama,
        isLocked: Boolean(e.is_registration_locked),
      }));
    },
    staleTime: 60 * 1000,
  });
  const eskulOptions = Array.isArray(eskulQuery.data) ? eskulQuery.data : [];
  const lockedEskulNames = new Set(
    eskulOptions.filter((o) => o?.isLocked).map((o) => String(o?.value || '').trim().toLowerCase())
  );
  const isEskul1LockedByPembina = !isStaffEditor && Boolean(
    siswa?.ekskul_1 && lockedEskulNames.has(String(siswa.ekskul_1).trim().toLowerCase())
  );
  const isEskul2LockedByPembina = !isStaffEditor && Boolean(
    siswa?.ekskul_2 && lockedEskulNames.has(String(siswa.ekskul_2).trim().toLowerCase())
  );

  useEffect(() => {
    if (formData.kecamatan) {
      getSmartKodePos(formData.kecamatan, formData.kelurahan, formData.kabupaten).then(code => {
        if (code) {
          setFormData(prev => ({ ...prev, kode_pos: code }));
        }
      });
    }
  }, [formData.kecamatan, formData.kelurahan, formData.kabupaten]);

const matchOptionValue = (val: string | null | undefined, options: Array<{ value: string; label: string }>): string => {
  if (!val) return '';
  const cleanVal = String(val).trim().toLowerCase();
  
  const byLabel = options.find(o => o.label.toLowerCase() === cleanVal);
  if (byLabel) return byLabel.label;

  const byValue = options.find(o => o.value.toLowerCase() === cleanVal);
  if (byValue) return byValue.label;

  const normVal = cleanVal.replace(/[\s\-_]+/g, '');
  const byNorm = options.find(o => 
    o.label.toLowerCase().replace(/[\s\-_]+/g, '') === normVal ||
    o.value.toLowerCase().replace(/[\s\-_]+/g, '') === normVal
  );
  if (byNorm) return byNorm.label;

  return val;
};

// Populate data when modal opens
  useEffect(() => {
    if (isCreateMode) {
      setFormData({
        ...initialEmptyForm,
        jenis_pendaftaran: initialRegistrationType || 'BARU',
        tanggal_masuk: initialRegistrationType === 'PINDAHAN' ? new Date().toISOString().split('T')[0] : '',
      });
      setSelectedPhotoFile(null);
      setPhotoPreview(null);
      return;
    }
    if (siswa) {
      const hasValidWali = Boolean(siswa.nama_wali && String(siswa.nama_wali).trim());
      const cleanAlamat = siswa.alamat || '';
      const cleanDusun = siswa.dusun && siswa.dusun !== cleanAlamat ? siswa.dusun : '';
      setFormData({
        nama_siswa: siswa.nama_siswa || siswa.nama || '',
        nis: siswa.nis || '',
        nik: siswa.nik || '',
        no_kk: (siswa as any).no_kk || '',
        nisn: siswa.nisn || '',
        no_rfid: (siswa as any).no_rfid || '',
        email: (siswa as any).User?.email || (siswa as any).email || '',
        kelas_id: siswa.kelas_id || (siswa as any).Kelas?.id || '',
        kelas_awal_id: (siswa as any).kelas_awal_id || '',
        jenis_pendaftaran:
          String((siswa as any).jenis_pendaftaran || 'BARU').toUpperCase() === 'PINDAHAN'
            ? 'PINDAHAN'
            : 'BARU',
        no_surat_pindah: (siswa as any).no_surat_pindah || '',
        alasan_pindah: (siswa as any).alasan_pindah || '',
        status: siswa.status || 'AKTIF',
        tanggal_masuk: (siswa as any).tanggal_masuk ? String((siswa as any).tanggal_masuk).split('T')[0] : '',
        tanggal_keluar: (siswa as any).tanggal_keluar ? String((siswa as any).tanggal_keluar).split('T')[0] : '',
        alasan_keluar: (siswa as any).alasan_keluar || '',
        tempat_lahir: siswa.tempat_lahir || '',
        tanggal_lahir: siswa.tanggal_lahir ? String(siswa.tanggal_lahir).split('T')[0] : '',
        jenis_kelamin: siswa.jenis_kelamin || 'L',
        no_hp: siswa.no_hp || '',
        tinggi_badan: siswa.tinggi_badan ?? '',
        berat_badan: siswa.berat_badan ?? '',
        anak_ke: (siswa as any).anak_ke ?? '',
        agama: matchOptionValue(siswa.agama, AGAMA_OPTIONS) || 'Islam',
        hobi: siswa.hobi || '',
        cita_cita: siswa.cita_cita || '',
        sekolah_asal: (siswa as any).sekolah_asal || '',
        no_ijazah_smp: (siswa as any).no_ijazah_smp || '',
        kebutuhan_khusus: (siswa as any).kebutuhan_khusus || '',
        penerima_kps: Boolean((siswa as any).penerima_kps),
        penerima_kip: Boolean((siswa as any).penerima_kip),
        no_kip: (siswa as any).no_kip || '',
        catatan: (siswa as any).catatan || '',

        alamat: cleanAlamat,
        dusun: cleanDusun,
        kelurahan: siswa.kelurahan || '',
        kecamatan: siswa.kecamatan || '',
        kabupaten: siswa.kabupaten || '',
        provinsi: matchOptionValue(siswa.provinsi, PROVINSI_INDONESIA_OPTIONS) || 'Jawa Barat',
        rt: siswa.rt || '',
        rw: siswa.rw || '',
        kode_pos: siswa.kode_pos || '',
        lintang: (siswa as any).lintang || '',
        bujur: (siswa as any).bujur || '',
        koordinat: (siswa as any).koordinat || '',
        transportasi: matchOptionValue(siswa.transportasi, TRANSPORTASI_OPTIONS),

        is_osis: !!siswa.is_osis,
        is_mpk: !!siswa.is_mpk,
        ekskul_1: siswa.ekskul_1 || '',
        ekskul_2: siswa.ekskul_2 || '',

        nama_ayah: siswa.nama_ayah || '',
        nik_ayah: siswa.nik_ayah || '',
        pekerjaan_ayah: matchOptionValue(siswa.pekerjaan_ayah, PEKERJAAN_OPTIONS),
        pendidikan_ayah: matchOptionValue((siswa as any).pendidikan_ayah, PENDIDIKAN_OPTIONS),
        penghasilan_ayah: matchOptionValue((siswa as any).penghasilan_ayah, PENGHASILAN_OPTIONS),
        no_hp_ayah: siswa.no_hp_ayah || '',
        nama_ibu: siswa.nama_ibu || '',
        nik_ibu: siswa.nik_ibu || '',
        pekerjaan_ibu: matchOptionValue(siswa.pekerjaan_ibu, PEKERJAAN_OPTIONS),
        pendidikan_ibu: matchOptionValue((siswa as any).pendidikan_ibu, PENDIDIKAN_OPTIONS),
        penghasilan_ibu: matchOptionValue((siswa as any).penghasilan_ibu, PENGHASILAN_OPTIONS),
        no_hp_ibu: siswa.no_hp_ibu || '',
        nama_wali: hasValidWali ? (siswa.nama_wali || '') : '',
        nik_wali: hasValidWali ? (siswa.nik_wali || '') : '',
        hubungan_wali: hasValidWali ? matchOptionValue(siswa.hubungan_wali, HUBUNGAN_WALI_OPTIONS) : '',
        pekerjaan_wali: hasValidWali ? matchOptionValue(siswa.pekerjaan_wali, PEKERJAAN_OPTIONS) : '',
        penghasilan_wali: hasValidWali ? matchOptionValue((siswa as any).penghasilan_wali, PENGHASILAN_OPTIONS) : '',
        no_hp_wali: hasValidWali ? (siswa.no_hp_wali || '') : '',
        no_hp_ortu: (siswa as any).no_hp_ortu || '',
        alamat_ortu: (siswa as any).alamat_ortu || '',
      });
      setSelectedPhotoFile(null);
      setPhotoPreview(null);
    }
  }, [siswa, isOpen, isCreateMode]);

  // Live completeness calculation
  const liveCompleteness = useMemo(() => {
    return calculateProfileCompleteness({ ...siswa, ...formData });
  }, [siswa, formData]);

  const updateMutationMe = useUpdateSiswaMe();

  const getPreparedPayload = () => {
    const hasWali = Boolean(formData.nama_wali && String(formData.nama_wali).trim());
    const basePayload: Record<string, any> = {
      ...formData,
      tempat_lahir: formatBiodataText(formData.tempat_lahir, 'capitalize', { trim: true }),
      sekolah_asal: formatBiodataText(formData.sekolah_asal, 'capitalize', { trim: true }),
      hobi: formatBiodataText(formData.hobi, 'capitalize', { trim: true }),
      cita_cita: formatBiodataText(formData.cita_cita, 'capitalize', { trim: true }),
      alamat: formatBiodataText(formData.alamat, 'capitalize', { trim: true }),
      dusun: formatBiodataText(formData.dusun, 'capitalize', { trim: true }),
      alamat_ortu: formatBiodataText(formData.alamat_ortu, 'capitalize', { trim: true }),
      nama_ayah: formatBiodataText(formData.nama_ayah, 'uppercase', { trim: true }),
      nama_ibu: formatBiodataText(formData.nama_ibu, 'uppercase', { trim: true }),
      tinggi_badan: formData.tinggi_badan === '' || formData.tinggi_badan === null ? null : Number(formData.tinggi_badan),
      berat_badan: formData.berat_badan === '' || formData.berat_badan === null ? null : Number(formData.berat_badan),
      anak_ke: formData.anak_ke === '' || formData.anak_ke === null ? null : Number(formData.anak_ke),
      tanggal_lahir: formData.tanggal_lahir || null,
      nama_wali: hasWali ? formatBiodataText(formData.nama_wali, 'uppercase', { trim: true }) : null,
      nik_wali: hasWali ? (formData.nik_wali || null) : null,
      hubungan_wali: hasWali ? (formData.hubungan_wali || null) : null,
      pekerjaan_wali: hasWali ? (formData.pekerjaan_wali || null) : null,
      penghasilan_wali: hasWali ? (formData.penghasilan_wali || null) : null,
      no_hp_wali: hasWali ? (formData.no_hp_wali || null) : null,
      kebutuhan_khusus: formatBiodataText(formData.kebutuhan_khusus, 'capitalize', { trim: true }) || null,
      penerima_kps: Boolean(formData.penerima_kps),
      penerima_kip: Boolean(formData.penerima_kip),
      no_kip: formData.penerima_kip ? (formData.no_kip?.trim() || null) : null,
      catatan: formatBiodataText(formData.catatan, 'capitalize', { trim: true }) || null,
      lintang: formData.lintang?.trim() || null,
      bujur: formData.bujur?.trim() || null,
      koordinat:
        formData.koordinat?.trim() ||
        (formData.lintang?.trim() && formData.bujur?.trim()
          ? `${formData.lintang.trim()}, ${formData.bujur.trim()}`
          : null),
    };

    if (!isStaffEditor) {
      delete basePayload.nama_siswa;
      delete basePayload.nis;
      delete basePayload.kelas_id;
      delete basePayload.kelas_awal_id;
      delete basePayload.jenis_pendaftaran;
      delete basePayload.no_surat_pindah;
      delete basePayload.alasan_pindah;
      delete basePayload.status;
      delete basePayload.no_rfid;
      delete basePayload.email;
      delete basePayload.tanggal_masuk;
      delete basePayload.tanggal_keluar;
      delete basePayload.alasan_keluar;
    } else {
      const isPindahan = String(formData.jenis_pendaftaran || 'BARU').toUpperCase() === 'PINDAHAN';
      basePayload.nama_siswa = formatBiodataText(formData.nama_siswa, 'uppercase', { trim: true }) || undefined;
      basePayload.nis = formData.nis?.trim() || undefined;
      basePayload.no_rfid = formData.no_rfid?.trim() || null;
      basePayload.email = formData.email?.trim() || undefined;
      basePayload.kelas_id = formData.kelas_id || undefined;
      basePayload.jenis_pendaftaran = isPindahan ? 'PINDAHAN' : 'BARU';
      basePayload.kelas_awal_id =
        formData.kelas_awal_id || (isPindahan ? (formData.kelas_id || null) : null);
      basePayload.no_surat_pindah = isPindahan ? (formData.no_surat_pindah?.trim() || null) : null;
      basePayload.alasan_pindah = isPindahan ? (formatBiodataText(formData.alasan_pindah, 'capitalize', { trim: true }) || null) : null;
      basePayload.status = formData.status || 'AKTIF';
      basePayload.tanggal_masuk = formData.tanggal_masuk || null;
      basePayload.tanggal_keluar = formData.status !== 'AKTIF' ? (formData.tanggal_keluar || null) : null;
      basePayload.alasan_keluar = formData.status !== 'AKTIF' ? (formatBiodataText(formData.alasan_keluar, 'capitalize', { trim: true }) || null) : null;
    }

    return basePayload;
  };

  if (!isOpen) return null;

  const handleNext = () => {
    if (step < 3) setStep(prev => prev + 1);
  };

  const handlePrev = () => {
    if (step > 1) setStep(prev => prev - 1);
  };

  const handleSubmitFinal = async () => {
    try {
      if (isCreateMode) {
        if (!formData.nama_siswa.trim()) {
          toast.error('Nama lengkap siswa wajib diisi');
          setStep(1);
          return;
        }
        if (!formData.kelas_id) {
          toast.error('Rombel kelas wajib dipilih');
          setStep(1);
          return;
        }
      }

      setIsSubmitting(true);
      const payload = getPreparedPayload();
      const targetSiswaId = siswa?.id || siswaIdProp;

      if (isCreateMode) {
        const created = await createSiswa(payload as any);
        const createdId = (created as any)?.id || (created as any)?.data?.id;
        if (selectedPhotoFile && createdId) {
          try {
            await uploadSiswaDocument({
              siswaId: createdId,
              file: selectedPhotoFile,
              kategori: 'FOTO',
              judul: `Foto Profil - ${formData.nama_siswa || 'Siswa'}`,
            });
          } catch (err) {
            console.error('Failed uploading photo document', err);
          }
        }
        queryClient.invalidateQueries({ queryKey: siswaQueryKeys.all });
        queryClient.invalidateQueries({ queryKey: ['walas-siswa'] });
        queryClient.invalidateQueries({ queryKey: ['walas-dashboard'] });
        queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
        queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
        toast.success('Siswa baru berhasil ditambahkan!');
        onSuccess?.();
        onClose();
        return;
      }

      if (selectedPhotoFile && targetSiswaId) {
        try {
          await uploadSiswaDocument({
            siswaId: targetSiswaId,
            file: selectedPhotoFile,
            kategori: 'FOTO',
            judul: `Foto Profil - ${studentName || 'Siswa'}`,
          });
        } catch (err) {
          console.error('Failed uploading photo document', err);
        }
      }

      if (targetSiswaId === 'demo-siswa-id') {
        toast.success('Data profil berhasil disimpan!');
        onClose();
        return;
      }

      if (targetSiswaId && isStaffEditor) {
        await updateSiswa(targetSiswaId, payload as any);
        queryClient.invalidateQueries({ queryKey: siswaQueryKeys.all });
        queryClient.invalidateQueries({ queryKey: ['walas-siswa'] });
        queryClient.invalidateQueries({ queryKey: ['walas-dashboard'] });
        queryClient.invalidateQueries({ queryKey: ['siswa-detail'] });
        queryClient.invalidateQueries({ queryKey: ['siswa-detail', targetSiswaId] });
        queryClient.invalidateQueries({ queryKey: ['eskul-members-pembinas-global'] });
        queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
      } else if (targetSiswaId && !isSiswa) {
        await updateSiswa(targetSiswaId, payload as any);
        queryClient.invalidateQueries({ queryKey: siswaQueryKeys.all });
        queryClient.invalidateQueries({ queryKey: ['siswa-detail', targetSiswaId] });
        queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
      } else {
        await updateMutationMe.mutateAsync(payload as any);
        queryClient.invalidateQueries({ queryKey: SISWA_ME_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: ['eskul-members-pembinas-global'] });
        queryClient.invalidateQueries({ queryKey: ['my-action-hub-dashboard'] });
      }
      
      toast.success('Biodata siswa berhasil diperbarui!');
      onSuccess?.();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menyimpan data siswa');
    } finally {
      setIsSubmitting(false);
    }
  };

  const sectionMeta = {
    pribadi: {
      title: 'Edit Data Pribadi',
      badge: 'SEKSI DATA PRIBADI',
      icon: User,
      color: 'emerald',
    },
    ekskul: {
      title: 'Edit Organisasi & Ekstrakurikuler',
      badge: 'SEKSI ORGANISASI & EKSKUL',
      icon: Users,
      color: 'indigo',
    },
    identitas: {
      title: 'Edit Identitas & Foto Profil Siswa',
      badge: 'SEKSI IDENTITAS & FOTO',
      icon: User,
      color: 'emerald',
    },
    biodata: {
      title: 'Edit Identitas & Foto Profil Siswa',
      badge: 'SEKSI IDENTITAS & FOTO',
      icon: User,
      color: 'emerald',
    },
    akademik: {
      title: 'Edit Penempatan Kelas & Data Akademik',
      badge: 'SEKSI AKADEMIK & ROMBEL',
      icon: ShieldCheck,
      color: 'indigo',
    },
    alamat: {
      title: 'Edit Kontak & Alamat Rumah',
      badge: 'SEKSI KONTAK & ALAMAT',
      icon: MapPin,
      color: 'sky',
    },
    kontak: {
      title: 'Edit Kontak & Alamat Rumah',
      badge: 'SEKSI KONTAK & ALAMAT',
      icon: MapPin,
      color: 'sky',
    },
    orangtua: {
      title: 'Edit Data Orang Tua / Wali',
      badge: 'SEKSI ORANG TUA / WALI',
      icon: Heart,
      color: 'amber',
    },
    all: {
      title: isCreateMode
        ? 'Tambah Siswa Baru'
        : step === 1
        ? 'Data Pribadi & Identitas Induk'
        : step === 2
        ? 'Alamat & Domisili Tempat Tinggal'
        : 'Data Orang Tua / Wali Murid & Ekskul',
      badge: isCreateMode ? 'TAMBAH SISWA BARU' : 'EDIT PROFIL SISWA',
      icon: Sparkles,
      color: 'emerald',
    }
  }[activeSection] || {
    title: isCreateMode ? 'Tambah Siswa Baru' : 'Edit Profil Siswa',
    badge: isCreateMode ? 'TAMBAH SISWA BARU' : 'EDIT PROFIL SISWA',
    icon: Sparkles,
    color: 'emerald',
  };

  const SectionIcon = sectionMeta.icon || Sparkles;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden my-auto text-slate-800 dark:text-slate-100"
      >
        {/* CLEAN MINIMALIST HEADER */}
        <div className="px-5 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="min-w-0 pr-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
              {isCreateMode
                ? 'Tambah Siswa Baru'
                : studentName
                ? `${sectionMeta.title}: ${studentName}`
                : sectionMeta.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isCreateMode
                ? 'Formulir terpadu pendaftaran & biodata peserta didik baru'
                : `${studentKelas ? `Kelas ${studentKelas}` : ''} ${studentNisn ? `• NISN: ${studentNisn}` : ''}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* CLEAN STEP TABS (Only visible when editing full profile) */}
        {activeSection === 'all' && (
          <div className="px-5 pt-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800">
            <div className="flex gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={cn(
                  "pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5",
                  step === 1
                    ? "border-blue-600 text-blue-600 dark:text-blue-400"
                    : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                <span>1. Data Pribadi</span>
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className={cn(
                  "pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5",
                  step === 2
                    ? "border-blue-600 text-blue-600 dark:text-blue-400"
                    : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                <span>2. Alamat & Domisili</span>
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className={cn(
                  "pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5",
                  step === 3
                    ? "border-blue-600 text-blue-600 dark:text-blue-400"
                    : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                )}
              >
                <span>3. Orang Tua & Wali</span>
              </button>
            </div>
          </div>
        )}

        {/* BODY CONTENT AREA */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[60vh] overflow-y-auto">
          {/* FOCUSED SECTION 1: DATA PRIBADI, IDENTITAS & AKADEMIK */}
          {(activeSection === 'pribadi' || activeSection === 'identitas' || activeSection === 'biodata' || activeSection === 'akademik' || (activeSection === 'all' && step === 1)) && (
            <motion.div
              key="sec-pribadi"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="space-y-4 text-xs"
            >
              {/* Compact Photo Upload */}
              {activeSection !== 'akademik' && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 flex items-center gap-3.5">
                  <div className="relative shrink-0">
                    {photoPreview || (siswa as any)?.foto || (siswa as any)?.foto_url ? (
                      <img
                        src={photoPreview || resolveProfilePhotoUrl((siswa as any)?.foto || (siswa as any)?.foto_url)}
                        alt="Foto Profil Siswa"
                        className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shadow-xs"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 flex items-center justify-center font-bold text-lg shadow-xs">
                        {(formData.nama_siswa || studentName) ? (formData.nama_siswa || studentName).charAt(0).toUpperCase() : 'S'}
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">Foto Profil / Pas Foto</h4>
                    <p className="text-[11px] text-slate-400">JPG/PNG maks. 5 MB untuk raport & kartu pelajar</p>
                    
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setShowWebcamModal(true)}
                        className="px-3 py-1 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all active:scale-95"
                      >
                        <Camera size={13} />
                        <span>Kamera</span>
                      </button>

                      <label className="px-3 py-1 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all active:scale-95">
                        <Upload size={13} />
                        <span>Pilih File</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setSelectedPhotoFile(file);
                              setPhotoPreview(URL.createObjectURL(file));
                            }
                          }}
                        />
                      </label>

                      {selectedPhotoFile && (
                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
                          ✓ Siap Disimpan
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* STAFF-ONLY BLOCK: Nama Lengkap, Rombel Kelas, NIS, Status, No. RFID, Email (Disembunyikan jika role Siswa) */}
              {isStaffEditor && (
                <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/70 dark:border-indigo-900/50 space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                      <ShieldCheck size={13} />
                      <span>Administrasi &amp; Penempatan Akademik</span>
                    </span>

                    {/* Segmented Switcher: Siswa Baru (Reguler) vs Siswa Pindahan (Mutasi Masuk) */}
                    <div className="inline-flex p-0.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-slate-700 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, jenis_pendaftaran: 'BARU' })}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold transition-all cursor-pointer',
                          formData.jenis_pendaftaran !== 'PINDAHAN'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        )}
                      >
                        Siswa Baru (Reguler)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            jenis_pendaftaran: 'PINDAHAN',
                            kelas_awal_id: prev.kelas_awal_id || prev.kelas_id,
                            tanggal_masuk: prev.tanggal_masuk || new Date().toISOString().split('T')[0],
                          }))
                        }
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold transition-all cursor-pointer',
                          formData.jenis_pendaftaran === 'PINDAHAN'
                            ? 'bg-amber-500 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        )}
                      >
                        Siswa Pindahan (Mutasi Masuk)
                      </button>
                    </div>
                  </div>

                  {/* Panel Khusus Mutasi Masuk (hanya tampil saat varian PINDAHAN aktif) */}
                  {formData.jenis_pendaftaran === 'PINDAHAN' && (
                    <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[10.5px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          Data Mutasi Masuk (Siswa Pindahan — {jenjang})
                        </span>
                        <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                          Kelas Awal Rapor otomatis mengikuti kelas diterima
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200">
                            Sekolah Asal Pindahan ({jenjang} Sebelumnya)
                          </label>
                          <input
                            type="text"
                            value={formData.sekolah_asal}
                            onChange={e => setFormData({ ...formData, sekolah_asal: formatAutoCapitalize(e.target.value) })}
                            placeholder={`Contoh: ${jenjang} Negeri 2 ...`}
                            className="w-full h-9 px-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200">
                            Tanggal Diterima / Masuk <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="date"
                            value={formData.tanggal_masuk}
                            onChange={e => setFormData({ ...formData, tanggal_masuk: e.target.value })}
                            className="w-full h-9 px-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200">
                            No. Surat Pindah / Mutasi (Opsional)
                          </label>
                          <input
                            type="text"
                            value={formData.no_surat_pindah}
                            onChange={e => setFormData({ ...formData, no_surat_pindah: e.target.value })}
                            placeholder="Contoh: 421.5/128/SMKN2/2026"
                            className="w-full h-9 px-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200">
                            Alasan Pindah (Opsional)
                          </label>
                          <input
                            type="text"
                            value={formData.alasan_pindah}
                            onChange={e => setFormData({ ...formData, alasan_pindah: formatAutoCapitalize(e.target.value) })}
                            placeholder="Contoh: Ikut Orang Tua / Pindah Domisili"
                            className="w-full h-9 px-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <label className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200">
                            Diterima di Kelas (Untuk Butir 11 Rapor — Otomatis Ikut Rombel Penempatan)
                          </label>
                          <select
                            value={formData.kelas_awal_id || formData.kelas_id}
                            onChange={e => setFormData({ ...formData, kelas_awal_id: e.target.value })}
                            className="w-full h-9 px-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          >
                            <option value="">-- Otomatis Sama dengan Rombel Penempatan --</option>
                            {kelasOptions.map(k => (
                              <option key={k.value} value={k.value}>{(k as any).nama_kelas || k.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center justify-between gap-1.5">
                        <span>Nama Lengkap Siswa (Sesuai Ijazah) <span className="text-rose-500">*</span></span>
                        {siswa?.id && (
                          <FieldDocumentTrigger
                            entityType="SISWA"
                            entityId={siswa.id}
                            entityName={formData.nama_siswa || studentName}
                            kategori="AKTA"
                            label="Akta Lahir"
                          />
                        )}
                      </label>
                      <input
                        type="text"
                        value={formData.nama_siswa}
                        onChange={e => setFormData({ ...formData, nama_siswa: formatAllCaps(e.target.value) })}
                        placeholder="Masukkan nama lengkap sesuai ijazah..."
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs uppercase text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Rombel Kelas {isCreateMode && <span className="text-rose-500">*</span>}
                      </label>
                      <select
                        value={formData.kelas_id}
                        onChange={e => setFormData({ ...formData, kelas_id: e.target.value })}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      >
                        <option value="">-- Pilih Rombel Kelas --</option>
                        {kelasOptions.map(k => (
                          <option key={k.value} value={k.value}>{(k as any).nama_kelas || k.label}</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Nomor Induk Siswa (NIS)
                      </label>
                      <input
                        type="text"
                        value={formData.nis}
                        onChange={e => setFormData({ ...formData, nis: e.target.value })}
                        placeholder="NIS Sekolah..."
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Status Keaktifan Siswa
                      </label>
                      <select
                        value={formData.status}
                        onChange={e => setFormData({ ...formData, status: e.target.value })}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      >
                        {STATUS_SISWA_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        No. Kartu RFID (Tap Gerbang)
                      </label>
                      <input
                        type="text"
                        value={formData.no_rfid}
                        onChange={e => setFormData({ ...formData, no_rfid: e.target.value })}
                        placeholder="Scan / ketik nomor RFID..."
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Email Login Akun Siswa (LMS)
                      </label>
                      <input
                        type="email"
                        value={formData.email}
                        onChange={e => setFormData({ ...formData, email: e.target.value })}
                        placeholder="siswa@sekolah.sch.id"
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Tanggal Masuk / Diterima
                      </label>
                      <input
                        type="date"
                        value={formData.tanggal_masuk}
                        onChange={e => setFormData({ ...formData, tanggal_masuk: e.target.value })}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      />
                    </div>

                    {formData.status !== 'AKTIF' && (
                      <>
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                            Tanggal Keluar / Lulus
                          </label>
                          <input
                            type="date"
                            value={formData.tanggal_keluar}
                            onChange={e => setFormData({ ...formData, tanggal_keluar: e.target.value })}
                            className="w-full h-10 px-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500 transition-all"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                            Alasan Keluar / Mutasi
                          </label>
                          <input
                            type="text"
                            value={formData.alasan_keluar}
                            onChange={e => setFormData({ ...formData, alasan_keluar: formatAutoCapitalize(e.target.value) })}
                            placeholder="Keterangan lulus / mutasi..."
                            className="w-full h-10 px-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500 transition-all"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center justify-between gap-1.5 flex-wrap">
                    <span className="flex items-center gap-1.5">
                      <CreditCard size={13} className="text-emerald-500" />
                      <span>NIK (Nomor Induk Kependudukan)</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      {siswa?.id && (
                        <FieldDocumentTrigger
                          entityType="SISWA"
                          entityId={siswa.id}
                          entityName={studentName}
                          kategori="KK"
                          label="KK"
                        />
                      )}
                      {renderFieldStatusBadge(formData.nik)}
                    </div>
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={formData.nik}
                    onChange={e => setFormData({ ...formData, nik: e.target.value })}
                    placeholder="16 digit NIK..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center justify-between gap-1.5 flex-wrap">
                    <span className="flex items-center gap-1.5">
                      <CreditCard size={13} className="text-emerald-500" />
                      <span>No. Kartu Keluarga (KK)</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      {siswa?.id && (
                        <FieldDocumentTrigger
                          entityType="SISWA"
                          entityId={siswa.id}
                          entityName={studentName}
                          kategori="KK"
                          label="KK"
                        />
                      )}
                      {renderFieldStatusBadge(formData.no_kk)}
                    </div>
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={formData.no_kk}
                    onChange={e => setFormData({ ...formData, no_kk: e.target.value })}
                    placeholder="16 digit No. KK..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center justify-between gap-1.5 flex-wrap">
                    <span className="flex items-center gap-1.5">
                      <CreditCard size={13} className="text-indigo-500" />
                      <span>NISN (Nasional)</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      {siswa?.id && (
                        <FieldDocumentTrigger
                          entityType="SISWA"
                          entityId={siswa.id}
                          entityName={studentName}
                          kategori="NISN"
                          label="Kartu NISN"
                        />
                      )}
                      {renderFieldStatusBadge(formData.nisn)}
                    </div>
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={formData.nisn}
                    onChange={e => setFormData({ ...formData, nisn: e.target.value })}
                    placeholder="10 digit NISN..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <Phone size={13} className="text-emerald-500" />
                    <span>No. HP / WhatsApp Siswa</span>
                    {renderFieldStatusBadge(formData.no_hp)}
                  </label>
                  <input
                    type="text"
                    value={formData.no_hp}
                    onChange={e => setFormData({ ...formData, no_hp: e.target.value })}
                    placeholder="Contoh: 087713346462"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <User size={13} className="text-indigo-500" />
                    <span>Jenis Kelamin</span>
                    {renderFieldStatusBadge(formData.jenis_kelamin)}
                  </label>
                  <select
                    value={formData.jenis_kelamin}
                    onChange={e => setFormData({ ...formData, jenis_kelamin: e.target.value })}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  >
                    <option value="L">Laki-laki (L)</option>
                    <option value="P">Perempuan (P)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <MapPin size={13} className="text-sky-500" />
                    <span>Tempat Lahir</span>
                    {renderFieldStatusBadge(formData.tempat_lahir)}
                  </label>
                  <input
                    type="text"
                    value={formData.tempat_lahir}
                    onChange={e => setFormData({ ...formData, tempat_lahir: formatAutoCapitalize(e.target.value) })}
                    placeholder="Kota/Kabupaten kelahiran..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <Calendar size={13} className="text-amber-500" />
                    <span>Tanggal Lahir</span>
                    {renderFieldStatusBadge(formData.tanggal_lahir)}
                  </label>
                  <input
                    type="date"
                    value={formData.tanggal_lahir}
                    onChange={e => setFormData({ ...formData, tanggal_lahir: e.target.value })}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <Ruler size={13} className="text-emerald-500" />
                    <span>Tinggi Badan (cm)</span>
                    {renderFieldStatusBadge(formData.tinggi_badan)}
                  </label>
                  <input
                    type="number"
                    value={formData.tinggi_badan}
                    onChange={e => setFormData({ ...formData, tinggi_badan: e.target.value })}
                    placeholder="Contoh: 168"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <Weight size={13} className="text-blue-500" />
                    <span>Berat Badan (kg)</span>
                    {renderFieldStatusBadge(formData.berat_badan)}
                  </label>
                  <input
                    type="number"
                    value={formData.berat_badan}
                    onChange={e => setFormData({ ...formData, berat_badan: e.target.value })}
                    placeholder="Contoh: 55"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <span>Anak Ke-</span>
                    {renderFieldStatusBadge(formData.anak_ke)}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formData.anak_ke}
                    onChange={e => setFormData({ ...formData, anak_ke: e.target.value })}
                    placeholder="Contoh: 1"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <span>Agama</span>
                    {renderFieldStatusBadge(formData.agama)}
                  </label>
                  <select
                    value={formData.agama}
                    onChange={e => setFormData({ ...formData, agama: e.target.value })}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  >
                    <option value="">-- Pilih Agama --</option>
                    {AGAMA_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.label}>{opt.label}</option>
                    ))}
                    {formData.agama && !AGAMA_OPTIONS.some(o => o.label.toLowerCase() === formData.agama.toLowerCase() || o.value.toLowerCase() === formData.agama.toLowerCase()) && (
                      <option value={formData.agama}>{formData.agama}</option>
                    )}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <span>Sekolah Asal (SMP / MTs)</span>
                    {renderFieldStatusBadge(formData.sekolah_asal)}
                  </label>
                  <input
                    type="text"
                    value={formData.sekolah_asal}
                    onChange={e => setFormData({ ...formData, sekolah_asal: formatAutoCapitalize(e.target.value) })}
                    placeholder="Contoh: SMP Negeri 1 Plered..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <span>No. Ijazah SMP / MTs</span>
                    {renderFieldStatusBadge(formData.no_ijazah_smp)}
                  </label>
                  <input
                    type="text"
                    value={formData.no_ijazah_smp}
                    onChange={e => setFormData({ ...formData, no_ijazah_smp: e.target.value })}
                    placeholder="Nomor seri ijazah SMP/MTs..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <span>Hobi / Kegemaran</span>
                    {renderFieldStatusBadge(formData.hobi)}
                  </label>
                  <input
                    type="text"
                    value={formData.hobi}
                    onChange={e => setFormData({ ...formData, hobi: formatAutoCapitalize(e.target.value) })}
                    placeholder="Contoh: Main Bola, Membaca..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <span>Cita-cita</span>
                    {renderFieldStatusBadge(formData.cita_cita)}
                  </label>
                  <input
                    type="text"
                    value={formData.cita_cita}
                    onChange={e => setFormData({ ...formData, cita_cita: formatAutoCapitalize(e.target.value) })}
                    placeholder="Contoh: Ingin menjadi TNI, Dokter, Programmer..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
              </div>

              {/* Kesejahteraan & Kebutuhan Khusus (Dapodik) */}
              <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 space-y-3.5">
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Kesejahteraan &amp; Kebutuhan Khusus (Dapodik)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Kebutuhan Khusus (Opsional)
                    </label>
                    <input
                      type="text"
                      value={formData.kebutuhan_khusus}
                      onChange={e => setFormData({ ...formData, kebutuhan_khusus: formatAutoCapitalize(e.target.value) })}
                      placeholder="Kosongkan jika tidak ada (misal: Tidak Ada / Tuna Netra / dll)"
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                    />
                  </div>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 cursor-pointer">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Penerima KPS / PKH</span>
                    <input
                      type="checkbox"
                      checked={Boolean(formData.penerima_kps)}
                      onChange={e => setFormData({ ...formData, penerima_kps: e.target.checked })}
                      className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 cursor-pointer">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Penerima KIP (PIP)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(formData.penerima_kip)}
                      onChange={e => setFormData({ ...formData, penerima_kip: e.target.checked, no_kip: e.target.checked ? formData.no_kip : '' })}
                      className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                    />
                  </label>

                  {formData.penerima_kip && (
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Nomor KIP / Kartu Indonesia Pintar
                      </label>
                      <input
                        type="text"
                        value={formData.no_kip}
                        onChange={e => setFormData({ ...formData, no_kip: e.target.value })}
                        placeholder="Masukkan nomor kartu KIP..."
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                      />
                    </div>
                  )}

                  {isStaffEditor && (
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Catatan Khusus Siswa (Opsional)
                      </label>
                      <textarea
                        rows={2}
                        value={formData.catatan}
                        onChange={e => setFormData({ ...formData, catatan: formatAutoCapitalize(e.target.value) })}
                        placeholder="Catatan administratif, riwayat kesehatan, atau keterangan tambahan..."
                        className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all resize-none"
                      />
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {/* FOCUSED SECTION 2: ORGANISASI DAN EKSTRAKURIKULER */}
          {(activeSection === 'ekskul' || (activeSection === 'all' && step === 3)) && (
            <motion.div
              key="sec-ekskul"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3 p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <h4 className="font-extrabold text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                    <Users size={14} /> Keanggotaan Organisasi
                  </h4>

                  <div className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold text-slate-800 dark:text-slate-200">Anggota OSIS</span>
                    <select
                      value={formData.is_osis ? '1' : '0'}
                      onChange={e => setFormData({ ...formData, is_osis: e.target.value === '1' })}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold text-xs"
                    >
                      <option value="0">Tidak</option>
                      <option value="1">Ya (Aktif)</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold text-slate-800 dark:text-slate-200">Anggota MPK</span>
                    <select
                      value={formData.is_mpk ? '1' : '0'}
                      onChange={e => setFormData({ ...formData, is_mpk: e.target.value === '1' })}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold text-xs"
                    >
                      <option value="0">Tidak</option>
                      <option value="1">Ya (Aktif)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-3 p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <h4 className="font-extrabold text-xs uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <Sparkles size={14} /> Pilihan Ekstrakurikuler
                  </h4>

                  {!isStaffEditor && lockedEskulNames.size > 0 && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-[11px] leading-relaxed">
                      <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Pemberitahuan Registrasi Eskul:</span>{' '}
                        {isEskul1LockedByPembina || isEskul2LockedByPembina
                          ? 'Keanggotaan ekstrakurikuler Anda saat ini telah dikunci oleh Pembina Eskul dan tidak dapat diubah sendiri.'
                          : 'Beberapa ekstrakurikuler sedang dikunci pendaftarannya oleh Pembina Eskul (bertanda "Pendaftaran Dikunci").'}{' '}
                        Silakan hubungi Pembina Eskul terkait jika ingin mendaftar atau mengubah keanggotaan.
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Ekstrakurikuler 1 (Utama)</label>
                      {isEskul1LockedByPembina && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          Dikunci Pembina
                        </span>
                      )}
                    </div>
                    {eskulOptions.length > 0 ? (
                      <select
                        value={formData.ekskul_1}
                        disabled={isEskul1LockedByPembina}
                        onChange={e => setFormData({ ...formData, ekskul_1: e.target.value })}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-65 disabled:cursor-not-allowed"
                      >
                        <option value="">-- Pilih Ekstrakurikuler Utama --</option>
                        {formData.ekskul_1 && !eskulOptions.some(o => o.value === formData.ekskul_1) && (
                          <option value={formData.ekskul_1}>{formData.ekskul_1}</option>
                        )}
                        {eskulOptions.map(opt => (
                          <option
                            key={opt.value}
                            value={opt.value}
                            disabled={!isStaffEditor && opt.isLocked && opt.value !== formData.ekskul_1}
                          >
                            {opt.label}{opt.isLocked ? ' (Pendaftaran Dikunci)' : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={formData.ekskul_1}
                        onChange={e => setFormData({ ...formData, ekskul_1: formatAutoCapitalize(e.target.value) })}
                        placeholder="Contoh: Pramuka, PMR..."
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                      />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Ekstrakurikuler 2 (Pilihan)</label>
                      {isEskul2LockedByPembina && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                          Dikunci Pembina
                        </span>
                      )}
                    </div>
                    {eskulOptions.length > 0 ? (
                      <select
                        value={formData.ekskul_2}
                        disabled={isEskul2LockedByPembina}
                        onChange={e => setFormData({ ...formData, ekskul_2: e.target.value })}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-65 disabled:cursor-not-allowed"
                      >
                        <option value="">-- Pilih Ekstrakurikuler Pilihan (Opsional) --</option>
                        {formData.ekskul_2 && !eskulOptions.some(o => o.value === formData.ekskul_2) && (
                          <option value={formData.ekskul_2}>{formData.ekskul_2}</option>
                        )}
                        {eskulOptions.map(opt => (
                          <option
                            key={opt.value}
                            value={opt.value}
                            disabled={!isStaffEditor && opt.isLocked && opt.value !== formData.ekskul_2}
                          >
                            {opt.label}{opt.isLocked ? ' (Pendaftaran Dikunci)' : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={formData.ekskul_2}
                        onChange={e => setFormData({ ...formData, ekskul_2: formatAutoCapitalize(e.target.value) })}
                        placeholder="Contoh: Futsal, Basket, Paskibra..."
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                      />
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* FOCUSED SECTION 3: KONTAK & ALAMAT (HIERARCHICAL CASCADING FLOW) */}
          {(activeSection === 'alamat' || activeSection === 'kontak' || (activeSection === 'all' && step === 2)) && (
            <motion.div
              key="sec-alamat"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="space-y-4 text-xs"
            >
              {(activeSection === 'alamat' || activeSection === 'kontak') && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5 flex-wrap">
                    <Phone size={13} className="text-emerald-500" />
                    <span>No. HP / WhatsApp Siswa</span>
                    {renderFieldStatusBadge(formData.no_hp)}
                  </label>
                  <input
                    type="text"
                    value={formData.no_hp}
                    onChange={e => setFormData({ ...formData, no_hp: e.target.value })}
                    placeholder="Contoh: 087713346462"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* 1. PROVINSI (Paling Utama / Pertama) */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    1. Provinsi <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formData.provinsi}
                    onChange={e => setFormData({ ...formData, provinsi: e.target.value, kabupaten: '', kecamatan: '', kelurahan: '' })}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  >
                    <option value="">-- Pilih Provinsi --</option>
                    {PROVINSI_INDONESIA_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.label}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* 2. KABUPATEN / KOTA (Tersaring Otomatis Berdasarkan Provinsi) */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    2. Kabupaten / Kota
                  </label>
                  <select
                    value={formData.kabupaten}
                    onChange={e => setFormData({ ...formData, kabupaten: e.target.value, kecamatan: '', kelurahan: '' })}
                    disabled={!formData.provinsi}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50"
                  >
                    <option value="">{formData.provinsi ? (kabupatenOptions.length > 0 ? '-- Pilih Kabupaten/Kota --' : 'Memuat Kota...') : '-- Pilih Provinsi Terlebih Dahulu --'}</option>
                    {kabupatenOptions.map(opt => (
                      <option key={opt.value} value={opt.label}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* 3. KECAMATAN (Tersaring Otomatis Berdasarkan Kabupaten / Fallback Text Input) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      3. Kecamatan
                    </label>
                    {formData.kabupaten && !loadingKecamatan && kecamatanOptions.length === 0 && (
                      <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">
                        Ketik nama kecamatan
                      </span>
                    )}
                  </div>

                  {formData.kabupaten && !loadingKecamatan && kecamatanOptions.length === 0 ? (
                    <input
                      type="text"
                      value={formData.kecamatan}
                      onChange={e => setFormData({ ...formData, kecamatan: formatAutoCapitalize(e.target.value), kelurahan: '', kode_pos: '' })}
                      placeholder="Ketik nama Kecamatan..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    />
                  ) : (
                    <select
                      value={formData.kecamatan}
                      onChange={e => setFormData({ ...formData, kecamatan: e.target.value, kelurahan: '', kode_pos: '' })}
                      disabled={!formData.kabupaten || loadingKecamatan}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50"
                    >
                      <option value="">
                        {!formData.kabupaten
                          ? '-- Pilih Kota/Kabupaten Terlebih Dahulu --'
                          : loadingKecamatan
                          ? 'Memuat Kecamatan...'
                          : '-- Pilih Kecamatan --'}
                      </option>
                      {formData.kecamatan && !kecamatanOptions.some(o => o.value === formData.kecamatan || o.label === formData.kecamatan) && (
                        <option value={formData.kecamatan}>{formData.kecamatan}</option>
                      )}
                      {kecamatanOptions.map(opt => (
                        <option key={opt.value} value={opt.label}>{opt.label}</option>
                      ))}
                    </select>
                  )}
                </div>

                {/* 4. KELURAHAN / DESA (Tersaring Otomatis Berdasarkan Database / Fallback Text Input) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      4. Kelurahan / Desa
                    </label>
                    {formData.kecamatan && !loadingKelurahan && kelurahanOptions.length === 0 && (
                      <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">
                        Ketik nama desa
                      </span>
                    )}
                  </div>

                  {formData.kecamatan && !loadingKelurahan && kelurahanOptions.length === 0 ? (
                    <input
                      type="text"
                      value={formData.kelurahan}
                      onChange={e => setFormData({ ...formData, kelurahan: formatAutoCapitalize(e.target.value) })}
                      placeholder="Ketik nama Kelurahan / Desa..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    />
                  ) : (
                    <select
                      value={formData.kelurahan}
                      onChange={e => setFormData({ ...formData, kelurahan: e.target.value })}
                      disabled={!formData.kecamatan || loadingKelurahan}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50"
                    >
                      <option value="">
                        {!formData.kecamatan
                          ? '-- Pilih Kecamatan Terlebih Dahulu --'
                          : loadingKelurahan
                          ? 'Memuat Desa...'
                          : '-- Pilih Kelurahan/Desa --'}
                      </option>
                      {formData.kelurahan && !kelurahanOptions.some(o => o.value === formData.kelurahan || o.label === formData.kelurahan) && (
                        <option value={formData.kelurahan}>{formData.kelurahan}</option>
                      )}
                      {kelurahanOptions.map(opt => (
                        <option key={opt.value} value={opt.label}>{opt.label}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* RT & RW (Tepat Setelah Kelurahan/Desa) & KODE POS (Auto-Detect) */}
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">RT</label>
                  <input
                    type="text"
                    value={formData.rt}
                    onChange={e => setFormData({ ...formData, rt: e.target.value })}
                    placeholder="001"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">RW</label>
                  <input
                    type="text"
                    value={formData.rw}
                    onChange={e => setFormData({ ...formData, rw: e.target.value })}
                    placeholder="002"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    Kode Pos <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">(Auto)</span>
                  </label>
                  <input
                    type="text"
                    value={formData.kode_pos}
                    onChange={e => setFormData({ ...formData, kode_pos: e.target.value })}
                    placeholder="41162"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                  />
                </div>
              </div>

              {/* 5. NAMA KAMPUNG */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  5. Nama Kampung
                </label>
                <textarea
                  rows={2}
                  value={formData.alamat}
                  onChange={e => setFormData({ ...formData, alamat: formatAutoCapitalize(e.target.value) })}
                  placeholder="Contoh: Kp. Cibogo Girang..."
                  className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Dusun / Lingkungan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={formData.dusun}
                    onChange={e => setFormData({ ...formData, dusun: formatAutoCapitalize(e.target.value) })}
                    placeholder="Contoh: Dusun Krajan..."
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">Moda Transportasi Ke Sekolah</label>
                  <select
                    value={formData.transportasi}
                    onChange={e => setFormData({ ...formData, transportasi: e.target.value })}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  >
                    <option value="">-- Pilih Transportasi --</option>
                    {TRANSPORTASI_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.label}>{opt.label}</option>
                    ))}
                    {formData.transportasi && !TRANSPORTASI_OPTIONS.some(o => o.label.toLowerCase() === formData.transportasi.toLowerCase() || o.value.toLowerCase() === formData.transportasi.toLowerCase()) && (
                      <option value={formData.transportasi}>{formData.transportasi}</option>
                    )}
                  </select>
                </div>
              </div>

              {/* Geolokasi Rumah (Lintang, Bujur, Koordinat) */}
              <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Koordinat Lokasi Rumah (Geolokasi / Dapodik)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!navigator.geolocation) {
                        toast.error('Browser tidak mendukung geolokasi.');
                        return;
                      }
                      const tid = toast.loading('Mengambil titik GPS saat ini...');
                      navigator.geolocation.getCurrentPosition(
                        (pos) => {
                          const lat = pos.coords.latitude.toFixed(6);
                          const lng = pos.coords.longitude.toFixed(6);
                          setFormData((prev) => ({
                            ...prev,
                            lintang: lat,
                            bujur: lng,
                            koordinat: `${lat}, ${lng}`,
                          }));
                          toast.success('Koordinat GPS berhasil diambil!', { id: tid });
                        },
                        () => {
                          toast.error('Gagal mengambil GPS. Pastikan izin lokasi aktif.', { id: tid });
                        },
                        { enableHighAccuracy: true, timeout: 10000 }
                      );
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold cursor-pointer transition-colors"
                  >
                    Ambil GPS Saat Ini
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400">Lintang (Latitude)</label>
                    <input
                      type="text"
                      value={formData.lintang}
                      onChange={e => {
                        const lat = e.target.value;
                        setFormData(prev => ({
                          ...prev,
                          lintang: lat,
                          koordinat: lat && prev.bujur ? `${lat}, ${prev.bujur}` : prev.koordinat,
                        }));
                      }}
                      placeholder="-6.631234"
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400">Bujur (Longitude)</label>
                    <input
                      type="text"
                      value={formData.bujur}
                      onChange={e => {
                        const lng = e.target.value;
                        setFormData(prev => ({
                          ...prev,
                          bujur: lng,
                          koordinat: prev.lintang && lng ? `${prev.lintang}, ${lng}` : prev.koordinat,
                        }));
                      }}
                      placeholder="107.441234"
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400">Koordinat Gabungan</label>
                    <input
                      type="text"
                      value={formData.koordinat}
                      onChange={e => setFormData({ ...formData, koordinat: e.target.value })}
                      placeholder="-6.631234, 107.441234"
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* FOCUSED SECTION 4: ORANG TUA / WALI MURID */}
          {(activeSection === 'orangtua' || (activeSection === 'all' && step === 3)) && (
            <motion.div
              key="sec-orangtua"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* AYAH */}
                <div className="space-y-3 p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <h4 className="font-extrabold text-xs uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <User size={14} /> Data Ayah Kandung
                  </h4>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Nama Ayah</label>
                    <input
                      type="text"
                      value={formData.nama_ayah}
                      onChange={e => setFormData({ ...formData, nama_ayah: formatAllCaps(e.target.value) })}
                      placeholder="Nama lengkap ayah..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs uppercase text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">NIK Ayah (16 Digit)</label>
                    <input
                      type="text"
                      maxLength={16}
                      value={formData.nik_ayah}
                      onChange={e => setFormData({ ...formData, nik_ayah: e.target.value })}
                      placeholder="16 digit NIK ayah..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">No. HP / WA Ayah</label>
                    <input
                      type="text"
                      value={formData.no_hp_ayah}
                      onChange={e => setFormData({ ...formData, no_hp_ayah: e.target.value })}
                      placeholder="087779902007..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Pekerjaan Ayah</label>
                    <select
                      value={formData.pekerjaan_ayah}
                      onChange={e => setFormData({ ...formData, pekerjaan_ayah: e.target.value })}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                    >
                      <option value="">-- Pilih Pekerjaan Ayah --</option>
                      {PEKERJAAN_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.label}>{opt.label}</option>
                      ))}
                      {formData.pekerjaan_ayah && !PEKERJAAN_OPTIONS.some(o => o.label.toLowerCase() === formData.pekerjaan_ayah.toLowerCase() || o.value.toLowerCase() === formData.pekerjaan_ayah.toLowerCase()) && (
                        <option value={formData.pekerjaan_ayah}>{formData.pekerjaan_ayah}</option>
                      )}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Pendidikan Ayah</label>
                      <select
                        value={formData.pendidikan_ayah}
                        onChange={e => setFormData({ ...formData, pendidikan_ayah: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                      >
                        <option value="">-- Pendidikan --</option>
                        {PENDIDIKAN_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.label}>{opt.label}</option>
                        ))}
                        {formData.pendidikan_ayah && !PENDIDIKAN_OPTIONS.some(o => o.label.toLowerCase() === formData.pendidikan_ayah.toLowerCase() || o.value.toLowerCase() === formData.pendidikan_ayah.toLowerCase()) && (
                          <option value={formData.pendidikan_ayah}>{formData.pendidikan_ayah}</option>
                        )}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Penghasilan Ayah</label>
                      <select
                        value={formData.penghasilan_ayah}
                        onChange={e => setFormData({ ...formData, penghasilan_ayah: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                      >
                        <option value="">-- Penghasilan --</option>
                        {PENGHASILAN_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.label}>{opt.label}</option>
                        ))}
                        {formData.penghasilan_ayah && !PENGHASILAN_OPTIONS.some(o => o.label.toLowerCase() === formData.penghasilan_ayah.toLowerCase() || o.value.toLowerCase() === formData.penghasilan_ayah.toLowerCase()) && (
                          <option value={formData.penghasilan_ayah}>{formData.penghasilan_ayah}</option>
                        )}
                      </select>
                    </div>
                  </div>
                </div>

                {/* IBU */}
                <div className="space-y-3 p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200/80 dark:border-slate-800">
                  <h4 className="font-extrabold text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                    <User size={14} /> Data Ibu Kandung
                  </h4>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Nama Ibu</label>
                    <input
                      type="text"
                      value={formData.nama_ibu}
                      onChange={e => setFormData({ ...formData, nama_ibu: formatAllCaps(e.target.value) })}
                      placeholder="Nama lengkap ibu..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs uppercase text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">NIK Ibu (16 Digit)</label>
                    <input
                      type="text"
                      maxLength={16}
                      value={formData.nik_ibu}
                      onChange={e => setFormData({ ...formData, nik_ibu: e.target.value })}
                      placeholder="16 digit NIK ibu..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">No. HP / WA Ibu</label>
                    <input
                      type="text"
                      value={formData.no_hp_ibu}
                      onChange={e => setFormData({ ...formData, no_hp_ibu: e.target.value })}
                      placeholder="082122319562..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Pekerjaan Ibu</label>
                    <select
                      value={formData.pekerjaan_ibu}
                      onChange={e => setFormData({ ...formData, pekerjaan_ibu: e.target.value })}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                    >
                      <option value="">-- Pilih Pekerjaan Ibu --</option>
                      {PEKERJAAN_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.label}>{opt.label}</option>
                      ))}
                      {formData.pekerjaan_ibu && !PEKERJAAN_OPTIONS.some(o => o.label.toLowerCase() === formData.pekerjaan_ibu.toLowerCase() || o.value.toLowerCase() === formData.pekerjaan_ibu.toLowerCase()) && (
                        <option value={formData.pekerjaan_ibu}>{formData.pekerjaan_ibu}</option>
                      )}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Pendidikan Ibu</label>
                      <select
                        value={formData.pendidikan_ibu}
                        onChange={e => setFormData({ ...formData, pendidikan_ibu: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                      >
                        <option value="">-- Pendidikan --</option>
                        {PENDIDIKAN_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.label}>{opt.label}</option>
                        ))}
                        {formData.pendidikan_ibu && !PENDIDIKAN_OPTIONS.some(o => o.label.toLowerCase() === formData.pendidikan_ibu.toLowerCase() || o.value.toLowerCase() === formData.pendidikan_ibu.toLowerCase()) && (
                          <option value={formData.pendidikan_ibu}>{formData.pendidikan_ibu}</option>
                        )}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Penghasilan Ibu</label>
                      <select
                        value={formData.penghasilan_ibu}
                        onChange={e => setFormData({ ...formData, penghasilan_ibu: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                      >
                        <option value="">-- Penghasilan --</option>
                        {PENGHASILAN_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.label}>{opt.label}</option>
                        ))}
                        {formData.penghasilan_ibu && !PENGHASILAN_OPTIONS.some(o => o.label.toLowerCase() === formData.penghasilan_ibu.toLowerCase() || o.value.toLowerCase() === formData.penghasilan_ibu.toLowerCase()) && (
                          <option value={formData.penghasilan_ibu}>{formData.penghasilan_ibu}</option>
                        )}
                      </select>
                    </div>
                  </div>
                </div>

                {/* WALI MURID (OPSIONAL - TERPISAH DARI ORANG TUA) */}
                <div className="space-y-3 p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200/80 dark:border-slate-800 sm:col-span-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h4 className="font-extrabold text-xs uppercase tracking-wider text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                        <User size={14} /> Data Wali Murid (Opsional — Isi Hanya Jika Tinggal Bersama Wali)
                      </h4>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Kosongkan bagian ini jika siswa tinggal bersama Orang Tua kandung.
                      </p>
                    </div>
                    {(formData.nama_wali || formData.nik_wali || formData.no_hp_wali || formData.hubungan_wali || formData.pekerjaan_wali || formData.penghasilan_wali) && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({
                            ...formData,
                            nama_wali: '',
                            nik_wali: '',
                            hubungan_wali: '',
                            no_hp_wali: '',
                            pekerjaan_wali: '',
                            penghasilan_wali: '',
                          })
                        }
                        className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                      >
                        Kosongkan Data Wali
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Nama Wali</label>
                      <input
                        type="text"
                        value={formData.nama_wali}
                        onChange={e => {
                          const nextNama = formatAllCaps(e.target.value);
                          if (!nextNama.trim()) {
                            setFormData({
                              ...formData,
                              nama_wali: '',
                              nik_wali: '',
                              hubungan_wali: '',
                              no_hp_wali: '',
                              pekerjaan_wali: '',
                              penghasilan_wali: '',
                            });
                          } else {
                            setFormData({ ...formData, nama_wali: nextNama });
                          }
                        }}
                        placeholder="Nama lengkap wali (jika ada)..."
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs uppercase text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">NIK Wali (16 Digit)</label>
                      <input
                        type="text"
                        maxLength={16}
                        value={formData.nik_wali}
                        disabled={!formData.nama_wali.trim()}
                        onChange={e => setFormData({ ...formData, nik_wali: e.target.value })}
                        placeholder={formData.nama_wali.trim() ? '16 digit NIK wali...' : 'Isi Nama Wali dulu'}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono disabled:opacity-50"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Hubungan Dengan Siswa</label>
                      <select
                        value={formData.hubungan_wali}
                        disabled={!formData.nama_wali.trim()}
                        onChange={e => setFormData({ ...formData, hubungan_wali: e.target.value })}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50"
                      >
                        <option value="">-- Pilih Hubungan --</option>
                        {HUBUNGAN_WALI_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.label}>{opt.label}</option>
                        ))}
                        {formData.hubungan_wali && !HUBUNGAN_WALI_OPTIONS.some(o => o.label.toLowerCase() === formData.hubungan_wali.toLowerCase() || o.value.toLowerCase() === formData.hubungan_wali.toLowerCase()) && (
                          <option value={formData.hubungan_wali}>{formData.hubungan_wali}</option>
                        )}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">No. HP / WA Wali</label>
                      <input
                        type="text"
                        value={formData.no_hp_wali}
                        disabled={!formData.nama_wali.trim()}
                        onChange={e => setFormData({ ...formData, no_hp_wali: e.target.value })}
                        placeholder={formData.nama_wali.trim() ? 'No HP / WhatsApp wali...' : 'Isi Nama Wali dulu'}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono disabled:opacity-50"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Pekerjaan Wali</label>
                      <select
                        value={formData.pekerjaan_wali}
                        disabled={!formData.nama_wali.trim()}
                        onChange={e => setFormData({ ...formData, pekerjaan_wali: e.target.value })}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50"
                      >
                        <option value="">-- Pilih Pekerjaan Wali --</option>
                        {PEKERJAAN_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.label}>{opt.label}</option>
                        ))}
                        {formData.pekerjaan_wali && !PEKERJAAN_OPTIONS.some(o => o.label.toLowerCase() === formData.pekerjaan_wali.toLowerCase() || o.value.toLowerCase() === formData.pekerjaan_wali.toLowerCase()) && (
                          <option value={formData.pekerjaan_wali}>{formData.pekerjaan_wali}</option>
                        )}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">Penghasilan Wali</label>
                      <select
                        value={formData.penghasilan_wali}
                        disabled={!formData.nama_wali.trim()}
                        onChange={e => setFormData({ ...formData, penghasilan_wali: e.target.value })}
                        className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all disabled:opacity-50"
                      >
                        <option value="">-- Pilih Penghasilan Wali --</option>
                        {PENGHASILAN_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.label}>{opt.label}</option>
                        ))}
                        {formData.penghasilan_wali && !PENGHASILAN_OPTIONS.some(o => o.label.toLowerCase() === formData.penghasilan_wali.toLowerCase() || o.value.toLowerCase() === formData.penghasilan_wali.toLowerCase()) && (
                          <option value={formData.penghasilan_wali}>{formData.penghasilan_wali}</option>
                        )}
                      </select>
                    </div>
                  </div>
                </div>

                {/* ALAMAT & KONTAK ORANG TUA (UNTUK BIODATA RAPOR) */}
                <div className="space-y-3 p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200/80 dark:border-slate-800 sm:col-span-2">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      No. Telepon Rumah / Kontak Darurat Orang Tua
                    </label>
                    <input
                      type="text"
                      value={formData.no_hp_ortu}
                      onChange={e => setFormData({ ...formData, no_hp_ortu: e.target.value })}
                      placeholder="Contoh: 0812xxxx (Kontak utama orang tua)..."
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-mono"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      Alamat Orang Tua (Biodata Rapor)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const cleanDusunPart =
                          formData.dusun && formData.dusun.trim() !== formData.alamat.trim()
                            ? formData.dusun
                            : '';
                        const fullAddress = [
                          formData.alamat,
                          formData.rt && formData.rw ? `RT ${formData.rt}/RW ${formData.rw}` : '',
                          cleanDusunPart,
                          formData.kelurahan,
                          formData.kecamatan,
                          formData.kabupaten,
                          formData.provinsi,
                          formData.kode_pos,
                        ]
                          .map((s) => String(s || '').trim())
                          .filter(Boolean)
                          .join(', ');
                        if (!fullAddress) {
                          toast.error('Alamat siswa belum diisi');
                          return;
                        }
                        setFormData({ ...formData, alamat_ortu: formatAutoCapitalize(fullAddress) });
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 transition-colors cursor-pointer"
                    >
                      Sama Dengan Siswa
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={formData.alamat_ortu}
                    onChange={e => setFormData({ ...formData, alamat_ortu: formatAutoCapitalize(e.target.value) })}
                    placeholder="Alamat lengkap orang tua..."
                    className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 font-semibold text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
              </div>
            </motion.div>
          )}
        </div>

        {/* FOOTER ACTIONS */}
        <div className="p-4 sm:p-6 bg-slate-50/80 dark:bg-slate-950/80 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="h-10 px-4 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <span>Batal</span>
            </Button>

            {activeSection === 'all' && step > 1 && (
              <Button
                type="button"
                variant="outline"
                onClick={handlePrev}
                className="h-10 px-4 rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <ArrowLeft size={14} />
                <span>Sebelumnya</span>
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {activeSection === 'all' && step < 3 && (
              <Button
                type="button"
                onClick={handleNext}
                className="h-10 px-4 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white flex items-center gap-1.5"
              >
                <span>Selanjutnya</span>
                <ArrowRight size={14} />
              </Button>
            )}

            <Button
              type="button"
              onClick={handleSubmitFinal}
              disabled={isSubmitting || updateMutationMe.isPending}
              className="h-10 px-5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white border-none flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
            >
              <Save size={14} />
              <span>
                {isSubmitting || updateMutationMe.isPending
                  ? 'Menyimpan...'
                  : isCreateMode
                  ? 'Simpan Siswa Baru'
                  : 'Simpan Perubahan'}
              </span>
            </Button>
          </div>
        </div>
      </motion.div>
      <WebcamModal
        isOpen={showWebcamModal}
        onClose={() => setShowWebcamModal(false)}
        onCapture={(file) => {
          setSelectedPhotoFile(file);
          setPhotoPreview(URL.createObjectURL(file));
        }}
      />
    </div>
  );
};
