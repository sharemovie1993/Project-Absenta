/**
 * SSOT Public Portal Privacy Helper
 * Melindungi NIP/NUPTK guru pada seluruh endpoint publik web sekolah agar tidak
 * dapat dipanen bot sebagai username login maupun melanggar privasi UU PDP.
 */

export function maskPublicNip(rawNip: string | null | undefined): string | null {
  if (!rawNip) return null;
  const trimmed = String(rawNip).trim();
  if (!trimmed || trimmed === '-' || trimmed === '0') return null;

  const compact = trimmed.replace(/[\s.-]+/g, '');
  if (compact.length >= 8) {
    return `${compact.slice(0, 4)}••••••••${compact.slice(-4)}`;
  }
  if (compact.length >= 5) {
    return `${compact.slice(0, 2)}••••${compact.slice(-2)}`;
  }
  return '••••';
}

export function maskPublicNipOrDash(rawNip: string | null | undefined): string {
  return maskPublicNip(rawNip) || '-';
}
