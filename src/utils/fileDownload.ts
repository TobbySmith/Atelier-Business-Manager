export interface ExportedFileRecord {
  id: string;
  filename: string;
  content: string;
  mimeType: string;
  createdAt: string;
  serverDownloadUrl?: string;
}

const EXPORT_EVENT = 'dbm:export-ready';

let activeExportAuthToken: string | null = null;
let downloadQueueOffsetMs = 0;
let queueResetTimer: number | null = null;

export function setExportAuthToken(token: string | null): void {
  activeExportAuthToken = token;
}

export function buildDataUri(content: string, mimeType: string): string {
  const baseMime = mimeType.split(';')[0] || 'text/plain';
  return `data:${baseMime};charset=utf-8,${encodeURIComponent(content)}`;
}

export function triggerNativeBlobDownload(
  filename: string,
  content: string,
  mimeType: string
): boolean {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();

    // Never revoke synchronously — browser download managers fetch blob URLs asynchronously.
    window.setTimeout(() => {
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      URL.revokeObjectURL(url);
    }, 60_000);
    return true;
  } catch {
    return false;
  }
}

export async function requestServerAttachmentUrl(
  filename: string,
  content: string,
  mimeType: string
): Promise<string | null> {
  if (!activeExportAuthToken) return null;
  try {
    const res = await fetch('/api/export/prepare', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeExportAuthToken}`,
      },
      body: JSON.stringify({ filename, content, mimeType }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { downloadUrl?: string };
    return body.downloadUrl || null;
  } catch {
    return null;
  }
}

export function triggerServerAttachmentDownload(downloadUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  }, 5_000);
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType = 'text/csv;charset=utf-8'
): ExportedFileRecord {
  const record: ExportedFileRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    filename,
    content,
    mimeType,
    createdAt: new Date().toISOString(),
  };

  // Stagger rapid batch clicks (e.g. Export All Reports) so browsers do not drop downloads #2..#8
  const delay = downloadQueueOffsetMs;
  downloadQueueOffsetMs += 260;
  if (queueResetTimer !== null) {
    window.clearTimeout(queueResetTimer);
  }
  queueResetTimer = window.setTimeout(() => {
    downloadQueueOffsetMs = 0;
    queueResetTimer = null;
  }, 300);

  const runDownload = () => {
    triggerNativeBlobDownload(filename, content, mimeType);
  };

  if (delay === 0) {
    runDownload();
  } else {
    window.setTimeout(runDownload, delay);
  }

  window.dispatchEvent(new CustomEvent<ExportedFileRecord>(EXPORT_EVENT, { detail: record }));
  return record;
}

export function subscribeExportReady(
  handler: (record: ExportedFileRecord) => void
): () => void {
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<ExportedFileRecord>;
    if (custom.detail) {
      handler(custom.detail);
    }
  };
  window.addEventListener(EXPORT_EVENT, listener);
  return () => window.removeEventListener(EXPORT_EVENT, listener);
}
