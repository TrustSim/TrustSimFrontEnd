"use client";

import React from "react";
import { CheckCircle2, Loader2, Sparkles, XCircle, Clock } from "lucide-react";
import { VALUATION_STEP_LABELS } from "@/services/aiValuationService";

interface ValuationProgressStepsProps {
  currentStep: number;
  totalSteps?: number;
  statusMessage?: string;
  jobId?: string | null;
  hasError?: boolean;
  isCompleted?: boolean;
  onRunInBackground?: () => void;
  backgroundDisabled?: boolean;
}

export default function ValuationProgressSteps({
  currentStep,
  totalSteps = 5,
  statusMessage,
  jobId,
  hasError = false,
  isCompleted = false,
  onRunInBackground,
  backgroundDisabled = false,
}: ValuationProgressStepsProps) {
  const safeStep = Math.max(0, Math.min(totalSteps, currentStep));

  return (
    <div className="rounded-2xl border border-indigo-100 bg-gradient-to-b from-indigo-50/50 to-white p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#001743] text-white flex items-center justify-center shrink-0">
            {isCompleted ? (
              <CheckCircle2 size={15} className="text-emerald-400" />
            ) : hasError ? (
              <XCircle size={15} className="text-rose-400" />
            ) : (
              <Sparkles size={14} className="animate-pulse text-amber-300" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#001743] truncate">
              {statusMessage || "AI đang thẩm định đa chiều theo thời gian thực..."}
            </p>
            {jobId && (
              <p className="text-[10px] font-mono text-slate-400">
                Mã phiên: {jobId.slice(0, 8)}...
              </p>
            )}
          </div>
        </div>
        <span className="shrink-0 text-[11px] font-bold font-mono px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
          {isCompleted ? `${totalSteps}/${totalSteps}` : `${Math.max(1, safeStep)}/${totalSteps}`}
        </span>
      </div>

      {/* 5-step progress list */}
      <ol className="space-y-1.5">
        {VALUATION_STEP_LABELS.map((label, idx) => {
          const stepNum = idx + 1;
          const isStepError = hasError && stepNum === Math.max(1, safeStep);
          const isDone = isCompleted || (!hasError && stepNum < safeStep);
          const isActive = !isCompleted && !hasError && (stepNum === safeStep || (safeStep === 0 && stepNum === 1));

          return (
            <li
              key={label}
              className={`flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-[11.5px] transition-colors ${
                isStepError
                  ? "bg-rose-50 text-rose-700 font-semibold border border-rose-200"
                  : isDone
                    ? "bg-emerald-50/70 text-emerald-800 font-medium"
                    : isActive
                      ? "bg-white text-[#001743] font-bold border border-indigo-200 shadow-2xs"
                      : "text-slate-400"
              }`}
            >
              <span className="shrink-0">
                {isStepError ? (
                  <XCircle size={14} className="text-rose-500" />
                ) : isDone ? (
                  <CheckCircle2 size={14} className="text-emerald-600" />
                ) : isActive ? (
                  <Loader2 size={14} className="animate-spin text-indigo-600" />
                ) : (
                  <Clock size={14} className="text-slate-300" />
                )}
              </span>
              <span className="truncate">
                Bước {stepNum}/{totalSteps}: {label}
              </span>
            </li>
          );
        })}
      </ol>

      {onRunInBackground && !isCompleted && !hasError && (
        <div className="pt-1 flex items-center justify-between gap-2 border-t border-slate-100">
          <span className="text-[11px] text-slate-500">
            Bạn có thể thu gọn để dùng chức năng khác, hệ thống sẽ báo khi xong.
          </span>
          <button
            type="button"
            disabled={backgroundDisabled}
            onClick={onRunInBackground}
            className="shrink-0 rounded-lg border border-[#001743]/20 bg-white hover:bg-slate-50 px-3 py-1.5 text-[11.5px] font-bold text-[#001743] transition-colors cursor-pointer disabled:opacity-50"
          >
            Chạy nền &amp; đóng
          </button>
        </div>
      )}
    </div>
  );
}
