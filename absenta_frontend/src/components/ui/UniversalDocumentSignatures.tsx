import React from 'react';
import {
  useDocumentSigners,
  type UseDocumentSignersParams,
  type SignerPerson,
} from '@/hooks/useDocumentSigners';
import { cn, resolveProfilePhotoUrl } from '@/lib/utils';
import { formatNip } from '@/utils/academic/academicIdentityNormalizer';

export type DocumentSignatureLayout =
  | 'single_kepsek'
  | 'dual_walas_kepsek'
  | 'dual_kepsek_walas'
  | 'dual_unit_kepsek'
  | 'dual_tu_kepsek'
  | 'dual_custom'
  | 'dual_column'
  | 'triangle_rapor'
  | 'triangle_2tier'
  | 'tri_party_row'
  | 'tri_party_coop'
  | 'dual_cbt_pengawas'
  | 'triangle_cbt';

export interface UniversalDocumentSignaturesProps extends UseDocumentSignersParams {
  layout: DocumentSignatureLayout;
  showTitimangsa?: boolean;
  spacingHeightMm?: number; // Space height for signature in mm (default 20)
  className?: string;
  fontFamilyClass?: string;
  unitRoleTitle?: string; // Optional custom role title for dual_unit_kepsek (e.g. "Ketua Program Keahlian")
  notesOrApprovalLabel?: string; // e.g. "Mengetahui," or "Menyetujui,"
  verifierLabel?: string; // e.g. "Diverifikasi oleh," for triangle_2tier left
  makerLabel?: string; // e.g. "Dibuat oleh," for triangle_2tier right
  parentName?: string; // Convenience prop for triangle_rapor parent name
  signerLeft?: SignerPerson;
  signerRight?: SignerPerson;
  signerCenter?: SignerPerson;
  signerBottom?: SignerPerson;
  overrideSignerLeft?: Partial<SignerPerson> & { headerPrefix?: string; topDate?: string };
  overrideSignerRight?: Partial<SignerPerson> & { headerPrefix?: string; topDate?: string };
  overrideSignerCenter?: Partial<SignerPerson> & { headerPrefix?: string; topDate?: string };
  overrideSignerBottom?: Partial<SignerPerson> & { headerPrefix?: string; topDate?: string };
  showSignerLeft?: boolean;
  showSignerCenter?: boolean;
  showSignerRight?: boolean;
  showSignerBottom?: boolean;
}

/**
 * 🏛️ Universal Document Signature Block Component
 * Single component to render official signature layouts across all school documents
 * with zero-fallback protection and automatic OrganizationalAssignment integration.
 */
export const UniversalDocumentSignatures: React.FC<UniversalDocumentSignaturesProps> = React.memo(({
  layout,
  showTitimangsa = true,
  spacingHeightMm = 20,
  className,
  fontFamilyClass = 'font-serif',
  unitRoleTitle,
  notesOrApprovalLabel = 'Mengetahui,',
  verifierLabel = 'Diverifikasi oleh,',
  makerLabel = 'Dibuat oleh,',
  parentName,
  signerLeft,
  signerRight,
  signerCenter,
  signerBottom,
  overrideSignerLeft,
  overrideSignerRight,
  overrideSignerCenter,
  overrideSignerBottom,
  showSignerLeft = true,
  showSignerCenter = true,
  showSignerRight = true,
  showSignerBottom = true,
  ...hookParams
}) => {
  const signers = useDocumentSigners(hookParams);

  // Helper: Render individual signature column
  const renderSignerBox = (
    person: SignerPerson,
    options?: {
      headerPrefix?: string;
      topDate?: string;
      align?: 'left' | 'center' | 'right';
      widthClass?: string;
      overrideRoleTitle?: string;
      isParentDots?: boolean;
    }
  ) => {
    const {
      headerPrefix,
      topDate,
      align = 'left',
      widthClass = 'w-[75mm]',
      overrideRoleTitle,
      isParentDots = false,
    } = options || {};

    const formattedNip = formatNip(person.nip);

    const alignClass =
      align === 'center'
        ? 'text-center items-center'
        : align === 'right'
        ? 'text-right items-end'
        : 'text-left items-start';

    return (
      <div className={cn('flex flex-col text-black leading-[1.3] text-[10pt]', widthClass, alignClass)}>
        {/* Titimangsa Date Line (Optional per signer box) */}
        {topDate ? (
          <div className="font-normal">{topDate}</div>
        ) : (
          /* Invisible placeholder of same height to maintain baseline alignment across columns */
          <div className="font-normal select-none opacity-0 pointer-events-none">&nbsp;</div>
        )}

        {/* Approval prefix (e.g. "Mengetahui,") */}
        {headerPrefix && <div className="font-normal">{headerPrefix}</div>}

        {/* Official Role Title */}
        <div className="font-normal whitespace-pre-line">{overrideRoleTitle || person.roleTitle}</div>

        {/* Spacing for physical signature & stamp OR digital signature */}
        <div
          style={{ height: `${spacingHeightMm}mm` }}
          className={cn(
            'shrink-0 flex items-center overflow-hidden my-0.5',
            align === 'center'
              ? 'justify-center'
              : align === 'right'
              ? 'justify-end'
              : 'justify-start'
          )}
        >
          {person.signatureImage ? (
            <img
              src={resolveProfilePhotoUrl(person.signatureImage)}
              alt={`TTD ${person.personName}`}
              className="max-h-[95%] max-w-[55mm] object-contain select-none"
            />
          ) : null}
        </div>

        {/* Signatory Name */}
        {isParentDots ? (
          <div className="font-normal text-[10pt] tracking-widest text-slate-800">
            {person.personName}
          </div>
        ) : (
          <div className="font-bold underline decoration-black decoration-[1px] underline-offset-2 inline-block text-[10.5pt]">
            {person.personName}
          </div>
        )}

        {/* NIP Line with Zero-Fallback Protection */}
        {formattedNip ? (
          <div className="text-[9.5pt] font-normal text-slate-900 mt-0.5">
            {formattedNip}
          </div>
        ) : (
          /* If no NIP (e.g. parent or non-PNS), render empty row to keep height intact */
          <div className="text-[9.5pt] font-normal select-none opacity-0 pointer-events-none">&nbsp;</div>
        )}
      </div>
    );
  };

  const containerStyle = cn(
    'w-full select-none text-black [&_div]:[font-family:inherit] [&_span]:[font-family:inherit] [&_p]:[font-family:inherit]',
    fontFamilyClass,
    className
  );

  // ── PRESET 1: Single Signer (Kepala Sekolah Kanan Bawah) ──
  if (layout === 'single_kepsek') {
    if (!showSignerBottom && !showSignerRight) return null;
    const basePerson = signerRight || signerBottom || signers.kepsek;
    const person = { ...basePerson, ...(overrideSignerRight || overrideSignerBottom) };
    const date = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    return (
      <div className={cn(containerStyle, 'flex justify-end pt-2')}>
        {renderSignerBox(person, {
          headerPrefix: overrideSignerRight?.headerPrefix || overrideSignerBottom?.headerPrefix,
          topDate: date,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}
      </div>
    );
  }

  // ── PRESET 2: Dual Signer (Wali Kelas Kiri & Kepsek Kanan) ──
  if (layout === 'dual_walas_kepsek') {
    const baseLeft = signerLeft || signers.walas;
    const baseRight = signerRight || signers.kepsek;
    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const rightDate = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    return (
      <div className={cn(containerStyle, 'flex items-start justify-between pt-2')}>
        {/* Sisi Kiri: Wali Kelas */}
        {renderSignerBox(leftPerson, {
          headerPrefix: overrideSignerLeft?.headerPrefix,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}

        {/* Sisi Kanan: Titimangsa + Kepala Sekolah */}
        {renderSignerBox(rightPerson, {
          headerPrefix: overrideSignerRight?.headerPrefix,
          topDate: rightDate,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}
      </div>
    );
  }

  // ── PRESET 2B: Dual Signer (Kepsek Kiri & Wali Kelas Kanan) ──
  if (layout === 'dual_kepsek_walas') {
    const baseLeft = signerLeft || signers.kepsek;
    const baseRight = signerRight || signers.walas;
    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const rightDate = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    return (
      <div className={cn(containerStyle, 'flex items-start justify-between pt-2')}>
        {/* Sisi Kiri: Mengetahui, Kepala Sekolah */}
        {renderSignerBox(leftPerson, {
          headerPrefix: overrideSignerLeft?.headerPrefix ?? 'Mengetahui,',
          align: 'left',
          widthClass: 'w-[75mm]',
        })}

        {/* Sisi Kanan: Titimangsa + Wali Kelas */}
        {renderSignerBox(rightPerson, {
          headerPrefix: overrideSignerRight?.headerPrefix,
          topDate: rightDate,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}
      </div>
    );
  }

  // ── PRESET 3: Dual Signer Unit / Kaprog (Kaprog/Waka Kiri & Kepsek Kanan) ──
  if (layout === 'dual_unit_kepsek') {
    const baseUnit = signerLeft || signers.kaprog;
    const baseKepsek = signerRight || signers.kepsek;
    const unitPerson = { ...baseUnit, ...overrideSignerLeft };
    const kepsekPerson = { ...baseKepsek, ...overrideSignerRight };
    const rightDate = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    return (
      <div className={cn(containerStyle, 'flex items-start justify-between pt-2')}>
        {/* Sisi Kiri: Kaprog / Pejabat Unit */}
        {renderSignerBox(unitPerson, {
          headerPrefix: overrideSignerLeft?.headerPrefix,
          align: 'left',
          widthClass: 'w-[75mm]',
          overrideRoleTitle: unitRoleTitle,
        })}

        {/* Sisi Kanan: Titimangsa + Mengetahui Kepala Sekolah */}
        {renderSignerBox(kepsekPerson, {
          headerPrefix: overrideSignerRight?.headerPrefix || notesOrApprovalLabel,
          topDate: rightDate,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}
      </div>
    );
  }

  // ── PRESET 4: Dual TU / Keuangan (Staf TU / Bendahara Kiri & Kepsek / Kepala TU Kanan) ──
  if (layout === 'dual_tu_kepsek') {
    const baseLeft = signerLeft || signers.tuKeuangan || signers.kepalaTu;
    const baseRight = signerRight || signers.kepsek;
    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const rightDate = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    return (
      <div className={cn(containerStyle, 'flex items-start justify-between pt-2')}>
        {renderSignerBox(leftPerson, {
          headerPrefix: overrideSignerLeft?.headerPrefix,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}

        {renderSignerBox(rightPerson, {
          headerPrefix: overrideSignerRight?.headerPrefix || notesOrApprovalLabel,
          topDate: rightDate,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}
      </div>
    );
  }

  // ── PRESET 5: Dual Custom / Dual Column (Dua Pihak Fleksibel Bebas Role) ──
  if (layout === 'dual_custom' || (layout as string) === 'dual_column') {
    if (!showSignerLeft && !showSignerRight) return null;
    const baseLeft = signerLeft || { roleTitle: 'Pihak Pertama,', personName: '................................', isAssigned: false };
    const baseRight = signerRight || { roleTitle: 'Pihak Kedua,', personName: '................................', isAssigned: false };
    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const rightDate = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    const justifyClass =
      showSignerLeft && showSignerRight
        ? 'justify-between'
        : showSignerRight
        ? 'justify-end'
        : 'justify-start';
    return (
      <div className={cn(containerStyle, 'flex items-start pt-2', justifyClass)}>
        {showSignerLeft && renderSignerBox(leftPerson, {
          headerPrefix: overrideSignerLeft?.headerPrefix,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}

        {showSignerRight && renderSignerBox(rightPerson, {
          headerPrefix: overrideSignerRight?.headerPrefix,
          topDate: rightDate,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}
      </div>
    );
  }

  // ── PRESET 6: Triangle Rapor (Orang Tua Kiri, Walas Kanan, Mengetahui Kepsek Bawah Tengah) ──
  if (layout === 'triangle_rapor') {
    const parentPerson = parentName ? { ...signers.parent, personName: parentName, isAssigned: true } : signers.parent;
    const baseLeft = signerLeft || parentPerson;
    const baseRight = signerRight || signers.walas;
    const baseBottom = signerBottom || signerCenter || signers.kepsek;
    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const bottomPerson = { ...baseBottom, ...(overrideSignerCenter || overrideSignerBottom) };
    const rightDate = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    return (
      <div className={cn(containerStyle, 'space-y-4 pt-2')}>
        {/* Baris 1: Orang Tua & Wali Kelas Sejajar Simetris */}
        <div className="flex items-start justify-between w-full">
          {/* Orang Tua / Wali */}
          {renderSignerBox(leftPerson, {
            headerPrefix: overrideSignerLeft?.headerPrefix,
            align: 'left',
            widthClass: 'w-[75mm]',
            isParentDots: true,
          })}

          {/* Wali Kelas dengan Titimangsa di Atasnya */}
          {renderSignerBox(rightPerson, {
            headerPrefix: overrideSignerRight?.headerPrefix,
            topDate: rightDate,
            align: 'left',
            widthClass: 'w-[75mm]',
          })}
        </div>

        {/* Baris 2: Mengetahui Kepala Sekolah di Posisi Tengah Bawah */}
        <div className="flex flex-col items-center justify-center text-center w-full pt-1">
          {renderSignerBox(bottomPerson, {
            headerPrefix: overrideSignerCenter?.headerPrefix || overrideSignerBottom?.headerPrefix || notesOrApprovalLabel,
            align: 'center',
            widthClass: 'w-[85mm]',
          })}
        </div>
      </div>
    );
  }

  // ── PRESET 7: Triangle 2-Tier Standar Dinas (Verifikator Kiri, Pembuat Kanan, Pengesah Tengah Bawah) ──
  if (layout === 'triangle_2tier') {
    if (!showSignerLeft && !showSignerRight && !showSignerBottom) return null;
    const baseLeft = signerLeft || signers.wakaSarpras || signers.wakaKurikulum;
    const baseRight = signerRight || signers.kaprog;
    const baseBottom = signerBottom || signerCenter || signers.kepsek;
    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const bottomPerson = { ...baseBottom, ...(overrideSignerCenter || overrideSignerBottom) };
    const rightDate = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    const topRowJustify =
      showSignerLeft && showSignerRight
        ? 'justify-between'
        : showSignerRight
        ? 'justify-end'
        : 'justify-start';
    return (
      <div className={cn(containerStyle, 'space-y-4 pt-2')}>
        {/* Baris 1: Verifikator (Waka) di Kiri & Pembuat (Kaprog/Staf) di Kanan */}
        {(showSignerLeft || showSignerRight) && (
          <div className={cn('flex items-start w-full', topRowJustify)}>
            {showSignerLeft && renderSignerBox(leftPerson, {
              headerPrefix: overrideSignerLeft?.headerPrefix || verifierLabel,
              align: 'left',
              widthClass: 'w-[75mm]',
              overrideRoleTitle: unitRoleTitle,
            })}

            {showSignerRight && renderSignerBox(rightPerson, {
              headerPrefix: overrideSignerRight?.headerPrefix || makerLabel,
              topDate: rightDate,
              align: 'left',
              widthClass: 'w-[75mm]',
            })}
          </div>
        )}

        {/* Baris 2: Mengetahui / Menyetujui Kepala Sekolah di Tengah Bawah */}
        {showSignerBottom && (
          <div className="flex flex-col items-center justify-center text-center w-full pt-1">
            {renderSignerBox(bottomPerson, {
              headerPrefix: overrideSignerCenter?.headerPrefix || overrideSignerBottom?.headerPrefix || notesOrApprovalLabel,
              align: 'center',
              widthClass: 'w-[85mm]',
            })}
          </div>
        )}
      </div>
    );
  }

  // ── PRESET 8: Tri-Party Row (DUDI, Kaprog, Kepsek Sejajar 3 Kolom) ──
  if (layout === 'tri_party_row') {
    const visibleCount = [showSignerLeft, showSignerCenter, showSignerRight].filter(Boolean).length;
    if (visibleCount === 0) return null;
    const baseLeft = signerLeft || signers.dudi;
    const baseCenter = signerCenter || signers.kaprog;
    const baseRight = signerRight || signers.kepsek;
    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const centerPerson = { ...baseCenter, ...overrideSignerCenter };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const rightDate = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    const gridColsClass =
      visibleCount === 3 ? 'grid-cols-3' : visibleCount === 2 ? 'grid-cols-2' : 'grid-cols-1';
    return (
      <div className={cn(containerStyle, 'grid gap-3 items-start pt-2', gridColsClass)}>
        {/* Kolom 1 */}
        {showSignerLeft && renderSignerBox(leftPerson, {
          headerPrefix: overrideSignerLeft?.headerPrefix,
          topDate: overrideSignerLeft?.topDate,
          align: 'center',
          widthClass: 'w-full',
        })}

        {/* Kolom 2 */}
        {showSignerCenter && renderSignerBox(centerPerson, {
          headerPrefix: overrideSignerCenter?.headerPrefix,
          topDate: overrideSignerCenter?.topDate,
          align: 'center',
          widthClass: 'w-full',
          overrideRoleTitle: unitRoleTitle,
        })}

        {/* Kolom 3 */}
        {showSignerRight && renderSignerBox(rightPerson, {
          headerPrefix: overrideSignerRight?.headerPrefix || notesOrApprovalLabel,
          topDate: rightDate,
          align: 'center',
          widthClass: 'w-full',
        })}
      </div>
    );
  }

  // ── PRESET 9: Tri-Party Koperasi (Ketua Koperasi, Peminjam/Anggota, Pengawas/Kepsek) ──
  if (layout === 'tri_party_coop') {
    const visibleCount = [showSignerLeft, showSignerCenter, showSignerRight].filter(Boolean).length;
    if (visibleCount === 0) return null;
    const baseLeft = signerLeft || signers.ketuaKoperasi;
    const baseCenter = signerCenter || { roleTitle: 'Peminjam (Anggota)', personName: '................................', isAssigned: false };
    const baseRight = signerRight || signers.kepsek;
    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const centerPerson = { ...baseCenter, ...overrideSignerCenter };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const rightDate = (overrideSignerRight?.topDate !== undefined)
      ? overrideSignerRight.topDate
      : (showTitimangsa ? signers.titimangsa : undefined);
    const gridColsClass =
      visibleCount === 3 ? 'grid-cols-3' : visibleCount === 2 ? 'grid-cols-2' : 'grid-cols-1';
    return (
      <div className={cn(containerStyle, 'grid gap-3 items-start pt-2', gridColsClass)}>
        {/* Kolom 1: Pihak Pertama (Ketua Koperasi / Pengurus) */}
        {showSignerLeft && renderSignerBox(leftPerson, {
          headerPrefix: overrideSignerLeft?.headerPrefix || 'PIHAK PERTAMA,',
          topDate: overrideSignerLeft?.topDate,
          align: 'center',
          widthClass: 'w-full',
        })}

        {/* Kolom 2: Pihak Kedua (Peminjam / Anggota Koperasi) */}
        {showSignerCenter && renderSignerBox(centerPerson, {
          headerPrefix: overrideSignerCenter?.headerPrefix || 'PIHAK KEDUA,',
          topDate: overrideSignerCenter?.topDate,
          align: 'center',
          widthClass: 'w-full',
        })}

        {/* Kolom 3: Mengetahui (Kepala Sekolah / Pembina Koperasi) */}
        {showSignerRight && renderSignerBox(rightPerson, {
          headerPrefix: overrideSignerRight?.headerPrefix || notesOrApprovalLabel || 'MENGETAHUI,',
          topDate: rightDate,
          align: 'center',
          widthClass: 'w-full',
        })}
      </div>
    );
  }

  // ── PRESET 10: Dual CBT Pengawas (Kepala Sekolah Kiri & Titimangsa + Pengawas Ruang Kanan) ──
  if (layout === 'dual_cbt_pengawas') {
    const baseLeft = signerLeft || {
      ...signers.kepsek,
      roleTitle: notesOrApprovalLabel || 'Mengetahui,\nKepala Sekolah',
    };
    const baseRight = signerRight || signers.pengawasUjian;
    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const rightDate =
      overrideSignerRight?.topDate !== undefined
        ? overrideSignerRight.topDate
        : showTitimangsa
        ? signers.titimangsa
        : undefined;

    return (
      <div className={cn(containerStyle, 'flex items-start justify-between pt-2')}>
        {/* Sisi Kiri: Mengetahui Kepala Sekolah */}
        {renderSignerBox(leftPerson, {
          headerPrefix: overrideSignerLeft?.headerPrefix,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}

        {/* Sisi Kanan: Titimangsa + Pengawas Ruang Ujian */}
        {renderSignerBox(rightPerson, {
          headerPrefix: overrideSignerRight?.headerPrefix,
          topDate: rightDate,
          align: 'left',
          widthClass: 'w-[75mm]',
        })}
      </div>
    );
  }

  // ── PRESET 11: Triangle CBT (Proktor/Pengawas II Kiri, Titimangsa + Pengawas I Kanan, Kepsek Tengah Bawah) ──
  if (layout === 'triangle_cbt') {
    const defaultLeftSigner = signers.proktorUjian.isAssigned
      ? signers.proktorUjian
      : signers.pengawas2Ujian;
    const baseLeft = signerLeft || defaultLeftSigner;
    const baseRight = signerRight || signers.pengawasUjian;
    const baseBottom = signerBottom || signerCenter || signers.kepsek;

    const leftPerson = { ...baseLeft, ...overrideSignerLeft };
    const rightPerson = { ...baseRight, ...overrideSignerRight };
    const bottomPerson = { ...baseBottom, ...(overrideSignerCenter || overrideSignerBottom) };

    const rightDate =
      overrideSignerRight?.topDate !== undefined
        ? overrideSignerRight.topDate
        : showTitimangsa
        ? signers.titimangsa
        : undefined;

    return (
      <div className={cn(containerStyle, 'space-y-4 pt-2')}>
        {/* Baris 1: Proktor / Pengawas II di Kiri & Titimangsa + Pengawas I di Kanan */}
        <div className="flex items-start justify-between w-full">
          {renderSignerBox(leftPerson, {
            headerPrefix: overrideSignerLeft?.headerPrefix,
            align: 'left',
            widthClass: 'w-[75mm]',
          })}

          {renderSignerBox(rightPerson, {
            headerPrefix: overrideSignerRight?.headerPrefix,
            topDate: rightDate,
            align: 'left',
            widthClass: 'w-[75mm]',
          })}
        </div>

        {/* Baris 2: Mengetahui / Menyetujui Kepala Sekolah di Posisi Tengah Bawah */}
        <div className="flex flex-col items-center justify-center text-center w-full pt-1">
          {renderSignerBox(bottomPerson, {
            headerPrefix:
              overrideSignerCenter?.headerPrefix ||
              overrideSignerBottom?.headerPrefix ||
              notesOrApprovalLabel ||
              'Mengetahui,\nKepala Sekolah',
            align: 'center',
            widthClass: 'w-[85mm]',
          })}
        </div>
      </div>
    );
  }

  return null;
});

UniversalDocumentSignatures.displayName = 'UniversalDocumentSignatures';
