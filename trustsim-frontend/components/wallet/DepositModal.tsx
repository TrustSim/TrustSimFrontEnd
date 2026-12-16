"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  Loader2,
  X,
} from "lucide-react";
import { addDemoDeposit, walletService } from "@/services/walletService";
import type { DepositResponseDto } from "@/types/wallet";
import { financialValidators } from "@/utils/validators";
import {
  WALLET_FOCUS_RING,
  WALLET_MODAL_HEAD_STYLE,
  WALLET_NAVY_CARD_STYLE,
  WALLET_PRIMARY_BTN_STYLE,
  formatDateTimeVi,
  formatVnd,
  getWalletStatusMeta,
  numberToVietnameseWords,
} from "./walletFormatters";

export interface DepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialAmount?: number;
  availableBalance?: number;
  walletStatus?: string;
}

const DEPOSIT_PRESETS = [
  200_000,
  500_000,
  1_000_000,
  2_000_000,
  5_000_000,
  10_000_000,
];

const DEPOSIT_STEPS = ["Chọn số tiền", "Chuyển khoản QR", "Hoàn tất"];

const DEMO_DEPOSIT_ENABLED =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_ENABLE_DEMO_DEPOSIT !== "false";

function formatCountdown(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const DepositModal: React.FC<DepositModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialAmount = 500_000,
  availableBalance,
  walletStatus,
}) => {
  if (!isOpen || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <DepositModalContent
      onClose={onClose}
      onSuccess={onSuccess}
      initialAmount={initialAmount}
      availableBalance={availableBalance}
      walletStatus={walletStatus}
    />,
    document.body
  );
};

interface DepositModalContentProps {
  onClose: () => void;
  onSuccess?: () => void;
  initialAmount: number;
  availableBalance?: number;
  walletStatus?: string;
}

function DepositModalContent({
  onClose,
  onSuccess,
  initialAmount,
  availableBalance,
  walletStatus: initialWalletStatus,
}: DepositModalContentProps) {
  const startAmount = initialAmount > 0 ? initialAmount : 500_000;

  const [amount, setAmount] = useState<number>(startAmount);
  const [customInput, setCustomInput] = useState<string>(
    startAmount.toLocaleString("vi-VN")
  );
  const [walletBalance, setWalletBalance] = useState<number | null>(
    availableBalance ?? null
  );
  const [walletStatus, setWalletStatus] = useState<string>(
    initialWalletStatus || "ACTIVE"
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [depositData, setDepositData] = useState<DepositResponseDto | null>(null);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [isDemoDeposit, setIsDemoDeposit] = useState<boolean>(false);
  const [completedAt, setCompletedAt] = useState<string>("");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [downloadingQr, setDownloadingQr] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [timeLeft, setTimeLeft] = useState<number>(1800);
  const [autoCloseCountdown, setAutoCloseCountdown] = useState<number>(3);

  const onCloseRef = useRef(onClose);
  const onSuccessRef = useRef(onSuccess);
  const hasNotifiedRef = useRef<boolean>(false);
  const idempotencyKeyRef = useRef<string>("");

  useEffect(() => {
    onCloseRef.current = onClose;
    onSuccessRef.current = onSuccess;
  }, [onClose, onSuccess]);

  useEffect(() => {
    idempotencyKeyRef.current = `DEP-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
  }, []);

  // Load current wallet balance & status if caller didn't pass both
  useEffect(() => {
    if (availableBalance !== undefined && initialWalletStatus !== undefined) return;
    let active = true;
    walletService
      .getMyWallet({ includeDemoDeposits: false })
      .then((w) => {
        if (!active) return;
        if (availableBalance === undefined && typeof w.availableBalance === "number") {
          setWalletBalance(w.availableBalance);
        }
        if (initialWalletStatus === undefined && w.walletStatus) {
          setWalletStatus(w.walletStatus);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [availableBalance, initialWalletStatus]);

  // Body scroll lock & Escape key
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        e.stopPropagation();
        if (isCompleted && onSuccessRef.current) onSuccessRef.current();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [loading, isCompleted]);

  // Auto-polling SePay Webhook
  useEffect(() => {
    if (!depositData?.transactionId || isCompleted) return;

    let isPolling = true;

    const checkTransactionStatus = async () => {
      try {
        const tx = await walletService.getTransactionById(
          depositData.transactionId
        );
        if (!isPolling) return;

        const rawStatus =
          tx?.transactionStatus ??
          (tx as unknown as { status?: string | number })?.status ??
          "";
        const status = String(rawStatus).toUpperCase();
        const isDone = status === "COMPLETED" || status === "1";

        if (isDone) {
          setCompletedAt(formatDateTimeVi(tx?.completedAt || new Date()));
          setIsCompleted(true);
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời khi đối soát
      }
    };

    checkTransactionStatus();
    const pollInterval = window.setInterval(checkTransactionStatus, 2500);

    return () => {
      isPolling = false;
      window.clearInterval(pollInterval);
    };
  }, [depositData?.transactionId, isCompleted]);

  // QR 30-minute countdown timer
  useEffect(() => {
    if (!depositData || timeLeft <= 0 || isCompleted) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [depositData, timeLeft, isCompleted]);

  // Auto-notify & auto-close after deposit completes
  useEffect(() => {
    if (!isCompleted) return;

    if (!hasNotifiedRef.current) {
      hasNotifiedRef.current = true;
      const depositAmount = depositData?.amount ?? amount;

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("trustsim_toast", {
            detail: {
              type: "success",
              title: "Nạp tiền thành công!",
              message: `Ví của bạn đã được ghi có +${formatVnd(depositAmount)}.`,
              duration: 5000,
            },
          })
        );
      }

      if (onSuccessRef.current) {
        onSuccessRef.current();
      }
    }

    const countdownInterval = window.setInterval(() => {
      setAutoCloseCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);

    const closeTimeout = window.setTimeout(() => {
      onCloseRef.current();
    }, 3000);

    return () => {
      window.clearInterval(countdownInterval);
      window.clearTimeout(closeTimeout);
    };
  }, [isCompleted, depositData, amount]);

  const currentStep = isCompleted ? 3 : depositData ? 2 : 1;

  const handleSelectPreset = (val: number) => {
    setAmount(val);
    setCustomInput(val.toLocaleString("vi-VN"));
    setError("");
  };

  const handleCustomInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "");
    if (!raw) {
      setAmount(0);
      setCustomInput("");
      setError("");
      return;
    }
    const val = parseInt(raw, 10);
    setAmount(val);
    setCustomInput(val.toLocaleString("vi-VN"));
    const valRes = financialValidators.validateDeposit(val);
    if (!valRes.isValid) {
      setError(valRes.error || "Số tiền nạp tối thiểu là 10.000 ₫");
    } else {
      setError("");
    }
  };

  const handleCreateDeposit = async () => {
    const valRes = financialValidators.validateDeposit(amount);
    if (!valRes.isValid) {
      setError(valRes.error || "Số tiền nạp tối thiểu là 10.000 ₫");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await walletService.createDeposit({
        amount,
        idempotencyKey: idempotencyKeyRef.current,
      });
      setDepositData(res);
      if (res.expiredAt) {
        const remaining = Math.max(
          0,
          Math.floor((new Date(res.expiredAt).getTime() - Date.now()) / 1000)
        );
        setTimeLeft(remaining || 1800);
      } else {
        setTimeLeft(1800);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tạo yêu cầu nạp tiền. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDemoDeposit = () => {
    const valRes = financialValidators.validateDeposit(amount);
    if (!valRes.isValid) {
      setError(valRes.error || "Số tiền nạp tối thiểu là 10.000 ₫");
      return;
    }

    setLoading(true);
    setError("");
    const demoCode = `DEMO-${Date.now().toString(36).toUpperCase()}`;

    window.setTimeout(() => {
      addDemoDeposit(amount);
      setIsDemoDeposit(true);
      setCompletedAt(formatDateTimeVi(new Date()));
      setDepositData({
        transactionId: demoCode,
        transactionCode: demoCode,
        amount,
        transferContent: "Nap tien gia lap",
        qrCodeUrl: "",
        expiredAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      });
      setIsCompleted(true);
      setLoading(false);
    }, 350);
  };

  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    window.setTimeout(() => {
      setCopiedField((prev) => (prev === field ? null : prev));
    }, 1800);
  };

  const handleDownloadQr = async () => {
    if (!depositData?.qrCodeUrl) return;
    setDownloadingQr(true);
    try {
      const response = await fetch(depositData.qrCodeUrl);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `TrustSim-VietQR-${depositData.transactionCode || "nap-tien"}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
      setCopiedField("qr");
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === "qr" ? null : prev));
      }, 1800);
    } catch {
      window.open(depositData.qrCodeUrl, "_blank", "noopener,noreferrer");
    } finally {
      setDownloadingQr(false);
    }
  };

  const handleClose = () => {
    if (loading) return;
    if (isCompleted && onSuccessRef.current) onSuccessRef.current();
    onCloseRef.current();
  };

  const isValidAmount = amount >= 10_000 && amount <= 500_000_000;
  const walletStatusMeta = getWalletStatusMeta(walletStatus);
  const isDepositBlocked = !walletStatusMeta.canDeposit;
  const headerTitle =
    currentStep === 3
      ? "Biên lai nạp tiền điện tử"
      : currentStep === 2
        ? "Quét mã VietQR để nạp tiền"
        : "Nạp tiền vào ví TrustSim";

  const headerSubtitle =
    currentStep === 3
      ? "Giao dịch đã được ghi có vào ví khả dụng của bạn"
      : currentStep === 2
        ? "Mở ứng dụng ngân hàng bất kỳ để quét mã và hoàn tất chuyển khoản"
        : "Chuyển khoản nhanh 24/7 · Miễn phí giao dịch · Tự động ghi có";

  return (
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center bg-[#001743]/45 p-3 sm:p-5 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="deposit-modal-title"
        className="flex max-h-[min(92vh,720px)] w-full max-w-[560px] flex-col overflow-hidden rounded-[24px] border border-white/85 bg-white text-[#0B1630] shadow-[0_24px_64px_rgba(0,23,67,0.22)]"
      >
        {/* ─── HEADER + STEP INDICATOR ─────────────────────────── */}
        <div
          style={WALLET_MODAL_HEAD_STYLE}
          className="shrink-0 border-b border-[rgba(0,23,67,0.08)] px-5 py-4 sm:px-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="deposit-modal-title"
                className="text-lg font-semibold tracking-[-0.03em] text-[#0B1630] m-0"
              >
                {headerTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[#5B6477] m-0">
                {headerSubtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={loading}
              aria-label="Đóng"
              className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[rgba(0,23,67,0.10)] bg-white text-[#5B6477] transition-colors hover:border-[rgba(0,23,67,0.22)] hover:text-[#001743] disabled:opacity-40 ${WALLET_FOCUS_RING}`}
            >
              <X size={17} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {/* 3-Step Indicator */}
          <div className="mt-3.5 flex items-center gap-2 text-xs">
            {DEPOSIT_STEPS.map((label, idx) => {
              const num = idx + 1;
              const done = num < currentStep;
              const active = num === currentStep;
              return (
                <div
                  key={label}
                  className={`flex items-center gap-1.5 ${
                    idx < DEPOSIT_STEPS.length - 1 ? "flex-1 min-w-0" : "shrink-0"
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      done
                        ? "bg-[#E8F8EF] text-[#116B3C]"
                        : active
                          ? "bg-[#001743] text-white"
                          : "bg-[rgba(0,23,67,0.07)] text-[#8B95A8]"
                    }`}
                  >
                    {done ? <Check size={12} strokeWidth={2.6} /> : num}
                  </span>
                  <span
                    className={`truncate font-semibold ${
                      active
                        ? "text-[#0B1630]"
                        : done
                          ? "text-[#116B3C]"
                          : "text-[#8B95A8]"
                    }`}
                  >
                    {label}
                  </span>
                  {idx < DEPOSIT_STEPS.length - 1 && (
                    <span
                      className={`h-px flex-1 ${
                        done ? "bg-[#116B3C]/35" : "bg-[rgba(0,23,67,0.10)]"
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* ─── BODY ────────────────────────────────────────────── */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
          {currentStep === 1 && (
            <div className="space-y-5">
              {isDepositBlocked && walletStatusMeta.bannerText && (
                <div className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${walletStatusMeta.bannerCls}`}>
                  <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{walletStatusMeta.bannerText}</span>
                </div>
              )}
              {/* Destination Account Card (Style A Navy) */}
              <div
                style={WALLET_NAVY_CARD_STYLE}
                className="flex items-center justify-between gap-3 rounded-[18px] px-4 py-3.5 text-white"
              >
                <div>
                  <div className="text-xs text-[#B9C6FF]">Nạp vào tài khoản</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    Ví khả dụng TrustSim
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-white/65">
                    {walletBalance !== null ? "Số dư hiện có" : "Phí giao dịch"}
                  </div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums">
                    {walletBalance !== null
                      ? formatVnd(walletBalance)
                      : "Miễn phí (0 ₫)"}
                  </div>
                </div>
              </div>

              {/* Amount Input + Vietnamese Words */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="deposit-amount-input"
                    className="font-semibold text-[#0B1630]"
                  >
                    Số tiền muốn nạp
                  </label>
                  <span className="text-[#8B95A8]">
                    10.000 ₫ – 500.000.000 ₫
                  </span>
                </div>
                <div className="relative">
                  <input
                    id="deposit-amount-input"
                    type="text"
                    inputMode="numeric"
                    value={customInput}
                    onChange={handleCustomInputChange}
                    placeholder="0"
                    autoFocus
                    className={`h-[52px] w-full rounded-2xl border bg-[#F7F8FD] px-4 pr-14 text-2xl font-bold tracking-[-0.02em] text-[#001743] tabular-nums transition-colors focus:bg-white ${WALLET_FOCUS_RING} ${
                      error
                        ? "border-[#B80018]"
                        : "border-[rgba(0,23,67,0.14)] focus:border-[#4C5FD5]"
                    }`}
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#8B95A8]">
                    VNĐ
                  </span>
                </div>
                {error ? (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#B80018] m-0">
                    <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                ) : (
                  <p className="text-xs text-[#5B6477] m-0">
                    {numberToVietnameseWords(amount)}
                  </p>
                )}
              </div>

              {/* Preset Amount Pills */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#8B95A8]">
                  Chọn nhanh mệnh giá
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {DEPOSIT_PRESETS.map((val) => {
                    const selected = amount === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleSelectPreset(val)}
                        className={`min-h-[40px] cursor-pointer rounded-full border text-xs font-semibold tabular-nums transition-all ${WALLET_FOCUS_RING} ${
                          selected
                            ? "border-[#001743] bg-[#001743] text-white"
                            : "border-[rgba(0,23,67,0.10)] bg-white text-[#0B1630] hover:border-[#4C5FD5] hover:bg-[#F4F6FF]"
                        }`}
                      >
                        {formatVnd(val)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Fee & Channel Summary */}
              <div className="space-y-1.5 border-t border-dashed border-[rgba(0,23,67,0.12)] pt-3.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#5B6477]">Phương thức</span>
                  <span className="font-semibold text-[#0B1630]">
                    Chuyển khoản nhanh mã VietQR
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5B6477]">Phí giao dịch</span>
                  <span className="font-semibold text-[#116B3C]">
                    Miễn phí (0 ₫)
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5B6477]">Thời gian ghi có dự kiến</span>
                  <span className="font-semibold text-[#0B1630]">
                    Tự động sau 5 – 30 giây
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleCreateDeposit}
                  disabled={loading || !isValidAmount || isDepositBlocked}
                  style={
                    loading || !isValidAmount || isDepositBlocked ? undefined : WALLET_PRIMARY_BTN_STYLE
                  }
                  className={`flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:bg-[#E5E8F0] disabled:text-[#8B95A8] ${WALLET_FOCUS_RING} ${
                    loading || !isValidAmount || isDepositBlocked
                      ? ""
                      : "text-white hover:-translate-y-px"
                  }`}
                >
                  {loading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      <span>Đang tạo mã VietQR…</span>
                    </>
                  ) : (
                    <>
                      <span>
                        Tiếp tục · Tạo mã QR{" "}
                        {isValidAmount ? formatVnd(amount) : ""}
                      </span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </>
                  )}
                </button>

                {DEMO_DEPOSIT_ENABLED && !isDepositBlocked && (
                  <button
                    type="button"
                    onClick={handleDemoDeposit}
                    disabled={loading || !isValidAmount}
                    className={`min-h-[38px] w-full cursor-pointer rounded-full text-xs font-medium text-[#5B6477] transition-colors hover:bg-[#F4F6FF] hover:text-[#001743] disabled:cursor-not-allowed disabled:opacity-45 ${WALLET_FOCUS_RING}`}
                  >
                    Giả lập nạp thành công (môi trường thử nghiệm)
                  </button>
                )}
              </div>
            </div>
          )}

          {currentStep === 2 && depositData && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-[192px_1fr]">
                {/* Left: Clean QR Card */}
                <div className="flex flex-col items-center justify-between gap-2.5 rounded-[20px] border border-[rgba(0,23,67,0.10)] bg-[#F7F8FD] p-3.5">
                  <div className="flex h-40 w-40 items-center justify-center rounded-2xl border border-[rgba(0,23,67,0.08)] bg-white p-2 shadow-sm">
                    <img
                      src={depositData.qrCodeUrl}
                      alt="Mã VietQR nạp tiền vào ví TrustSim"
                      className="h-full w-full rounded-lg object-contain"
                    />
                  </div>
                  <div className="flex w-full items-center justify-between px-1 text-xs">
                    <span className="text-[#5B6477]">Hiệu lực</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        timeLeft <= 120 ? "text-[#B80018]" : "text-[#001743]"
                      }`}
                    >
                      {formatCountdown(timeLeft)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    disabled={downloadingQr}
                    className={`inline-flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[rgba(0,23,67,0.12)] bg-white px-3 text-xs font-semibold text-[#001743] transition-colors hover:border-[#4C5FD5] disabled:opacity-50 ${WALLET_FOCUS_RING}`}
                  >
                    <Download size={13} aria-hidden="true" />
                    <span>
                      {copiedField === "qr" ? "Đã tải ảnh QR" : "Tải ảnh mã QR"}
                    </span>
                  </button>
                </div>

                {/* Right: Transfer Details */}
                <div className="flex min-w-0 flex-col justify-between gap-3">
                  {/* Style A Navy Card for Mandatory Transfer Content */}
                  <div
                    style={WALLET_NAVY_CARD_STYLE}
                    className="rounded-[18px] p-4 text-white"
                  >
                    <div className="text-xs text-[#B9C6FF]">
                      Nội dung chuyển khoản (giữ nguyên)
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-base font-bold tracking-wide">
                        {depositData.transferContent}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(depositData.transferContent, "content")
                        }
                        className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#001743] transition-colors hover:bg-[#EEF1FB] ${WALLET_FOCUS_RING}`}
                      >
                        {copiedField === "content" ? (
                          <>
                            <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                            <span>Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} aria-hidden="true" />
                            <span>Sao chép</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-white/75 m-0">
                      Nhập đúng nội dung trên để hệ thống tự động cộng tiền vào ví trong vài giây.
                    </p>
                  </div>

                  {/* Amount & Transaction Code */}
                  <div className="divide-y divide-[rgba(0,23,67,0.08)] rounded-[18px] border border-[rgba(0,23,67,0.08)] bg-white px-4 py-1 text-xs">
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <div>
                        <div className="text-[#8B95A8]">Số tiền cần chuyển</div>
                        <div className="mt-0.5 text-base font-bold text-[#001743] tabular-nums">
                          {formatVnd(depositData.amount)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(String(depositData.amount), "amount")
                        }
                        className={`shrink-0 cursor-pointer rounded-full border border-[rgba(0,23,67,0.12)] bg-[#F7F8FD] px-3 py-1.5 text-xs font-semibold text-[#001743] transition-colors hover:border-[#4C5FD5] ${WALLET_FOCUS_RING}`}
                      >
                        {copiedField === "amount" ? "Đã chép" : "Sao chép"}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <span className="text-[#8B95A8]">Mã giao dịch</span>
                      <span className="font-semibold text-[#0B1630] tabular-nums">
                        {depositData.transactionCode}
                      </span>
                    </div>
                  </div>

                  {/* Auto-detection status bar */}
                  <div className="flex items-center gap-2 rounded-full bg-[#F4F6FF] px-3.5 py-2 text-xs text-[#001743]">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#17B26A] animate-pulse motion-reduce:animate-none" />
                    <span className="truncate">
                      Đang tự động kiểm tra giao dịch chuyển khoản…
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDepositData(null);
                  setError("");
                }}
                className={`inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[rgba(0,23,67,0.12)] bg-white px-4 text-xs font-semibold text-[#001743] transition-colors hover:bg-[#F7F8FD] ${WALLET_FOCUS_RING}`}
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Chọn lại số tiền</span>
              </button>
            </div>
          )}

          {currentStep === 3 && (
            <div className="space-y-5">
              <div className="space-y-2 pt-1 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E8F8EF] text-[#116B3C]">
                  <Check size={24} strokeWidth={2.4} aria-hidden="true" />
                </div>
                <div className="text-xs font-semibold text-[#116B3C]">
                  Giao dịch thành công
                </div>
                <div className="text-3xl font-bold tracking-[-0.03em] text-[#001743] tabular-nums">
                  +{formatVnd(depositData?.amount ?? amount)}
                </div>
                <p className="text-xs text-[#5B6477] m-0">
                  {numberToVietnameseWords(depositData?.amount ?? amount)}
                </p>
              </div>

              {/* Electronic Receipt */}
              <div className="space-y-2.5 rounded-[20px] border border-[rgba(0,23,67,0.09)] bg-[#F7F8FD] p-4 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-[#5B6477]">Mã giao dịch</span>
                  <span className="font-semibold text-[#0B1630] tabular-nums">
                    {depositData?.transactionCode || "DEP-SUCCESS"}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#5B6477]">Kênh thanh toán</span>
                  <span className="font-semibold text-[#0B1630]">
                    {isDemoDeposit
                      ? "Nạp tiền thử nghiệm"
                      : "Chuyển khoản nhanh VietQR 24/7"}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#5B6477]">Phí giao dịch</span>
                  <span className="font-semibold text-[#116B3C]">
                    0 ₫ (Miễn phí)
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#5B6477]">Thời gian ghi có</span>
                  <span className="font-semibold text-[#0B1630] tabular-nums">
                    {completedAt || formatDateTimeVi(new Date())}
                  </span>
                </div>
                {walletBalance !== null && (
                  <div className="flex justify-between gap-3 border-t border-dashed border-[rgba(0,23,67,0.12)] pt-2.5">
                    <span className="font-medium text-[#5B6477]">
                      Số dư ví sau giao dịch
                    </span>
                    <span className="font-bold text-[#001743] tabular-nums">
                      {formatVnd(walletBalance + (depositData?.amount ?? amount))}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <p className="text-center text-xs text-[#8B95A8] m-0">
                  Cửa sổ tự động đóng sau{" "}
                  <strong className="text-[#0B1630] tabular-nums">
                    {autoCloseCountdown} giây
                  </strong>
                  …
                </p>
                <button
                  type="button"
                  onClick={handleClose}
                  style={WALLET_PRIMARY_BTN_STYLE}
                  className={`min-h-[46px] w-full cursor-pointer rounded-full text-sm font-semibold text-white transition-transform hover:-translate-y-px ${WALLET_FOCUS_RING}`}
                >
                  Hoàn tất &amp; đóng
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default DepositModal;
