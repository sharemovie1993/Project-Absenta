import React, { useEffect, useState, useCallback } from 'react';
import {
  Globe,
  Palette,
  UserCheck,
  Share2,
  Newspaper,
  Save,
  ExternalLink,
  Loader2,
  BarChart3,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAuthStore } from '../../store/authStore';
import { publicPortalApi, type PublicArticleSummary } from '../../api/public-portal.api';
import { WebSekolahBrandingTab } from '../../components/management/web-sekolah/WebSekolahBrandingTab';
import { WebSekolahSpeechTab } from '../../components/management/web-sekolah/WebSekolahSpeechTab';
import { WebSekolahPpdbSocialTab } from '../../components/management/web-sekolah/WebSekolahPpdbSocialTab';
import { WebSekolahArticlesTab } from '../../components/management/web-sekolah/WebSekolahArticlesTab';
import { WebSekolahInsightSettings } from '../../components/management/web-sekolah/WebSekolahInsightSettings';

type CmsTabId = 'THEME' | 'SPEECH' | 'PPDB_SOCIAL' | 'ARTICLES' | 'INSIGHT';

export const WebSekolahCmsPage: React.FC = () => {
  const { user } = useAuthStore();
  const tenantSlug = user?.tenant?.subdomain || 'smkn1pld';

  const [activeTab, setActiveTab] = useState<CmsTabId>('THEME');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Branding & Speech State
  const [themeColor, setThemeColor] = useState('#2563EB');
  const [heroTitle, setHeroTitle] = useState('');
  const [heroSubtitle, setHeroSubtitle] = useState('');
  const [heroImages, setHeroImages] = useState('');
  const [sambutanKepsek, setSambutanKepsek] = useState('');
  const [fotoKepsek, setFotoKepsek] = useState('');
  const [visi, setVisi] = useState('');
  const [misi, setMisi] = useState('');

  // PPDB, Graduation & Social State
  const [ppdbActive, setPpdbActive] = useState(false);
  const [ppdbUrl, setPpdbUrl] = useState('');
  const [ppdbAnnouncement, setPpdbAnnouncement] = useState('');
  const [graduationActive, setGraduationActive] = useState(true);
  const [graduationDate, setGraduationDate] = useState('');
  const [tefaWhatsapp, setTefaWhatsapp] = useState('6281214002500');
  const [instagram, setInstagram] = useState('');
  const [facebook, setFacebook] = useState('');
  const [youtube, setYoutube] = useState('');
  const [tiktok, setTiktok] = useState('');

  // Articles State
  const [articles, setArticles] = useState<PublicArticleSummary[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [profRes, artRes] = await Promise.all([
        publicPortalApi.getProfile(tenantSlug),
        publicPortalApi.getArticles(tenantSlug, { limit: 50 }),
      ]);

      if (profRes.success && profRes.data) {
        const cfg = profRes.data.web_config;
        setThemeColor(cfg.theme_color || '#2563EB');
        setHeroTitle(cfg.hero_title || '');
        setHeroSubtitle(cfg.hero_subtitle || '');
        setHeroImages((cfg.hero_images || []).join('\n'));
        setSambutanKepsek(cfg.sambutan_kepsek || '');
        setFotoKepsek(cfg.foto_kepsek || '');
        setVisi(cfg.visi || '');
        setMisi((cfg.misi || []).join('\n'));

        setPpdbActive(cfg.ppdb_active || false);
        setPpdbUrl(cfg.ppdb_url || '');
        setPpdbAnnouncement(cfg.ppdb_announcement || '');
        setGraduationActive(cfg.graduation_announce_active !== false);
        setGraduationDate(cfg.graduation_announce_date || '');
        setTefaWhatsapp(cfg.tefa_whatsapp || '6281214002500');

        const soc = cfg.social_links || {};
        setInstagram(soc.instagram || '');
        setFacebook(soc.facebook || '');
        setYoutube(soc.youtube || '');
        setTiktok(soc.tiktok || '');
      }

      if (artRes.success) {
        setArticles(artRes.data || []);
      }
    } catch {
      toast.error('Gagal memuat konfigurasi web');
    } finally {
      setLoading(false);
    }
  }, [tenantSlug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const heroImageList =
        heroImages
          .split('\n')
          ?.map((s) => s.trim())
          .filter(Boolean) || [];
      const misiList =
        misi
          .split('\n')
          ?.map((s) => s.trim())
          .filter(Boolean) || [];

      const payload = {
        web_theme_color: themeColor,
        web_hero_title: heroTitle,
        web_hero_subtitle: heroSubtitle,
        web_hero_images: heroImageList,
        web_sambutan_kepsek: sambutanKepsek,
        web_foto_kepsek: fotoKepsek,
        web_visi: visi,
        web_misi: misiList,
        web_ppdb_active: ppdbActive ? 'true' : 'false',
        web_ppdb_url: ppdbUrl,
        web_ppdb_announcement: ppdbAnnouncement,
        web_graduation_announce_active: graduationActive ? 'true' : 'false',
        web_graduation_announce_date: graduationDate,
        web_tefa_whatsapp: tefaWhatsapp,
        web_social_links: { instagram, facebook, youtube, tiktok },
      };

      await publicPortalApi.saveWebConfig(payload);
      toast.success('Pengaturan Web Sekolah berhasil disimpan & cache diperbarui!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengaturan';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 flex flex-col items-center justify-center space-y-3">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <p className="text-xs font-semibold text-slate-500">Memuat Manajemen Web Sekolah...</p>
      </div>
    );
  }

  const tabs: Array<{
    id: CmsTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'THEME', label: 'Branding & Tema Banner', icon: Palette },
    { id: 'SPEECH', label: 'Sambutan, Visi & Misi', icon: UserCheck },
    { id: 'PPDB_SOCIAL', label: 'PPDB & Media Sosial', icon: Share2 },
    { id: 'ARTICLES', label: `Warta & Berita (${articles.length})`, icon: Newspaper },
    { id: 'INSIGHT', label: 'Sekolah dalam Angka', icon: BarChart3 },
  ];

  const showConfigSaveButton =
    activeTab === 'THEME' || activeTab === 'SPEECH' || activeTab === 'PPDB_SOCIAL';

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-3xl p-6 sm:p-8 text-white flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-bold border border-blue-400/30">
            <Globe className="w-3.5 h-3.5" />
            <span>CMS Web Publik Sekolah</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            Manajemen Website &amp; Portal Publik
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
            Atur tampilan tema, sambutan kepala sekolah, transparansi Sekolah dalam Angka, dan publikasi
            warta resmi sekolah Anda.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <a
            href={`/portal/${tenantSlug}`}
            target="_blank"
            rel="noreferrer"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all border border-white/15 flex items-center gap-2"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Lihat Web Publik</span>
          </a>

          {showConfigSaveButton && (
            <button
              type="button"
              onClick={handleSaveConfig}
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition-all shadow-lg flex items-center gap-2 cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
        {tabs?.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'THEME' && (
        <WebSekolahBrandingTab
          themeColor={themeColor}
          setThemeColor={setThemeColor}
          heroTitle={heroTitle}
          setHeroTitle={setHeroTitle}
          heroSubtitle={heroSubtitle}
          setHeroSubtitle={setHeroSubtitle}
          heroImages={heroImages}
          setHeroImages={setHeroImages}
        />
      )}

      {activeTab === 'SPEECH' && (
        <WebSekolahSpeechTab
          fotoKepsek={fotoKepsek}
          setFotoKepsek={setFotoKepsek}
          sambutanKepsek={sambutanKepsek}
          setSambutanKepsek={setSambutanKepsek}
          visi={visi}
          setVisi={setVisi}
          misi={misi}
          setMisi={setMisi}
        />
      )}

      {activeTab === 'PPDB_SOCIAL' && (
        <WebSekolahPpdbSocialTab
          ppdbActive={ppdbActive}
          setPpdbActive={setPpdbActive}
          ppdbUrl={ppdbUrl}
          setPpdbUrl={setPpdbUrl}
          ppdbAnnouncement={ppdbAnnouncement}
          setPpdbAnnouncement={setPpdbAnnouncement}
          graduationActive={graduationActive}
          setGraduationActive={setGraduationActive}
          graduationDate={graduationDate}
          setGraduationDate={setGraduationDate}
          tefaWhatsapp={tefaWhatsapp}
          setTefaWhatsapp={setTefaWhatsapp}
          instagram={instagram}
          setInstagram={setInstagram}
          facebook={facebook}
          setFacebook={setFacebook}
          youtube={youtube}
          setYoutube={setYoutube}
          tiktok={tiktok}
          setTiktok={setTiktok}
        />
      )}

      {activeTab === 'ARTICLES' && (
        <WebSekolahArticlesTab
          tenantSlug={tenantSlug}
          articles={articles}
          onReload={loadData}
        />
      )}

      {activeTab === 'INSIGHT' && <WebSekolahInsightSettings tenantSlug={tenantSlug} />}
    </div>
  );
};

export default WebSekolahCmsPage;
