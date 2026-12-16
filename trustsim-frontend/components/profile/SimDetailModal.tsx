"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Smartphone,
  ShieldCheck,
  Check,
  Clock,
  Gavel,
  Pencil,
  Trash2,
  Calendar,
  Layers,
  Sparkles,
} from "lucide-react";
import { getOwnedSimLifecycleMeta, OwnedSim } from "../../types/types";
import { ToastMessage } from "@/components/ui/Toast";
import { useModalDialog } from "@/components/ui/useModalDialog";
import {
  VALUATION_SIM_APPLIED_EVENT,
  type ValuationSimAppliedDetail,
} from "@/services/aiValuationService";
import AiValuationModal from "./AiValuationModal";

interface SimDetailModalProps {
  sim: OwnedSim;
  onClose: () => void;
  onOpenVerify: (sim: OwnedSim) => void;
  onOpenUpdate: (sim: OwnedSim) => void;
  onOpenDelete: (sim: OwnedSim) => void;
  onOpenCreateAuction: (sim: OwnedSim) => void;
  onSimUpdated?: (updatedSim: OwnedSim) => void;
  addToast?: (t: Omit<ToastMessage, "id">) => void;
}

export default function SimDetailModal({
  sim,
  onClose,
  onOpenVerify,
  onOpenUpdate,
  onOpenDelete,
  onOpenCreateAuction,
  onSimUpdated,
  addToast,
}: SimDetailModalProps) {
  const isOwnerVerified = sim.ownershipStatus === "VERIFIED_OWNER";
  const lifecycle = getOwnedSimLifecycleMeta(sim);
  const [currentEstimatedValue, setCurrentEstimatedValue] = useState<number>(sim.estimatedValue || 0);
  const [showAiModal, setShowAiModal] = useState<boolean>(false);

  const { mounted, dialogRef } = useModalDialog({
    open: true,
    active: !showAiModal,
    onClose,
  });

  useEffect(() => {
    setCurrentEstimatedValue(sim.estimatedValue || 0);
  }, [sim.id, sim.estimatedValue]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const cleanSimPhone = sim.simNumber.replace(/\D/g, "");
    const handleApplied = (event: Event) => {
      const detail = (event as CustomEvent<ValuationSimAppliedDetail>).detail;
      if (!detail || typeof detail.price !== "number") return;
      const cleanEventPhone = (detail.phoneNumber || "").replace(/\D/g, "");
      const matchedId = Boolean(detail.simNumberId && detail.simNumberId === sim.id);
      const matchedPhone = Boolean(cleanEventPhone && cleanEventPhone === cleanSimPhone);
      if (matchedId || matchedPhone) {
        setCurrentEstimatedValue(detail.price);
      }
    };
    window.addEventListener(VALUATION_SIM_APPLIED_EVENT, handleApplied);
    return () => window.removeEventListener(VALUATION_SIM_APPLIED_EVENT, handleApplied);
  }, [sim.id, sim.simNumber]);

  const effectiveSim: OwnedSim = {
    ...sim,
    estimatedValue: currentEstimatedValue,
  };

  if (!mounted || typeof document === "undefined") return null;

  return (
    <>
      {createPortal(
        <div
          className={`fixed inset-0 z-[1050] flex items-center justify-center bg-[#001743]/45 backdrop-blur-[3px] p-3 sm:p-4 animate-fade-in ${
            showAiModal ? "invisible pointer-events-none" : ""
          }`}
          aria-hidden={showAiModal}
          onClick={(e) => {
            if (!showAiModal && e.target === e.currentTarget) onClose();
          }}
          role="presentation"
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal={!showAiModal}
            aria-labelledby="sim-detail-modal-title"
            className="bg-white rounded-[20px] w-full max-w-[540px] shadow-[0_24px_60px_rgba(0,23,67,0.22)] border border-[#e2e8f4] animate-fade-up flex flex-col max-h-[90dvh] overflow-hidden outline-none"
          >
            {/* Header Modal */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 border-b border-[#e2e8f4] bg-white shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <img src="/logo/S-Logo.png" alt="TrustSIM" className="w-7 h-7 object-contain shrink-0" />
                <div className="min-w-0">
                  <h3
                    id="sim-detail-modal-title"
                    className="text-[15px] font-extrabold text-[#001743] tracking-tight m-0 leading-tight truncate"
                  >
                    Thông tin chi tiết số SIM
                  </h3>
                  <span className="text-[11px] text-slate-500 font-medium block truncate">
                    Kho tài sản số cá nhân
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-full text-slate-400 hover:text-[#001743] hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                aria-label="Đóng chi tiết số SIM"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 min-h-0 flex flex-col gap-3.5">
              {/* Hero SIM Card */}
              <div className="p-4 bg-gradient-to-br from-[#001743] via-[#0b2a6b] to-[#010B1B] rounded-[16px] text-white relative overflow-hidden shadow-md">
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    backgroundImage:
                      "radial-gradient(rgba(255, 255, 255, 0.07) 1.2px, transparent 1.2px)",
                    backgroundSize: "16px 16px",
                    pointerEvents: "none",
                  }}
                />

                <div className="relative z-10 flex items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                    {sim.carrier}
                  </span>
                  {isOwnerVerified ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                      <Check size={11} strokeWidth={2.5} /> Đã xác thực chính chủ
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                      <Clock size={11} strokeWidth={2} /> Chưa xác thực chính chủ
                    </span>
                  )}
                </div>

                <div className="relative z-10 text-center py-1.5">
                  <div className="text-2xl sm:text-3xl font-black font-mono tracking-wider text-white tabular-nums">
                    {sim.simNumber}
                  </div>
                  {sim.formatRhythmName && (
                    <div className="mt-1.5">
                      <span className="inline-flex items-center px-3 py-0.5 rounded-full text-[11px] font-medium bg-white/10 text-amber-300 border border-white/15">
                        Thế số: {sim.formatRhythmName}
                      </span>
                    </div>
                  )}
                </div>

                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-3 mt-2 border-t border-white/15 text-xs">
                  <div>
                    <span className="text-blue-200 block text-[10px] uppercase tracking-wider font-mono">
                      Định giá ước tính:
                    </span>
                    <span className="text-lg font-extrabold text-amber-300 font-mono tabular-nums">
                      {currentEstimatedValue > 0
                        ? `${currentEstimatedValue.toLocaleString("vi-VN")} ₫`
                        : "Chưa định giá"}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={!lifecycle.canMutate}
                    onClick={() => lifecycle.canMutate && setShowAiModal(true)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 border rounded-full text-xs font-bold transition-colors ${
                      lifecycle.canMutate
                        ? "bg-white/15 hover:bg-white/25 border-white/25 text-white cursor-pointer active:scale-[0.98]"
                        : "bg-white/5 border-white/10 text-white/40 cursor-not-allowed"
                    }`}
                    title={
                      lifecycle.canMutate
                        ? "Mở bảng thẩm định AI chuyên sâu cho số SIM này"
                        : `Không thể áp giá khi SIM đang ${lifecycle.label.toLowerCase()}`
                    }
                  >
                    <Sparkles size={12} className="text-amber-300" />
                    <span>Thẩm định AI</span>
                  </button>
                </div>
              </div>

              {/* Detailed Info Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 bg-[#f7f9fd] rounded-[12px] border border-[#e2e8f4]">
                  <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1 mb-1">
                    <Smartphone size={13} />
                    <span>Loại thuê bao</span>
                  </div>
                  <div className="text-xs font-bold text-[#001743]">{sim.simType}</div>
                </div>

                <div className="p-3 bg-[#f7f9fd] rounded-[12px] border border-[#e2e8f4]">
                  <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1 mb-1">
                    <Layers size={13} />
                    <span>Nguồn gốc sở hữu</span>
                  </div>
                  <div className="text-xs font-bold text-[#001743]">
                    {sim.acquiredFrom === "PLATFORM_AUCTION" ? "Trúng đấu giá sàn" : "Tự thêm cá nhân"}
                  </div>
                </div>

                <div className="p-3 bg-[#f7f9fd] rounded-[12px] border border-[#e2e8f4]">
                  <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1 mb-1">
                    <Calendar size={13} />
                    <span>Ngày thêm vào kho</span>
                  </div>
                  <div className="text-xs font-bold text-[#001743]">{sim.createdDate}</div>
                </div>

                <div className="p-3 bg-[#f7f9fd] rounded-[12px] border border-[#e2e8f4]">
                  <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1 mb-1">
                    <Gavel size={13} />
                    <span>Trạng thái sàn</span>
                  </div>
                  <div className="text-xs font-bold text-[#001743]">
                    {lifecycle.label}
                  </div>
                </div>
              </div>

              {/* Categories Badges if any */}
              {sim.categoryNames && sim.categoryNames.length > 0 && (
                <div className="p-3 bg-[#f7f9fd] rounded-[12px] border border-[#e2e8f4]">
                  <div className="text-[11px] text-slate-500 font-medium mb-1.5">
                    Thể loại số SIM
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {sim.categoryNames.map((c, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-0.5 bg-white text-[#001743] border border-[#d6e0f0] rounded-full text-[11px] font-semibold"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Verification Callout if unverified */}
              {!isOwnerVerified && (
                <div className="p-3 bg-amber-50/70 rounded-[12px] border border-amber-200/80 flex items-center justify-between gap-3 text-xs text-amber-950">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={16} className="text-amber-600 shrink-0" />
                    <span>SIM cần xác thực chính chủ với nhà mạng để mở phiên đấu giá.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenVerify(effectiveSim);
                    }}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-full text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                  >
                    Xác thực ngay
                  </button>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-4 py-3 sm:px-5 border-t border-[#e2e8f4] bg-[#f7f9fd] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!lifecycle.canMutate}
                  onClick={() => {
                    if (!lifecycle.canMutate) return;
                    onClose();
                    onOpenUpdate(effectiveSim);
                  }}
                  className={`inline-flex items-center gap-1 px-3 py-2 border rounded-full text-xs font-semibold transition-colors ${
                    lifecycle.canMutate
                      ? "border-[#d6e0f0] bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                      : "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed"
                  }`}
                  title={lifecycle.canMutate ? "Chỉnh sửa thông tin SIM" : `Không thể sửa khi SIM đang ${lifecycle.label.toLowerCase()}`}
                >
                  <Pencil size={13} />
                  <span>Sửa</span>
                </button>
                <button
                  type="button"
                  disabled={!lifecycle.canMutate}
                  onClick={() => {
                    if (!lifecycle.canMutate) return;
                    onClose();
                    onOpenDelete(effectiveSim);
                  }}
                  className={`inline-flex items-center gap-1 px-3 py-2 border rounded-full text-xs font-semibold transition-colors ${
                    lifecycle.canMutate
                      ? "border-rose-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer"
                      : "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed"
                  }`}
                  title={lifecycle.canMutate ? "Xóa SIM khỏi kho" : `Không thể xóa khi SIM đang ${lifecycle.label.toLowerCase()}`}
                >
                  <Trash2 size={13} />
                  <span>Xóa</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-[#d6e0f0] bg-white hover:bg-slate-50 text-slate-700 rounded-full text-xs font-semibold transition-colors cursor-pointer"
                >
                  Đóng
                </button>
                {!lifecycle.canCreateAuction ? (
                  <span
                    className={`inline-flex items-center px-4 py-2 rounded-full text-xs font-bold border ${lifecycle.badgeCls}`}
                  >
                    {lifecycle.label}
                  </span>
                ) : isOwnerVerified ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCreateAuction(effectiveSim);
                    }}
                    className="px-5 py-2 bg-[#E4011E] hover:bg-[#B80018] text-white rounded-full text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1.5 active:scale-[0.98]"
                  >
                    <Gavel size={13} />
                    <span>Mở đấu giá</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenVerify(effectiveSim);
                    }}
                    className="px-5 py-2 bg-gradient-to-b from-[#0b2a6b] to-[#001743] hover:from-[#123886] hover:to-[#041e52] text-white rounded-full text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1.5 active:scale-[0.98]"
                  >
                    <ShieldCheck size={13} />
                    <span>Xác thực chính chủ</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Modal Thẩm định AI độc lập ── */}
      {showAiModal && (
        <AiValuationModal
          sim={effectiveSim}
          onClose={() => setShowAiModal(false)}
          onSimUpdated={(updatedSim) => {
            setCurrentEstimatedValue(updatedSim.estimatedValue);
            onSimUpdated?.(updatedSim);
          }}
          addToast={addToast}
        />
      )}
    </>
  );
}
