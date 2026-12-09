"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, Check, ChevronDown, Plus, Search, X } from "lucide-react";
import {
  auctionAlertService,
  type AuctionAlertInput,
  type AuctionAlertPreference,
} from "@/services/auctionAlertService";
import { authService } from "@/services/authService";
import { getCarriers, type SimCarrierDto } from "@/services/carrierService";
import { getCategories, type SimCategoryDto } from "@/services/categoryService";
import styles from "./AuctionAlertManager.module.css";

const MAX_PREFERENCES = 10;
const MAX_PRICE_VALUE = 999_999_999_999_999;

const AUCTION_TYPE_OPTIONS: Array<{ value: number | null; label: string; sub?: string }> = [
  { value: null, label: "Mọi kiểu", sub: "Tất cả phiên" },
  { value: 0, label: "Kiểu Anh", sub: "Tăng dần" },
  { value: 1, label: "Kiểu Hà Lan", sub: "Giảm dần" },
];

const BUDGET_PRESETS: Array<{ label: string; min: number | null; max: number | null }> = [
  { label: "Dưới 10 triệu", min: null, max: 10_000_000 },
  { label: "10 – 20 triệu", min: 10_000_000, max: 20_000_000 },
  { label: "20 – 50 triệu", min: 20_000_000, max: 50_000_000 },
  { label: "Trên 50 triệu", min: 50_000_000, max: null },
];

type FormState = {
  name: string;
  carrierId: string | null;
  categoryId: string | null;
  auctionType: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  isEnabled: boolean;
};

type FieldErrors = {
  name: string;
  price: string;
  criteria: string;
};

const EMPTY_ERRORS: FieldErrors = { name: "", price: "", criteria: "" };

const SHORT_CARRIER_PATTERNS: Array<[RegExp, string]> = [
  [/viettel/i, "Viettel"],
  [/mobifone|mobi\s*fone/i, "MobiFone"],
  [/vinaphone|vina\s*phone/i, "VinaPhone"],
  [/vietnamobile/i, "Vietnamobile"],
  [/itelecom|i-?telecom|indochina|đông dương|dong duong|\bitel\b/i, "iTelecom"],
  [/wintel|reddi/i, "Wintel"],
  [/gmobile|gtel/i, "Gmobile"],
  [/vnsky/i, "VNSKY"],
  [/\blocal\b/i, "Local"],
];

function getShortCarrierLabel(carrier: Pick<SimCarrierDto, "carrierName" | "carrierCode">): string {
  const combined = `${carrier.carrierName || ""} ${carrier.carrierCode || ""}`.trim();
  for (const [pattern, label] of SHORT_CARRIER_PATTERNS) {
    if (pattern.test(combined)) return label;
  }
  const cleaned = (carrier.carrierName || "")
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s*[-–—].*$/, "")
    .replace(/^(nhà mạng|mạng|viễn thông|tập đoàn|tổng công ty|công ty\s*(cp|cổ phần|tnhh)?)\s+/i, "")
    .trim();
  return cleaned || carrier.carrierName;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim();
}

function formatVnd(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "";
  return Math.trunc(value).toLocaleString("vi-VN");
}

function formatShortVnd(value: number): string {
  if (value >= 1_000_000_000) {
    const billions = value / 1_000_000_000;
    return `${(value % 1_000_000_000 === 0 ? billions.toFixed(0) : billions.toFixed(1)).replace(".", ",")} tỷ`;
  }
  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${(value % 1_000_000 === 0 ? millions.toFixed(0) : millions.toFixed(1)).replace(".", ",")} triệu`;
  }
  return `${formatVnd(value)} đ`;
}

function formatPriceRange(min?: number | null, max?: number | null): string {
  const hasMin = typeof min === "number" && min > 0;
  const hasMax = typeof max === "number" && max > 0;
  if (hasMin && hasMax) return `${formatShortVnd(min)} – ${formatShortVnd(max)}`;
  if (hasMin) return `Từ ${formatShortVnd(min)}`;
  if (hasMax) return `Dưới ${formatShortVnd(max)}`;
  return "";
}

function formatLastSent(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function hasAnyCriterion(f: Pick<FormState, "carrierId" | "categoryId" | "auctionType" | "minPrice" | "maxPrice">): boolean {
  return Boolean(
    f.carrierId ||
      f.categoryId ||
      f.auctionType !== null ||
      (typeof f.minPrice === "number" && f.minPrice > 0) ||
      (typeof f.maxPrice === "number" && f.maxPrice > 0)
  );
}

function buildSuggestedName(
  form: FormState,
  carriers: SimCarrierDto[],
  categories: SimCategoryDto[]
): string {
  const parts: string[] = [];
  const carrier = carriers.find((c) => c.id === form.carrierId);
  const category = categories.find((g) => g.id === form.categoryId);
  if (carrier) parts.push(getShortCarrierLabel(carrier));
  if (category) parts.push(category.categoryName);
  if (form.auctionType === 0) parts.push("Kiểu Anh");
  if (form.auctionType === 1) parts.push("Kiểu Hà Lan");
  const range = formatPriceRange(form.minPrice, form.maxPrice);
  if (range) parts.push(range);
  return parts.length > 0 ? parts.join(" ").slice(0, 100) : "SIM phù hợp với tôi";
}

function createFormFromInitial(initial?: Partial<AuctionAlertInput>): FormState {
  const minPrice = typeof initial?.minPrice === "number" && initial.minPrice >= 0 ? Math.trunc(initial.minPrice) : null;
  const maxPrice = typeof initial?.maxPrice === "number" && initial.maxPrice > 0 ? Math.trunc(initial.maxPrice) : null;
  return {
    name: initial?.name?.trim() || "SIM phù hợp với tôi",
    carrierId: initial?.carrierId ?? null,
    categoryId: initial?.categoryId ?? null,
    auctionType: initial?.auctionType === 0 || initial?.auctionType === 1 ? initial.auctionType : null,
    minPrice,
    maxPrice,
    isEnabled: initial?.isEnabled ?? true,
  };
}

export default function AuctionAlertManager({
  initial,
  label = "Nhận thông báo phiên phù hợp",
}: {
  initial?: Partial<AuctionAlertInput>;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [items, setItems] = useState<AuctionAlertPreference[]>([]);
  const [carriers, setCarriers] = useState<SimCarrierDto[]>([]);
  const [categories, setCategories] = useState<SimCategoryDto[]>([]);
  const [editing, setEditing] = useState<AuctionAlertPreference | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [railFilter, setRailFilter] = useState<"all" | "active">("all");
  const [mobileTab, setMobileTab] = useState<"form" | "list">("form");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryQuery, setCategoryQuery] = useState("");

  const [form, setForm] = useState<FormState>(() => createFormFromInitial(initial));
  const [nameTouched, setNameTouched] = useState(false);
  const [inheritedNotice, setInheritedNotice] = useState(false);

  const [loadingData, setLoadingData] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const [apiError, setApiError] = useState("");
  const [notice, setNotice] = useState("");
  const [liveStatus, setLiveStatus] = useState("");
  const [errors, setErrors] = useState<FieldErrors>(EMPTY_ERRORS);
  const [showErrorSummary, setShowErrorSummary] = useState(false);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const errorSummaryRef = useRef<HTMLDivElement | null>(null);
  const categoryBoxRef = useRef<HTMLDivElement | null>(null);
  const categorySearchRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  const activeCount = useMemo(() => items.filter((item) => item.isEnabled).length, [items]);
  const visibleItems = useMemo(
    () => (railFilter === "active" ? items.filter((item) => item.isEnabled) : items),
    [items, railFilter]
  );

  const announce = useCallback((message: string) => {
    setLiveStatus("");
    window.requestAnimationFrame(() => setLiveStatus(message));
  }, []);

  // Tải nhẹ số nhu cầu đang bật cho badge trên nút khi người dùng đã đăng nhập
  useEffect(() => {
    let active = true;
    const isAuth = authService.isAuthenticated();
    setAuthenticated(isAuth);
    if (!isAuth) return;

    auctionAlertService
      .list()
      .then((saved) => {
        if (active) setItems(saved);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  // Khóa cuộn nền & đóng bằng phím Escape + trả focus về nút kích hoạt
  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (categoryOpen) {
          setCategoryOpen(false);
          setCategoryQuery("");
        } else {
          setOpen(false);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, categoryOpen]);

  // Đóng dropdown danh mục khi bấm ra ngoài và tự động focus ô tìm kiếm khi mở
  useEffect(() => {
    if (!categoryOpen) return;
    window.requestAnimationFrame(() => categorySearchRef.current?.focus());

    const handleMouseDown = (event: MouseEvent) => {
      if (
        categoryBoxRef.current &&
        !categoryBoxRef.current.contains(event.target as Node)
      ) {
        setCategoryOpen(false);
        setCategoryQuery("");
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [categoryOpen]);

  const loadModalData = useCallback(async (seedFromInitial: boolean) => {
    const isAuth = authService.isAuthenticated();
    setAuthenticated(isAuth);
    setApiError("");
    setNotice("");
    setErrors(EMPTY_ERRORS);
    setShowErrorSummary(false);
    setDeletingId(null);

    if (!isAuth) {
      setReady(true);
      setLoadingData(false);
      return;
    }

    const baseForm = seedFromInitial
      ? createFormFromInitial(initial)
      : {
          name: "SIM phù hợp với tôi",
          carrierId: null,
          categoryId: null,
          auctionType: null,
          minPrice: null,
          maxPrice: null,
          isEnabled: true,
        };

    if (seedFromInitial) {
      setEditing(null);
      setForm(baseForm);
      setNameTouched(false);
      setInheritedNotice(hasAnyCriterion(baseForm));
      setMobileTab("form");
    }

    setLoadingData(true);
    setReady(false);

    try {
      const [saved, carrierList, categoryList] = await Promise.all([
        auctionAlertService.list(),
        getCarriers(),
        getCategories(),
      ]);
      setItems(saved);
      setCarriers(carrierList);
      setCategories(categoryList);

      if (seedFromInitial && hasAnyCriterion(baseForm)) {
        const autoName = buildSuggestedName(baseForm, carrierList, categoryList);
        setForm((prev) => ({ ...prev, name: autoName }));
      }
      setReady(true);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Không tải được danh sách nhu cầu. Vui lòng thử tải lại."
      );
    } finally {
      setLoadingData(false);
    }
  }, [initial]);

  const openModal = () => {
    setOpen(true);
    void loadModalData(true);
  };

  const refreshItems = async () => {
    const saved = await auctionAlertService.list();
    setItems(saved);
  };

  const updateFormCriteria = (updater: (prev: FormState) => FormState) => {
    setForm((prev) => {
      const next = updater(prev);
      if (!nameTouched && !editing) {
        return { ...next, name: buildSuggestedName(next, carriers, categories) };
      }
      return next;
    });
    setInheritedNotice(false);
    setErrors((prev) => ({ ...prev, criteria: "" }));
  };

  const validate = (target: "name" | "price" | "all", snapshot: FormState = form): boolean => {
    const nextErrors: FieldErrors = { ...errors };

    if (target === "name" || target === "all") {
      const trimmed = snapshot.name.trim();
      nextErrors.name = !trimmed
        ? "Nhập tên gợi nhớ cho nhu cầu (từ 1 đến 100 ký tự)."
        : trimmed.length > 100
          ? "Tên gợi nhớ không vượt quá 100 ký tự."
          : "";
    }

    if (target === "price" || target === "all") {
      if (snapshot.maxPrice !== null && snapshot.maxPrice <= 0) {
        nextErrors.price = "Giá khởi điểm tối đa phải lớn hơn 0 VND.";
      } else if (
        snapshot.minPrice !== null &&
        snapshot.maxPrice !== null &&
        snapshot.minPrice > snapshot.maxPrice
      ) {
        nextErrors.price = "Giá tối đa không được nhỏ hơn giá tối thiểu.";
      } else {
        nextErrors.price = "";
      }
    }

    if (target === "all") {
      nextErrors.criteria = hasAnyCriterion(snapshot)
        ? ""
        : "Chọn ít nhất một tiêu chí (nhà mạng, danh mục, kiểu đấu giá hoặc khoảng giá).";
    }

    setErrors(nextErrors);
    return !nextErrors.name && !nextErrors.price && !nextErrors.criteria;
  };

  const handlePriceInput = (kind: "min" | "max", raw: string) => {
    const digits = raw.replace(/[^\d]/g, "");
    let parsed: number | null = digits ? Number.parseInt(digits, 10) : null;
    if (parsed !== null && (!Number.isFinite(parsed) || parsed > MAX_PRICE_VALUE)) {
      parsed = MAX_PRICE_VALUE;
    }

    const nextSnapshot: FormState = {
      ...form,
      minPrice: kind === "min" ? parsed : form.minPrice,
      maxPrice: kind === "max" ? parsed : form.maxPrice,
    };

    updateFormCriteria(() => nextSnapshot);
    if (errors.price) {
      validate("price", nextSnapshot);
    }
  };

  const handleResetToCreate = () => {
    setEditing(null);
    setDeletingId(null);
    setCategoryOpen(false);
    setCategoryQuery("");
    setInheritedNotice(false);
    setApiError("");
    setNotice("");
    setErrors(EMPTY_ERRORS);
    setShowErrorSummary(false);
    setNameTouched(false);
    setForm({
      name: "SIM phù hợp với tôi",
      carrierId: null,
      categoryId: null,
      auctionType: null,
      minPrice: null,
      maxPrice: null,
      isEnabled: true,
    });
    setMobileTab("form");
  };

  const handleStartEdit = (pref: AuctionAlertPreference) => {
    setEditing(pref);
    setDeletingId(null);
    setCategoryOpen(false);
    setCategoryQuery("");
    setInheritedNotice(false);
    setApiError("");
    setNotice("");
    setErrors(EMPTY_ERRORS);
    setShowErrorSummary(false);
    setNameTouched(true);
    setForm({
      name: pref.name,
      carrierId: pref.carrierId ?? null,
      categoryId: pref.categoryId ?? null,
      auctionType: pref.auctionType === 0 || pref.auctionType === 1 ? pref.auctionType : null,
      minPrice: typeof pref.minPrice === "number" ? Math.trunc(pref.minPrice) : null,
      maxPrice: typeof pref.maxPrice === "number" ? Math.trunc(pref.maxPrice) : null,
      isEnabled: pref.isEnabled,
    });
    setMobileTab("form");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setApiError("");
    setNotice("");

    const valid = validate("all", form);
    if (!valid) {
      setShowErrorSummary(true);
      window.requestAnimationFrame(() => errorSummaryRef.current?.focus());
      return;
    }

    if (!editing && items.length >= MAX_PREFERENCES) {
      setApiError(`Chỉ lưu tối đa ${MAX_PREFERENCES} nhu cầu. Hãy sửa hoặc xóa nhu cầu cũ.`);
      return;
    }

    setShowErrorSummary(false);
    setSubmitting(true);

    try {
      const payload: AuctionAlertInput = {
        name: form.name.trim(),
        isEnabled: form.isEnabled,
        carrierId: form.carrierId,
        categoryId: form.categoryId,
        auctionType: form.auctionType,
        minPrice: form.minPrice,
        maxPrice: form.maxPrice,
        expectedVersion: editing?.version,
      };

      const savedName = payload.name;
      const wasEditing = Boolean(editing);

      await auctionAlertService.save(payload, editing?.id);
      await refreshItems();

      setEditing(null);
      setInheritedNotice(false);
      setNameTouched(false);
      setErrors(EMPTY_ERRORS);
      setForm({
        name: "SIM phù hợp với tôi",
        carrierId: null,
        categoryId: null,
        auctionType: null,
        minPrice: null,
        maxPrice: null,
        isEnabled: true,
      });

      const successMsg = wasEditing
        ? `Đã lưu thay đổi cho “${savedName}”.`
        : `Đã lưu nhu cầu “${savedName}”. Bạn có thể bật/tắt bất cứ lúc nào ở cột bên trái.`;
      setNotice(successMsg);
      announce(successMsg);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Thao tác thất bại. Vui lòng tải lại nếu nhu cầu đã thay đổi."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleItem = async (pref: AuctionAlertPreference) => {
    setMutatingId(pref.id);
    setApiError("");
    setNotice("");
    try {
      await auctionAlertService.save(
        {
          name: pref.name,
          isEnabled: !pref.isEnabled,
          auctionType: pref.auctionType ?? null,
          carrierId: pref.carrierId ?? null,
          categoryId: pref.categoryId ?? null,
          minPrice: pref.minPrice ?? null,
          maxPrice: pref.maxPrice ?? null,
          expectedVersion: pref.version,
        },
        pref.id
      );
      await refreshItems();
      announce(
        `${!pref.isEnabled ? "Đã bật" : "Đã tắt"} gợi ý cho ${pref.name}.`
      );
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Không cập nhật được trạng thái. Vui lòng tải lại."
      );
    } finally {
      setMutatingId(null);
    }
  };

  const handleConfirmDelete = async (pref: AuctionAlertPreference) => {
    setMutatingId(pref.id);
    setApiError("");
    setNotice("");
    try {
      await auctionAlertService.remove(pref);
      await refreshItems();
      setDeletingId(null);
      if (editing?.id === pref.id) {
        handleResetToCreate();
      }
      announce(`Đã xóa nhu cầu ${pref.name}.`);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Không xóa được nhu cầu. Vui lòng tải lại."
      );
    } finally {
      setMutatingId(null);
    }
  };

  const carrierMap = useMemo(
    () => new Map(carriers.map((c) => [c.id, getShortCarrierLabel(c)])),
    [carriers]
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((g) => [g.id, g.categoryName])),
    [categories]
  );

  const filteredCategories = useMemo(() => {
    const q = normalizeSearchText(categoryQuery);
    if (!q) return categories;
    return categories.filter((g) =>
      normalizeSearchText(`${g.categoryName} ${g.categoryCode || ""}`).includes(q)
    );
  }, [categories, categoryQuery]);

  const summaryParts = useMemo(() => {
    const parts: Array<{ prefix: string; strong: string }> = [];
    if (form.carrierId && carrierMap.has(form.carrierId)) {
      parts.push({ prefix: "nhà mạng ", strong: carrierMap.get(form.carrierId)! });
    }
    if (form.categoryId && categoryMap.has(form.categoryId)) {
      parts.push({ prefix: "danh mục ", strong: categoryMap.get(form.categoryId)! });
    }
    if (form.auctionType === 0) {
      parts.push({ prefix: "", strong: "đấu giá kiểu Anh" });
    } else if (form.auctionType === 1) {
      parts.push({ prefix: "", strong: "đấu giá kiểu Hà Lan" });
    }
    const range = formatPriceRange(form.minPrice, form.maxPrice);
    if (range) {
      parts.push({ prefix: "giá khởi điểm ", strong: range });
    }
    return parts;
  }, [form, carrierMap, categoryMap]);

  const errorLinks = useMemo(() => {
    const list: Array<{ href: string; text: string }> = [];
    if (errors.name) list.push({ href: "#alert-name-input", text: errors.name });
    if (errors.criteria) list.push({ href: "#alert-carrier-group", text: errors.criteria });
    if (errors.price) list.push({ href: "#alert-max-price-input", text: errors.price });
    return list;
  }, [errors]);

  const selectedCategoryName = form.categoryId ? categoryMap.get(form.categoryId) ?? "" : "";
  const controlsDisabled = submitting || loadingData || !ready || !authenticated;
  const quotaPct = Math.min(100, Math.round((items.length / MAX_PREFERENCES) * 100));

  const modalContent = open ? (
    <div
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auction-alert-dialog-title"
        data-mobile-tab={mobileTab}
      >
        {/* ── LEFT: Midnight Navy Rail (TrustSim Auth Panel DNA) ── */}
        <aside className={styles.rail} aria-label="Nhu cầu đã lưu">
          <div className={styles.railHead}>
            <div className={styles.railHeadTop}>
              <h2 className={styles.railTitle} id="auction-alert-dialog-title">
                Nhận tin phiên khớp
              </h2>
              <button
                type="button"
                className={styles.railCloseMobile}
                aria-label="Đóng hộp thoại"
                onClick={() => setOpen(false)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <p className={styles.railSub}>
              Tự động báo trong ứng dụng ngay khi có phiên đấu giá phù hợp mở đăng ký.
            </p>
            {authenticated && (
              <div className={styles.quotaBlock}>
                <div className={styles.quotaRow}>
                  <span>Nhu cầu đang lưu</span>
                  <span className={styles.quotaNum}>
                    {items.length} / {MAX_PREFERENCES}
                  </span>
                </div>
                <div className={styles.quotaTrack} aria-hidden="true">
                  <div className={styles.quotaFill} style={{ width: `${quotaPct}%` }} />
                </div>
              </div>
            )}
          </div>

          {authenticated && (
            <div className={styles.mobileTabs} role="tablist" aria-label="Chuyển mục">
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === "form"}
                className={`${styles.mobileTabBtn} ${mobileTab === "form" ? styles.mobileTabBtnActive : ""}`}
                onClick={() => setMobileTab("form")}
              >
                Thiết lập
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === "list"}
                className={`${styles.mobileTabBtn} ${mobileTab === "list" ? styles.mobileTabBtnActive : ""}`}
                onClick={() => setMobileTab("list")}
              >
                Đã lưu ({items.length})
              </button>
            </div>
          )}

          {authenticated && (
            <>
              <div className={styles.railActions}>
                <button
                  type="button"
                  className={`${styles.btnNewOnNavy} ${!editing ? styles.btnNewOnNavyActive : ""}`}
                  disabled={submitting || loadingData}
                  onClick={handleResetToCreate}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Tạo nhu cầu mới</span>
                </button>
                <div className={styles.railFilterGroup} role="group" aria-label="Lọc danh sách đã lưu">
                  <button
                    type="button"
                    className={`${styles.railFilterBtn} ${railFilter === "all" ? styles.railFilterBtnActive : ""}`}
                    onClick={() => setRailFilter("all")}
                  >
                    Tất cả
                  </button>
                  <button
                    type="button"
                    className={`${styles.railFilterBtn} ${railFilter === "active" ? styles.railFilterBtnActive : ""}`}
                    onClick={() => setRailFilter("active")}
                  >
                    Đang bật
                  </button>
                </div>
              </div>

              <div className={styles.savedScroll}>
                {loadingData && !ready ? (
                  <>
                    <div className={styles.skeletonCard} aria-hidden="true" />
                    <div className={styles.skeletonCard} aria-hidden="true" />
                  </>
                ) : visibleItems.length === 0 ? (
                  <div className={styles.emptyRail}>
                    <h3>
                      {items.length === 0 ? "Chưa có nhu cầu nào" : "Chưa có nhu cầu đang bật"}
                    </h3>
                    <p>
                      {items.length === 0
                        ? "Chọn ít nhất một tiêu chí SIM ở khung bên phải rồi lưu để không bỏ lỡ phiên đẹp."
                        : "Bật lại một nhu cầu đã lưu hoặc tạo nhu cầu mới ở khung bên phải."}
                    </p>
                  </div>
                ) : (
                  visibleItems.map((pref) => {
                    const carrierName = pref.carrierId ? carrierMap.get(pref.carrierId) : null;
                    const categoryName = pref.categoryId ? categoryMap.get(pref.categoryId) : null;
                    const priceLabel = formatPriceRange(pref.minPrice, pref.maxPrice);
                    const lastSentLabel = formatLastSent(pref.lastSentAt);
                    const isSelected = editing?.id === pref.id;
                    const isDeleting = deletingId === pref.id;
                    const itemBusy = mutatingId === pref.id || submitting;

                    return (
                      <article
                        key={pref.id}
                        className={`${styles.savedCard} ${isSelected ? styles.savedCardSelected : ""} ${!pref.isEnabled ? styles.savedCardPaused : ""}`}
                      >
                        <div className={styles.savedTop}>
                          <button
                            type="button"
                            className={styles.savedNameBtn}
                            disabled={itemBusy}
                            onClick={() => handleStartEdit(pref)}
                          >
                            {pref.name}
                          </button>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={pref.isEnabled}
                            aria-label={`${pref.isEnabled ? "Tắt" : "Bật"} gợi ý cho ${pref.name}`}
                            className={styles.switchHit}
                            disabled={itemBusy}
                            onClick={() => void handleToggleItem(pref)}
                          >
                            <span className={styles.switchTrack} />
                          </button>
                        </div>

                        <div className={styles.savedTags}>
                          {carrierName && <span className={styles.darkTag}>{carrierName}</span>}
                          {categoryName && <span className={styles.darkTag}>{categoryName}</span>}
                          {pref.auctionType === 0 && <span className={styles.darkTag}>Kiểu Anh</span>}
                          {pref.auctionType === 1 && <span className={styles.darkTag}>Kiểu Hà Lan</span>}
                          {priceLabel && (
                            <span className={`${styles.darkTag} ${styles.darkTagPrice}`}>
                              {priceLabel}
                            </span>
                          )}
                        </div>

                        {isDeleting ? (
                          <div className={styles.inlineConfirmDark} role="alert">
                            <span>Xóa nhu cầu này?</span>
                            <div className={styles.inlineConfirmBtns}>
                              <button
                                type="button"
                                className={styles.btnDelKeep}
                                disabled={itemBusy}
                                onClick={() => setDeletingId(null)}
                              >
                                Giữ lại
                              </button>
                              <button
                                type="button"
                                className={styles.btnDelConfirm}
                                disabled={itemBusy}
                                onClick={() => void handleConfirmDelete(pref)}
                              >
                                {mutatingId === pref.id ? "Đang xóa..." : "Xóa"}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className={styles.savedFoot}>
                            <span>
                              {pref.isEnabled
                                ? lastSentLabel
                                  ? `Gửi gần nhất ${lastSentLabel}`
                                  : "Đang theo dõi"
                                : "Đã tạm dừng"}
                            </span>
                            <div className={styles.savedFootActions}>
                              <button
                                type="button"
                                className={styles.darkLinkBtn}
                                disabled={itemBusy}
                                onClick={() => handleStartEdit(pref)}
                              >
                                Sửa
                              </button>
                              <button
                                type="button"
                                className={`${styles.darkLinkBtn} ${styles.darkLinkBtnDanger}`}
                                disabled={itemBusy}
                                onClick={() => setDeletingId(pref.id)}
                              >
                                Xóa
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            </>
          )}

          <div className={styles.railPolicy}>
            <ul>
              <li>Tối đa 2 gợi ý mỗi 24 giờ, giãn cách tối thiểu 6 giờ.</li>
              <li>Chỉ gửi thông báo trong ứng dụng khi phiên mới mở đăng ký.</li>
              <li>Từ khóa tìm số và trạng thái phiên không lưu vào nhu cầu.</li>
            </ul>
          </div>
        </aside>

        {/* ── RIGHT: Soft-Cloud White Form Workspace ── */}
        <section className={styles.paneForm} aria-label="Biểu mẫu thiết lập tiêu chí">
          <header className={styles.paneHead}>
            <div>
              <h3 className={styles.paneTitle}>
                {!authenticated
                  ? "Đăng nhập để lưu nhu cầu"
                  : editing
                    ? "Chỉnh sửa nhu cầu"
                    : "Tạo nhu cầu mới"}
              </h3>
              <p className={styles.paneSub}>
                {!authenticated
                  ? "Bạn cần đăng nhập tài khoản TrustSim để nhận gợi ý phiên đấu giá phù hợp."
                  : editing
                    ? "Cập nhật tiêu chí lọc; thay đổi áp dụng ngay cho các phiên mở đăng ký tiếp theo."
                    : "Chọn ít nhất một tiêu chí bên dưới để hệ thống đối chiếu phiên mới."}
              </p>
            </div>
            <button
              type="button"
              className={styles.btnCloseDialog}
              aria-label="Đóng hộp thoại"
              onClick={() => setOpen(false)}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>

          {!authenticated ? (
            <div className={styles.paneScroll}>
              <div className={styles.authGate}>
                <h4>Lưu tiêu chí SIM bạn đang săn tìm</h4>
                <p>
                  Sau khi đăng nhập, bạn có thể lưu tối đa {MAX_PREFERENCES} bộ tiêu chí theo nhà
                  mạng, dòng SIM, kiểu đấu giá và khoảng giá khởi điểm.
                </p>
                <Link
                  href="/login?redirect=/auctions"
                  className={styles.btnNavySubmit}
                  onClick={() => setOpen(false)}
                >
                  Đăng nhập tài khoản
                </Link>
              </div>
            </div>
          ) : (
            <>
              <form
                id="auction-alert-form"
                className={styles.paneScroll}
                noValidate
                onSubmit={(e) => void handleSubmit(e)}
              >
                {apiError && (
                  <div className={`${styles.noticeBar} ${styles.noticeError}`} role="alert">
                    <div className={styles.errorHead}>
                      <span className={styles.errorSummaryTitle}>{apiError}</span>
                      <button
                        type="button"
                        className={`${styles.inlineTextAction} ${styles.inlineTextActionError}`}
                        disabled={loadingData || submitting}
                        onClick={() => void loadModalData(false)}
                      >
                        Tải lại
                      </button>
                    </div>
                  </div>
                )}

                {showErrorSummary && errorLinks.length > 0 && (
                  <div
                    ref={errorSummaryRef}
                    className={`${styles.noticeBar} ${styles.noticeError}`}
                    role="alert"
                    tabIndex={-1}
                  >
                    <div className={styles.errorSummaryTitle}>Cần hoàn thiện trước khi lưu</div>
                    <ul className={styles.errorSummaryLinks}>
                      {errorLinks.map((item) => (
                        <li key={item.href}>
                          <a href={item.href}>{item.text}</a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {notice && (
                  <div className={`${styles.noticeBar} ${styles.noticeSuccess}`} role="status">
                    <span>{notice}</span>
                    <button
                      type="button"
                      className={styles.inlineTextAction}
                      style={{ color: "inherit" }}
                      onClick={() => setNotice("")}
                    >
                      Đóng
                    </button>
                  </div>
                )}

                {inheritedNotice && !editing && !notice && !apiError && (
                  <div className={`${styles.noticeBar} ${styles.noticeMist}`}>
                    <span>Đã lấy sẵn tiêu chí từ bộ lọc bạn đang xem trên sàn đấu giá.</span>
                    <button
                      type="button"
                      className={styles.inlineTextAction}
                      disabled={controlsDisabled}
                      onClick={handleResetToCreate}
                    >
                      Đặt lại trống
                    </button>
                  </div>
                )}

                {/* 1. Name */}
                <div className={styles.field}>
                  <div className={styles.fieldHeader}>
                    <label className={styles.fieldLabel} htmlFor="alert-name-input">
                      Tên gợi nhớ
                    </label>
                    <button
                      type="button"
                      className={styles.inlineTextAction}
                      disabled={controlsDisabled}
                      onClick={() => {
                        setNameTouched(false);
                        setErrors((prev) => ({ ...prev, name: "" }));
                        setForm((prev) => ({
                          ...prev,
                          name: buildSuggestedName(prev, carriers, categories),
                        }));
                      }}
                    >
                      Tự đặt theo tiêu chí
                    </button>
                  </div>
                  <input
                    id="alert-name-input"
                    type="text"
                    maxLength={100}
                    disabled={controlsDisabled}
                    value={form.name}
                    placeholder="Ví dụ: Tứ quý Viettel 10 – 50 triệu"
                    aria-invalid={Boolean(errors.name)}
                    className={`${styles.inputControl} ${errors.name ? styles.inputInvalid : ""}`}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNameTouched(true);
                      setForm((prev) => ({ ...prev, name: val }));
                      if (errors.name && val.trim()) {
                        setErrors((prev) => ({ ...prev, name: "" }));
                      }
                    }}
                    onBlur={() => validate("name")}
                  />
                  {errors.name && <div className={styles.fieldError}>{errors.name}</div>}
                </div>

                {/* 2. Carrier */}
                <div className={styles.field}>
                  <div className={styles.fieldHeader}>
                    <span className={styles.fieldLabel} id="alert-carrier-label">
                      Nhà mạng
                    </span>
                    <span className={styles.fieldHelper}>
                      Để trống để nhận thông báo từ mọi nhà mạng.
                    </span>
                  </div>
                  <div
                    id="alert-carrier-group"
                    className={styles.pillGroup}
                    role="group"
                    aria-labelledby="alert-carrier-label"
                  >
                    {carriers.map((c) => {
                      const active = form.carrierId === c.id;
                      const shortLabel = getShortCarrierLabel(c);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          className={styles.pillChoice}
                          aria-pressed={active}
                          title={shortLabel !== c.carrierName ? c.carrierName : undefined}
                          disabled={controlsDisabled}
                          onClick={() =>
                            updateFormCriteria((prev) => ({
                              ...prev,
                              carrierId: prev.carrierId === c.id ? null : c.id,
                            }))
                          }
                        >
                          {active && (
                            <Check
                              size={14}
                              strokeWidth={2.5}
                              className={styles.pillCheck}
                              aria-hidden="true"
                            />
                          )}
                          <span>{shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Category (Searchable Dropdown) */}
                <div className={styles.field}>
                  <div className={styles.fieldHeader}>
                    <span className={styles.fieldLabel} id="alert-category-label">
                      Danh mục SIM
                    </span>
                    {form.categoryId ? (
                      <button
                        type="button"
                        className={styles.inlineTextAction}
                        disabled={controlsDisabled}
                        onClick={() => {
                          setCategoryOpen(false);
                          setCategoryQuery("");
                          updateFormCriteria((prev) => ({ ...prev, categoryId: null }));
                        }}
                      >
                        Bỏ chọn
                      </button>
                    ) : (
                      <span className={styles.fieldHelper}>
                        Để trống để nhận mọi danh mục.
                      </span>
                    )}
                  </div>

                  <div className={styles.combobox} ref={categoryBoxRef}>
                    <button
                      type="button"
                      className={`${styles.comboboxTrigger} ${categoryOpen ? styles.comboboxTriggerOpen : ""}`}
                      aria-labelledby="alert-category-label"
                      aria-haspopup="listbox"
                      aria-expanded={categoryOpen}
                      disabled={controlsDisabled}
                      onClick={() => {
                        setCategoryOpen((prev) => {
                          if (prev) setCategoryQuery("");
                          return !prev;
                        });
                      }}
                    >
                      <span
                        className={
                          selectedCategoryName
                            ? styles.comboboxValue
                            : styles.comboboxPlaceholder
                        }
                      >
                        {selectedCategoryName ||
                          (categories.length > 0
                            ? `Tất cả danh mục SIM (${categories.length} loại)`
                            : "Tất cả danh mục SIM")}
                      </span>
                      <span className={styles.comboboxRight} aria-hidden="true">
                        <ChevronDown
                          size={17}
                          className={`${styles.comboboxChevron} ${categoryOpen ? styles.comboboxChevronOpen : ""}`}
                        />
                      </span>
                    </button>

                    {categoryOpen && (
                      <div className={styles.comboboxPanel}>
                        <div className={styles.comboboxSearchWrap}>
                          <Search
                            size={15}
                            className={styles.comboboxSearchIcon}
                            aria-hidden="true"
                          />
                          <input
                            ref={categorySearchRef}
                            type="text"
                            value={categoryQuery}
                            placeholder="Tìm danh mục (VD: tứ quý, lộc phát, năm sinh…)"
                            aria-label="Tìm danh mục SIM"
                            className={styles.comboboxSearchInput}
                            onChange={(e) => setCategoryQuery(e.target.value)}
                          />
                          {categoryQuery && (
                            <button
                              type="button"
                              className={styles.comboboxSearchClear}
                              aria-label="Xóa từ khóa tìm danh mục"
                              onClick={() => {
                                setCategoryQuery("");
                                categorySearchRef.current?.focus();
                              }}
                            >
                              <X size={14} aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <div
                          className={styles.comboboxList}
                          role="listbox"
                          aria-labelledby="alert-category-label"
                        >
                          {!categoryQuery.trim() && (
                            <button
                              type="button"
                              role="option"
                              aria-selected={form.categoryId === null}
                              className={`${styles.comboboxOption} ${styles.comboboxOptionMuted} ${form.categoryId === null ? styles.comboboxOptionSelected : ""}`}
                              onClick={() => {
                                updateFormCriteria((prev) => ({ ...prev, categoryId: null }));
                                setCategoryOpen(false);
                                setCategoryQuery("");
                              }}
                            >
                              <span>Mọi danh mục (không giới hạn)</span>
                              {form.categoryId === null && (
                                <Check
                                  size={15}
                                  strokeWidth={2.5}
                                  className={styles.comboboxOptionCheck}
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          )}

                          {filteredCategories.length === 0 ? (
                            <div className={styles.comboboxEmpty}>
                              Không tìm thấy danh mục phù hợp với “{categoryQuery}”.
                            </div>
                          ) : (
                            filteredCategories.map((g) => {
                              const selected = form.categoryId === g.id;
                              return (
                                <button
                                  key={g.id}
                                  type="button"
                                  role="option"
                                  aria-selected={selected}
                                  className={`${styles.comboboxOption} ${selected ? styles.comboboxOptionSelected : ""}`}
                                  onClick={() => {
                                    updateFormCriteria((prev) => ({
                                      ...prev,
                                      categoryId: prev.categoryId === g.id ? null : g.id,
                                    }));
                                    setCategoryOpen(false);
                                    setCategoryQuery("");
                                  }}
                                >
                                  <span>{g.categoryName}</span>
                                  {selected && (
                                    <Check
                                      size={15}
                                      strokeWidth={2.5}
                                      className={styles.comboboxOptionCheck}
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Auction Type */}
                <div className={styles.field}>
                  <div className={styles.fieldHeader}>
                    <span className={styles.fieldLabel} id="alert-type-label">
                      Kiểu đấu giá
                    </span>
                  </div>
                  <div
                    className={styles.segmentedRail}
                    role="radiogroup"
                    aria-labelledby="alert-type-label"
                  >
                    {AUCTION_TYPE_OPTIONS.map((opt) => (
                      <button
                        key={String(opt.value)}
                        type="button"
                        role="radio"
                        aria-checked={form.auctionType === opt.value}
                        disabled={controlsDisabled}
                        className={styles.segOption}
                        onClick={() =>
                          updateFormCriteria((prev) => ({ ...prev, auctionType: opt.value }))
                        }
                      >
                        <span className={styles.segOptionTitle}>{opt.label}</span>
                        {opt.sub && <span className={styles.segOptionSub}>{opt.sub}</span>}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 5. Starting Price Range */}
                <div className={styles.field}>
                  <div className={styles.fieldHeader}>
                    <label className={styles.fieldLabel} htmlFor="alert-min-price-input">
                      Khoảng giá khởi điểm (VND)
                    </label>
                    {(form.minPrice !== null || form.maxPrice !== null) && (
                      <button
                        type="button"
                        className={styles.inlineTextAction}
                        disabled={controlsDisabled}
                        onClick={() => {
                          setErrors((prev) => ({ ...prev, price: "" }));
                          updateFormCriteria((prev) => ({
                            ...prev,
                            minPrice: null,
                            maxPrice: null,
                          }));
                        }}
                      >
                        Xóa khoảng giá
                      </button>
                    )}
                  </div>
                  <div className={styles.pricePair}>
                    <div className={styles.priceField}>
                      <input
                        id="alert-min-price-input"
                        type="text"
                        inputMode="numeric"
                        disabled={controlsDisabled}
                        value={formatVnd(form.minPrice)}
                        aria-label="Giá khởi điểm tối thiểu"
                        placeholder="Từ mức giá"
                        className={styles.inputControl}
                        onChange={(e) => handlePriceInput("min", e.target.value)}
                        onBlur={() => validate("price")}
                      />
                      <span className={styles.priceSuffix}>VND</span>
                    </div>
                    <span className={styles.priceDash} aria-hidden="true">
                      –
                    </span>
                    <div className={styles.priceField}>
                      <input
                        id="alert-max-price-input"
                        type="text"
                        inputMode="numeric"
                        disabled={controlsDisabled}
                        value={formatVnd(form.maxPrice)}
                        aria-label="Giá khởi điểm tối đa"
                        placeholder="Đến mức giá"
                        aria-invalid={Boolean(errors.price)}
                        className={`${styles.inputControl} ${errors.price ? styles.inputInvalid : ""}`}
                        onChange={(e) => handlePriceInput("max", e.target.value)}
                        onBlur={() => validate("price")}
                      />
                      <span className={styles.priceSuffix}>VND</span>
                    </div>
                  </div>
                  <div
                    className={styles.budgetPresets}
                    role="group"
                    aria-label="Mức ngân sách phổ biến"
                  >
                    {BUDGET_PRESETS.map((preset) => {
                      const active =
                        form.minPrice === preset.min && form.maxPrice === preset.max;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={controlsDisabled}
                          className={`${styles.budgetPill} ${active ? styles.budgetPillActive : ""}`}
                          onClick={() => {
                            setErrors((prev) => ({ ...prev, price: "" }));
                            updateFormCriteria((prev) => ({
                              ...prev,
                              minPrice: active ? null : preset.min,
                              maxPrice: active ? null : preset.max,
                            }));
                          }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  {errors.price && <div className={styles.fieldError}>{errors.price}</div>}
                </div>

                {/* Plain Typographic Rule Confirmation */}
                <p
                  className={`${styles.ruleSummary} ${summaryParts.length === 0 ? styles.ruleSummaryWarn : ""}`}
                >
                  {summaryParts.length === 0 ? (
                    "Chọn ít nhất một tiêu chí ở trên để hệ thống nhận diện phiên đấu giá phù hợp."
                  ) : (
                    <>
                      Hệ thống sẽ báo trong ứng dụng khi có phiên{" "}
                      {summaryParts.map((part, idx) => (
                        <span key={`${part.prefix}-${part.strong}`}>
                          {idx > 0 ? ", " : ""}
                          {part.prefix}
                          <strong>{part.strong}</strong>
                        </span>
                      ))}{" "}
                      bắt đầu mở đăng ký.
                    </>
                  )}
                </p>
              </form>

              <footer className={styles.paneFooter}>
                <label className={styles.enableToggleRow}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.isEnabled}
                    disabled={controlsDisabled}
                    className={styles.switchLight}
                    onClick={() =>
                      setForm((prev) => ({ ...prev, isEnabled: !prev.isEnabled }))
                    }
                  />
                  <span>Bật nhận thông báo ngay</span>
                </label>

                <div className={styles.footerBtns}>
                  {editing && (
                    <button
                      type="button"
                      className={styles.btnGhostCancel}
                      disabled={submitting}
                      onClick={handleResetToCreate}
                    >
                      Hủy sửa
                    </button>
                  )}
                  <button
                    type="submit"
                    form="auction-alert-form"
                    className={styles.btnNavySubmit}
                    disabled={controlsDisabled}
                  >
                    {submitting
                      ? "Đang lưu..."
                      : editing
                        ? "Lưu thay đổi"
                        : "Lưu nhu cầu"}
                  </button>
                </div>
              </footer>
            </>
          )}
        </section>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        onClick={openModal}
      >
        <Bell size={16} aria-hidden="true" />
        <span>{label}</span>
        {activeCount > 0 && (
          <span className={styles.triggerBadge} aria-label={`${activeCount} nhu cầu đang bật`}>
            {activeCount}
          </span>
        )}
      </button>

      <div className={styles.srOnly} role="status" aria-atomic="true">
        {liveStatus}
      </div>

      {typeof document !== "undefined" && modalContent
        ? createPortal(modalContent, document.body)
        : null}
    </>
  );
}
