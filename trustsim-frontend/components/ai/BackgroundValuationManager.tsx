"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { ApiError } from "@/services/apiClient";
import {
  aiValuationService,
  clearActiveBackgroundValuationJob,
  getActiveBackgroundValuationJob,
  isForegroundValuationActive,
  isValidGuid,
  saveActiveBackgroundValuationJob,
  VALUATION_BACKGROUND_START_EVENT,
  VALUATION_OPEN_RESULT_EVENT,
  type ActiveBackgroundValuationJob,
  type OpenValuationResultPayload,
  type SimValuationDto,
} from "@/services/aiValuationService";
import { authService } from "@/services/authService";
import { notificationHubService } from "@/services/notificationHubService";
import { extractValuationNotificationInfo } from "@/services/notificationService";
import { formatPhoneNumber } from "@/services/simService";
import { useModalDialog } from "@/components/ui/useModalDialog";
import ValuationProgressSteps from "./ValuationProgressSteps";

const formatVnd = (val?: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(val || 0);

function getReasoningBullets(text?: string): string[] {
  if (!text) return [];
  return text
    .split(/(?<=[.?!;])\s+|\n+/)
    .map((s) => s.trim().replace(/^[-*•]\s*/, ""))
    .filter((s) => s.length > 5);
}

function dispatchGlobalToast(detail: {
  type: "success" | "error" | "warning" | "info";
  title: string;
  message: string;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
}) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("trustsim_toast", { detail }));
  }
}

export default function BackgroundValuationManager() {
  const [activeJob, setActiveJob] = useState<ActiveBackgroundValuationJob | null>(null);

  // Global Result Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalJobId, setModalJobId] = useState<string | null>(null);
  const [modalSimNumberId, setModalSimNumberId] = useState<string | undefined>(undefined);
  const [modalPhone, setModalPhone] = useState<string>("");
  const [modalLoading, setModalLoading] = useState(false);
  const [modalStep, setModalStep] = useState(1);
  const [modalStatusMessage, setModalStatusMessage] = useState("");
  const [modalResult, setModalResult] = useState<SimValuationDto | null>(null);
  const [modalError, setModalError] = useState("");
  const [applyingPrice, setApplyingPrice] = useState(false);
  const [appliedSuccess, setAppliedSuccess] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [showDetail, setShowDetail] = useState(true);

  const pollTimerRef = useRef<number | null>(null);
  const sseAbortRef = useRef<AbortController | null>(null);
  const notifiedJobIdsRef = useRef<Set<string>>(new Set());

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const stopModalStream = useCallback(() => {
    if (sseAbortRef.current) {
      sseAbortRef.current.abort();
      sseAbortRef.current = null;
    }
  }, []);

  const openResultModal = useCallback(
    async (payload: OpenValuationResultPayload) => {
      stopModalStream();
      setModalOpen(true);
      setModalJobId(payload.jobId);
      setModalSimNumberId(payload.simNumberId || payload.result?.simNumberId);
      setModalPhone(payload.phoneNumber || payload.result?.phoneNumber || "");
      setModalError("");
      setApplyError("");
      setShowDetail(true);
      setAppliedSuccess(Boolean(payload.result?.appliedToSim));

      if (payload.result) {
        setModalResult(payload.result);
        setModalLoading(false);
        setModalStep(5);
        setModalStatusMessage("Định giá SIM hoàn tất!");
        return;
      }

      setModalResult(null);
      setModalLoading(true);
      setModalStep(1);
      setModalStatusMessage("Đang tải kết quả phiên định giá...");

      try {
        const status = await aiValuationService.getValuationJob(payload.jobId);
        const resolvedPhone = status.phoneNumber || payload.phoneNumber || "";
        const resolvedSimId =
          status.simNumberId || status.result?.simNumberId || payload.simNumberId || undefined;
        setModalPhone(resolvedPhone);
        setModalSimNumberId(resolvedSimId);
        setModalStep(status.currentStep || 1);
        setModalStatusMessage(status.statusMessage || "Đang xử lý...");

        if (status.status === "COMPLETED" && status.result) {
          clearActiveBackgroundValuationJob(payload.jobId);
          setActiveJob((prev) =>
            prev?.jobId.toLowerCase() === payload.jobId.toLowerCase() ? null : prev
          );
          setModalResult(status.result);
          setAppliedSuccess(Boolean(status.result.appliedToSim));
          setModalLoading(false);
          return;
        }

        if (status.status === "FAILED") {
          clearActiveBackgroundValuationJob(payload.jobId);
          setActiveJob((prev) =>
            prev?.jobId.toLowerCase() === payload.jobId.toLowerCase() ? null : prev
          );
          setModalError(status.errorMessage || "Định giá SIM không thành công.");
          setModalLoading(false);
          return;
        }

        // Job vẫn đang chạy → kết nối SSE stream trực tiếp để xem tiến trình 5 bước
        const controller = new AbortController();
        sseAbortRef.current = controller;
        const streamResult = await aiValuationService.streamExistingJob(
          payload.jobId,
          {
            onEvent: (ev) => {
              setModalStep(ev.step || 1);
              setModalStatusMessage(ev.message || "Đang xử lý...");
              if (ev.jobId) {
                const updated: ActiveBackgroundValuationJob = {
                  jobId: ev.jobId,
                  phoneNumber: resolvedPhone,
                  simNumberId: resolvedSimId,
                  currentStep: ev.step || 1,
                  totalSteps: ev.totalSteps || 5,
                  statusMessage: ev.message,
                  startedAt: Date.now(),
                };
                saveActiveBackgroundValuationJob(updated);
                setActiveJob(updated);
              }
            },
          },
          controller.signal
        );

        if (streamResult) {
          clearActiveBackgroundValuationJob(payload.jobId);
          stopPolling();
          setActiveJob((prev) =>
            prev?.jobId.toLowerCase() === payload.jobId.toLowerCase() ? null : prev
          );
          notifiedJobIdsRef.current.add(payload.jobId.toLowerCase());
          setModalResult(streamResult);
          setModalSimNumberId(streamResult.simNumberId || resolvedSimId);
          setAppliedSuccess(Boolean(streamResult.appliedToSim));
          setModalStep(5);
          setModalLoading(false);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (err instanceof ApiError && [401, 403, 404].includes(err.status)) {
          clearActiveBackgroundValuationJob(payload.jobId);
          stopPolling();
          setActiveJob((prev) =>
            prev?.jobId.toLowerCase() === payload.jobId.toLowerCase() ? null : prev
          );
        }
        setModalError(err instanceof Error ? err.message : "Không thể tải kết quả định giá.");
        setModalLoading(false);
      }
    },
    [stopModalStream, stopPolling]
  );

  const notifyJobTerminal = useCallback(
    (
      jobId: string,
      opts: {
        isFailed: boolean;
        title: string;
        message: string;
        phoneNumber?: string;
        simNumberId?: string;
        result?: SimValuationDto | null;
      }
    ) => {
      const normalizedId = jobId.toLowerCase();
      if (notifiedJobIdsRef.current.has(normalizedId)) return;
      notifiedJobIdsRef.current.add(normalizedId);

      clearActiveBackgroundValuationJob(jobId);
      stopPolling();
      setActiveJob((prev) => (prev?.jobId.toLowerCase() === normalizedId ? null : prev));

      // Nếu AiValuationModal đang mở trực tiếp cho đúng job/SIM này thì không bắn toast trùng
      if (isForegroundValuationActive(jobId, opts.simNumberId)) {
        return;
      }

      dispatchGlobalToast({
        type: opts.isFailed ? "error" : "success",
        title: opts.title,
        message: opts.message,
        duration: 12000,
        actionLabel: opts.isFailed ? undefined : "Xem kết quả",
        onAction: opts.isFailed
          ? undefined
          : () => {
              void openResultModal({
                jobId,
                phoneNumber: opts.phoneNumber,
                simNumberId: opts.simNumberId,
                result: opts.result,
              });
            },
      });

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted" &&
        document.hidden
      ) {
        try {
          const browserNotif = new Notification(opts.title, { body: opts.message });
          browserNotif.onclick = () => {
            window.focus();
            if (!opts.isFailed) {
              void openResultModal({
                jobId,
                phoneNumber: opts.phoneNumber,
                simNumberId: opts.simNumberId,
                result: opts.result,
              });
            }
            browserNotif.close();
          };
        } catch {
          // Ignore browser notification restrictions
        }
      }
    },
    [openResultModal, stopPolling]
  );

  const startPollingJob = useCallback(
    (job: ActiveBackgroundValuationJob) => {
      stopPolling();
      setActiveJob(job);
      saveActiveBackgroundValuationJob(job);

      const pollOnce = async () => {
        try {
          const st = await aiValuationService.getValuationJob(job.jobId);
          const phone = st.phoneNumber || job.phoneNumber;
          if (st.status === "COMPLETED" && st.result) {
            const formatted = st.result.formattedNumber || formatPhoneNumber(phone);
            notifyJobTerminal(job.jobId, {
              isFailed: false,
              title: `Định giá SIM hoàn tất: ${formatted}`,
              message: `Giá P2P đề xuất: ${formatVnd(st.result.suggestedPrice)}. Bấm để xem giải trình chi tiết.`,
              phoneNumber: phone,
              simNumberId: st.simNumberId || job.simNumberId,
              result: st.result,
            });
            return;
          }
          if (st.status === "FAILED") {
            notifyJobTerminal(job.jobId, {
              isFailed: true,
              title: `Định giá SIM ${formatPhoneNumber(phone)} thất bại`,
              message:
                st.errorMessage || "Hệ thống AI chưa thể thẩm định lúc này. Vui lòng thử lại.",
              phoneNumber: phone,
              simNumberId: st.simNumberId || job.simNumberId,
            });
            return;
          }

          const updated: ActiveBackgroundValuationJob = {
            ...job,
            phoneNumber: phone,
            simNumberId: st.simNumberId || job.simNumberId,
            currentStep: st.currentStep || job.currentStep || 1,
            totalSteps: st.totalSteps || 5,
            statusMessage: st.statusMessage || job.statusMessage,
          };
          saveActiveBackgroundValuationJob(updated);
          setActiveJob(updated);
        } catch (err) {
          if (err instanceof ApiError && [401, 403, 404].includes(err.status)) {
            clearActiveBackgroundValuationJob(job.jobId);
            stopPolling();
            setActiveJob((prev) =>
              prev?.jobId.toLowerCase() === job.jobId.toLowerCase() ? null : prev
            );
            dispatchGlobalToast({
              type: "warning",
              title: `Dừng theo dõi phiên định giá (${err.status})`,
              message: err.message,
              duration: 6000,
            });
          }
        }
      };

      void pollOnce();
      pollTimerRef.current = window.setInterval(() => {
        void pollOnce();
      }, 2500);
    },
    [notifyJobTerminal, stopPolling]
  );

  // 1. Lắng nghe CustomEvent từ các Modal & Navbar/Notifications
  useEffect(() => {
    const handleBgStart = (e: Event) => {
      const custom = e as CustomEvent<ActiveBackgroundValuationJob>;
      if (!custom?.detail?.jobId) return;
      startPollingJob(custom.detail);
    };

    const handleOpenResult = (e: Event) => {
      const custom = e as CustomEvent<OpenValuationResultPayload>;
      if (!custom?.detail?.jobId) return;
      void openResultModal(custom.detail);
    };

    window.addEventListener(VALUATION_BACKGROUND_START_EVENT, handleBgStart);
    window.addEventListener(VALUATION_OPEN_RESULT_EVENT, handleOpenResult);
    return () => {
      window.removeEventListener(VALUATION_BACKGROUND_START_EVENT, handleBgStart);
      window.removeEventListener(VALUATION_OPEN_RESULT_EVENT, handleOpenResult);
    };
  }, [startPollingJob, openResultModal]);

  // 2. Lắng nghe SignalR SIM_VALUATION_COMPLETED / SIM_VALUATION_FAILED xuyên toàn bộ trang
  useEffect(() => {
    if (!authService.isAuthenticated()) return;
    const unsubscribe = notificationHubService.subscribeNotification((notif) => {
      const info = extractValuationNotificationInfo(notif);
      if (!info) return;

      notifyJobTerminal(info.jobId, {
        isFailed: info.isFailed,
        title: notif.title || (info.isFailed ? "Định giá SIM thất bại" : "Định giá SIM hoàn tất"),
        message: notif.content || "Bấm để xem chi tiết kết quả thẩm định.",
        phoneNumber: info.phoneNumber,
        simNumberId: info.simNumberId,
      });
    });
    return () => {
      unsubscribe();
    };
  }, [notifyJobTerminal]);

  // 3. Khôi phục job khi tải trang (URL ?valuationJobId=... hoặc localStorage)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlJobId = params.get("valuationJobId");
    const urlPhone = params.get("phone") || "";
    if (urlJobId) {
      void openResultModal({ jobId: urlJobId, phoneNumber: urlPhone });
      return;
    }

    const saved = getActiveBackgroundValuationJob();
    if (saved?.jobId) {
      startPollingJob(saved);
    }

    return () => {
      stopPolling();
      stopModalStream();
    };
  }, [openResultModal, startPollingJob, stopPolling, stopModalStream]);

  const handleCloseModalToBackground = useCallback(() => {
    stopModalStream();
    setModalOpen(false);
    if (modalLoading && modalJobId && !modalResult && !modalError) {
      startPollingJob({
        jobId: modalJobId,
        phoneNumber: modalPhone,
        simNumberId: modalSimNumberId,
        currentStep: modalStep,
        totalSteps: 5,
        statusMessage: modalStatusMessage,
        startedAt: Date.now(),
      });
      dispatchGlobalToast({
        type: "info",
        title: "Đang định giá SIM ở chế độ nền",
        message: `Hệ thống đang tiếp tục phân tích số ${formatPhoneNumber(modalPhone)} và sẽ thông báo ngay khi hoàn tất.`,
        duration: 5000,
      });
    }
  }, [
    modalError,
    modalJobId,
    modalLoading,
    modalPhone,
    modalResult,
    modalSimNumberId,
    modalStep,
    modalStatusMessage,
    startPollingJob,
    stopModalStream,
  ]);

  const { mounted, dialogRef } = useModalDialog({
    open: modalOpen,
    active: modalOpen,
    onClose: handleCloseModalToBackground,
  });

  const handleApplyFromGlobalModal = async () => {
    if (!modalResult || applyingPrice) return;
    setApplyingPrice(true);
    setApplyError("");
    try {
      const resolvedSimId = modalResult.simNumberId || modalSimNumberId;
      const { price: newPrice } = await aiValuationService.applySimValuationPrice({
        valuationId: modalResult.valuationId,
        simNumberId: resolvedSimId,
        phoneNumber: modalResult.phoneNumber || modalPhone,
        suggestedPrice: modalResult.suggestedPrice,
      });

      setAppliedSuccess(true);
      setModalResult((prev) => (prev ? { ...prev, appliedToSim: true } : prev));
      dispatchGlobalToast({
        type: "success",
        title: "Áp dụng định giá AI thành công",
        message: `Số SIM ${modalResult.formattedNumber || formatPhoneNumber(modalResult.phoneNumber)} đã được cập nhật giá ${newPrice.toLocaleString("vi-VN")} ₫.`,
        duration: 4500,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Đã xảy ra lỗi khi lưu mức giá mới vào SIM.";
      setApplyError(message);
      dispatchGlobalToast({
        type: "error",
        title: "Không thể áp dụng giá",
        message,
        duration: 5000,
      });
    } finally {
      setApplyingPrice(false);
    }
  };

  const resolvedSimNumberId = modalResult?.simNumberId || modalSimNumberId;
  const canApplyValuation = Boolean(
    authService.isAuthenticated() &&
      modalResult?.suggestedPrice &&
      (isValidGuid(modalResult.valuationId) || isValidGuid(resolvedSimNumberId)) &&
      isValidGuid(resolvedSimNumberId)
  );

  const reasoningBullets = modalResult ? getReasoningBullets(modalResult.valuationReasoning) : [];

  return (
    <>
      {/* Floating Status Pill khi có job định giá chạy nền & modal đang đóng */}
      {activeJob && !modalOpen && !isForegroundValuationActive(activeJob.jobId, activeJob.simNumberId) && (
        <button
          type="button"
          onClick={() =>
            void openResultModal({
              jobId: activeJob.jobId,
              phoneNumber: activeJob.phoneNumber,
              simNumberId: activeJob.simNumberId,
            })
          }
          className="fixed bottom-5 left-5 z-[950] flex items-center gap-2.5 rounded-full border border-[#d6e0f0] bg-white/95 backdrop-blur-md px-3.5 py-2 shadow-[0_8px_28px_rgba(0,23,67,0.16)] hover:border-[#001743] transition-all cursor-pointer group"
        >
          <span className="w-7 h-7 rounded-full bg-[#001743] text-white flex items-center justify-center shrink-0">
            <Loader2 size={14} className="animate-spin text-amber-300" />
          </span>
          <div className="text-left pr-1">
            <div className="text-[11.5px] font-bold text-[#001743] leading-tight">
              Đang định giá {formatPhoneNumber(activeJob.phoneNumber || "SIM")}
            </div>
            <div className="text-[10.5px] text-slate-500 font-mono">
              Bước {Math.max(1, activeJob.currentStep || 1)}/{activeJob.totalSteps || 5} · Bấm để xem
            </div>
          </div>
        </button>
      )}

      {/* Global Result Modal mở qua Portal ở document.body */}
      {modalOpen &&
        mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[1080] flex items-center justify-center bg-[#001743]/45 backdrop-blur-[3px] p-3 sm:p-4 animate-fade-in"
            onClick={(e) => e.target === e.currentTarget && handleCloseModalToBackground()}
            role="presentation"
          >
            <div
              ref={dialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-labelledby="global-valuation-modal-title"
              className="bg-white rounded-[20px] w-full max-w-[540px] shadow-[0_24px_60px_rgba(0,23,67,0.22)] border border-[#e2e8f4] animate-fade-up flex flex-col max-h-[90dvh] overflow-hidden outline-none"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 border-b border-[#e2e8f4] bg-white shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-[10px] bg-[#001743] text-white flex items-center justify-center shrink-0">
                    <Sparkles size={15} className="text-amber-300" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="global-valuation-modal-title"
                      className="text-[14px] font-extrabold text-[#001743] tracking-tight m-0 leading-tight truncate"
                    >
                      Kết quả Thẩm định AI{" "}
                      {modalResult?.formattedNumber ||
                        (modalPhone ? formatPhoneNumber(modalPhone) : "")}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium m-0 truncate">
                      Phân tích thế số · Phong thủy · Đối soát thị trường
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCloseModalToBackground}
                  className="p-1.5 rounded-full text-slate-400 hover:text-[#001743] hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  aria-label="Đóng kết quả thẩm định AI"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="px-4 py-3.5 sm:px-5 overflow-y-auto overscroll-contain flex-1 min-h-0 flex flex-col gap-3">
                {modalLoading && (
                  <ValuationProgressSteps
                    currentStep={modalStep}
                    statusMessage={modalStatusMessage}
                    jobId={modalJobId}
                    onRunInBackground={handleCloseModalToBackground}
                  />
                )}

                {modalError && !modalLoading && (
                  <div className="flex flex-col items-center gap-3 py-7 text-center rounded-[14px] border border-rose-200 bg-rose-50/40 px-4">
                    <div className="p-2.5 rounded-full bg-rose-100 text-rose-600">
                      <AlertCircle size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-rose-800 m-0">
                        Không thể hiển thị kết quả định giá
                      </p>
                      <p className="text-xs text-slate-600 mt-1 m-0">{modalError}</p>
                    </div>
                  </div>
                )}

                {modalResult && !modalLoading && (
                  <>
                    {/* SIM Banner */}
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-gradient-to-r from-[#001743] to-[#0b2a6b] rounded-[12px] text-white">
                      <div className="min-w-0">
                        <div className="text-[10px] text-blue-200 uppercase font-mono truncate">
                          {modalResult.detectedRhythmName || "Nhịp tối ưu"}{" "}
                          {modalResult.selectedRhythmValue
                            ? `(${modalResult.selectedRhythmValue})`
                            : ""}
                        </div>
                        <div className="text-base font-black font-mono tracking-wider tabular-nums">
                          {modalResult.formattedNumber || formatPhoneNumber(modalResult.phoneNumber)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] text-blue-200 uppercase">Tổng nút</div>
                        <div className="text-sm font-black text-amber-300 font-mono tabular-nums">
                          {modalResult.totalPoints}/10 điểm
                        </div>
                      </div>
                    </div>

                    {/* Inline Apply Error */}
                    {applyError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
                      >
                        <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{applyError}</span>
                      </div>
                    )}

                    {/* 3-Channel Pricing */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="p-2.5 rounded-[12px] border border-[#e2e8f4] bg-[#f7f9fd] text-center">
                        <div className="text-[10px] font-semibold text-slate-500">
                          Giá thợ thu mua
                        </div>
                        <div className="text-xs sm:text-[13px] font-black font-mono text-slate-700 mt-0.5 tabular-nums">
                          {formatVnd(modalResult.dealerPrice || modalResult.minPrice)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-[12px] border border-[#001743] bg-gradient-to-b from-[#0b2a6b] to-[#001743] text-center shadow-xs">
                        <div className="text-[10px] font-semibold text-blue-200">
                          Giá P2P đề xuất
                        </div>
                        <div className="text-xs sm:text-[13px] font-black font-mono text-amber-300 mt-0.5 tabular-nums">
                          {formatVnd(modalResult.p2pPrice || modalResult.suggestedPrice)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-[12px] border border-[#e2e8f4] bg-[#f7f9fd] text-center">
                        <div className="text-[10px] font-semibold text-slate-500">
                          Giá bán lẻ đại lý
                        </div>
                        <div className="text-xs sm:text-[13px] font-black font-mono text-[#001743] mt-0.5 tabular-nums">
                          {formatVnd(modalResult.retailPrice || modalResult.maxPrice)}
                        </div>
                      </div>
                    </div>

                    {/* Structure & Categories */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#f7f9fd] border border-[#dce4f2] text-[#001743] font-mono font-semibold">
                        {modalResult.prefixGroup} · {modalResult.middleGroup} ·{" "}
                        {modalResult.tailGroup}
                      </span>
                      {(modalResult.detectedCategories || []).map((cat) => (
                        <span
                          key={cat}
                          className="px-2.5 py-0.5 rounded-full bg-white text-[#001743] border border-[#d6e0f0] font-semibold"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>

                    {/* Collapsible AI Reasoning & Feng Shui */}
                    {(reasoningBullets.length > 0 || modalResult.fengShuiAnalysis) && (
                      <div className="rounded-[12px] border border-[#dce4f2] bg-white overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setShowDetail((prev) => !prev)}
                          aria-expanded={showDetail}
                          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#f7f9fd] hover:bg-[#eef3fb] transition-colors cursor-pointer text-xs font-bold text-[#001743]"
                        >
                          <span className="flex items-center gap-1.5">
                            <BadgeCheck size={14} className="text-[#0b2a6b] shrink-0" />
                            <span>Lập luận thẩm định &amp; phong thủy</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0b2a6b] bg-white border border-[#dce4f2] px-2.5 py-0.5 rounded-full shrink-0">
                            {showDetail ? "Thu gọn" : "Xem chi tiết"}
                            {showDetail ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </span>
                        </button>

                        {showDetail && (
                          <div className="p-3.5 space-y-3 border-t border-[#e2e8f4]">
                            {reasoningBullets.length > 0 && (
                              <ul className="space-y-1.5 m-0 p-0 list-none">
                                {reasoningBullets.map((bullet, idx) => (
                                  <li
                                    key={idx}
                                    className="flex items-start gap-2 text-[12px] text-slate-700 leading-relaxed bg-[#f7f9fd] p-2.5 rounded-[10px] border border-[#e8eef7]"
                                  >
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#0b2a6b] shrink-0 mt-1.5" />
                                    <span>{bullet}</span>
                                  </li>
                                ))}
                              </ul>
                            )}

                            {modalResult.fengShuiAnalysis && (
                              <div className="pt-2 border-t border-[#e8eef7]">
                                <div className="text-[10.5px] font-bold text-amber-800 uppercase tracking-wider mb-1.5">
                                  Ý nghĩa phong thủy &amp; quẻ số
                                </div>
                                <div className="p-2.5 bg-amber-50/70 rounded-[10px] border border-amber-200/80 text-[12px] text-amber-950 leading-relaxed">
                                  {modalResult.fengShuiAnalysis}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-3 sm:px-5 border-t border-[#e2e8f4] bg-[#f7f9fd] flex flex-wrap items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseModalToBackground}
                  className="px-4 py-2 border border-[#d6e0f0] bg-white hover:bg-slate-50 text-slate-700 rounded-full text-xs font-semibold transition-colors cursor-pointer"
                >
                  {modalLoading ? "Thu gọn chạy nền" : "Đóng"}
                </button>

                {modalResult && !modalLoading && canApplyValuation && (
                  appliedSuccess ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-4 py-2 text-xs font-bold text-emerald-700">
                      <CheckCircle2 size={14} /> Đã áp dụng giá AI vào SIM
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={applyingPrice}
                      onClick={() => void handleApplyFromGlobalModal()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-[#0b2a6b] to-[#001743] hover:from-[#123886] hover:to-[#041e52] px-5 py-2 text-xs font-bold text-white shadow-xs transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60"
                    >
                      {applyingPrice ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Check size={14} />
                      )}
                      <span>Áp dụng giá {formatVnd(modalResult.suggestedPrice)}</span>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
