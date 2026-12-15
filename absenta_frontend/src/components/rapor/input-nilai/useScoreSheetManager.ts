import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { StudentScoreItem, ClassItem, SubjectItem } from '../../../types/inputNilai.types';
import { KkmThresholdSchema } from '../../../schemas/inputNilai.schema';
import { raporApi, type TeamTeachingContext, type TeamTeachingSlotField } from '../../../api/rapor.api';
import { generateStyledExcelTemplate } from '../../../utils/excel-advanced.utils';
import { AcademicYear, Semester } from '../../../types/cetakRapor.types';

export interface ApiSiswaRecord {
  id: string;
  nama_siswa?: string;
  nama?: string;
  nama_lengkap?: string;
  nis?: string;
  nisn?: string;
}

export interface ApiGradeRecord {
  siswa_id: string;
  Siswa?: {
    id: string;
    nama_siswa?: string;
    nis?: string;
  };
  sumatif_1?: number | null;
  sumatif_2?: number | null;
  sumatif_3?: number | null;
  sumatif_4?: number | null;
  sumatif_5?: number | null;
  sumatif_6?: number | null;
  sumatif_akhir?: number | null;
  nilai_akhir_sumatif?: number | null;
  rata_rata_sumatif?: number | null;
  nilai_rapor_final?: number | null;
  deskripsi_cp?: string;
  capaian_kompetensi?: string;
  catatan_deskripsi?: string;
  deskripsi?: string;
  nilai?: number | null;
}

export interface UseScoreSheetManagerProps {
  selectedKelas: string;
  selectedMapel: string;
  selectedJenisNilai?: string;
  entryMode: 'sumatif' | 'kategori';
  activeYear: AcademicYear | null;
  activeSemester: Semester | null;
  classes: ClassItem[];
  subjects: SubjectItem[];
  isReadOnly: boolean;
  readOnlyReason?: string;
  teamTeachingContext?: TeamTeachingContext | null;
  studentList: ApiSiswaRecord[] | null | undefined;
  existingGrades: ApiGradeRecord[] | null | undefined;
  lockedSiswaMap?: Map<string, string>;
}

export function useScoreSheetManager({
  selectedKelas,
  selectedMapel,
  selectedJenisNilai = '',
  entryMode,
  activeYear,
  activeSemester,
  classes,
  subjects,
  isReadOnly,
  readOnlyReason,
  teamTeachingContext,
  studentList,
  existingGrades,
  lockedSiswaMap,
}: UseScoreSheetManagerProps) {
  const queryClient = useQueryClient();
  const [scores, setScores] = useState<StudentScoreItem[]>([]);
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [kkmThreshold, setKkmThreshold] = useState<number>(70);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle');
  const [autoSaveErrorMsg, setAutoSaveErrorMsg] = useState<string | null>(null);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string | null>(null);
  const [dirtyVersion, setDirtyVersion] = useState<number>(0);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoredDraftKeyRef = useRef<string>('');
  const editedSiswaIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    editedSiswaIdsRef.current.clear();
  }, [selectedKelas, selectedMapel, activeYear?.id, activeSemester?.id]);

  const draftStorageKey =
    selectedKelas && selectedMapel
      ? `absenta_rapor_draft_${selectedKelas}_${selectedMapel}_${activeYear?.id || 'tp'}_${activeSemester?.id || 'sem'}_${entryMode}`
      : '';

  const clearDraftStorage = useCallback(() => {
    if (!draftStorageKey) return;
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
  }, [draftStorageKey]);

  const markDirty = useCallback(() => {
    setDirtyVersion((v) => v + 1);
    setAutoSaveStatus('pending');
  }, []);

  const invalidateNilaiRelatedCaches = useCallback(
    (includeGrades = false) => {
      if (includeGrades) {
        queryClient.invalidateQueries({ queryKey: ['grades'] });
        queryClient.invalidateQueries({ queryKey: ['academic-stats'] });
      }
      queryClient.invalidateQueries({ queryKey: ['teacher-progress'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-teacher-progress'] });
      queryClient.invalidateQueries({ queryKey: ['class-subject-progress-input'] });
      queryClient.invalidateQueries({ queryKey: ['class-subject-progress'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-leger-list'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-leger'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-data'] });
      queryClient.invalidateQueries({ queryKey: ['rapor-class-readiness'] });
    },
    [queryClient]
  );

  // SSOT KKM Threshold Sync dari Server (kkmp per mapel + tingkat, fallback RAPOR_KKM / 70)
  const kkmSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: subjectKkmRes } = useQuery({
    queryKey: ['rapor-subject-kkm', selectedKelas, selectedMapel],
    queryFn: () =>
      raporApi.getSubjectKkm({
        mapel_id: selectedMapel,
        kelas_id: selectedKelas || undefined,
      }),
    enabled: Boolean(selectedMapel),
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    const serverKkm = Number(subjectKkmRes?.data?.kkm);
    if (selectedMapel && Number.isFinite(serverKkm) && serverKkm > 0) {
      setKkmThreshold(serverKkm);
    } else if (!selectedMapel) {
      setKkmThreshold(70);
    }
  }, [selectedMapel, selectedKelas, subjectKkmRes?.data?.kkm]);

  useEffect(() => {
    return () => {
      if (kkmSyncTimerRef.current) {
        clearTimeout(kkmSyncTimerRef.current);
      }
    };
  }, [selectedKelas, selectedMapel]);

  const handleKkmThresholdChange = useCallback(
    (newVal: number) => {
      const parsed = KkmThresholdSchema.safeParse(newVal);
      const validVal = parsed.success ? parsed.data : 70;
      setKkmThreshold(validVal);

      if (isReadOnly || !selectedMapel || !selectedKelas) return;
      if (kkmSyncTimerRef.current) {
        clearTimeout(kkmSyncTimerRef.current);
      }
      kkmSyncTimerRef.current = setTimeout(async () => {
        try {
          await raporApi.upsertSubjectKkm({
            mapel_id: selectedMapel,
            kelas_id: selectedKelas,
            kkm_nilai: validVal,
          });
          await queryClient.invalidateQueries({ queryKey: ['rapor-subject-kkm', selectedKelas, selectedMapel] });
          invalidateNilaiRelatedCaches(false);
        } catch (err: any) {
          toast.error(err?.response?.data?.message || 'Gagal menyinkronkan KKM ke server');
        }
      }, 600);
    },
    [isReadOnly, selectedMapel, selectedKelas, queryClient]
  );

  // Combine students and existing grades into scores state
  useEffect(() => {
    // GUARD KRUSIAL: Jika kelas atau mapel belum dipilih, scores WAJIB KOSONG dan hentikan eksekusi
    if (!selectedKelas || !selectedMapel) {
      setScores((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const gradesList = existingGrades || [];
    const activeList = studentList || [];
    const activeStudentIds = new Set(activeList.map((s) => s.id));

    let effectiveStudents: ApiSiswaRecord[] = [];

    // Evaluasi irisan siswa: periksa berapa siswa di existingGrades yang cocok dengan studentList aktif
    const gradesStudentIds = new Set(gradesList.map((g) => g.siswa_id).filter(Boolean));
    const matchingCount = Array.from(gradesStudentIds).filter((id) => activeStudentIds.has(id)).length;

    // Jika existingGrades memiliki data dan mayoritas/seluruhnya bukan siswa kelas aktif saat ini
    // (misal data riwayat arsip lampau di mana siswa saat ini sudah naik kelas),
    // maka gunakan HANYA siswa yang tercatat di existingGrades agar tidak tercampur dengan angkatan saat ini.
    if (gradesList.length > 0 && matchingCount === 0) {
      const seenIds = new Set<string>();
      gradesList.forEach((g) => {
        if (g.siswa_id && !seenIds.has(g.siswa_id)) {
          seenIds.add(g.siswa_id);
          effectiveStudents.push({
            id: g.siswa_id,
            nama_siswa: g.Siswa?.nama_siswa || '—',
            nis: g.Siswa?.nis || '—',
          });
        }
      });
    } else {
      // Kelas aktif berjalan: gunakan daftar siswa aktif saat ini
      effectiveStudents = [...activeList];

      // Jika ada siswa tambahan di existingGrades yang belum masuk di activeList namun beririsan
      const currentIds = new Set(effectiveStudents.map((s) => s.id));
      gradesList.forEach((g) => {
        if (g.siswa_id && !currentIds.has(g.siswa_id)) {
          effectiveStudents.push({
            id: g.siswa_id,
            nama_siswa: g.Siswa?.nama_siswa || '—',
            nis: g.Siswa?.nis || '—',
          });
          currentIds.add(g.siswa_id);
        }
      });
    }

    if (effectiveStudents.length > 0) {
      const initialScores: StudentScoreItem[] = effectiveStudents.map((s: ApiSiswaRecord) => {
        const found = gradesList.find((g: ApiGradeRecord) => g.siswa_id === s.id);
        const studentName = s.nama_siswa || s.nama_lengkap || s.nama || '—';
        const studentNis = s.nis || s.nisn || '—';

        if (found) {
          return {
            siswa_id: s.id,
            nama: studentName,
            nis: studentNis,
            sumatif_1: found.sumatif_1 ?? null,
            sumatif_2: found.sumatif_2 ?? null,
            sumatif_3: found.sumatif_3 ?? null,
            sumatif_4: found.sumatif_4 ?? null,
            sumatif_5: found.sumatif_5 ?? null,
            sumatif_6: found.sumatif_6 ?? null,
            sumatif_akhir: found.sumatif_akhir ?? found.nilai_akhir_sumatif ?? null,
            deskripsi_cp: found.deskripsi_cp ?? found.capaian_kompetensi ?? found.catatan_deskripsi ?? found.deskripsi ?? '',
            nilai: found.nilai ?? found.nilai_rapor_final ?? null,
            nilai_rapor_final: found.nilai_rapor_final ?? found.nilai ?? null,
            deskripsi: found.deskripsi ?? found.deskripsi_cp ?? found.catatan_deskripsi ?? '',
          };
        }
        return {
          siswa_id: s.id,
          nama: studentName,
          nis: studentNis,
          sumatif_1: null,
          sumatif_2: null,
          sumatif_3: null,
          sumatif_4: null,
          sumatif_5: null,
          sumatif_6: null,
          sumatif_akhir: null,
          deskripsi_cp: '',
          nilai: null,
          nilai_rapor_final: null,
          deskripsi: '',
        };
      });

      initialScores.sort((a, b) => a.nama.localeCompare(b.nama));

      // Pulihkan draft lokal otomatis jika sebelumnya gagal simpan / modal tertutup paksa
      let hydratedScores = initialScores;
      if (draftStorageKey && !isReadOnly && restoredDraftKeyRef.current !== draftStorageKey) {
        try {
          const rawDraft = localStorage.getItem(draftStorageKey);
          if (rawDraft) {
            const parsedDraft = JSON.parse(rawDraft) as { scores?: StudentScoreItem[]; savedAt?: number };
            if (Array.isArray(parsedDraft?.scores) && parsedDraft.scores.length > 0) {
              const draftById = new Map(parsedDraft.scores.map((d) => [d.siswa_id, d]));
              hydratedScores = initialScores.map((row) => {
                const d = draftById.get(row.siswa_id);
                return d ? { ...row, ...d, nama: row.nama, nis: row.nis } : row;
              });
              restoredDraftKeyRef.current = draftStorageKey;
              setDirtyVersion((v) => v + 1);
              setAutoSaveStatus('pending');
              toast.info('Draft nilai yang belum tersimpan berhasil dipulihkan otomatis.');
            }
          }
        } catch {
          // ignore corrupted draft
        }
      }

      setScores((prev) => {
        if (prev.length === hydratedScores.length) {
          const isIdentical = prev.every((p, idx) => {
            const n = hydratedScores[idx];
            return (
              p.siswa_id === n.siswa_id &&
              p.sumatif_1 === n.sumatif_1 &&
              p.sumatif_2 === n.sumatif_2 &&
              p.sumatif_3 === n.sumatif_3 &&
              p.sumatif_4 === n.sumatif_4 &&
              p.sumatif_5 === n.sumatif_5 &&
              p.sumatif_6 === n.sumatif_6 &&
              p.sumatif_akhir === n.sumatif_akhir &&
              p.deskripsi_cp === n.deskripsi_cp &&
              p.nilai === n.nilai &&
              p.nilai_rapor_final === n.nilai_rapor_final
            );
          });
          if (isIdentical) return prev;
        }
        return hydratedScores;
      });
    } else {
      setScores((prev) => (prev.length === 0 ? prev : []));
    }
  }, [selectedKelas, selectedMapel, studentList, existingGrades, draftStorageKey, isReadOnly]);

  const isSlotLocked = useCallback(
    (field: string): boolean => {
      if (!teamTeachingContext?.is_team_teaching || teamTeachingContext.is_full_access) {
        return false;
      }
      if (!['sumatif_1', 'sumatif_2', 'sumatif_3', 'sumatif_4', 'sumatif_5', 'sumatif_6'].includes(field)) {
        return false;
      }
      return !(teamTeachingContext.editable_slots || []).includes(field as TeamTeachingSlotField);
    },
    [teamTeachingContext]
  );

  // Score Input Change Handler with Range Checks
  const handleScoreChange = useCallback((index: number, field: keyof StudentScoreItem, val: string | number | null) => {
    if (isReadOnly) {
      toast.error('Tidak dapat mengubah nilai: Anda berada dalam Mode Hanya Baca (Read-Only).');
      return;
    }
    if (isSlotLocked(field as string)) {
      toast.error('Kolom ini dikunci karena merupakan slot penilaian rekan Team Teaching Anda.');
      return;
    }
    setScores((prev) => {
      const updated = [...prev];
      if (!updated[index]) return prev;

      // Range check for numeric score fields
      if (['sumatif_1', 'sumatif_2', 'sumatif_3', 'sumatif_4', 'sumatif_5', 'sumatif_6', 'sumatif_akhir', 'nilai'].includes(field as string)) {
        if (val !== '' && val !== null && val !== undefined) {
          const num = parseFloat(String(val));
          if (!isNaN(num) && (num < 0 || num > 100)) {
            toast.error('Nilai harus berkisar antara 0 - 100.');
            return prev;
          }
        }
      }

      updated[index] = { ...updated[index], [field]: val };
      if (updated[index].siswa_id) {
        editedSiswaIdsRef.current.add(updated[index].siswa_id);
      }
      return updated;
    });
    markDirty();
  }, [isReadOnly, isSlotLocked, markDirty]);

  // 1-Click Copy CP to All
  const handleCopyCpToAll = useCallback((sourceCp: string) => {
    if (isReadOnly) return;
    if (!sourceCp.trim()) {
      toast.warning('Teks Capaian Kompetensi (CP) baris pertama masih kosong.');
      return;
    }
    setScores((prev) =>
      (prev ?? []).map((s) => {
        if (s.siswa_id && !lockedSiswaMap?.has(s.siswa_id)) {
          editedSiswaIdsRef.current.add(s.siswa_id);
        }
        return { ...s, deskripsi_cp: sourceCp };
      })
    );
    markDirty();
    toast.success('Berhasil menyalin Capaian Kompetensi ke seluruh siswa!');
  }, [isReadOnly, markDirty]);

  // 1-Click Clear CP
  const handleClearCpAll = useCallback(() => {
    if (isReadOnly) return;
    setScores((prev) =>
      (prev ?? []).map((s) => {
        if (s.siswa_id && !lockedSiswaMap?.has(s.siswa_id)) {
          editedSiswaIdsRef.current.add(s.siswa_id);
        }
        return { ...s, deskripsi_cp: '' };
      })
    );
    markDirty();
    toast.info('Seluruh Capaian Kompetensi (CP) telah dikosongkan.');
  }, [isReadOnly, markDirty]);

  // Keyboard Grid Navigation (Excel-style navigation)
  const handleKeyDownGrid = useCallback((
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    rowIndex: number,
    colIndex: number
  ) => {
    const totalRows = scores.length;
    const maxCols = entryMode === 'sumatif' ? 6 : 2;

    // 1. ENTER / SHIFT+ENTER: Move Down / Up (Standard Excel behavior)
    if (e.key === 'Enter') {
      if (e.shiftKey) {
        if (rowIndex > 0) {
          e.preventDefault();
          const target = document.getElementById(`input-grid-${rowIndex - 1}-${colIndex}`) as HTMLInputElement | HTMLTextAreaElement;
          target?.focus();
          target?.select?.();
        }
      } else {
        if (rowIndex < totalRows - 1) {
          e.preventDefault();
          const target = document.getElementById(`input-grid-${rowIndex + 1}-${colIndex}`) as HTMLInputElement | HTMLTextAreaElement;
          target?.focus();
          target?.select?.();
        }
      }
      return;
    }

    // 2. TAB / SHIFT+TAB: Move Next / Previous cell across grid
    if (e.key === 'Tab') {
      if (e.shiftKey) {
        if (colIndex > 0) {
          e.preventDefault();
          const target = document.getElementById(`input-grid-${rowIndex}-${colIndex - 1}`) as HTMLInputElement | HTMLTextAreaElement;
          target?.focus();
          target?.select?.();
        } else if (rowIndex > 0) {
          e.preventDefault();
          const target = document.getElementById(`input-grid-${rowIndex - 1}-${maxCols - 1}`) as HTMLInputElement | HTMLTextAreaElement;
          target?.focus();
          target?.select?.();
        }
      } else {
        if (colIndex < maxCols - 1) {
          e.preventDefault();
          const target = document.getElementById(`input-grid-${rowIndex}-${colIndex + 1}`) as HTMLInputElement | HTMLTextAreaElement;
          target?.focus();
          target?.select?.();
        } else if (rowIndex < totalRows - 1) {
          e.preventDefault();
          const target = document.getElementById(`input-grid-${rowIndex + 1}-0`) as HTMLInputElement | HTMLTextAreaElement;
          target?.focus();
          target?.select?.();
        }
      }
      return;
    }

    // 3. ARROW KEYS
    if (e.key === 'ArrowDown') {
      if (rowIndex < totalRows - 1) {
        e.preventDefault();
        const target = document.getElementById(`input-grid-${rowIndex + 1}-${colIndex}`) as HTMLInputElement | HTMLTextAreaElement;
        target?.focus();
        target?.select?.();
      }
    } else if (e.key === 'ArrowUp') {
      if (rowIndex > 0) {
        e.preventDefault();
        const target = document.getElementById(`input-grid-${rowIndex - 1}-${colIndex}`) as HTMLInputElement | HTMLTextAreaElement;
        target?.focus();
        target?.select?.();
      }
    } else if (e.key === 'ArrowRight') {
      const input = e.currentTarget;
      const isAtEnd = input.selectionEnd === input.value.length;
      const isAllSelected = input.selectionStart === 0 && input.selectionEnd === input.value.length;
      if (isAtEnd || isAllSelected) {
        if (colIndex < maxCols - 1) {
          e.preventDefault();
          const target = document.getElementById(`input-grid-${rowIndex}-${colIndex + 1}`) as HTMLInputElement | HTMLTextAreaElement;
          target?.focus();
          target?.select?.();
        }
      }
    } else if (e.key === 'ArrowLeft') {
      const input = e.currentTarget;
      const isAtStart = input.selectionStart === 0;
      const isAllSelected = input.selectionStart === 0 && input.selectionEnd === input.value.length;
      if (isAtStart || isAllSelected) {
        if (colIndex > 0) {
          e.preventDefault();
          const target = document.getElementById(`input-grid-${rowIndex}-${colIndex - 1}`) as HTMLInputElement | HTMLTextAreaElement;
          target?.focus();
          target?.select?.();
        }
      }
    }
  }, [scores.length, entryMode]);

  // Bulk Paste Matrix from Excel / Spreadsheet (Multi-Row & Multi-Column)
  const handleBulkPaste = useCallback((
    startRowIndex: number,
    startColIndex: number,
    rawClipboardText: string
  ) => {
    if (isReadOnly) {
      toast.error('Tidak dapat menempel nilai: Anda berada dalam Mode Hanya Baca (Read-Only).');
      return false;
    }

    if (!rawClipboardText || !rawClipboardText.trim()) {
      return false;
    }

    // Standardize newlines and split into rows
    const rawLines = rawClipboardText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n');

    // Remove trailing empty lines commonly generated by Excel
    while (rawLines.length > 0 && rawLines[rawLines.length - 1].trim() === '') {
      rawLines.pop();
    }

    if (rawLines.length === 0) return false;

    // Parse into 2D string matrix
    const rawMatrix: string[][] = rawLines.map((line) => line.split('\t').map((c) => c.trim()));

    // Detect if pasted data includes student metadata columns (e.g. [No, NIS, Nama, S1, S2, S3, S4, SA, CP])
    // If the 3rd column (index 2) is a student name (non-numeric text) and length >= 6, we know columns 0..2 are No/NIS/Nama!
    let effectiveMatrix = rawMatrix;
    let effectiveStartCol = startColIndex;

    const looksLikeFullRow = rawMatrix.some((row) => 
      row.length >= 6 && 
      isNaN(Number(row[2].replace(',', '.'))) && 
      row[2].length > 2 &&
      (!isNaN(Number(row[3].replace(',', '.'))) || row[3] === '' || row[3] === '-')
    );

    if (looksLikeFullRow && startColIndex === 0) {
      // Slicing out No, NIS, Nama so scores align directly with Sumatif 1 (index 0)
      effectiveMatrix = rawMatrix.map((row) => (row.length >= 4 ? row.slice(3) : row));
      effectiveStartCol = 0;
    }

    // Define editable fields
    const activeSumatifFields: (keyof StudentScoreItem)[] =
      teamTeachingContext?.is_team_teaching && (teamTeachingContext.active_slots?.length ?? 0) > 0
        ? (teamTeachingContext.active_slots as (keyof StudentScoreItem)[])
        : ['sumatif_1', 'sumatif_2', 'sumatif_3', 'sumatif_4'];
    const editableFields: (keyof StudentScoreItem)[] =
      entryMode === 'sumatif'
        ? [...activeSumatifFields, 'sumatif_akhir', 'deskripsi_cp']
        : ['nilai', 'deskripsi'];

    let updatedRowsCount = 0;
    let maxColsAffected = 0;

    setScores((prevScores) => {
      const nextScores = [...prevScores];
      const maxRows = nextScores.length;

      effectiveMatrix.forEach((rowValues, rOffset) => {
        const targetRow = startRowIndex + rOffset;
        if (targetRow >= maxRows) return;

        const currentRowObj = { ...nextScores[targetRow] };
        let rowModified = false;

        rowValues.forEach((cellVal, cOffset) => {
          const targetColIndex = effectiveStartCol + cOffset;
          if (targetColIndex >= editableFields.length) return;

          const field = editableFields[targetColIndex];
          if (!field) return;
          if (isSlotLocked(field as string)) return;

          // Numeric fields: parse and validate
          if (['sumatif_1', 'sumatif_2', 'sumatif_3', 'sumatif_4', 'sumatif_5', 'sumatif_6', 'sumatif_akhir', 'nilai'].includes(field as string)) {
            const cleanStr = cellVal.replace(',', '.');
            if (cleanStr === '' || cleanStr === '-') {
              currentRowObj[field] = null;
              rowModified = true;
            } else {
              const num = parseFloat(cleanStr);
              if (!isNaN(num)) {
                // Clamp between 0 and 100
                const clamped = Math.max(0, Math.min(100, Math.round(num * 10) / 10));
                currentRowObj[field] = clamped;
                rowModified = true;
              }
              // Skip if NaN (ignores header text or non-numeric strings)
            }
          } else {
            // Text fields: deskripsi_cp or deskripsi
            if (cellVal !== undefined) {
              currentRowObj[field] = cellVal;
              rowModified = true;
            }
          }

          if (cOffset + 1 > maxColsAffected) {
            maxColsAffected = cOffset + 1;
          }
        });

        if (rowModified) {
          if (currentRowObj.siswa_id) {
            editedSiswaIdsRef.current.add(currentRowObj.siswa_id);
          }
          nextScores[targetRow] = currentRowObj;
          updatedRowsCount++;
        }
      });

      return nextScores;
    });

    if (updatedRowsCount > 0) {
      markDirty();
      toast.success(
        `Berhasil menempel ${updatedRowsCount} baris × ${maxColsAffected} kolom dari Excel!`,
        { icon: '📋' }
      );
      return true;
    }

    return false;
  }, [isReadOnly, isSlotLocked, entryMode, markDirty]);

  // Color Coding Helper based on subject KKM threshold
  const getScoreInputStyle = useCallback((scoreVal: string | number | null) => {
    if (scoreVal === null || scoreVal === undefined || scoreVal === '') {
      return 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100';
    }
    const num = parseFloat(String(scoreVal));
    if (isNaN(num)) return 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100';

    if (num < kkmThreshold) {
      return 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-300 border-rose-300 dark:border-rose-800 font-black';
    }
    const upperTuntas = Math.max(84, kkmThreshold + 14);
    if (num >= kkmThreshold && num <= upperTuntas) {
      return 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold';
    }
    return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-black';
  }, [kkmThreshold]);

  // Save Mutations
  const sumatifSaveMutation = useMutation({
    mutationFn: (data: unknown) => raporApi.saveSumatifMassal(data),
    onSuccess: () => {
      clearDraftStorage();
      setAutoSaveStatus('saved');
      setLastAutoSavedAt(
        new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', ':')
      );
      invalidateNilaiRelatedCaches(true);
      setSaveSuccessMsg('Seluruh nilai Sumatif & Capaian Kompetensi berhasil disimpan ke database!');
      toast.success('Penyimpanan Nilai Berhasil!');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal menyimpan nilai sumatif.';
      toast.error(msg);
    },
  });

  const bulkSaveMutation = useMutation({
    mutationFn: (data: unknown) => raporApi.saveNilaiBulk(data),
    onSuccess: () => {
      clearDraftStorage();
      setAutoSaveStatus('saved');
      setLastAutoSavedAt(
        new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', ':')
      );
      invalidateNilaiRelatedCaches(true);
      setSaveSuccessMsg('Nilai Kategori berhasil disimpan ke database!');
      toast.success('Penyimpanan Nilai Bulk Berhasil!');
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal menyimpan nilai bulk.';
      toast.error(msg);
    },
  });

  const handleSaveSubmit = useCallback(() => {
    if (isReadOnly) {
      toast.error(
        readOnlyReason ||
          'Akses ditolak: Anda berada dalam Mode Hanya Baca (Read-Only). Hanya Guru Pengampu yang berhak menyimpan nilai.'
      );
      return;
    }

    if (!selectedKelas || !selectedMapel) {
      toast.error('Silakan pilih Kelas Rombel dan Mata Pelajaran terlebih dahulu.');
      return;
    }

    if (entryMode === 'sumatif') {
      const editableScores = lockedSiswaMap
        ? (scores ?? []).filter(
            (s) => !lockedSiswaMap.has(s.siswa_id) && editedSiswaIdsRef.current.has(s.siswa_id)
          )
        : (scores ?? []);
      const payload = {
        kelas_id: selectedKelas,
        mapel_id: selectedMapel,
        tahun_pelajaran_id: activeYear?.id,
        semester_id: activeSemester?.id,
        scores: editableScores.map((s) => ({
          siswa_id: s.siswa_id,
          sumatif_1: s.sumatif_1 !== null && s.sumatif_1 !== '' ? Number(s.sumatif_1) : null,
          sumatif_2: s.sumatif_2 !== null && s.sumatif_2 !== '' ? Number(s.sumatif_2) : null,
          sumatif_3: s.sumatif_3 !== null && s.sumatif_3 !== '' ? Number(s.sumatif_3) : null,
          sumatif_4: s.sumatif_4 !== null && s.sumatif_4 !== '' ? Number(s.sumatif_4) : null,
          sumatif_5: s.sumatif_5 !== null && s.sumatif_5 !== '' ? Number(s.sumatif_5) : null,
          sumatif_6: s.sumatif_6 !== null && s.sumatif_6 !== '' ? Number(s.sumatif_6) : null,
          sumatif_akhir: s.sumatif_akhir !== null && s.sumatif_akhir !== '' ? Number(s.sumatif_akhir) : null,
          nilai_akhir_sumatif: s.sumatif_akhir !== null && s.sumatif_akhir !== '' ? Number(s.sumatif_akhir) : null,
          nilai_rapor_final:
            s.nilai_rapor_final !== null && s.nilai_rapor_final !== '' && s.nilai_rapor_final !== undefined
              ? Number(s.nilai_rapor_final)
              : s.nilai !== null && s.nilai !== '' && s.nilai !== undefined
              ? Number(s.nilai)
              : null,
          nilai:
            s.nilai !== null && s.nilai !== '' && s.nilai !== undefined
              ? Number(s.nilai)
              : s.nilai_rapor_final !== null && s.nilai_rapor_final !== '' && s.nilai_rapor_final !== undefined
              ? Number(s.nilai_rapor_final)
              : null,
          deskripsi_cp: s.deskripsi_cp || '',
          capaian_kompetensi: s.deskripsi_cp || '',
          catatan_deskripsi: s.deskripsi_cp || '',
        })),
      };
      sumatifSaveMutation.mutate(payload);
    } else {
      if (!selectedJenisNilai) {
        toast.error('Pilih Kategori Penilaian terlebih dahulu.');
        return;
      }
      const payload = {
        kelas_id: selectedKelas,
        mapel_id: selectedMapel,
        jenis_nilai_id: selectedJenisNilai,
        tahun_pelajaran_id: activeYear?.id,
        semester_id: activeSemester?.id,
        scores: (scores ?? []).map((s) => ({
          siswa_id: s.siswa_id,
          nilai: s.nilai !== null && s.nilai !== '' ? Number(s.nilai) : null,
          deskripsi: s.deskripsi || '',
        })),
      };
      bulkSaveMutation.mutate(payload);
    }
  }, [isReadOnly, selectedKelas, selectedMapel, entryMode, activeYear, activeSemester, scores, selectedJenisNilai, sumatifSaveMutation, bulkSaveMutation]);

  // Excel Styled Template Download Handler
  const handleDownloadTemplate = useCallback(async () => {
    if (!selectedKelas || !selectedMapel) {
      toast.error('Pilih Kelas Rombel dan Mata Pelajaran terlebih dahulu.');
      return;
    }
    const currentKelasObj = classes.find((k) => k.id === selectedKelas);
    const currentMapelObj = subjects.find((m) => m.id === selectedMapel);

    try {
      const blob = await generateStyledExcelTemplate({
        nama_kelas: currentKelasObj?.nama_kelas || 'Rombel',
        nama_mapel: currentMapelObj?.nama_mapel || 'Mata Pelajaran',
        tahun_pelajaran: activeYear?.nama || '2025/2026',
        semester: activeSemester?.nama || 'Ganjil',
        students: (scores ?? []).map((s) => ({ nis: s.nis, nama: s.nama })),
      });

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Template_Nilai_${currentKelasObj?.nama_kelas}_${currentMapelObj?.nama_mapel}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
      toast.success('Format Excel Bermerek Resmi berhasil diunduh!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error('Gagal mengunduh format Excel: ' + msg);
    }
  }, [selectedKelas, selectedMapel, classes, subjects, activeYear, activeSemester, scores]);

  // Excel Bulk File Upload Handler
  const uploadExcelMutation = useMutation({
    mutationFn: (formData: FormData) => raporApi.importExcel(formData),
    onSuccess: () => {
      invalidateNilaiRelatedCaches(true);
      toast.success('Impor Excel Massal Berhasil!');
      setExcelFile(null);
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal mengimpor berkas Excel.';
      toast.error(msg);
    },
  });

  const handleUploadSubmit = useCallback((file: File) => {
    if (isReadOnly) {
      toast.error('Akses ditolak: Anda berada dalam Mode Hanya Baca (Read-Only).');
      return;
    }
    if (!file) return;
    if (!selectedKelas || !selectedMapel) {
      toast.error('Pilih Kelas dan Mapel terlebih dahulu.');
      return;
    }
    const formData = new FormData();
    formData.append('file', file);
    formData.append('kelas_id', selectedKelas);
    formData.append('mapel_id', selectedMapel);
    formData.append('tahun_pelajaran_id', activeYear?.id || '');
    formData.append('semester_id', activeSemester?.id || '');

    uploadExcelMutation.mutate(formData);
  }, [isReadOnly, selectedKelas, selectedMapel, activeYear, activeSemester, uploadExcelMutation]);

  // Export e-Rapor Kemendikbud Handler
  const handleExportEraporKemendikbud = useCallback(async () => {
    if (!selectedKelas || !selectedMapel) {
      toast.error('Pilih Kelas Rombel dan Mata Pelajaran terlebih dahulu.');
      return;
    }
    const currentKelasObj = classes.find((k) => k.id === selectedKelas);
    const currentMapelObj = subjects.find((m) => m.id === selectedMapel);

    try {
      // Prioritaskan format Kemendikbud multi-sheet dari server
      const blobRes = await raporApi.exportEraporKemendikbudBlob({
        kelas_id: selectedKelas,
        mapel_id: selectedMapel,
        tahun_pelajaran_id: activeYear?.id || '',
        semester_id: activeSemester?.id || '',
      });

      const url = window.URL.createObjectURL(blobRes);
      const a = document.createElement('a');
      a.href = url;
      a.download = `eRapor_Kemendikbud_${currentKelasObj?.nama_kelas || 'Rombel'}_${currentMapelObj?.nama_mapel || 'Mapel'}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
      toast.success('Berkas Siap Impor e-Rapor Kemendikbud berhasil diunduh!');
    } catch {
      // Fallback ke generator lokal terformat jika koneksi offline/endpoint terkendala
      try {
        const blob = await generateStyledExcelTemplate({
          nama_kelas: currentKelasObj?.nama_kelas || 'Rombel',
          nama_mapel: currentMapelObj?.nama_mapel || 'Mata Pelajaran',
          tahun_pelajaran: activeYear?.nama || '2025/2026',
          semester: activeSemester?.nama || 'Ganjil',
          students: (scores ?? []).map((s) => ({ nis: s.nis, nama: s.nama })),
        });

        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `eRapor_Kemendikbud_${currentKelasObj?.nama_kelas}_${currentMapelObj?.nama_mapel}.xlsx`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        a.remove();
        toast.success('Berkas Siap Impor e-Rapor Kemendikbud berhasil diunduh!');
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        toast.error('Gagal mengunduh e-Rapor: ' + msg);
      }
    }
  }, [selectedKelas, selectedMapel, classes, subjects, activeYear, activeSemester, scores]);

  // Auto-save draft lokal instan + silent debounced auto-save ke server (2.5 detik setelah berhenti mengetik)
  useEffect(() => {
    if (isReadOnly || dirtyVersion === 0 || !selectedKelas || !selectedMapel || scores.length === 0) {
      return;
    }

    if (draftStorageKey) {
      try {
        localStorage.setItem(draftStorageKey, JSON.stringify({ scores, savedAt: Date.now() }));
      } catch {
        // ignore quota errors
      }
    }

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(async () => {
      if (sumatifSaveMutation.isPending || bulkSaveMutation.isPending) return;
      setAutoSaveStatus('saving');
      try {
        if (entryMode === 'sumatif') {
          const editableAutoScores = lockedSiswaMap
            ? (scores ?? []).filter(
                (s) => !lockedSiswaMap.has(s.siswa_id) && editedSiswaIdsRef.current.has(s.siswa_id)
              )
            : (scores ?? []);
          if (lockedSiswaMap && editableAutoScores.length === 0) {
            setAutoSaveStatus('saved');
            return;
          }
          await raporApi.saveSumatifMassal({
            kelas_id: selectedKelas,
            mapel_id: selectedMapel,
            tahun_pelajaran_id: activeYear?.id,
            semester_id: activeSemester?.id,
            is_auto_save: true,
            scores: editableAutoScores.map((s) => ({
              siswa_id: s.siswa_id,
              sumatif_1: s.sumatif_1 !== null && s.sumatif_1 !== '' ? Number(s.sumatif_1) : null,
              sumatif_2: s.sumatif_2 !== null && s.sumatif_2 !== '' ? Number(s.sumatif_2) : null,
              sumatif_3: s.sumatif_3 !== null && s.sumatif_3 !== '' ? Number(s.sumatif_3) : null,
              sumatif_4: s.sumatif_4 !== null && s.sumatif_4 !== '' ? Number(s.sumatif_4) : null,
              sumatif_5: s.sumatif_5 !== null && s.sumatif_5 !== '' ? Number(s.sumatif_5) : null,
              sumatif_6: s.sumatif_6 !== null && s.sumatif_6 !== '' ? Number(s.sumatif_6) : null,
              sumatif_akhir: s.sumatif_akhir !== null && s.sumatif_akhir !== '' ? Number(s.sumatif_akhir) : null,
              nilai_akhir_sumatif: s.sumatif_akhir !== null && s.sumatif_akhir !== '' ? Number(s.sumatif_akhir) : null,
              nilai_rapor_final:
                s.nilai_rapor_final !== null && s.nilai_rapor_final !== '' && s.nilai_rapor_final !== undefined
                  ? Number(s.nilai_rapor_final)
                  : s.nilai !== null && s.nilai !== '' && s.nilai !== undefined
                  ? Number(s.nilai)
                  : null,
              nilai:
                s.nilai !== null && s.nilai !== '' && s.nilai !== undefined
                  ? Number(s.nilai)
                  : s.nilai_rapor_final !== null && s.nilai_rapor_final !== '' && s.nilai_rapor_final !== undefined
                  ? Number(s.nilai_rapor_final)
                  : null,
              deskripsi_cp: s.deskripsi_cp || '',
            })),
          });
        } else if (selectedJenisNilai) {
          await raporApi.saveNilaiBulk({
            kelas_id: selectedKelas,
            mapel_id: selectedMapel,
            jenis_nilai_id: selectedJenisNilai,
            tahun_pelajaran_id: activeYear?.id,
            semester_id: activeSemester?.id,
            scores: (scores ?? []).map((s) => ({
              siswa_id: s.siswa_id,
              nilai: s.nilai !== null && s.nilai !== '' ? Number(s.nilai) : null,
              deskripsi: s.deskripsi || '',
            })),
          });
        } else {
          return;
        }

        clearDraftStorage();
        editedSiswaIdsRef.current.clear();
        setAutoSaveStatus('saved');
        setAutoSaveErrorMsg(null);
        setLastAutoSavedAt(
          new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', ':')
        );
        invalidateNilaiRelatedCaches(false);
      } catch (err: any) {
        setAutoSaveStatus('error');
        setAutoSaveErrorMsg(err?.response?.data?.message || err?.message || null);
      }
    }, 2500);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [
    dirtyVersion,
    scores,
    isReadOnly,
    selectedKelas,
    selectedMapel,
    selectedJenisNilai,
    entryMode,
    activeYear?.id,
    activeSemester?.id,
    draftStorageKey,
    clearDraftStorage,
    queryClient,
    sumatifSaveMutation.isPending,
    bulkSaveMutation.isPending,
  ]);

  return {
    scores,
    setScores,
    kkmThreshold,
    handleKkmThresholdChange,
    handleScoreChange,
    handleBulkPaste,
    handleCopyCpToAll,
    handleClearCpAll,
    handleKeyDownGrid,
    getScoreInputStyle,
    handleSaveSubmit,
    handleDownloadTemplate,
    handleExportEraporKemendikbud,
    handleUploadSubmit,
    isSaving: sumatifSaveMutation.isPending || bulkSaveMutation.isPending,
    isUploading: uploadExcelMutation.isPending,
    saveSuccessMsg,
    setSaveSuccessMsg,
    autoSaveStatus,
    autoSaveErrorMsg,
    lastAutoSavedAt,
  };
}
