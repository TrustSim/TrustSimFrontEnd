"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Loader2,
  Search,
  X,
} from "lucide-react";
import { walletService } from "@/services/walletService";
import type { WalletTransactionDto } from "@/types/wallet";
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

export interface WithdrawModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableBalance: number;
  walletStatus?: string;
  onSuccess?: (tx: WalletTransactionDto) => void;
}

const POPULAR_BANKS = [
  { code: "VCB", name: "Vietcombank (Ngoại Thương Việt Nam)", short: "Vietcombank" },
  { code: "MB", name: "MBBank (Quân Đội)", short: "MBBank" },
  { code: "TCB", name: "Techcombank (Kỹ Thương Việt Nam)", short: "Techcombank" },
  { code: "CTG", name: "VietinBank (Công Thương Việt Nam)", short: "VietinBank" },
  { code: "BIDV", name: "BIDV (Đầu Tư & Phát Triển Việt Nam)", short: "BIDV" },
  { code: "VPB", name: "VPBank (Việt Nam Thịnh Vượng)", short: "VPBank" },
  { code: "ACB", name: "ACB (Á Châu)", short: "ACB" },
  { code: "TPB", name: "TPBank (Tiên Phong)", short: "TPBank" },
  { code: "STB", name: "Sacombank (Sài Gòn Thương Tín)", short: "Sacombank" },
  { code: "VIB", name: "VIB (Quốc Tế Việt Nam)", short: "VIB" },
  { code: "HDB", name: "HDBank (Phát Triển TP.HCM)", short: "HDBank" },
  { code: "MSB", name: "MSB (Hàng Hải Việt Nam)", short: "MSB" },
  { code: "OCB", name: "OCB (Phương Đông)", short: "OCB" },
  { code: "LPB", name: "LPBank (Lộc Phát Việt Nam)", short: "LPBank" },
  { code: "SHB", name: "SHB (Sài Gòn - Hà Nội)", short: "SHB" },
  { code: "NAB", name: "Nam A Bank (Nam Á)", short: "Nam A Bank" },
  { code: "SEAB", name: "SeABank (Đông Nam Á)", short: "SeABank" },
  { code: "BAB", name: "Bac A Bank (Bắc Á)", short: "Bac A Bank" },
  { code: "CAKE", name: "Cake by VPBank (Ngân hàng số)", short: "Cake" },
  { code: "TIMO", name: "Timo by BVBank (Ngân hàng số)", short: "Timo" },
];

const WITHDRAW_PRESETS = [
  200_000,
  500_000,
  1_000_000,
  2_000_000,
  5_000_000,
  10_000_000,
];

const PERCENT_PICKS = [
  { label: "25%", percent: 25 },
  { label: "50%", percent: 50 },
  { label: "75%", percent: 75 },
  { label: "Rút tất cả", percent: 100 },
];

const WITHDRAW_STEPS = ["Nhập thông tin", "Kiểm tra lệnh", "Biên lai"];

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

export const WithdrawModal: React.FC<WithdrawModalProps> = ({
  isOpen,
  onClose,
  availableBalance,
  walletStatus,
  onSuccess,
}) => {
  if (!isOpen || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <WithdrawModalContent
      onClose={onClose}
      availableBalance={availableBalance}
      walletStatus={walletStatus}
      onSuccess={onSuccess}
    />,
    document.body
  );
};

interface WithdrawModalContentProps {
  onClose: () => void;
  availableBalance: number;
  walletStatus?: string;
  onSuccess?: (tx: WalletTransactionDto) => void;
}

function WithdrawModalContent({
  onClose,
  availableBalance,
  walletStatus: initialWalletStatus,
  onSuccess,
}: WithdrawModalContentProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [bankCode, setBankCode] = useState<string>("VCB");
  const [bankDropdownOpen, setBankDropdownOpen] = useState<boolean>(false);
  const [bankSearch, setBankSearch] = useState<string>("");
  const [accountNumber, setAccountNumber] = useState<string>("");
  const [accountHolderName, setAccountHolderName] = useState<string>("");
  const [amount, setAmount] = useState<number>(0);
  const [amountInput, setAmountInput] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [completedTx, setCompletedTx] = useState<WalletTransactionDto | null>(
    null
  );
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [walletStatus, setWalletStatus] = useState<string>(
    initialWalletStatus || "ACTIVE"
  );

  useEffect(() => {
    if (initialWalletStatus !== undefined) {
      setWalletStatus(initialWalletStatus);
      return;
    }
    let active = true;
    walletService
      .getMyWallet({ includeDemoDeposits: false })
      .then((w) => {
        if (active && w.walletStatus) {
          setWalletStatus(w.walletStatus);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [initialWalletStatus]);

  const bankPickerRef = useRef<HTMLDivElement>(null);
  const bankSearchInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Body scroll lock & Escape handling
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (bankDropdownOpen) {
          setBankDropdownOpen(false);
          return;
        }
        if (!loading) {
          e.stopPropagation();
          onCloseRef.current();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [loading, bankDropdownOpen]);

  // Close bank picker on outside pointer down
  useEffect(() => {
    if (!bankDropdownOpen) return;
    const raf = window.requestAnimationFrame(() => {
      bankSearchInputRef.current?.focus();
    });
    const onPointerDown = (e: PointerEvent) => {
      if (!bankPickerRef.current?.contains(e.target as Node)) {
        setBankDropdownOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [bankDropdownOpen]);

  const selectedBank = useMemo(
    () => POPULAR_BANKS.find((b) => b.code === bankCode) || POPULAR_BANKS[0],
    [bankCode]
  );

  const filteredBanks = useMemo(() => {
    const q = normalizeSearch(bankSearch.trim());
    if (!q) return POPULAR_BANKS;
    return POPULAR_BANKS.filter((b) =>
      normalizeSearch(`${b.code} ${b.short} ${b.name}`).includes(q)
    );
  }, [bankSearch]);

  const validateAmountOnly = (val: number): string => {
    if (val === 0) return "";
    if (val > availableBalance) {
      return `Vượt quá số dư khả dụng (${formatVnd(availableBalance)})`;
    }
    if (val < 50_000) {
      return "Số tiền rút tối thiểu là 50.000 ₫";
    }
    if (val > 100_000_000) {
      return "Số tiền rút tối đa mỗi lần là 100.000.000 ₫";
    }
    return "";
  };

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "");
    if (!raw) {
      setAmount(0);
      setAmountInput("");
      setError("");
      return;
    }
    const val = parseInt(raw, 10);
    setAmount(val);
    setAmountInput(val.toLocaleString("vi-VN"));
    setError(validateAmountOnly(val));
  };

  const handleSelectPreset = (val: number) => {
    setAmount(val);
    setAmountInput(val.toLocaleString("vi-VN"));
    setError(validateAmountOnly(val));
  };

  const handleSelectPercentage = (percent: number) => {
    if (availableBalance <= 0) {
      setError("Số dư khả dụng hiện tại là 0 ₫");
      return;
    }
    const calculated = Math.floor((availableBalance * percent) / 100);
    const capped = Math.min(100_000_000, calculated);
    const finalAmount =
      capped < 50_000 ? Math.min(100_000_000, availableBalance) : capped;
    setAmount(finalAmount);
    setAmountInput(finalAmount.toLocaleString("vi-VN"));
    setError(validateAmountOnly(finalAmount));
  };

  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    const valResult = financialValidators.validateWithdraw({
      amount,
      destinationBankCode: bankCode,
      destinationBankName: selectedBank.name,
      destinationAccountNumber: accountNumber,
      destinationAccountHolderName: accountHolderName,
      note,
      availableBalance,
    });

    if (!valResult.isValid) {
      setError(valResult.error || "Thông tin rút tiền chưa hợp lệ.");
      return;
    }

    setError("");
    setBankDropdownOpen(false);
    setStep(2);
  };

  const handleConfirmWithdraw = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await walletService.createWithdraw({
        amount,
        destinationBankCode: bankCode,
        destinationBankName: selectedBank.name,
        destinationAccountNumber: accountNumber.trim(),
        destinationAccountHolderName: accountHolderName.trim().toUpperCase(),
        note: note.trim() || undefined,
      });

      setCompletedTx(res);
      setStep(3);
      if (onSuccess) {
        onSuccess(res);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể thực hiện yêu cầu rút tiền. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const walletStatusMeta = getWalletStatusMeta(walletStatus);
  const isWithdrawBlocked = !walletStatusMeta.canWithdraw;
  const remainingBalanceAfterWithdraw = Math.max(0, availableBalance - amount);
  const canProceedToReview =
    !isWithdrawBlocked &&
    amount >= 50_000 &&
    amount <= 100_000_000 &&
    amount <= availableBalance &&
    accountNumber.trim().length > 0 &&
    accountHolderName.trim().length > 0;

  const headerTitle =
    step === 3
      ? "Biên lai rút tiền điện tử"
      : step === 2
        ? "Kiểm tra thông tin rút tiền"
        : "Rút tiền về tài khoản ngân hàng";

  const headerSubtitle =
    step === 3
      ? "Lệnh chuyển khoản liên ngân hàng 24/7 đã được ghi nhận"
      : step === 2
        ? "Vui lòng đối chiếu kỹ số tài khoản và tên người nhận trước khi xác nhận"
        : "Chuyển khoản nhanh liên ngân hàng 24/7 · Miễn phí giao dịch";

  return (
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center bg-[#001743]/45 p-3 sm:p-5 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="withdraw-modal-title"
        className="flex max-h-[min(92vh,760px)] w-full max-w-[560px] flex-col overflow-hidden rounded-[24px] border border-white/85 bg-white text-[#0B1630] shadow-[0_24px_64px_rgba(0,23,67,0.22)]"
      >
        {/* ─── HEADER + STEP INDICATOR ─────────────────────────── */}
        <div
          style={WALLET_MODAL_HEAD_STYLE}
          className="shrink-0 border-b border-[rgba(0,23,67,0.08)] px-5 py-4 sm:px-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="withdraw-modal-title"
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
              onClick={onClose}
              disabled={loading}
              aria-label="Đóng"
              className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[rgba(0,23,67,0.10)] bg-white text-[#5B6477] transition-colors hover:border-[rgba(0,23,67,0.22)] hover:text-[#001743] disabled:opacity-40 ${WALLET_FOCUS_RING}`}
            >
              <X size={17} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {/* 3-Step Indicator */}
          <div className="mt-3.5 flex items-center gap-2 text-xs">
            {WITHDRAW_STEPS.map((label, idx) => {
              const num = idx + 1;
              const done = num < step;
              const active = num === step;
              return (
                <div
                  key={label}
                  className={`flex items-center gap-1.5 ${
                    idx < WITHDRAW_STEPS.length - 1 ? "flex-1 min-w-0" : "shrink-0"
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
                  {idx < WITHDRAW_STEPS.length - 1 && (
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
          {step === 1 && (
            <form onSubmit={handleProceedToReview} className="space-y-4">
              {isWithdrawBlocked && walletStatusMeta.bannerText && (
                <div className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${walletStatusMeta.bannerCls}`}>
                  <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{walletStatusMeta.bannerText}</span>
                </div>
              )}
              {/* Source Balance Card (Style A Navy) */}
              <div
                style={WALLET_NAVY_CARD_STYLE}
                className="space-y-3 rounded-[18px] p-4 text-white"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-[#B9C6FF]">
                      Nguồn tiền · Ví khả dụng TrustSim
                    </div>
                    <div className="mt-1 text-2xl font-bold tracking-[-0.02em] tabular-nums">
                      {formatVnd(availableBalance)}
                    </div>
                  </div>
                  <span className="rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-semibold text-white/90">
                    Miễn phí rút
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {PERCENT_PICKS.map((p) => (
                    <button
                      key={p.percent}
                      type="button"
                      onClick={() => handleSelectPercentage(p.percent)}
                      disabled={availableBalance <= 0}
                      className={`min-h-[30px] cursor-pointer rounded-full border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40 ${WALLET_FOCUS_RING}`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Withdraw Amount Input + Vietnamese Words */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="withdraw-amount-input"
                    className="font-semibold text-[#0B1630]"
                  >
                    Số tiền cần rút
                  </label>
                  <span className="text-[#8B95A8]">
                    50.000 ₫ – 100.000.000 ₫
                  </span>
                </div>
                <div className="relative">
                  <input
                    id="withdraw-amount-input"
                    type="text"
                    inputMode="numeric"
                    value={amountInput}
                    onChange={handleAmountChange}
                    placeholder="0"
                    required
                    autoFocus
                    className={`h-12 w-full rounded-2xl border bg-[#F7F8FD] px-4 pr-14 text-xl font-bold text-[#001743] tabular-nums transition-colors focus:bg-white ${WALLET_FOCUS_RING} ${
                      error &&
                      (amount < 50_000 ||
                        amount > availableBalance ||
                        amount > 100_000_000)
                        ? "border-[#B80018]"
                        : "border-[rgba(0,23,67,0.14)] focus:border-[#4C5FD5]"
                    }`}
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#8B95A8]">
                    VNĐ
                  </span>
                </div>

                {error &&
                (amount < 50_000 ||
                  amount > availableBalance ||
                  amount > 100_000_000) ? (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#B80018] m-0">
                    <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                ) : (
                  <p className="text-xs text-[#5B6477] m-0">
                    {numberToVietnameseWords(amount)}
                  </p>
                )}

                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  {WITHDRAW_PRESETS.map((val) => {
                    const selected = amount === val;
                    const disabled = val > availableBalance;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleSelectPreset(val)}
                        disabled={disabled}
                        className={`min-h-[36px] rounded-full border text-xs font-semibold tabular-nums transition-colors ${WALLET_FOCUS_RING} ${
                          selected
                            ? "cursor-pointer border-[#001743] bg-[#001743] text-white"
                            : disabled
                              ? "cursor-not-allowed border-[rgba(0,23,67,0.06)] bg-[#F7F8FD] text-[#8B95A8] opacity-50"
                              : "cursor-pointer border-[rgba(0,23,67,0.10)] bg-white text-[#0B1630] hover:border-[#4C5FD5] hover:bg-[#F4F6FF]"
                        }`}
                      >
                        {formatVnd(val)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Beneficiary Bank Details */}
              <div className="space-y-3 border-t border-[rgba(0,23,67,0.08)] pt-3">
                <div className="text-xs font-semibold uppercase tracking-[0.05em] text-[#8B95A8]">
                  Tài khoản ngân hàng thụ hưởng
                </div>

                {/* Searchable Bank Picker */}
                <div ref={bankPickerRef} className="relative">
                  <span className="mb-1 block text-xs font-semibold text-[#0B1630]">
                    Ngân hàng nhận
                  </span>
                  <button
                    type="button"
                    aria-expanded={bankDropdownOpen}
                    aria-haspopup="listbox"
                    onClick={() => setBankDropdownOpen((prev) => !prev)}
                    className={`flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[rgba(0,23,67,0.12)] bg-[#F7F8FD] px-3.5 text-left text-xs font-semibold text-[#001743] transition-colors hover:border-[#4C5FD5] ${WALLET_FOCUS_RING}`}
                  >
                    <span className="truncate">
                      <strong>{selectedBank.short}</strong>{" "}
                      <span className="font-normal text-[#5B6477]">
                        — {selectedBank.name}
                      </span>
                    </span>
                    <ChevronDown
                      size={15}
                      className={`shrink-0 text-[#8B95A8] transition-transform ${
                        bankDropdownOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {bankDropdownOpen && (
                    <div className="mt-1.5 space-y-1.5 rounded-2xl border border-[rgba(0,23,67,0.12)] bg-white p-2 shadow-[0_14px_32px_rgba(0,23,67,0.12)]">
                      <div className="relative">
                        <Search
                          size={14}
                          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8B95A8]"
                          aria-hidden="true"
                        />
                        <input
                          ref={bankSearchInputRef}
                          type="text"
                          value={bankSearch}
                          onChange={(e) => setBankSearch(e.target.value)}
                          placeholder="Tìm tên hoặc mã ngân hàng (VD: MB, VCB, Tech...)"
                          className={`h-9 w-full rounded-lg border border-[rgba(0,23,67,0.10)] bg-[#F7F8FD] pl-8 pr-3 text-xs text-[#0B1630] placeholder:text-[#8B95A8] focus:border-[#4C5FD5] focus:bg-white ${WALLET_FOCUS_RING}`}
                        />
                      </div>
                      <div
                        role="listbox"
                        aria-label="Danh sách ngân hàng"
                        className="max-h-40 space-y-0.5 overflow-y-auto"
                      >
                        {filteredBanks.length > 0 ? (
                          filteredBanks.map((b) => {
                            const isPicked = b.code === bankCode;
                            return (
                              <button
                                key={b.code}
                                type="button"
                                role="option"
                                aria-selected={isPicked}
                                onClick={() => {
                                  setBankCode(b.code);
                                  setBankDropdownOpen(false);
                                  setBankSearch("");
                                }}
                                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${WALLET_FOCUS_RING} ${
                                  isPicked
                                    ? "bg-[#F4F6FF] font-semibold text-[#001743]"
                                    : "text-[#5B6477] hover:bg-[#F7F8FD]"
                                }`}
                              >
                                <span className="truncate">
                                  <strong className="text-[#001743]">
                                    {b.short}
                                  </strong>{" "}
                                  · {b.name}
                                </span>
                                <span className="shrink-0 font-mono text-[11px] text-[#8B95A8]">
                                  {b.code}
                                </span>
                              </button>
                            );
                          })
                        ) : (
                          <div className="px-3 py-2 text-xs text-[#8B95A8]">
                            Không tìm thấy ngân hàng phù hợp
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="block text-xs font-semibold text-[#0B1630]">
                      Số tài khoản
                    </span>
                    <input
                      type="text"
                      value={accountNumber}
                      onChange={(e) => {
                        setAccountNumber(
                          e.target.value.replace(/[^0-9A-Za-z]/g, "")
                        );
                        setError("");
                      }}
                      placeholder="VD: 19036582910012"
                      required
                      className={`h-11 w-full rounded-xl border border-[rgba(0,23,67,0.12)] bg-[#F7F8FD] px-3.5 text-sm font-semibold text-[#001743] tabular-nums transition-colors focus:border-[#4C5FD5] focus:bg-white ${WALLET_FOCUS_RING}`}
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="block text-xs font-semibold text-[#0B1630]">
                      Tên chủ tài khoản
                    </span>
                    <input
                      type="text"
                      value={accountHolderName}
                      onChange={(e) => {
                        setAccountHolderName(e.target.value.toUpperCase());
                        setError("");
                      }}
                      placeholder="NGUYEN VAN AN"
                      required
                      className={`h-11 w-full rounded-xl border border-[rgba(0,23,67,0.12)] bg-[#F7F8FD] px-3.5 text-sm font-semibold uppercase text-[#001743] transition-colors focus:border-[#4C5FD5] focus:bg-white ${WALLET_FOCUS_RING}`}
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-[#5B6477]">
                    Ghi chú (không bắt buộc)
                  </span>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="VD: Rút tiền về tài khoản chính chủ"
                    maxLength={200}
                    className={`h-10 w-full rounded-xl border border-[rgba(0,23,67,0.10)] bg-[#F7F8FD] px-3.5 text-xs text-[#0B1630] transition-colors focus:border-[#4C5FD5] focus:bg-white ${WALLET_FOCUS_RING}`}
                  />
                </label>
              </div>

              {/* General validation error */}
              {error &&
                amount >= 50_000 &&
                amount <= availableBalance &&
                amount <= 100_000_000 && (
                  <div className="flex items-center gap-2 rounded-2xl border border-[#F7CBD2] bg-[#FEF3F2] px-3.5 py-2.5 text-xs font-medium text-[#9F1224]">
                    <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

              {/* Actions */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className={`min-h-[46px] cursor-pointer rounded-full border border-[rgba(0,23,67,0.12)] bg-white px-5 text-xs font-semibold text-[#5B6477] transition-colors hover:text-[#001743] ${WALLET_FOCUS_RING}`}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={!canProceedToReview}
                  style={canProceedToReview ? WALLET_PRIMARY_BTN_STYLE : undefined}
                  className={`flex min-h-[46px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:bg-[#E5E8F0] disabled:text-[#8B95A8] ${WALLET_FOCUS_RING} ${
                    canProceedToReview ? "text-white hover:-translate-y-px" : ""
                  }`}
                >
                  <span>Tiếp tục · Kiểm tra lệnh</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </form>
          )}

          {step === 2 && (
            <div className="space-y-5">
              {/* Review Amount Card (Style A Navy) */}
              <div
                style={WALLET_NAVY_CARD_STYLE}
                className="space-y-1 rounded-[20px] p-5 text-center text-white"
              >
                <div className="text-xs text-[#B9C6FF]">
                  Số tiền chuyển về ngân hàng
                </div>
                <div className="text-3xl font-bold tracking-[-0.03em] tabular-nums">
                  {formatVnd(amount)}
                </div>
                <div className="text-xs text-white/75">
                  {numberToVietnameseWords(amount)}
                </div>
              </div>

              {/* Banking Verification Summary */}
              <div className="space-y-3 rounded-[20px] border border-[rgba(0,23,67,0.09)] bg-[#F7F8FD] p-4 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-[#5B6477]">Ngân hàng thụ hưởng</span>
                  <span className="text-right font-semibold text-[#0B1630]">
                    {selectedBank.short} ({selectedBank.code})
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#5B6477]">Số tài khoản nhận</span>
                  <span className="text-right font-mono font-bold text-[#001743] tabular-nums">
                    {accountNumber.trim()}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#5B6477]">Tên chủ tài khoản</span>
                  <span className="text-right font-bold uppercase text-[#001743]">
                    {accountHolderName.trim()}
                  </span>
                </div>
                {note.trim() && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#5B6477]">Nội dung</span>
                    <span className="text-right font-medium text-[#0B1630]">
                      {note.trim()}
                    </span>
                  </div>
                )}
                <div className="space-y-2 border-t border-dashed border-[rgba(0,23,67,0.12)] pt-3">
                  <div className="flex justify-between gap-3">
                    <span className="text-[#5B6477]">Phí chuyển khoản</span>
                    <span className="font-semibold text-[#116B3C]">
                      Miễn phí (0 ₫)
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-[#5B6477]">
                      Số dư ví còn lại sau lệnh
                    </span>
                    <span className="font-bold text-[#001743] tabular-nums">
                      {formatVnd(remainingBalanceAfterWithdraw)}
                    </span>
                  </div>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-2xl border border-[#F7CBD2] bg-[#FEF3F2] px-3.5 py-2.5 text-xs font-medium text-[#9F1224]">
                  <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                Lệnh rút tiền sẽ được chuyển tức thì qua hệ thống liên ngân hàng 24/7 và không thể hoàn tác sau khi xác nhận.
              </p>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setStep(1);
                  }}
                  disabled={loading}
                  className={`inline-flex min-h-[46px] cursor-pointer items-center gap-1.5 rounded-full border border-[rgba(0,23,67,0.12)] bg-white px-5 text-xs font-semibold text-[#001743] transition-colors hover:bg-[#F7F8FD] disabled:opacity-45 ${WALLET_FOCUS_RING}`}
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>Chỉnh sửa</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfirmWithdraw}
                  disabled={loading}
                  style={loading ? undefined : WALLET_PRIMARY_BTN_STYLE}
                  className={`flex min-h-[46px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold text-white transition-all disabled:cursor-not-allowed disabled:bg-[#E5E8F0] disabled:text-[#8B95A8] ${WALLET_FOCUS_RING} ${
                    loading ? "" : "hover:-translate-y-px"
                  }`}
                >
                  {loading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      <span>Đang phát lệnh…</span>
                    </>
                  ) : (
                    <span>Xác nhận phát lệnh rút tiền</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {step === 3 && completedTx && (
            <div className="space-y-5">
              <div className="space-y-2 pt-1 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E8F8EF] text-[#116B3C]">
                  <Check size={24} strokeWidth={2.4} aria-hidden="true" />
                </div>
                <div className="text-xs font-semibold text-[#116B3C]">
                  Phát lệnh thành công
                </div>
                <div className="text-3xl font-bold tracking-[-0.03em] text-[#001743] tabular-nums">
                  {formatVnd(completedTx.amount)}
                </div>
                <p className="text-xs text-[#5B6477] m-0">
                  Tiền dự kiến về tài khoản ngân hàng trong 1 – 5 phút.
                </p>
              </div>

              {/* Electronic Withdraw Receipt */}
              <div className="space-y-2.5 rounded-[20px] border border-[rgba(0,23,67,0.09)] bg-[#F7F8FD] p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#5B6477]">Mã tham chiếu</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-[#001743] tabular-nums">
                      {completedTx.transactionCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(completedTx.transactionCode)}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full border border-[rgba(0,23,67,0.12)] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#001743] transition-colors hover:border-[#4C5FD5] ${WALLET_FOCUS_RING}`}
                    >
                      {copiedCode ? (
                        <>
                          <Check size={11} strokeWidth={2.5} aria-hidden="true" />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy size={11} aria-hidden="true" />
                          <span>Chép</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5B6477]">Ngân hàng nhận</span>
                  <span className="font-semibold text-[#0B1630]">
                    {completedTx.destinationBankName || selectedBank.short}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5B6477]">Tài khoản thụ hưởng</span>
                  <span className="font-mono font-semibold text-[#0B1630] tabular-nums">
                    {completedTx.destinationAccountNumberMasked ||
                      accountNumber.trim()}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5B6477]">Người nhận</span>
                  <span className="font-semibold uppercase text-[#0B1630]">
                    {completedTx.destinationAccountHolderName ||
                      accountHolderName.trim()}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5B6477]">Thời gian</span>
                  <span className="font-semibold text-[#0B1630] tabular-nums">
                    {formatDateTimeVi(
                      completedTx.completedAt || completedTx.createdAt
                    )}
                  </span>
                </div>
                <div className="flex justify-between gap-2 border-t border-dashed border-[rgba(0,23,67,0.12)] pt-2.5">
                  <span className="text-[#5B6477]">Số dư ví còn lại</span>
                  <span className="font-bold text-[#001743] tabular-nums">
                    {formatVnd(
                      typeof completedTx.balanceAfter === "number"
                        ? completedTx.balanceAfter
                        : remainingBalanceAfterWithdraw
                    )}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                style={WALLET_PRIMARY_BTN_STYLE}
                className={`min-h-[46px] w-full cursor-pointer rounded-full text-sm font-semibold text-white transition-transform hover:-translate-y-px ${WALLET_FOCUS_RING}`}
              >
                Hoàn tất &amp; đóng
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default WithdrawModal;
