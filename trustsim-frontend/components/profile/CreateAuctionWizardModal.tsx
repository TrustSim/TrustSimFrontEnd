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
  ChevronDown,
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
  getMySims,
  formatPhoneNumber,
} from "@/services/simService";
import { walletService } from "@/services/walletService";
import type { WalletDto } from "@/types/wallet";
import { getWalletStatusMeta } from "@/components/wallet/walletFormatters";
import { auctionValidators } from "@/utils/validators";
import { AuctionGuideModal } from "@/components/auction/AuctionGuide";
import styles from "./CreateAuctionWizardModal.module.css";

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
 * Ô nhập tiền tệ định dạng Việt Nam (VND), dùng tabular-nums đồng bộ Soft-Cloud Navy.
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
    const digitsOnly = e.target.value.replace(/\D/g, "");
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
      className={`${styles.moneyBox} ${hasError ? styles.moneyBoxError : ""} ${
        disabled ? styles.moneyBoxDisabled : ""
      }`}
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
        className={styles.moneyInput}
      />
      <span className={styles.moneySuffix}>{suffix}</span>
    </div>
  );
}

const START_PRESETS = [
  { val: "2", label: "Sau 2 phút", fullLabel: "Mở sau 2 phút" },
  { val: "15", label: "Sau 15 phút", fullLabel: "Mở sau 15 phút" },
  { val: "60", label: "Sau 1 giờ", fullLabel: "Mở sau 1 giờ" },
  { val: "1440", label: "Ngày mai", fullLabel: "Mở vào ngày mai" },
];

const STEPS_META = [
  {
    num: 1,
    label: "Số SIM & Mô hình",
    shortLabel: "SIM",
    subtitle: "Chọn số SIM đã xác thực chính chủ và mô hình đấu giá phù hợp.",
  },
  {
    num: 2,
    label: "Giá & Đặt cọc",
    shortLabel: "Giá",
    subtitle: "Thiết lập giá khởi điểm, mức bảo vệ và tiền cọc người tham gia.",
  },
  {
    num: 3,
    label: "Quy tắc vận hành",
    shortLabel: "Quy tắc",
    subtitle: "Điều chỉnh bước giá và các quy tắc bảo vệ phiên nếu cần.",
  },
  {
    num: 4,
    label: "Lịch trình & Xác nhận",
    shortLabel: "Xác nhận",
    subtitle: "Chọn thời điểm mở phiên, kiểm tra tóm tắt và xác nhận khóa cọc.",
  },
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
  const [showDepositTooltip, setShowDepositTooltip] = useState(false);
  const [showStep4DepositInfo, setShowStep4DepositInfo] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Danh sách SIM sở hữu & SIM được chọn
  const [ownedSimList, setOwnedSimList] = useState<OwnedSim[]>([]);
  const [loadingSims, setLoadingSims] = useState(true);
  const [selectedSim, setSelectedSim] = useState<OwnedSim | null>(null);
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
  const [startingPrice, setStartingPrice] =
    useState<number>(defaultInitialPrice);
  const [reservePrice, setReservePrice] = useState<number>(
    Math.round(defaultInitialPrice * 1.15)
  );
  const [depositAmount, setDepositAmount] = useState<number>(1_000_000);

  // Tính toán cọc cam kết bán từ máy chủ
  const [sellerDepositCalc, setSellerDepositCalc] =
    useState<CalculateSellerDepositResultDto | null>(null);
  const [loadingSellerDeposit, setLoadingSellerDeposit] = useState(false);
  const [sellerDepositError, setSellerDepositError] = useState<string | null>(
    null
  );

  // Gợi ý định giá thông minh
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiValuation, setAiValuation] = useState<SimValuationDto | null>(null);

  // Quy tắc đấu giá giá lên (Anh)
  const [minimumBidIncrement, setMinimumBidIncrement] =
    useState<number>(500_000);
  const [maxStepMultiplier, setMaxStepMultiplier] = useState<number>(10);
  const [enableAutoExtension, setEnableAutoExtension] = useState<boolean>(true);
  const [extensionThresholdSeconds, setExtensionThresholdSeconds] =
    useState<number>(120);
  const [extensionDurationSeconds, setExtensionDurationSeconds] =
    useState<number>(300);
  const [maximumExtensionCount] = useState<number>(5);
  const [maxSnipeExtensionsPerParticipant] = useState<number>(3);

  // Cơ chế xét duyệt người về nhì & số người đặt cọc tối thiểu
  const [marginPercentage] = useState<number>(0.1);
  const [maxPriceGapRatioForRunnerUp] = useState<number>(1.5);
  const [minimumUniqueBiddersForRunnerUp] = useState<number>(2);
  const [
    requireSellerApprovalForRunnerUp,
    setRequireSellerApprovalForRunnerUp,
  ] = useState<boolean>(true);
  const [requireMinTwoParticipants, setRequireMinTwoParticipants] =
    useState<boolean>(false);

  // Quy tắc đấu giá giá xuống (Hà Lan)
  const [dutchDecreaseAmount, setDutchDecreaseAmount] =
    useState<number>(500_000);
  const [dutchDecreaseIntervalSeconds, setDutchDecreaseIntervalSeconds] =
    useState<number>(60);

  // Lịch trình thời gian
  const [startPreset, setStartPreset] = useState<string>("15");
  const [customStartAt] = useState<string>("");
  const [durationMinutes, setDurationMinutes] = useState<number>(1440);
  const [useCustomDuration, setUseCustomDuration] = useState(false);
  const [customDurationValue, setCustomDurationValue] = useState("");
  const [customDurationUnit, setCustomDurationUnit] = useState<
    "minutes" | "hours"
  >("minutes");
  const customDurationMinutes =
    Number(customDurationValue) * (customDurationUnit === "hours" ? 60 : 1);
  const isCustomDurationValid =
    /^\d+$/.test(customDurationValue) &&
    Number.isSafeInteger(customDurationMinutes) &&
    customDurationMinutes > 0;
  const englishDurationMinutes = useCustomDuration
    ? customDurationMinutes
    : durationMinutes;
  const hasEnglishDuration = !useCustomDuration || isCustomDurationValid;
  const customDurationInputRef = useRef<HTMLInputElement>(null);
  const [gracePeriodHours, setGracePeriodHours] = useState<number>(24);

  // Refs cho cuộn, dropdown, tooltip và focus lỗi
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const simPickerContainerRef = useRef<HTMLDivElement>(null);
  const depositTooltipWrapRef = useRef<HTMLDivElement>(null);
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

  const formatVND = (val: number) =>
    new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
      maximumFractionDigits: 0,
    }).format(val || 0);

  const formatDurationText = (min: number) => {
    if (min < 60) return `${min} phút`;
    const hours = Math.floor(min / 60);
    const minutes = min % 60;
    if (minutes) return `${hours} giờ ${minutes} phút`;
    return `${hours} giờ`;
  };

  useEffect(() => {
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
    setFieldErrors({});
  }, [step]);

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

  // 1. Tải danh sách SIM sở hữu đã xác thực
  useEffect(() => {
    let isMounted = true;
    async function loadUserSims() {
      setLoadingSims(true);
      try {
        const bySimId = new Map<string, OwnedSim>();
        let pageIndex = 1;
        while (isMounted) {
          const res = await getMySims({ pageIndex, pageSize: 50, status: "AVAILABLE" });
          for (const item of res.items) {
            if (item.simStatus !== "AVAILABLE" ||
                (item.verificationStatus !== 1 && item.verificationStatus !== "VERIFIED")) continue;
            bySimId.set(item.id, {
              id: item.id,
              simNumber: formatPhoneNumber(item.phoneNumber),
              carrier: item.carrierName || "Viettel",
              carrierLogo: item.carrierLogo,
              carrierCode: item.carrierCode,
              simType: "Trả trước",
              acquiredFrom: "PERSONAL_IMPORT",
              ownershipStatus: "VERIFIED_OWNER",
              estimatedValue: Number(item.price) || 0,
              createdDate: item.createdDate || new Date().toISOString(),
              hasActiveAuction: false,
              formatRhythmId: item.formatRhythmId,
              formatRhythmName: item.formatRhythmName,
              categoryNames: item.categoryNames || [],
            });
          }
          if (!res.hasNextPage) break;
          pageIndex += 1;
        }

        if (isMounted) {
          const mapped = Array.from(bySimId.values());
          setOwnedSimList(mapped);
          const firstEligible = mapped.find((sim) => sim.id === initialSim?.id) ?? mapped[0] ?? null;
          setSelectedSim(firstEligible);
          if (firstEligible && firstEligible.estimatedValue > 0) {
            const base = Math.round(firstEligible.estimatedValue * 0.8);
            setStartingPrice(base);
            setReservePrice(Math.round(base * 1.15));
          }
        }
      } catch (err: unknown) {
        console.error("Không thể tải kho SIM:", err);
        if (isMounted) {
          setOwnedSimList([]);
          setSelectedSim(null);
        }
      } finally {
        if (isMounted) setLoadingSims(false);
      }
    }

    loadUserSims();
    return () => {
      isMounted = false;
    };
  }, [initialSim]);

  // 2. Tải số dư ví cá nhân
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

  // Đóng tooltip giải thích cọc người bán khi bấm ra ngoài
  useEffect(() => {
    if (!showDepositTooltip) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (
        depositTooltipWrapRef.current &&
        !depositTooltipWrapRef.current.contains(e.target as Node)
      ) {
        setShowDepositTooltip(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [showDepositTooltip]);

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
      if (showDepositTooltip) {
        setShowDepositTooltip(false);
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
    showDepositTooltip,
    isSimPickerOpen,
    requestClose,
    onClose,
  ]);

  const verifiedEligibleSims = useMemo(() => {
    return ownedSimList.filter(
      (s) => s.ownershipStatus === "VERIFIED_OWNER" && !s.hasActiveAuction
    );
  }, [ownedSimList]);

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

  const advancedRulesSummary = useMemo(() => {
    const extText = enableAutoExtension
      ? `Bù ${extensionDurationSeconds / 60} phút ở ${
          extensionThresholdSeconds / 60
        } phút cuối`
      : "Bù giờ: Tắt";
    const runnerUpText = requireSellerApprovalForRunnerUp
      ? "Duyệt á quân: Bật"
      : "Duyệt á quân: Tắt";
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
        className={styles.overlay}
      >
        <div className={styles.subModal}>
          <div className={styles.fieldHead}>
            <h3 id="ekyc-gate-title" className={styles.paneTitle}>
              Yêu cầu định danh tài khoản
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className={styles.closeBtn}
            >
              <X size={18} />
            </button>
          </div>
          <p className={styles.fieldHelp} style={{ fontSize: 13.5 }}>
            Theo quy định đảm bảo tính pháp lý và an toàn giao dịch trên sàn
            TrustSim, chủ tài khoản cần hoàn tất bước{" "}
            <strong style={{ color: "#001743" }}>
              xác thực danh tính eKYC
            </strong>{" "}
            trước khi mở phiên đấu giá công khai.
          </p>
          <div className={styles.choiceGrid2} style={{ marginTop: 4 }}>
            <button
              type="button"
              onClick={onClose}
              className={styles.btnGhost}
            >
              Để sau
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onNavigateToEkyc) onNavigateToEkyc();
              }}
              className={styles.btnPrimary}
            >
              <span>Xác thực eKYC</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </div>
    );
  }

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

  const handleSubmit = async () => {
    if (!selectedSim) {
      setStep(1);
      setFieldErrors({ sim: "Vui lòng chọn số SIM để đấu giá." });
      return;
    }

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
    if (
      auctionType === AuctionTypeEnum.ENGLISH &&
      useCustomDuration &&
      (!hasEnglishDuration || !Number.isFinite(endYear) || endYear > 9999)
    ) {
      setFieldErrors({
        schedule:
          "Vui lòng nhập số nguyên dương theo phút hoặc giờ trong phạm vi hợp lệ.",
      });
      focusElement(customDurationInputRef.current);
      return;
    }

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

    const walletStatusMeta = getWalletStatusMeta(wallet.walletStatus);
    if (!walletStatusMeta.canCreateAuction) {
      setFieldErrors({
        walletBalance:
          wallet.walletStatus === "LOCKED"
            ? "Ví tiền của bạn đang bị khóa toàn phần. Vui lòng liên hệ quản trị viên/hỗ trợ để kiểm tra."
            : "Ví tiền của bạn đang bị đóng băng (đang tham gia đấu giá mua / chờ thanh toán hoặc bị quản trị viên đóng băng). Vui lòng hoàn tất thanh toán phiên mua sang bước ký hợp đồng để ví hoạt động trở lại trước khi tạo phiên bán mới.",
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

    const requiredDeposit = sellerDepositCalc?.sellerDepositAmount || 0;
    const availableBalance = wallet.availableBalance;
    if (requiredDeposit > 0 && availableBalance < requiredDeposit) {
      setFieldErrors({
        walletBalance: `Số dư khả dụng (${formatVND(
          availableBalance
        )}) chưa đủ để tạm khóa khoản cọc (${formatVND(
          requiredDeposit
        )}). Vui lòng nạp thêm tiền vào ví.`,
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
        minimumUniqueBiddersForRunnerUp: Number(
          minimumUniqueBiddersForRunnerUp
        ),
        requireSellerApprovalForRunnerUp,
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
        message: `Phiên đấu giá cho số SIM ${selectedSim.simNumber} (mã: ${
          result?.auctionCode || "Mới"
        }) đã được tạo thành công.`,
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

  const currentStepMeta = STEPS_META[step - 1];
  const requiredSellerDeposit = sellerDepositCalc?.sellerDepositAmount || 0;
  const currentBalance = wallet?.availableBalance ?? 0;
  const remainingBalance = currentBalance - requiredSellerDeposit;
  const hasEnoughBalance =
    !loadingWallet && !walletError && wallet !== null && remainingBalance >= 0;

  const startPresetFullLabel =
    START_PRESETS.find((p) => p.val === startPreset)?.fullLabel ||
    `Mở sau ${startPreset} phút`;

  const durationPresets = [
    ...(showTestPresets
      ? [
          { min: 2, text: "2 phút" },
          { min: 5, text: "5 phút" },
        ]
      : []),
    { min: 720, text: "12 giờ" },
    { min: 1440, text: "24 giờ" },
    { min: 2880, text: "48 giờ" },
  ];

  const depositFormulaText = sellerDepositCalc
    ? `${(sellerDepositCalc.depositRate * 100).toFixed(0)}% giá khởi điểm (khung ${formatVND(
        sellerDepositCalc.minDepositAmount
      )} – ${formatVND(sellerDepositCalc.maxDepositAmount)})`
    : "Tính theo tỷ lệ % trên giá khởi điểm trong khung tối thiểu – tối đa của sàn TrustSim.";

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-auction-wizard-title"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) requestClose();
        }}
        className={styles.overlay}
      >
        <div className={styles.dialog}>
          {/* ── CỘT TRÁI: MIDNIGHT NAVY RAIL ── */}
          <aside className={styles.rail}>
            <div className={styles.railTop}>
              <span className={styles.railKicker}>TrustSim · Tạo phiên</span>
              <h2 id="create-auction-wizard-title" className={styles.railTitle}>
                Thiết lập phiên đấu giá SIM
              </h2>

              <nav className={styles.railSteps} aria-label="Tiến trình 4 bước">
                {STEPS_META.map((s) => {
                  const isActive = step === s.num;
                  const isDone = step > s.num;
                  return (
                    <button
                      key={s.num}
                      type="button"
                      disabled={s.num > step}
                      aria-current={isActive ? "step" : undefined}
                      onClick={() => {
                        if (s.num < step) {
                          setFieldErrors({});
                          setStep(s.num);
                        }
                      }}
                      className={`${styles.railStep} ${
                        isActive ? styles.railStepActive : ""
                      } ${isDone ? styles.railStepDone : ""}`}
                    >
                      <span className={styles.railStepNum}>
                        {isDone ? <Check size={12} /> : s.num}
                      </span>
                      <span className={styles.railStepLabel}>{s.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Khối tóm tắt trực tiếp & Cọc người bán có tooltip (i) */}
            <div className={styles.railSummary}>
              <div>
                <div className={styles.railSimPhone}>
                  {selectedSim?.simNumber || "Chưa chọn SIM"}
                </div>
                <div className={styles.railSimSub}>
                  {selectedSim ? `${selectedSim.carrier} · ` : ""}
                  {auctionType === AuctionTypeEnum.ENGLISH
                    ? "Đấu giá tăng dần"
                    : "Đấu giá giảm dần"}
                </div>
              </div>

              <div className={styles.railKv}>
                <span>Khởi điểm</span>
                <strong>{formatVND(startingPrice)}</strong>
              </div>
              <div className={styles.railKv}>
                <span>Cọc người mua</span>
                <strong>{formatVND(depositAmount)}</strong>
              </div>

              <div ref={depositTooltipWrapRef} className={styles.walletCardWrap}>
                {showDepositTooltip && (
                  <div
                    id="seller-deposit-explanation"
                    role="dialog"
                    aria-label="Giải thích cọc cam kết người bán"
                    className={styles.depositPopover}
                  >
                    <div className={styles.depositPopoverHead}>
                      <span className={styles.depositPopoverTitle}>
                        Cọc cam kết người bán
                      </span>
                      <button
                        type="button"
                        aria-label="Đóng giải thích"
                        onClick={() => setShowDepositTooltip(false)}
                        className={styles.depositPopoverClose}
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <ul className={styles.depositPopoverList}>
                      <li>
                        <strong>Mục đích:</strong> Tạm khóa từ ví khi mở phiên để
                        đảm bảo cam kết bàn giao SIM đúng hạn cho người thắng.
                      </li>
                      <li>
                        <strong>Nguyên tắc tính:</strong> {depositFormulaText}
                      </li>
                      <li>
                        <strong>Hoàn trả:</strong> Hoàn 100% về ví ngay khi giao
                        dịch hoàn tất hoặc phiên kết thúc hợp lệ.
                      </li>
                    </ul>
                  </div>
                )}

                <div
                  className={`${styles.walletCard} ${
                    !loadingWallet &&
                    !loadingSellerDeposit &&
                    (walletError || sellerDepositError || !hasEnoughBalance)
                      ? styles.walletCardWarn
                      : ""
                  }`}
                >
                  <div className={styles.walletCardHead}>
                    <div className={styles.walletDepositLine}>
                      <span>Cọc người bán:</span>
                      <span
                        className={
                          hasEnoughBalance
                            ? styles.walletDepositOk
                            : styles.walletDepositWarn
                        }
                      >
                        {loadingSellerDeposit
                          ? "Đang tính..."
                          : sellerDepositError
                            ? "Lỗi tính"
                            : formatVND(requiredSellerDeposit)}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="Xem giải thích nguyên tắc tính cọc người bán"
                      aria-expanded={showDepositTooltip}
                      aria-controls="seller-deposit-explanation"
                      title="Giải thích nguyên tắc tính cọc người bán"
                      onClick={() => setShowDepositTooltip((prev) => !prev)}
                      className={styles.infoBtn}
                    >
                      <Info size={13} />
                    </button>
                  </div>

                  <div className={styles.walletBalanceLine}>
                    {loadingWallet ? (
                      "Đang kiểm tra số dư ví..."
                    ) : walletError || !wallet ? (
                      "Không tải được thông tin ví"
                    ) : hasEnoughBalance ? (
                      <>Ví khả dụng {formatVND(wallet.availableBalance)} · Đủ cọc</>
                    ) : (
                      <>
                        Ví {formatVND(wallet.availableBalance)} · Thiếu{" "}
                        {formatVND(Math.abs(remainingBalance))}
                      </>
                    )}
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
                      className={styles.railRetryBtn}
                    >
                      <RotateCcw size={11} />
                      <span>Thử lại</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </aside>

          {/* ── CỘT PHẢI: NỘI DUNG BƯỚC HIỆN TẠI ── */}
          <section className={styles.rightPane}>
            <div className={styles.paneHeader}>
              <div>
                <h3 className={styles.paneTitle}>{currentStepMeta.label}</h3>
                <p className={styles.paneSubtitle}>
                  {currentStepMeta.subtitle}
                </p>
              </div>
              <div className={styles.paneHeaderActions}>
                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  className={styles.linkBtn}
                >
                  Hướng dẫn
                </button>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="Đóng"
                  title="Đóng"
                  className={styles.closeBtn}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div
              ref={bodyScrollRef}
              onFocusCapture={handleBodyFocusCapture}
              className={styles.paneBody}
            >
              {/* ========================================================= */}
              {/* BƯỚC 1: SỐ SIM & MÔ HÌNH ĐẤU GIÁ                          */}
              {/* ========================================================= */}
              {step === 1 && (
                <div className={styles.stack}>
                  <div className={styles.field}>
                    <div className={styles.fieldHead}>
                      <span className={styles.fieldLabel}>
                        Số SIM đưa lên đấu giá
                        <span className={styles.fieldReq}>(bắt buộc)</span>
                      </span>
                      <span className={styles.fieldHelp}>
                        Chỉ áp dụng SIM đã xác thực chính chủ
                      </span>
                    </div>

                    {loadingSims ? (
                      <div className={styles.noticeEmpty}>
                        <Loader2
                          size={18}
                          className="animate-spin text-[#001743]"
                        />
                        <span className={styles.fieldHelp}>
                          Đang kiểm tra kho SIM chính chủ của bạn...
                        </span>
                      </div>
                    ) : verifiedEligibleSims.length === 0 ? (
                      <div className={styles.noticeEmpty}>
                        <strong style={{ fontSize: 14, color: "#001743" }}>
                          Chưa có số SIM nào hoàn tất xác thực chính chủ
                        </strong>
                        <p className={styles.fieldHelp} style={{ maxWidth: 420 }}>
                          Bạn cần xác thực quyền sở hữu với nhà mạng qua mã tin
                          nhắn SMS trước khi mở phiên đấu giá công khai.
                        </p>
                        <button
                          ref={verifySimBtnRef}
                          type="button"
                          onClick={() => {
                            onClose();
                            if (onNavigateToVerifySim) onNavigateToVerifySim();
                          }}
                          className={styles.btnPrimary}
                          style={{ marginTop: 4 }}
                        >
                          <ShieldCheck size={16} />
                          <span>Xác thực quyền sở hữu SIM</span>
                        </button>
                      </div>
                    ) : (
                      <div ref={simPickerContainerRef} className={styles.field}>
                        {selectedSim && (
                          <div className={styles.simCard}>
                            <div style={{ minWidth: 0 }}>
                              <div className={styles.simPhone}>
                                {selectedSim.simNumber}
                              </div>
                              <div className={styles.simMeta}>
                                <span
                                  className={styles.verifiedDot}
                                  aria-hidden="true"
                                />
                                <span>Chính chủ</span>
                                <span aria-hidden="true">·</span>
                                <strong>{selectedSim.carrier}</strong>
                                {selectedSim.formatRhythmName && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{selectedSim.formatRhythmName}</span>
                                  </>
                                )}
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
                                className={`${styles.btnGhost} ${styles.btnGhostSm}`}
                              >
                                <span>Đổi SIM</span>
                                <ChevronDown
                                  size={15}
                                  style={{
                                    transform: isSimPickerOpen
                                      ? "rotate(180deg)"
                                      : "none",
                                    transition: "transform 140ms ease",
                                  }}
                                />
                              </button>
                            )}
                          </div>
                        )}

                        {isSimPickerOpen && (
                          <div
                            id="wizard-sim-picker-list"
                            className={styles.simPickerList}
                          >
                            <div className={styles.simPickerTitle}>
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
                                  className={`${styles.simPickerOption} ${
                                    isSelected
                                      ? styles.simPickerOptionSelected
                                      : ""
                                  }`}
                                >
                                  <div style={{ minWidth: 0 }}>
                                    <span
                                      className={styles.num}
                                      style={{
                                        fontWeight: 700,
                                        marginRight: 8,
                                      }}
                                    >
                                      {s.simNumber}
                                    </span>
                                    <span
                                      style={{
                                        fontSize: 12.5,
                                        color: "#647087",
                                      }}
                                    >
                                      {s.carrier}
                                      {s.formatRhythmName
                                        ? ` · ${s.formatRhythmName}`
                                        : ""}
                                    </span>
                                  </div>
                                  {isSelected && <Check size={15} />}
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
                        className={styles.fieldError}
                      >
                        {fieldErrors.sim}
                      </p>
                    )}
                  </div>

                  <div className={styles.divider} />

                  <div className={styles.field}>
                    <span id="auction-model-label" className={styles.fieldLabel}>
                      Mô hình đấu giá
                      <span className={styles.fieldReq}>(bắt buộc)</span>
                    </span>
                    <div
                      role="radiogroup"
                      aria-labelledby="auction-model-label"
                      className={styles.modelGrid}
                    >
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
                        className={`${styles.modelCard} ${
                          auctionType === AuctionTypeEnum.ENGLISH
                            ? styles.modelCardSelected
                            : ""
                        }`}
                      >
                        <div className={styles.modelCardTop}>
                          <span className={styles.modelName}>
                            Đấu giá tăng dần
                          </span>
                          <span className={styles.radioDot} aria-hidden="true">
                            {auctionType === AuctionTypeEnum.ENGLISH && (
                              <span className={styles.radioDotInner} />
                            )}
                          </span>
                        </div>
                        <p className={styles.modelDesc}>
                          Người mua trả giá cao dần theo từng bước giá cho đến
                          khi hết giờ.
                        </p>
                        <p className={styles.modelFoot}>
                          Hỗ trợ tự động bù giờ phút chót để tối ưu giá bán.
                        </p>
                      </button>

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
                        className={`${styles.modelCard} ${
                          auctionType === AuctionTypeEnum.DUTCH
                            ? styles.modelCardSelected
                            : ""
                        }`}
                      >
                        <div className={styles.modelCardTop}>
                          <span className={styles.modelName}>
                            Đấu giá giảm dần
                          </span>
                          <span className={styles.radioDot} aria-hidden="true">
                            {auctionType === AuctionTypeEnum.DUTCH && (
                              <span className={styles.radioDotInner} />
                            )}
                          </span>
                        </div>
                        <p className={styles.modelDesc}>
                          Giá tự động giảm theo chu kỳ và chốt bán ngay cho
                          người mua đầu tiên.
                        </p>
                        <p className={styles.modelFoot}>
                          Bán nhanh theo nhịp giảm, tự dừng khi chạm giá sàn.
                        </p>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* BƯỚC 2: GIÁ & ĐẶT CỌC                                     */}
              {/* ========================================================= */}
              {step === 2 && (
                <div className={styles.stack}>
                  <div className={styles.field}>
                    <div className={styles.fieldHead}>
                      <label
                        htmlFor="starting-price-input"
                        className={styles.fieldLabel}
                      >
                        Giá khởi điểm
                        <span className={styles.fieldReq}>(bắt buộc)</span>
                      </label>
                      {aiValuation?.suggestedPrice ? (
                        <button
                          type="button"
                          onClick={handleApplyAiPrice}
                          className={styles.linkBtn}
                        >
                          <Check size={14} />
                          <span className={styles.num}>
                            Áp dụng gợi ý AI:{" "}
                            {formatVND(aiValuation.suggestedPrice)}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleRequestAiValuation}
                          disabled={loadingAi || !selectedSim}
                          className={styles.linkBtn}
                        >
                          {loadingAi ? (
                            <>
                              <Loader2 size={14} className="animate-spin" />
                              <span>Đang phân tích...</span>
                            </>
                          ) : (
                            <>
                              <Sparkles size={14} />
                              <span>Tham khảo định giá AI</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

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
                        className={styles.fieldError}
                      >
                        {fieldErrors.startingPrice}
                      </p>
                    )}

                    <div className={styles.chipRow}>
                      {[
                        2_000_000,
                        5_000_000,
                        10_000_000,
                        20_000_000,
                        50_000_000,
                      ].map((p) => (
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
                          className={`${styles.chip} ${
                            startingPrice === p ? styles.chipSelected : ""
                          }`}
                        >
                          {p.toLocaleString("vi-VN")} ₫
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={styles.field}>
                    <label
                      htmlFor="reserve-price-input"
                      className={styles.fieldLabel}
                    >
                      {auctionType === AuctionTypeEnum.DUTCH ? (
                        <>
                          Giá sàn dừng giảm
                          <span className={styles.fieldReq}>(bắt buộc)</span>
                        </>
                      ) : (
                        <>
                          Giá kỳ vọng tối thiểu
                          <span className={styles.fieldReq}>(tùy chọn)</span>
                        </>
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
                        className={styles.fieldError}
                      >
                        {fieldErrors.reservePrice}
                      </p>
                    )}
                    <p id="reserve-price-help" className={styles.fieldHelp}>
                      {auctionType === AuctionTypeEnum.DUTCH
                        ? "Khi giá tự động hạ tới mức sàn này, hệ thống sẽ dừng giảm để bảo vệ giá trị SIM."
                        : "Nếu lượt trả giá cao nhất thấp hơn mức này, bạn có quyền cân nhắc trước khi bán."}
                    </p>
                  </div>

                  <div className={styles.field}>
                    <label
                      htmlFor="deposit-amount-input"
                      className={styles.fieldLabel}
                    >
                      Tiền đặt cọc của người tham gia
                      <span className={styles.fieldReq}>(bắt buộc)</span>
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
                        className={styles.fieldError}
                      >
                        {fieldErrors.depositAmount}
                      </p>
                    )}
                    <div className={styles.chipRow}>
                      {[500_000, 1_000_000, 2_000_000, 5_000_000].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setHasUserEdited(true);
                            setDepositAmount(c);
                            clearFieldError("depositAmount");
                          }}
                          className={`${styles.chip} ${
                            depositAmount === c ? styles.chipSelected : ""
                          }`}
                        >
                          {c.toLocaleString("vi-VN")} ₫
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Ghi chú ngắn về cọc cam kết người bán (chi tiết nằm ở cột trái + nút i) */}
                  <div className={styles.divider} />
                  {!loadingWallet &&
                  !loadingSellerDeposit &&
                  (walletError || sellerDepositError || !hasEnoughBalance) ? (
                    <div className={`${styles.noticeBanner} ${styles.noticeWarn}`}>
                      <span>
                        {walletError || sellerDepositError ? (
                          walletError || sellerDepositError
                        ) : (
                          <>
                            Cọc cam kết người bán:{" "}
                            <strong className={styles.num}>
                              {formatVND(requiredSellerDeposit)}
                            </strong>
                            . Ví khả dụng hiện thiếu{" "}
                            <strong className={styles.num}>
                              {formatVND(Math.abs(remainingBalance))}
                            </strong>
                            .
                          </>
                        )}
                      </span>
                      {(walletError || sellerDepositError) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (walletError) loadWallet();
                            if (sellerDepositError) {
                              fetchSellerDeposit(startingPrice);
                            }
                          }}
                          className={styles.linkBtn}
                        >
                          <RotateCcw size={13} />
                          <span>Thử lại</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className={styles.fieldHelp}>
                      Cọc cam kết người bán ({depositFormulaText}) sẽ được tạm
                      khóa khi mở phiên và hoàn trả 100% khi giao dịch hoàn tất.
                    </p>
                  )}
                </div>
              )}

              {/* ========================================================= */}
              {/* BƯỚC 3: QUY TẮC VẬN HÀNH                                  */}
              {/* ========================================================= */}
              {step === 3 && (
                <div className={styles.stack}>
                  {auctionType === AuctionTypeEnum.ENGLISH ? (
                    <>
                      <div className={styles.field}>
                        <label
                          htmlFor="min-bid-increment-input"
                          className={styles.fieldLabel}
                        >
                          Bước giá tối thiểu mỗi lượt
                          <span className={styles.fieldReq}>(bắt buộc)</span>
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
                            className={styles.fieldError}
                          >
                            {fieldErrors.minimumBidIncrement}
                          </p>
                        )}
                        <div className={styles.chipRow}>
                          {[
                            100_000,
                            200_000,
                            500_000,
                            1_000_000,
                            2_000_000,
                          ].map((inc) => (
                            <button
                              key={inc}
                              type="button"
                              onClick={() => {
                                setHasUserEdited(true);
                                setMinimumBidIncrement(inc);
                                clearFieldError("minimumBidIncrement");
                              }}
                              className={`${styles.chip} ${
                                minimumBidIncrement === inc
                                  ? styles.chipSelected
                                  : ""
                              }`}
                            >
                              {inc.toLocaleString("vi-VN")} ₫
                            </button>
                          ))}
                        </div>
                        <p
                          id="min-bid-increment-help"
                          className={styles.fieldHelp}
                        >
                          Mỗi lượt trả giá mới phải cao hơn giá hiện tại ít nhất
                          bằng bước giá này.
                        </p>
                      </div>

                      <div className={styles.accordion}>
                        <button
                          type="button"
                          aria-expanded={showAdvancedRules}
                          aria-controls="wizard-advanced-rules"
                          onClick={() => setShowAdvancedRules((prev) => !prev)}
                          className={styles.accordionTrigger}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div className={styles.accordionTitle}>
                              Tùy chỉnh nâng cao
                            </div>
                            <p className={styles.accordionSummary}>
                              {advancedRulesSummary}
                            </p>
                          </div>
                          <ChevronDown
                            size={18}
                            style={{
                              color: "#647087",
                              flexShrink: 0,
                              transform: showAdvancedRules
                                ? "rotate(180deg)"
                                : "none",
                              transition: "transform 140ms ease",
                            }}
                          />
                        </button>

                        {showAdvancedRules && (
                          <div
                            id="wizard-advanced-rules"
                            className={styles.accordionBody}
                          >
                            <div className={styles.field}>
                              <div className={styles.fieldHead}>
                                <span className={styles.fieldLabel}>
                                  Giới hạn mức nhảy giá mỗi lần
                                </span>
                                <span
                                  className={`${styles.fieldHelp} ${styles.num}`}
                                >
                                  Tối đa:{" "}
                                  <strong style={{ color: "#001743" }}>
                                    {formatVND(
                                      minimumBidIncrement * maxStepMultiplier
                                    )}
                                  </strong>
                                </span>
                              </div>
                              <div className={styles.choiceGrid4}>
                                {[5, 10, 20, 50].map((mult, idx) => (
                                  <button
                                    key={mult}
                                    ref={
                                      idx === 0
                                        ? maxStepMultiplierRef
                                        : undefined
                                    }
                                    type="button"
                                    onClick={() => {
                                      setHasUserEdited(true);
                                      setMaxStepMultiplier(mult);
                                      clearFieldError("maxStepMultiplier");
                                    }}
                                    className={`${styles.choiceBtn} ${
                                      maxStepMultiplier === mult
                                        ? styles.choiceBtnSelected
                                        : ""
                                    }`}
                                  >
                                    {mult}x bước
                                  </button>
                                ))}
                              </div>
                              {fieldErrors.maxStepMultiplier && (
                                <p role="alert" className={styles.fieldError}>
                                  {fieldErrors.maxStepMultiplier}
                                </p>
                              )}
                            </div>

                            <div className={styles.toggleRow}>
                              <label
                                htmlFor="auto-extension-toggle"
                                style={{ cursor: "pointer" }}
                              >
                                <span className={styles.toggleTitle}>
                                  Tự động bù giờ ở những giây cuối phiên
                                </span>
                                <span className={styles.toggleSub}>
                                  Gia hạn thêm khi có lượt trả giá sát giờ kết
                                  thúc (tối đa {maximumExtensionCount} lần /
                                  phiên, {maxSnipeExtensionsPerParticipant} lần
                                  / người).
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
                                className={styles.checkbox}
                              />
                            </div>

                            {enableAutoExtension && (
                              <div className={styles.choiceGrid2}>
                                <div className={styles.field}>
                                  <label
                                    htmlFor="extension-threshold-select"
                                    className={styles.fieldHelp}
                                    style={{ fontWeight: 600 }}
                                  >
                                    Ngưỡng kích hoạt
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
                                    className={styles.selectInput}
                                  >
                                    <option value={60}>
                                      Trong 1 phút cuối
                                    </option>
                                    <option value={120}>
                                      Trong 2 phút cuối
                                    </option>
                                    <option value={180}>
                                      Trong 3 phút cuối
                                    </option>
                                  </select>
                                </div>
                                <div className={styles.field}>
                                  <label
                                    htmlFor="extension-duration-select"
                                    className={styles.fieldHelp}
                                    style={{ fontWeight: 600 }}
                                  >
                                    Gia hạn mỗi lần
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
                                    className={styles.selectInput}
                                  >
                                    <option value={120}>Thêm 2 phút</option>
                                    <option value={300}>Thêm 5 phút</option>
                                    <option value={600}>Thêm 10 phút</option>
                                  </select>
                                </div>
                              </div>
                            )}

                            <div className={styles.toggleRow}>
                              <label
                                htmlFor="runner-up-approval-toggle"
                                style={{ cursor: "pointer" }}
                              >
                                <span className={styles.toggleTitle}>
                                  Quyền xét duyệt chuyển nhượng cho người về nhì
                                </span>
                                <span className={styles.toggleSub}>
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
                                className={styles.checkbox}
                              />
                            </div>

                            <div className={styles.toggleRow}>
                              <label
                                htmlFor="min-two-participants-toggle-english"
                                style={{ cursor: "pointer" }}
                              >
                                <span className={styles.toggleTitle}>
                                  Yêu cầu tối thiểu 2 người đặt cọc để mở phiên
                                </span>
                                <span className={styles.toggleSub}>
                                  Nếu bật, phiên chỉ mở khi có ít nhất 2 tài
                                  khoản khác nhau đặt cọc hợp lệ; không đủ sẽ tự
                                  hủy và hoàn cọc.
                                </span>
                              </label>
                              <input
                                id="min-two-participants-toggle-english"
                                type="checkbox"
                                checked={requireMinTwoParticipants}
                                onChange={(e) => {
                                  setHasUserEdited(true);
                                  setRequireMinTwoParticipants(
                                    e.target.checked
                                  );
                                }}
                                className={styles.checkbox}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className={styles.field}>
                        <label
                          htmlFor="dutch-decrease-amount-input"
                          className={styles.fieldLabel}
                        >
                          Mức giảm giá sau mỗi chu kỳ
                          <span className={styles.fieldReq}>(bắt buộc)</span>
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
                            className={styles.fieldError}
                          >
                            {fieldErrors.dutchDecreaseAmount}
                          </p>
                        )}
                        <div className={styles.chipRow}>
                          {[200_000, 500_000, 1_000_000, 2_000_000].map(
                            (amt) => (
                              <button
                                key={amt}
                                type="button"
                                onClick={() => {
                                  setHasUserEdited(true);
                                  setDutchDecreaseAmount(amt);
                                  clearFieldError("dutchDecreaseAmount");
                                }}
                                className={`${styles.chip} ${
                                  dutchDecreaseAmount === amt
                                    ? styles.chipSelected
                                    : ""
                                }`}
                              >
                                {amt.toLocaleString("vi-VN")} ₫
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <div className={styles.field}>
                        <span className={styles.fieldLabel}>
                          Chu kỳ giảm giá
                          <span className={styles.fieldReq}>(bắt buộc)</span>
                        </span>
                        <div className={styles.choiceGrid3}>
                          {[
                            { sec: 30, text: "Mỗi 30 giây" },
                            { sec: 60, text: "Mỗi 1 phút" },
                            { sec: 120, text: "Mỗi 2 phút" },
                          ].map((item, idx) => (
                            <button
                              key={item.sec}
                              ref={
                                idx === 0
                                  ? dutchDecreaseIntervalRef
                                  : undefined
                              }
                              type="button"
                              onClick={() => {
                                setHasUserEdited(true);
                                setDutchDecreaseIntervalSeconds(item.sec);
                                clearFieldError("dutchDecreaseIntervalSeconds");
                              }}
                              className={`${styles.choiceBtn} ${
                                dutchDecreaseIntervalSeconds === item.sec
                                  ? styles.choiceBtnSelected
                                  : ""
                              }`}
                            >
                              {item.text}
                            </button>
                          ))}
                        </div>
                        {fieldErrors.dutchDecreaseIntervalSeconds && (
                          <p role="alert" className={styles.fieldError}>
                            {fieldErrors.dutchDecreaseIntervalSeconds}
                          </p>
                        )}
                      </div>

                      {dutchSimulation && (
                        <div className={styles.ledger}>
                          <div className={styles.ledgerRow}>
                            <span className={styles.ledgerKey}>
                              Khoảng giá giảm tối đa
                            </span>
                            <span className={styles.ledgerVal}>
                              {formatVND(dutchSimulation.priceGap)}
                            </span>
                          </div>
                          <div className={styles.ledgerRow}>
                            <span className={styles.ledgerKey}>
                              Số nấc giảm tối đa
                            </span>
                            <span className={styles.ledgerVal}>
                              {dutchSimulation.steps} nấc
                            </span>
                          </div>
                          <div className={styles.ledgerRow}>
                            <span className={styles.ledgerKey}>
                              Thời gian dự kiến chạm sàn
                            </span>
                            <span className={styles.ledgerVal}>
                              {dutchSimulation.timeStr}
                            </span>
                          </div>
                        </div>
                      )}

                      <div className={styles.accordion}>
                        <button
                          type="button"
                          onClick={() => setShowAdvancedRules((prev) => !prev)}
                          aria-expanded={showAdvancedRules}
                          aria-controls="wizard-advanced-rules-dutch"
                          className={styles.accordionTrigger}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div className={styles.accordionTitle}>
                              Tùy chỉnh nâng cao
                            </div>
                            <p className={styles.accordionSummary}>
                              {requireMinTwoParticipants
                                ? "Tối thiểu 2 người cọc để mở phiên: Bật"
                                : "Mặc định: 1 người đặt cọc hợp lệ vẫn mở phiên"}
                            </p>
                          </div>
                          <ChevronDown
                            size={18}
                            style={{
                              color: "#647087",
                              flexShrink: 0,
                              transform: showAdvancedRules
                                ? "rotate(180deg)"
                                : "none",
                              transition: "transform 140ms ease",
                            }}
                          />
                        </button>

                        {showAdvancedRules && (
                          <div
                            id="wizard-advanced-rules-dutch"
                            className={styles.accordionBody}
                          >
                            <div className={styles.toggleRow}>
                              <label
                                htmlFor="min-two-participants-toggle-dutch"
                                style={{ cursor: "pointer" }}
                              >
                                <span className={styles.toggleTitle}>
                                  Yêu cầu tối thiểu 2 người đặt cọc để mở phiên
                                </span>
                                <span className={styles.toggleSub}>
                                  Mặc định tắt: phiên Hà Lan có thể bắt đầu với
                                  1 người đặt cọc hợp lệ. Khi bật, cần ít nhất 2
                                  tài khoản khác nhau đặt cọc mới mở phiên.
                                </span>
                              </label>
                              <input
                                id="min-two-participants-toggle-dutch"
                                type="checkbox"
                                checked={requireMinTwoParticipants}
                                onChange={(e) => {
                                  setHasUserEdited(true);
                                  setRequireMinTwoParticipants(
                                    e.target.checked
                                  );
                                }}
                                className={styles.checkbox}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ========================================================= */}
              {/* BƯỚC 4: LỊCH TRÌNH & XÁC NHẬN                             */}
              {/* ========================================================= */}
              {step === 4 && (
                <div className={styles.stack}>
                  <div
                    ref={scheduleSectionRef}
                    tabIndex={-1}
                    className={styles.stack}
                    style={{ outline: "none" }}
                  >
                    {/* Thời điểm bắt đầu (pill ngắn 1 dòng, không vỡ layout) */}
                    <div className={styles.field}>
                      <span className={styles.fieldLabel}>
                        Thời điểm bắt đầu phiên
                        <span className={styles.fieldReq}>(bắt buộc)</span>
                      </span>
                      <div className={styles.choiceGrid4}>
                        {START_PRESETS.map((preset) => (
                          <button
                            key={preset.val}
                            type="button"
                            title={preset.fullLabel}
                            onClick={() => {
                              setHasUserEdited(true);
                              setStartPreset(preset.val);
                              clearFieldError("schedule");
                            }}
                            className={`${styles.choiceBtn} ${
                              startPreset === preset.val
                                ? styles.choiceBtnSelected
                                : ""
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Thời lượng mở phiên (Đấu giá tăng dần) */}
                    {auctionType === AuctionTypeEnum.ENGLISH && (
                      <div className={styles.field}>
                        <div className={styles.fieldHead}>
                          <span className={styles.fieldLabel}>
                            Thời lượng mở phiên
                            <span className={styles.fieldReq}>(bắt buộc)</span>
                          </span>
                          <span className={styles.fieldHelp}>
                            Đang chọn:{" "}
                            <strong style={{ color: "#001743" }}>
                              {hasEnglishDuration
                                ? formatDurationText(englishDurationMinutes)
                                : "Chưa nhập"}
                            </strong>
                          </span>
                        </div>
                        <div
                          className={
                            showTestPresets
                              ? styles.choiceGrid3
                              : styles.choiceGrid4
                          }
                        >
                          {durationPresets.map((item) => {
                            const isSelected =
                              !useCustomDuration &&
                              durationMinutes === item.min;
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
                                className={`${styles.choiceBtn} ${
                                  isSelected ? styles.choiceBtnSelected : ""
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
                            className={`${styles.choiceBtn} ${
                              useCustomDuration ? styles.choiceBtnSelected : ""
                            }`}
                          >
                            Tùy chỉnh
                          </button>
                        </div>

                        {useCustomDuration && (
                          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                            <input
                              ref={customDurationInputRef}
                              type="text"
                              inputMode="numeric"
                              aria-label="Thời lượng tùy chỉnh"
                              aria-invalid={!!fieldErrors.schedule}
                              aria-describedby={
                                fieldErrors.schedule
                                  ? "schedule-error"
                                  : undefined
                              }
                              placeholder="Nhập số thời lượng..."
                              value={customDurationValue}
                              onChange={(event) => {
                                setCustomDurationValue(event.target.value);
                                clearFieldError("schedule");
                              }}
                              className={styles.selectInput}
                              style={{ flex: 1 }}
                            />
                            <select
                              aria-label="Đơn vị thời lượng"
                              value={customDurationUnit}
                              onChange={(event) => {
                                setCustomDurationUnit(
                                  event.target.value === "hours"
                                    ? "hours"
                                    : "minutes"
                                );
                                clearFieldError("schedule");
                              }}
                              className={styles.selectInput}
                              style={{ width: 110 }}
                            >
                              <option value="minutes">Phút</option>
                              <option value="hours">Giờ</option>
                            </select>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Thời hạn thanh toán */}
                    <div className={styles.field}>
                      <span className={styles.fieldLabel}>
                        Thời hạn thanh toán sau khi chốt người thắng
                      </span>
                      <div className={styles.choiceGrid2}>
                        {[
                          { h: 24, text: "24 giờ · Tiêu chuẩn" },
                          { h: 48, text: "48 giờ · Tối đa" },
                        ].map((item) => (
                          <button
                            key={item.h}
                            type="button"
                            onClick={() => {
                              setHasUserEdited(true);
                              setGracePeriodHours(item.h);
                              clearFieldError("schedule");
                            }}
                            className={`${styles.choiceBtn} ${
                              gracePeriodHours === item.h
                                ? styles.choiceBtnSelected
                                : ""
                            }`}
                          >
                            {item.text}
                          </button>
                        ))}
                      </div>
                      <p className={styles.fieldHelp}>
                        Quá hạn không thanh toán, người thắng bị xử phạt cọc
                        theo quy chế sàn.
                      </p>
                    </div>

                    {fieldErrors.schedule && (
                      <p
                        id="schedule-error"
                        role="alert"
                        className={styles.fieldError}
                      >
                        {fieldErrors.schedule}
                      </p>
                    )}
                  </div>

                  {/* Tóm tắt gọn dạng sổ cái (Ledger) */}
                  <div className={styles.field}>
                    <div className={styles.fieldHead}>
                      <span className={styles.fieldLabel}>
                        Tóm tắt thiết lập phiên
                      </span>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button
                          type="button"
                          onClick={() => setStep(1)}
                          className={styles.linkBtn}
                          style={{ height: 28, fontSize: 12 }}
                        >
                          Sửa SIM
                        </button>
                        <button
                          type="button"
                          onClick={() => setStep(2)}
                          className={styles.linkBtn}
                          style={{ height: 28, fontSize: 12 }}
                        >
                          Sửa giá
                        </button>
                        <button
                          type="button"
                          onClick={() => setStep(3)}
                          className={styles.linkBtn}
                          style={{ height: 28, fontSize: 12 }}
                        >
                          Sửa quy tắc
                        </button>
                      </div>
                    </div>

                    <div className={styles.ledger}>
                      <div className={styles.ledgerRow}>
                        <span className={styles.ledgerKey}>SIM & Mô hình</span>
                        <span className={styles.ledgerVal}>
                          {selectedSim?.simNumber} · {selectedSim?.carrier} ·{" "}
                          {auctionType === AuctionTypeEnum.ENGLISH
                            ? "Tăng dần"
                            : "Giảm dần"}
                        </span>
                      </div>
                      <div className={styles.ledgerRow}>
                        <span className={styles.ledgerKey}>
                          Khởi điểm /{" "}
                          {auctionType === AuctionTypeEnum.DUTCH
                            ? "Giá sàn"
                            : "Kỳ vọng"}
                        </span>
                        <span className={styles.ledgerVal}>
                          {formatVND(startingPrice)} /{" "}
                          {reservePrice > 0
                            ? formatVND(reservePrice)
                            : "Không đặt"}
                        </span>
                      </div>
                      <div className={styles.ledgerRow}>
                        <span className={styles.ledgerKey}>
                          Cọc người mua / Bước{" "}
                          {auctionType === AuctionTypeEnum.DUTCH
                            ? "giảm"
                            : "giá"}
                        </span>
                        <span className={styles.ledgerVal}>
                          {formatVND(depositAmount)} /{" "}
                          {auctionType === AuctionTypeEnum.ENGLISH
                            ? formatVND(minimumBidIncrement)
                            : `${formatVND(
                                dutchDecreaseAmount
                              )} mỗi ${dutchDecreaseIntervalSeconds}s`}
                        </span>
                      </div>
                      <div className={styles.ledgerRow}>
                        <span className={styles.ledgerKey}>
                          Lịch mở & Thanh toán
                        </span>
                        <span className={styles.ledgerVal}>
                          {startPresetFullLabel} ·{" "}
                          {auctionType === AuctionTypeEnum.ENGLISH
                            ? hasEnglishDuration
                              ? formatDurationText(englishDurationMinutes)
                              : "Chưa nhập"
                            : "Chốt ngay"}{" "}
                          · Hạn {gracePeriodHours}h
                        </span>
                      </div>
                      {requireMinTwoParticipants && (
                        <div className={styles.ledgerRow}>
                          <span className={styles.ledgerKey}>
                            Điều kiện mở phiên
                          </span>
                          <span className={styles.ledgerVal}>
                            Tối thiểu 2 người đặt cọc hợp lệ
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Đối chiếu khóa cọc người bán */}
                  <div
                    ref={walletBlockRef}
                    tabIndex={-1}
                    className={styles.field}
                    style={{ outline: "none" }}
                  >
                    <div className={styles.fieldHead}>
                      <span className={styles.fieldLabel}>
                        Xác nhận khóa cọc người bán
                        <button
                          type="button"
                          aria-label="Xem giải thích nguyên tắc tính cọc người bán"
                          aria-expanded={showStep4DepositInfo}
                          aria-controls="step4-deposit-explanation"
                          title="Xem nguyên tắc tính cọc người bán"
                          onClick={() =>
                            setShowStep4DepositInfo((prev) => !prev)
                          }
                          className={styles.infoBtnLight}
                        >
                          <Info size={12} />
                        </button>
                      </span>
                      {(walletError || sellerDepositError) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (walletError) loadWallet();
                            if (sellerDepositError) {
                              fetchSellerDeposit(startingPrice);
                            }
                          }}
                          className={styles.linkBtn}
                        >
                          <RotateCcw size={13} />
                          <span>Thử lại</span>
                        </button>
                      )}
                    </div>

                    {showStep4DepositInfo && (
                      <div
                        id="step4-deposit-explanation"
                        className={styles.noticeBanner}
                        style={{
                          background: "#f4f6ff",
                          border: "1px solid rgba(76, 95, 213, 0.18)",
                          color: "#0b1630",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <strong style={{ fontSize: 12.5, color: "#001743" }}>
                          Nguyên tắc tính cọc cam kết người bán
                        </strong>
                        <ul className={styles.depositPopoverList}>
                          <li>
                            <strong>Mục đích:</strong> Tạm khóa từ ví khi phiên
                            mở để đảm bảo bàn giao SIM đúng hạn cho người thắng.
                          </li>
                          <li>
                            <strong>Cách tính:</strong> {depositFormulaText}
                          </li>
                          <li>
                            <strong>Hoàn trả:</strong> Hoàn 100% về ví khi giao
                            dịch hoàn tất hoặc phiên kết thúc hợp lệ.
                          </li>
                        </ul>
                      </div>
                    )}

                    <div className={styles.ledger}>
                      <div className={styles.ledgerRow}>
                        <span className={styles.ledgerKey}>
                          Khoản cọc cam kết sẽ khóa
                        </span>
                        <span className={styles.ledgerVal}>
                          {loadingSellerDeposit
                            ? "Đang tính..."
                            : formatVND(requiredSellerDeposit)}
                        </span>
                      </div>
                      <div className={styles.ledgerRow}>
                        <span className={styles.ledgerKey}>
                          Số dư khả dụng trong ví
                        </span>
                        <span className={styles.ledgerVal}>
                          {loadingWallet
                            ? "Đang kiểm tra..."
                            : wallet
                              ? formatVND(wallet.availableBalance)
                              : "—"}
                        </span>
                      </div>
                      <div className={styles.ledgerRow}>
                        <span className={styles.ledgerKey}>
                          Số dư còn lại sau khóa cọc
                        </span>
                        <span
                          className={`${styles.ledgerVal} ${
                            loadingWallet || loadingSellerDeposit || !wallet
                              ? ""
                              : remainingBalance >= 0
                                ? styles.ledgerValOk
                                : styles.ledgerValWarn
                          }`}
                        >
                          {loadingWallet || loadingSellerDeposit || !wallet
                            ? "—"
                            : formatVND(remainingBalance)}
                        </span>
                      </div>
                    </div>

                    {fieldErrors.walletBalance ? (
                      <div
                        id="wallet-balance-error"
                        role="alert"
                        className={`${styles.noticeBanner} ${styles.noticeError}`}
                      >
                        {fieldErrors.walletBalance}
                      </div>
                    ) : !loadingWallet &&
                      !walletError &&
                      wallet &&
                      !getWalletStatusMeta(wallet.walletStatus).canCreateAuction ? (
                      <div
                        role="alert"
                        className={`${styles.noticeBanner} ${styles.noticeError}`}
                      >
                        <span>
                          {wallet.walletStatus === "LOCKED"
                            ? "Ví tiền đang bị khóa toàn phần (LOCKED), chưa thể khởi tạo phiên đấu giá."
                            : "Ví tiền đang ở trạng thái đóng băng (FROZEN — đang tham gia mua/chờ thanh toán phiên khác hoặc bị quản trị viên đóng băng). Vui lòng hoàn tất thanh toán phiên mua sang bước ký hợp đồng trước khi tạo phiên bán mới."}
                        </span>
                      </div>
                    ) : !loadingWallet &&
                      !walletError &&
                      wallet &&
                      remainingBalance < 0 ? (
                      <div
                        className={`${styles.noticeBanner} ${styles.noticeWarn}`}
                      >
                        <span>
                          Số dư hiện thiếu{" "}
                          <strong className={styles.num}>
                            {formatVND(Math.abs(remainingBalance))}
                          </strong>{" "}
                          để tạm khóa cọc. Vui lòng nạp thêm vào ví trước khi
                          xác nhận.
                        </span>
                      </div>
                    ) : (
                      <p className={styles.fieldHelp}>
                        Bằng việc bấm xác nhận, bạn đồng ý với Quy chế sàn
                        TrustSim và cam kết bàn giao SIM đúng hạn khi phiên
                        thành công.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* ── FOOTER CỐ ĐỊNH ── */}
            <div className={styles.paneFooter}>
              <button
                type="button"
                onClick={step === 1 ? requestClose : handlePrev}
                disabled={submitting}
                className={styles.btnGhost}
              >
                {step === 1 ? (
                  <span>Hủy bỏ</span>
                ) : (
                  <>
                    <ArrowLeft size={16} />
                    <span>Quay lại</span>
                  </>
                )}
              </button>

              {step < 4 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className={styles.btnPrimary}
                >
                  <span>Tiếp tục</span>
                  <ArrowRight size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting}
                  className={styles.btnPrimary}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Đang khởi tạo...</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} />
                      <span>Xác nhận & Khởi tạo phiên</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </section>

          {/* ── CẢNH BÁO ĐÓNG GIỮA CHỪNG ── */}
          {showDiscardConfirm && (
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="discard-confirm-title"
              aria-describedby="discard-confirm-desc"
              className={styles.discardOverlay}
            >
              <div className={styles.subModal}>
                <h3 id="discard-confirm-title" className={styles.paneTitle}>
                  Xác nhận đóng thiết lập phiên?
                </h3>
                <p
                  id="discard-confirm-desc"
                  className={styles.fieldHelp}
                  style={{ fontSize: 13.5 }}
                >
                  Các thông tin và thiết lập bạn đã nhập sẽ bị mất nếu đóng cửa
                  sổ này ngay bây giờ.
                </p>
                <div className={styles.choiceGrid2} style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => setShowDiscardConfirm(false)}
                    className={styles.btnGhost}
                  >
                    Tiếp tục chỉnh sửa
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className={styles.btnPrimary}
                  >
                    Đóng & bỏ thay đổi
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Đặt ngoài backdrop & overflow để nổi hẳn trên wizard */}
      <AuctionGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        initialType="create"
      />
    </>
  );
}
