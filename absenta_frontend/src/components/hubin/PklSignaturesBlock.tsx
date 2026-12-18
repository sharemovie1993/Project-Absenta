import React from 'react';
import type { SertifikatPklPrintData } from '../../utils/print/modules/pdfSertifikatPkl';

export type PklSigPresetId =
  | '1_PIHAK_KEPSEK'
  | '2_PIHAK_KEPSEK_DUDI'
  | '2_PIHAK_KEPSEK_KAPROG'
  | '3_PIHAK_KAPROG_KEPSEK_DUDI'
  | '3_PIHAK_HUBIN_KEPSEK_DUDI'
  | 'CUSTOM';

export type PklBackSigPresetId =
  | '1_PIHAK_DUDI'
  | '2_PIHAK_INSTRUKTUR_PIMPINAN'
  | '2_PIHAK_PEMBIMBING_DUDI'
  | '2_PIHAK_DUDI_KAPROG'
  | '2_PIHAK_DUDI_KEPSEK'
  | '3_PIHAK_PEMBIMBING_DUDI_KEPSEK'
  | 'CUSTOM';

export interface PklCustomSignerSlot {
  id: string;
  headerPrefix: string;
  roleTitle: string;
  personName: string;
  nip: string;
  showTitimangsa?: boolean;
}

export interface PklOrgSignersContext {
  kaprogName?: string;
  kaprogNip?: string;
  wakaHubinName?: string;
  wakaHubinNip?: string;
}

export const PKL_SIG_PRESETS: Array<{ id: PklSigPresetId; label: string; desc: string }> = [
  {
    id: '1_PIHAK_KEPSEK',
    label: '1 Pihak (Kepala Sekolah)',
    desc: 'Hanya Kepala Sekolah (rata kanan, standar default)',
  },
  {
    id: '2_PIHAK_KEPSEK_DUDI',
    label: '2 Pihak (DUDI • Kepsek)',
    desc: 'Pimpinan / PIC DUDI (kiri) & Kepala Sekolah (kanan)',
  },
  {
    id: '2_PIHAK_KEPSEK_KAPROG',
    label: '2 Pihak (Kepsek • Kaprog)',
    desc: 'Kepala Sekolah (kiri) & Ketua Program Keahlian (kanan, otomatis per jurusan)',
  },
  {
    id: '3_PIHAK_KAPROG_KEPSEK_DUDI',
    label: '3 Pihak (DUDI • Kepsek • Kaprog)',
    desc: 'Pimpinan DUDI, Kepala Sekolah (tengah), & Kaprog (otomatis per jurusan)',
  },
  {
    id: '3_PIHAK_HUBIN_KEPSEK_DUDI',
    label: '3 Pihak (DUDI • Kepsek • Hubin)',
    desc: 'Pimpinan DUDI, Kepala Sekolah (tengah), & Waka Hubin',
  },
  {
    id: 'CUSTOM',
    label: 'Kustom / Manual',
    desc: 'Tambah & atur penandatangan bebas (maks. 4 pihak)',
  },
];

export const PKL_BACK_SIG_PRESETS: Array<{ id: PklBackSigPresetId; label: string; desc: string }> = [
  {
    id: '1_PIHAK_DUDI',
    label: '1 Pihak (Instruktur / Pimpinan DUDI)',
    desc: 'Rata kanan, standar daftar nilai industri',
  },
  {
    id: '2_PIHAK_INSTRUKTUR_PIMPINAN',
    label: '2 Pihak (Pimpinan DUDI • Instruktur)',
    desc: 'Mengetahui Pimpinan DUDI (kiri) & Instruktur Lapangan (kanan)',
  },
  {
    id: '2_PIHAK_PEMBIMBING_DUDI',
    label: '2 Pihak (Pembimbing Sekolah • DUDI)',
    desc: 'Pembimbing PKL Sekolah (kiri) & Instruktur / PIC DUDI (kanan)',
  },
  {
    id: '2_PIHAK_DUDI_KAPROG',
    label: '2 Pihak (Kaprog • DUDI)',
    desc: 'Mengetahui Ketua Program Keahlian (kiri) & Instruktur / PIC DUDI (kanan)',
  },
  {
    id: '2_PIHAK_DUDI_KEPSEK',
    label: '2 Pihak (DUDI • Kepala Sekolah)',
    desc: 'Instruktur / PIC DUDI (kiri) & Kepala Sekolah (kanan)',
  },
  {
    id: '3_PIHAK_PEMBIMBING_DUDI_KEPSEK',
    label: '3 Pihak (Pembimbing • Kepsek • DUDI)',
    desc: 'Pembimbing Sekolah (kiri), Mengetahui Kepsek (tengah), & DUDI (kanan)',
  },
  {
    id: 'CUSTOM',
    label: 'Kustom / Manual',
    desc: 'Tambah & atur penandatangan halaman belakang bebas (maks. 4 pihak)',
  },
];

export function buildPresetPklSigners(
  preset: PklSigPresetId,
  certData?: SertifikatPklPrintData | null,
  options?: {
    showDudiName?: boolean;
    showPicName?: boolean;
    overrideJabatan?: string;
    schoolShortTitle?: string;
    kaprogName?: string;
    kaprogNip?: string;
    wakaHubinName?: string;
    wakaHubinNip?: string;
  }
): PklCustomSignerSlot[] {
  const kepsekName = certData?.sekolah?.kepala_sekolah || 'Kepala Sekolah';
  const kepsekNip = certData?.sekolah?.nip_kepala ? `NIP. ${certData.sekolah.nip_kepala}` : '';
  const schoolTitle = options?.schoolShortTitle
    ? `Kepala ${options.schoolShortTitle},`
    : 'Kepala Sekolah,';

  const dudiRoleBase =
    options?.overrideJabatan ||
    certData?.mitra?.penanggung_jawab_jabatan ||
    'Pimpinan / Pembimbing Lapangan';
  const dudiRole =
    options?.showDudiName !== false && certData?.mitra?.nama
      ? `${dudiRoleBase}\n${certData.mitra.nama}`
      : dudiRoleBase;
  const dudiName =
    options?.showPicName !== false
      ? certData?.mitra?.penanggung_jawab_nama || certData?.mitra?.instruktur_nama || '( .................................... )'
      : '( .................................... )';

  const isThreeParty =
    preset === '3_PIHAK_HUBIN_KEPSEK_DUDI' || preset === '3_PIHAK_KAPROG_KEPSEK_DUDI';

  const kepsekSlot: PklCustomSignerSlot = {
    id: 'kepsek',
    headerPrefix: isThreeParty || preset === '2_PIHAK_KEPSEK_KAPROG' ? 'Mengetahui,' : '',
    roleTitle: schoolTitle,
    personName: kepsekName,
    nip: kepsekNip,
    showTitimangsa: preset === '1_PIHAK_KEPSEK' || preset === '2_PIHAK_KEPSEK_DUDI',
  };

  const dudiSlot: PklCustomSignerSlot = {
    id: 'dudi',
    headerPrefix: 'Disetujui / Dinilai oleh,',
    roleTitle: dudiRole,
    personName: dudiName,
    nip: '',
    showTitimangsa: false,
  };

  const jurusanLabel =
    certData?.siswa?.konsentrasi_keahlian || certData?.siswa?.program_keahlian || '';
  const kaprogSlot: PklCustomSignerSlot = {
    id: 'kaprog',
    headerPrefix: '',
    roleTitle: jurusanLabel
      ? `Ketua Program Keahlian\n${jurusanLabel},`
      : 'Ketua Program Keahlian,',
    personName: options?.kaprogName || 'Ketua Program Keahlian',
    nip: options?.kaprogNip ? `NIP. ${options.kaprogNip}` : '',
    showTitimangsa: true,
  };

  const hubinSlot: PklCustomSignerSlot = {
    id: 'hubin',
    headerPrefix: 'Diverifikasi oleh,',
    roleTitle: 'Wakasek Bidang Hubin / Kemitraan,',
    personName: options?.wakaHubinName || 'Wakasek Bidang Hubin',
    nip: options?.wakaHubinNip ? `NIP. ${options.wakaHubinNip}` : '',
    showTitimangsa: true,
  };

  if (preset === '2_PIHAK_KEPSEK_DUDI') {
    return [dudiSlot, kepsekSlot];
  }
  if (preset === '2_PIHAK_KEPSEK_KAPROG') {
    return [kepsekSlot, kaprogSlot];
  }
  if (preset === '3_PIHAK_KAPROG_KEPSEK_DUDI') {
    return [dudiSlot, kepsekSlot, kaprogSlot];
  }
  if (preset === '3_PIHAK_HUBIN_KEPSEK_DUDI') {
    return [dudiSlot, kepsekSlot, hubinSlot];
  }
  return [kepsekSlot];
}

export function resolveActivePklSigners(
  sigPreset: PklSigPresetId | undefined,
  customSigners: PklCustomSignerSlot[] | undefined,
  certData?: SertifikatPklPrintData | null,
  options?: {
    showDudiName?: boolean;
    showPicName?: boolean;
    overrideJabatan?: string;
    schoolShortTitle?: string;
    kaprogName?: string;
    kaprogNip?: string;
    wakaHubinName?: string;
    wakaHubinNip?: string;
  }
): PklCustomSignerSlot[] {
  const preset = sigPreset || '1_PIHAK_KEPSEK';
  if (preset === 'CUSTOM' && Array.isArray(customSigners) && customSigners.length > 0) {
    return customSigners;
  }
  return buildPresetPklSigners(preset, certData, options);
}

/**
 * Menyusun daftar penandatangan Halaman Belakang (Daftar Nilai PKL) berdasarkan preset.
 */
export function buildBackPresetPklSigners(
  preset: PklBackSigPresetId,
  certData?: SertifikatPklPrintData | null,
  options?: {
    showDudiName?: boolean;
    showPicName?: boolean;
    overrideJabatan?: string;
    schoolShortTitle?: string;
    kaprogName?: string;
    kaprogNip?: string;
    wakaHubinName?: string;
    wakaHubinNip?: string;
  }
): PklCustomSignerSlot[] {
  const maskPic = options?.showPicName === false;
  const blankPlaceholder = '( .................................... )';
  const showMitraLine = options?.showDudiName !== false && Boolean(certData?.mitra?.nama);

  const hasPimpinan = Boolean(
    certData?.mitra?.penanggung_jawab_nama &&
      certData.mitra.penanggung_jawab_nama.trim() !== '-' &&
      certData.mitra.penanggung_jawab_nama.trim() !== ''
  );
  const hasInstruktur = Boolean(
    certData?.mitra?.instruktur_nama &&
      certData.mitra.instruktur_nama.trim() !== '-' &&
      certData.mitra.instruktur_nama.trim() !== ''
  );
  const dudiRoleBase =
    options?.overrideJabatan ||
    (hasPimpinan
      ? `${certData?.mitra?.penanggung_jawab_jabatan || 'Pimpinan Perusahaan'},`
      : hasInstruktur
      ? 'Instruktur / Pembimbing Lapangan,'
      : 'Pimpinan Perusahaan,');

  const singleDudiSlot: PklCustomSignerSlot = {
    id: 'dudi-nilai',
    headerPrefix: hasPimpinan
      ? 'Penanggung Jawab Perusahaan / Instansi,'
      : hasInstruktur
      ? 'Instruktur Lapangan,'
      : 'Penanggung Jawab Perusahaan / Instansi,',
    roleTitle:
      showMitraLine
        ? `${certData!.mitra!.nama}\n${dudiRoleBase}`
        : dudiRoleBase,
    personName: maskPic
      ? blankPlaceholder
      : certData?.mitra?.penanggung_jawab_nama ||
        certData?.mitra?.instruktur_nama ||
        blankPlaceholder,
    nip: '',
    showTitimangsa: true,
  };

  const pimpinanDudiSlot: PklCustomSignerSlot = {
    id: 'pimpinan-dudi',
    headerPrefix: 'Mengetahui,',
    roleTitle: showMitraLine
      ? `${options?.overrideJabatan || certData?.mitra?.penanggung_jawab_jabatan || 'Pimpinan Perusahaan'}\n${certData!.mitra!.nama}`
      : options?.overrideJabatan || certData?.mitra?.penanggung_jawab_jabatan || 'Pimpinan Perusahaan,',
    personName: maskPic
      ? blankPlaceholder
      : certData?.mitra?.penanggung_jawab_nama || certData?.mitra?.instruktur_nama || blankPlaceholder,
    nip: '',
    showTitimangsa: false,
  };

  const instrukturDudiSlot: PklCustomSignerSlot = {
    id: 'instruktur-dudi',
    headerPrefix: '',
    roleTitle: showMitraLine
      ? `Instruktur / Pembimbing Lapangan,\n${certData!.mitra!.nama}`
      : 'Instruktur / Pembimbing Lapangan,',
    personName: maskPic
      ? blankPlaceholder
      : certData?.mitra?.instruktur_nama || certData?.mitra?.penanggung_jawab_nama || blankPlaceholder,
    nip: '',
    showTitimangsa: true,
  };

  const pembimbingSekolahSlot: PklCustomSignerSlot = {
    id: 'pembimbing-sekolah',
    headerPrefix: '',
    roleTitle: 'Guru Pembimbing PKL,',
    personName: certData?.pembimbing?.nama || 'Pembimbing PKL',
    nip: certData?.pembimbing?.nip ? `NIP. ${certData.pembimbing.nip}` : '',
    showTitimangsa: false,
  };

  const jurusanLabel =
    certData?.siswa?.konsentrasi_keahlian || certData?.siswa?.program_keahlian || '';
  const kaprogSlot: PklCustomSignerSlot = {
    id: 'kaprog-back',
    headerPrefix: 'Mengetahui,',
    roleTitle: jurusanLabel
      ? `Ketua Program Keahlian\n${jurusanLabel},`
      : 'Ketua Program Keahlian,',
    personName: options?.kaprogName || 'Ketua Program Keahlian',
    nip: options?.kaprogNip ? `NIP. ${options.kaprogNip}` : '',
    showTitimangsa: false,
  };

  const schoolTitle = options?.schoolShortTitle
    ? `Kepala ${options.schoolShortTitle},`
    : 'Kepala Sekolah,';
  const kepsekRightSlot: PklCustomSignerSlot = {
    id: 'kepsek-back',
    headerPrefix: 'Mengetahui,',
    roleTitle: schoolTitle,
    personName: certData?.sekolah?.kepala_sekolah || 'Kepala Sekolah',
    nip: certData?.sekolah?.nip_kepala ? `NIP. ${certData.sekolah.nip_kepala}` : '',
    showTitimangsa: preset === '2_PIHAK_DUDI_KEPSEK',
  };

  if (preset === '2_PIHAK_INSTRUKTUR_PIMPINAN') {
    return [pimpinanDudiSlot, instrukturDudiSlot];
  }
  if (preset === '2_PIHAK_PEMBIMBING_DUDI') {
    return [pembimbingSekolahSlot, singleDudiSlot];
  }
  if (preset === '2_PIHAK_DUDI_KAPROG') {
    return [kaprogSlot, singleDudiSlot];
  }
  if (preset === '2_PIHAK_DUDI_KEPSEK') {
    return [{ ...singleDudiSlot, showTitimangsa: false }, kepsekRightSlot];
  }
  if (preset === '3_PIHAK_PEMBIMBING_DUDI_KEPSEK') {
    return [
      pembimbingSekolahSlot,
      { ...kepsekRightSlot, showTitimangsa: false },
      singleDudiSlot,
    ];
  }
  return [singleDudiSlot];
}

/**
 * Mengembalikan daftar penandatangan aktif untuk Halaman Belakang (Daftar Nilai PKL).
 */
export function resolveActiveBackPklSigners(
  backSigPreset: PklBackSigPresetId | undefined,
  backCustomSigners: PklCustomSignerSlot[] | undefined,
  certData?: SertifikatPklPrintData | null,
  options?: {
    showDudiName?: boolean;
    showPicName?: boolean;
    overrideJabatan?: string;
    schoolShortTitle?: string;
    kaprogName?: string;
    kaprogNip?: string;
    wakaHubinName?: string;
    wakaHubinNip?: string;
  }
): PklCustomSignerSlot[] {
  const preset = backSigPreset || '1_PIHAK_DUDI';
  if (preset === 'CUSTOM' && Array.isArray(backCustomSigners) && backCustomSigners.length > 0) {
    return backCustomSigners;
  }
  return buildBackPresetPklSigners(preset, certData, options);
}

interface PklSignaturesBlockProps {
  signers: PklCustomSignerSlot[];
  tanggalTerbit: string;
  variant?: 'modern' | 'classic';
  dense?: boolean;
  className?: string;
}

export const PklSignaturesBlock: React.FC<PklSignaturesBlockProps> = ({
  signers,
  tanggalTerbit,
  variant = 'modern',
  dense = false,
  className = '',
}) => {
  const safeList = signers.length > 0 ? signers : [];
  if (safeList.length === 0) return null;

  const isSingle = safeList.length === 1;
  const isCompact = safeList.length >= 3;

  return (
    <div
      className={`w-full ${
        isSingle
          ? 'flex justify-end pr-12 pb-1'
          : safeList.length === 2
            ? 'flex items-end justify-between px-10 pb-1 gap-6'
            : 'grid gap-4 px-4 pb-1 items-end'
      } ${className}`}
      style={
        safeList.length >= 3
          ? { gridTemplateColumns: `repeat(${Math.min(safeList.length, 4)}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {safeList.map((slot) => (
        <div
          key={slot.id}
          className={`text-center font-sans ${dense ? 'leading-tight' : 'leading-snug'} ${
            isSingle ? 'min-w-[260px]' : safeList.length === 2 ? 'min-w-[240px]' : 'w-full'
          }`}
          style={{
            fontSize: dense
              ? isCompact
                ? '10px'
                : variant === 'classic'
                ? '8.5pt'
                : '11px'
              : isCompact
              ? '11px'
              : variant === 'classic'
              ? '9.5pt'
              : '12.5px',
          }}
        >
          <div className={`${dense ? 'min-h-[13px]' : 'min-h-[16px]'} text-slate-800`}>
            {slot.showTitimangsa ? tanggalTerbit : slot.headerPrefix || '\u00A0'}
          </div>
          {slot.showTitimangsa && slot.headerPrefix && (
            <div className="text-slate-700">{slot.headerPrefix}</div>
          )}
          <div className="text-slate-800 whitespace-pre-line mt-0.5">{slot.roleTitle}</div>
          <div className={dense ? (isCompact ? 'h-12' : 'h-14') : isCompact ? 'h-14' : 'h-16'} />
          <div
            className={`font-bold text-slate-950 ${variant === 'classic' ? 'underline underline-offset-2' : ''}`}
            style={{
              fontSize: dense
                ? isCompact
                  ? '10.5px'
                  : variant === 'classic'
                  ? '8.5pt'
                  : '11.5px'
                : isCompact
                ? '11.5px'
                : variant === 'classic'
                ? '9.5pt'
                : '13px',
            }}
          >
            {slot.personName || '........................................'}
          </div>
          {slot.nip && (
            <div
              className="text-slate-700"
              style={{
                fontSize: dense
                  ? isCompact
                    ? '9.5px'
                    : variant === 'classic'
                    ? '7.5pt'
                    : '10px'
                  : isCompact
                  ? '10px'
                  : variant === 'classic'
                  ? '8.5pt'
                  : '11.5px',
              }}
            >
              {slot.nip}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
