/**
 * Biodata Text Formatting Utilities
 *
 * Rules:
 * - ALL CAPS (`formatAllCaps`): Wajib untuk nama siswa, nama guru, nama orang tua (ayah/ibu/wali), dan nama ibu kandung.
 * - Auto Capitalize (`formatAutoCapitalize`): Title Case untuk alamat, tempat lahir, sekolah asal, hobi, cita-cita,
 *   dusun, alasan, catatan, dsb., dengan tetap menjaga akronim resmi Indonesia (RT, RW, SMPN, MTs, SMK, PNS, dll.)
 *   dan pangkat/golongan PNS (misal: IV/a - Pembina) serta tidak memotong spasi saat user mengetik.
 */

const PRESERVED_CASE_TOKENS: Record<string, string> = {
  // Wilayah / Alamat
  rt: 'RT',
  rw: 'RW',
  dki: 'DKI',
  diy: 'DIY',
  ntb: 'NTB',
  ntt: 'NTT',
  // Jenjang & Institusi Pendidikan
  paud: 'PAUD',
  tk: 'TK',
  ra: 'RA',
  sd: 'SD',
  sdn: 'SDN',
  sds: 'SDS',
  sdit: 'SDIT',
  mi: 'MI',
  min: 'MIN',
  smp: 'SMP',
  smpn: 'SMPN',
  smps: 'SMPS',
  smpit: 'SMPIT',
  mts: 'MTs',
  mtsn: 'MTsN',
  sma: 'SMA',
  sman: 'SMAN',
  smas: 'SMAS',
  smait: 'SMAIT',
  smk: 'SMK',
  smkn: 'SMKN',
  smks: 'SMKS',
  ma: 'MA',
  man: 'MAN',
  slb: 'SLB',
  pkbm: 'PKBM',
  // Kepegawaian / Instansi / Dokumen
  pns: 'PNS',
  pppk: 'PPPK',
  asn: 'ASN',
  tni: 'TNI',
  polri: 'POLRI',
  bumn: 'BUMN',
  bumd: 'BUMD',
  pt: 'PT',
  cv: 'CV',
  rs: 'RS',
  rsud: 'RSUD',
  kip: 'KIP',
  kps: 'KPS',
  pkh: 'PKH',
  kks: 'KKS',
  bpjs: 'BPJS',
  // Angka Romawi umum
  ii: 'II',
  iii: 'III',
  iv: 'IV',
  vi: 'VI',
  vii: 'VII',
  viii: 'VIII',
  ix: 'IX',
  xi: 'XI',
  xii: 'XII',
};

/**
 * Wajib KAPITAL SEMUA — untuk nama siswa, nama ayah, nama ibu, nama wali, nama ibu kandung.
 */
export function formatAllCaps(value: string): string {
  if (!value) return value;
  return value.toUpperCase();
}

const PREFIX_TITLE_MAP: Record<string, string> = {
  'prof.': 'Prof.',
  'drs.': 'Drs.',
  'dra.': 'Dra.',
  'dr.': 'Dr.',
  'ir.': 'Ir.',
  'hj.': 'Hj.',
  'h.': 'H.',
  'kh.': 'KH.',
  'ust.': 'Ust.',
  'ns.': 'Ns.',
  'apt.': 'Apt.',
};

/**
 * KAPITAL SEMUA untuk nama guru dengan tetap mempertahankan gelar depan (Drs., Hj., Dr., Prof., Ir., dll.)
 * dan gelar belakang setelah koma (misal: ", S.Pd., M.Pd.", ", S.Kom.").
 */
export function formatNamePreserveGelar(value: string): string {
  if (!value) return value;

  const commaIdx = value.indexOf(',');
  const namePart = commaIdx >= 0 ? value.slice(0, commaIdx) : value;
  const suffixPart = commaIdx >= 0 ? value.slice(commaIdx) : '';

  const prefixRegex = /^((?:\s*(?:prof|drs|dra|dr|ir|hj|h|kh|ust|ns|apt)\.\s*)+)/i;
  const match = namePart.match(prefixRegex);

  if (match) {
    const rawPrefix = match[1];
    const normalizedPrefix = rawPrefix.replace(
      /(prof|drs|dra|dr|ir|hj|h|kh|ust|ns|apt)\./gi,
      (token) => PREFIX_TITLE_MAP[token.toLowerCase()] || token
    );
    const restOfName = namePart.slice(rawPrefix.length).toUpperCase();
    return normalizedPrefix + restOfName + suffixPart;
  }

  return namePart.toUpperCase() + suffixPart;
}

/**
 * Auto Capitalize (Huruf Awal Setiap Kata Besar) — untuk alamat & field biodata teks lainnya.
 * Tidak melakukan `.trim()` agar tidak mengganggu spasi ketika pengguna sedang mengetik.
 */
export function formatAutoCapitalize(value: string): string {
  if (!value) return value;

  const formatted = value.replace(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g, (word) => {
    const lower = word.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(PRESERVED_CASE_TOKENS, lower)) {
      return PRESERVED_CASE_TOKENS[lower];
    }
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  });

  // Pertahankan huruf kecil pada golongan PNS setelah garis miring, misal: "IV/a - Pembina", "III/b"
  return formatted.replace(
    /\b(I{1,3}|IV)\/([A-E])\b/g,
    (_match, roman: string, groupLetter: string) => `${roman}/${groupLetter.toLowerCase()}`
  );
}

export type BiodataFormatMode = 'uppercase' | 'capitalize' | 'name_with_title';

/**
 * Format nilai teks biodata (bisa dipakai saat onChange maupun saat normalisasi payload submit).
 */
export function formatBiodataText(
  value: string | null | undefined,
  mode: BiodataFormatMode,
  options?: { trim?: boolean }
): string {
  if (value === null || value === undefined) return '';
  const raw = options?.trim ? String(value).trim() : String(value);
  if (!raw) return '';
  if (mode === 'uppercase') return formatAllCaps(raw);
  if (mode === 'name_with_title') return formatNamePreserveGelar(raw);
  return formatAutoCapitalize(raw);
}

/**
 * Helper untuk react-hook-form `register()` agar input/textarea terformat otomatis
 * saat diketik (onChange) maupun saat blur, tanpa melompatkan posisi kursor.
 */
export function registerFormattedField(
  register: any,
  name: string,
  mode: BiodataFormatMode,
  options?: Record<string, any>
) {
  const registered = register(name, options);

  const applyFormat = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const target = e.target;
    const prev = target.value;
    const next =
      mode === 'uppercase'
        ? formatAllCaps(prev)
        : mode === 'name_with_title'
          ? formatNamePreserveGelar(prev)
          : formatAutoCapitalize(prev);
    if (next !== prev) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      target.value = next;
      if (typeof start === 'number' && typeof end === 'number') {
        try {
          target.setSelectionRange(start, end);
        } catch {
          // Abaikan jika tipe input tidak mendukung setSelectionRange
        }
      }
    }
  };

  return {
    ...registered,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      applyFormat(e);
      return registered.onChange(e);
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      applyFormat(e as unknown as React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>);
      return registered.onBlur(e);
    },
  };
}
