import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  MapPin,
  Trophy,
  Calendar,
  ShieldCheck,
  Briefcase,
  Sparkles,
  Users,
  MessageCircle,
  ChevronRight,
  Award,
} from 'lucide-react';
import type { PublicJurusanDetail } from '@/api/public-portal.api';
import { resolveProfilePhotoUrl, cn } from '@/lib/utils';
import { buildPublicPortalPath } from '@/utils/publicPortalUrl';

export interface JurusanEcosystemBlocksProps {
  tenantSlug: string;
  jurusanNama: string;
  dudiPkl?: PublicJurusanDetail['dudi_pkl'];
  prestasi?: PublicJurusanDetail['prestasi'];
  ukk?: PublicJurusanDetail['ukk'];
  tefa?: PublicJurusanDetail['tefa'];
  eskulBinaan?: PublicJurusanDetail['eskul_binaan'];
}

function normalizeWaNumber(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

/**
 * Komponen Reusable Blok Ekosistem Jurusan:
 * 1. Mitra Industri (DUDI) & Sebaran PKL
 * 2. Sertifikasi Kompetensi & Ringkasan UKK
 * 3. Prestasi Siswa Jurusan
 * 4. Teaching Factory (TEFA) & Layanan Jasa
 * 5. Ekstrakurikuler Binaan Jurusan (tersambung ke halaman detail ekskul publik)
 *
 * Setiap blok hanya tampil apabila data riil tersedia (zero empty noise).
 */
export const JurusanEcosystemBlocks: React.FC<JurusanEcosystemBlocksProps> = React.memo(
  ({ tenantSlug, jurusanNama, dudiPkl, prestasi = [], ukk, tefa, eskulBinaan = [] }) => {
    const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({});
    const [showAllDudi, setShowAllDudi] = useState(false);

    const hasDudi = Boolean(dudiPkl && (dudiPkl.mitra_list.length > 0 || dudiPkl.total_siswa_pkl_aktif > 0));
    const hasUkk = Boolean(ukk && ukk.total_peserta > 0);
    const hasPrestasi = prestasi.length > 0;
    const hasTefa = Boolean(tefa && tefa.projects.length > 0);
    const hasEskul = eskulBinaan.length > 0;

    if (!hasDudi && !hasUkk && !hasPrestasi && !hasTefa && !hasEskul) {
      return null;
    }

    const visibleDudi = showAllDudi ? dudiPkl?.mitra_list || [] : (dudiPkl?.mitra_list || []).slice(0, 6);
    const waDigits = normalizeWaNumber(tefa?.whatsapp);

    return (
      <div className="space-y-6 sm:space-y-8">
        {/* A. Mitra Industri (DUDI) & Sebaran PKL + Sertifikasi Kompetensi UKK */}
        {(hasDudi || hasUkk) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {hasDudi && dudiPkl && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-4',
                  hasUkk ? 'lg:col-span-7' : 'lg:col-span-12'
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-600">
                      <Briefcase className="w-3.5 h-3.5" />
                      Kemitraan Dunia Kerja (DUDIKA)
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                      Mitra Industri &amp; Sebaran PKL {jurusanNama}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-1 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-[11px] font-bold">
                      {dudiPkl.total_mitra} Mitra Aktif
                    </span>
                    {dudiPkl.total_siswa_pkl_aktif > 0 && (
                      <span className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                        {dudiPkl.total_siswa_pkl_aktif} PKL Aktif
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {visibleDudi.map((m) => {
                    const logoUrl = m.logo_url && !brokenLogos[m.id] ? resolveProfilePhotoUrl(m.logo_url) : '';
                    return (
                      <div
                        key={m.id}
                        className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 flex items-start gap-3"
                      >
                        {logoUrl ? (
                          <img
                            src={logoUrl}
                            alt={m.nama}
                            loading="lazy"
                            decoding="async"
                            onError={() => setBrokenLogos((prev) => ({ ...prev, [m.id]: true }))}
                            className="w-10 h-10 rounded-xl bg-white object-contain p-1 border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                            <Building2 className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <h4 className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {m.nama}
                          </h4>
                          {m.bidang && (
                            <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 truncate">
                              {m.bidang}
                            </p>
                          )}
                          {m.alamat && (
                            <p className="text-[10px] text-slate-500 flex items-start gap-1 line-clamp-1">
                              <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-slate-400" />
                              <span className="truncate">{m.alamat}</span>
                            </p>
                          )}
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            {m.siswa_aktif > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-100/80 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                {m.siswa_aktif} PKL aktif
                              </span>
                            )}
                            {m.siswa_selesai > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold">
                                {m.siswa_selesai} selesai
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {dudiPkl.mitra_list.length > 6 && (
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAllDudi((prev) => !prev)}
                      className="min-h-[36px] px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                    >
                      {showAllDudi
                        ? 'Tampilkan Lebih Sedikit'
                        : `Lihat Semua ${dudiPkl.mitra_list.length} Mitra Industri`}
                    </button>
                  </div>
                )}
              </div>
            )}

            {hasUkk && ukk && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 flex flex-col justify-between gap-4',
                  hasDudi ? 'lg:col-span-5' : 'lg:col-span-12'
                )}
              >
                <div className="space-y-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Sertifikasi Kompetensi (UKK)
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                      Capaian Uji Kompetensi Keahlian
                    </h3>
                  </div>

                  <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-950/30 dark:to-teal-950/20 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-3xl font-black text-emerald-700 dark:text-emerald-300 leading-none">
                        {ukk.kompeten_pct}%
                      </div>
                      <div className="text-xs font-bold text-emerald-800 dark:text-emerald-200 mt-1">
                        Tingkat Kelulusan Kompeten
                      </div>
                      <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400 mt-0.5">
                        {ukk.kompeten_count} dari {ukk.total_peserta} peserta bersertifikat
                      </div>
                    </div>
                    <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <Award className="w-6 h-6" />
                    </div>
                  </div>

                  {ukk.sangat_kompeten_count > 0 && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Predikat Sangat Kompeten
                      </span>
                      <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                        {ukk.sangat_kompeten_count} Siswa
                      </span>
                    </div>
                  )}

                  {ukk.mitra_penguji.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Lembaga / Mitra Penguji Eksternal
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ukk.mitra_penguji.map((mp) => (
                          <span
                            key={mp}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {mp}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <p className="text-[10px] text-slate-400">
                  Data agregat resmi sertifikasi keahlian (tanpa menampilkan nilai individu).
                </p>
              </div>
            )}
          </section>
        )}

        {/* B. Prestasi Siswa Jurusan */}
        {hasPrestasi && (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-600">
                <Trophy className="w-3.5 h-3.5" />
                Etalase Kejuaraan &amp; LKS
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                Prestasi Peserta Didik {jurusanNama} ({prestasi.length})
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {prestasi.map((p) => (
                <div
                  key={p.id}
                  className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/60 to-white dark:from-amber-950/20 dark:to-slate-900 border border-amber-200/70 dark:border-amber-800/50 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold uppercase">
                        {p.kategori}
                      </span>
                      {p.tanggal && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                          <Calendar className="w-3 h-3" />
                          {new Date(p.tanggal).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      )}
                    </div>
                    <h4 className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                      {p.nama_prestasi}
                    </h4>
                    {p.keterangan && (
                      <p className="text-[11px] text-slate-500 line-clamp-2">{p.keterangan}</p>
                    )}
                  </div>
                  <div className="pt-2 border-t border-amber-100 dark:border-amber-900/40 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-800 dark:text-slate-200 truncate">{p.nama_siswa}</span>
                    {p.nama_kelas && (
                      <span className="text-slate-400 font-semibold shrink-0">{p.nama_kelas}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* C. Teaching Factory (TEFA) & Ekstrakurikuler Binaan Jurusan */}
        {(hasTefa || hasEskul) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {hasTefa && tefa && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-4',
                  hasEskul ? 'lg:col-span-7' : 'lg:col-span-12'
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                      <Sparkles className="w-3.5 h-3.5" />
                      Unit Produksi &amp; Teaching Factory
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                      Proyek &amp; Layanan TEFA {jurusanNama}
                    </h3>
                  </div>

                  {waDigits && (
                    <a
                      href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                        `Halo, saya tertarik dengan layanan Teaching Factory (TEFA) jurusan ${jurusanNama}.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition w-fit"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Hubungi TEFA
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {tefa.projects.map((proj) => (
                    <div
                      key={proj.id}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold uppercase">
                          {proj.status_proyek}
                        </span>
                        {proj.mitra_nama && (
                          <span className="text-[10px] font-semibold text-slate-500 truncate">
                            {proj.mitra_nama}
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {proj.nama_proyek}
                      </h4>
                      {proj.deskripsi && (
                        <p className="text-[11px] text-slate-500 line-clamp-2">{proj.deskripsi}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {hasEskul && (
              <div
                className={cn(
                  'rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-4',
                  hasTefa ? 'lg:col-span-5' : 'lg:col-span-12'
                )}
              >
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-violet-600">
                    <Users className="w-3.5 h-3.5" />
                    Pengembangan Bakat Kejuruan
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    Ekstrakurikuler Binaan Jurusan
                  </h3>
                </div>

                <div className="space-y-2.5">
                  {eskulBinaan.map((ek) => (
                    <Link
                      key={ek.id}
                      to={buildPublicPortalPath(tenantSlug, `/eskul/${encodeURIComponent(ek.slug)}`)}
                      className="group flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 hover:border-violet-400 hover:bg-violet-50/40 dark:hover:bg-violet-950/20 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white group-hover:text-violet-700 dark:group-hover:text-violet-300 truncate">
                          {ek.nama}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {ek.total_anggota} anggota aktif
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-violet-600 shrink-0 group-hover:translate-x-0.5 transition-transform">
                        Profil Ekskul <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    );
  }
);

JurusanEcosystemBlocks.displayName = 'JurusanEcosystemBlocks';
