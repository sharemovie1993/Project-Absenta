import React, { useState, useMemo, useEffect } from 'react';
import { GitMerge, ArrowRight, X, Info } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { syncDapodikStudents, type ReconciledStudent } from '@/api/dapodik.api';

export interface DapodikStudentMergeModalProps {
  isOpen: boolean;
  absentaStudent: ReconciledStudent | null;
  dapodikOnlyStudents: ReconciledStudent[];
  onClose: () => void;
  onMerged: () => void;
}

const normalizeName = (name: string): string =>
  (name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const computeNameSimilarity = (a: string, b: string): number => {
  const s1 = normalizeName(a);
  const s2 = normalizeName(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 100;
  if (s1.length < 2 || s2.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = bigrams.get(bg) || 0;
    if (count > 0) {
      bigrams.set(bg, count - 1);
      intersection++;
    }
  }
  return Math.round((2 * intersection * 100) / (s1.length - 1 + (s2.length - 1)));
};

export const DapodikStudentMergeModal: React.FC<DapodikStudentMergeModalProps> = ({
  isOpen,
  absentaStudent,
  dapodikOnlyStudents,
  onClose,
  onMerged,
}) => {
  const [selectedDapodikId, setSelectedDapodikId] = useState<string>('');
  const [syncName, setSyncName] = useState<boolean>(false);
  const [isMerging, setIsMerging] = useState<boolean>(false);

  const candidates = useMemo(() => {
    if (!absentaStudent) return [];
    return dapodikOnlyStudents
      .map((d) => ({
        student: d,
        similarity: computeNameSimilarity(absentaStudent.nama, d.nama),
      }))
      .sort((a, b) => b.similarity - a.similarity || a.student.nama.localeCompare(b.student.nama, 'id'));
  }, [absentaStudent, dapodikOnlyStudents]);

  useEffect(() => {
    if (!isOpen || !absentaStudent) return;
    setSyncName(false);
    const best = candidates[0];
    setSelectedDapodikId(best && best.similarity >= 55 ? best.student.id : '');
  }, [isOpen, absentaStudent, candidates]);

  const selectedDapodik = useMemo(
    () => dapodikOnlyStudents.find((d) => d.id === selectedDapodikId) || null,
    [dapodikOnlyStudents, selectedDapodikId]
  );

  if (!isOpen || !absentaStudent) return null;

  const handleConfirmMerge = async () => {
    if (!selectedDapodik) {
      toast.warning('Pilih data siswa Dapodik yang sesuai terlebih dahulu.');
      return;
    }

    const d = selectedDapodik.dapodikRaw;
    const dNipd = d?.nipd || d?.registrasi_peserta_didik?.nipd;
    const dNama = d?.nama || d?.nama_siswa || selectedDapodik.nama;
    const targetAbsentaId = absentaStudent.absentaRaw?.id || absentaStudent.id;

    const fieldsToUpdate = [
      ...(syncName ? ['nama'] : []),
      'nisn',
      'nik',
      'tempat_lahir',
      'tanggal_lahir',
      'jenis_kelamin',
      'no_hp',
      'alamat',
      'tinggi_badan',
      'berat_badan',
      'nama_ayah',
      'nama_ibu',
    ];

    try {
      setIsMerging(true);
      await syncDapodikStudents({
        action: 'UPDATE_SELECTED',
        fields_to_update: fieldsToUpdate,
        students: [
          {
            absentaId: targetAbsentaId,
            nama: dNama,
            nisn: selectedDapodik.nisn || d?.nisn || undefined,
            nik: selectedDapodik.nik || d?.nik || undefined,
            nis: dNipd || selectedDapodik.nis || undefined,
            jenis_kelamin: d?.jenis_kelamin || selectedDapodik.jenis_kelamin || 'L',
            tempat_lahir: d?.tempat_lahir || selectedDapodik.tempat_lahir || undefined,
            tanggal_lahir: d?.tanggal_lahir || selectedDapodik.tanggal_lahir || undefined,
            no_hp: d?.nomor_telepon_seluler || d?.no_hp || undefined,
            alamat: d?.alamat_jalan || d?.alamat || undefined,
            tinggi_badan: d?.tinggi_badan || undefined,
            berat_badan: d?.berat_badan || undefined,
            nama_ayah: d?.nama_ayah || undefined,
            nama_ibu: d?.nama_ibu_kandung || d?.nama_ibu || undefined,
          },
        ],
      });

      toast.success(
        `Berhasil menautkan "${selectedDapodik.nama}" (Dapodik) ke "${absentaStudent.nama}" (Absenta).`
      );
      onMerged();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Gagal menggabungkan data siswa.');
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
      onClick={() => !isMerging && onClose()}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-indigo-50/70 dark:bg-indigo-950/30">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
              <GitMerge className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Gabung &amp; Tautkan Siswa Absenta ke Dapodik
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Memperbaiki NISN, NIK &amp; biodata siswa Absenta eksisting agar tertaut ke Dapodik tanpa duplikat.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isMerging}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Pilih Sumber Siswa Dapodik (Dapodik Saja)
            </label>
            <SearchableSelect
              value={selectedDapodikId}
              onValueChange={setSelectedDapodikId}
              options={candidates.map(({ student, similarity }) => ({
                value: student.id,
                label: `${student.nama} (${student.rombel || '-'})${student.nisn ? ` • NISN ${student.nisn}` : ''}${similarity >= 50 ? ` — Mirip ${similarity}%` : ''}`,
              }))}
              placeholder="Pilih siswa Dapodik yang sama..."
              searchPlaceholder="Cari nama, NISN, atau rombel Dapodik..."
            />
          </div>

          {/* Side-by-Side Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
            <div className="space-y-1 min-w-0">
              <span className="text-[10px] font-bold uppercase text-blue-600 dark:text-blue-400">
                Dari Dapodik
              </span>
              {selectedDapodik ? (
                <>
                  <div className="font-bold text-slate-900 dark:text-white truncate">
                    {selectedDapodik.nama}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono space-y-0.5">
                    <div>NISN: {selectedDapodik.nisn || '-'}</div>
                    <div>NIK: {selectedDapodik.nik || '-'}</div>
                    <div>Rombel: {selectedDapodik.rombel || '-'}</div>
                  </div>
                </>
              ) : (
                <div className="text-[11px] text-slate-400 italic">Pilih siswa Dapodik di atas</div>
              )}
            </div>

            <div className="flex justify-center text-indigo-500">
              <ArrowRight className="w-5 h-5 rotate-90 sm:rotate-0" />
            </div>

            <div className="space-y-1 min-w-0">
              <span className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                Ke Akun Absenta
              </span>
              <div className="font-bold text-slate-900 dark:text-white truncate">
                {absentaStudent.nama}
              </div>
              <div className="text-[11px] text-slate-500 font-mono space-y-0.5">
                <div>NISN: {absentaStudent.nisn || '(kosong)'}</div>
                <div>NIK: {absentaStudent.nik || '(kosong)'}</div>
                <div>Rombel: {absentaStudent.rombel || '-'}</div>
              </div>
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                Presensi, nilai &amp; akun login tetap utuh
              </div>
            </div>
          </div>

          {/* Opsi Ejaan Nama */}
          {selectedDapodik && (
            <label className="flex items-start gap-2 cursor-pointer select-none p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
              <input
                type="checkbox"
                checked={syncName}
                onChange={(e) => setSyncName(e.target.checked)}
                className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
              />
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-100 block">
                  Ikut ubah nama di Absenta mengikuti Dapodik ({selectedDapodik.nama})
                </span>
                <span className="text-[11px] text-slate-500">
                  Biarkan tidak dicentang jika ingin mempertahankan penulisan nama di Absenta.
                </span>
              </div>
            </label>
          )}

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Info className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span>
              Setelah digabung, NISN &amp; NIK siswa akan diselaraskan sehingga keduanya otomatis tertaut.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-slate-800/40">
          <Button type="button" variant="outline" size="sm" disabled={isMerging} onClick={onClose}>
            Batal
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isMerging || !selectedDapodik}
            onClick={handleConfirmMerge}
            className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span>{isMerging ? 'Menggabungkan...' : 'Gabungkan & Tautkan'}</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
