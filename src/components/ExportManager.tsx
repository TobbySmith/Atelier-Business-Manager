import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Eye, FileSpreadsheet, X } from 'lucide-react';
import {
  buildDataUri,
  ExportedFileRecord,
  requestServerAttachmentUrl,
  subscribeExportReady,
  triggerNativeBlobDownload,
} from '../utils/fileDownload';

export const ExportManager: React.FC = () => {
  const [recentFiles, setRecentFiles] = useState<ExportedFileRecord[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    return subscribeExportReady((record) => {
      setRecentFiles((prev) => [record, ...prev].slice(0, 10));
      setSelectedId(record.id);
      setDrawerOpen(true);

      // Pre-generate a Content-Disposition: attachment server URL in the background when online
      void requestServerAttachmentUrl(record.filename, record.content, record.mimeType).then(
        (serverUrl) => {
          if (!serverUrl) return;
          setRecentFiles((prev) =>
            prev.map((item) =>
              item.id === record.id ? { ...item, serverDownloadUrl: serverUrl } : item
            )
          );
        }
      );
    });
  }, []);

  if (!drawerOpen || recentFiles.length === 0) return null;

  const activeFile = recentFiles.find((f) => f.id === selectedId) || recentFiles[0];
  const downloadHref =
    activeFile.serverDownloadUrl || buildDataUri(activeFile.content, activeFile.mimeType);

  const handleCopy = async (file: ExportedFileRecord) => {
    try {
      await navigator.clipboard.writeText(file.content);
      setCopiedId(file.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === file.id ? null : cur)), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = file.content;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedId(file.id);
        window.setTimeout(() => setCopiedId((cur) => (cur === file.id ? null : cur)), 2000);
      } finally {
        ta.remove();
      }
    }
  };

  const cleanPreviewText = activeFile.content.replace(/^\uFEFF/, '');

  return (
    <>
      {/* Floating Export Ready Bar */}
      <div
        role="region"
        aria-label="Exported files"
        className="no-print fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 lg:bottom-6 z-50 sm:w-[400px] rounded-2xl border border-[#D4AF37] bg-[#090909] p-4 text-[#FFFFFF] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#D4AF37]">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">
                Export Ready
              </p>
              <p className="truncate text-xs font-mono font-medium text-[#FFFFFF]">
                {activeFile.filename}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              setPreviewOpen(false);
            }}
            aria-label="Dismiss export bar"
            className="rounded-lg p-1 text-[#FFFFFF]/60 hover:text-[#FFFFFF]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            href={downloadHref}
            download={activeFile.filename}
            onClick={() => {
              if (!activeFile.serverDownloadUrl) {
                triggerNativeBlobDownload(activeFile.filename, activeFile.content, activeFile.mimeType);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#090909] hover:bg-[#FFFFFF] transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Save File
          </a>

          <button
            type="button"
            onClick={() => void handleCopy(activeFile)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFFFFF]/20 px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors"
          >
            {copiedId === activeFile.id ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#D4AF37]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#FFFFFF]/20 px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview ({recentFiles.length})
          </button>
        </div>
      </div>

      {/* Full Export Preview & Batch Save Modal */}
      {previewOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/75 p-4 backdrop-blur-xs">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#D4AF37] bg-[#FFFFFF] text-[#090909] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#090909]/10 bg-[#090909] px-5 py-4 text-[#FFFFFF]">
              <div>
                <h2 className="text-sm font-semibold text-[#D4AF37]">
                  Exported Files & Live Preview
                </h2>
                <p className="text-xs text-[#FFFFFF]/65">
                  Save directly to your device or copy the raw CSV/JSON contents.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close export preview"
                className="rounded-lg p-1.5 text-[#FFFFFF]/70 hover:text-[#FFFFFF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {recentFiles.length > 1 && (
              <div className="flex flex-wrap gap-1.5 border-b border-[#090909]/10 bg-[#090909]/[0.03] px-5 py-3">
                {recentFiles.map((file) => {
                  const selected = file.id === activeFile.id;
                  return (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => setSelectedId(file.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-mono transition-colors ${
                        selected
                          ? 'bg-[#090909] text-[#D4AF37]'
                          : 'border border-[#090909]/15 bg-[#FFFFFF] text-[#090909] hover:border-[#D4AF37]'
                      }`}
                    >
                      {file.filename}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex-1 overflow-auto p-5">
              <pre className="overflow-x-auto rounded-xl border border-[#090909]/15 bg-[#090909]/[0.02] p-4 font-mono text-[11px] leading-relaxed text-[#090909] whitespace-pre">
                {cleanPreviewText}
              </pre>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#090909]/10 px-5 py-4">
              <span className="font-mono text-xs text-[#090909]/65">{activeFile.filename}</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy(activeFile)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/20 px-4 py-2 text-xs font-semibold text-[#090909] hover:border-[#D4AF37]"
                >
                  {copiedId === activeFile.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#D4AF37]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Contents
                    </>
                  )}
                </button>
                <a
                  href={downloadHref}
                  download={activeFile.filename}
                  onClick={() => {
                    if (!activeFile.serverDownloadUrl) {
                      triggerNativeBlobDownload(
                        activeFile.filename,
                        activeFile.content,
                        activeFile.mimeType
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download {activeFile.filename}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
