export type NilaiTaskStatus = 'completed' | 'needs_remedial' | 'partial' | 'empty';
export type TeacherOverallStatus = 'completed' | 'needs_remedial' | 'partial' | 'empty' | 'no_task';

export interface StudentNilaiInput {
  nilai?: number | null;
  nilai_rapor_final?: number | null;
  sumatif_1?: number | null;
  sumatif_2?: number | null;
  sumatif_3?: number | null;
  sumatif_4?: number | null;
  nilai_akhir_sumatif?: number | null;
}

export interface StudentNilaiEvaluation {
  hasSumatifHarian: boolean;
  hasSumatifAkhir: boolean;
  isComplete: boolean;
  isAnyFilled: boolean;
  hasRedScore: boolean;
}

/**
 * SSOT evaluasi kelengkapan & remedial per record NilaiSiswa.
 * Digunakan bersama oleh Dashboard Guru (getTeacherProgress) & Matriks Kurikulum (getSchoolWideTeacherProgress).
 */
export function evaluateStudentNilaiRecord(n: StudentNilaiInput, kkm: number): StudentNilaiEvaluation {
  const harianComponents = [
    n.sumatif_1,
    n.sumatif_2,
    n.sumatif_3,
    n.sumatif_4,
  ].filter((v): v is number => v !== null && v !== undefined && !isNaN(Number(v)));

  const hasSumatifHarian = harianComponents.length > 0;
  const hasSumatifAkhir =
    n.nilai_akhir_sumatif !== null &&
    n.nilai_akhir_sumatif !== undefined &&
    !isNaN(Number(n.nilai_akhir_sumatif));

  const components = [
    ...harianComponents,
    n.nilai_akhir_sumatif,
    n.nilai_rapor_final,
  ].filter((v): v is number => v !== null && v !== undefined && !isNaN(Number(v)));

  const isComplete = hasSumatifHarian && hasSumatifAkhir;
  const isAnyFilled =
    components.length > 0 ||
    (n.nilai !== null && n.nilai !== undefined && Number(n.nilai) > 0);

  const valuesToCheck =
    components.length > 0
      ? components
      : n.nilai !== null && n.nilai !== undefined
        ? [Number(n.nilai)]
        : [];

  const hasRedScore = valuesToCheck.some((val) => Number(val) < kkm);

  return {
    hasSumatifHarian,
    hasSumatifAkhir,
    isComplete,
    isAnyFilled,
    hasRedScore,
  };
}

/**
 * SSOT penentuan status per rombel-mapel.
 */
export function resolveTaskStatus(params: {
  completeStudents: number;
  totalStudents: number;
  anyFilledStudents: number;
  remedialStudents: number;
}): NilaiTaskStatus {
  const { completeStudents, totalStudents, anyFilledStudents, remedialStudents } = params;
  if (completeStudents >= totalStudents && totalStudents > 0) {
    return remedialStudents > 0 ? 'needs_remedial' : 'completed';
  }
  if (anyFilledStudents > 0) {
    return 'partial';
  }
  return 'empty';
}

/**
 * SSOT penentuan status keseluruhan seorang guru.
 */
export function resolveTeacherOverallStatus(params: {
  totalTasks: number;
  completed: number;
  remedial: number;
  partial: number;
}): TeacherOverallStatus {
  const { totalTasks, completed, remedial, partial } = params;
  if (totalTasks === 0) return 'no_task';
  if (completed === totalTasks) return 'completed';
  if (completed + remedial === totalTasks && remedial > 0) return 'needs_remedial';
  if (completed > 0 || remedial > 0 || partial > 0) return 'partial';
  return 'empty';
}
