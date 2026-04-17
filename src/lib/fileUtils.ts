// Convert a File to a persistent data URL (base64) so it survives page reload.
// blob: URLs from URL.createObjectURL are revoked when the page unloads, breaking
// preview/download for PDFs and images. Data URLs persist in localStorage with state.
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

// Open a file in a new tab. For data URLs (PDF/docs), this works reliably
// because the browser keeps the data URL alive in the new tab.
export function openInNewTab(url: string, filename?: string) {
  const win = window.open();
  if (!win) {
    // popup blocked — fall back to direct navigation
    window.location.href = url;
    return;
  }
  // For data URLs, embed in an iframe so the browser handles the mime type
  if (url.startsWith('data:application/pdf')) {
    win.document.title = filename || 'Document';
    win.document.body.style.margin = '0';
    const iframe = win.document.createElement('iframe');
    iframe.src = url;
    iframe.style.cssText = 'border:0;width:100vw;height:100vh;';
    win.document.body.appendChild(iframe);
  } else {
    win.location.href = url;
  }
}
