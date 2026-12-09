"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { Download, ExternalLink, FileText, ImageOff, Loader2, X } from "lucide-react";
import { chatService, type ChatMessage } from "@/services/chatService";

interface ChatAttachmentViewProps {
  message: ChatMessage;
  mine: boolean;
  compact?: boolean;
}

const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".gif"];

function isImageAttachment(message: ChatMessage): boolean {
  if (message.messageType === "IMAGE") return true;
  const name = (message.attachmentFileName || message.attachmentUrl || "").toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => name.includes(ext));
}

export default function ChatAttachmentView({
  message,
  mine,
  compact = false,
}: ChatAttachmentViewProps) {
  const isImage = isImageAttachment(message);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [expired, setExpired] = useState(Boolean(message.isAttachmentExpired));
  const [loadFailed, setLoadFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    setExpired(Boolean(message.isAttachmentExpired));
  }, [message.isAttachmentExpired]);

  useEffect(() => {
    if (!isImage || expired || !message.attachmentUrl) return;

    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setLoadFailed(false);

    chatService
      .fetchAttachmentBlob(message.conversationId, message.id, false)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch((err) => {
        if (!active) return;
        if (axios.isAxiosError(err) && err.response?.status === 410) {
          setExpired(true);
        } else {
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [expired, isImage, message.attachmentUrl, message.conversationId, message.id]);

  if (!message.attachmentUrl && !message.isAttachmentExpired) {
    return null;
  }

  if (expired) {
    return (
      <div
        className={`mt-2 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
          mine
            ? "border-white/20 bg-white/10 text-blue-100"
            : "border-slate-200 bg-slate-50 text-slate-500"
        }`}
      >
        <ImageOff size={13} className="shrink-0" />
        <span>Tệp đính kèm đã hết thời hạn lưu trữ</span>
      </div>
    );
  }

  const fileName = message.attachmentFileName || (isImage ? "Hinh-anh.jpg" : "Tai-lieu.pdf");

  const handleOpenOrDownload = async (forceDownload: boolean) => {
    if (downloading) return;
    setDownloading(true);
    try {
      const blob = await chatService.fetchAttachmentBlob(
        message.conversationId,
        message.id,
        forceDownload
      );
      const blobUrl = URL.createObjectURL(blob);
      if (forceDownload) {
        const anchor = document.createElement("a");
        anchor.href = blobUrl;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      } else {
        window.open(blobUrl, "_blank", "noopener,noreferrer");
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      }
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 410) {
        setExpired(true);
      } else {
        setLoadFailed(true);
      }
    } finally {
      setDownloading(false);
    }
  };

  if (isImage) {
    return (
      <>
        <div className="mt-2 space-y-1.5">
          {loading && !objectUrl ? (
            <div
              className={`flex items-center justify-center rounded-lg border ${
                compact ? "h-32 w-48" : "h-40 w-56"
              } ${
                mine
                  ? "border-white/15 bg-white/10 text-blue-100"
                  : "border-slate-200 bg-slate-50 text-slate-400"
              }`}
            >
              <Loader2 size={18} className="animate-spin" />
            </div>
          ) : objectUrl ? (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="group relative block overflow-hidden rounded-lg border border-black/10 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4c5fd5] cursor-pointer"
              title="Bấm để xem ảnh phóng to"
            >
              <img
                src={objectUrl}
                alt={fileName}
                className={`block w-auto rounded-lg object-cover transition-transform group-hover:scale-[1.02] ${
                  compact ? "max-h-44 max-w-[240px]" : "max-h-60 max-w-[320px]"
                }`}
              />
            </button>
          ) : (
            <div
              className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                mine
                  ? "border-white/20 bg-white/10 text-blue-100"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {loadFailed
                ? "Không tải được ảnh xem trước. Bạn có thể bấm tải xuống bên dưới."
                : "Đang chuẩn bị ảnh…"}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleOpenOrDownload(true)}
              className={`inline-flex items-center gap-1 underline underline-offset-2 cursor-pointer disabled:opacity-60 ${
                mine ? "text-[#dfe5ff] hover:text-white" : "text-[#4c5fd5] hover:text-[#001743]"
              }`}
            >
              <Download size={12} />
              <span className="max-w-[180px] truncate">{fileName}</span>
            </button>
          </div>
        </div>

        {previewOpen &&
          objectUrl &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Xem ảnh ${fileName}`}
              className="fixed inset-0 z-[1090] flex items-center justify-center bg-[#001743]/75 backdrop-blur-xs p-4"
              onClick={() => setPreviewOpen(false)}
            >
              <div
                className="relative max-h-[90dvh] max-w-[92vw] overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mb-2 flex items-center justify-between gap-3 px-2 pt-1">
                  <span className="max-w-[60vw] truncate text-xs font-semibold text-[#001743]">
                    {fileName}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleOpenOrDownload(true)}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-[#001743] hover:bg-slate-50 cursor-pointer"
                    >
                      <Download size={13} /> Tải về
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(false)}
                      aria-label="Đóng xem ảnh"
                      className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#001743] cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
                <img
                  src={objectUrl}
                  alt={fileName}
                  className="max-h-[78dvh] max-w-[86vw] rounded-xl object-contain"
                />
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return (
    <div
      className={`mt-2 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${
        mine
          ? "border-white/20 bg-white/10 text-white"
          : "border-[#dce4f2] bg-[#f7f9fd] text-[#001743]"
      }`}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <FileText size={14} className="shrink-0" />
        <span className="truncate font-medium">{fileName}</span>
      </span>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={downloading}
          onClick={() => void handleOpenOrDownload(false)}
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-60 ${
            mine ? "bg-white/15 hover:bg-white/25 text-white" : "bg-white border border-[#d6e0f0] text-[#001743] hover:bg-slate-50"
          }`}
          title="Mở tệp trong tab mới"
        >
          {downloading ? <Loader2 size={11} className="animate-spin" /> : <ExternalLink size={11} />}
          <span>Mở</span>
        </button>
        <button
          type="button"
          disabled={downloading}
          onClick={() => void handleOpenOrDownload(true)}
          className={`inline-flex items-center gap-1 rounded-md p-1 text-[11px] cursor-pointer disabled:opacity-60 ${
            mine ? "hover:bg-white/20 text-white" : "hover:bg-slate-200/60 text-[#001743]"
          }`}
          title="Tải xuống"
          aria-label={`Tải xuống ${fileName}`}
        >
          <Download size={12} />
        </button>
      </div>
    </div>
  );
}
