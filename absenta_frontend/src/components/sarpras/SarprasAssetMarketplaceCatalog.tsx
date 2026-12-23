import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  Monitor,
  Armchair,
  Wrench,
  Briefcase,
  ShieldCheck,
  HeartPulse,
  Package,
  ChevronUp,
  ChevronDown,
  MapPin,
  Wallet,
  Sparkles,
  Loader2,
  Tag,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Button, Input, SearchableSelect } from '../ui';
import { sarprasApi } from '../../api/sarpras.api';
import { cn } from '@/lib/utils';

export interface CatalogVariantShape {
  id: string;
  brand: string;
  seri: string;
  spesifikasi?: string | null;
  image_url?: string | null;
  harga_estimasi?: number | null;
}

export interface CatalogItemShape {
  id: string;
  nama: string;
  brand?: string | null;
  jurusan_scope?: string | null;
  category_name: string;
  is_loanable: boolean;
  deskripsi?: string | null;
  image_url?: string | null;
  harga_estimasi?: number | null;
  variants?: CatalogVariantShape[];
  default_qty?: number;
  is_preset?: boolean;
}

const formatRupiah = (val?: number | null): string => {
  if (!val || val <= 0) return '';
  return `Rp ${Math.round(val).toLocaleString('id-ID')}`;
};

const getCardPriceLabel = (item: CatalogItemShape): string => {
  const variantPrices = (item.variants || [])
    .map((v) => v.harga_estimasi)
    .filter((p): p is number => typeof p === 'number' && p > 0);
  if (variantPrices.length > 0) {
    const minPrice = Math.min(...variantPrices);
    const maxPrice = Math.max(...variantPrices);
    return minPrice === maxPrice ? formatRupiah(minPrice) : `Mulai ${formatRupiah(minPrice)}`;
  }
  return formatRupiah(item.harga_estimasi);
};

interface CartInventoryItem {
  item: CatalogItemShape;
  jumlah: number;
  brand: string;
}

interface SarprasAssetMarketplaceCatalogProps {
  categoriesList: Array<{ id: string; nama: string }>;
  locationOptions: Array<{ value: string; label: string }>;
  sumberDanaOptions: Array<{ value: string; label: string }>;
  kondisiOptions: Array<{ value: string; label: string }>;
  isLocked?: boolean;
  onSuccess?: () => void;
  onSwitchToManual?: (prefill?: CatalogItemShape) => void;
  onCancel?: () => void;
}

const DEFAULT_SCHOOL_CATALOG: CatalogItemShape[] = [
  // Meubelair & Kelas
  { id: 'preset-meja-siswa', nama: 'Meja Siswa Tunggal', brand: 'Chitose / Standar', category_name: 'Meubelair & Kelas', is_loanable: false, deskripsi: 'Meja belajar siswa rangka besi hollow & papan HPL', default_qty: 36, is_preset: true },
  { id: 'preset-kursi-siswa', nama: 'Kursi Siswa Standar', brand: 'Chitose / Standar', category_name: 'Meubelair & Kelas', is_loanable: false, deskripsi: 'Kursi siswa ergonomis rangka besi coating', default_qty: 36, is_preset: true },
  { id: 'preset-meja-guru', nama: 'Meja Guru 1/2 Biro', brand: 'Olympic / Standar', category_name: 'Meubelair & Kelas', is_loanable: false, deskripsi: 'Meja kerja guru di ruang kelas dilengkapi laci kunci', default_qty: 1, is_preset: true },
  { id: 'preset-kursi-guru', nama: 'Kursi Guru / Staff', brand: 'Chitose', category_name: 'Meubelair & Kelas', is_loanable: false, deskripsi: 'Kursi lipat/busa untuk guru pengajar di kelas', default_qty: 1, is_preset: true },
  { id: 'preset-whiteboard', nama: 'Papan Tulis Whiteboard 120x240', brand: 'Sakana / Standar', category_name: 'Meubelair & Kelas', is_loanable: false, deskripsi: 'Whiteboard magnetik frame aluminium + tatakan spidol', default_qty: 1, is_preset: true },
  { id: 'preset-lemari-kelas', nama: 'Lemari Penyimpanan Kelas', brand: 'Brother / Standar', category_name: 'Meubelair & Kelas', is_loanable: false, deskripsi: 'Lemari penyimpanan buku & perlengkapan kelas 2 pintu', default_qty: 1, is_preset: true },
  { id: 'preset-rak-perpus', nama: 'Rak Buku Perpustakaan 2 Sisi', brand: 'Standar SNI', category_name: 'Meubelair & Kelas', is_loanable: false, deskripsi: 'Rak buku besi 5 susun untuk koleksi perpustakaan', default_qty: 2, is_preset: true },

  // Elektronik & IT
  { id: 'preset-proyektor', nama: 'LCD Proyektor XGA 3600 Lumens', brand: 'Epson / BenQ', category_name: 'Elektronik & IT', is_loanable: true, deskripsi: 'Proyektor presentasi HDMI & VGA untuk KBM / rapat', default_qty: 1, is_preset: true },
  { id: 'preset-pc-lab', nama: 'Komputer PC Desktop Lab', brand: 'Lenovo / HP / Acer', category_name: 'Elektronik & IT', is_loanable: false, deskripsi: 'Unit PC desktop + monitor LED 21" + keyboard & mouse', default_qty: 10, is_preset: true },
  { id: 'preset-laptop', nama: 'Laptop Operasional / CBT', brand: 'Asus / Lenovo', category_name: 'Elektronik & IT', is_loanable: true, deskripsi: 'Laptop 14" RAM 8GB SSD untuk guru, panitia & ujian CBT', default_qty: 1, is_preset: true },
  { id: 'preset-printer', nama: 'Printer Multifungsi EcoTank', brand: 'Epson L3210', category_name: 'Elektronik & IT', is_loanable: true, deskripsi: 'Printer print-scan-copy tinta infus untuk administrasi', default_qty: 1, is_preset: true },
  { id: 'preset-ac-split', nama: 'AC Split 1 PK Inverter', brand: 'Daikin / Panasonic', category_name: 'Elektronik & IT', is_loanable: false, deskripsi: 'Pendingin ruangan hemat listrik lengkap unit indoor & outdoor', default_qty: 1, is_preset: true },
  { id: 'preset-kipas-dinding', nama: 'Kipas Angin Dinding 16 Inch', brand: 'Cosmos / Miyako', category_name: 'Elektronik & IT', is_loanable: false, deskripsi: 'Wall fan 16 inch untuk sirkulasi udara ruang kelas', default_qty: 2, is_preset: true },
  { id: 'preset-smart-tv', nama: 'Smart TV / Interactive Display 55"', brand: 'Samsung / LG', category_name: 'Elektronik & IT', is_loanable: false, deskripsi: 'Layar presentasi media pembelajaran & TV informasi sekolah', default_qty: 1, is_preset: true },
  { id: 'preset-router-wifi', nama: 'Access Point / Router Wi-Fi', brand: 'MikroTik / Ubiquiti', category_name: 'Elektronik & IT', is_loanable: false, deskripsi: 'Perangkat jaringan internet nirkabel area sekolah/lab', default_qty: 1, is_preset: true },
  { id: 'preset-sound-system', nama: 'Speaker Portable & Mic Wireless', brand: 'Baretone / Huper', category_name: 'Elektronik & IT', is_loanable: true, deskripsi: 'Perangkat audio untuk upacara, rapat, dan kegiatan siswa', default_qty: 1, is_preset: true },
  { id: 'preset-kamera', nama: 'Kamera Dokumentasi Mirrorless', brand: 'Canon / Sony', category_name: 'Elektronik & IT', is_loanable: true, deskripsi: 'Kamera foto & video kegiatan humas dan jurnalistik sekolah', default_qty: 1, is_preset: true },

  // Lab & Bengkel SMK
  { id: 'preset-multimeter', nama: 'Multimeter Digital AVO Meter', brand: 'Sanwa / Fluke', category_name: 'Lab & Bengkel', is_loanable: true, deskripsi: 'Alat ukur tegangan, arus, dan hambatan listrik praktik', default_qty: 5, is_preset: true },
  { id: 'preset-mesin-las', nama: 'Mesin Las Inverter MMA 160A', brand: 'Lakoni / Rilon', category_name: 'Lab & Bengkel', is_loanable: true, deskripsi: 'Unit mesin las listrik praktik bengkel pengelasan', default_qty: 1, is_preset: true },
  { id: 'preset-toolset', nama: 'Toolset / Kunci Pas Ring Set', brand: 'Tekiro', category_name: 'Lab & Bengkel', is_loanable: true, deskripsi: 'Satu set perkakas tangan bengkel lengkap dalam toolbox', default_qty: 2, is_preset: true },
  { id: 'preset-kompresor', nama: 'Kompresor Angin 2 HP', brand: 'Shark / Lakoni', category_name: 'Lab & Bengkel', is_loanable: false, deskripsi: 'Kompresor udara tabung untuk praktik bengkel otomotif', default_qty: 1, is_preset: true },
  { id: 'preset-mikroskop', nama: 'Mikroskop Binokuler Lab IPA', brand: 'Olympus / Yazumi', category_name: 'Lab & Bengkel', is_loanable: true, deskripsi: 'Mikroskop optik untuk praktikum biologi / lab sains', default_qty: 4, is_preset: true },
  { id: 'preset-workbench', nama: 'Meja Kerja Bengkel (Workbench)', brand: 'Custom Besi', category_name: 'Lab & Bengkel', is_loanable: false, deskripsi: 'Meja praktik rangka besi tebal tahan beban berat', default_qty: 2, is_preset: true },

  // Kantor & TU
  { id: 'preset-lemari-arsip', nama: 'Lemari Arsip Besi Pintu Kaca', brand: 'Brother / Alba', category_name: 'Kantor & TU', is_loanable: false, deskripsi: 'Lemari arsip dokumen penting TU, ijazah & buku induk', default_qty: 1, is_preset: true },
  { id: 'preset-brankas', nama: 'Brankas Tahan Api Sekolah', brand: 'Chubb / Ichiban', category_name: 'Kantor & TU', is_loanable: false, deskripsi: 'Penyimpanan aman berkas berharga & kas bendahara', default_qty: 1, is_preset: true },
  { id: 'preset-dispenser', nama: 'Dispenser Galon Bawah', brand: 'Sharp / Sanken', category_name: 'Kantor & TU', is_loanable: false, deskripsi: 'Dispenser air minum panas/dingin ruang guru & tamu', default_qty: 1, is_preset: true },

  // Olahraga & UKS
  { id: 'preset-ranjang-uks', nama: 'Ranjang Pasien UKS + Matras', brand: 'Standar Medis', category_name: 'Olahraga & UKS', is_loanable: false, deskripsi: 'Tempat tidur pemeriksaan siswa di ruang UKS', default_qty: 2, is_preset: true },
  { id: 'preset-p3k', nama: 'Kotak P3K Dinding Lengkap', brand: 'Onemed', category_name: 'Olahraga & UKS', is_loanable: true, deskripsi: 'Kotak pertolongan pertama lengkap obat luar & perban', default_qty: 1, is_preset: true },
  { id: 'preset-bola-olahraga', nama: 'Bola Futsal / Basket / Voli', brand: 'Molten / Mikasa', category_name: 'Olahraga & UKS', is_loanable: true, deskripsi: 'Bola standar latihan PJOK dan ekstrakurikuler olahraga', default_qty: 5, is_preset: true },
  { id: 'preset-matras-olahraga', nama: 'Matras Senam Olahraga', brand: 'Standar PJOK', category_name: 'Olahraga & UKS', is_loanable: true, deskripsi: 'Matras busa lapis kulit sintetis untuk senam lantai', default_qty: 4, is_preset: true },

  // Keamanan & Gedung
  { id: 'preset-apar', nama: 'Tabung APAR Powder 3 Kg', brand: 'Servvo / Yamato', category_name: 'Keamanan & Gedung', is_loanable: false, deskripsi: 'Alat pemadam api ringan untuk lab, kantor & koridor', default_qty: 2, is_preset: true },
  { id: 'preset-cctv', nama: 'Kamera CCTV IP Indoor/Outdoor', brand: 'Hikvision / Dahua', category_name: 'Keamanan & Gedung', is_loanable: false, deskripsi: 'Kamera pengawas HD 2MP dengan fitur night vision', default_qty: 4, is_preset: true },
];

function getCategoryVisual(categoryName: string) {
  const c = categoryName.toLowerCase();
  if (c.includes('elektronik') || c.includes('it') || c.includes('komputer')) {
    return { Icon: Monitor, bg: 'from-blue-50 to-indigo-100/80 dark:from-blue-950/50 dark:to-indigo-900/40', text: 'text-blue-600 dark:text-blue-400', badge: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' };
  }
  if (c.includes('meubel') || c.includes('kelas') || c.includes('furnitur')) {
    return { Icon: Armchair, bg: 'from-amber-50 to-orange-100/80 dark:from-amber-950/50 dark:to-orange-900/40', text: 'text-amber-600 dark:text-amber-400', badge: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' };
  }
  if (c.includes('lab') || c.includes('bengkel') || c.includes('praktik') || c.includes('alat')) {
    return { Icon: Wrench, bg: 'from-violet-50 to-purple-100/80 dark:from-violet-950/50 dark:to-purple-900/40', text: 'text-violet-600 dark:text-violet-400', badge: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300' };
  }
  if (c.includes('kantor') || c.includes('tu') || c.includes('administrasi')) {
    return { Icon: Briefcase, bg: 'from-slate-100 to-slate-200/80 dark:from-slate-800 dark:to-slate-900', text: 'text-slate-600 dark:text-slate-300', badge: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' };
  }
  if (c.includes('uks') || c.includes('olahraga') || c.includes('kesehatan')) {
    return { Icon: HeartPulse, bg: 'from-emerald-50 to-teal-100/80 dark:from-emerald-950/50 dark:to-teal-900/40', text: 'text-emerald-600 dark:text-emerald-400', badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' };
  }
  if (c.includes('keamanan') || c.includes('gedung')) {
    return { Icon: ShieldCheck, bg: 'from-rose-50 to-red-100/80 dark:from-rose-950/50 dark:to-red-900/40', text: 'text-rose-600 dark:text-rose-400', badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' };
  }
  return { Icon: Package, bg: 'from-sky-50 to-cyan-100/80 dark:from-sky-950/50 dark:to-cyan-900/40', text: 'text-sky-600 dark:text-sky-400', badge: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300' };
}

export const SarprasAssetMarketplaceCatalog: React.FC<SarprasAssetMarketplaceCatalogProps> = ({
  categoriesList,
  locationOptions,
  sumberDanaOptions,
  kondisiOptions,
  isLocked = false,
  onSuccess,
  onSwitchToManual,
  onCancel,
}) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [selectedJurusan, setSelectedJurusan] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [cart, setCart] = useState<Record<string, CartInventoryItem>>({});
  const [showCartDrawer, setShowCartDrawer] = useState(false);

  // Variant Picker Modal State (Merek -> Seri)
  const [variantPickerItem, setVariantPickerItem] = useState<CatalogItemShape | null>(null);
  const [selectedVariantBrand, setSelectedVariantBrand] = useState<string>('');
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [variantPickerQty, setVariantPickerQty] = useState<number>(1);

  // Batch Defaults untuk seluruh item di keranjang inventaris
  const [batchLocationId, setBatchLocationId] = useState('');
  const [batchSumberDana, setBatchSumberDana] = useState('BOS_REGULER');
  const [batchKondisi, setBatchKondisi] = useState('BAIK');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Ambil katalog dari backend DB (jika sudah ada)
  const { data: dbCatalogRes } = useQuery({
    queryKey: ['sarpras-catalog-all'],
    queryFn: () => sarprasApi.getCatalog({}),
    staleTime: 5 * 60 * 1000,
  });

  // Gabungkan katalog DB (prioritas utama) + Katalog Standar Sekolah bawaan (anti-duplikat nama)
  const allCatalogItems = useMemo<CatalogItemShape[]>(() => {
    const dbItems: CatalogItemShape[] = Array.isArray(dbCatalogRes?.data)
      ? dbCatalogRes.data.map((it: any) => ({
          id: String(it.id),
          nama: String(it.nama || ''),
          brand: it.brand || null,
          jurusan_scope: String(it.jurusan_scope || 'UMUM').toUpperCase(),
          category_name: String(it.category_name || 'Umum'),
          is_loanable: it.is_loanable !== undefined ? Boolean(it.is_loanable) : true,
          deskripsi: it.deskripsi || null,
          image_url: it.image_url || null,
          variants: Array.isArray(it.variants)
            ? it.variants
                .filter((v: any) => v.is_active !== false)
                .map((v: any) => ({
                  id: String(v.id),
                  brand: String(v.brand || ''),
                  seri: String(v.seri || ''),
                  spesifikasi: v.spesifikasi || null,
                  image_url: v.image_url || null,
                }))
            : [],
          default_qty: 1,
          is_preset: false,
        }))
      : [];

    const existingNames = new Set(dbItems.map((d) => d.nama.trim().toLowerCase()));
    const merged = [...dbItems];
    for (const preset of DEFAULT_SCHOOL_CATALOG) {
      if (!existingNames.has(preset.nama.trim().toLowerCase())) {
        merged.push({ ...preset, jurusan_scope: preset.jurusan_scope || 'UMUM' });
      }
    }
    return merged;
  }, [dbCatalogRes?.data]);

  const jurusanTabs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allCatalogItems) {
      const jur = (item.jurusan_scope || 'UMUM').toUpperCase();
      counts.set(jur, (counts.get(jur) || 0) + 1);
    }
    return [
      { code: 'ALL', label: 'Semua Jurusan', count: allCatalogItems.length },
      ...Array.from(counts.entries())
        .sort((a, b) => (a[0] === 'UMUM' ? -1 : b[0] === 'UMUM' ? 1 : a[0].localeCompare(b[0])))
        .map(([code, count]) => ({ code, label: code === 'UMUM' ? 'Umum / Sekolah' : code, count })),
    ];
  }, [allCatalogItems]);

  const jurusanFilteredItems = useMemo(() => {
    if (selectedJurusan === 'ALL') return allCatalogItems;
    return allCatalogItems.filter((item) => (item.jurusan_scope || 'UMUM').toUpperCase() === selectedJurusan);
  }, [allCatalogItems, selectedJurusan]);

  const categoryTabs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of jurusanFilteredItems) {
      const cat = item.category_name || 'Umum';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return [
      { name: 'ALL', label: 'Semua Kategori', count: jurusanFilteredItems.length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, label: name, count })),
    ];
  }, [jurusanFilteredItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jurusanFilteredItems.filter((item) => {
      const matchCat = selectedCategory === 'ALL' || item.category_name === selectedCategory;
      const matchSearch =
        !q ||
        item.nama.toLowerCase().includes(q) ||
        (item.brand && item.brand.toLowerCase().includes(q)) ||
        (item.jurusan_scope && item.jurusan_scope.toLowerCase().includes(q)) ||
        item.category_name.toLowerCase().includes(q) ||
        (item.deskripsi && item.deskripsi.toLowerCase().includes(q));
      return matchCat && matchSearch;
    });
  }, [jurusanFilteredItems, selectedCategory, search]);

  const cartEntries = useMemo(() => Object.values(cart), [cart]);
  const totalJenis = cartEntries.length;
  const totalUnit = useMemo(() => cartEntries.reduce((acc, c) => acc + c.jumlah, 0), [cartEntries]);

  const handleOpenVariantPicker = (item: CatalogItemShape) => {
    const vars = item.variants || [];
    if (vars.length === 0) {
      handleAddToInventoryCart(item);
      return;
    }
    const firstBrand = vars[0].brand;
    setVariantPickerItem(item);
    setSelectedVariantBrand(firstBrand);
    setSelectedVariantId(vars[0].id);
    setVariantPickerQty(1);
  };

  const handleConfirmVariantToCart = () => {
    if (!variantPickerItem) return;
    const chosen = (variantPickerItem.variants || []).find((v) => v.id === selectedVariantId);
    if (!chosen) return;
    const cartKey = `${variantPickerItem.id}::${chosen.id}`;
    const variantItem: CatalogItemShape = {
      ...variantPickerItem,
      id: cartKey,
      nama: `${variantPickerItem.nama} — ${chosen.seri}`,
      brand: chosen.brand,
      deskripsi: chosen.spesifikasi || variantPickerItem.deskripsi,
      image_url: chosen.image_url || variantPickerItem.image_url,
      harga_estimasi: chosen.harga_estimasi ?? variantPickerItem.harga_estimasi ?? null,
    };
    setCart((prev) => {
      const existing = prev[cartKey];
      return {
        ...prev,
        [cartKey]: {
          item: variantItem,
          jumlah: (existing?.jumlah || 0) + Math.max(1, variantPickerQty),
          brand: chosen.brand,
        },
      };
    });
    setVariantPickerItem(null);
  };

  const handleAddToInventoryCart = (item: CatalogItemShape) => {
    setCart((prev) => {
      const existing = prev[item.id];
      if (existing) {
        return {
          ...prev,
          [item.id]: { ...existing, jumlah: existing.jumlah + 1 },
        };
      }
      return {
        ...prev,
        [item.id]: {
          item,
          jumlah: 1,
          brand: item.brand || '',
        },
      };
    });
  };

  const handleUpdateQty = (itemId: string, nextQty: number) => {
    setCart((prev) => {
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      const existing = prev[itemId];
      if (!existing) return prev;
      return {
        ...prev,
        [itemId]: { ...existing, jumlah: Math.min(9999, nextQty) },
      };
    });
  };

  const handleUpdateBrand = (itemId: string, brand: string) => {
    setCart((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      return {
        ...prev,
        [itemId]: { ...existing, brand },
      };
    });
  };

  const matchCategoryId = (categoryName: string): string | undefined => {
    if (!categoriesList || categoriesList.length === 0) return undefined;
    const norm = categoryName.toLowerCase();
    const exact = categoriesList.find((c) => c.nama.toLowerCase() === norm);
    if (exact) return exact.id;
    const partial = categoriesList.find(
      (c) => norm.includes(c.nama.toLowerCase()) || c.nama.toLowerCase().includes(norm)
    );
    if (partial) return partial.id;
    // Keyword fallback
    const tokens = norm.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    const byToken = categoriesList.find((c) => {
      const cnLower = c.nama.toLowerCase();
      return tokens.some((tok) => cnLower.includes(tok));
    });
    return byToken?.id;
  };

  const handleCheckoutToInventory = async () => {
    if (cartEntries.length === 0 || isLocked) return;
    setIsSubmitting(true);
    let successCount = 0;
    let failCount = 0;

    try {
      for (const entry of cartEntries) {
        const matchedCatId = matchCategoryId(entry.item.category_name);
        const payload: Record<string, unknown> = {
          nama: entry.item.nama,
          brand: entry.brand.trim() || undefined,
          kondisi: batchKondisi || 'BAIK',
          jumlah: Math.max(1, Math.round(entry.jumlah)),
          is_loanable: entry.item.is_loanable,
          deskripsi: entry.item.deskripsi || undefined,
          image_url: entry.item.image_url || undefined,
          price_purchase: entry.item.harga_estimasi && entry.item.harga_estimasi > 0 ? Math.round(entry.item.harga_estimasi) : undefined,
          category_id: matchedCatId || undefined,
          location_id: batchLocationId || undefined,
          sumber_dana: batchSumberDana || undefined,
        };

        try {
          await sarprasApi.createAsset(payload);
          successCount += 1;
        } catch {
          failCount += 1;
        }
      }

      if (successCount > 0) {
        toast.success(
          failCount === 0
            ? `${successCount} jenis aset (${totalUnit} unit) berhasil dimasukkan ke Inventaris!`
            : `${successCount} aset masuk ke Inventaris, ${failCount} gagal.`
        );
        queryClient.invalidateQueries({ queryKey: ['sarpras-assets'] });
        queryClient.invalidateQueries({ queryKey: ['sarpras-stats'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
        setCart({});
        setShowCartDrawer(false);
        onSuccess?.();
      } else {
        toast.error('Gagal memasukkan aset ke inventaris. Periksa koneksi atau hak akses.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header Search + Category Pills (Gaya Marketplace) */}
      <div className="space-y-3 bg-slate-50/80 dark:bg-slate-900/60 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari barang di katalog... (Meja, Proyektor, AC, PC Lab, APAR, dll)"
              className="pl-10 h-10 bg-white dark:bg-slate-950 rounded-xl border-slate-200 dark:border-slate-700 text-xs font-medium"
            />
          </div>
          {onSwitchToManual && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onSwitchToManual()}
              className="h-10 rounded-xl text-xs font-bold border-dashed border-slate-300 dark:border-slate-700 shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
              Barang Tidak Ada? Input Manual
            </Button>
          )}
        </div>

        {/* Jurusan Scope Chips */}
        {jurusanTabs.length > 2 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
            {jurusanTabs.map((j) => {
              const active = selectedJurusan === j.code;
              return (
                <button
                  key={j.code}
                  type="button"
                  onClick={() => {
                    setSelectedJurusan(j.code);
                    setSelectedCategory('ALL');
                  }}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap transition-all flex items-center gap-1 border',
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-300 hover:text-emerald-700'
                  )}
                >
                  <span>{j.label}</span>
                  <span
                    className={cn(
                      'px-1 rounded text-[10px]',
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                    )}
                  >
                    {j.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Category Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
          {categoryTabs.map((cat) => {
            const active = selectedCategory === cat.name;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => setSelectedCategory(cat.name)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all flex items-center gap-1.5 border',
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-indigo-300 hover:text-indigo-600'
                )}
              >
                <span>{cat.label}</span>
                <span
                  className={cn(
                    'px-1.5 py-0.2 rounded-md text-[10px]',
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  )}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Grid Etalase Produk Aset */}
      <div className="max-h-[42vh] overflow-y-auto pr-1">
        {filteredItems.length === 0 ? (
          <div className="py-12 text-center bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              Barang "{search}" tidak ditemukan di katalog
            </p>
            {onSwitchToManual && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onSwitchToManual()}
                className="text-xs rounded-xl mt-1"
              >
                Tambahkan via Input Manual
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {filteredItems.map((item) => {
              const visual = getCategoryVisual(item.category_name);
              const IconComp = visual.Icon;
              const inCart = cart[item.id];

              return (
                <div
                  key={item.id}
                  className={cn(
                    'group rounded-2xl border bg-white dark:bg-slate-950 overflow-hidden flex flex-col justify-between transition-all duration-150',
                    inCart
                      ? 'border-emerald-400 ring-2 ring-emerald-500/20 shadow-md'
                      : 'border-slate-200/90 dark:border-slate-800 hover:border-indigo-300 hover:shadow-md'
                  )}
                >
                  <div>
                    {/* Thumbnail Visual Produk */}
                    <div
                      className={cn(
                        'relative h-24 w-full bg-gradient-to-br flex items-center justify-center overflow-hidden',
                        visual.bg
                      )}
                    >
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.nama}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <IconComp className={cn('w-9 h-9 opacity-85 group-hover:scale-110 transition-transform', visual.text)} />
                      )}

                      {/* Badge Kategori */}
                      <span
                        className={cn(
                          'absolute top-2 left-2 px-2 py-0.5 rounded-md text-[9px] font-bold tracking-tight shadow-2xs max-w-[75%] truncate',
                          visual.badge
                        )}
                      >
                        {item.category_name}
                      </span>

                      {inCart && (
                        <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>

                    {/* Info Produk */}
                    <div className="p-3 space-y-1">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug min-h-[2rem]">
                        {item.nama}
                      </h4>
                      {getCardPriceLabel(item) && (
                        <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                          {getCardPriceLabel(item)}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400 font-medium">
                        <span className="truncate">{item.brand || 'Standar Sekolah'}</span>
                        {(item.variants?.length || 0) > 0 ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 text-[9px] font-bold shrink-0 inline-flex items-center gap-0.5">
                            <Tag className="w-2.5 h-2.5" />
                            {item.variants!.length} Varian
                          </span>
                        ) : (
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded text-[9px] font-semibold shrink-0',
                              item.is_loanable
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            )}
                          >
                            {item.is_loanable ? 'Bisa Dipinjam' : 'Tetap'}
                          </span>
                        )}
                      </div>
                      {item.deskripsi && (
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed pt-0.5">
                          {item.deskripsi}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Aksi "+ Inventaris" ala Marketplace */}
                  <div className="p-2.5 pt-0">
                    {inCart ? (
                      <div className="flex items-center justify-between gap-1 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.id, inCart.jumlah - 1)}
                          className="w-7 h-7 rounded-lg bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 flex items-center justify-center shadow-2xs transition-colors"
                          title="Kurangi unit"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={inCart.jumlah}
                          onChange={(e) => handleUpdateQty(item.id, Math.max(1, Number(e.target.value) || 1))}
                          className="w-12 text-center text-xs font-extrabold text-emerald-800 dark:text-emerald-200 bg-transparent focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.id, inCart.jumlah + 1)}
                          className="w-7 h-7 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 flex items-center justify-center shadow-2xs transition-colors"
                          title="Tambah unit"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (item.variants?.length || 0) > 0 ? (
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => handleOpenVariantPicker(item)}
                        className="w-full py-2 px-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      >
                        <Tag className="w-3.5 h-3.5" />
                        <span>Pilih Varian</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => handleAddToInventoryCart(item)}
                        className="w-full py-2 px-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Inventaris</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Expandable Keranjang Inventaris + Pengaturan Penempatan Kolektif */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-sm overflow-hidden">
        {/* Pengaturan Kolektif (Lokasi, Sumber Dana, Kondisi) */}
        <div className="p-3.5 bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              <MapPin className="w-3 h-3 text-rose-500" />
              Lokasi Penempatan
            </label>
            <SearchableSelect
              options={locationOptions}
              value={batchLocationId}
              onChange={(val) => setBatchLocationId(val)}
              placeholder="Pilih Ruangan / Lokasi..."
              className="h-9 text-xs"
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              <Wallet className="w-3 h-3 text-emerald-600" />
              Sumber Dana
            </label>
            <SearchableSelect
              options={sumberDanaOptions}
              value={batchSumberDana}
              onChange={(val) => setBatchSumberDana(val)}
              placeholder="Pilih Sumber Dana..."
              className="h-9 text-xs"
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              <CheckCircle2 className="w-3 h-3 text-blue-600" />
              Kondisi Awal
            </label>
            <SearchableSelect
              options={kondisiOptions}
              value={batchKondisi}
              onChange={(val) => setBatchKondisi(val)}
              placeholder="Pilih Kondisi..."
              className="h-9 text-xs"
            />
          </div>
        </div>

        {/* Rincian Daftar Keranjang (Expandable) */}
        {showCartDrawer && cartEntries.length > 0 && (
          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 px-3.5 py-2 bg-white dark:bg-slate-950">
            {cartEntries.map((entry) => (
              <div key={entry.item.id} className="py-2 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                    {entry.item.nama}
                  </p>
                  <input
                    type="text"
                    value={entry.brand}
                    onChange={(e) => handleUpdateBrand(entry.item.id, e.target.value)}
                    placeholder="Merk / Brand (opsional)..."
                    className="mt-0.5 text-[11px] text-slate-500 bg-transparent border-b border-dashed border-slate-300 focus:border-indigo-500 focus:outline-none w-48"
                  />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleUpdateQty(entry.item.id, entry.jumlah - 1)}
                    className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 flex items-center justify-center"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="w-8 text-center text-xs font-extrabold">{entry.jumlah}</span>
                  <button
                    type="button"
                    onClick={() => handleUpdateQty(entry.item.id, entry.jumlah + 1)}
                    className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 flex items-center justify-center"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateQty(entry.item.id, 0)}
                    className="p-1 text-slate-400 hover:text-rose-600 ml-1"
                    title="Hapus dari daftar"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Sticky Checkout Action Bar */}
        <div className="p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white dark:bg-slate-950">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={totalJenis === 0}
              onClick={() => setShowCartDrawer((v) => !v)}
              className="inline-flex items-center gap-2 text-left disabled:opacity-60 cursor-pointer"
            >
              <div className="relative w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-5 h-5" />
                {totalJenis > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center shadow-sm">
                    {totalJenis}
                  </span>
                )}
              </div>
              <div>
                <div className="flex items-center gap-1 text-xs font-extrabold text-slate-900 dark:text-slate-100">
                  <span>
                    {totalJenis === 0
                      ? 'Daftar Inventaris Kosong'
                      : `${totalJenis} Jenis Aset • ${totalUnit} Unit`}
                  </span>
                  {totalJenis > 0 &&
                    (showCartDrawer ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                    ))}
                </div>
                <p className="text-[10px] text-slate-500">
                  {totalJenis === 0
                    ? 'Klik "+ Inventaris" pada barang di katalog atas'
                    : 'Klik untuk lihat/ubah rincian & merk • Kode tag dibuat otomatis'}
                </p>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-2 justify-end">
            {onCancel && (
              <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={isSubmitting} className="rounded-xl h-10 px-4">
                Batal
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={totalJenis === 0 || isSubmitting || isLocked}
              onClick={() => void handleCheckoutToInventory()}
              className="rounded-xl h-10 px-5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4 mr-1.5" />
                  Tambah ke Inventaris ({totalJenis})
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
      {/* Variant Picker Modal (Merek -> Seri ala Marketplace) */}
      {variantPickerItem && (() => {
        const allVars = variantPickerItem.variants || [];
        const uniqueBrands = Array.from(new Set(allVars.map((v) => v.brand)));
        const brandSeries = allVars.filter((v) => v.brand === selectedVariantBrand);
        const activeVar = brandSeries.find((v) => v.id === selectedVariantId) || brandSeries[0];
        const previewImg = activeVar?.image_url || variantPickerItem.image_url;

        return (
          <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {previewImg ? (
                    <img src={previewImg} alt={variantPickerItem.nama} className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0" />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                      <Tag className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h4 className="text-xs font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      {variantPickerItem.nama}
                    </h4>
                    <p className="text-[11px] text-slate-500">Pilih Merek &amp; Seri sebelum masuk inventaris</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setVariantPickerItem(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-4">
                {/* Step 1: Pilih Merek */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                    1. Pilih Merek ({uniqueBrands.length})
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {uniqueBrands.map((b) => {
                      const active = b === selectedVariantBrand;
                      return (
                        <button
                          key={b}
                          type="button"
                          onClick={() => {
                            setSelectedVariantBrand(b);
                            const firstOfBrand = allVars.find((v) => v.brand === b);
                            if (firstOfBrand) setSelectedVariantId(firstOfBrand.id);
                          }}
                          className={cn(
                            'px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer',
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                          )}
                        >
                          {b}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: Pilih Seri / Tipe */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                    2. Pilih Seri / Tipe ({selectedVariantBrand})
                  </label>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {brandSeries.map((v) => {
                      const active = v.id === activeVar?.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVariantId(v.id)}
                          className={cn(
                            'w-full text-left px-3 py-2 rounded-xl border transition-all cursor-pointer',
                            active
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500/30'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-300'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{v.seri}</span>
                            {(v.harga_estimasi || variantPickerItem.harga_estimasi) ? (
                              <span className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 shrink-0">
                                {formatRupiah(v.harga_estimasi || variantPickerItem.harga_estimasi)}
                              </span>
                            ) : null}
                          </div>
                          {v.spesifikasi && (
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{v.spesifikasi}</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 3: Jumlah Unit */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Jumlah Unit</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setVariantPickerQty((q) => Math.max(1, q - 1))}
                      className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      value={variantPickerQty}
                      onChange={(e) => setVariantPickerQty(Math.max(1, Number(e.target.value) || 1))}
                      className="w-14 text-center text-xs font-extrabold border border-slate-200 dark:border-slate-700 rounded-lg py-1.5 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setVariantPickerQty((q) => q + 1)}
                      className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setVariantPickerItem(null)} className="rounded-xl">
                  Batal
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!activeVar}
                  onClick={handleConfirmVariantToCart}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Tambah ke Inventaris
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
