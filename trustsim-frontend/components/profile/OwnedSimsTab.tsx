"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  Table as TableIcon,
  LayoutGrid,
  Plus,
  RefreshCw,
  Check,
  Clock,
  Lock,
  X,
  ShieldCheck,
  Gavel,
  ArrowRight,
  Sparkles,
  Smartphone,
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  Eye,
  Pencil,
  Trash2,
} from "lucide-react";
import { ToastMessage } from "@/components/ui/Toast";
import { getOwnedSimLifecycleMeta, OwnedSim } from "../../types/types";
import CreateAuctionWizardModal from "./CreateAuctionWizardModal";
import VerifySimOwnershipModal from "./VerifySimOwnershipModal";
import SimDetailModal from "./SimDetailModal";
import UpdateOwnedSimModal from "./UpdateOwnedSimModal";
import DeleteSimConfirmModal from "./DeleteSimConfirmModal";
import AiValuationModal from "./AiValuationModal";
import SimNumber from "@/components/ui/SimNumber";
import { aiValuationService, SimValuationDto, VALUATION_SIM_APPLIED_EVENT } from "@/services/aiValuationService";
import {
  getMySims,
  registerSim,
  sendSimOwnershipOtp,
  verifySimOwnership,
  updateSim,
  getFormatRhythms,
  getCarrierColor,
  formatPhoneNumber,
  FormatRhythmItemDto,
} from "@/services/simService";
import {
  getCarriers,
  getPrefixes,
  PhonePrefixDto,
  SimCarrierDto,
} from "@/services/carrierService";
import { getCategories, SimCategoryDto } from "@/services/categoryService";
import { auctionService } from "@/services/auctionService";
import {
  detectCarrierAndPrefix,
  normalizeVietnamPhoneInput,
} from "@/utils/simCarrierAutoDetect";
import addModalStyles from "./AddSimModal.module.css";
import { authService } from "@/services/authService";

interface OwnedSimsTabProps {
  isEkycVerified: boolean;
  addToast: (t: Omit<ToastMessage, "id">) => void;
  onNavigateToEkyc: () => void;
}

// Default fallback carriers list
const DEFAULT_CARRIERS: SimCarrierDto[] = [
  { id: "c1", carrierName: "Viettel", carrierCode: "VTT", logoImg: "" },
  { id: "c2", carrierName: "MobiFone", carrierCode: "MBF", logoImg: "" },
  { id: "c3", carrierName: "VinaPhone", carrierCode: "VNP", logoImg: "" },
  { id: "c4", carrierName: "Vietnamobile", carrierCode: "VNM", logoImg: "" },
  { id: "c5", carrierName: "Wintel", carrierCode: "WTL", logoImg: "" },
  { id: "c6", carrierName: "Itelecom", carrierCode: "ITL", logoImg: "" },
];

/* ─── Square Carrier Logo Component (28x28 square with fallback) ────────── */
function CarrierSquareLogo({
  name,
  logo,
  size = 28,
}: {
  name: string;
  logo?: string;
  size?: number;
}) {
  const [error, setError] = useState(false);
  const color = getCarrierColor(name);
  const isValid = Boolean(logo?.trim());

  if (isValid && !error) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-[6px] border border-slate-200 bg-white p-0.5 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs"
      >
        <img
          src={logo}
          alt={name}
          className="w-full h-full object-contain"
          onError={() => setError(true)}
        />
      </div>
    );
  }

  const abbr = name ? name.substring(0, 2).toUpperCase() : "SM";
  return (
    <div
      style={{ width: size, height: size, backgroundColor: color }}
      className="rounded-[6px] flex items-center justify-center shrink-0 font-bold text-[10px] text-white shadow-2xs font-mono"
    >
      {abbr}
    </div>
  );
}

/* ─── Luxury Physical SIM Asset Card (Grid Hero View) ─────────────────────── */
function OwnedSimHeroCard({
  sim,
  onOpenAuction,
  onOpenVerify,
  onOpenDetail,
  onOpenUpdate,
  onOpenDelete,
  onOpenAiValuation,
}: {
  sim: OwnedSim;
  onOpenAuction: (s: OwnedSim) => void;
  onOpenVerify: (s: OwnedSim) => void;
  onOpenDetail: (s: OwnedSim) => void;
  onOpenUpdate: (s: OwnedSim) => void;
  onOpenDelete: (s: OwnedSim) => void;
  onOpenAiValuation: (s: OwnedSim) => void;
}) {
  const isOwnerVerified = sim.ownershipStatus === "VERIFIED_OWNER";
  const lifecycle = getOwnedSimLifecycleMeta(sim);
  const btnBase =
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 transition-colors motion-reduce:transition-none cursor-pointer";
  const metaText = [sim.formatRhythmName, sim.categoryNames?.join(", ")].filter(Boolean).join(" · ");

  return (
    <article className="flex h-full flex-col justify-between rounded-2xl rounded-tr-[26px] border border-slate-200/90 border-t-[3px] border-t-[#001743] bg-white p-4 shadow-[0_4px_16px_rgba(0,23,67,.04)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(0,23,67,.08)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div>
        {/* Row 1: Carrier + AI Valuation */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-2 text-[13px] font-semibold text-[#001743]">
            <span
              className="h-3.5 w-1 shrink-0 rounded-full"
              style={{ backgroundColor: getCarrierColor(sim.carrier) }}
            />
            <span className="truncate">{sim.carrier}</span>
          </span>
          <button
            type="button"
            disabled={!lifecycle.canMutate}
            className={`${btnBase} h-8 shrink-0 px-2.5 ${
              lifecycle.canMutate
                ? "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                : "bg-slate-100 text-slate-400 cursor-not-allowed"
            }`}
            onClick={() => lifecycle.canMutate && onOpenAiValuation(sim)}
            title={
              lifecycle.canMutate
                ? "Thẩm định & áp dụng giá AI"
                : `Không thể áp giá khi SIM đang ${lifecycle.label.toLowerCase()}`
            }
            aria-label={`Định giá AI cho SIM ${sim.simNumber}`}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>Định giá AI</span>
          </button>
        </div>

        {/* Row 2: SIM Number */}
        <h3 className="mt-3 mb-2 text-[22px] sm:text-[24px] leading-tight font-extrabold tracking-tight text-[#001743] tabular-nums">
          <SimNumber value={sim.simNumber} />
        </h3>

        {/* Row 3: Rhythm/Categories + Verification */}
        {metaText && (
          <p className="line-clamp-1 text-xs text-slate-500" title={metaText}>
            {metaText}
          </p>
        )}
        <p
          className={`mt-2 inline-flex items-center gap-1.5 text-xs font-medium ${
            isOwnerVerified ? "text-emerald-700" : "text-amber-700"
          }`}
        >
          {isOwnerVerified ? <ShieldCheck size={14} /> : <Clock size={14} />}
          <span>{isOwnerVerified ? "Đã xác thực chính chủ" : "Chưa xác thực chính chủ"}</span>
        </p>
      </div>

      {/* Bottom: Valuation + Actions */}
      <div className="mt-3.5">
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">Định giá niêm yết</p>
            <p className="mt-0.5 truncate font-mono text-base font-bold text-[#001743] tabular-nums">
              {sim.estimatedValue > 0 ? `${sim.estimatedValue.toLocaleString("vi-VN")} ₫` : "Chưa định giá"}
            </p>
          </div>
          <button
            type="button"
            className={`${btnBase} h-9 shrink-0 bg-[#001743] px-3.5 text-white hover:bg-[#153569]`}
            onClick={() => onOpenDetail(sim)}
          >
            <span>Xem SIM</span>
            <ArrowRight size={14} />
          </button>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!lifecycle.canMutate}
              className={`${btnBase} h-8 px-2.5 ${
                lifecycle.canMutate
                  ? "text-slate-600 hover:bg-slate-100 hover:text-[#001743]"
                  : "text-slate-300 cursor-not-allowed"
              }`}
              onClick={() => lifecycle.canMutate && onOpenUpdate(sim)}
            >
              <Pencil size={13} />
              <span>Sửa</span>
            </button>
            <button
              type="button"
              disabled={!lifecycle.canMutate}
              className={`${btnBase} h-8 px-2.5 ${
                lifecycle.canMutate
                  ? "text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  : "text-slate-300 cursor-not-allowed"
              }`}
              onClick={() => lifecycle.canMutate && onOpenDelete(sim)}
            >
              <Trash2 size={13} />
              <span>Xóa</span>
            </button>
          </div>

          {sim.hasActiveAuction ? (
            <Link
              className={`${btnBase} h-8 shrink-0 bg-indigo-50/80 px-3 text-indigo-700 hover:bg-indigo-100`}
              href={
                sim.activeAuctionId
                  ? `/auctions/${sim.activeAuctionId}`
                  : `/auctions?keyword=${sim.simNumber.replace(/\D/g, "")}`
              }
            >
              Đang đấu giá
            </Link>
          ) : !lifecycle.canCreateAuction ? (
            <span
              className={`inline-flex h-8 shrink-0 items-center rounded-lg border px-3 text-xs font-semibold ${lifecycle.badgeCls}`}
            >
              {lifecycle.label}
            </span>
          ) : (
            <button
              type="button"
              className={`${btnBase} h-8 shrink-0 bg-indigo-50/80 px-3 text-indigo-700 hover:bg-indigo-100`}
              onClick={() => (isOwnerVerified ? onOpenAuction(sim) : onOpenVerify(sim))}
            >
              {isOwnerVerified ? "Mở đấu giá" : "Xác thực ngay"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT: OwnedSimsTab
   ═══════════════════════════════════════════════════════════════════════════════ */
export default function OwnedSimsTab({
  isEkycVerified,
  addToast,
  onNavigateToEkyc,
}: OwnedSimsTabProps) {
  // SIM list state (luôn lấy dữ liệu thật từ Database)
  const [ownedSims, setOwnedSims] = useState<OwnedSim[]>([]);
  const [loading, setLoading] = useState(true);

  // View mode toggle: 'table' vs 'grid' (Hero Cards)
  const [viewMode, setViewMode] = useState<"table" | "grid">("grid");

  // Master data
  const [carriersList, setCarriersList] = useState<SimCarrierDto[]>(DEFAULT_CARRIERS);
  const [prefixesList, setPrefixesList] = useState<PhonePrefixDto[]>([]);
  const [formatRhythmsList, setFormatRhythmsList] = useState<FormatRhythmItemDto[]>([]);
  const [categoriesList, setCategoriesList] = useState<SimCategoryDto[]>([]);

  // Modal: Thêm SIM cá nhân & Quy trình xác thực OTP trực tiếp
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addSimStep, setAddSimStep] = useState<1 | 2>(1);
  const [newSimNumber, setNewSimNumber] = useState("");
  const [selectedCarrier, setSelectedCarrier] = useState<SimCarrierDto | null>(null);
  const [isCarrierAutoDetected, setIsCarrierAutoDetected] = useState(false);
  const [newSimType, setNewSimType] = useState<"Trả trước" | "Trả sau">("Trả trước");
  const [selectedFormatRhythmId, setSelectedFormatRhythmId] = useState<string>("");
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [addSimOtp, setAddSimOtp] = useState<string>("");
  const [addSimCooldown, setAddSimCooldown] = useState<number>(0);
  const [addSimError, setAddSimError] = useState<string | null>(null);
  const [addSimOtpError, setAddSimOtpError] = useState<string | null>(null);
  const addSimDialogRef = useRef<HTMLDivElement>(null);
  const [sendingOtp, setSendingOtp] = useState<boolean>(false);
  const [submittingSim, setSubmittingSim] = useState(false);

  // Modal: Tạo phiên đấu giá
  const [selectedSimForAuction, setSelectedSimForAuction] = useState<OwnedSim | null>(null);
  const [isCreateAuctionOpen, setIsCreateAuctionOpen] = useState(false);

  // Modal: Xác thực chính chủ 2 bước
  const [selectedSimForVerify, setSelectedSimForVerify] = useState<OwnedSim | null>(null);

  // Modal: Xem chi tiết SIM
  const [selectedSimForDetail, setSelectedSimForDetail] = useState<OwnedSim | null>(null);

  // Modal: Chỉnh sửa SIM
  const [selectedSimForUpdate, setSelectedSimForUpdate] = useState<OwnedSim | null>(null);

  // Modal: Xóa SIM khỏi kho
  const [selectedSimForDelete, setSelectedSimForDelete] = useState<OwnedSim | null>(null);

  // ─── 1. Load MasterData & Owned SIMs from Database ───────────────────────
  const fetchSimsFromDb = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getMySims({ pageIndex: 1, pageSize: 50 });
      if (res.items && res.items.length > 0) {
        const mapped: OwnedSim[] = res.items.map((item) => ({
          id: item.id,
          simNumber: formatPhoneNumber(item.phoneNumber),
          carrier: item.carrierName || "Viettel",
          carrierLogo: item.carrierLogo,
          carrierCode: item.carrierCode,
          formatRhythmId: item.formatRhythmId,
          formatRhythmName: item.formatRhythmName,
          phonePrefixId: (item as any).phonePrefixId,
          categoryNames: item.categoryNames || [],
          simType: "Trả trước",
          acquiredFrom:
            item.acquisitionTypeName === "AUCTION_TRANSFER" ||
            item.acquisitionType === "AUCTION_TRANSFER" ||
            item.acquisitionType === 1
              ? "PLATFORM_AUCTION"
              : "PERSONAL_IMPORT",
          ownershipStatus:
            item.verificationStatus === 2 || item.verificationStatus === "VERIFIED"
              ? "VERIFIED_OWNER"
              : "UNVERIFIED",
          simStatus: item.simStatus,
          estimatedValue: item.price !== undefined && item.price > 0 ? item.price : 0,
          createdDate: item.createdDate
            ? new Date(item.createdDate).toLocaleDateString("vi-VN")
            : "10/09/2026",
          hasActiveAuction: item.simStatus === "IN_AUCTION" || Boolean(item.activeAuctionId),
          activeAuctionId: item.activeAuctionId,
        }));

        // Tra cứu bổ sung nếu SIM đang ở trạng thái đấu giá mà chưa có activeAuctionId
        const needingAuctionId = mapped.filter((s) => s.hasActiveAuction && !s.activeAuctionId);
        if (needingAuctionId.length > 0) {
          try {
            const auctionsRes = await auctionService.getAuctions({ myAuctions: true, pageSize: 50 });
            if (auctionsRes.items && auctionsRes.items.length > 0) {
              mapped.forEach((sim) => {
                if (sim.hasActiveAuction && !sim.activeAuctionId) {
                  const cleanPhone = sim.simNumber.replace(/\D/g, "");
                  const matched = auctionsRes.items.find(
                    (a) =>
                      a.simNumberId === sim.id ||
                      (a.simPhoneNumber && a.simPhoneNumber.replace(/\D/g, "") === cleanPhone)
                  );
                  if (matched) {
                    sim.activeAuctionId = matched.id;
                  }
                }
              });
            }
          } catch (e) {
            console.warn("Không thể tải fallback myAuctions:", e);
          }
        }

        setOwnedSims(mapped);
      } else {
        setOwnedSims([]);
      }
    } catch (err) {
      console.warn("Lỗi lấy dữ liệu kho SIM hoặc chưa đăng nhập:", err);
      setOwnedSims([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSimsFromDb();

    const handleAppliedFromGlobal = (e: Event) => {
      const detail = (e as CustomEvent<{ simNumberId?: string; phoneNumber?: string; price?: number }>).detail;
      if (!detail || typeof detail.price !== "number") return;
      const cleanPhone = (detail.phoneNumber || "").replace(/\D/g, "");
      const isMatch = (s: OwnedSim) => {
        const matchedId = Boolean(detail.simNumberId && s.id === detail.simNumberId);
        const matchedPhone = Boolean(cleanPhone && s.simNumber.replace(/\D/g, "") === cleanPhone);
        return matchedId || matchedPhone;
      };
      setOwnedSims((prev) =>
        prev.map((s) => (isMatch(s) ? { ...s, estimatedValue: detail.price! } : s))
      );
      setSelectedSimForDetail((prev) =>
        prev && isMatch(prev) ? { ...prev, estimatedValue: detail.price! } : prev
      );
      setSelectedSimForAiValuation((prev) =>
        prev && isMatch(prev) ? { ...prev, estimatedValue: detail.price! } : prev
      );
    };
    window.addEventListener(VALUATION_SIM_APPLIED_EVENT, handleAppliedFromGlobal);
    return () => {
      window.removeEventListener(VALUATION_SIM_APPLIED_EVENT, handleAppliedFromGlobal);
    };
  }, [fetchSimsFromDb]);

  useEffect(() => {

    // Fetch live carriers & prefixes
    Promise.all([getCarriers().catch(() => []), getPrefixes().catch(() => [])])
      .then(([carriersData, prefixesData]) => {
        if (prefixesData && prefixesData.length > 0) {
          setPrefixesList(prefixesData);
        }
        if (carriersData && carriersData.length > 0) {
          const enriched = carriersData.map((c) => ({
            ...c,
            prefixes:
              c.prefixes && c.prefixes.length > 0
                ? c.prefixes
                : prefixesData.filter((p) => p.simCarrierId === c.id),
          }));
          setCarriersList(enriched);
          setSelectedCarrier((prev) => prev ?? enriched[0]);
        }
      })
      .catch(() => {});

    // Fetch format rhythms
    getFormatRhythms()
      .then((data) => {
        if (data && data.length > 0) setFormatRhythmsList(data);
      })
      .catch(() => { });

    // Fetch categories
    getCategories()
      .then((data) => {
        if (data && data.length > 0) setCategoriesList(data);
      })
      .catch(() => { });
  }, [fetchSimsFromDb]);

  // ─── 2. Auto-Detect Carrier from Phone Prefix ───────────────────────────
  const handleSimNumberInput = (val: string) => {
    setNewSimNumber(val);
    if (addSimError) setAddSimError(null);
    const detected = detectCarrierAndPrefix(val, carriersList, prefixesList);
    if (detected) {
      setSelectedCarrier(detected.carrier);
      setIsCarrierAutoDetected(true);
    } else {
      setIsCarrierAutoDetected(false);
    }
  };

  // Modal Thẩm định AI độc lập cho từng số SIM
  const [selectedSimForAiValuation, setSelectedSimForAiValuation] = useState<OwnedSim | null>(null);

  // Đếm ngược thời gian gửi lại mã OTP (Cooldown 60s)
  useEffect(() => {
    if (addSimCooldown <= 0) return;
    const timer = setInterval(() => {
      setAddSimCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [addSimCooldown]);

  const handleOpenAddModal = () => {
    setIsAddModalOpen(true);
    setAddSimStep(1);
    setNewSimNumber("");
    setIsCarrierAutoDetected(false);
    setAddSimOtp("");
    setAddSimCooldown(0);
    setAddSimError(null);
    setAddSimOtpError(null);
  };

  const handleCloseAddModal = () => {
    setIsAddModalOpen(false);
    setAddSimStep(1);
    setIsCarrierAutoDetected(false);
    setAddSimOtp("");
    setAddSimCooldown(0);
    setAddSimError(null);
    setAddSimOtpError(null);
  };

  // ─── 4. Quy trình Thêm SIM + Xác thực OTP trực tiếp ─────────────────────────

  // Bước 1: Gửi mã OTP xác thực qua SMS tới số SIM người dùng
  const handleSendAddSimOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanNumber = normalizeVietnamPhoneInput(newSimNumber);
    if (!cleanNumber || cleanNumber.length !== 10 || !cleanNumber.startsWith("0")) {
      setAddSimError("Số SIM phải có đúng 10 chữ số và bắt đầu bằng 0.");
      return;
    }

    if (!isEkycVerified) {
      addToast({
        type: "warning",
        title: "Chưa xác thực tài khoản",
        message: "Theo quy định viễn thông, bạn cần hoàn tất xác thực danh tính eKYC tài khoản trước khi đối soát SIM.",
      });
      return;
    }

    const carrierToUse = selectedCarrier || carriersList[0];
    if (!carrierToUse) {
      addToast({
        type: "error",
        title: "Chưa chọn nhà mạng",
        message: "Vui lòng chọn nhà mạng cung cấp dịch vụ cho SIM.",
      });
      return;
    }

    setAddSimError(null);
    setAddSimOtpError(null);
    setSendingOtp(true);
    try {
      const res = await sendSimOwnershipOtp(cleanNumber);
      setAddSimCooldown(res.cooldownSeconds || 60);
      setAddSimStep(2);
      addToast({
        type: res.isDemoFallback ? "info" : "success",
        title: res.isDemoFallback ? "Mã OTP dùng cho demo" : "Đã gửi mã OTP qua SMS",
        message: res.message || `Mã OTP đã được gửi tới số SIM ${formatPhoneNumber(cleanNumber)}. Vui lòng kiểm tra tin nhắn.`,
      });
    } catch (err: any) {
      const errorMsg = err.message || "Đã xảy ra lỗi khi gửi mã OTP. Vui lòng kiểm tra lại số điện thoại.";
      const isAlreadyOwned =
        err.status === 409 ||
        errorMsg.toLowerCase().includes("đã được đăng ký") ||
        errorMsg.toLowerCase().includes("thuộc sở hữu");

      if (addSimStep === 1) setAddSimError(errorMsg);
      else setAddSimOtpError(errorMsg);
      addToast({
        type: "error",
        title: isAlreadyOwned ? "Số SIM đã được đăng ký" : "Không thể gửi OTP",
        message: errorMsg,
      });
    } finally {
      setSendingOtp(false);
    }
  };

  // Bước 2: Xác thực mã OTP SMS và đối soát quyền sở hữu với Cổng viễn thông Nhà mạng
  const handleVerifyAndAddSim = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNumber = normalizeVietnamPhoneInput(newSimNumber);
    const cleanOtp = addSimOtp.trim();

    if (!cleanOtp || cleanOtp.length < 4) {
      addToast({
        type: "warning",
        title: "Mã OTP chưa đủ",
        message: "Vui lòng nhập đầy đủ mã xác thực OTP nhận được từ tin nhắn SMS.",
      });
      return;
    }

    const carrierToUse = selectedCarrier || carriersList[0];

    setAddSimOtpError(null);
    setSubmittingSim(true);
    try {
      // 1. Gọi API Backend xác thực OTP và đối soát Cổng viễn thông Nhà mạng
      const verifyRes = await verifySimOwnership(cleanNumber, cleanOtp);

      if (!verifyRes.isSuccess) {
        throw new Error(verifyRes.message || "Xác thực quyền sở hữu SIM không thành công.");
      }

      // 2. Xác định nhịp định dạng và thể loại
      const normalRhythm = formatRhythmsList.find(
        (r) => r.formatRhythmName.toLowerCase().includes("phổ thông") || (r.value && r.value.toUpperCase() === "NORMAL")
      ) || formatRhythmsList[0];

      const normalCategory = categoriesList.find(
        (c) => c.categoryName.toLowerCase().includes("phổ thông") || c.categoryCode === "SIM_THUONG"
      );

      const rhythmIdToUse = selectedFormatRhythmId || normalRhythm?.id;
      const categoryIdsToUse = selectedCategoryIds.length > 0
        ? selectedCategoryIds
        : normalCategory ? [normalCategory.id] : undefined;

      const rhythmNameToUse = selectedFormatRhythmId
        ? (formatRhythmsList.find((r) => r.id === selectedFormatRhythmId)?.formatRhythmName || "Nhịp Phổ thông")
        : (normalRhythm?.formatRhythmName || "Nhịp Phổ thông");

      const categoryNamesToUse = selectedCategoryIds.length > 0
        ? categoriesList.filter((c) => selectedCategoryIds.includes(c.id)).map((c) => c.categoryName)
        : [normalCategory?.categoryName || "SIM Phổ thông"];

      // 3. Chỉ ADMIN/CONSULTANT mới có quyền gọi PUT /api/sims/{id} để cập nhật metadata nhịp/thể loại
      const currentRole = (authService.getUser()?.role || "").toUpperCase();
      if (verifyRes.simNumberId && (currentRole === "ADMIN" || currentRole === "CONSULTANT")) {
        try {
          await updateSim(verifyRes.simNumberId, {
            formatRhythmId: rhythmIdToUse,
            categoryIds: categoryIdsToUse,
          });
        } catch (updateErr: any) {
          console.warn("Lưu nhịp bổ sung:", updateErr.message);
        }
      }

      // 4. Cập nhật state giao diện hiển thị ngay với trạng thái VERIFIED_OWNER
      const newSimItem: OwnedSim = {
        id: verifyRes.simNumberId || `sim-${Date.now()}`,
        simNumber: formatPhoneNumber(cleanNumber),
        carrier: carrierToUse?.carrierName || verifyRes.carrierName || "Viettel",
        carrierLogo: carrierToUse?.logoImg || "",
        carrierCode: carrierToUse?.carrierCode || verifyRes.carrierCode || "",
        formatRhythmId: rhythmIdToUse,
        formatRhythmName: rhythmNameToUse,
        categoryNames: categoryNamesToUse,
        simType: newSimType,
        acquiredFrom: "PERSONAL_IMPORT",
        ownershipStatus: "VERIFIED_OWNER",
        estimatedValue: 0,
        createdDate: new Date().toLocaleDateString("vi-VN"),
      };

      setOwnedSims((prev) => [newSimItem, ...prev.filter((s) => s.simNumber.replace(/\D/g, "") !== cleanNumber)]);
      handleCloseAddModal();
      setNewSimNumber("");
      setSelectedCategoryIds([]);
      setSelectedFormatRhythmId("");

      addToast({
        type: "success",
        title: "Xác thực chính chủ thành công!",
        message: `Số SIM ${formatPhoneNumber(cleanNumber)} đã được đối soát chính chủ thành công với Cổng viễn thông và lưu vào kho SIM của bạn.`,
      });

      // Tải lại danh sách từ Database thật
      await fetchSimsFromDb();
    } catch (err: any) {
      const errorMsg = err.message || "Mã OTP không chính xác hoặc thông tin thuê bao không khớp với CCCD của bạn.";
      setAddSimOtpError(errorMsg);
      const isAlreadyOwned =
        err.status === 409 ||
        errorMsg.toLowerCase().includes("đã được đăng ký") ||
        errorMsg.toLowerCase().includes("thuộc sở hữu");

      addToast({
        type: "error",
        title: isAlreadyOwned ? "Số SIM đã được đăng ký" : "Xác thực SIM thất bại",
        message: errorMsg,
      });
    } finally {
      setSubmittingSim(false);
    }
  };

  // ─── 5. Handle Open Create Auction ───────────────────────────────────────
  const handleOpenCreateAuction = (sim?: OwnedSim) => {
    if (sim && sim.ownershipStatus !== "VERIFIED_OWNER") {
      addToast({
        type: "error",
        title: "Chưa đủ điều kiện mở đấu giá",
        message: "Chỉ SIM đã được xác thực chính chủ mới có thể tạo phiên đấu giá trên sàn.",
      });
      return;
    }
    if (sim) {
      const lifecycle = getOwnedSimLifecycleMeta(sim);
      if (!lifecycle.canCreateAuction) {
        addToast({
          type: "error",
          title: "SIM không ở trạng thái sẵn sàng",
          message: `Số SIM này hiện đang ở trạng thái "${lifecycle.label}", không thể tạo phiên đấu giá mới.`,
        });
        return;
      }
    }
    setSelectedSimForAuction(sim || null);
    setIsCreateAuctionOpen(true);
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* ── 1. Header Toolbar & View Mode Toggle (Compact) ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-[#001743]">
            Kho SIM sở hữu ({ownedSims.length})
          </span>

          {/* Segmented Control Toggle: Dạng bảng vs Thẻ SIM */}
          <div className="inline-flex p-0.5 bg-slate-100 rounded-full border border-slate-200/80 shadow-2xs gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                viewMode === "table"
                  ? "bg-white text-[#001743] shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Dạng bảng"
            >
              <TableIcon size={12} strokeWidth={2} />
              <span>Bảng</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                viewMode === "grid"
                  ? "bg-[#001743] text-white shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
              title="Dạng thẻ"
            >
              <LayoutGrid size={12} strokeWidth={2} />
              <span>Thẻ SIM</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {/* Nút Làm mới */}
          <button
            type="button"
            onClick={fetchSimsFromDb}
            disabled={loading}
            className="px-3 py-1 inline-flex items-center gap-1 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 disabled:opacity-60 rounded-full text-xs font-bold shadow-2xs transition-all cursor-pointer shrink-0 active:scale-95"
            title="Làm mới dữ liệu từ Database"
          >
            <RefreshCw size={11} className={loading ? "animate-spin text-[#001743]" : "text-slate-500"} />
            <span>Làm mới</span>
          </button>

          {/* Nút Thêm SIM cá nhân */}
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="px-3 py-1 inline-flex items-center gap-1 bg-white border border-slate-200 hover:bg-slate-50 text-[#001743] rounded-full text-xs font-bold shadow-2xs hover:border-[#001743] transition-all cursor-pointer active:scale-95 shrink-0"
          >
            <Plus size={13} strokeWidth={2.5} />
            <span>Thêm SIM</span>
          </button>

          {/* Nút Mở phiên đấu giá */}
          <button
            type="button"
            onClick={() => handleOpenCreateAuction()}
            className="px-3.5 py-1 inline-flex items-center gap-1 bg-[#001743] hover:bg-[#0A2558] text-white rounded-full text-xs font-bold shadow-xs transition-all cursor-pointer active:scale-95 shrink-0"
            title="Tạo phiên đấu giá cho số SIM đã xác thực"
          >
            <Gavel size={12} strokeWidth={2.2} />
            <span>Tạo đấu giá</span>
          </button>
        </div>
      </div>

      {/* ── 2. Content: Table View vs Grid Hero View ── */}
      {ownedSims.length === 0 ? (
        <div className="bg-white border border-slate-100/90 rounded-[28px] p-12 text-center shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
          <div className="w-14 h-14 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <Smartphone size={24} />
          </div>
          <h3 className="text-sm font-bold text-[#001743]">Chưa có số SIM nào trong kho</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Bạn chưa có số SIM cá nhân nào được thêm vào kho. Hãy bấm nút "Thêm SIM cá nhân" ở trên để bắt đầu.
          </p>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="mt-4 inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#001743] hover:bg-[#002875] text-white text-xs font-bold rounded-full shadow-md shadow-navy-950/15 transition-all active:scale-95 cursor-pointer"
          >
            <Plus size={14} /> Thêm SIM mới ngay
          </button>
        </div>
      ) : viewMode === "grid" ? (
        /* ════ CHẾ ĐỘ 1: GRID VIEW (HERO CARD HEADER DESIGN) ════ */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fade-up">
          {ownedSims.map((sim) => (
            <OwnedSimHeroCard
              key={sim.id}
              sim={sim}
              onOpenAuction={handleOpenCreateAuction}
              onOpenVerify={(s) => setSelectedSimForVerify(s)}
              onOpenDetail={(s) => setSelectedSimForDetail(s)}
              onOpenUpdate={(s) => setSelectedSimForUpdate(s)}
              onOpenDelete={(s) => setSelectedSimForDelete(s)}
              onOpenAiValuation={(s) => setSelectedSimForAiValuation(s)}
            />
          ))}
        </div>
      ) : (
        /* ════ CHẾ ĐỘ 2: TABLE VIEW (CHUẨN BẢNG FINTECH) ════ */
        <div className="bg-white border border-slate-100/90 rounded-[28px] overflow-hidden shadow-[0_8px_30px_rgb(0,0,0,0.04)] animate-fade-up">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-600 font-bold">
                  <th className="py-3.5 px-5">Số SIM</th>
                  <th className="py-3.5 px-5">Nhà mạng & Gói</th>
                  <th className="py-3.5 px-5">Nguồn gốc</th>
                  <th className="py-3.5 px-5">Xác thực chính chủ</th>
                  <th className="py-3.5 px-5">Định giá ước tính</th>
                  <th className="py-3.5 px-5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ownedSims.map((sim) => {
                  const isOwnerVerified = sim.ownershipStatus === "VERIFIED_OWNER";
                  const lifecycle = getOwnedSimLifecycleMeta(sim);
                  return (
                    <tr key={sim.id} className="hover:bg-slate-50/70 transition-colors h-16">
                      {/* Cột 1: Số SIM */}
                      <td className="py-3.5 px-5">
                        <div className="font-extrabold text-sm text-[#001743] font-mono tabular-nums">
                          {sim.simNumber}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Ngày thêm: {sim.createdDate}</div>
                      </td>

                      {/* Cột 2: Nhà mạng với Logo Vuông */}
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <CarrierSquareLogo name={sim.carrier} logo={sim.carrierLogo} size={28} />
                          <div>
                            <div className="font-bold text-xs text-[#001743]">{sim.carrier}</div>
                            <div className="text-[11px] text-slate-500">{sim.simType}</div>
                          </div>
                        </div>
                      </td>

                      {/* Cột 3: Nguồn gốc */}
                      <td className="py-3.5 px-5">
                        {sim.acquiredFrom === "PLATFORM_AUCTION" ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            Trúng đấu giá sàn
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-slate-100 text-slate-600">
                            Tự thêm cá nhân
                          </span>
                        )}
                      </td>

                      {/* Cột 4: Xác thực chính chủ */}
                      <td className="py-3.5 px-5">
                        {isOwnerVerified ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Check size={12} strokeWidth={2.5} /> Đã xác thực chính chủ
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <Clock size={12} /> Chưa xác thực chính chủ
                          </span>
                        )}
                      </td>

                      {/* Cột 5: Định giá ước tính */}
                      <td className="py-3.5 px-5">
                        <div className="font-bold text-[#001743] font-mono tabular-nums text-xs">
                          {sim.estimatedValue > 0 ? (
                            `${sim.estimatedValue.toLocaleString("vi-VN")} ₫`
                          ) : (
                            <span className="text-slate-400 font-normal italic">Chưa định giá</span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={!lifecycle.canMutate}
                          onClick={() => lifecycle.canMutate && setSelectedSimForAiValuation(sim)}
                          className={`inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
                            lifecycle.canMutate
                              ? "text-violet-700 bg-violet-50 hover:bg-violet-100 border-violet-200 cursor-pointer"
                              : "text-slate-400 bg-slate-100 border-slate-200 cursor-not-allowed"
                          }`}
                          title={
                            lifecycle.canMutate
                              ? "Thẩm định giá với AI"
                              : `Không thể áp giá khi SIM đang ${lifecycle.label.toLowerCase()}`
                          }
                        >
                          <Sparkles size={10} className={lifecycle.canMutate ? "text-violet-600" : "text-slate-400"} />
                          <span>Thẩm định AI</span>
                        </button>
                      </td>

                      {/* Cột 6: Thao tác */}
                      <td className="py-3.5 px-5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={!lifecycle.canMutate}
                            onClick={() => lifecycle.canMutate && setSelectedSimForAiValuation(sim)}
                            className={`p-1.5 rounded-full border transition-colors ${
                              lifecycle.canMutate
                                ? "border-violet-200 hover:bg-violet-50 text-violet-600 cursor-pointer"
                                : "border-slate-200 text-slate-300 cursor-not-allowed"
                            }`}
                            title={lifecycle.canMutate ? "Thẩm định giá với AI" : `Không thể áp giá khi SIM đang ${lifecycle.label.toLowerCase()}`}
                          >
                            <Sparkles size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedSimForDetail(sim)}
                            className="p-1.5 rounded-full border border-slate-200 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                            title="Xem chi tiết SIM"
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={!lifecycle.canMutate}
                            onClick={() => lifecycle.canMutate && setSelectedSimForUpdate(sim)}
                            className={`p-1.5 rounded-full border transition-colors ${
                              lifecycle.canMutate
                                ? "border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                                : "border-slate-200 text-slate-300 cursor-not-allowed"
                            }`}
                            title={lifecycle.canMutate ? "Chỉnh sửa thông tin SIM" : `Không thể sửa khi SIM đang ${lifecycle.label.toLowerCase()}`}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={!lifecycle.canMutate}
                            onClick={() => lifecycle.canMutate && setSelectedSimForDelete(sim)}
                            className={`p-1.5 rounded-full border transition-colors ${
                              lifecycle.canMutate
                                ? "border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                                : "border-slate-200 text-slate-300 cursor-not-allowed"
                            }`}
                            title={lifecycle.canMutate ? "Xóa SIM" : `Không thể xóa khi SIM đang ${lifecycle.label.toLowerCase()}`}
                          >
                            <Trash2 size={13} />
                          </button>

                          {sim.hasActiveAuction ? (
                            <Link
                              href={
                                sim.activeAuctionId
                                  ? `/auctions/${sim.activeAuctionId}`
                                  : `/auctions?keyword=${sim.simNumber.replace(/\D/g, "")}`
                              }
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-bold border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors"
                            >
                              <span>Đang đấu giá</span>
                              <ArrowRight size={12} />
                            </Link>
                          ) : !lifecycle.canCreateAuction ? (
                            <span
                              className={`inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold border ${lifecycle.badgeCls}`}
                            >
                              {lifecycle.label}
                            </span>
                          ) : isOwnerVerified ? (
                            <button
                              type="button"
                              onClick={() => handleOpenCreateAuction(sim)}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#001743] hover:bg-[#002875] text-white shadow-xs transition-colors cursor-pointer"
                            >
                              <Gavel size={12} />
                              <span>Mở đấu giá</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSelectedSimForVerify(sim)}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer"
                              title="Xác thực chính chủ với Cổng viễn thông Nhà mạng"
                            >
                              <ShieldCheck size={12} />
                              <span>Xác thực ngay</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isAddModalOpen && (
        <div
          className={addModalStyles.overlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !sendingOtp && !submittingSim) {
              handleCloseAddModal();
            }
          }}
        >
          <div
            ref={addSimDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-sim-title"
            className={addModalStyles.dialog}
          >
            <header className={addModalStyles.header}>
              <div>
                <div className={addModalStyles.kicker}>Kho SIM cá nhân</div>
                <h3 id="add-sim-title" className={addModalStyles.title}>
                  Thêm SIM sở hữu
                </h3>
                <div className={addModalStyles.stepStrip}>
                  <span
                    className={`${addModalStyles.stepItem} ${
                      addSimStep === 1
                        ? addModalStyles.stepItemActive
                        : addModalStyles.stepItemDone
                    }`}
                  >
                    <span className={addModalStyles.stepBadge}>
                      {addSimStep > 1 ? <Check size={12} /> : "1"}
                    </span>
                    Thông tin SIM
                  </span>
                  <span className={addModalStyles.stepSep} />
                  <span
                    className={`${addModalStyles.stepItem} ${
                      addSimStep === 2 ? addModalStyles.stepItemActive : ""
                    }`}
                  >
                    <span className={addModalStyles.stepBadge}>2</span>
                    Xác thực OTP
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={handleCloseAddModal}
                className={addModalStyles.closeBtn}
              >
                <X size={18} />
              </button>
            </header>

            <form
              onSubmit={addSimStep === 1 ? handleSendAddSimOtp : handleVerifyAndAddSim}
              className={addModalStyles.form}
            >
              <div className={addModalStyles.body}>
                {addSimStep === 1 ? (
                  <>
                    {!isEkycVerified && (
                      <div className={addModalStyles.calloutWarn}>
                        <span>Hoàn tất xác thực eKYC trước khi thêm SIM vào kho.</span>
                        <button
                          type="button"
                          className={addModalStyles.calloutLink}
                          onClick={() => {
                            handleCloseAddModal();
                            onNavigateToEkyc();
                          }}
                        >
                          Đi đến eKYC
                        </button>
                      </div>
                    )}

                    <div className={addModalStyles.field}>
                      <label htmlFor="add-sim-number" className={addModalStyles.label}>
                        Số điện thoại SIM <span className={addModalStyles.req}>*</span>
                      </label>
                      <div
                        className={`${addModalStyles.phoneBox} ${
                          addSimError ? addModalStyles.phoneBoxError : ""
                        }`}
                      >
                        <input
                          id="add-sim-number"
                          type="tel"
                          placeholder="Ví dụ: 0912 345 678"
                          required
                          value={newSimNumber}
                          onChange={(e) => handleSimNumberInput(e.target.value)}
                          aria-invalid={Boolean(addSimError)}
                          aria-describedby={addSimError ? "add-sim-number-error" : undefined}
                          className={addModalStyles.phoneInput}
                        />
                        {isCarrierAutoDetected && selectedCarrier && (
                          <span className={addModalStyles.carrierPill}>
                            <span
                              className={addModalStyles.carrierBar}
                              style={{ backgroundColor: getCarrierColor(selectedCarrier.carrierName) }}
                            />
                            {selectedCarrier.carrierName}
                          </span>
                        )}
                      </div>
                      {addSimError && (
                        <p id="add-sim-number-error" role="alert" className={addModalStyles.errorText}>
                          {addSimError}
                        </p>
                      )}
                    </div>

                    <div className={addModalStyles.grid2}>
                      <div className={addModalStyles.field}>
                        <label htmlFor="add-sim-carrier" className={addModalStyles.label}>
                          Nhà mạng <span className={addModalStyles.req}>*</span>
                        </label>
                        <select
                          id="add-sim-carrier"
                          aria-required="true"
                          value={(selectedCarrier || carriersList[0])?.id || ""}
                          onChange={(e) => {
                            const carrier = carriersList.find((item) => item.id === e.target.value);
                            if (carrier) {
                              setSelectedCarrier(carrier);
                              setIsCarrierAutoDetected(false);
                            }
                          }}
                          className={`${addModalStyles.selectBox} ${
                            isCarrierAutoDetected ? addModalStyles.selectBoxMatched : ""
                          }`}
                        >
                          {carriersList.map((carrier) => (
                            <option key={carrier.id} value={carrier.id}>
                              {carrier.carrierName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className={addModalStyles.field}>
                        <span className={addModalStyles.label}>Loại thuê bao</span>
                        <div className={addModalStyles.typeToggle} role="group" aria-label="Loại thuê bao">
                          <button
                            type="button"
                            onClick={() => setNewSimType("Trả trước")}
                            className={`${addModalStyles.typeToggleBtn} ${
                              newSimType === "Trả trước" ? addModalStyles.typeToggleBtnActive : ""
                            }`}
                          >
                            Trả trước
                          </button>
                          <button
                            type="button"
                            onClick={() => setNewSimType("Trả sau")}
                            className={`${addModalStyles.typeToggleBtn} ${
                              newSimType === "Trả sau" ? addModalStyles.typeToggleBtnActive : ""
                            }`}
                          >
                            Trả sau
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className={addModalStyles.simSummary}>
                      <div>
                        <div className={addModalStyles.simSummaryPhone}>
                          {formatPhoneNumber(normalizeVietnamPhoneInput(newSimNumber))}
                        </div>
                        <div className={addModalStyles.simSummaryMeta}>
                          {(selectedCarrier || carriersList[0])?.carrierName} · {newSimType}
                        </div>
                      </div>
                      <span className={addModalStyles.carrierPill}>
                        <span
                          className={addModalStyles.carrierBar}
                          style={{
                            backgroundColor: getCarrierColor(
                              (selectedCarrier || carriersList[0])?.carrierName || ""
                            ),
                          }}
                        />
                        Đang chờ OTP
                      </span>
                    </div>

                    <div className={addModalStyles.field}>
                      <label htmlFor="add-sim-otp" className={addModalStyles.label}>
                        Mã xác thực OTP 6 chữ số <span className={addModalStyles.req}>*</span>
                      </label>
                      <input
                        id="add-sim-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={addSimOtp}
                        autoFocus
                        placeholder="• • • • • •"
                        onChange={(e) => {
                          setAddSimOtp(e.target.value.replace(/\D/g, ""));
                          setAddSimOtpError(null);
                        }}
                        aria-invalid={Boolean(addSimOtpError)}
                        aria-describedby={addSimOtpError ? "add-sim-otp-error" : undefined}
                        className={`${addModalStyles.otpInput} ${
                          addSimOtpError ? addModalStyles.otpInputError : ""
                        }`}
                      />
                      {addSimOtpError && (
                        <p id="add-sim-otp-error" role="alert" className={addModalStyles.errorText}>
                          {addSimOtpError}
                        </p>
                      )}
                      <div className={addModalStyles.fieldHead} style={{ marginTop: 2 }}>
                        <span className={addModalStyles.helpText}>
                          Mã xác thực đã gửi về số điện thoại bạn đăng ký.
                        </span>
                        {addSimCooldown > 0 ? (
                          <span className={addModalStyles.helpText}>
                            Gửi lại sau {addSimCooldown}s
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSendAddSimOtp()}
                            disabled={sendingOtp || submittingSim}
                            className={addModalStyles.resendBtn}
                          >
                            {sendingOtp ? "Đang gửi mã…" : "Gửi lại mã OTP"}
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <footer className={addModalStyles.footer}>
                <button
                  type="button"
                  disabled={sendingOtp || submittingSim}
                  onClick={() => {
                    if (addSimStep === 1) {
                      handleCloseAddModal();
                    } else {
                      setAddSimOtpError(null);
                      setAddSimStep(1);
                    }
                  }}
                  className={addModalStyles.btnGhost}
                >
                  {addSimStep === 1 ? "Hủy" : "Quay lại"}
                </button>
                <button
                  type="submit"
                  disabled={
                    addSimStep === 1
                      ? sendingOtp || !isEkycVerified || !newSimNumber.trim()
                      : submittingSim || addSimOtp.length < 4
                  }
                  className={addModalStyles.btnPrimary}
                >
                  {addSimStep === 1
                    ? sendingOtp
                      ? "Đang gửi mã…"
                      : "Gửi mã OTP"
                    : submittingSim
                      ? "Đang xác thực…"
                      : "Xác thực SIM"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* ── 4. Modal: Tạo phiên đấu giá (Wizard Modal 4 bước) ── */}
      {(isCreateAuctionOpen || selectedSimForAuction) && (
        <CreateAuctionWizardModal
          sim={selectedSimForAuction}
          isEkycVerified={isEkycVerified}
          onClose={() => {
            setIsCreateAuctionOpen(false);
            setSelectedSimForAuction(null);
          }}
          onSuccess={() => {
            setIsCreateAuctionOpen(false);
            setSelectedSimForAuction(null);
            fetchSimsFromDb();
          }}
          onNavigateToEkyc={onNavigateToEkyc}
          onNavigateToVerifySim={(s) => {
            setIsCreateAuctionOpen(false);
            setSelectedSimForAuction(null);
            if (s) setSelectedSimForVerify(s);
          }}
          addToast={addToast}
        />
      )}

      {/* ── 5. Modal: Xác thực quyền sở hữu SIM (2 bước: SMS OTP + Cổng Viễn thông) ── */}
      {selectedSimForVerify && (
        <VerifySimOwnershipModal
          sim={selectedSimForVerify}
          isEkycVerified={isEkycVerified}
          onClose={() => setSelectedSimForVerify(null)}
          onSuccess={() => {
            setSelectedSimForVerify(null);
            fetchSimsFromDb();
          }}
          onNavigateToEkyc={onNavigateToEkyc}
          onOpenCreateAuction={(s: OwnedSim) => {
            setSelectedSimForVerify(null);
            handleOpenCreateAuction(s);
          }}
          addToast={addToast}
        />
      )}

      {/* ── 6. Modal: Xem chi tiết số SIM ── */}
      {selectedSimForDetail && (
        <SimDetailModal
          sim={selectedSimForDetail}
          onClose={() => setSelectedSimForDetail(null)}
          onOpenCreateAuction={(s: OwnedSim) => {
            setSelectedSimForDetail(null);
            handleOpenCreateAuction(s);
          }}
          onOpenVerify={(s: OwnedSim) => {
            setSelectedSimForDetail(null);
            setSelectedSimForVerify(s);
          }}
          onOpenUpdate={(s: OwnedSim) => {
            setSelectedSimForDetail(null);
            setSelectedSimForUpdate(s);
          }}
          onOpenDelete={(s: OwnedSim) => {
            setSelectedSimForDetail(null);
            setSelectedSimForDelete(s);
          }}
          onSimUpdated={(updatedSim: OwnedSim) => {
            setOwnedSims((prev) =>
              prev.map((item) => (item.id === updatedSim.id ? updatedSim : item))
            );
            setSelectedSimForDetail(updatedSim);
          }}
          addToast={addToast}
        />
      )}

      {/* ── 7. Modal: Chỉnh sửa thông tin SIM ── */}
      {selectedSimForUpdate && (
        <UpdateOwnedSimModal
          sim={selectedSimForUpdate}
          formatRhythmsList={formatRhythmsList}
          categoriesList={categoriesList}
          onClose={() => setSelectedSimForUpdate(null)}
          onSuccess={() => {
            setSelectedSimForUpdate(null);
            fetchSimsFromDb();
          }}
          addToast={addToast}
        />
      )}

      {/* ── 8. Modal: Xác nhận xóa SIM ── */}
      {selectedSimForDelete && (
        <DeleteSimConfirmModal
          sim={selectedSimForDelete}
          onClose={() => setSelectedSimForDelete(null)}
          onSuccess={() => {
            setSelectedSimForDelete(null);
            fetchSimsFromDb();
          }}
          addToast={addToast}
        />
      )}

      {/* ── 9. Modal: Thẩm định AI chuyên sâu độc lập cho từng số SIM ── */}
      {selectedSimForAiValuation && (
        <AiValuationModal
          sim={selectedSimForAiValuation}
          onClose={() => setSelectedSimForAiValuation(null)}
          onSimUpdated={(updatedSim) => {
            setOwnedSims((prev) =>
              prev.map((item) => (item.id === updatedSim.id ? updatedSim : item))
            );
            if (selectedSimForDetail && selectedSimForDetail.id === updatedSim.id) {
              setSelectedSimForDetail(updatedSim);
            }
          }}
          addToast={addToast}
        />
      )}
    </div>
  );
}
