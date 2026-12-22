import { useAuth } from '../useAuth';
import { useJamKbmConfig } from '../useJamKbmConfig';
import { useState, useMemo, useCallback, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTahunPelajaranOptions } from '../useTahunPelajaranOptions';
import { useJurusanOptions } from '../useJurusanOptions';
import { hubinApi, type MitraIndustri } from '../../api/hubin.api';
import { sekolahApi } from '../../api/academic/sekolah.api';
import { kurikulumApi } from '../../api/kurikulum.api';
import { kospApi } from '../../api/kurikulum/kosp.api';
import { getStrukturTree } from '../../api/academic/strukturOrganisasi.api';
import { toast } from 'react-hot-toast';
import { getDefaultKospMasterPages, DEFAULT_KOSP_CHAPTER_LABELS } from '../../utils/kurikulum/kospTemplateMaster';
import { 
  buildKospStrukturTableHtml,
  buildKospKalenderPendidikanHtml,
  buildKospJamKbmHtml,
  buildKospDudiMitraHtml,
  buildKospCoverLogoHtml,
  buildKospSkTimTableHtml,
  buildKospP5TableHtml,
  buildKospEskulTableHtml,
  type TimPenyusunItem,
  type KospDudiItem,
  type KospDudiSourceMode,
} from '../../utils/kurikulum/kospDataHelper';
import { WordEditorPage, WordEditorConfig } from '../../components/common/WordEditorModal';
import type { KospMetaConfigData } from '../../components/kurikulum/kosp/KospMetaConfigModal';
import type { KospNarrativeData } from '../../components/kurikulum/kosp/KospNarrativeFormModal';
import type { Jurusan, StrukturKurikulum } from '../../types/academic';

function formatPlainTextToHtml(raw?: string, asList: boolean = false): string {
  if (!raw || !raw.trim()) return '';
  if (/<[a-z][\s\S]*>/i.test(raw)) return raw;
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  if (asList) {
    const items = lines
      .map((line) => line.replace(/^\d+[.)]\s*|^[-•*]\s*/, '').trim())
      .filter(Boolean)
      .map((line) => `<li style="margin-bottom:4px;">${line}</li>`)
      .join('');
    return `<ol style="padding-left:20px; margin:6px 0; font-size:11pt; line-height:1.6;">${items}</ol>`;
  }
  return lines
    .map(
      (line) =>
        `<p style="text-align:justify; font-size:11pt; line-height:1.6; margin:0 0 8px 0;">${line}</p>`
    )
    .join('');
}

export const useKospBuilderState = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { shiftJamPelajaran } = useJamKbmConfig();

  // ── 1. ALL REACT STATES AT THE VERY TOP (React Rules of Hooks Best Practice) ──
  const [selectedTahunId, setSelectedTahunId] = useState<string>('');
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [isMetaModalOpen, setIsMetaModalOpen] = useState<boolean>(false);

  // ── 2. HELPER HOOKS ──
  const {
    options: tahunOptions,
    rawList: tahunList,
    activeYear,
    isLoading: isLoadingTahun
  } = useTahunPelajaranOptions();

  const {
    options: jurusanOptions,
    rawList: jurusanList,
    isLoading: isLoadingJurusan
  } = useJurusanOptions();

  // ── 3. STATE SYNC EFFECT ──
  useEffect(() => {
    if (activeYear && !selectedTahunId) {
      setSelectedTahunId(activeYear.id);
    } else if (tahunList.length > 0 && !selectedTahunId) {
      setSelectedTahunId(tahunList[0].id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeYear?.id, tahunList.length]); // tanpa selectedTahunId agar tidak double-trigger

  // ── 4. TANSTACK QUERY DATA FETCHING ──
  const { data: dudiData, isLoading: isLoadingDudi } = useQuery({
    queryKey: ['hubin-dudi-options-kosp-list'],
    queryFn: async () => {
      try {
        const res = await hubinApi.getMitra({ limit: 200 });
        const list: MitraIndustri[] = Array.isArray(res.data) 
          ? res.data 
          : res.data?.list || res.data?.data || (Array.isArray(res) ? res : []);
        return list;
      } catch {
        return [];
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: sekolahRes } = useQuery({
    queryKey: ['sekolah-profile'],
    queryFn: () => sekolahApi.getProfile(),
    staleTime: 30 * 60 * 1000, // profil sekolah sangat jarang berubah
  });

  const { data: kospConfigRes, isLoading: isLoadingKospConfig } = useQuery({
    queryKey: ['kosp-config', selectedTahunId],
    queryFn: () => kospApi.getConfigByTahun(selectedTahunId),
    enabled: !!selectedTahunId,
    staleTime: 2 * 60 * 1000,
  });

  const { data: mappingRes, isLoading: isLoadingMapping } = useQuery({
    queryKey: ['kurikulum-struktur-all', selectedTahunId],
    queryFn: () => kurikulumApi.getStruktur({ tahun_pelajaran_id: selectedTahunId }),
    enabled: !!selectedTahunId,
    staleTime: 2 * 60 * 1000,
  });

  const { data: treeRes } = useQuery({
    queryKey: ['struktur-organisasi-tree-kosp'],
    queryFn: () => getStrukturTree(),
    staleTime: 30 * 60 * 1000, // struktur org jarang berubah
  });

  const { data: kalenderRes } = useQuery({
    queryKey: ['kosp-kalender-akademik', selectedTahunId],
    queryFn: () => kurikulumApi.getKalenderAkademik(selectedTahunId),
    enabled: !!selectedTahunId,
    staleTime: 10 * 60 * 1000,
  });

  // Lapisan 1: Filter Mitra DUDI dengan MoU Aktif (memiliki Nomor/Berkas MoU, status AKTIF, & belum kedaluwarsa)
  const dudiList = useMemo(() => dudiData || [], [dudiData]);
  const activeMouDudiList = useMemo<KospDudiItem[]>(() => {
    const now = new Date();
    return dudiList
      .filter((m) => {
        const hasMou = Boolean((m.mou_nomor && m.mou_nomor.trim()) || (m.mou_url && m.mou_url.trim()));
        const statusUpper = String(m.mou_status || '').toUpperCase();
        const isStatusActive = statusUpper === 'AKTIF' || statusUpper === 'ACTIVE';
        const notExpired = !m.mou_tanggal_berakhir || new Date(m.mou_tanggal_berakhir) >= now;
        return hasMou && isStatusActive && notExpired;
      })
      .sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id'));
  }, [dudiList]);

  // Lapisan 2 (Fallback): Ambil Ploting / Penempatan PKL periode berjalan hanya jika tidak ada MoU aktif
  const { data: penempatanFallbackData } = useQuery({
    queryKey: ['hubin-penempatan-kosp-fallback', selectedTahunId],
    queryFn: async () => {
      try {
        const res = await hubinApi.getPenempatan({
          tahun_pelajaran_id: selectedTahunId,
          limit: 500,
        });
        const list = Array.isArray(res?.data)
          ? res.data
          : res?.data?.list || res?.data?.data || (Array.isArray(res) ? res : []);
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(selectedTahunId) && !isLoadingDudi && activeMouDudiList.length === 0,
    staleTime: 5 * 60 * 1000,
  });

  const resolvedKospDudi = useMemo<{ items: KospDudiItem[]; sourceMode: KospDudiSourceMode }>(() => {
    if (activeMouDudiList.length > 0) {
      return { items: activeMouDudiList, sourceMode: 'MOU_AKTIF' };
    }

    const placements = penempatanFallbackData || [];
    if (placements.length === 0) {
      return { items: [], sourceMode: 'EMPTY' };
    }

    const mitraMapById = new Map<string, MitraIndustri>();
    dudiList.forEach((m) => {
      if (m.id) mitraMapById.set(m.id, m);
    });

    const uniqueMap = new Map<string, KospDudiItem>();
    placements.forEach((p: Record<string, unknown>) => {
      const embedded = (p.MitraIndustri || p.mitra || {}) as Partial<MitraIndustri>;
      const mitraId = String(p.mitra_id || embedded.id || '');
      const catalogMitra = mitraId ? mitraMapById.get(mitraId) : undefined;
      const nama =
        catalogMitra?.nama ||
        embedded.nama ||
        String(p.nama_mitra || p.nama_perusahaan || '').trim();
      if (!nama) return;

      const key = mitraId || nama.toLowerCase();
      const existing = uniqueMap.get(key);
      if (existing) {
        existing.jumlah_siswa_pkl = (existing.jumlah_siswa_pkl || 0) + 1;
      } else {
        uniqueMap.set(key, {
          id: mitraId || undefined,
          nama,
          bidang_usaha: catalogMitra?.bidang_usaha || embedded.bidang_usaha || 'Industri / Jasa',
          alamat: catalogMitra?.alamat || embedded.alamat || '-',
          jumlah_siswa_pkl: 1,
        });
      }
    });

    const fallbackItems = Array.from(uniqueMap.values()).sort((a, b) =>
      (a.nama || '').localeCompare(b.nama || '', 'id')
    );

    return {
      items: fallbackItems,
      sourceMode: fallbackItems.length > 0 ? 'PENEMPATAN_PKL' : 'EMPTY',
    };
  }, [activeMouDudiList, penempatanFallbackData, dudiList]);

  // ── 5. DERIVED DATA & USEMEMOS ──
  const sekolahInfo = sekolahRes?.data || null;
  const kospDbConfig = kospConfigRes?.data || null;

  // Parsed Config JSON (Margin, Meta SK, Tim Penyusun)
  const parsedConfigObj = useMemo<Record<string, any>>(() => {
    if (kospDbConfig?.config) {
      try {
        return typeof kospDbConfig.config === 'string' ? JSON.parse(kospDbConfig.config) : kospDbConfig.config;
      } catch (e) {}
    }
    return {};
  }, [kospDbConfig]);

  const metaConfigData: KospMetaConfigData = useMemo(() => {
    return parsedConfigObj?.meta || {};
  }, [parsedConfigObj]);

  const narrativeData: KospNarrativeData = useMemo(() => {
    const savedNarr = (parsedConfigObj?.narratives || {}) as Partial<KospNarrativeData>;
    return {
      karakteristik: kospDbConfig?.karakteristik || '',
      visi: kospDbConfig?.visi || '',
      misi: kospDbConfig?.misi || '',
      tujuan: savedNarr.tujuan || '',
      catatan_bab3: savedNarr.catatan_bab3 || '',
      catatan_bab4: savedNarr.catatan_bab4 || '',
      catatan_bab5: savedNarr.catatan_bab5 || '',
    };
  }, [kospDbConfig, parsedConfigObj]);

  const selectedTahunObj = useMemo(() => {
    return tahunList.find(y => y.id === selectedTahunId) || activeYear || null;
  }, [tahunList, selectedTahunId, activeYear]);

  const selectedTahunNama = useMemo(() => {
    return selectedTahunObj?.tahun || (selectedTahunObj as any)?.nama || '2025/2026';
  }, [selectedTahunObj]);

  const mappingAllData: StrukturKurikulum[] = useMemo(() => {
    return mappingRes?.data || [];
  }, [mappingRes?.data]);

  const treeData = treeRes?.data || {};
  const kepsekNode = treeData['KEPALA_SEKOLAH']?.[0]?.members?.[0];
  const kurikulumNode = treeData['KURIKULUM']?.[0]?.members?.[0];

  const namaKepalaSekolah = kepsekNode?.name || sekolahInfo?.kepala_sekolah || 'Kepala Sekolah';
  const nipKepalaSekolah = (kepsekNode?.details || '').match(/NIP[:\s.]+([\d\s]+)/i)?.[1]?.trim() || sekolahInfo?.nip_kepala || '-';
  const wakasekKurikulum = kurikulumNode?.name || 'Wakasek Kurikulum';
  const nipWakasekKurikulum = (kurikulumNode?.details || '').match(/NIP[:\s.]+([\d\s]+)/i)?.[1]?.trim() || '-';

  // ── 6. HTML TABLE BUILDERS (USEMEMO) ──
  const tabelStrukturSemuaJurusanHtml = useMemo(() => {
    if (!jurusanList || jurusanList.length === 0) {
      return '<p style="color:#64748b; font-style:italic;">Belum ada daftar jurusan terdaftar.</p>';
    }
    return jurusanList
      .map((j: Jurusan) => buildKospStrukturTableHtml(j, mappingAllData))
      .join('<p class="mce-pagebreak" style="page-break-before: always;"><!-- pagebreak --></p>');
  }, [jurusanList, mappingAllData]);

  const tabelKalenderPendidikanHtml = useMemo(() => {
    const kalenderItems = Array.isArray(kalenderRes?.data) ? kalenderRes.data : [];
    return buildKospKalenderPendidikanHtml(kalenderItems);
  }, [kalenderRes]);

  const tabelJamKbmHtml = useMemo(() => {
    return buildKospJamKbmHtml(shiftJamPelajaran);
  }, [shiftJamPelajaran]);


  const tabelDudiMitraHtml = useMemo(() => {
    return buildKospDudiMitraHtml(resolvedKospDudi.items, {
      sourceMode: resolvedKospDudi.sourceMode,
      tahunPelajaranNama: selectedTahunNama,
    });
  }, [resolvedKospDudi, selectedTahunNama]);

  const coverLogoHtml = useMemo(() => {
    return buildKospCoverLogoHtml(sekolahInfo?.logo_url, sekolahInfo?.nama || 'SMK');
  }, [sekolahInfo?.logo_url, sekolahInfo?.nama]);

  const tabelSkTimHtml = useMemo(() => {
    return buildKospSkTimTableHtml(
      namaKepalaSekolah, 
      wakasekKurikulum, 
      metaConfigData.tim_penyusun,
      treeData
    );
  }, [namaKepalaSekolah, wakasekKurikulum, metaConfigData.tim_penyusun, treeData]);

  const tabelP5Html = useMemo(() => {
    return buildKospP5TableHtml();
  }, []);

  const tabelEskulHtml = useMemo(() => {
    return buildKospEskulTableHtml();
  }, []);

  const daftarJurusanSummaryHtml = useMemo(() => {
    if (!jurusanList || jurusanList.length === 0) return '';
    return `
      <ul style="margin:8px 0; padding-left:20px; font-size:11pt; line-height:1.6;">
        ${jurusanList.map((j: Jurusan) => `
          <li><strong>${j.nama}</strong> (${j.singkatan || j.kode || 'JUR'})</li>
        `).join('')}
      </ul>
    `;
  }, [jurusanList]);

  // ── 7. COMPILED LIVE PAGES (ALWAYS LIVE FROM STRUCTURED DATA & DB — NO STALE FROZEN HTML) ──
  const compiledPages = useMemo<WordEditorPage[]>(() => {
    const basePages: WordEditorPage[] = getDefaultKospMasterPages();

    const tglPengesahanFormatted = metaConfigData.tanggal_sk
      ? new Date(metaConfigData.tanggal_sk).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
      : new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

    const safeString = (val: any): string => {
      if (val === null || val === undefined) return '';
      if (typeof val === 'string') return val;
      if (typeof val === 'number' || typeof val === 'boolean') return String(val);
      return '';
    };

    const renderFieldOrWarning = (val: string | undefined, fieldLabel: string) => {
      if (val && val.trim() && val !== '-' && val !== 'Kepala Sekolah' && val !== 'Wakasek Kurikulum') {
        return safeString(val);
      }
      return `<span style="color:#dc2626; font-style:italic; font-weight:bold;">[${fieldLabel} — atur via Pengaturan SK]</span>`;
    };

    const karakteristikHtml = formatPlainTextToHtml(narrativeData.karakteristik, false);
    const visiHtml = narrativeData.visi.trim()
      ? formatPlainTextToHtml(narrativeData.visi, false)
      : '';
    const misiHtml = formatPlainTextToHtml(narrativeData.misi, true);

    const replacements: Record<string, string> = {
      '{{NAMASEKOLAH}}': safeString(sekolahInfo?.nama || '[NAMA SEKOLAH BELUM DIISI]'),
      '{{TAHUNPELAJARAN}}': safeString(selectedTahunNama),
      '{{KOTASEKOLAH}}': safeString(sekolahInfo?.kota || sekolahInfo?.kecamatan || '[KOTA SEKOLAH]'),
      '{{ALAMATSEKOLAH}}': safeString(sekolahInfo?.alamat || '[ALAMAT SEKOLAH]'),
      '{{NPSNSEKOLAH}}': safeString((sekolahInfo as any)?.npsn || '[NPSN SEKOLAH]'),
      '{{LOGOSEKOLAH_HTML}}': safeString(coverLogoHtml),
      '{{TANGGALPENGESAHAN}}': safeString(tglPengesahanFormatted),
      '{{NAMAKETUAKOMITE}}': renderFieldOrWarning(metaConfigData?.komite_nama, 'NAMA KETUA KOMITE'),
      '{{NAMAKEPALASEKOLAH}}': renderFieldOrWarning(namaKepalaSekolah, 'NAMA KEPALA SEKOLAH'),
      '{{NIPKEPALASEKOLAH}}': safeString(nipKepalaSekolah !== '-' ? nipKepalaSekolah : '[NIP KEPALA SEKOLAH]'),
      '{{NAMAKEPAKACABDIN}}': renderFieldOrWarning(metaConfigData?.kcd_nama, 'NAMA KEPALA CABDIN'),
      '{{NIPKEPAKACABDIN}}': safeString(metaConfigData?.kcd_nip || '[NIP KEPALA CABDIN]'),
      '{{KARAKTERISTIK_SEKOLAH}}': safeString(
        karakteristikHtml ||
          `<p style="text-align:justify; font-size:11pt; line-height:1.6; color:#64748b; font-style:italic;">Deskripsi Karakteristik Satuan Pendidikan belum diisi. Lengkapi melalui tombol "Edit Narasi KOSP".</p>`
      ),
      '{{DAFTAR_JURUSAN_SUMMARY}}': safeString(daftarJurusanSummaryHtml),
      '{{VISI_SEKOLAH}}': safeString(
        visiHtml ||
          '<span style="color:#64748b; font-style:italic;">Visi sekolah belum diisi. Lengkapi melalui tombol "Edit Narasi KOSP".</span>'
      ),
      '{{MISI_SEKOLAH}}': safeString(
        misiHtml ||
          '<p style="color:#64748b; font-style:italic;">Misi sekolah belum diisi. Lengkapi melalui tombol "Edit Narasi KOSP".</p>'
      ),
      '{{TABEL_STRUKTUR_KURIKULUM_SEMUA_JURUSAN}}': safeString(tabelStrukturSemuaJurusanHtml),
      '{{TABEL_KALENDER_PENDIDIKAN}}': safeString(tabelKalenderPendidikanHtml),
      '{{TABEL_JAM_KBM}}': safeString(tabelJamKbmHtml),
      '{{TABEL_DUDI_MITRA}}': safeString(tabelDudiMitraHtml),
      '{{TABEL_SK_TIM_PENYUSUN}}': safeString(tabelSkTimHtml),
      '{{TABEL_P5_MATRIKS}}': safeString(tabelP5Html),
      '{{TABEL_ESKUL_MATRIKS}}': safeString(tabelEskulHtml),
      // ── Meta SK & Legalitas ──
      '{{NOMOR_SK}}': renderFieldOrWarning(metaConfigData?.nomor_sk, 'NOMOR SK KEPSEK'),
      '{{NAMA_DINAS_PROVINSI}}': safeString(metaConfigData?.nama_dinas_provinsi || '[DINAS PENDIDIKAN PROVINSI BELUM DIISI]'),
      '{{NAMA_CABDIN}}': safeString(metaConfigData?.nama_cabdin || '[CABANG DINAS PENDIDIKAN BELUM DIISI]'),
    };

    return basePages.map((page, idx) => {
      let html = safeString(page.html);

      Object.entries(replacements).forEach(([key, val]) => {
        html = html.replaceAll(key, val);
      });

      // Append optional structured notes for Tujuan (Bab II) & Bab III-V
      if (idx === 5 && narrativeData.tujuan?.trim()) {
        html += `<div style="margin-top:12px;"><h4 style="font-size:11pt; font-weight:bold; margin:0 0 6px 0;">Tujuan Khusus Satuan Pendidikan</h4>${formatPlainTextToHtml(narrativeData.tujuan, true)}</div>`;
      }
      if (idx === 6 && narrativeData.catatan_bab3?.trim()) {
        html += `<div style="margin-top:12px;"><h4 style="font-size:11pt; font-weight:bold; margin:0 0 6px 0;">Catatan Kebijakan Sekolah</h4>${formatPlainTextToHtml(narrativeData.catatan_bab3, false)}</div>`;
      }
      if (idx === 7 && narrativeData.catatan_bab4?.trim()) {
        html += `<div style="margin-top:12px;"><h4 style="font-size:11pt; font-weight:bold; margin:0 0 6px 0;">Catatan Kebijakan Asesmen Sekolah</h4>${formatPlainTextToHtml(narrativeData.catatan_bab4, false)}</div>`;
      }
      if (idx === 8 && narrativeData.catatan_bab5?.trim()) {
        html += `<div style="margin-top:12px;"><h4 style="font-size:11pt; font-weight:bold; margin:0 0 6px 0;">Catatan Program Pendampingan Sekolah</h4>${formatPlainTextToHtml(narrativeData.catatan_bab5, false)}</div>`;
      }

      const label = (page.label && !/^Halaman\s+\d+$/i.test(page.label.trim()))
        ? page.label
        : (DEFAULT_KOSP_CHAPTER_LABELS[idx] || page.label || `Halaman ${idx + 1}`);

      return { ...page, label, html };
    });
  }, [
    narrativeData,
    sekolahInfo,
    selectedTahunNama,
    namaKepalaSekolah,
    nipKepalaSekolah,
    coverLogoHtml,
    tabelSkTimHtml,
    tabelP5Html,
    tabelEskulHtml,
    daftarJurusanSummaryHtml,
    tabelStrukturSemuaJurusanHtml,
    tabelKalenderPendidikanHtml,
    tabelJamKbmHtml,
    tabelDudiMitraHtml,
    metaConfigData,
  ]);

  // ── 8. INITIAL CONFIG ──
  const initialConfig = useMemo<WordEditorConfig>(() => {
    return {
      paperKey: parsedConfigObj.paperKey || 'A4',
      orientation: parsedConfigObj.orientation || 'portrait',
      margin: parsedConfigObj.margin || { top: '2.5cm', right: '2.5cm', bottom: '2.5cm', left: '2.5cm' }
    };
  }, [parsedConfigObj]);

  // ── 9. MUTATION FOR UPSERT ──
  const upsertMutation = useMutation({
    mutationFn: (payload: {
      visi?: string;
      misi?: string;
      karakteristik?: string;
      halaman_html?: string;
      config?: string;
    }) => {
      return kospApi.upsertConfig({
        tahun_pelajaran_id: selectedTahunId,
        visi: payload.visi,
        misi: payload.misi,
        karakteristik: payload.karakteristik,
        halaman_html: payload.halaman_html,
        config: payload.config,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['kosp-config', selectedTahunId] });
      queryClient.invalidateQueries({ queryKey: ['pkks-workspace'] });
      toast.success(`Pengaturan KOSP TP ${selectedTahunNama} berhasil disimpan ke database!`);
    },
    onError: () => {
      toast.error('Gagal menyimpan pengaturan KOSP');
    }
  });

  const handleSaveNarasi = useCallback(async (data: KospNarrativeData) => {
    const updatedConfigObj = {
      ...parsedConfigObj,
      narratives: {
        tujuan: data.tujuan || '',
        catatan_bab3: data.catatan_bab3 || '',
        catatan_bab4: data.catatan_bab4 || '',
        catatan_bab5: data.catatan_bab5 || '',
      },
    };
    await upsertMutation.mutateAsync({
      karakteristik: data.karakteristik,
      visi: data.visi,
      misi: data.misi,
      config: JSON.stringify(updatedConfigObj),
    });
  }, [parsedConfigObj, upsertMutation]);

  const handleSaveKospPages = useCallback(async (pages: WordEditorPage[], config?: WordEditorConfig) => {
    const updatedConfigObj = {
      ...parsedConfigObj,
      ...(config || initialConfig),
    };
    await upsertMutation.mutateAsync({
      halaman_html: JSON.stringify(pages),
      config: JSON.stringify(updatedConfigObj)
    });
  }, [selectedTahunId, upsertMutation, initialConfig, parsedConfigObj]);

  const handleSaveMetaConfig = useCallback(async (updatedMeta: KospMetaConfigData) => {
    const updatedConfigObj = {
      ...parsedConfigObj,
      meta: updatedMeta,
    };
    await upsertMutation.mutateAsync({
      config: JSON.stringify(updatedConfigObj)
    });
  }, [parsedConfigObj, upsertMutation]);

  const handleResetToMasterTemplate = useCallback(async () => {
    const defaultMaster = getDefaultKospMasterPages();
    await upsertMutation.mutateAsync({
      halaman_html: JSON.stringify(defaultMaster)
    });
    toast.success(`Naskah KOSP TP ${selectedTahunNama} berhasil direset ke versi Template Master terbaru!`);
  }, [selectedTahunNama, upsertMutation]);

  return {
    selectedTahunId,
    setSelectedTahunId,
    selectedTahunNama,
    tahunOptions,
    tahunList,
    jurusanList,
    sekolahInfo,
    isEditorOpen,
    setIsEditorOpen,
    isMetaModalOpen,
    setIsMetaModalOpen,
    metaConfigData,
    narrativeData,
    compiledPages,
    initialConfig,
    isLoading: isLoadingTahun || isLoadingJurusan || isLoadingKospConfig || isLoadingMapping || isLoadingDudi,
    isSaving: upsertMutation.isPending,
    handleSaveNarasi,
    handleSaveKospPages,
    handleSaveMetaConfig,
    handleResetToMasterTemplate,
    namaKepalaSekolah,
    nipKepalaSekolah,
    wakasekKurikulum,
    nipWakasekKurikulum,
    mappingAllData,
    mappingAllDataCount: mappingAllData.length,
    kalenderEvents: Array.isArray(kalenderRes?.data) ? kalenderRes.data : [],
    shiftJamPelajaran,
    treeData, // expose untuk KospMetaConfigModal agar Tim Penyusun bisa di-populate dari data org live
  };
};
