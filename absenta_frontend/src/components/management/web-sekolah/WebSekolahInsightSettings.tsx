import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Save, ShieldCheck, ExternalLink } from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  publicPortalApi,
  type PublicInsightBlockKey,
  type PublicInsightToggles,
} from '../../../api/public-portal.api';
import { cn } from '../../../lib/utils';

const BLOCKS: Array<{
  key: PublicInsightBlockKey;
  title: string;
  desc: string;
  shows: string;
  pagePath?: string;
}> = [
  {
    key: 'attendance',
    title: 'Kehadiran Siswa',
    desc: 'Persentase kehadiran di kelas dan tren mingguan.',
    shows: 'Angka dibulatkan. Tidak menampilkan kelas/siswa tertentu.',
  },
  {
    key: 'academic',
    title: 'Capaian Akademik',
    desc: 'Rata-rata nilai rapor, persentase ketuntasan, dan sebaran nilai.',
    shows: 'Tanpa nama mapel, jurusan, kelas, maupun jumlah siswa bermasalah.',
  },
  {
    key: 'achievements',
    title: 'Jumlah Prestasi',
    desc: 'Total prestasi siswa yang tercatat.',
    shows: 'Hanya jumlah. Daftar prestasi tetap lewat modul Warta/Prestasi.',
  },
  {
    key: 'vocational',
    title: 'Vokasi (PKL, UKK, Tracer Alumni)',
    desc: 'Progres PKL, sertifikasi, dan serapan lulusan (khusus SMK).',
    shows: 'Tracer tampil jika responden minimal 10; tidak ada angka perkiraan.',
  },
  {
    key: 'ketarunaan',
    title: 'Ringkasan Ketarunaan',
    desc: 'Jumlah taruna, rata-rata nilai, sebaran predikat, dan rata-rata 4 pilar.',
    shows: 'Tampil jika minimal 10 siswa dinilai; tanpa nama taruna.',
    pagePath: '/program/ketarunaan',
  },
  {
    key: 'kaih',
    title: 'Program KAIH (7 Kebiasaan)',
    desc: 'Halaman statistik 7 Kebiasaan Anak Indonesia Hebat, tren mingguan & predikat.',
    shows: 'Tampil jika minimal 10 siswa berpartisipasi; tanpa identitas siswa.',
    pagePath: '/program/kaih',
  },
  {
    key: 'ekologi',
    title: 'Program Ekologi & Adiwiyata',
    desc: 'Halaman statistik zona aktif, skor inspeksi, bank sampah (kg), tanaman & aksi PRLH.',
    shows: 'Seluruh angka agregat tanpa nama kelas/siswa.',
    pagePath: '/program/ekologi',
  },
  {
    key: 'eskul',
    title: 'Ekstrakurikuler (Global & Per Ekskul)',
    desc: 'Halaman statistik global ekskul sekaligus halaman statistik spesifik untuk masing-masing ekskul.',
    shows: 'Jumlah anggota, pertemuan, program kerja & predikat tanpa daftar nama anggota.',
    pagePath: '/program/eskul',
  },
];

const EMPTY: PublicInsightToggles = {
  attendance: false,
  academic: false,
  achievements: false,
  vocational: false,
  ketarunaan: false,
  kaih: false,
  ekologi: false,
  eskul: false,
};

interface WebSekolahInsightSettingsProps {
  tenantSlug: string;
}

export const WebSekolahInsightSettings: React.FC<WebSekolahInsightSettingsProps> = ({ tenantSlug }) => {
  const [toggles, setToggles] = useState<PublicInsightToggles>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    publicPortalApi
      .getInsightToggles()
      .then((res) => {
        if (!cancelled && res.success) setToggles({ ...EMPTY, ...res.data });
      })
      .catch(() => {
        if (!cancelled) toast.error('Gagal memuat pengaturan Sekolah dalam Angka');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = useCallback((key: PublicInsightBlockKey) => {
    setToggles((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const res = await publicPortalApi.saveInsightToggles(toggles);
      if (res.success) {
        setToggles({ ...EMPTY, ...res.data });
        toast.success(res.message || 'Pengaturan disimpan');
      }
    } catch {
      toast.error('Gagal menyimpan pengaturan');
    } finally {
      setSaving(false);
    }
  }, [toggles]);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    );
  }

  const activeCount = Object.values(toggles).filter(Boolean).length;

  return (
    <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900">Sekolah dalam Angka (Transparansi Publik)</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            Pilih data agregat yang boleh tampil di web sekolah. Semua blok <strong>mati secara default</strong>.
            Data dihitung otomatis dan diperbarui tiap jam.
          </p>
        </div>
        <a
          href={`/portal/${tenantSlug}#angka`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:underline shrink-0"
        >
          Lihat di web sekolah <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      <div className="flex items-start gap-2 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
        <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          Yang <strong>tidak pernah</strong> dipublikasikan: nama siswa/guru, daftar peringatan dini (EWS), skor
          risiko, data BK dan pelanggaran, peringkat kelas, serta mapel/hari rawan.
        </span>
      </div>

      <div className="space-y-2.5">
        {BLOCKS?.map((b) => {
          const on = toggles[b.key];
          return (
            <div
              key={b.key}
              className={cn(
                'flex items-center justify-between gap-4 p-4 rounded-2xl border transition-colors',
                on ? 'bg-blue-50/60 border-blue-200' : 'bg-slate-50 border-slate-200'
              )}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-slate-900">{b.title}</p>
                  {b.pagePath && (
                    <a
                      href={`/portal/${tenantSlug}${b.pagePath}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                    >
                      Buka Halaman <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-0.5">{b.desc}</p>
                <p className="text-[11px] text-slate-500 mt-1">{b.shows}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`Tampilkan ${b.title} di web sekolah`}
                onClick={() => handleToggle(b.key)}
                className={cn(
                  'w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer',
                  on ? 'bg-blue-600' : 'bg-slate-300'
                )}
              >
                <span
                  className={cn(
                    'block w-5 h-5 rounded-full bg-white shadow-xs transition-transform',
                    on ? 'translate-x-6' : 'translate-x-0'
                  )}
                />
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <span className="text-xs font-semibold text-slate-500">{activeCount} dari {BLOCKS.length} blok aktif</span>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Simpan Pengaturan
        </button>
      </div>
    </div>
  );
};

export default WebSekolahInsightSettings;
