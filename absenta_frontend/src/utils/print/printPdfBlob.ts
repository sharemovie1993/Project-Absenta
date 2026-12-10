/**
 * Utilitas terpusat untuk mencetak berkas PDF (blobUrl / Blob) secara True WYSIWYG
 * agar hasil tombol "Cetak" 100% identik dengan "Unduh PDF" & "Cetak Sekaligus".
 */

function isMobileOrWebView(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const win = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

/**
 * Membuka dialog cetak browser langsung pada berkas PDF (`blobUrl`) melalui iframe tersembunyi
 * (desktop) atau tab pratinjau PDF (mobile / WebView). Fallback otomatis jika iframe diblokir.
 */
export function printPdfBlobUrl(
  blobUrl: string,
  options?: {
    fileName?: string;
    revokeAfterMs?: number;
  }
): void {
  if (!blobUrl || typeof document === 'undefined' || typeof window === 'undefined') return;

  const revokeAfterMs = options?.revokeAfterMs ?? 120_000;
  const cleanupBlob = () => {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
    }, revokeAfterMs);
  };

  // Di mobile / WebView, iframe PDF tidak mendukung contentWindow.print() — buka di tab/viewer sistem
  if (isMobileOrWebView()) {
    const opened = window.open(blobUrl, '_blank');
    if (!opened && options?.fileName) {
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = options.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
    cleanupBlob();
    return;
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  iframe.setAttribute('aria-hidden', 'true');

  const removeIframe = () => {
    setTimeout(() => {
      try {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      } catch {
        // ignore
      }
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
    }, revokeAfterMs);
  };

  let fallbackTriggered = false;
  const openFallback = () => {
    if (fallbackTriggered) return;
    fallbackTriggered = true;
    const opened = window.open(blobUrl, '_blank');
    if (!opened && options?.fileName) {
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = options.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
    removeIframe();
  };

  iframe.onload = () => {
    setTimeout(() => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          openFallback();
          return;
        }
        win.focus();
        win.print();
        removeIframe();
      } catch {
        openFallback();
      }
    }, 150);
  };

  iframe.onerror = openFallback;
  iframe.src = blobUrl;
  document.body.appendChild(iframe);
}

/**
 * Mengunduh berkas PDF dari `blobUrl` dan membersihkan object URL secara aman.
 */
export function downloadPdfBlobUrl(blobUrl: string, fileName: string): void {
  if (!blobUrl || typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {
      // ignore
    }
  }, 5_000);
}
