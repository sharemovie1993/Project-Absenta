import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, FileText, Loader2, Save, Sparkles } from 'lucide-react';
import { Modal, Button } from '@/components/ui';

export interface KospNarrativeData {
  karakteristik: string;
  visi: string;
  misi: string;
  tujuan?: string;
  catatan_bab3?: string;
  catatan_bab4?: string;
  catatan_bab5?: string;
}

export interface KospNarrativeFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  tahunPelajaranNama?: string;
  initialData: KospNarrativeData;
  initialSection?: 'bab1' | 'bab2' | 'bab35';
  onSave: (data: KospNarrativeData) => Promise<void>;
  isSaving?: boolean;
}

function stripHtmlToPlain(val?: string): string {
  if (!val) return '';
  if (!/<[a-z][\s\S]*>/i.test(val)) return val.trim();
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return val.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const doc = new DOMParser().parseFromString(val, 'text/html');
  const listItems = doc.querySelectorAll('li');
  if (listItems.length > 0) {
    return (
      Array.from(listItems)
        ?.map((li) => (li.textContent || '').trim())
        .filter(Boolean)
        .join('\n') || ''
    );
  }
  return (doc.body.textContent || '').trim();
}

export const KospNarrativeFormModal: React.FC<KospNarrativeFormModalProps> = React.memo(
  ({
    isOpen,
    onClose,
    tahunPelajaranNama = '',
    initialData,
    initialSection = 'bab1',
    onSave,
    isSaving = false,
  }) => {
    const [activeSection, setActiveSection] = useState<'bab1' | 'bab2' | 'bab35'>(initialSection);
    const [karakteristik, setKarakteristik] = useState('');
    const [visi, setVisi] = useState('');
    const [misi, setMisi] = useState('');
    const [tujuan, setTujuan] = useState('');
    const [catatanBab3, setCatatanBab3] = useState('');
    const [catatanBab4, setCatatanBab4] = useState('');
    const [catatanBab5, setCatatanBab5] = useState('');

    useEffect(() => {
      if (!isOpen) return;
      setActiveSection(initialSection);
      setKarakteristik(stripHtmlToPlain(initialData.karakteristik));
      setVisi(stripHtmlToPlain(initialData.visi));
      setMisi(stripHtmlToPlain(initialData.misi));
      setTujuan(stripHtmlToPlain(initialData.tujuan));
      setCatatanBab3(stripHtmlToPlain(initialData.catatan_bab3));
      setCatatanBab4(stripHtmlToPlain(initialData.catatan_bab4));
      setCatatanBab5(stripHtmlToPlain(initialData.catatan_bab5));
    }, [isOpen, initialData, initialSection]);

    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      await onSave({
        karakteristik: karakteristik.trim(),
        visi: visi.trim(),
        misi: misi.trim(),
        tujuan: tujuan.trim(),
        catatan_bab3: catatanBab3.trim(),
        catatan_bab4: catatanBab4.trim(),
        catatan_bab5: catatanBab5.trim(),
      });
      onClose();
    };

    const bab1Done = Boolean(karakteristik.trim());
    const bab2Done = Boolean(visi.trim() && misi.trim());

    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Edit Narasi KOSP TP ${tahunPelajaranNama}`}
        size="4xl"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 text-xs">
            <div className="flex items-center gap-2 text-indigo-800 dark:text-indigo-200 font-medium">
              <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Cukup isi narasi inti sekolah. Data <strong>Struktur Kurikulum, Kalender, Jam KBM, Tim Penyusun, &amp; DUDI</strong> otomatis ditarik live saat cetak.
              </span>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
              <CheckCircle2 className="w-3 h-3" /> Sinkron Pilar 1 PKKS
            </span>
          </div>

          {/* Section Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
            <button
              type="button"
              onClick={() => setActiveSection('bab1')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                activeSection === 'bab1'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Bab I: Karakteristik</span>
              {bab1Done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('bab2')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                activeSection === 'bab2'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Bab II: Visi, Misi &amp; Tujuan</span>
              {bab2Done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('bab35')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                activeSection === 'bab35'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <span>Bab III–V (Opsional)</span>
            </button>
          </div>

          {activeSection === 'bab1' && (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Karakteristik Satuan Pendidikan (Bab I)
              </label>
              <p className="text-[11px] text-slate-500">
                Jelaskan kondisi sosial-budaya sekolah, potensi lingkungan/industri sekitar, karakteristik peserta didik, serta kekuatan PTK. Pisahkan paragraf dengan baris kosong.
              </p>
              <textarea
                rows={9}
                value={karakteristik}
                onChange={(e) => setKarakteristik(e.target.value)}
                placeholder="Contoh: SMK Negeri 1 Plered merupakan satuan pendidikan vokasi di Kabupaten Purwakarta yang berfokus pada pengembangan kompetensi keahlian sesuai kebutuhan dunia kerja..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs leading-relaxed focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
            </div>
          )}

          {activeSection === 'bab2' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Visi Satuan Pendidikan
                </label>
                <textarea
                  rows={3}
                  value={visi}
                  onChange={(e) => setVisi(e.target.value)}
                  placeholder="Contoh: Terwujudnya lulusan yang berakhlak mulia, kompeten, berdaya saing global, dan berwawasan lingkungan..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs leading-relaxed focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Misi Satuan Pendidikan <span className="font-normal text-slate-400">(1 poin per baris)</span>
                </label>
                <textarea
                  rows={5}
                  value={misi}
                  onChange={(e) => setMisi(e.target.value)}
                  placeholder={'Menyelenggarakan pembelajaran berbasis proyek dan kebutuhan DUDI.\nMembentuk karakter profil pelajar Pancasila melalui pembiasaan harian.\nMeningkatkan kompetensi pendidik secara berkelanjutan.'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs leading-relaxed focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Tujuan Satuan Pendidikan <span className="font-normal text-slate-400">(opsional, 1 poin per baris)</span>
                </label>
                <textarea
                  rows={3}
                  value={tujuan}
                  onChange={(e) => setTujuan(e.target.value)}
                  placeholder="Biarkan kosong untuk memakai standar tujuan KOSP Kurikulum Merdeka..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs leading-relaxed focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
                />
              </div>
            </div>
          )}

          {activeSection === 'bab35' && (
            <div className="space-y-3">
              <p className="text-[11px] text-slate-500">
                Ketiga bab ini sudah terisi template standar resmi Kepmendikbudristek No. 262/M/2022. Isi kolom di bawah hanya jika ingin menambahkan catatan khusus sekolah.
              </p>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Catatan Tambahan Bab III (Pengorganisasian Pembelajaran &amp; PKL)
                </label>
                <textarea
                  rows={3}
                  value={catatanBab3}
                  onChange={(e) => setCatatanBab3(e.target.value)}
                  placeholder="Opsional: catatan kebijakan PKL, P5, atau ekstrakurikuler..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Catatan Tambahan Bab IV (Rencana Pembelajaran &amp; Asesmen)
                </label>
                <textarea
                  rows={3}
                  value={catatanBab4}
                  onChange={(e) => setCatatanBab4(e.target.value)}
                  placeholder="Opsional: kebijakan KKTP, remedial, pengayaan, atau modul ajar..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Catatan Tambahan Bab V (Pendampingan, Evaluasi &amp; Pengembangan Profesional)
                </label>
                <textarea
                  rows={3}
                  value={catatanBab5}
                  onChange={(e) => setCatatanBab5(e.target.value)}
                  placeholder="Opsional: jadwal supervisi akademik, kombel guru, atau coaching..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" onClick={onClose} className="rounded-xl text-xs font-bold">
              Batal
            </Button>
            <Button
              type="submit"
              disabled={isSaving}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{isSaving ? 'Menyimpan...' : 'Simpan Narasi KOSP'}</span>
            </Button>
          </div>
        </form>
      </Modal>
    );
  }
);

KospNarrativeFormModal.displayName = 'KospNarrativeFormModal';
export default KospNarrativeFormModal;
