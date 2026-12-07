"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BadgeCheck,
  Check,
  CheckCircle2,
  Loader2,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { ApiError } from "@/services/apiClient";
import {
  aiValuationService,
  clearActiveBackgroundValuationJob,
  getActiveBackgroundValuationJob,
  saveActiveBackgroundValuationJob,
  VALUATION_BACKGROUND_START_EVENT,
  VALUATION_OPEN_RESULT_EVENT,
  VALUATION_SIM_APPLIED_EVENT,
  type ActiveBackgroundValuationJob,
  type OpenValuationResultPayload,
  type SimValuationDto,
} from "@/services/aiValuationService";
import { authService } from "@/services/authService";
import { notificationHubService } from "@/services/notificationHubService";
import { extractValuationNotificationInfo } from "@/services/notificationService";
import { formatPhoneNumber } from "@/services/simService";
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
  const [modalPhone, setModalPhone] = useState<string>("");
  const [modalLoading, setModalLoading] = useState(false);
  const [modalStep, setModalStep] = useState(1);
  const [modalStatusMessage, setModalStatusMessage] = useState("");
  const [modalResult, setModalResult] = useState<SimValuationDto | null>(null);
  const [modalError, setModalError] = useState("");
  const [applyingPrice, setApplyingPrice] = useState(false);
  const [appliedSuccess, setAppliedSuccess] = useState(false);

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
      setModalPhone(payload.phoneNumber || payload.result?.phoneNumber || "");
      setModalError("");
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
        setModalPhone(resolvedPhone);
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
                  simNumberId: status.simNumberId || payload.simNumberId,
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

      // Browser Notification nếu người dùng đang ở tab trình duyệt khác và đã cấp quyền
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
              message: st.errorMessage || "Hệ thống AI chưa thể thẩm định lúc này. Vui lòng thử lại.",
              phoneNumber: phone,
            });
            return;
          }

          const updated: ActiveBackgroundValuationJob = {
            ...job,
            phoneNumber: phone,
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

  const handleCloseModalToBackground = () => {
    stopModalStream();
    setModalOpen(false);
    if (modalLoading && modalJobId && !modalResult && !modalError) {
      startPollingJob({
        jobId: modalJobId,
        phoneNumber: modalPhone,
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
  };

  const handleApplyFromGlobalModal = async () => {
    if (!modalResult?.valuationId || applyingPrice) return;
    setApplyingPrice(true);
    try {
      await aiValuationService.applyValuationPrice(modalResult.valuationId);
      setAppliedSuccess(true);
      const newPrice = Math.round(modalResult.suggestedPrice);
      dispatchGlobalToast({
        type: "success",
        title: "Áp dụng định giá AI thành công",
        message: `Số SIM ${modalResult.formattedNumber || formatPhoneNumber(modalResult.phoneNumber)} đã được cập nhật giá ${newPrice.toLocaleString("vi-VN")} ₫.`,
        duration: 4500,
      });
      window.dispatchEvent(
        new CustomEvent(VALUATION_SIM_APPLIED_EVENT, {
          detail: {
            simNumberId: modalResult.simNumberId,
            phoneNumber: modalResult.phoneNumber,
            price: newPrice,
          },
        })
      );
    } catch (err) {
      dispatchGlobalToast({
        type: "error",
        title: "Không thể áp dụng giá",
        message: err instanceof Error ? err.message : "Đã xảy ra lỗi khi lưu mức giá mới.",
        duration: 5000,
      });
    } finally {
      setApplyingPrice(false);
    }
  };

  const canApplyValuation = Boolean(
    authService.isAuthenticated() &&
      modalResult?.valuationId &&
      modalResult?.simNumberId &&
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
        modalResult.valuationId
      )
  );

  return (
    <>
      {/* Floating Status Pill khi có job định giá chạy nền & modal đang đóng */}
      {activeJob && !modalOpen && (
        <button
          type="button"
          onClick={() =>
            void openResultModal({
              jobId: activeJob.jobId,
              phoneNumber: activeJob.phoneNumber,
              simNumberId: activeJob.simNumberId,
            })
          }
          className="fixed bottom-5 left-5 z-[950] flex items-center gap-2.5 rounded-full border border-indigo-200 bg-white/95 backdrop-blur-md px-3.5 py-2 shadow-[0_8px_28px_rgba(0,23,67,0.16)] hover:border-[#001743] transition-all cursor-pointer group"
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

      {/* Global Result Modal mở được từ Toast / Chuông thông báo / Floating Pill ở bất kỳ trang nào */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[10050] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-fade-in"
          onClick={(e) => e.target === e.currentTarget && handleCloseModalToBackground()}
        >
          <div className="bg-white rounded-[20px] w-full max-w-[540px] shadow-2xl border border-slate-100 flex flex-col max-h-[92vh] overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-[8px] bg-gradient-to-br from-violet-500 via-indigo-500 to-blue-500 shadow-sm">
                  <Sparkles size={15} className="text-white" />
                </div>
                <div>
                  <h3 className="text-[14px] font-black text-[#001743] tracking-tight m-0 leading-tight">
                    Kết quả Thẩm định AI{" "}
                    {modalResult?.formattedNumber || (modalPhone ? formatPhoneNumber(modalPhone) : "")}
                  </h3>
                  <span className="text-[11px] text-slate-400 font-medium">
                    Phân tích thế số · Phong thủy · Đối soát thị trường
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseModalToBackground}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:px-5 overflow-y-auto flex-1 min-h-0 space-y-3">
              {modalLoading && (
                <ValuationProgressSteps
                  currentStep={modalStep}
                  statusMessage={modalStatusMessage}
                  jobId={modalJobId}
                  onRunInBackground={handleCloseModalToBackground}
                />
              )}

              {modalError && !modalLoading && (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <div className="p-3 rounded-full bg-rose-50 text-rose-500">
                    <Zap size={22} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-rose-700">Không thể hiển thị kết quả định giá</p>
                    <p className="text-xs text-slate-500 mt-1">{modalError}</p>
                  </div>
                </div>
              )}

              {modalResult && !modalLoading && (
                <>
                  {/* SIM Banner */}
                  <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-gradient-to-r from-[#001743] to-[#00266B] rounded-xl text-white">
                    <div>
                      <div className="text-[10px] text-blue-200 uppercase font-mono">
                        {modalResult.detectedRhythmName || "Nhịp tối ưu"}{" "}
                        {modalResult.selectedRhythmValue ? `(${modalResult.selectedRhythmValue})` : ""}
                      </div>
                      <div className="text-base font-black font-mono tracking-wider">
                        {modalResult.formattedNumber || formatPhoneNumber(modalResult.phoneNumber)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-blue-200 uppercase">Tổng nút</div>
                      <div className="text-sm font-black text-amber-300 font-mono">
                        {modalResult.totalPoints}/10 điểm
                      </div>
                    </div>
                  </div>

                  {/* 3-Channel Pricing */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/80 text-center">
                      <div className="text-[10px] font-semibold text-slate-400">Giá thợ thu mua</div>
                      <div className="text-xs sm:text-[13px] font-black font-mono text-slate-700 mt-0.5">
                        {formatVnd(modalResult.dealerPrice || modalResult.minPrice)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl border border-blue-800/40 bg-gradient-to-br from-[#001743] to-[#00266B] text-center shadow-sm">
                      <div className="text-[10px] font-semibold text-blue-200">Giá P2P đề xuất</div>
                      <div className="text-xs sm:text-[13px] font-black font-mono text-amber-300 mt-0.5">
                        {formatVnd(modalResult.p2pPrice || modalResult.suggestedPrice)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl border border-slate-100 bg-slate-50/80 text-center">
                      <div className="text-[10px] font-semibold text-slate-400">Giá bán lẻ đại lý</div>
                      <div className="text-xs sm:text-[13px] font-black font-mono text-emerald-700 mt-0.5">
                        {formatVnd(modalResult.retailPrice || modalResult.maxPrice)}
                      </div>
                    </div>
                  </div>

                  {/* Structure & Categories */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono font-semibold">
                      {modalResult.prefixGroup} · {modalResult.middleGroup} · {modalResult.tailGroup}
                    </span>
                    {(modalResult.detectedCategories || []).map((cat) => (
                      <span
                        key={cat}
                        className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70 font-semibold"
                      >
                        {cat}
                      </span>
                    ))}
                  </div>

                  {/* AI Reasoning */}
                  {modalResult.valuationReasoning && (
                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#001743]">
                        <BadgeCheck size={14} className="text-indigo-600" />
                        <span>Lập luận thẩm định AI</span>
                      </div>
                      <ul className="space-y-1 text-xs text-slate-600 leading-relaxed list-disc pl-4">
                        {getReasoningBullets(modalResult.valuationReasoning).map((bullet, idx) => (
                          <li key={idx}>{bullet}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Apply Price Action (nếu SIM thuộc kho của user) */}
                  {canApplyValuation && (
                    <div className="pt-1 flex justify-end gap-2">
                      {appliedSuccess ? (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-bold text-emerald-700">
                          <CheckCircle2 size={14} /> Đã áp dụng giá AI vào số SIM
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={applyingPrice}
                          onClick={() => void handleApplyFromGlobalModal()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#001743] hover:bg-[#00266B] px-4 py-2 text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {applyingPrice ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Check size={14} />
                          )}
                          <span>Áp dụng giá {formatVnd(modalResult.suggestedPrice)} vào SIM</span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
