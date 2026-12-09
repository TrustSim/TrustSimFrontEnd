"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Sparkles,
  RefreshCw,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  TrendingDown,
  Minus,
  BadgeCheck,
  AlertCircle,
  History,
} from "lucide-react";
import { OwnedSim } from "@/types/types";
import {
  aiValuationService,
  clearActiveBackgroundValuationJob,
  dispatchBackgroundValuationStart,
  getActiveBackgroundValuationJob,
  isValidGuid,
  saveActiveBackgroundValuationJob,
  setForegroundValuationKey,
  SimValuationDto,
} from "@/services/aiValuationService";
import { ToastMessage } from "@/components/ui/Toast";
import { useModalDialog } from "@/components/ui/useModalDialog";
import { SimValuationSortBy } from "@/types/api-filters";
import ValuationProgressSteps from "@/components/ai/ValuationProgressSteps";

interface AiValuationModalProps {
  sim: OwnedSim;
  onClose: () => void;
  onSimUpdated?: (updatedSim: OwnedSim) => void;
  addToast?: (t: Omit<ToastMessage, "id">) => void;
}

function getReasoningBullets(text?: string): string[] {
  if (!text) return [];
  return text
    .split(/(?<=[.?!;])\s+|\n+/)
    .map((s) => s.trim().replace(/^[-*•]\s*/, ""))
    .filter((s) => s.length > 5);
}

function PriceTierCard({
  label,
  value,
  highlight,
  accent,
}: {
  label: string;
  value?: number;
  highlight?: boolean;
  accent?: string;
}) {
  return (
    <div
      className={`p-2.5 rounded-[12px] border text-center transition-colors ${
        highlight
          ? "bg-gradient-to-b from-[#0b2a6b] to-[#001743] border-[#001743] shadow-xs"
          : "bg-[#f7f9fd] border-[#e2e8f4]"
      }`}
    >
      <div
        className={`text-[10px] font-semibold mb-0.5 ${
          highlight ? "text-blue-200" : "text-slate-500"
        }`}
      >
        {label}
      </div>
      <div
        className={`text-xs sm:text-[13px] font-black font-mono tabular-nums ${
          highlight ? "text-amber-300" : accent || "text-[#001743]"
        }`}
      >
        {value ? `${value.toLocaleString("vi-VN")} ₫` : "—"}
      </div>
    </div>
  );
}

export default function AiValuationModal({
  sim,
  onClose,
  onSimUpdated,
  addToast,
}: AiValuationModalProps) {
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<SimValuationDto | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [showDetail, setShowDetail] = useState(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const [applyingPrice, setApplyingPrice] = useState(false);
  const [appliedPrice, setAppliedPrice] = useState<number | null>(null);
  const [applyError, setApplyError] = useState("");
  const [history, setHistory] = useState<SimValuationDto[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [appliedFilter, setAppliedFilter] = useState<"" | "true" | "false">("");
  const [modelFilter, setModelFilter] = useState("");
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [progressMessage, setProgressMessage] = useState<string>(
    "Đang khởi tạo tác vụ định giá SSE..."
  );

  const streamAbortRef = useRef<AbortController | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const currentStepRef = useRef<number>(1);
  const progressMessageRef = useRef<string>("");
  const statusRef = useRef(status);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  // Đăng ký foreground key để BackgroundValuationManager không mở chồng modal hoặc toast trùng
  useEffect(() => {
    if (activeJobId) {
      setForegroundValuationKey(`job:${activeJobId}`);
    } else if (sim.id) {
      setForegroundValuationKey(`sim:${sim.id}`);
    }
    return () => {
      setForegroundValuationKey(null);
    };
  }, [activeJobId, sim.id]);

  const handleCloseWithBackgroundHandoff = useCallback(() => {
    const jobId = activeJobIdRef.current;
    if (statusRef.current === "loading" && jobId) {
      streamAbortRef.current?.abort();
      setForegroundValuationKey(null);
      const cleanPhone = sim.simNumber.replace(/\D/g, "");
      dispatchBackgroundValuationStart({
        jobId,
        phoneNumber: cleanPhone,
        simNumberId: sim.id,
        currentStep: currentStepRef.current || 1,
        totalSteps: 5,
        statusMessage: progressMessageRef.current || "Đang thẩm định SIM ở chế độ nền...",
        startedAt: Date.now(),
      });
      const infoToast = {
        type: "info" as const,
        title: `Đang định giá SIM ${sim.simNumber} chạy nền`,
        message: "Bạn có thể chuyển sang chức năng khác. Hệ thống sẽ thông báo ngay khi hoàn tất.",
        duration: 5000,
      };
      addToast?.(infoToast);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("trustsim_toast", { detail: infoToast }));
      }
    }
    onClose();
  }, [addToast, onClose, sim.id, sim.simNumber]);

  const { mounted, dialogRef } = useModalDialog({
    open: true,
    active: true,
    onClose: handleCloseWithBackgroundHandoff,
  });

  const handleToggleDetail = () => {
    setShowDetail((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => {
          detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 120);
      }
      return next;
    });
  };

  const reasoningBullets = React.useMemo(() => {
    if (!result) return [];
    const fromApi = getReasoningBullets(result.valuationReasoning);
    if (fromApi.length > 0) return fromApi;

    const list: string[] = [];
    if (result.detectedRhythmName) {
      list.push(
        `Cấu trúc số bóc tách theo ${result.detectedRhythmName}, tạo âm luật phát âm cân xứng và gia tăng tính nhận diện.`
      );
    }
    if (result.detectedCategories && result.detectedCategories.length > 0) {
      list.push(
        `Thế số đặc trưng: ${result.detectedCategories.join(", ")} mang lại ấn tượng nổi bật.`
      );
    }
    if (result.minPrice && result.maxPrice) {
      list.push(
        `Biên độ giá thị trường chuẩn từ ${result.minPrice.toLocaleString("vi-VN")} ₫ đến ${result.maxPrice.toLocaleString("vi-VN")} ₫ theo cơ sở dữ liệu viễn thông.`
      );
    }
    if (result.suggestedPrice) {
      list.push(
        `Mức giá P2P đề xuất ${result.suggestedPrice.toLocaleString("vi-VN")} ₫ được cân đối giữa tính thanh khoản và giá trị thực tế của SIM.`
      );
    }
    return list;
  }, [result]);

  const runValuation = useCallback(
    async (forceNew = false) => {
      streamAbortRef.current?.abort();
      const controller = new AbortController();
      streamAbortRef.current = controller;

      setStatus("loading");
      setResult(null);
      setErrorMsg("");
      setApplyError("");
      setAppliedPrice(null);
      setShowDetail(false);
      setCurrentStep(1);
      currentStepRef.current = 1;
      setProgressMessage("Đang khởi tạo phiên định giá 5 bước (SSE)...");
      progressMessageRef.current = "Đang khởi tạo phiên định giá 5 bước (SSE)...";

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "default"
      ) {
        Notification.requestPermission().catch(() => {});
      }

      const cleanPhone = sim.simNumber.replace(/\D/g, "");
      const existing = !forceNew ? getActiveBackgroundValuationJob() : null;
      const canResume = Boolean(
        existing?.jobId &&
          ((existing.simNumberId && existing.simNumberId === sim.id) ||
            (existing.phoneNumber && existing.phoneNumber.replace(/\D/g, "") === cleanPhone))
      );

      const handleJobStarted = (jobId: string) => {
        activeJobIdRef.current = jobId;
        setActiveJobId(jobId);
        setForegroundValuationKey(`job:${jobId}`);
        saveActiveBackgroundValuationJob({
          jobId,
          phoneNumber: cleanPhone,
          simNumberId: sim.id,
          currentStep: 1,
          totalSteps: 5,
          statusMessage: "Đang thẩm định...",
          startedAt: Date.now(),
        });
      };

      const handleProgress = (ev: {
        step?: number;
        message?: string;
        jobId?: string;
        totalSteps?: number;
      }) => {
        const nextStep = ev.step || 1;
        const nextMsg = ev.message || "Đang xử lý...";
        currentStepRef.current = nextStep;
        progressMessageRef.current = nextMsg;
        setCurrentStep(nextStep);
        setProgressMessage(nextMsg);
        if (ev.jobId) {
          activeJobIdRef.current = ev.jobId;
          setActiveJobId(ev.jobId);
          setForegroundValuationKey(`job:${ev.jobId}`);
          saveActiveBackgroundValuationJob({
            jobId: ev.jobId,
            phoneNumber: cleanPhone,
            simNumberId: sim.id,
            currentStep: nextStep,
            totalSteps: ev.totalSteps || 5,
            statusMessage: nextMsg,
            startedAt: Date.now(),
          });
        }
      };

      try {
        let res: SimValuationDto | null = null;
        if (canResume && existing) {
          handleJobStarted(existing.jobId);
          res = await aiValuationService.streamExistingJob(
            existing.jobId,
            { onJobStarted: handleJobStarted, onEvent: handleProgress },
            controller.signal
          );
        } else {
          res = await aiValuationService.streamEstimatePrice(
            { phoneNumber: cleanPhone, simNumberId: sim.id },
            { onJobStarted: handleJobStarted, onEvent: handleProgress },
            controller.signal
          );
        }

        if (!res) {
          res = await aiValuationService.estimatePrice({
            phoneNumber: cleanPhone,
            simNumberId: sim.id,
          });
        }

        clearActiveBackgroundValuationJob(activeJobIdRef.current || undefined);
        activeJobIdRef.current = null;
        setActiveJobId(null);
        setResult(res);
        setStatus("done");
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        clearActiveBackgroundValuationJob(activeJobIdRef.current || undefined);
        activeJobIdRef.current = null;
        setActiveJobId(null);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Không thể kết nối với hệ thống AI. Vui lòng thử lại."
        );
        setStatus("error");
      }
    },
    [sim.id, sim.simNumber]
  );

  // Tự động chạy thẩm định khi mở modal (hoặc nối lại job nền của đúng SIM)
  useEffect(() => {
    void runValuation(false);
    return () => {
      streamAbortRef.current?.abort();
    };
  }, [runValuation]);

  useEffect(() => {
    if (!isValidGuid(sim.id)) return;
    let active = true;
    setHistoryLoading(true);
    aiValuationService
      .getHistory(sim.id, {
        pageIndex: historyPage,
        pageSize: 5,
        appliedToSim: appliedFilter === "" ? undefined : appliedFilter === "true",
        aiModelName: modelFilter.trim() || undefined,
        sortBy: SimValuationSortBy.CreatedDate,
        sortOrder: "Desc",
      })
      .then((data) => {
        if (!active) return;
        setHistory(data.items);
        setHistoryTotalPages(Math.max(data.totalPages, 1));
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appliedFilter, historyPage, modelFilter, sim.id, result?.valuationId, historyRefreshKey]);

  const handleApplyPrice = async () => {
    if (!result?.suggestedPrice || applyingPrice) return;
    setApplyingPrice(true);
    setApplyError("");
    try {
      const { price: newPrice } = await aiValuationService.applySimValuationPrice({
        valuationId: result.valuationId,
        simNumberId: result.simNumberId || sim.id,
        phoneNumber: result.phoneNumber || sim.simNumber,
        suggestedPrice: result.suggestedPrice,
      });

      setAppliedPrice(newPrice);
      setResult((prev) => (prev ? { ...prev, appliedToSim: true } : prev));
      setHistoryRefreshKey((k) => k + 1);
      onSimUpdated?.({ ...sim, estimatedValue: newPrice });

      const toastPayload = {
        type: "success" as const,
        title: "Áp dụng định giá AI thành công",
        message: `Số SIM ${sim.simNumber} đã được cập nhật định giá: ${newPrice.toLocaleString("vi-VN")} ₫.`,
        duration: 4000,
      };
      addToast?.(toastPayload);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("trustsim_toast", { detail: toastPayload }));
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi lưu mức giá mới vào SIM.";
      setApplyError(message);
      const errPayload = {
        type: "error" as const,
        title: "Không thể áp dụng giá",
        message,
        duration: 5000,
      };
      addToast?.(errPayload);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("trustsim_toast", { detail: errPayload }));
      }
    } finally {
      setApplyingPrice(false);
    }
  };

  const effectiveCurrentPrice = appliedPrice ?? sim.estimatedValue;
  const isAlreadyApplied =
    appliedPrice !== null ||
    Boolean(result?.appliedToSim) ||
    (result?.suggestedPrice != null &&
      Math.round(result.suggestedPrice) === sim.estimatedValue &&
      sim.estimatedValue > 0);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[1070] flex items-center justify-center bg-[#001743]/45 backdrop-blur-[3px] p-3 sm:p-4 animate-fade-in"
      onClick={(e) => e.target === e.currentTarget && handleCloseWithBackgroundHandoff()}
      role="presentation"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-valuation-modal-title"
        className="bg-white rounded-[20px] w-full max-w-[540px] shadow-[0_24px_60px_rgba(0,23,67,0.22)] border border-[#e2e8f4] animate-fade-up flex flex-col max-h-[90dvh] overflow-hidden outline-none"
      >
        {/* ── Header (Compact) ── */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 border-b border-[#e2e8f4] bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[10px] bg-[#001743] text-white flex items-center justify-center shrink-0">
              <Sparkles size={15} className="text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3
                id="ai-valuation-modal-title"
                className="text-[14px] font-extrabold text-[#001743] tracking-tight m-0 leading-tight truncate"
              >
                Thẩm định AI — {sim.simNumber}
              </h3>
              <p className="text-[11px] text-slate-500 font-medium m-0 truncate">
                Phân tích thế số · Phong thủy · Đối soát thị trường
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseWithBackgroundHandoff}
            className="p-1.5 rounded-full text-slate-400 hover:text-[#001743] hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Đóng cửa sổ thẩm định AI"
          >
            <X size={18} />
          </button>
        </div>

        {/* ── Body (Scrollable) ── */}
        <div className="px-4 py-3.5 sm:px-5 overflow-y-auto overscroll-contain flex-1 min-h-0 flex flex-col gap-3">
          {/* SIM Info Bar */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-gradient-to-r from-[#001743] to-[#0b2a6b] rounded-[12px]">
            <div className="min-w-0">
              <div className="text-[10px] text-blue-200/90 font-mono uppercase tracking-wider truncate">
                {sim.carrier} · {sim.simType}
              </div>
              <div className="text-sm sm:text-base font-black text-white font-mono tracking-wider tabular-nums">
                {sim.simNumber}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] text-blue-200/90 font-mono uppercase">
                Định giá hiện tại
              </div>
              <div className="text-xs sm:text-sm font-bold text-amber-300 font-mono tabular-nums">
                {effectiveCurrentPrice > 0
                  ? `${effectiveCurrentPrice.toLocaleString("vi-VN")} ₫`
                  : "Chưa định giá"}
              </div>
            </div>
          </div>

          {/* ── Loading State (SSE 5 bước + Chạy nền) ── */}
          {status === "loading" && (
            <ValuationProgressSteps
              currentStep={currentStep}
              statusMessage={progressMessage}
              jobId={activeJobId}
              onRunInBackground={handleCloseWithBackgroundHandoff}
              backgroundDisabled={!activeJobId}
            />
          )}

          {/* ── Error State ── */}
          {status === "error" && (
            <div className="flex flex-col items-center gap-3 py-7 text-center rounded-[14px] border border-rose-200 bg-rose-50/40 px-4">
              <div className="p-2.5 rounded-full bg-rose-100 text-rose-600">
                <AlertCircle size={20} />
              </div>
              <div>
                <p className="text-sm font-bold text-rose-800 m-0">
                  Không thể thẩm định lúc này
                </p>
                <p className="text-xs text-slate-600 mt-1 m-0">{errorMsg}</p>
              </div>
              <button
                type="button"
                onClick={() => void runValuation(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#001743] text-white text-xs font-bold rounded-full transition-colors hover:bg-[#0b2a6b] cursor-pointer"
              >
                <RefreshCw size={13} />
                Thử lại
              </button>
            </div>
          )}

          {/* ── Result State ── */}
          {status === "done" && result && (
            <>
              {/* Main Price Summary */}
              <div className="p-3.5 bg-[#f7f9fd] rounded-[14px] border border-[#dce4f2]">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10.5px] text-slate-500 uppercase tracking-wider font-mono font-bold">
                    Giá AI đề xuất
                  </span>
                  {result.confidenceScore ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      <BadgeCheck size={12} className="text-emerald-600" />
                      Độ tin cậy: {Math.round(result.confidenceScore * 100)}%
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="text-2xl font-black text-[#E4011E] font-mono tracking-tight tabular-nums">
                    {result.suggestedPrice?.toLocaleString("vi-VN")}{" "}
                    <span className="text-base">₫</span>
                  </div>

                  {sim.estimatedValue > 0 && result.suggestedPrice ? (
                    <div
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums ${
                        result.suggestedPrice > sim.estimatedValue
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : result.suggestedPrice < sim.estimatedValue
                            ? "bg-rose-50 text-rose-700 border border-rose-200"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {result.suggestedPrice > sim.estimatedValue ? (
                        <TrendingUp size={11} />
                      ) : result.suggestedPrice < sim.estimatedValue ? (
                        <TrendingDown size={11} />
                      ) : (
                        <Minus size={11} />
                      )}
                      <span>
                        {result.suggestedPrice > sim.estimatedValue
                          ? "+"
                          : result.suggestedPrice < sim.estimatedValue
                            ? "-"
                            : ""}
                        {Math.abs(result.suggestedPrice - sim.estimatedValue).toLocaleString(
                          "vi-VN"
                        )}{" "}
                        ₫
                      </span>
                    </div>
                  ) : null}
                </div>

                {(result.minPrice || result.maxPrice) ? (
                  <div className="text-[11px] text-slate-500 font-mono mt-2 pt-2 border-t border-[#e2e8f4] flex flex-wrap items-center justify-between gap-1">
                    <span>Khoảng thị trường:</span>
                    <strong className="text-[#001743] font-semibold tabular-nums">
                      {result.minPrice?.toLocaleString("vi-VN") ?? "—"} ₫ –{" "}
                      {result.maxPrice?.toLocaleString("vi-VN") ?? "—"} ₫
                    </strong>
                  </div>
                ) : null}
              </div>

              {/* Inline Apply Error Banner */}
              {applyError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[12px] border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
                >
                  <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{applyError}</span>
                </div>
              )}

              {/* 3 Tier Price Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <PriceTierCard
                  label="Giá bán lẻ (Retail)"
                  value={result.retailPrice || Math.round((result.suggestedPrice || 0) * 1.15)}
                />
                <PriceTierCard
                  label="Giá người dùng (P2P)"
                  value={result.p2pPrice || result.suggestedPrice}
                  highlight
                />
                <PriceTierCard
                  label="Giá thu mua đại lý"
                  value={result.dealerPrice || Math.round((result.suggestedPrice || 0) * 0.75)}
                  accent="text-slate-600"
                />
              </div>

              {/* Detected Rhythm & Categories */}
              {(result.detectedRhythmName || (result.detectedCategories?.length ?? 0) > 0) && (
                <div className="flex items-center gap-1.5 px-3 py-2 bg-[#f7f9fd] rounded-[12px] border border-[#e2e8f4] flex-wrap">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider shrink-0 mr-1">
                    Thế số:
                  </span>
                  {result.detectedRhythmName && (
                    <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-full text-[11px] font-bold">
                      Nhịp: {result.detectedRhythmName}
                    </span>
                  )}
                  {result.detectedCategories?.map((cat, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 bg-white text-[#001743] border border-[#d6e0f0] rounded-full text-[11px] font-semibold"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              )}

              {/* Collapsible Detailed Analysis & Feng Shui */}
              <div
                ref={detailRef}
                className="rounded-[12px] border border-[#dce4f2] bg-white overflow-hidden"
              >
                <button
                  type="button"
                  onClick={handleToggleDetail}
                  aria-expanded={showDetail}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#f7f9fd] hover:bg-[#eef3fb] transition-colors cursor-pointer text-xs font-bold text-[#001743]"
                >
                  <span className="flex items-center gap-2 text-left">
                    <Sparkles size={13} className="text-[#0b2a6b] shrink-0" />
                    <span>Phân tích chuyên sâu &amp; phong thủy</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0b2a6b] bg-white border border-[#dce4f2] px-2.5 py-0.5 rounded-full shrink-0">
                    {showDetail ? "Thu gọn" : "Xem chi tiết"}
                    {showDetail ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </span>
                </button>

                {showDetail && (
                  <div className="p-3.5 bg-white space-y-3 border-t border-[#e2e8f4]">
                    <div>
                      <div className="text-[10.5px] font-bold text-[#001743] uppercase tracking-wider mb-1.5">
                        Cơ sở định giá từ AI
                      </div>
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
                    </div>

                    <div className="pt-2.5 border-t border-[#e8eef7]">
                      <div className="text-[10.5px] font-bold text-amber-800 uppercase tracking-wider mb-1.5">
                        Ý nghĩa phong thủy &amp; quẻ số
                      </div>
                      <div className="p-2.5 bg-amber-50/70 rounded-[10px] border border-amber-200/80 text-[12px] text-amber-950 leading-relaxed">
                        {result.fengShuiAnalysis ||
                          "Dãy số mang năng lượng ngũ hành cân bằng, quẻ dịch số học hài hòa hỗ trợ tốt cho giao tiếp kinh doanh và phát triển lâu dài."}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Valuation History */}
              <section
                className="rounded-[12px] border border-[#e2e8f4] bg-white p-3"
                aria-labelledby="valuation-history-title"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4
                    id="valuation-history-title"
                    className="m-0 flex items-center gap-1.5 text-xs font-bold text-[#001743]"
                  >
                    <History className="size-3.5" />
                    Lịch sử thẩm định
                  </h4>
                  <div className="flex gap-1.5">
                    <select
                      value={appliedFilter}
                      onChange={(event) => {
                        setAppliedFilter(event.target.value as typeof appliedFilter);
                        setHistoryPage(1);
                      }}
                      aria-label="Lọc trạng thái áp dụng"
                      className="min-h-8 rounded-lg border border-[#d6e0f0] bg-white px-2 text-[11px] text-slate-700"
                    >
                      <option value="">Tất cả</option>
                      <option value="true">Đã áp dụng</option>
                      <option value="false">Chưa áp dụng</option>
                    </select>
                    <input
                      value={modelFilter}
                      onChange={(event) => {
                        setModelFilter(event.target.value);
                        setHistoryPage(1);
                      }}
                      aria-label="Lọc theo mô hình AI"
                      placeholder="Mô hình AI"
                      className="min-h-8 w-24 rounded-lg border border-[#d6e0f0] px-2 text-[11px] text-slate-700"
                    />
                  </div>
                </div>
                {historyLoading ? (
                  <div className="py-4 text-center text-[11px] text-slate-500">
                    Đang tải lịch sử…
                  </div>
                ) : history.length === 0 ? (
                  <div className="py-4 text-center text-[11px] text-slate-500">
                    Chưa có lần thẩm định phù hợp.
                  </div>
                ) : (
                  <div className="mt-2 divide-y divide-slate-100">
                    {history.map((item) => (
                      <div
                        key={item.valuationId}
                        className="flex items-center justify-between gap-3 py-2 text-[11px]"
                      >
                        <span className="min-w-0">
                          <strong className="block text-[#001743] font-mono tabular-nums">
                            {item.suggestedPrice.toLocaleString("vi-VN")} ₫
                          </strong>
                          <span className="text-slate-500 block truncate">
                            {item.aiModelName || "AI"} ·{" "}
                            {item.createdDate
                              ? new Date(item.createdDate).toLocaleString("vi-VN")
                              : "—"}
                          </span>
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-semibold shrink-0 ${
                            item.appliedToSim
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 bg-slate-50 text-slate-600"
                          }`}
                        >
                          {item.appliedToSim ? "Đã áp dụng" : "Tham khảo"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {historyTotalPages > 1 ? (
                  <div className="mt-2 flex items-center justify-end gap-2 text-[11px] text-slate-500">
                    <button
                      type="button"
                      disabled={historyPage <= 1}
                      onClick={() => setHistoryPage((page) => page - 1)}
                      className="min-h-8 rounded-lg border border-slate-200 px-2.5 disabled:opacity-40 cursor-pointer"
                    >
                      Trước
                    </button>
                    <span>
                      {historyPage}/{historyTotalPages}
                    </span>
                    <button
                      type="button"
                      disabled={historyPage >= historyTotalPages}
                      onClick={() => setHistoryPage((page) => page + 1)}
                      className="min-h-8 rounded-lg border border-slate-200 px-2.5 disabled:opacity-40 cursor-pointer"
                    >
                      Sau
                    </button>
                  </div>
                ) : null}
              </section>
            </>
          )}
        </div>

        {/* ── Footer (Compact & Responsive) ── */}
        <div className="px-4 py-3 sm:px-5 border-t border-[#e2e8f4] bg-[#f7f9fd] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCloseWithBackgroundHandoff}
            className="px-4 py-2 border border-[#d6e0f0] bg-white hover:bg-slate-50 text-slate-700 rounded-full text-xs font-semibold transition-colors cursor-pointer"
          >
            {status === "loading" && activeJobId ? "Thu gọn chạy nền" : "Đóng"}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {status === "done" && (
              <button
                type="button"
                disabled={applyingPrice}
                onClick={() => void runValuation(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#d6e0f0] bg-white hover:bg-slate-50 text-[#001743] rounded-full text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={12} />
                Thẩm định lại
              </button>
            )}

            {status === "done" && result?.suggestedPrice ? (
              isAlreadyApplied ? (
                <span className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-xs font-bold">
                  <CheckCircle2 size={13} />
                  Đã áp dụng định giá
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleApplyPrice()}
                  disabled={applyingPrice}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-gradient-to-b from-[#0b2a6b] to-[#001743] hover:from-[#123886] hover:to-[#041e52] text-white rounded-full text-xs font-bold shadow-xs transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60"
                >
                  {applyingPrice ? (
                    <RefreshCw size={13} className="animate-spin" />
                  ) : (
                    <Check size={13} />
                  )}
                  Áp dụng định giá AI
                </button>
              )
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
