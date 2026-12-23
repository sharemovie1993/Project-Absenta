import React, { useEffect, useState, lazy, Suspense } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Loader2, AlertCircle, Sparkles, Shield, Leaf, Users, ArrowRight, BarChart3 } from 'lucide-react';
import {
  publicPortalApi,
  PublicSchoolProfile,
  PublicProgram,
  PublicStaffMember,
  PublicAchievement,
  PublicHubinData,
  PublicFacility,
  PublicArticleSummary,
  PublicLivePulse,
  PublicCalendarAndEkskul,
  PublicCurriculumAndP5,
  PublicScheduleOverview,
  PublicPpidDocument,
  PublicWave4Ecosystem,
  PublicSchoolInsight,
} from '../../../api/public-portal.api';

import { PublicPortalNavbar } from './PublicPortalNavbar';
import { PublicPortalHero } from './PublicPortalHero';
import { PublicPortalLivePulse } from './PublicPortalLivePulse';
import { PublicPortalNewsSlider } from './PublicPortalNewsSlider';
import { PublicPortalHeadmaster } from './PublicPortalHeadmaster';
import { PublicPortalFooter } from './PublicPortalFooter';

// Section below-the-fold & modal interaktif dimuat lazy agar initial load cepat (Core Web Vitals).
const PublicPortalPrograms = lazy(() =>
  import('./PublicPortalPrograms').then((m) => ({ default: m.PublicPortalPrograms }))
);
const PublicPortalArticles = lazy(() =>
  import('./PublicPortalArticles').then((m) => ({ default: m.PublicPortalArticles }))
);
const PublicPortalStaff = lazy(() =>
  import('./PublicPortalStaff').then((m) => ({ default: m.PublicPortalStaff }))
);
const PublicPortalFacilities = lazy(() =>
  import('./PublicPortalFacilities').then((m) => ({ default: m.PublicPortalFacilities }))
);
const PublicPortalVerifyModal = lazy(() =>
  import('./PublicPortalVerifyModal').then((m) => ({ default: m.PublicPortalVerifyModal }))
);
const PublicPortalGraduationModal = lazy(() =>
  import('./PublicPortalGraduationModal').then((m) => ({ default: m.PublicPortalGraduationModal }))
);
const PublicPortalGuestBookModal = lazy(() =>
  import('./PublicPortalGuestBookModal').then((m) => ({ default: m.PublicPortalGuestBookModal }))
);
const PublicPortalAspirasiModal = lazy(() =>
  import('./PublicPortalAspirasiModal').then((m) => ({ default: m.PublicPortalAspirasiModal }))
);
const PublicPortalTicketTrackerModal = lazy(() =>
  import('./PublicPortalTicketTrackerModal').then((m) => ({ default: m.PublicPortalTicketTrackerModal }))
);

// Section berat dimuat lazy agar halaman awal cepat (Core Web Vitals).
const PublicPortalCurriculumP5 = lazy(() =>
  import('./PublicPortalCurriculumP5').then((m) => ({ default: m.PublicPortalCurriculumP5 }))
);
const PublicPortalCalendarEkskul = lazy(() =>
  import('./PublicPortalCalendarEkskul').then((m) => ({ default: m.PublicPortalCalendarEkskul }))
);
const PublicPortalHubinBkk = lazy(() =>
  import('./PublicPortalHubinBkk').then((m) => ({ default: m.PublicPortalHubinBkk }))
);
const PublicPortalSchedulePpid = lazy(() =>
  import('./PublicPortalSchedulePpid').then((m) => ({ default: m.PublicPortalSchedulePpid }))
);
const PublicPortalEcosystemWave4 = lazy(() =>
  import('./PublicPortalEcosystemWave4').then((m) => ({ default: m.PublicPortalEcosystemWave4 }))
);
const PublicPortalInsight = lazy(() =>
  import('./PublicPortalInsight').then((m) => ({ default: m.PublicPortalInsight }))
);

/** Request pendukung tidak boleh menjatuhkan seluruh portal: gagal -> pakai nilai cadangan. */
async function safeFetch<T>(
  request: Promise<{ success: boolean; data: T }>,
  fallback: T
): Promise<{ success: boolean; data: T }> {
  try {
    return await request;
  } catch {
    return { success: false, data: fallback };
  }
}

export const PublicPortalPage: React.FC = () => {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const navigate = useNavigate();

  // Active Slug fallback (custom_domain -> explicit slug -> query -> subdomain)
  const queryParams = new URLSearchParams(window.location.search);
  const querySlug = queryParams.get('tenant') || queryParams.get('sekolah') || queryParams.get('slug');
  const cleanHost = window.location.hostname.toLowerCase().replace(/^www\./, '');
  const isIpHost = /^\d{1,3}(\.\d{1,3}){3}$/.test(cleanHost);
  const isLocalHost = cleanHost === 'localhost' || cleanHost === '127.0.0.1';

  const resolvedSlug =
    tenantSlug ||
    querySlug ||
    (!isLocalHost && !isIpHost && !cleanHost.endsWith('.absenta.id') && cleanHost !== 'absenta.id'
      ? cleanHost
      : null) ||
    (cleanHost.includes('smkn1pld') ? 'smkn1pld' : null) ||
    (cleanHost.endsWith('.absenta.id') ? cleanHost.split('.')[0] : 'smkn1pld') ||
    'smkn1pld';

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Aggregated Data State
  const [profile, setProfile] = useState<PublicSchoolProfile | null>(null);
  const [livePulse, setLivePulse] = useState<PublicLivePulse | null>(null);
  const [calendarEkskul, setCalendarEkskul] = useState<PublicCalendarAndEkskul | null>(null);
  const [curriculumP5, setCurriculumP5] = useState<PublicCurriculumAndP5 | null>(null);
  const [classSchedule, setClassSchedule] = useState<PublicScheduleOverview | null>(null);
  const [ppidDocs, setPpidDocs] = useState<PublicPpidDocument[]>([]);
  const [ecosystemWave4, setEcosystemWave4] = useState<PublicWave4Ecosystem | null>(null);
  const [programs, setPrograms] = useState<PublicProgram[]>([]);
  const [staff, setStaff] = useState<PublicStaffMember[]>([]);
  const [achievements, setAchievements] = useState<PublicAchievement[]>([]);
  const [hubin, setHubin] = useState<PublicHubinData>({ mitra: [], lowongan: [], tefa_projects: [] });
  const [facilities, setFacilities] = useState<PublicFacility[]>([]);
  const [articles, setArticles] = useState<PublicArticleSummary[]>([]);
  const [insight, setInsight] = useState<PublicSchoolInsight | null>(null);

  // Navigation & Modal State
  const [activeSection, setActiveSection] = useState('beranda');
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [graduationModalOpen, setGraduationModalOpen] = useState(false);
  const [guestBookModalOpen, setGuestBookModalOpen] = useState(false);
  const [aspirasiModalOpen, setAspirasiModalOpen] = useState(false);
  const [ticketTrackerModalOpen, setTicketTrackerModalOpen] = useState(false);

  useEffect(() => {
    if (!resolvedSlug) return;
    setLoading(true);
    setErrorMsg(null);

    Promise.all([
      publicPortalApi.getProfile(resolvedSlug),
      safeFetch(publicPortalApi.getLivePulse(resolvedSlug), null as PublicLivePulse | null),
      safeFetch(publicPortalApi.getCalendarAndEkskul(resolvedSlug), null as PublicCalendarAndEkskul | null),
      safeFetch(publicPortalApi.getCurriculumAndP5(resolvedSlug), null as PublicCurriculumAndP5 | null),
      safeFetch(publicPortalApi.getClassSchedule(resolvedSlug), null as PublicScheduleOverview | null),
      safeFetch(publicPortalApi.getPublicDocuments(resolvedSlug), [] as PublicPpidDocument[]),
      safeFetch(publicPortalApi.getEcosystem(resolvedSlug), null as PublicWave4Ecosystem | null),
      safeFetch(publicPortalApi.getPrograms(resolvedSlug), [] as PublicProgram[]),
      safeFetch(publicPortalApi.getStaff(resolvedSlug), [] as PublicStaffMember[]),
      safeFetch(publicPortalApi.getAchievements(resolvedSlug, 6), [] as PublicAchievement[]),
      safeFetch(publicPortalApi.getHubin(resolvedSlug), { mitra: [], lowongan: [], tefa_projects: [] } as PublicHubinData),
      safeFetch(publicPortalApi.getFacilities(resolvedSlug), [] as PublicFacility[]),
      safeFetch(publicPortalApi.getArticles(resolvedSlug, { limit: 6 }), [] as PublicArticleSummary[]),
    ])
      .then(([profRes, pulseRes, calRes, curRes, schRes, docRes, ecoRes, progRes, staffRes, achRes, hubinRes, facRes, artRes]) => {
        if (profRes.success && profRes.data) {
          setProfile(profRes.data);
          document.title = `${profRes.data.nama} - Portal Resmi Sekolah`;
        }
        if (pulseRes.success && pulseRes.data) setLivePulse(pulseRes.data);
        if (calRes.success && calRes.data) setCalendarEkskul(calRes.data);
        if (curRes.success && curRes.data) setCurriculumP5(curRes.data);
        if (schRes.success && schRes.data) setClassSchedule(schRes.data);
        if (docRes.success && docRes.data) setPpidDocs(docRes.data);
        if (ecoRes.success && ecoRes.data) setEcosystemWave4(ecoRes.data);
        if (progRes.success) setPrograms(progRes.data || []);
        if (staffRes.success) setStaff(staffRes.data || []);
        if (achRes.success) setAchievements(achRes.data || []);
        if (hubinRes.success) setHubin(hubinRes.data || { mitra: [], lowongan: [], tefa_projects: [] });
        if (facRes.success) setFacilities(facRes.data || []);
        if (artRes.success) setArticles(artRes.data || []);
      })
      .catch((err) => {
        console.error('Failed to load public portal data:', err);
        setErrorMsg(
          err?.response?.data?.message || 'Gagal memuat portal sekolah. Pastikan tautan atau domain benar.'
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, [resolvedSlug]);

  // "Sekolah dalam Angka" dimuat terpisah: tidak menahan render halaman & gagal diam-diam.
  useEffect(() => {
    if (!resolvedSlug) return;
    let cancelled = false;
    publicPortalApi
      .getInsight(resolvedSlug)
      .then((res) => {
        if (!cancelled && res.success && res.data) setInsight(res.data);
      })
      .catch(() => {
        if (!cancelled) setInsight(null);
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedSlug]);

  const hasInsight = Boolean(
    insight &&
      (insight.attendance ||
        insight.academic ||
        insight.achievements ||
        insight.vocational ||
        insight.ketarunaan ||
        insight.enabled?.kaih ||
        insight.enabled?.ekologi ||
        insight.enabled?.eskul)
  );

  const handleNavigate = (sectionId: string) => {
    setActiveSection(sectionId);
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSelectArticle = (articleSlug: string) => {
    navigate(`/portal/${resolvedSlug}/berita/${articleSlug}`);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center mx-auto">
            <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-wide">
              Menghubungkan ke Portal Sekolah...
            </h2>
            <p className="text-xs text-slate-400 mt-1">Mengambil data resmi terintegrasi Absenta</p>
          </div>
        </div>
      </div>
    );
  }

  if (errorMsg || !profile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 text-center space-y-4 border border-slate-200 shadow-xl">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Portal Tidak Ditemukan</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            {errorMsg || `Institusi dengan subdomain atau pengenal '${resolvedSlug}' belum terdaftar atau tidak aktif.`}
          </p>
          <button
            onClick={() => navigate('/')}
            className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors"
          >
            Kembali ke Beranda Utama
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-800 font-sans antialiased selection:bg-blue-600 selection:text-white">
      {/* 1. Header / Navbar */}
      <PublicPortalNavbar
        profile={profile}
        onOpenVerifyModal={() => setVerifyModalOpen(true)}
        onOpenGraduationModal={() => setGraduationModalOpen(true)}
        onOpenGuestBookModal={() => setGuestBookModalOpen(true)}
        onOpenAspirasiModal={() => setAspirasiModalOpen(true)}
        onOpenTicketTrackerModal={() => setTicketTrackerModalOpen(true)}
        activeSection={activeSection}
        onNavigate={handleNavigate}
        hasInsight={hasInsight}
        articles={articles}
        programs={programs}
        facilities={facilities}
        insight={insight}
        tenantSlug={resolvedSlug}
        onSelectArticle={handleSelectArticle}
      />

      {/* 2. Hero Section */}
      <PublicPortalHero
        profile={profile}
        onExploreClick={() => handleNavigate('profil')}
        onNewsClick={() => handleNavigate(articles.length > 0 ? 'berita-unggulan' : 'berita')}
        articlesCount={articles.length}
        onOpenVerifyModal={() => setVerifyModalOpen(true)}
        onOpenGraduationModal={() => setGraduationModalOpen(true)}
        onOpenGuestBookModal={() => setGuestBookModalOpen(true)}
      />

      {/* 3. Live Pulse Real-Time Transparency Strip */}
      <PublicPortalLivePulse pulse={livePulse} />

      {/* 3b. Sorotan Kartu Berita Auto-Slide ke Kiri & Bisa Diperluas */}
      <PublicPortalNewsSlider
        articles={articles}
        tenantSlug={resolvedSlug}
        schoolName={profile.nama}
        onSelectArticle={handleSelectArticle}
        onViewAllClick={() => handleNavigate('berita')}
      />

      {/* 3c. Akses Cepat Dashboard Program Unggulan & Statistik Publik (Ekskul, KAIH, Ketarunaan, Ekologi) */}
      <section className="bg-slate-50/80 border-y border-slate-200/70 py-8 sm:py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200/80 text-blue-700 text-[11px] font-bold mb-1.5">
                <BarChart3 className="w-3.5 h-3.5" />
                Transparansi &amp; Statistik Program Sekolah
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                Program Kesiswaan &amp; Pembinaan Karakter
              </h2>
            </div>
            <p className="text-xs text-slate-500 max-w-md">
              Pantau statistik keaktifan ekstrakurikuler, gerakan KAIH, ketarunaan, dan ekologi secara langsung.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              {
                title: 'Statistik Ekstrakurikuler',
                desc:
                  (calendarEkskul?.extracurriculars?.length || 0) > 0
                    ? `${calendarEkskul!.extracurriculars.length} unit ekskul aktif • Sebaran anggota & jurnal`
                    : 'Statistik global & per unit ekstrakurikuler sekolah',
                to: `/portal/${resolvedSlug}/program/eskul`,
                Icon: Users,
                badge: 'Live Statistik',
                accent: 'from-blue-600 to-indigo-600',
                softBg: 'bg-blue-50 text-blue-700 border-blue-200/80',
              },
              {
                title: 'Program KAIH',
                desc: '7 Kebiasaan Anak Indonesia Hebat & jurnal karakter harian',
                to: `/portal/${resolvedSlug}/program/kaih`,
                Icon: Sparkles,
                badge: 'Karakter',
                accent: 'from-amber-500 to-orange-600',
                softBg: 'bg-amber-50 text-amber-700 border-amber-200/80',
              },
              {
                title: 'Ketarunaan',
                desc: 'Pembinaan kedisiplinan, apel, & budaya positif taruna',
                to: `/portal/${resolvedSlug}/program/ketarunaan`,
                Icon: Shield,
                badge: 'Kedisiplinan',
                accent: 'from-slate-700 to-slate-900',
                softBg: 'bg-slate-100 text-slate-700 border-slate-200',
              },
              {
                title: 'Ekologi & Adiwiyata',
                desc: 'Gerakan sekolah hijau, bank sampah, & peduli lingkungan',
                to: `/portal/${resolvedSlug}/program/ekologi`,
                Icon: Leaf,
                badge: 'Adiwiyata',
                accent: 'from-emerald-600 to-teal-600',
                softBg: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
              },
            ].map((card) => {
              const IconComp = card.Icon;
              return (
                <Link
                  key={card.to}
                  to={card.to}
                  className="group relative rounded-2xl bg-white border border-slate-200/90 hover:border-blue-300 p-4 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`w-10 h-10 rounded-xl bg-gradient-to-br ${card.accent} text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform`}
                      >
                        <IconComp className="w-5 h-5" />
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${card.softBg}`}>
                        {card.badge}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-blue-700 transition-colors">
                        {card.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{card.desc}</p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-bold text-blue-600 group-hover:text-blue-700">
                    <span>Buka Dashboard Publik</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Headmaster Speech & Vision/Mission */}
      <PublicPortalHeadmaster profile={profile} />

      {/* 5. Programs / Jurusan */}
      {programs.length > 0 && (
        <Suspense fallback={null}>
          <PublicPortalPrograms programs={programs} profile={profile} />
        </Suspense>
      )}

      {/* 6. Etalase Projek P5 & Struktur Kurikulum KOSP */}
      <Suspense fallback={null}>
        <PublicPortalCurriculumP5 data={curriculumP5} />
      </Suspense>

      {/* 7. Kalender Akademik & Ekstrakurikuler */}
      <Suspense fallback={null}>
        <PublicPortalCalendarEkskul data={calendarEkskul} schoolName={profile.nama} />
      </Suspense>

      {/* 7b. Sekolah dalam Angka (agregat opt-in dari CMS, tanpa data pribadi) */}
      {hasInsight && (
        <Suspense fallback={null}>
          <PublicPortalInsight
            insight={insight}
            schoolName={profile.nama}
            tenantSlug={resolvedSlug}
            themeColor={profile.web_config?.theme_color}
          />
        </Suspense>
      )}

      {/* 8. Hubin, BKK, Tracer Study BMW, Sebaran PKL & TEFA (Khusus SMK) */}
      {profile.jenjang === 'SMK' && (
        <Suspense fallback={null}>
          <PublicPortalHubinBkk
            hubin={hubin}
            tefaWhatsapp={profile.web_config?.tefa_whatsapp}
            schoolName={profile.nama}
          />
        </Suspense>
      )}

      {/* 9. Portal Cek Jadwal Pelajaran Kelas & Pusat Unduhan Dokumen PPID */}
      <Suspense fallback={null}>
        <PublicPortalSchedulePpid
          initialSchedule={classSchedule}
          ppidDocs={ppidDocs}
          tenantSlug={resolvedSlug}
        />
      </Suspense>

      {/* 10. Ekosistem Gelombang 4: Struktur Organisasi, Denah Spasial, E-Library OER & Koperasi Sekolah */}
      <Suspense fallback={null}>
        <PublicPortalEcosystemWave4 data={ecosystemWave4} schoolName={profile.nama} />
      </Suspense>

      {/* 11. Articles & News */}
      <Suspense fallback={null}>
        <PublicPortalArticles
          articles={articles}
          achievements={achievements}
          tenantSlug={resolvedSlug}
          onSelectArticle={handleSelectArticle}
        />
      </Suspense>

      {/* 11. Staff & Teachers Directory */}
      {staff.length > 0 && (
        <Suspense fallback={null}>
          <PublicPortalStaff staff={staff} />
        </Suspense>
      )}

      {/* 12. Facilities Showcase */}
      {facilities.length > 0 && (
        <Suspense fallback={null}>
          <PublicPortalFacilities facilities={facilities} />
        </Suspense>
      )}

      {/* 13. Footer */}
      <PublicPortalFooter
        profile={profile}
        onOpenVerifyModal={() => setVerifyModalOpen(true)}
        onNavigate={handleNavigate}
      />

      {/* 14. Interactive Modals (Lazy-mounted on demand) */}
      {verifyModalOpen && (
        <Suspense fallback={null}>
          <PublicPortalVerifyModal
            isOpen={verifyModalOpen}
            onClose={() => setVerifyModalOpen(false)}
            tenantSlug={resolvedSlug}
          />
        </Suspense>
      )}

      {graduationModalOpen && (
        <Suspense fallback={null}>
          <PublicPortalGraduationModal
            isOpen={graduationModalOpen}
            onClose={() => setGraduationModalOpen(false)}
            tenantSlug={resolvedSlug}
            schoolName={profile.nama}
          />
        </Suspense>
      )}

      {guestBookModalOpen && (
        <Suspense fallback={null}>
          <PublicPortalGuestBookModal
            isOpen={guestBookModalOpen}
            onClose={() => setGuestBookModalOpen(false)}
            tenantSlug={resolvedSlug}
            schoolName={profile.nama}
          />
        </Suspense>
      )}

      {aspirasiModalOpen && (
        <Suspense fallback={null}>
          <PublicPortalAspirasiModal
            isOpen={aspirasiModalOpen}
            onClose={() => setAspirasiModalOpen(false)}
            tenantSlug={resolvedSlug}
            schoolName={profile.nama}
          />
        </Suspense>
      )}

      {ticketTrackerModalOpen && (
        <Suspense fallback={null}>
          <PublicPortalTicketTrackerModal
            isOpen={ticketTrackerModalOpen}
            onClose={() => setTicketTrackerModalOpen(false)}
            slug={resolvedSlug}
            schoolName={profile.nama}
          />
        </Suspense>
      )}
    </div>
  );
};
export default PublicPortalPage;
