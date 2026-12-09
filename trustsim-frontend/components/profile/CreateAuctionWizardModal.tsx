"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  X,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Check,
  ShieldCheck,
  Loader2,
  Info,
  AlertTriangle,
  Smartphone,
  ChevronDown,
  TrendingUp,
  TrendingDown,
  Wallet,
  ShieldAlert,
  Calendar,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import { OwnedSim } from "../../types/types";
import {
  auctionService,
  CreateAuctionPayload,
  AuctionTypeEnum,
  CalculateSellerDepositResultDto,
} from "@/services/auctionService";
import {
  aiValuationService,
  SimValuationDto,
} from "@/services/aiValuationService";
import {
  getMyOwnerships,
  getMySims,
  formatPhoneNumber,
  SimOwnershipDto,
} from "@/services/simService";
import { walletService } from "@/services/walletService";
import type { WalletDto } from "@/types/wallet";
import { auctionValidators } from "@/utils/validators";
import { AuctionGuideModal } from "@/components/auction/AuctionGuide";

interface CreateAuctionWizardModalProps {
  sim?: OwnedSim | null;
  isEkycVerified: boolean;
  onClose: () => void;
  onSuccess: (auctionCode: string) => void;
  onNavigateToEkyc?: () => void;
  onNavigateToVerifySim?: (sim?: OwnedSim) => void;
  addToast: (toast: {
    type: "success" | "error" | "info" | "warning";
    title: string;
    message: string;
  }) => void;
}

/**
 * Ô nhập tiền tệ chuẩn định dạng Việt Nam (VND)
 * - Tự động định dạng dấu chấm phân cách hàng nghìn ngay khi gõ
 * - Cao 44px (h-11), chữ 15px, viền focus indigo, không bóng đổ
 */
function FormattedCurrencyInput({
  id,
  inputRef,
  value,
  onChange,
  placeholder = "0",
  disabled = false,
  hasError = false,
  ariaDescribedBy,
  ariaLabelledBy,
  suffix = "VNĐ",
}: {
  id?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  value: number;
  onChange: (val: number) => void;
  placeholder?: string;
  disabled?: boolean;
  hasError?: boolean;
  ariaDescribedBy?: string;
  ariaLabelledBy?: string;
  suffix?: string;
}) {
  const formatNumber = (num: number) => {
    if (!num || isNaN(num) || num === 0) return "";
    return num.toLocaleString("vi-VN");
  };

  const [displayValue, setDisplayValue] = useState<string>(formatNumber(value));

  useEffect(() => {
    setDisplayValue(formatNumber(value));
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const digitsOnly = raw.replace(/\D/g, "");
    if (!digitsOnly) {
      setDisplayValue("");
      onChange(0);
      return;
    }
    const num = Number(digitsOnly);
    if (num > 999_999_999_999_999) return;
    setDisplayValue(num.toLocaleString("vi-VN"));
    onChange(num);
  };

  return (
    <div
      className={`group flex items-center w-full h-11 bg-white rounded-lg border transition-colors motion-reduce:transition-none ${
        hasError
          ? "border-rose-500 ring-2 ring-rose-500/15"
          : "border-slate-300 hover:border-slate-400 focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-500/20"
      } ${disabled ? "opacity-60 cursor-not-allowed bg-slate-50" : ""}`}
    >
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        value={displayValue}
        onChange={handleChange}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        aria-describedby={ariaDescribedBy}
        aria-labelledby={ariaLabelledBy}
        className="flex-1 min-w-0 h-full pl-3.5 pr-2 bg-transparent font-mono text-[15px] font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none scroll-mb-24"
      />
      <span className="shrink-0 mr-2 px-2 py-0.5 rounded-md text-[13px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 select-none pointer-events-none">
        {suffix}
      </span>
    </div>
  );
}

const START_PRESETS = [
  { val: "2", label: "Mở sau 2 phút" },
  { val: "15", label: "Mở sau 15 phút" },
  { val: "60", label: "Mở sau 1 giờ" },
  { val: "1440", label: "Mở vào ngày mai" },
];

export default function CreateAuctionWizardModal({
  sim: initialSim,
  isEkycVerified,
  onClose,
  onSuccess,
  onNavigateToEkyc,
  onNavigateToVerifySim,
  addToast,
}: CreateAuctionWizardModalProps) {
  const showTestPresets =
    process.env.NEXT_PUBLIC_ENABLE_AUCTION_TEST_PRESETS === "true";

  // Tiến trình 4 bước & trạng thái modal
  const [step, setStep] = useState<number>(1);
  const [submitting, setSubmitting] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [hasUserEdited, setHasUserEdited] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [showAdvancedRules, setShowAdvancedRules] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Danh sách SIM sở hữu & SIM được chọn
  const [ownedSimList, setOwnedSimList] = useState<OwnedSim[]>([]);
  const [loadingSims, setLoadingSims] = useState(true);
  const [selectedSim, setSelectedSim] = useState<OwnedSim | null>(initialSim || null);
  const [isSimPickerOpen, setIsSimPickerOpen] = useState(false);

  // Ví cá nhân của người bán
  const [wallet, setWallet] = useState<WalletDto | null>(null);
  const [loadingWallet, setLoadingWallet] = useState(true);
  const [walletError, setWalletError] = useState<string | null>(null);

  // Mô hình đấu giá: 0 = Tăng dần (Anh), 1 = Giảm dần (Hà Lan)
  const [auctionType, setAuctionType] = useState<AuctionTypeEnum>(
    AuctionTypeEnum.ENGLISH
  );

  // Định giá & Đặt cọc
  const defaultInitialPrice = selectedSim?.estimatedValue
    ? Math.round(selectedSim.estimatedValue * 0.8)
    : 10_000_000;
  const [startingPrice, setStartingPrice] = useState<number>(defaultInitialPrice);
  const [reservePrice, setReservePrice] = useState<number>(
    Math.round(defaultInitialPrice * 1.15)
  );
  const [depositAmount, setDepositAmount] = useState<number>(1_000_000);

  // Tính toán cọc cam kết bán từ máy chủ
  const [sellerDepositCalc, setSellerDepositCalc] =
    useState<CalculateSellerDepositResultDto | null>(null);
  const [loadingSellerDeposit, setLoadingSellerDeposit] = useState(false);
  const [sellerDepositError, setSellerDepositError] = useState<string | null>(null);

  // Gợi ý định giá thông minh
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiValuation, setAiValuation] = useState<SimValuationDto | null>(null);

  // Quy tắc đấu giá giá lên (Anh)
  const [minimumBidIncrement, setMinimumBidIncrement] = useState<number>(500_000);
  const [maxStepMultiplier, setMaxStepMultiplier] = useState<number>(10);
  const [enableAutoExtension, setEnableAutoExtension] = useState<boolean>(true);
  const [extensionThresholdSeconds, setExtensionThresholdSeconds] =
    useState<number>(120);
  const [extensionDurationSeconds, setExtensionDurationSeconds] =
    useState<number>(300);
  const [maximumExtensionCount] = useState<number>(5);
  const [maxSnipeExtensionsPerParticipant] = useState<number>(3);

  // Cơ chế xét duyệt người về nhì (Á quân)
  const [marginPercentage] = useState<number>(0.1);
  const [maxPriceGapRatioForRunnerUp] = useState<number>(1.5);
  const [minimumUniqueBiddersForRunnerUp] = useState<number>(2);
  const [requireSellerApprovalForRunnerUp, setRequireSellerApprovalForRunnerUp] =
    useState<boolean>(true);
  const [requireMinTwoParticipants, setRequireMinTwoParticipants] =
    useState<boolean>(false);

  // Quy tắc đấu giá giá xuống (Hà Lan)
  const [dutchDecreaseAmount, setDutchDecreaseAmount] = useState<number>(500_000);
  const [dutchDecreaseIntervalSeconds, setDutchDecreaseIntervalSeconds] =
    useState<number>(60);

  // Lịch trình thời gian
  const [startPreset, setStartPreset] = useState<string>("15");
  const [customStartAt] = useState<string>("");
  const [durationMinutes, setDurationMinutes] = useState<number>(1440);
  const [useCustomDuration, setUseCustomDuration] = useState(false);
  const [customDurationValue, setCustomDurationValue] = useState("");
  const [customDurationUnit, setCustomDurationUnit] = useState<"minutes" | "hours">("minutes");
  const customDurationMinutes = Number(customDurationValue) * (customDurationUnit === "hours" ? 60 : 1);
  const isCustomDurationValid = /^\d+$/.test(customDurationValue)
    && Number.isSafeInteger(customDurationMinutes) && customDurationMinutes > 0;
  const englishDurationMinutes = useCustomDuration ? customDurationMinutes : durationMinutes;
  const hasEnglishDuration = !useCustomDuration || isCustomDurationValid;
  const customDurationInputRef = useRef<HTMLInputElement>(null);
  const [gracePeriodHours, setGracePeriodHours] = useState<number>(24);

  // Refs cho cuộn, dropdown và focus lỗi
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const simPickerContainerRef = useRef<HTMLDivElement>(null);
  const simPickerButtonRef = useRef<HTMLButtonElement>(null);
  const verifySimBtnRef = useRef<HTMLButtonElement>(null);
  const englishRadioRef = useRef<HTMLButtonElement>(null);
  const dutchRadioRef = useRef<HTMLButtonElement>(null);
  const startingPriceRef = useRef<HTMLInputElement>(null);
  const reservePriceRef = useRef<HTMLInputElement>(null);
  const depositAmountRef = useRef<HTMLInputElement>(null);
  const minimumBidIncrementRef = useRef<HTMLInputElement>(null);
  const maxStepMultiplierRef = useRef<HTMLButtonElement>(null);
  const dutchDecreaseAmountRef = useRef<HTMLInputElement>(null);
  const dutchDecreaseIntervalRef = useRef<HTMLButtonElement>(null);
  const scheduleSectionRef = useRef<HTMLDivElement>(null);
  const walletBlockRef = useRef<HTMLDivElement>(null);

  const isDirty = step > 1 || hasUserEdited;

  const prefersReducedMotion = useCallback(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const focusElement = useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      window.requestAnimationFrame(() => {
        el.scrollIntoView({
          block: "center",
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        });
        el.focus({ preventScroll: true });
      });
    },
    [prefersReducedMotion]
  );

  const clearFieldError = useCallback((key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  // Định dạng tiền tệ VND
  const formatVND = (val: number) =>
    new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
      maximumFractionDigits: 0,
    }).format(val || 0);

  // Định dạng hiển thị thời lượng phiên
  const formatDurationText = (min: number) => {
    if (min < 60) return `${min} phút`;
    const hours = Math.floor(min / 60);
    const minutes = min % 60;
    if (minutes) return `${hours} giờ ${minutes} phút`;
    if (hours === 24) return "24 giờ (1 ngày)";
    if (hours === 48) return "48 giờ (2 ngày)";
    return `${hours} giờ`;
  };

  // Cuộn về đầu thân modal khi đổi bước
  useEffect(() => {
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
    setFieldErrors({});
  }, [step]);

  // Đưa field đang focus vào tầm nhìn trên màn hình hẹp khi bật bàn phím ảo
  const handleBodyFocusCapture = useCallback(
    (e: React.FocusEvent<HTMLDivElement>) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      ) {
        if (target instanceof HTMLInputElement && target.type === "checkbox") {
          return;
        }
        window.setTimeout(() => {
          target.scrollIntoView({
            block: "center",
            behavior: prefersReducedMotion() ? "auto" : "smooth",
          });
        }, 180);
      }
    },
    [prefersReducedMotion]
  );

  // 1. Tải danh sách SIM sở hữu đã xác thực (không đánh dấu isDirty khi tự động chọn SIM mặc định)
  useEffect(() => {
    let isMounted = true;
    async function loadUserSims() {
      setLoadingSims(true);
      try {
        const ownerships: SimOwnershipDto[] = await getMyOwnerships().catch(
          () => []
        );
        let mapped: OwnedSim[] = [];
        if (ownerships && ownerships.length > 0) {
          mapped = ownerships.map((o) => ({
            id: o.simNumberId || o.id,
            simNumber: formatPhoneNumber(o.phoneNumber),
            carrier: o.carrierName || o.carrierCode || "Viettel",
            carrierLogo: o.carrierLogo,
            carrierCode: o.carrierCode,
            simType: "Trả trước",
            acquiredFrom: "PERSONAL_IMPORT",
            ownershipStatus:
              o.verificationStatus === 2 || o.verificationStatus === "VERIFIED"
                ? "VERIFIED_OWNER"
                : "UNVERIFIED",
            estimatedValue: Number(o.price) || 0,
            createdDate: o.createdDate || new Date().toISOString(),
            hasActiveAuction: o.simStatus === "IN_AUCTION",
            formatRhythmId: o.formatRhythmId,
            formatRhythmName: o.formatRhythmName,
          }));
        } else {
          const res = await getMySims({ pageIndex: 1, pageSize: 50 });
          mapped = (res.items || []).map((item) => ({
            id: item.id,
            simNumber: formatPhoneNumber(item.phoneNumber),
            carrier: item.carrierName || "Viettel",
            carrierLogo: item.carrierLogo,
            carrierCode: item.carrierCode,
            simType: "Trả trước",
            acquiredFrom: "PERSONAL_IMPORT",
            ownershipStatus:
              item.verificationStatus === 2 ||
              item.verificationStatus === "VERIFIED"
                ? "VERIFIED_OWNER"
                : "UNVERIFIED",
            estimatedValue: Number(item.price) || 0,
            createdDate: item.createdDate || new Date().toISOString(),
            hasActiveAuction: item.simStatus === "IN_AUCTION",
            formatRhythmId: item.formatRhythmId,
            formatRhythmName: item.formatRhythmName,
            categoryNames: item.categoryNames || [],
          }));
        }

        if (isMounted) {
          setOwnedSimList(mapped);
          if (!initialSim && mapped.length > 0) {
            const firstEligible = mapped.find(
              (s) =>
                s.ownershipStatus === "VERIFIED_OWNER" && !s.hasActiveAuction
            );
            if (firstEligible) {
              setSelectedSim(firstEligible);
              if (firstEligible.estimatedValue > 0) {
                const base = Math.round(firstEligible.estimatedValue * 0.8);
                setStartingPrice(base);
                setReservePrice(Math.round(base * 1.15));
              }
            }
          }
        }
      } catch (err: unknown) {
        console.error("Không thể tải kho SIM:", err);
      } finally {
        if (isMounted) setLoadingSims(false);
      }
    }

    loadUserSims();
    return () => {
      isMounted = false;
    };
  }, [initialSim]);

  // 2. Tải số dư ví cá nhân (có retry)
  const loadWallet = useCallback(async () => {
    setLoadingWallet(true);
    setWalletError(null);
    try {
      const w = await walletService.getMyWallet({ includeDemoDeposits: false });
      setWallet(w);
    } catch (err: unknown) {
      console.error("Không thể tải số dư ví:", err);
      setWallet(null);
      setWalletError(
        err instanceof Error && err.message
          ? err.message
          : "Không thể tải số dư ví. Vui lòng thử lại."
      );
    } finally {
      setLoadingWallet(false);
    }
  }, []);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  // 3. Tính toán tiền cọc cam kết bán từ máy chủ
  const fetchSellerDeposit = useCallback(async (price: number) => {
    if (price < 0) {
      setSellerDepositCalc(null);
      setSellerDepositError("Giá khởi điểm không được là số âm.");
      return;
    }
    if (price === 0) {
      setSellerDepositCalc(null);
      setSellerDepositError(null);
      return;
    }
    setLoadingSellerDeposit(true);
    setSellerDepositError(null);
    try {
      const calc = await auctionService.calculateSellerDeposit(price);
      setSellerDepositCalc(calc);
    } catch (err: unknown) {
      console.warn("Chưa thể tính tiền cọc tự động:", err);
      setSellerDepositCalc(null);
      setSellerDepositError("Chưa thể tính khoản cọc lúc này.");
    } finally {
      setLoadingSellerDeposit(false);
    }
  }, []);

  useEffect(() => {
    if (startingPrice <= 0) {
      setSellerDepositCalc(null);
      setSellerDepositError(null);
      return;
    }
    const timer = setTimeout(() => {
      fetchSellerDeposit(startingPrice);
    }, 400);
    return () => clearTimeout(timer);
  }, [startingPrice, fetchSellerDeposit]);

  // Đóng dropdown chọn SIM khi bấm ra ngoài
  useEffect(() => {
    if (!isSimPickerOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (
        simPickerContainerRef.current &&
        !simPickerContainerRef.current.contains(e.target as Node)
      ) {
        setIsSimPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [isSimPickerOpen]);

  const requestClose = useCallback(() => {
    if (submitting) return;
    if (!isDirty) {
      onClose();
      return;
    }
    setShowDiscardConfirm(true);
  }, [submitting, isDirty, onClose]);

  // Quản lý phím Escape theo thứ tự ưu tiên lớp phủ
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (!isEkycVerified) {
        e.preventDefault();
        onClose();
        return;
      }
      if (submitting) return;
      e.preventDefault();
      if (showDiscardConfirm) {
        setShowDiscardConfirm(false);
        return;
      }
      if (guideOpen) {
        setGuideOpen(false);
        return;
      }
      if (isSimPickerOpen) {
        setIsSimPickerOpen(false);
        simPickerButtonRef.current?.focus();
        return;
      }
      requestClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    isEkycVerified,
    submitting,
    showDiscardConfirm,
    guideOpen,
    isSimPickerOpen,
    requestClose,
    onClose,
  ]);

  // Lọc các SIM đủ điều kiện niêm yết
  const verifiedEligibleSims = useMemo(() => {
    return ownedSimList.filter(
      (s) => s.ownershipStatus === "VERIFIED_OWNER" && !s.hasActiveAuction
    );
  }, [ownedSimList]);

  // Cập nhật mô hình đấu giá (không ghi đè giá trị nếu người dùng bấm lại mô hình đang chọn)
  const handleAuctionTypeChange = (newType: AuctionTypeEnum) => {
    if (newType === auctionType) return;
    setHasUserEdited(true);
    setAuctionType(newType);
    clearFieldError("reservePrice");
    clearFieldError("minimumBidIncrement");
    clearFieldError("maxStepMultiplier");
    clearFieldError("dutchDecreaseAmount");
    clearFieldError("dutchDecreaseIntervalSeconds");

    if (newType === AuctionTypeEnum.DUTCH) {
      setReservePrice(Math.round(startingPrice * 0.6));
      if (durationMinutes < 60) {
        setDurationMinutes(1440);
      }
    } else {
      setReservePrice(Math.round(startingPrice * 1.15));
    }
  };

  // Mô phỏng số bước và thời gian cho đấu giá giảm dần (Hà Lan)
  const dutchSimulation = useMemo(() => {
    if (auctionType !== AuctionTypeEnum.DUTCH) return null;
    const priceGap = Math.max(0, startingPrice - reservePrice);
    if (dutchDecreaseAmount <= 0 || priceGap <= 0) return null;
    const steps = Math.ceil(priceGap / dutchDecreaseAmount);
    const totalSeconds = steps * dutchDecreaseIntervalSeconds;
    const totalMinutes = Math.floor(totalSeconds / 60);
    const remSeconds = totalSeconds % 60;
    const timeStr =
      totalMinutes > 0
        ? `${totalMinutes} phút${remSeconds > 0 ? ` ${remSeconds} giây` : ""}`
        : `${remSeconds} giây`;
    return { steps, totalSeconds, timeStr, priceGap };
  }, [
    auctionType,
    startingPrice,
    reservePrice,
    dutchDecreaseAmount,
    dutchDecreaseIntervalSeconds,
  ]);

  // Tóm tắt động cho mục "Tùy chỉnh nâng cao"
  const advancedRulesSummary = useMemo(() => {
    const extText = enableAutoExtension
      ? `Bù ${extensionDurationSeconds / 60} phút ở ${extensionThresholdSeconds / 60} phút cuối`
      : "Bù giờ: Tắt";
    const runnerUpText = requireSellerApprovalForRunnerUp
      ? "Duyệt người về nhì: Bật"
      : "Duyệt người về nhì: Tắt";
    const minTwoText = requireMinTwoParticipants
      ? "Tối thiểu 2 người cọc: Bật"
      : "Tối thiểu 2 người cọc: Tắt";
    return `${extText} · Tối đa ${maxStepMultiplier}x bước giá · ${runnerUpText} · ${minTwoText}`;
  }, [
    enableAutoExtension,
    extensionDurationSeconds,
    extensionThresholdSeconds,
    maxStepMultiplier,
    requireSellerApprovalForRunnerUp,
    requireMinTwoParticipants,
  ]);

  // Yêu cầu gợi ý định giá thông minh
  const handleRequestAiValuation = async () => {
    if (!selectedSim) return;
    setLoadingAi(true);
    try {
      const cleanPhone = selectedSim.simNumber.replace(/\D/g, "");
      const isGuid = Boolean(
        selectedSim.id &&
          /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
            selectedSim.id
          )
      );
      const res = await aiValuationService.estimatePrice({
        simNumberId: isGuid ? selectedSim.id : undefined,
        phoneNumber: cleanPhone,
      });
      setAiValuation(res);
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Chưa thể định giá tự động",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Vui lòng thử lại sau.",
      });
    } finally {
      setLoadingAi(false);
    }
  };

  // Áp dụng mức giá gợi ý
  const handleApplyAiPrice = () => {
    if (!aiValuation?.suggestedPrice) return;
    const base = Math.round(aiValuation.suggestedPrice);
    setHasUserEdited(true);
    setStartingPrice(base);
    if (auctionType === AuctionTypeEnum.DUTCH) {
      setReservePrice(Math.round(base * 0.6));
    } else {
      setReservePrice(Math.round(base * 1.15));
    }
    setDepositAmount(Math.max(500_000, Math.round(base * 0.1)));
    clearFieldError("startingPrice");
    clearFieldError("reservePrice");
    clearFieldError("depositAmount");
  };

  // Kiểm tra điều kiện định danh eKYC
  if (!isEkycVerified) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ekyc-gate-title"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-amber-600 shrink-0" />
              <h3
                id="ekyc-gate-title"
                className="text-base font-semibold text-slate-900"
              >
                Yêu cầu định danh tài khoản
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="size-11 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600"
            >
              <X className="size-5" />
            </button>
          </div>
          <p className="text-[13px] text-slate-600 leading-relaxed mb-6">
            Theo quy định đảm bảo tính pháp lý và an toàn giao dịch trên sàn
            TrustSim, chủ tài khoản cần hoàn tất bước{" "}
            <strong className="text-slate-900">
              xác thực danh tính điện tử
            </strong>{" "}
            trước khi mở phiên đấu giá công khai.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-4 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600"
            >
              Để sau
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onNavigateToEkyc) onNavigateToEkyc();
              }}
              className="h-11 px-4 rounded-lg bg-[#001743] hover:bg-[#00266B] text-sm font-semibold text-white flex items-center justify-center gap-1.5 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
            >
              <span>Xác thực danh tính</span>
              <ArrowRight className="size-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Chuyển bước kế tiếp kèm kiểm tra tính hợp lệ tại từng trường
  const handleNext = () => {
    if (step === 1) {
      if (!selectedSim) {
        setFieldErrors({
          sim: "Vui lòng chọn một số SIM đã xác thực chính chủ để tiếp tục.",
        });
        focusElement(verifySimBtnRef.current || simPickerButtonRef.current);
        return;
      }
    }

    if (step === 2) {
      const errors: Record<string, string> = {};
      let firstInvalid: HTMLElement | null = null;

      if (startingPrice <= 0) {
        errors.startingPrice = "Giá khởi điểm phải lớn hơn 0 ₫.";
        firstInvalid = firstInvalid || startingPriceRef.current;
      }

      if (auctionType === AuctionTypeEnum.DUTCH) {
        if (!reservePrice || reservePrice <= 0) {
          errors.reservePrice =
            "Đấu giá giảm dần bắt buộc phải có giá sàn lớn hơn 0 ₫.";
          firstInvalid = firstInvalid || reservePriceRef.current;
        } else if (startingPrice > 0 && reservePrice > startingPrice) {
          errors.reservePrice =
            "Giá sàn dừng giảm phải nhỏ hơn hoặc bằng giá khởi điểm.";
          firstInvalid = firstInvalid || reservePriceRef.current;
        }
      } else if (
        reservePrice > 0 &&
        startingPrice > 0 &&
        reservePrice < startingPrice
      ) {
        errors.reservePrice =
          "Mức giá kỳ vọng tối thiểu phải lớn hơn hoặc bằng giá khởi điểm.";
        firstInvalid = firstInvalid || reservePriceRef.current;
      }

      if (depositAmount < 0) {
        errors.depositAmount = "Tiền đặt cọc không được nhỏ hơn 0 ₫.";
        firstInvalid = firstInvalid || depositAmountRef.current;
      }

      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        focusElement(firstInvalid);
        return;
      }
    }

    if (step === 3) {
      const errors: Record<string, string> = {};
      let firstInvalid: HTMLElement | null = null;

      if (auctionType === AuctionTypeEnum.ENGLISH) {
        if (minimumBidIncrement <= 0) {
          errors.minimumBidIncrement =
            "Bước giá tối thiểu mỗi lượt phải lớn hơn 0 ₫.";
          firstInvalid = firstInvalid || minimumBidIncrementRef.current;
        }
        if (maxStepMultiplier < 1) {
          errors.maxStepMultiplier =
            "Mức nhảy giá tối đa mỗi lượt phải lớn hơn hoặc bằng 1.";
          setShowAdvancedRules(true);
          firstInvalid = firstInvalid || maxStepMultiplierRef.current;
        }
      } else {
        if (dutchDecreaseAmount <= 0) {
          errors.dutchDecreaseAmount =
            "Mức giảm giá mỗi chu kỳ phải lớn hơn 0 ₫.";
          firstInvalid = firstInvalid || dutchDecreaseAmountRef.current;
        }
        if (dutchDecreaseIntervalSeconds <= 0) {
          errors.dutchDecreaseIntervalSeconds =
            "Chu kỳ giảm giá phải lớn hơn 0 giây.";
          firstInvalid = firstInvalid || dutchDecreaseIntervalRef.current;
        }
      }

      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        focusElement(firstInvalid);
        return;
      }
    }

    setFieldErrors({});
    setStep((prev) => Math.min(prev + 1, 4));
  };

  const handlePrev = () => {
    setFieldErrors({});
    setStep((prev) => Math.max(prev - 1, 1));
  };

  // Xác nhận tạo phiên đấu giá
  const handleSubmit = async () => {
    if (!selectedSim) {
      setStep(1);
      setFieldErrors({ sim: "Vui lòng chọn số SIM để đấu giá." });
      return;
    }

    // Thời gian phiên
    const now = Date.now();
    let startAtDate: Date;
    if (startPreset === "0") {
      startAtDate = new Date(now + 60 * 1000);
    } else if (startPreset === "custom" && customStartAt) {
      startAtDate = new Date(customStartAt);
    } else {
      const delayMin = Number(startPreset) || 15;
      startAtDate = new Date(now + delayMin * 60 * 1000);
    }

    const regStartDate = new Date(now - 60 * 1000);
    const regEndDate = new Date(startAtDate.getTime());
    const effectiveDurationMinutes =
      auctionType === AuctionTypeEnum.DUTCH
        ? Math.max(
            durationMinutes,
            1440,
            Math.ceil((dutchSimulation?.totalSeconds || 0) / 60)
          )
        : englishDurationMinutes;
    const endAtDate = new Date(
      startAtDate.getTime() + effectiveDurationMinutes * 60 * 1000
    );
    const endYear = endAtDate.getUTCFullYear();
    if (auctionType === AuctionTypeEnum.ENGLISH && useCustomDuration &&
        (!hasEnglishDuration || !Number.isFinite(endYear) || endYear > 9999)) {
      setFieldErrors({ schedule: "Vui lòng nhập số nguyên dương theo phút hoặc giờ trong phạm vi hợp lệ." });
      focusElement(customDurationInputRef.current);
      return;
    }

    // Kiểm tra theo bộ quy tắc máy chủ
    const valRes = auctionValidators.validateCreateAuction({
      simNumberId: selectedSim.id,
      startingPrice: Number(startingPrice),
      reservePrice: reservePrice > 0 ? Number(reservePrice) : undefined,
      auctionType: Number(auctionType),
      registrationStartAt: regStartDate,
      registrationEndAt: regEndDate,
      startAt: startAtDate,
      endAt: endAtDate,
    });

    if (!valRes.isValid) {
      setFieldErrors({
        schedule:
          valRes.error || "Vui lòng kiểm tra lại lịch trình và mức giá.",
      });
      focusElement(scheduleSectionRef.current);
      return;
    }

    if (loadingWallet || loadingSellerDeposit) {
      setFieldErrors({
        walletBalance:
          "Hệ thống đang đối chiếu số dư ví và khoản cọc. Vui lòng đợi trong giây lát.",
      });
      focusElement(walletBlockRef.current);
      return;
    }

    if (walletError || !wallet) {
      setFieldErrors({
        walletBalance:
          walletError ||
          "Chưa tải được thông tin ví để xác minh số dư. Vui lòng bấm Thử lại.",
      });
      focusElement(walletBlockRef.current);
      return;
    }

    if (sellerDepositError) {
      setFieldErrors({
        walletBalance:
          "Chưa tính được khoản cọc người bán. Vui lòng bấm Thử lại trước khi khởi tạo phiên.",
      });
      focusElement(walletBlockRef.current);
      return;
    }

    // Kiểm tra số dư ví khả dụng của người bán
    const requiredSellerDeposit = sellerDepositCalc?.sellerDepositAmount || 0;
    const currentBalance = wallet.availableBalance;
    if (requiredSellerDeposit > 0 && currentBalance < requiredSellerDeposit) {
      setFieldErrors({
        walletBalance: `Số dư khả dụng (${formatVND(currentBalance)}) chưa đủ để tạm khóa khoản cọc (${formatVND(requiredSellerDeposit)}). Vui lòng nạp thêm tiền vào ví.`,
      });
      focusElement(walletBlockRef.current);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const payload: CreateAuctionPayload = {
        simNumberId: selectedSim.id,
        auctionType: Number(auctionType),
        startingPrice: Number(startingPrice),
        reservePrice: reservePrice > 0 ? Number(reservePrice) : undefined,
        depositAmount: depositAmount >= 0 ? Number(depositAmount) : 0,
        startAt: startAtDate.toISOString(),
        endAt: endAtDate.toISOString(),
        registrationStartAt: regStartDate.toISOString(),
        registrationEndAt: regEndDate.toISOString(),
        paymentGracePeriodHours: Math.max(1, gracePeriodHours),
        paymentGracePeriodMinutes: gracePeriodHours * 60,
        minimumBidIncrement:
          auctionType === AuctionTypeEnum.ENGLISH
            ? Number(minimumBidIncrement)
            : undefined,
        maxStepMultiplier:
          auctionType === AuctionTypeEnum.ENGLISH
            ? Number(maxStepMultiplier)
            : undefined,
        extensionThresholdSeconds:
          auctionType === AuctionTypeEnum.ENGLISH && enableAutoExtension
            ? Number(extensionThresholdSeconds)
            : 0,
        extensionDurationSeconds:
          auctionType === AuctionTypeEnum.ENGLISH && enableAutoExtension
            ? Number(extensionDurationSeconds)
            : 0,
        maximumExtensionCount:
          auctionType === AuctionTypeEnum.ENGLISH && enableAutoExtension
            ? Number(maximumExtensionCount)
            : 0,
        maxSnipeExtensionsPerParticipant:
          auctionType === AuctionTypeEnum.ENGLISH && enableAutoExtension
            ? Number(maxSnipeExtensionsPerParticipant)
            : 0,
        marginPercentage: Number(marginPercentage),
        maxPriceGapRatioForRunnerUp: Number(maxPriceGapRatioForRunnerUp),
        minimumUniqueBiddersForRunnerUp: Number(minimumUniqueBiddersForRunnerUp),
        requireSellerApprovalForRunnerUp: requireSellerApprovalForRunnerUp,
        requireMinTwoParticipants,
        dutchDecreaseAmount:
          auctionType === AuctionTypeEnum.DUTCH
            ? Number(dutchDecreaseAmount)
            : undefined,
        dutchDecreaseIntervalSeconds:
          auctionType === AuctionTypeEnum.DUTCH
            ? Number(dutchDecreaseIntervalSeconds)
            : undefined,
      };

      const result = await auctionService.createAuction(payload);
      addToast({
        type: "success",
        title: "Tạo phiên đấu giá thành công",
        message: `Phiên đấu giá cho số SIM ${selectedSim.simNumber} (mã: ${result?.auctionCode || "Mới"}) đã được tạo thành công.`,
      });
      onSuccess(result?.auctionCode || "Mới");
      onClose();
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Không thể tạo phiên",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Đã xảy ra lỗi khi tạo phiên đấu giá. Vui lòng thử lại.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const stepsList = [
    { num: 1, label: "Số SIM & Mô hình", shortLabel: "SIM" },
    { num: 2, label: "Giá & Đặt cọc", shortLabel: "Giá" },
    { num: 3, label: "Quy tắc vận hành", shortLabel: "Quy tắc" },
    { num: 4, label: "Lịch trình & Xác nhận", shortLabel: "Xác nhận" },
  ];

  const requiredSellerDeposit = sellerDepositCalc?.sellerDepositAmount || 0;
  const currentBalance = wallet?.availableBalance ?? 0;
  const remainingBalance = currentBalance - requiredSellerDeposit;
  const hasEnoughBalance =
    !loadingWallet && !walletError && wallet !== null && remainingBalance >= 0;

  const startPresetLabel =
    START_PRESETS.find((p) => p.val === startPreset)?.label ||
    `Mở sau ${startPreset} phút`;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-auction-wizard-title"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) requestClose();
        }}
        className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-6"
      >
        <div className="relative flex flex-col w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] rounded-none sm:rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          {/* ── CỐ ĐỊNH: HEADER ── */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="create-auction-wizard-title"
                  className="text-base sm:text-lg font-semibold text-slate-900 truncate"
                >
                  Thiết lập phiên đấu giá số SIM
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[13px] font-semibold bg-[#001743]/8 text-[#001743] border border-[#001743]/20 shrink-0">
                  Bước {step}/4
                </span>
              </div>
              <p className="text-[13px] text-slate-500 mt-0.5 hidden sm:block">
                Tạo phiên đấu giá minh bạch, tuân thủ quy chế sàn TrustSim
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="min-h-[40px] h-10 rounded-lg border border-slate-300 px-3 text-[13px] font-semibold text-slate-700 transition-colors motion-reduce:transition-none hover:border-[#001743] hover:text-[#001743] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 whitespace-nowrap"
              >
                <span className="sm:hidden">Hướng dẫn</span>
                <span className="hidden sm:inline">Hướng dẫn tạo phiên</span>
              </button>
              <button
                type="button"
                onClick={requestClose}
                aria-label="Đóng"
                title="Đóng"
                className="size-11 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 shrink-0"
              >
                <X className="size-5" />
              </button>
            </div>
          </div>

          {/* ── CỐ ĐỊNH: THANH TIẾN TRÌNH 4 BƯỚC ── */}
          <div className="px-4 sm:px-6 pt-3 pb-2.5 bg-slate-50/70 border-b border-slate-200 shrink-0">
            <div className="grid grid-cols-4 gap-2">
              {stepsList.map((s) => {
                const isPast = step > s.num;
                const isCurrent = step === s.num;
                return (
                  <div key={s.num} className="flex flex-col gap-1.5 min-w-0">
                    <div
                      className={`h-1.5 rounded-full transition-colors motion-reduce:transition-none ${
                        isPast || isCurrent ? "bg-[#001743]" : "bg-slate-200"
                      }`}
                    />
                    <span
                      className={`text-[13px] truncate ${
                        isCurrent
                          ? "font-semibold text-[#001743]"
                          : isPast
                            ? "font-medium text-slate-700"
                            : "text-slate-500"
                      }`}
                    >
                      {s.num}.{" "}
                      <span className="hidden sm:inline">{s.label}</span>
                      <span className="sm:hidden">{s.shortLabel}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ── NỘI DUNG CUỘN ── */}
          <div
            ref={bodyScrollRef}
            onFocusCapture={handleBodyFocusCapture}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-6 pb-20 sm:pb-6"
          >
            {/* ========================================================================= */}
            {/* BƯỚC 1: CHỌN SỐ SIM & MÔ HÌNH ĐẤU GIÁ */}
            {/* ========================================================================= */}
            {step === 1 && (
              <div className="space-y-6">
                {/* Nhóm 1.1: Chọn số SIM */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <Smartphone className="size-4 text-slate-700" />
                      <span>Số SIM đưa lên đấu giá</span>
                      <span className="text-[13px] font-normal text-slate-500">
                        (bắt buộc)
                      </span>
                    </label>
                    <span className="text-[13px] text-slate-500">
                      Chỉ áp dụng SIM đã xác thực chính chủ
                    </span>
                  </div>

                  {loadingSims ? (
                    <div className="p-6 border border-slate-200 rounded-xl bg-slate-50 flex items-center justify-center gap-2 text-slate-600 text-sm">
                      <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-[#001743]" />
                      <span>
                        Đang kiểm tra danh sách SIM chính chủ của bạn...
                      </span>
                    </div>
                  ) : verifiedEligibleSims.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 text-center space-y-3">
                      <div className="size-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
                        <ShieldAlert className="size-5" />
                      </div>
                      <div className="space-y-1.5">
                        <h4 className="font-semibold text-slate-900 text-sm">
                          Chưa có số SIM nào hoàn tất xác thực chính chủ
                        </h4>
                        <p className="text-[13px] text-slate-600 max-w-md mx-auto leading-relaxed">
                          Bạn cần xác thực quyền sở hữu với nhà mạng qua mã tin
                          nhắn SMS trước khi mở phiên đấu giá công khai.
                        </p>
                      </div>
                      <div>
                        <button
                          ref={verifySimBtnRef}
                          type="button"
                          onClick={() => {
                            onClose();
                            if (onNavigateToVerifySim) onNavigateToVerifySim();
                          }}
                          className="h-11 px-4 rounded-lg bg-[#001743] hover:bg-[#00266B] text-white text-sm font-semibold transition-colors motion-reduce:transition-none inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
                        >
                          <ShieldCheck className="size-4" />
                          <span>Xác thực quyền sở hữu SIM ngay</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div ref={simPickerContainerRef} className="space-y-2">
                      {selectedSim && (
                        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="size-11 rounded-lg bg-[#001743]/8 border border-[#001743]/20 flex items-center justify-center text-[#001743] font-bold text-[13px] shrink-0">
                              SIM
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xl font-bold text-slate-900">
                                  {selectedSim.simNumber}
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full text-[13px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                                  <CheckCircle2 className="size-3.5" />
                                  <span>Chính chủ</span>
                                </span>
                              </div>
                              <div className="text-[13px] text-slate-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span>
                                  Nhà mạng:{" "}
                                  <strong className="text-slate-800">
                                    {selectedSim.carrier}
                                  </strong>
                                </span>
                                {selectedSim.formatRhythmName && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      Thế số:{" "}
                                      <strong className="text-slate-800">
                                        {selectedSim.formatRhythmName}
                                      </strong>
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {verifiedEligibleSims.length > 1 && (
                            <button
                              ref={simPickerButtonRef}
                              type="button"
                              aria-expanded={isSimPickerOpen}
                              aria-controls="wizard-sim-picker-list"
                              onClick={() =>
                                setIsSimPickerOpen((prev) => !prev)
                              }
                              className="h-11 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600"
                            >
                              <span>Đổi SIM khác</span>
                              <ChevronDown
                                className={`size-4 transition-transform motion-reduce:transition-none ${
                                  isSimPickerOpen ? "rotate-180" : ""
                                }`}
                              />
                            </button>
                          )}
                        </div>
                      )}

                      {isSimPickerOpen && (
                        <div
                          id="wizard-sim-picker-list"
                          className="border border-slate-300 rounded-xl bg-white p-2 space-y-1 max-h-60 overflow-y-auto"
                        >
                          <div className="px-3 py-1 text-[13px] font-semibold text-slate-500">
                            Chọn số SIM trong kho ({verifiedEligibleSims.length})
                          </div>
                          {verifiedEligibleSims.map((s) => {
                            const isSelected = selectedSim?.id === s.id;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => {
                                  setHasUserEdited(true);
                                  setSelectedSim(s);
                                  setAiValuation(null);
                                  setIsSimPickerOpen(false);
                                  clearFieldError("sim");
                                  if (s.estimatedValue > 0) {
                                    const base = Math.round(
                                      s.estimatedValue * 0.8
                                    );
                                    setStartingPrice(base);
                                    setReservePrice(
                                      auctionType === AuctionTypeEnum.DUTCH
                                        ? Math.round(base * 0.6)
                                        : Math.round(base * 1.15)
                                    );
                                  }
                                }}
                                className={`w-full min-h-[44px] px-3 py-2.5 rounded-lg text-left text-[13px] flex items-center justify-between transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 ${
                                  isSelected
                                    ? "bg-[#001743]/8 text-[#001743] font-semibold"
                                    : "hover:bg-slate-50 text-slate-700"
                                }`}
                              >
                                <div className="min-w-0">
                                  <span className="font-mono text-sm font-bold mr-2">
                                    {s.simNumber}
                                  </span>
                                  <span className="text-slate-500">
                                    {s.carrier}
                                    {s.formatRhythmName
                                      ? ` · ${s.formatRhythmName}`
                                      : ""}
                                  </span>
                                </div>
                                {isSelected && (
                                  <Check className="size-4 text-[#001743] shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {fieldErrors.sim && (
                    <p
                      id="sim-error"
                      role="alert"
                      className="text-[13px] font-medium text-rose-600"
                    >
                      {fieldErrors.sim}
                    </p>
                  )}
                </div>

                {/* Nhóm 1.2: Chọn mô hình đấu giá */}
                <div className="space-y-2">
                  <span
                    id="auction-model-label"
                    className="text-sm font-semibold text-slate-900 flex items-center gap-1.5"
                  >
                    <span>Chọn mô hình đấu giá</span>
                    <span className="text-[13px] font-normal text-slate-500">
                      (bắt buộc)
                    </span>
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="auction-model-label"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                  >
                    {/* Mô hình 1: Đấu giá tăng dần */}
                    <button
                      ref={englishRadioRef}
                      type="button"
                      role="radio"
                      aria-checked={auctionType === AuctionTypeEnum.ENGLISH}
                      onClick={() =>
                        handleAuctionTypeChange(AuctionTypeEnum.ENGLISH)
                      }
                      onKeyDown={(e) => {
                        if (
                          e.key === "ArrowRight" ||
                          e.key === "ArrowDown"
                        ) {
                          e.preventDefault();
                          handleAuctionTypeChange(AuctionTypeEnum.DUTCH);
                          dutchRadioRef.current?.focus();
                        }
                      }}
                      className={`min-h-[44px] w-full text-left rounded-xl border p-4 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                        auctionType === AuctionTypeEnum.ENGLISH
                          ? "border-[#001743] bg-[#001743]/[0.04] ring-1 ring-[#001743]"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`size-9 rounded-lg flex items-center justify-center shrink-0 ${
                              auctionType === AuctionTypeEnum.ENGLISH
                                ? "bg-[#001743] text-white"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            <TrendingUp className="size-4" />
                          </div>
                          <span className="text-[15px] font-semibold text-slate-900">
                            Đấu giá tăng dần
                          </span>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`size-4 rounded-full border flex items-center justify-center shrink-0 ${
                            auctionType === AuctionTypeEnum.ENGLISH
                              ? "border-[#001743] bg-[#001743]"
                              : "border-slate-300 bg-white"
                          }`}
                        >
                          {auctionType === AuctionTypeEnum.ENGLISH && (
                            <span className="size-1.5 rounded-full bg-white" />
                          )}
                        </span>
                      </div>
                      <p className="text-[13px] text-slate-600 mt-2.5 leading-relaxed">
                        Người mua trả giá cao dần theo từng bước giá cho đến khi
                        kết thúc phiên.
                      </p>
                      <p className="text-[13px] font-medium text-slate-700 mt-2.5 pt-2.5 border-t border-slate-100">
                        Điểm chính: Tự động bù giờ phút chót để tối ưu giá bán.
                      </p>
                    </button>

                    {/* Mô hình 2: Đấu giá giảm dần */}
                    <button
                      ref={dutchRadioRef}
                      type="button"
                      role="radio"
                      aria-checked={auctionType === AuctionTypeEnum.DUTCH}
                      onClick={() =>
                        handleAuctionTypeChange(AuctionTypeEnum.DUTCH)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                          e.preventDefault();
                          handleAuctionTypeChange(AuctionTypeEnum.ENGLISH);
                          englishRadioRef.current?.focus();
                        }
                      }}
                      className={`min-h-[44px] w-full text-left rounded-xl border p-4 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                        auctionType === AuctionTypeEnum.DUTCH
                          ? "border-[#001743] bg-[#001743]/[0.04] ring-1 ring-[#001743]"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`size-9 rounded-lg flex items-center justify-center shrink-0 ${
                              auctionType === AuctionTypeEnum.DUTCH
                                ? "bg-[#001743] text-white"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            <TrendingDown className="size-4" />
                          </div>
                          <span className="text-[15px] font-semibold text-slate-900">
                            Đấu giá giảm dần
                          </span>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`size-4 rounded-full border flex items-center justify-center shrink-0 ${
                            auctionType === AuctionTypeEnum.DUTCH
                              ? "border-[#001743] bg-[#001743]"
                              : "border-slate-300 bg-white"
                          }`}
                        >
                          {auctionType === AuctionTypeEnum.DUTCH && (
                            <span className="size-1.5 rounded-full bg-white" />
                          )}
                        </span>
                      </div>
                      <p className="text-[13px] text-slate-600 mt-2.5 leading-relaxed">
                        Giá tự động giảm theo chu kỳ và chốt bán ngay cho người
                        mua đầu tiên.
                      </p>
                      <p className="text-[13px] font-medium text-slate-700 mt-2.5 pt-2.5 border-t border-slate-100">
                        Điểm chính: Bán nhanh theo thời hạn, dừng tại giá sàn.
                      </p>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* BƯỚC 2: GIÁ & ĐẶT CỌC */}
            {/* ========================================================================= */}
            {step === 2 && (
              <div className="space-y-6">
                {/* Nhóm 2.1: Các mức giá & tiền cọc */}
                <div className="space-y-4">
                  {/* Giá khởi điểm */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="starting-price-input"
                      className="text-sm font-semibold text-slate-900 flex items-center gap-1.5"
                    >
                      <span>Giá khởi điểm</span>
                      <span className="text-[13px] font-normal text-slate-500">
                        (bắt buộc)
                      </span>
                    </label>
                    <FormattedCurrencyInput
                      id="starting-price-input"
                      inputRef={startingPriceRef}
                      value={startingPrice}
                      onChange={(val) => {
                        setHasUserEdited(true);
                        setStartingPrice(val);
                        clearFieldError("startingPrice");
                        clearFieldError("reservePrice");
                      }}
                      placeholder="Nhập giá khởi điểm..."
                      hasError={Boolean(fieldErrors.startingPrice)}
                      ariaDescribedBy={
                        fieldErrors.startingPrice
                          ? "starting-price-error"
                          : undefined
                      }
                    />
                    {fieldErrors.startingPrice && (
                      <p
                        id="starting-price-error"
                        role="alert"
                        className="text-[13px] font-medium text-rose-600"
                      >
                        {fieldErrors.startingPrice}
                      </p>
                    )}

                    {/* Các nút chọn nhanh mức giá */}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {[
                        2_000_000,
                        5_000_000,
                        10_000_000,
                        20_000_000,
                        50_000_000,
                      ].map((p) => {
                        const isSelected = startingPrice === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              setHasUserEdited(true);
                              setStartingPrice(p);
                              if (auctionType === AuctionTypeEnum.DUTCH) {
                                setReservePrice(Math.round(p * 0.6));
                              } else {
                                setReservePrice(Math.round(p * 1.15));
                              }
                              clearFieldError("startingPrice");
                              clearFieldError("reservePrice");
                            }}
                            className={`min-h-[40px] h-10 px-3.5 rounded-lg border text-[13px] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                              isSelected
                                ? "border-[#001743] bg-[#001743] text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                            }`}
                          >
                            {p.toLocaleString("vi-VN")} ₫
                          </button>
                        );
                      })}
                    </div>

                    {/* Gợi ý định giá AI dạng 1 dòng hành động phụ */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[13px]">
                      {aiValuation?.suggestedPrice ? (
                        <>
                          <span className="text-slate-700">
                            Gợi ý AI cho SIM {selectedSim?.simNumber}:{" "}
                            <strong className="font-mono text-slate-900">
                              {formatVND(aiValuation.suggestedPrice)}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={handleApplyAiPrice}
                            className="min-h-[40px] h-10 px-3 rounded-lg border border-[#001743]/25 bg-[#001743]/8 text-[#001743] hover:bg-[#001743] hover:text-white text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                          >
                            <Check className="size-3.5" />
                            <span>Áp dụng giá gợi ý</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="text-slate-500">
                            Cần tham khảo mức giá thị trường?
                          </span>
                          <button
                            type="button"
                            onClick={handleRequestAiValuation}
                            disabled={loadingAi || !selectedSim}
                            className="min-h-[40px] h-10 px-3 rounded-lg text-[13px] font-semibold text-[#001743] hover:bg-slate-100 inline-flex items-center gap-1.5 transition-colors motion-reduce:transition-none disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                          >
                            {loadingAi ? (
                              <>
                                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none text-[#001743]" />
                                <span>Đang phân tích giá...</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="size-3.5 text-[#001743]" />
                                <span>Gợi ý giá từ AI</span>
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Giá sàn (Hà Lan) hoặc Giá kỳ vọng (Anh) */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reserve-price-input"
                      className="text-sm font-semibold text-slate-900 flex items-center gap-1.5"
                    >
                      {auctionType === AuctionTypeEnum.DUTCH ? (
                        <>
                          <span>Giá sàn dừng giảm</span>
                          <span className="text-[13px] font-normal text-slate-500">
                            (bắt buộc)
                          </span>
                        </>
                      ) : (
                        <span>Giá kỳ vọng tối thiểu (Tùy chọn)</span>
                      )}
                    </label>
                    <FormattedCurrencyInput
                      id="reserve-price-input"
                      inputRef={reservePriceRef}
                      value={reservePrice}
                      onChange={(val) => {
                        setHasUserEdited(true);
                        setReservePrice(val);
                        clearFieldError("reservePrice");
                      }}
                      placeholder={
                        auctionType === AuctionTypeEnum.DUTCH
                          ? "Mức giá tối thiểu dừng giảm..."
                          : "Giá bảo lưu không bắt buộc..."
                      }
                      hasError={Boolean(fieldErrors.reservePrice)}
                      ariaDescribedBy={
                        fieldErrors.reservePrice
                          ? "reserve-price-error"
                          : "reserve-price-help"
                      }
                    />
                    {fieldErrors.reservePrice && (
                      <p
                        id="reserve-price-error"
                        role="alert"
                        className="text-[13px] font-medium text-rose-600"
                      >
                        {fieldErrors.reservePrice}
                      </p>
                    )}
                    <p
                      id="reserve-price-help"
                      className="text-[13px] text-slate-500 leading-relaxed"
                    >
                      {auctionType === AuctionTypeEnum.DUTCH
                        ? "Khi giá tự động hạ tới mức sàn này, hệ thống sẽ dừng giảm để bảo vệ tài sản của bạn."
                        : "Nếu lượt trả giá cao nhất khi kết thúc thấp hơn mức này, bạn có quyền cân nhắc trước khi bán."}
                    </p>
                  </div>

                  {/* Tiền đặt cọc của người tham gia */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="deposit-amount-input"
                      className="text-sm font-semibold text-slate-900 flex items-center gap-1.5"
                    >
                      <span>Tiền đặt cọc của người tham gia</span>
                      <span className="text-[13px] font-normal text-slate-500">
                        (bắt buộc)
                      </span>
                    </label>
                    <FormattedCurrencyInput
                      id="deposit-amount-input"
                      inputRef={depositAmountRef}
                      value={depositAmount}
                      onChange={(val) => {
                        setHasUserEdited(true);
                        setDepositAmount(val);
                        clearFieldError("depositAmount");
                      }}
                      placeholder="Nhập số tiền đặt cọc..."
                      hasError={Boolean(fieldErrors.depositAmount)}
                      ariaDescribedBy={
                        fieldErrors.depositAmount
                          ? "deposit-amount-error"
                          : undefined
                      }
                    />
                    {fieldErrors.depositAmount && (
                      <p
                        id="deposit-amount-error"
                        role="alert"
                        className="text-[13px] font-medium text-rose-600"
                      >
                        {fieldErrors.depositAmount}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {[500_000, 1_000_000, 2_000_000, 5_000_000].map((c) => {
                        const isSelected = depositAmount === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => {
                              setHasUserEdited(true);
                              setDepositAmount(c);
                              clearFieldError("depositAmount");
                            }}
                            className={`min-h-[40px] h-10 px-3.5 rounded-lg border text-[13px] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                              isSelected
                                ? "border-[#001743] bg-[#001743] text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                            }`}
                          >
                            {c.toLocaleString("vi-VN")} ₫
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Nhóm 2.2: Cọc người bán & Số dư khả dụng hiển thị sát nhau */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Wallet className="size-4 text-[#001743]" />
                    <h4 className="text-sm font-semibold text-slate-900">
                      Cọc người bán & Đối chiếu số dư ví
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Ô 1: Khoản cọc sẽ khóa */}
                    <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-1">
                      <span className="text-[13px] font-medium text-slate-600 block">
                        Cọc cam kết sẽ tạm khóa
                      </span>
                      {loadingSellerDeposit ? (
                        <div className="flex items-center gap-1.5 text-[13px] text-slate-600 pt-0.5">
                          <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-[#001743]" />
                          <span>Đang tính toán...</span>
                        </div>
                      ) : sellerDepositError ? (
                        <div className="space-y-1.5">
                          <p className="text-[13px] font-medium text-amber-800">
                            {sellerDepositError}
                          </p>
                          <button
                            type="button"
                            onClick={() => fetchSellerDeposit(startingPrice)}
                            className="min-h-[40px] h-10 px-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                          >
                            <RotateCcw className="size-3.5" />
                            <span>Thử lại</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="font-mono text-lg font-bold text-[#001743]">
                            {formatVND(requiredSellerDeposit)}
                          </div>
                          {sellerDepositCalc && (
                            <p className="text-[13px] text-slate-500">
                              {(sellerDepositCalc.depositRate * 100).toFixed(0)}
                              % giá khởi điểm (khung{" "}
                              {formatVND(sellerDepositCalc.minDepositAmount)} –{" "}
                              {formatVND(sellerDepositCalc.maxDepositAmount)})
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    {/* Ô 2: Số dư khả dụng trong ví */}
                    <div
                      className={`rounded-lg border p-3.5 space-y-1 ${
                        loadingWallet
                          ? "border-slate-200 bg-white"
                          : walletError || !wallet
                            ? "border-amber-200 bg-amber-50/70"
                            : hasEnoughBalance
                              ? "border-emerald-200 bg-emerald-50/70"
                              : "border-amber-200 bg-amber-50/80"
                      }`}
                    >
                      <span className="text-[13px] font-medium text-slate-600 block">
                        Số dư khả dụng trong ví
                      </span>
                      {loadingWallet ? (
                        <div className="flex items-center gap-1.5 text-[13px] text-slate-600 pt-0.5">
                          <Loader2 className="size-4 animate-spin motion-reduce:animate-none text-[#001743]" />
                          <span>Đang kiểm tra ví...</span>
                        </div>
                      ) : walletError || !wallet ? (
                        <div className="space-y-1.5">
                          <p className="text-[13px] font-medium text-amber-900">
                            {walletError || "Chưa tải được thông tin ví."}
                          </p>
                          <button
                            type="button"
                            onClick={loadWallet}
                            className="min-h-[40px] h-10 px-3 rounded-lg border border-amber-300 bg-white text-amber-900 text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                          >
                            <RotateCcw className="size-3.5" />
                            <span>Thử lại</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="font-mono text-lg font-bold text-slate-900">
                            {formatVND(wallet.availableBalance)}
                          </div>
                          {hasEnoughBalance ? (
                            <p className="text-[13px] font-medium text-emerald-700 flex items-center gap-1">
                              <CheckCircle2 className="size-3.5 shrink-0" />
                              <span>Đủ số dư để tạm khóa cọc</span>
                            </p>
                          ) : (
                            <p className="text-[13px] font-medium text-amber-900 flex items-start gap-1">
                              <AlertTriangle className="size-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span>
                                Cần nạp thêm{" "}
                                <strong className="font-mono">
                                  {formatVND(
                                    requiredSellerDeposit -
                                      wallet.availableBalance
                                  )}
                                </strong>{" "}
                                để mở phiên
                              </span>
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <p className="text-[13px] text-slate-600 leading-relaxed">
                    Khoản cọc cam kết được tạm khóa khi phiên mở và hoàn trả
                    100% khi giao dịch hoàn tất hoặc phiên kết thúc hợp lệ.
                  </p>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* BƯỚC 3: QUY TẮC VẬN HÀNH PHIÊN ĐẤU GIÁ */}
            {/* ========================================================================= */}
            {step === 3 && (
              <div className="space-y-6">
                {auctionType === AuctionTypeEnum.ENGLISH ? (
                  <>
                    {/* Quy tắc chính kiểu Anh: Bước giá tối thiểu */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="min-bid-increment-input"
                        className="text-sm font-semibold text-slate-900 flex items-center gap-1.5"
                      >
                        <span>Bước giá tối thiểu mỗi lượt</span>
                        <span className="text-[13px] font-normal text-slate-500">
                          (bắt buộc)
                        </span>
                      </label>
                      <FormattedCurrencyInput
                        id="min-bid-increment-input"
                        inputRef={minimumBidIncrementRef}
                        value={minimumBidIncrement}
                        onChange={(val) => {
                          setHasUserEdited(true);
                          setMinimumBidIncrement(val);
                          clearFieldError("minimumBidIncrement");
                        }}
                        placeholder="Nhập bước giá tối thiểu..."
                        hasError={Boolean(fieldErrors.minimumBidIncrement)}
                        ariaDescribedBy={
                          fieldErrors.minimumBidIncrement
                            ? "min-bid-increment-error"
                            : "min-bid-increment-help"
                        }
                      />
                      {fieldErrors.minimumBidIncrement && (
                        <p
                          id="min-bid-increment-error"
                          role="alert"
                          className="text-[13px] font-medium text-rose-600"
                        >
                          {fieldErrors.minimumBidIncrement}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {[
                          100_000,
                          200_000,
                          500_000,
                          1_000_000,
                          2_000_000,
                        ].map((inc) => {
                          const isSelected = minimumBidIncrement === inc;
                          return (
                            <button
                              key={inc}
                              type="button"
                              onClick={() => {
                                setHasUserEdited(true);
                                setMinimumBidIncrement(inc);
                                clearFieldError("minimumBidIncrement");
                              }}
                              className={`min-h-[40px] h-10 px-3.5 rounded-lg border text-[13px] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                                isSelected
                                  ? "border-[#001743] bg-[#001743] text-white"
                                  : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                              }`}
                            >
                              {inc.toLocaleString("vi-VN")} ₫
                            </button>
                          );
                        })}
                      </div>
                      <p
                        id="min-bid-increment-help"
                        className="text-[13px] text-slate-500"
                      >
                        Mỗi lần đặt giá, người mua phải trả cao hơn giá hiện
                        tại ít nhất bằng bước giá này.
                      </p>
                    </div>

                    {/* Accordion Tùy chỉnh nâng cao (đóng mặc định) */}
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={showAdvancedRules}
                        aria-controls="wizard-advanced-rules"
                        onClick={() => setShowAdvancedRules((prev) => !prev)}
                        className="w-full min-h-[44px] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500/25"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900">
                            Tùy chỉnh nâng cao
                          </div>
                          <p className="text-[13px] text-slate-600 mt-0.5 leading-relaxed">
                            {advancedRulesSummary}
                          </p>
                        </div>
                        <ChevronDown
                          className={`size-5 text-slate-500 shrink-0 transition-transform motion-reduce:transition-none ${
                            showAdvancedRules ? "rotate-180" : ""
                          }`}
                        />
                      </button>

                      {showAdvancedRules && (
                        <div
                          id="wizard-advanced-rules"
                          className="px-4 pb-4 pt-4 border-t border-slate-200 space-y-4 bg-slate-50/40"
                        >
                          {/* Giới hạn mức nhảy giá */}
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="text-sm font-semibold text-slate-900">
                                Giới hạn mức nhảy giá mỗi lần
                              </span>
                              <span className="text-[13px] text-slate-600">
                                Tối đa:{" "}
                                <strong className="font-mono text-slate-900">
                                  {formatVND(
                                    minimumBidIncrement * maxStepMultiplier
                                  )}
                                </strong>
                              </span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {[5, 10, 20, 50].map((mult, idx) => (
                                <button
                                  key={mult}
                                  ref={
                                    idx === 0 ? maxStepMultiplierRef : undefined
                                  }
                                  type="button"
                                  onClick={() => {
                                    setHasUserEdited(true);
                                    setMaxStepMultiplier(mult);
                                    clearFieldError("maxStepMultiplier");
                                  }}
                                  className={`h-11 rounded-lg border text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                                    maxStepMultiplier === mult
                                      ? "border-[#001743] bg-[#001743] text-white"
                                      : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                                  }`}
                                >
                                  {mult}x bước giá
                                </button>
                              ))}
                            </div>
                            {fieldErrors.maxStepMultiplier && (
                              <p
                                role="alert"
                                className="text-[13px] font-medium text-rose-600"
                              >
                                {fieldErrors.maxStepMultiplier}
                              </p>
                            )}
                            <p className="text-[13px] text-slate-500">
                              Hạn chế người tham gia đặt bước nhảy quá lớn gây
                              nhiễu phiên đấu giá.
                            </p>
                          </div>

                          {/* Tự động bù giờ */}
                          <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <label
                                htmlFor="auto-extension-toggle"
                                className="cursor-pointer space-y-0.5"
                              >
                                <span className="text-sm font-semibold text-slate-900 block">
                                  Tự động bù giờ ở những giây cuối phiên
                                </span>
                                <span className="text-[13px] text-slate-600 block">
                                  Gia hạn thêm khi có lượt trả giá sát nút giờ
                                  kết thúc
                                </span>
                              </label>
                              <input
                                id="auto-extension-toggle"
                                type="checkbox"
                                checked={enableAutoExtension}
                                onChange={(e) => {
                                  setHasUserEdited(true);
                                  setEnableAutoExtension(e.target.checked);
                                }}
                                className="size-5 mt-0.5 accent-[#001743] rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                              />
                            </div>

                            {enableAutoExtension && (
                              <div className="pt-3 border-t border-slate-200 space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div className="space-y-1.5">
                                    <label
                                      htmlFor="extension-threshold-select"
                                      className="text-sm font-medium text-slate-700 block"
                                    >
                                      Ngưỡng kích hoạt bù giờ
                                    </label>
                                    <select
                                      id="extension-threshold-select"
                                      value={extensionThresholdSeconds}
                                      onChange={(e) => {
                                        setHasUserEdited(true);
                                        setExtensionThresholdSeconds(
                                          Number(e.target.value)
                                        );
                                      }}
                                      className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 text-[15px] font-medium focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 scroll-mb-24"
                                    >
                                      <option value={60}>
                                        Trong 1 phút cuối (60 giây)
                                      </option>
                                      <option value={120}>
                                        Trong 2 phút cuối (120 giây)
                                      </option>
                                      <option value={180}>
                                        Trong 3 phút cuối (180 giây)
                                      </option>
                                    </select>
                                  </div>
                                  <div className="space-y-1.5">
                                    <label
                                      htmlFor="extension-duration-select"
                                      className="text-sm font-medium text-slate-700 block"
                                    >
                                      Thời gian gia hạn mỗi lần
                                    </label>
                                    <select
                                      id="extension-duration-select"
                                      value={extensionDurationSeconds}
                                      onChange={(e) => {
                                        setHasUserEdited(true);
                                        setExtensionDurationSeconds(
                                          Number(e.target.value)
                                        );
                                      }}
                                      className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-slate-900 text-[15px] font-medium focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 scroll-mb-24"
                                    >
                                      <option value={120}>
                                        Kéo dài thêm 2 phút (120 giây)
                                      </option>
                                      <option value={300}>
                                        Kéo dài thêm 5 phút (300 giây)
                                      </option>
                                      <option value={600}>
                                        Kéo dài thêm 10 phút (600 giây)
                                      </option>
                                    </select>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-slate-600">
                                  <span>
                                    Tối đa mỗi phiên:{" "}
                                    <strong className="text-slate-800">
                                      {maximumExtensionCount} lần
                                    </strong>
                                  </span>
                                  <span>
                                    Tối đa cùng 1 người:{" "}
                                    <strong className="text-slate-800">
                                      {maxSnipeExtensionsPerParticipant} lần
                                    </strong>
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Quy tắc người về nhì */}
                          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                            <div className="flex items-start justify-between gap-3">
                              <label
                                htmlFor="runner-up-approval-toggle"
                                className="cursor-pointer space-y-0.5"
                              >
                                <span className="text-sm font-semibold text-slate-900 block">
                                  Quyền xét duyệt chuyển nhượng cho người về nhì
                                </span>
                                <span className="text-[13px] text-slate-600 block">
                                  Nếu người thắng bỏ cọc, bạn được quyền xét
                                  duyệt bán lại cho người trả giá cao thứ hai.
                                </span>
                              </label>
                              <input
                                id="runner-up-approval-toggle"
                                type="checkbox"
                                checked={requireSellerApprovalForRunnerUp}
                                onChange={(e) => {
                                  setHasUserEdited(true);
                                  setRequireSellerApprovalForRunnerUp(
                                    e.target.checked
                                  );
                                }}
                                className="size-5 mt-0.5 accent-[#001743] rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                              />
                            </div>
                          </div>

                          {/* Quy tắc tối thiểu 2 người mở phiên */}
                          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                            <div className="flex items-start justify-between gap-3">
                              <label
                                htmlFor="min-two-participants-toggle-english"
                                className="cursor-pointer space-y-0.5"
                              >
                                <span className="text-sm font-semibold text-slate-900 block">
                                  Yêu cầu tối thiểu 2 người đặt cọc để mở phiên
                                </span>
                                <span className="text-[13px] text-slate-600 block">
                                  Nếu bật, phiên chỉ mở khi có ít nhất 2 tài khoản khác nhau
                                  đặt cọc hợp lệ trước giờ bắt đầu; không đủ sẽ tự hủy và hoàn cọc.
                                </span>
                              </label>
                              <input
                                id="min-two-participants-toggle-english"
                                type="checkbox"
                                checked={requireMinTwoParticipants}
                                onChange={(e) => {
                                  setHasUserEdited(true);
                                  setRequireMinTwoParticipants(e.target.checked);
                                }}
                                className="size-5 mt-0.5 accent-[#001743] rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* Quy tắc chính kiểu Hà Lan: Mức giảm + Chu kỳ giảm */
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="dutch-decrease-amount-input"
                        className="text-sm font-semibold text-slate-900 flex items-center gap-1.5"
                      >
                        <span>Mức giảm giá sau mỗi chu kỳ</span>
                        <span className="text-[13px] font-normal text-slate-500">
                          (bắt buộc)
                        </span>
                      </label>
                      <FormattedCurrencyInput
                        id="dutch-decrease-amount-input"
                        inputRef={dutchDecreaseAmountRef}
                        value={dutchDecreaseAmount}
                        onChange={(val) => {
                          setHasUserEdited(true);
                          setDutchDecreaseAmount(val);
                          clearFieldError("dutchDecreaseAmount");
                        }}
                        placeholder="Nhập mức giảm mỗi nấc..."
                        suffix="VNĐ / nấc"
                        hasError={Boolean(fieldErrors.dutchDecreaseAmount)}
                        ariaDescribedBy={
                          fieldErrors.dutchDecreaseAmount
                            ? "dutch-decrease-amount-error"
                            : undefined
                        }
                      />
                      {fieldErrors.dutchDecreaseAmount && (
                        <p
                          id="dutch-decrease-amount-error"
                          role="alert"
                          className="text-[13px] font-medium text-rose-600"
                        >
                          {fieldErrors.dutchDecreaseAmount}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {[200_000, 500_000, 1_000_000, 2_000_000].map((amt) => {
                          const isSelected = dutchDecreaseAmount === amt;
                          return (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => {
                                setHasUserEdited(true);
                                setDutchDecreaseAmount(amt);
                                clearFieldError("dutchDecreaseAmount");
                              }}
                              className={`min-h-[40px] h-10 px-3.5 rounded-lg border text-[13px] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                                isSelected
                                  ? "border-[#001743] bg-[#001743] text-white"
                                  : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                              }`}
                            >
                              {amt.toLocaleString("vi-VN")} ₫
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                        <span>Chu kỳ giảm giá</span>
                        <span className="text-[13px] font-normal text-slate-500">
                          (bắt buộc)
                        </span>
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[
                          { sec: 30, text: "Mỗi 30 giây" },
                          { sec: 60, text: "Mỗi 1 phút" },
                          { sec: 120, text: "Mỗi 2 phút" },
                        ].map((item, idx) => (
                          <button
                            key={item.sec}
                            ref={
                              idx === 0 ? dutchDecreaseIntervalRef : undefined
                            }
                            type="button"
                            onClick={() => {
                              setHasUserEdited(true);
                              setDutchDecreaseIntervalSeconds(item.sec);
                              clearFieldError("dutchDecreaseIntervalSeconds");
                            }}
                            className={`h-11 rounded-lg border text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                              dutchDecreaseIntervalSeconds === item.sec
                                ? "border-[#001743] bg-[#001743] text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                            }`}
                          >
                            {item.text}
                          </button>
                        ))}
                      </div>
                      {fieldErrors.dutchDecreaseIntervalSeconds && (
                        <p
                          role="alert"
                          className="text-[13px] font-medium text-rose-600"
                        >
                          {fieldErrors.dutchDecreaseIntervalSeconds}
                        </p>
                      )}
                    </div>

                    {dutchSimulation && (
                      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                        <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                          <Info className="size-4 text-[#001743]" />
                          <span>Mô phỏng chu trình hạ giá</span>
                        </div>
                        <div className="text-[13px] text-slate-700 space-y-1.5">
                          <div className="flex justify-between gap-2">
                            <span>Khoảng giá giảm tối đa:</span>
                            <strong className="font-mono text-slate-900">
                              {formatVND(dutchSimulation.priceGap)}
                            </strong>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>Số nấc giảm tối đa:</span>
                            <strong className="text-slate-900">
                              {dutchSimulation.steps} nấc
                            </strong>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>Thời gian dự kiến chạm giá sàn:</span>
                            <strong className="text-[#001743]">
                              {dutchSimulation.timeStr}
                            </strong>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Cài đặt nâng cao cho phiên Hà Lan */}
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowAdvancedRules((prev) => !prev)}
                        aria-expanded={showAdvancedRules}
                        aria-controls="wizard-advanced-rules-dutch"
                        className="w-full min-h-[44px] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500/25"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900">
                            Tùy chỉnh nâng cao
                          </div>
                          <div className="text-[13px] text-slate-500 truncate">
                            {requireMinTwoParticipants
                              ? "Tối thiểu 2 người cọc để mở phiên: Bật"
                              : "Tối thiểu 2 người cọc để mở phiên: Tắt (1 người đặt cọc vẫn mở phiên)"}
                          </div>
                        </div>
                        <ChevronDown
                          className={`size-5 text-slate-500 shrink-0 transition-transform motion-reduce:transition-none ${
                            showAdvancedRules ? "rotate-180" : ""
                          }`}
                        />
                      </button>

                      {showAdvancedRules && (
                        <div
                          id="wizard-advanced-rules-dutch"
                          className="px-4 pb-4 pt-4 border-t border-slate-200 bg-slate-50/40"
                        >
                          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                            <div className="flex items-start justify-between gap-3">
                              <label
                                htmlFor="min-two-participants-toggle-dutch"
                                className="cursor-pointer space-y-0.5"
                              >
                                <span className="text-sm font-semibold text-slate-900 block">
                                  Yêu cầu tối thiểu 2 người đặt cọc để mở phiên
                                </span>
                                <span className="text-[13px] text-slate-600 block">
                                  Mặc định tắt: phiên Hà Lan có thể bắt đầu với 1 người đặt cọc
                                  hợp lệ. Khi bật, cần ít nhất 2 tài khoản khác nhau đặt cọc mới mở phiên.
                                </span>
                              </label>
                              <input
                                id="min-two-participants-toggle-dutch"
                                type="checkbox"
                                checked={requireMinTwoParticipants}
                                onChange={(e) => {
                                  setHasUserEdited(true);
                                  setRequireMinTwoParticipants(e.target.checked);
                                }}
                                className="size-5 mt-0.5 accent-[#001743] rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ========================================================================= */}
            {/* BƯỚC 4: LỊCH TRÌNH & XÁC NHẬN */}
            {/* ========================================================================= */}
            {step === 4 && (
              <div className="space-y-6">
                {/* Nhóm 4.1: Thiết lập lịch trình */}
                <div
                  ref={scheduleSectionRef}
                  tabIndex={-1}
                  className="space-y-4 focus:outline-none"
                >
                  {/* Thời điểm bắt đầu */}
                  <div className="space-y-2">
                    <span className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <Calendar className="size-4 text-slate-700" />
                      <span>Thời điểm bắt đầu phiên</span>
                      <span className="text-[13px] font-normal text-slate-500">
                        (bắt buộc)
                      </span>
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {START_PRESETS.map((preset) => {
                        const isSelected = startPreset === preset.val;
                        return (
                          <button
                            key={preset.val}
                            type="button"
                            onClick={() => {
                              setHasUserEdited(true);
                              setStartPreset(preset.val);
                              clearFieldError("schedule");
                            }}
                            className={`h-11 px-3 rounded-lg border text-[13px] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                              isSelected
                                ? "border-[#001743] bg-[#001743] text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Thời lượng mở phiên (Đấu giá tăng dần) */}
                  {auctionType === AuctionTypeEnum.ENGLISH && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                          <span>Thời lượng mở phiên đấu giá</span>
                          <span className="text-[13px] font-normal text-slate-500">
                            (bắt buộc)
                          </span>
                        </span>
                        <span className="text-[13px] text-slate-600">
                          Đang chọn:{" "}
                          <strong className="text-slate-900">
                            {hasEnglishDuration
                              ? formatDurationText(englishDurationMinutes)
                              : "Chưa nhập"}
                          </strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[
                          ...(showTestPresets
                            ? [{ min: 2, text: "2 phút" }, { min: 5, text: "5 phút" }]
                            : []),
                          { min: 720, text: "12 giờ" },
                          { min: 1440, text: "24 giờ (1 ngày)" },
                          { min: 2880, text: "48 giờ (2 ngày)" },
                        ].map((item) => {
                          const isSelected = !useCustomDuration && durationMinutes === item.min;
                          return (
                            <button
                              key={item.min}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => {
                                setHasUserEdited(true);
                                setUseCustomDuration(false);
                                setDurationMinutes(item.min);
                                clearFieldError("schedule");
                              }}
                              className={`h-11 px-3 rounded-lg border text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                                isSelected
                                  ? "border-[#001743] bg-[#001743] text-white"
                                  : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                              }`}
                            >
                              {item.text}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          aria-pressed={useCustomDuration}
                          onClick={() => {
                            setHasUserEdited(true);
                            setUseCustomDuration(true);
                            clearFieldError("schedule");
                          }}
                          className={`h-11 px-3 rounded-lg border text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 ${
                            useCustomDuration
                              ? "border-[#001743] bg-[#001743] text-white"
                              : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                          }`}
                        >
                          Tùy chỉnh
                        </button>
                      </div>
                      {useCustomDuration && (
                        <div className="flex gap-2">
                          <input
                            ref={customDurationInputRef}
                            type="text"
                            inputMode="numeric"
                            aria-label="Thời lượng tùy chỉnh"
                            aria-invalid={!!fieldErrors.schedule}
                            aria-describedby={fieldErrors.schedule ? "schedule-error" : undefined}
                            placeholder="Nhập thời lượng"
                            value={customDurationValue}
                            onChange={(event) => {
                              setCustomDurationValue(event.target.value);
                              clearFieldError("schedule");
                            }}
                            className="h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                          />
                          <select
                            aria-label="Đơn vị thời lượng"
                            value={customDurationUnit}
                            onChange={(event) => {
                              setCustomDurationUnit(event.target.value === "hours" ? "hours" : "minutes");
                              clearFieldError("schedule");
                            }}
                            className="h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                          >
                            <option value="minutes">Phút</option>
                            <option value="hours">Giờ</option>
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Thời hạn thanh toán */}
                  <div className="space-y-1.5">
                    <span className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <span>Thời hạn thanh toán sau khi chốt người thắng</span>
                      <span className="text-[13px] font-normal text-slate-500">
                        (bắt buộc)
                      </span>
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        { h: 24, text: "24 giờ (Tiêu chuẩn sàn)" },
                        { h: 48, text: "48 giờ (Kéo dài tối đa)" },
                      ].map((item) => {
                        const isSelected = gracePeriodHours === item.h;
                        return (
                          <button
                            key={item.h}
                            type="button"
                            onClick={() => {
                              setHasUserEdited(true);
                              setGracePeriodHours(item.h);
                              clearFieldError("schedule");
                            }}
                            className={`h-11 px-3 rounded-lg border text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600 ${
                              isSelected
                                ? "border-[#001743] bg-[#001743] text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                            }`}
                          >
                            {item.text}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[13px] text-slate-500">
                      Quá thời hạn này mà không thanh toán, người thắng sẽ bị
                      xử phạt tiền cọc theo quy chế sàn.
                    </p>
                  </div>

                  {fieldErrors.schedule && (
                    <p
                      id="schedule-error"
                      role="alert"
                      className="text-[13px] font-medium text-rose-600"
                    >
                      {fieldErrors.schedule}
                    </p>
                  )}
                </div>

                {/* Nhóm 4.2: Bản tóm tắt ngắn theo nhóm (kèm nút "Sửa") */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-slate-900">
                    Tóm tắt thiết lập phiên
                  </h4>
                  <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
                    {/* Nhóm 1: SIM & Mô hình */}
                    <div className="p-4 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="text-[13px] font-semibold text-slate-500">
                          1. SIM & Mô hình
                        </div>
                        <div className="text-sm font-semibold text-slate-900 flex flex-wrap items-center gap-x-2">
                          <span className="font-mono">
                            {selectedSim?.simNumber}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span>{selectedSim?.carrier}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-[#001743]">
                            {auctionType === AuctionTypeEnum.ENGLISH
                              ? "Đấu giá tăng dần"
                              : "Đấu giá giảm dần"}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="min-h-[40px] h-10 px-3 rounded-lg text-[13px] font-semibold text-[#001743] hover:bg-slate-100 shrink-0 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                      >
                        Sửa
                      </button>
                    </div>

                    {/* Nhóm 2: Giá & Đặt cọc */}
                    <div className="p-4 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-slate-500">
                          2. Giá & Đặt cọc
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 text-[13px] text-slate-700">
                          <span>
                            Khởi điểm:{" "}
                            <strong className="font-mono text-slate-900">
                              {formatVND(startingPrice)}
                            </strong>
                          </span>
                          <span>
                            {auctionType === AuctionTypeEnum.DUTCH
                              ? "Giá sàn:"
                              : "Kỳ vọng:"}{" "}
                            <strong className="font-mono text-slate-900">
                              {reservePrice > 0
                                ? formatVND(reservePrice)
                                : "Không đặt"}
                            </strong>
                          </span>
                          <span>
                            Cọc người mua:{" "}
                            <strong className="font-mono text-slate-900">
                              {formatVND(depositAmount)}
                            </strong>
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="min-h-[40px] h-10 px-3 rounded-lg text-[13px] font-semibold text-[#001743] hover:bg-slate-100 shrink-0 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                      >
                        Sửa
                      </button>
                    </div>

                    {/* Nhóm 3: Quy tắc vận hành */}
                    <div className="p-4 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-slate-500">
                          3. Quy tắc vận hành
                        </div>
                        {auctionType === AuctionTypeEnum.ENGLISH ? (
                          <div className="text-[13px] text-slate-700 space-y-0.5">
                            <div>
                              Bước giá tối thiểu:{" "}
                              <strong className="font-mono text-slate-900">
                                {formatVND(minimumBidIncrement)}
                              </strong>
                            </div>
                            <div className="text-slate-600">
                              {advancedRulesSummary}
                            </div>
                          </div>
                        ) : (
                          <div className="text-[13px] text-slate-700">
                            Giảm{" "}
                            <strong className="font-mono text-slate-900">
                              {formatVND(dutchDecreaseAmount)}
                            </strong>{" "}
                            mỗi{" "}
                            <strong className="text-slate-900">
                              {dutchDecreaseIntervalSeconds} giây
                            </strong>
                            {dutchSimulation
                              ? ` · Dự kiến chạm sàn sau ${dutchSimulation.timeStr}`
                              : ""}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="min-h-[40px] h-10 px-3 rounded-lg text-[13px] font-semibold text-[#001743] hover:bg-slate-100 shrink-0 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                      >
                        Sửa
                      </button>
                    </div>

                    {/* Nhóm 4: Lịch trình & Thanh toán */}
                    <div className="p-4 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-slate-500">
                          4. Lịch trình & Thanh toán
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 text-[13px] text-slate-700">
                          <span>
                            Bắt đầu:{" "}
                            <strong className="text-slate-900">
                              {startPresetLabel}
                            </strong>
                          </span>
                          <span>
                            Thời lượng:{" "}
                            <strong className="text-slate-900">
                              {auctionType === AuctionTypeEnum.ENGLISH
                                ? hasEnglishDuration
                                  ? formatDurationText(englishDurationMinutes)
                                  : "Chưa nhập"
                                : "Chốt khi có người mua"}
                            </strong>
                          </span>
                          <span>
                            Thanh toán:{" "}
                            <strong className="text-slate-900">
                              {gracePeriodHours} giờ
                            </strong>
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => focusElement(scheduleSectionRef.current)}
                        className="min-h-[40px] h-10 px-3 rounded-lg text-[13px] font-semibold text-[#001743] hover:bg-slate-100 shrink-0 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                      >
                        Sửa
                      </button>
                    </div>
                  </div>
                </div>

                {/* Nhóm 4.3: Khối nổi bật Khoản cọc sẽ khóa & Số dư còn lại ngay phía trên nút tạo phiên */}
                <div
                  ref={walletBlockRef}
                  tabIndex={-1}
                  className={`rounded-xl border p-4 space-y-3 focus:outline-none ${
                    fieldErrors.walletBalance
                      ? "border-rose-400 bg-rose-50/70"
                      : loadingWallet || loadingSellerDeposit
                        ? "border-slate-200 bg-slate-50"
                        : walletError || sellerDepositError || !wallet
                          ? "border-amber-300 bg-amber-50/70"
                          : hasEnoughBalance
                            ? "border-emerald-300 bg-emerald-50/70"
                            : "border-amber-300 bg-amber-50/80"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wallet className="size-4 text-[#001743]" />
                      <h4 className="text-sm font-semibold text-slate-900">
                        Xác nhận khóa cọc người bán
                      </h4>
                    </div>
                    {(walletError || sellerDepositError) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (walletError) loadWallet();
                          if (sellerDepositError) {
                            fetchSellerDeposit(startingPrice);
                          }
                        }}
                        className="min-h-[40px] h-10 px-3 rounded-lg border border-amber-300 bg-white text-amber-900 text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25"
                      >
                        <RotateCcw className="size-3.5" />
                        <span>Thử lại</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                      <span className="text-[13px] text-slate-600 block">
                        Khoản cọc sẽ khóa
                      </span>
                      <span className="font-mono text-base font-bold text-[#001743] mt-0.5 block">
                        {loadingSellerDeposit
                          ? "Đang tính..."
                          : formatVND(requiredSellerDeposit)}
                      </span>
                    </div>
                    <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                      <span className="text-[13px] text-slate-600 block">
                        Số dư khả dụng
                      </span>
                      <span className="font-mono text-base font-bold text-slate-900 mt-0.5 block">
                        {loadingWallet
                          ? "Đang kiểm tra..."
                          : wallet
                            ? formatVND(wallet.availableBalance)
                            : "—"}
                      </span>
                    </div>
                    <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                      <span className="text-[13px] text-slate-600 block">
                        Số dư còn lại
                      </span>
                      <span
                        className={`font-mono text-base font-bold mt-0.5 block ${
                          loadingWallet || loadingSellerDeposit || !wallet
                            ? "text-slate-500"
                            : remainingBalance >= 0
                              ? "text-emerald-700"
                              : "text-rose-700"
                        }`}
                      >
                        {loadingWallet || loadingSellerDeposit || !wallet
                          ? "—"
                          : formatVND(remainingBalance)}
                      </span>
                    </div>
                  </div>

                  {fieldErrors.walletBalance ? (
                    <p
                      id="wallet-balance-error"
                      role="alert"
                      className="text-[13px] font-medium text-rose-700"
                    >
                      {fieldErrors.walletBalance}
                    </p>
                  ) : !loadingWallet &&
                    !walletError &&
                    wallet &&
                    remainingBalance < 0 ? (
                    <p className="text-[13px] font-medium text-amber-900">
                      Số dư hiện tại còn thiếu{" "}
                      <strong className="font-mono">
                        {formatVND(Math.abs(remainingBalance))}
                      </strong>{" "}
                      để tạm khóa cọc. Vui lòng nạp thêm vào ví trước khi xác
                      nhận.
                    </p>
                  ) : null}

                  <div className="pt-1 text-[13px] text-slate-600 flex items-start gap-2">
                    <ShieldCheck className="size-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Bằng việc bấm xác nhận, bạn đồng ý với Quy chế sàn
                      TrustSim và cam kết bàn giao SIM đúng hạn khi phiên thành
                      công.
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ── CỐ ĐỊNH: FOOTER ── */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 bg-white grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={step === 1 ? requestClose : handlePrev}
              disabled={submitting}
              className="h-11 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors motion-reduce:transition-none flex items-center justify-center gap-1.5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600"
            >
              {step === 1 ? (
                <span>Hủy bỏ</span>
              ) : (
                <>
                  <ArrowLeft className="size-4" />
                  <span>Quay lại</span>
                </>
              )}
            </button>

            {step < 4 ? (
              <button
                type="button"
                onClick={handleNext}
                className="h-11 px-5 sm:px-6 rounded-lg bg-[#001743] hover:bg-[#00266B] text-white text-sm font-semibold transition-colors motion-reduce:transition-none flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
              >
                <span>Tiếp tục</span>
                <ArrowRight className="size-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="h-11 px-4 sm:px-6 rounded-lg bg-[#001743] hover:bg-[#00266B] text-white text-sm font-semibold transition-colors motion-reduce:transition-none flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                    <span>Đang khởi tạo...</span>
                  </>
                ) : (
                  <>
                    <Check className="size-4 shrink-0" />
                    <span className="truncate">Xác nhận & Khởi tạo phiên</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* ── CẢNH BÁO ĐÓNG GIỮA CHỪNG KHI ĐÃ CÓ THAY ĐỔI ── */}
          {showDiscardConfirm && (
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="discard-confirm-title"
              aria-describedby="discard-confirm-desc"
              className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/45 p-4"
            >
              <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4">
                <div className="flex items-start gap-3">
                  <div className="size-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <AlertTriangle className="size-5" />
                  </div>
                  <div className="space-y-1">
                    <h3
                      id="discard-confirm-title"
                      className="text-base font-semibold text-slate-900"
                    >
                      Xác nhận đóng thiết lập phiên?
                    </h3>
                    <p
                      id="discard-confirm-desc"
                      className="text-[13px] text-slate-600 leading-relaxed"
                    >
                      Các thông tin và thiết lập bạn đã nhập sẽ bị mất nếu bạn
                      đóng cửa sổ này ngay bây giờ.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowDiscardConfirm(false)}
                    className="h-11 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/25 focus-visible:border-indigo-600"
                  >
                    Tiếp tục chỉnh sửa
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-11 px-4 rounded-lg bg-[#001743] hover:bg-[#00266B] text-white text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
                  >
                    Đóng & bỏ thay đổi
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Đặt ngoài backdrop-blur-xs & overflow-hidden để z-[10050] nổi hẳn trên wizard z-[9999] */}
      <AuctionGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        initialType="create"
      />
    </>
  );
}
