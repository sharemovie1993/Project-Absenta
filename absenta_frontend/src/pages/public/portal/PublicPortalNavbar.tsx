import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GraduationCap,
  Award,
  BookOpen,
  Users,
  Building2,
  Briefcase,
  Newspaper,
  ShieldCheck,
  Menu,
  X,
  ExternalLink,
  Calendar,
  BookUser,
  Sparkles,
  HeartHandshake,
  FolderOpen,
  Network,
  FileSearch,
  BarChart3,
  ChevronDown,
  MapPin,
  Trophy,
  Compass,
  Clock,
  FileText,
  Wrench,
  Megaphone,
} from 'lucide-react';
import {
  PublicArticleSummary,
  PublicFacility,
  PublicProgram,
  PublicSchoolInsight,
  PublicSchoolProfile,
} from '../../../api/public-portal.api';
import { resolveProfilePhotoUrl } from '../../../lib/utils';

interface PublicPortalNavbarProps {
  profile: PublicSchoolProfile;
  onOpenVerifyModal: () => void;
  onOpenGraduationModal: () => void;
  onOpenGuestBookModal: () => void;
  onOpenAspirasiModal: () => void;
  onOpenTicketTrackerModal: () => void;
  activeSection: string;
  onNavigate: (sectionId: string) => void;
  /** Tampilkan menu "Sekolah dalam Angka" hanya bila sekolah menyalakan blok insight. */
  hasInsight?: boolean;
  articles?: PublicArticleSummary[];
  programs?: PublicProgram[];
  facilities?: PublicFacility[];
  insight?: PublicSchoolInsight | null;
  tenantSlug?: string;
  onSelectArticle?: (articleSlug: string) => void;
}

interface NavDropdownItem {
  id: string;
  label: string;
  description?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
}

interface TopNavItem {
  id: string;
  label: string;
  primarySection?: string;
  children?: NavDropdownItem[];
}

function formatIndonesianClock(date: Date): string {
  const dayDate = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);

  const time = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  return `${dayDate} ${time}`;
}

export const PublicPortalNavbar: React.FC<PublicPortalNavbarProps> = ({
  profile,
  onOpenVerifyModal,
  onOpenGraduationModal,
  onOpenGuestBookModal,
  onOpenAspirasiModal,
  onOpenTicketTrackerModal,
  activeSection,
  onNavigate,
  hasInsight = false,
  articles = [],
  programs = [],
  facilities = [],
  insight = null,
  tenantSlug,
  onSelectArticle,
}) => {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [mobileExpandedId, setMobileExpandedId] = useState<string | null>(null);
  const [tickerIndex, setTickerIndex] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const navRef = useRef<HTMLDivElement>(null);

  const isSmk = profile.jenjang === 'SMK';
  const themeColor = profile.web_config?.theme_color || '#2563EB';
  const locationSubtitle =
    [profile.kota, profile.provinsi].filter(Boolean).join(' ') ||
    `${profile.kurikulum || 'Kurikulum Merdeka'} • ${profile.jenjang}`;

  // Live clock setiap detik
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // News Update ticker items (dinamis dari articles + fallback pengumuman PPDB/profil)
  const tickerItems = useMemo(() => {
    if (articles.length > 0) {
      return articles.slice(0, 6).map((art) => ({
        id: art.id,
        title: art.judul,
        slug: art.slug,
        category: art.kategori,
      }));
    }
    const fallbacks: Array<{ id: string; title: string; slug?: string; category?: string }> = [];
    if (profile.web_config?.ppdb_active && profile.web_config?.ppdb_announcement) {
      fallbacks.push({
        id: 'ppdb',
        title: profile.web_config.ppdb_announcement,
        category: 'PPDB',
      });
    }
    fallbacks.push({
      id: 'official',
      title: `Portal Resmi ${profile.nama}${profile.npsn ? ` • NPSN: ${profile.npsn}` : ''}${
        profile.akreditasi ? ` • Akreditasi ${profile.akreditasi}` : ''
      }`,
      category: 'INFO',
    });
    return fallbacks;
  }, [articles, profile]);

  useEffect(() => {
    if (tickerItems.length <= 1) return;
    const timer = window.setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % tickerItems.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [tickerItems.length]);

  // Tutup dropdown saat klik di luar navbar
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenDropdownId(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleNavigateSection = (sectionId: string) => {
    onNavigate(sectionId);
    setOpenDropdownId(null);
    setMobileMenuOpen(false);
  };

  const handleAction = (fn: () => void) => {
    setOpenDropdownId(null);
    setMobileMenuOpen(false);
    fn();
  };

  const navItems: TopNavItem[] = useMemo(() => {
    const insightLinks: NavDropdownItem[] = [];
    if (tenantSlug && insight?.enabled?.ketarunaan) {
      insightLinks.push({
        id: 'ketarunaan',
        label: 'Ketarunaan & Kedisiplinan',
        description: 'Statistik pembinaan karakter siswa',
        icon: ShieldCheck,
        onClick: () => handleAction(() => navigate(`/portal/${tenantSlug}/program/ketarunaan`)),
      });
    }
    if (tenantSlug && insight?.enabled?.kaih) {
      insightLinks.push({
        id: 'kaih',
        label: '7 Kebiasaan Anak Indonesia Hebat',
        description: 'Capaian pembiasaan harian (KAIH)',
        icon: Sparkles,
        onClick: () => handleAction(() => navigate(`/portal/${tenantSlug}/program/kaih`)),
      });
    }
    if (tenantSlug && insight?.enabled?.ekologi) {
      insightLinks.push({
        id: 'ekologi',
        label: 'Gerakan Ekologi & Adiwiyata',
        description: 'Aksi lingkungan hidup sekolah',
        icon: Compass,
        onClick: () => handleAction(() => navigate(`/portal/${tenantSlug}/program/ekologi`)),
      });
    }

    const items: TopNavItem[] = [
      {
        id: 'beranda',
        label: 'BERANDA',
        primarySection: 'beranda',
      },
      {
        id: 'berita',
        label: 'BERITA',
        primarySection: 'berita',
      },
      {
        id: 'profil',
        label: 'PROFIL',
        primarySection: 'profil',
        children: [
          {
            id: 'sambutan-visi',
            label: 'Sambutan, Visi & Misi',
            description: profile.kepala_sekolah
              ? `Kepala Sekolah: ${profile.kepala_sekolah}`
              : 'Profil pimpinan & arah kebijakan',
            icon: BookOpen,
            onClick: () => handleNavigateSection('profil'),
          },
          {
            id: 'struktur-org',
            label: 'Struktur Organisasi & Ekosistem',
            description: 'Bagan manajemen & unit layanan',
            icon: Network,
            onClick: () => handleNavigateSection('ekosistem'),
          },
          ...(hasInsight
            ? [
                {
                  id: 'sekolah-angka',
                  label: 'Sekolah dalam Angka',
                  description: `${profile.stats?.total_siswa ?? 0} Siswa • ${profile.stats?.total_guru ?? 0} GTK`,
                  icon: BarChart3,
                  onClick: () => handleNavigateSection('angka'),
                },
              ]
            : []),
        ],
      },
      {
        id: 'kurikulum',
        label: 'KURIKULUM',
        primarySection: 'kurikulum',
        children: [
          {
            id: 'kompetensi',
            label: isSmk ? 'Kompetensi Keahlian' : 'Program Akademik',
            description:
              programs.length > 0
                ? programs.slice(0, 3).map((p) => p.singkatan || p.nama).join(', ')
                : 'Daftar jurusan & program studi',
            badge: programs.length > 0 ? `${programs.length}` : undefined,
            icon: Award,
            onClick: () => handleNavigateSection('program'),
          },
          {
            id: 'kurikulum-p5',
            label: 'Struktur Kurikulum & P5',
            description: profile.kurikulum || 'Kurikulum Merdeka & projek P5',
            icon: Sparkles,
            onClick: () => handleNavigateSection('kurikulum'),
          },
          {
            id: 'jadwal-kelas',
            label: 'Jadwal Pelajaran Kelas',
            description: 'Cek jadwal KBM per kelas secara real-time',
            icon: Clock,
            onClick: () => handleNavigateSection('ppid'),
          },
          {
            id: 'kalender-akademik',
            label: 'Kalender Akademik',
            description: 'Agenda semester, ujian & libur sekolah',
            icon: Calendar,
            onClick: () => handleNavigateSection('kalender'),
          },
        ],
      },
      {
        id: 'kesiswaan',
        label: 'KESISWAAN',
        primarySection: 'kalender',
        children: [
          {
            id: 'ekskul',
            label: 'Ekstrakurikuler',
            description: 'Pengembangan bakat, minat & prestasi',
            icon: GraduationCap,
            onClick: () =>
              tenantSlug && insight?.enabled?.eskul
                ? handleAction(() => navigate(`/portal/${tenantSlug}/program/eskul`))
                : handleNavigateSection('kalender'),
          },
          {
            id: 'prestasi',
            label: 'Prestasi Siswa & Sekolah',
            description: 'Rekam jejak kejuaraan akademik & non-akademik',
            icon: Trophy,
            onClick: () => handleNavigateSection('berita'),
          },
          ...insightLinks,
        ],
      },
      {
        id: 'hubinmas',
        label: 'HUBINMAS',
        primarySection: 'berita',
        children: [
          {
            id: 'berita-terbaru',
            label: 'Berita & Pengumuman',
            description:
              articles.length > 0
                ? `${articles.length} publikasi terbaru sekolah`
                : 'Kabar kegiatan & informasi resmi',
            badge: articles.length > 0 ? `${articles.length}` : undefined,
            icon: Newspaper,
            onClick: () => handleNavigateSection('berita'),
          },
          ...(isSmk
            ? [
                {
                  id: 'mitra-industri',
                  label: 'Mitra Industri & PKL',
                  description: `${profile.stats?.total_mitra_industri ?? 0} mitra DU/DI terhubung`,
                  icon: Briefcase,
                  onClick: () => handleNavigateSection('bkk'),
                },
              ]
            : []),
          {
            id: 'ekosistem-koperasi',
            label: 'Koperasi & E-Library OER',
            description: 'Layanan warga sekolah & sumber belajar',
            icon: Network,
            onClick: () => handleNavigateSection('ekosistem'),
          },
        ],
      },
      {
        id: 'sarpras',
        label: 'SARPRAS',
        primarySection: 'fasilitas',
        children: [
          {
            id: 'fasilitas-sekolah',
            label: 'Fasilitas & Ruang Praktik',
            description:
              facilities.length > 0
                ? `${facilities.length} fasilitas terdata di portal`
                : 'Laboratorium, bengkel, ruang kelas & penunjang',
            badge: facilities.length > 0 ? `${facilities.length}` : undefined,
            icon: Building2,
            onClick: () => handleNavigateSection('fasilitas'),
          },
          {
            id: 'denah-spasial',
            label: 'Denah Spasial Kampus',
            description: 'Peta lokasi gedung & ruangan sekolah',
            icon: MapPin,
            onClick: () => handleNavigateSection('denah-spasial'),
          },
        ],
      },
      {
        id: 'tata-usaha',
        label: 'TATA USAHA',
        primarySection: 'guru',
        children: [
          {
            id: 'direktori-gtk',
            label: 'Direktori Guru & Staf',
            description: `${profile.stats?.total_guru ?? 0} pendidik & tenaga kependidikan`,
            icon: Users,
            onClick: () => handleNavigateSection('guru'),
          },
          {
            id: 'dokumen-ppid',
            label: 'Dokumen Publik (PPID)',
            description: 'SK, regulasi, brosur & unduhan resmi',
            icon: FolderOpen,
            onClick: () => handleNavigateSection('ppid'),
          },
          {
            id: 'buku-tamu-ptsp',
            label: 'Buku Tamu & PTSP Online',
            description: 'Registrasi kunjungan & permohonan surat',
            icon: BookUser,
            onClick: () => handleAction(onOpenGuestBookModal),
          },
        ],
      },
    ];

    if (isSmk) {
      items.push({
        id: 'bkk',
        label: 'BKK',
        primarySection: 'bkk',
        children: [
          {
            id: 'lowongan-kerja',
            label: 'Info Lowongan Kerja (BKK)',
            description: 'Rekrutmen mitra industri & bursa kerja',
            icon: Briefcase,
            onClick: () => handleNavigateSection('bkk'),
          },
          {
            id: 'tefa',
            label: 'Teaching Factory (TEFA)',
            description: 'Produk & layanan unit produksi kejuruan',
            icon: Wrench,
            onClick: () => handleNavigateSection('bkk'),
          },
          {
            id: 'tracer-study',
            label: 'Tracer Study Alumni (BMW)',
            description: 'Pemetaan lulusan Bekerja, Melanjutkan, Wirausaha',
            icon: FileText,
            onClick: () => handleNavigateSection('bkk'),
          },
        ],
      });
    }

    items.push({
      id: 'fitur',
      label: 'FITUR',
      children: [
        ...(profile.web_config?.graduation_announce_active !== false
          ? [
              {
                id: 'cek-kelulusan',
                label: 'Cek Kelulusan Online',
                description: 'Pengumuman kelulusan siswa tingkat akhir',
                icon: GraduationCap,
                onClick: () => handleAction(onOpenGraduationModal),
              },
            ]
          : []),
        {
          id: 'verifikasi-skl',
          label: 'Verifikasi Ijazah / SKL',
          description: 'Validasi keaslian dokumen digital sekolah',
          icon: ShieldCheck,
          onClick: () => handleAction(onOpenVerifyModal),
        },
        {
          id: 'lacak-tiket',
          label: 'Lacak Tiket Layanan',
          description: 'Pantau progres permohonan PTSP & aspirasi',
          icon: FileSearch,
          onClick: () => handleAction(onOpenTicketTrackerModal),
        },
        {
          id: 'kotak-aspirasi',
          label: 'Kotak Aspirasi & SRA',
          description: 'Sampaikan saran atau pengaduan sekolah ramah anak',
          icon: HeartHandshake,
          onClick: () => handleAction(onOpenAspirasiModal),
        },
        ...(profile.web_config?.ppdb_active
          ? [
              {
                id: 'ppdb-online',
                label: 'PPDB Online',
                description: 'Pendaftaran peserta didik baru',
                icon: ExternalLink,
                onClick: () =>
                  handleAction(() => {
                    window.location.href = profile.web_config.ppdb_url || '#ppdb';
                  }),
              },
            ]
          : []),
        {
          id: 'login-portal',
          label: 'Login Sistem Absenta',
          description: 'Masuk untuk Guru, Siswa, Staf & Orang Tua',
          icon: ShieldCheck,
          onClick: () => handleAction(() => navigate('/login')),
        },
      ],
    });

    return items;
  }, [
    articles.length,
    facilities.length,
    hasInsight,
    insight,
    isSmk,
    navigate,
    onOpenAspirasiModal,
    onOpenGraduationModal,
    onOpenGuestBookModal,
    onOpenTicketTrackerModal,
    onOpenVerifyModal,
    profile,
    programs,
    tenantSlug,
  ]);

  const currentTicker = tickerItems[tickerIndex % tickerItems.length];

  return (
    <header
      ref={navRef}
      className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-sm transition-all duration-200"
    >
      {/* Top Info Bar: NEWS UPDATE + Live Clock */}
      <div className="bg-[#1e293b] text-white text-xs overflow-hidden">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-stretch justify-between">
          {/* Left: NEWS UPDATE Ticker */}
          <div className="flex items-center gap-2.5 px-4 sm:px-6 lg:px-8 py-2 min-w-0 flex-1">
            <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[11px] text-white shrink-0">
              <Megaphone className="w-3.5 h-3.5 text-lime-400" />
              NEWS UPDATE :
            </span>
            {currentTicker && (
              <button
                type="button"
                onClick={() => {
                  if (currentTicker.slug && onSelectArticle) {
                    onSelectArticle(currentTicker.slug);
                  } else {
                    handleNavigateSection('berita');
                  }
                }}
                className="text-left text-slate-200 hover:text-lime-300 transition-colors truncate font-medium"
                title={currentTicker.title}
              >
                {currentTicker.category ? `[${currentTicker.category}] ` : ''}
                {currentTicker.title}
              </button>
            )}
          </div>

          {/* Right: Slanted Green Date/Time Ribbon */}
          <div
            className="bg-[#6cb33f] text-white font-semibold px-4 sm:pl-8 sm:pr-6 py-2 flex items-center justify-center sm:justify-end shrink-0 text-[11px] tracking-wide"
            style={{
              clipPath: 'polygon(14px 0, 100% 0, 100% 100%, 0 100%)',
            }}
          >
            {formatIndonesianClock(now)}
          </div>
        </div>
      </div>

      {/* Main Nav Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
        {/* Brand Logo & Name */}
        <div
          onClick={() => handleNavigateSection('beranda')}
          className="flex items-center gap-3 cursor-pointer group shrink-0"
        >
          {profile.logo_url ? (
            <img
              src={resolveProfilePhotoUrl(profile.logo_url)}
              alt={profile.nama}
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-contain shadow-sm border border-slate-100 group-hover:scale-105 transition-transform"
            />
          ) : (
            <div
              style={{ backgroundColor: themeColor }}
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center text-white font-bold text-xl shadow-md group-hover:scale-105 transition-transform"
            >
              {profile.nama.charAt(0)}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-slate-900 group-hover:text-blue-700 transition-colors leading-tight line-clamp-1">
              {profile.nama}
            </h1>
            <p className="text-[11px] text-slate-500 font-medium flex items-center gap-1.5 line-clamp-1">
              <span>{locationSubtitle}</span>
              {profile.akreditasi && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="font-semibold text-emerald-700">Akreditasi {profile.akreditasi}</span>
                </>
              )}
            </p>
          </div>
        </div>

        {/* Desktop Navigation Links with Dropdowns */}
        <nav className="hidden xl:flex items-center gap-0.5">
          {navItems.map((item) => {
            const hasChildren = Boolean(item.children && item.children.length > 0);
            const isOpen = openDropdownId === item.id;
            const isActive =
              activeSection === item.primarySection ||
              (item.id === 'beranda' && activeSection === 'beranda');

            return (
              <div
                key={item.id}
                className="relative"
                onMouseEnter={() => hasChildren && setOpenDropdownId(item.id)}
                onMouseLeave={() => hasChildren && setOpenDropdownId(null)}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (item.primarySection) {
                      handleNavigateSection(item.primarySection);
                    } else if (hasChildren) {
                      setOpenDropdownId(isOpen ? null : item.id);
                    }
                  }}
                  className={`px-2.5 py-2 rounded-lg text-[11px] font-bold tracking-wider uppercase transition-all flex items-center gap-1 ${
                    isActive || isOpen
                      ? 'text-blue-700 bg-blue-50/90'
                      : 'text-slate-700 hover:text-blue-700 hover:bg-slate-100/70'
                  }`}
                >
                  <span>{item.label}</span>
                  {hasChildren && (
                    <ChevronDown
                      className={`w-3 h-3 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-blue-600' : 'text-slate-400'
                      }`}
                    />
                  )}
                </button>

                {/* Dropdown Panel */}
                {hasChildren && isOpen && (
                  <div
                    className={`absolute top-full pt-1.5 z-50 ${
                      item.id === 'fitur' || item.id === 'bkk' ? 'right-0' : 'left-0'
                    }`}
                  >
                    <div className="w-72 bg-white rounded-xl shadow-xl border border-slate-200/90 p-2 space-y-1 animate-in fade-in slide-in-from-top-1 duration-150">
                      {item.children!.map((sub) => {
                        const SubIcon = sub.icon;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={sub.onClick}
                            className="w-full text-left flex items-start gap-3 p-2.5 rounded-lg hover:bg-slate-50 transition-colors group/sub"
                          >
                            <div className="w-8 h-8 rounded-lg bg-slate-100 group-hover/sub:bg-blue-50 text-slate-600 group-hover/sub:text-blue-600 flex items-center justify-center shrink-0 transition-colors">
                              <SubIcon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-800 group-hover/sub:text-blue-700 truncate">
                                  {sub.label}
                                </span>
                                {sub.badge && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-blue-50 text-blue-700 shrink-0">
                                    {sub.badge}
                                  </span>
                                )}
                              </div>
                              {sub.description && (
                                <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                                  {sub.description}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Mobile Hamburger Toggle */}
        <div className="xl:hidden flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Toggle Navigation"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Accordion Dropdown Menu */}
      {mobileMenuOpen && (
        <div className="xl:hidden border-t border-slate-200 bg-white px-4 pt-3 pb-6 shadow-xl space-y-1 max-h-[75vh] overflow-y-auto">
          {navItems.map((item) => {
            const hasChildren = Boolean(item.children && item.children.length > 0);
            const isExpanded = mobileExpandedId === item.id;
            return (
              <div key={item.id} className="border-b border-slate-100 last:border-b-0 pb-1">
                <button
                  type="button"
                  onClick={() => {
                    if (hasChildren) {
                      setMobileExpandedId(isExpanded ? null : item.id);
                    } else if (item.primarySection) {
                      handleNavigateSection(item.primarySection);
                    }
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider text-slate-800 hover:bg-slate-50"
                >
                  <span>{item.label}</span>
                  {hasChildren && (
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        isExpanded ? 'rotate-180 text-blue-600' : ''
                      }`}
                    />
                  )}
                </button>
                {hasChildren && isExpanded && (
                  <div className="pl-3 pr-1 pb-2 space-y-1">
                    {item.children!.map((sub) => {
                      const SubIcon = sub.icon;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={sub.onClick}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <SubIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-medium flex-1 truncate">{sub.label}</span>
                          {sub.badge && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-blue-50 text-blue-700">
                              {sub.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </header>
  );
};
