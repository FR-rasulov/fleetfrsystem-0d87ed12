// Convert a File to a persistent data URL (base64). Used as a fallback only
// — primary path is Supabase Storage via lib/storage.ts.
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

// Open a file in a new tab using the raw URL — works for Supabase public URLs
// and data URLs alike. No iframe wrappers (those break sandboxed origins).
export function openInNewTab(url: string, _filename?: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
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
    // Fallback: plain anchor download attribute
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
