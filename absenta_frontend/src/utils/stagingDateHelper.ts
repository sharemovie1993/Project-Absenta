/**
 * Helper pemformatan tanggal Staging Presensi (termasuk konversi serial number Excel/Google Sheets seperti 46335)
 */

function parseStagingDateToIso(rawInput: string | number | undefined | null): string | null {
  if (rawInput === null || rawInput === undefined) return null;
  const raw = String(rawInput).trim();
  if (!raw) return null;

  // Excel / Google Sheets serial number (mis. 46335)
  if (/^\d{4,5}(\.\d+)?$/.test(raw)) {
    const num = Number(raw);
    if (num > 20000 && num < 100000) {
      const utcMs = Date.UTC(1899, 11, 30) + Math.floor(num) * 86400000;
      const d = new Date(utcMs);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
  }

  // YYYY-MM-DD
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\b|T)/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // DD-MM-YYYY atau DD/MM/YYYY
  const dmyMatch = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const y = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    return `${y}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }

  return null;
}

/**
 * Format ke DD-MM-YYYY (contoh: 09-11-2026)
 */
export function formatStagingDateFull(rawInput: string | number | undefined | null): string {
  const iso = parseStagingDateToIso(rawInput);
  if (!iso) return String(rawInput || '-');
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

/**
 * Format pendek DD/MM untuk header kolom pratinjau (contoh: 09/11)
 */
export function formatStagingDateShort(
  dateIso?: string | null,
  dateStr?: string | number | null
): string {
  const iso = parseStagingDateToIso(dateIso) || parseStagingDateToIso(dateStr);
  if (!iso) return String(dateStr || '');
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/**
 * Format rentang tanggal seperti "46335 s/d 46340" menjadi "09-11-2026 s/d 14-11-2026"
 */
export function formatStagingDateRange(rangeStr?: string | null): string {
  if (!rangeStr) return '-';
  return rangeStr.replace(/\b(\d{5})\b/g, (match) => formatStagingDateFull(match));
}
