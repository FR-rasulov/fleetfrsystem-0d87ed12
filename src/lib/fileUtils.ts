// Convert a File to a persistent data URL (base64). LEGACY only — used by older
// flows. New uploads MUST go through Supabase Storage (lib/storage.ts).
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function detectFileType(file: File): 'image' | 'video' | 'file' {
  if (file.type.startsWith('image')) return 'image';
  if (file.type.startsWith('video')) return 'video';
  return 'file';
}

/** True if URL is a real fetchable HTTP(S) URL (Supabase public URL etc.). */
export function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** True if URL is a legacy unsupported scheme (data:, blob:). */
export function isLegacyUrl(url: string): boolean {
  return /^(data:|blob:)/i.test(url);
}

/**
 * Open a file in a new tab. Only works reliably for HTTP(S) URLs.
 * For legacy data:/blob: URLs (which browsers now block in many contexts),
 * we fall back to a forced download so the user can still access the file.
 */
export function openInNewTab(url: string, filename?: string) {
  if (isLegacyUrl(url)) {
    // data: and blob: URLs are blocked in modern browsers when navigated to
    // top-level. Force a download instead so the file isn't lost.
    triggerDownload(url, filename || 'file');
    return;
  }
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (!win) {
    // Popup blocked — fall back to download.
    triggerDownload(url, filename || 'file');
  }
}

/**
 * Force a real download for any URL (Supabase public, data:, blob:).
 * Fetches as blob and uses an object URL so the browser triggers the
 * download dialog instead of navigating away.
 */
export async function triggerDownload(url: string, filename: string) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'download';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}
