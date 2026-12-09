"use client";

import SigningSetupNotice from "@/components/signing/SigningSetupNotice";
import React, { useState, useEffect, useCallback, useRef } from "react";
import SimAuctionCard, { SimAuctionCardData } from "@/components/ui/SimAuctionCard";
import AuctionAlertManager from "@/components/auction/AuctionAlertManager";
import { AuctionRulesModal } from "@/components/auction/AuctionRulesModal";
import { auctionService, AuctionDto } from "@/services/auctionService";
import { auctionHubService } from "@/services/auctionHubService";
import { getCarriers } from "@/services/carrierService";
import { getCategories } from "@/services/categoryService";
import { AuctionSortBy, SortOrder } from "@/types/common";
import {
  Search,
  X,
  Gavel,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  ArrowUpDown,
  RotateCcw,
  ChevronDown,
  Check,
  BookOpen,
  Layers,
} from "lucide-react";

/* ─── Types ──────────────────────────────────────────────── */
type StatusTab = "live" | "upcoming";
type TypeFilter = "all" | "english" | "dutch";
type DropdownKey = "carrier" | "price" | "category" | "type" | "sort" | null;

/* ─── Helpers ────────────────────────────────────────────── */
function formatCarrier(rawCarrier?: string): string {
  if (!rawCarrier) return "Viettel";
  const lower = rawCarrier.toLowerCase();
  if (lower.includes("viettel")) return "Viettel";
  if (lower.includes("mobi")) return "MobiFone";
  if (lower.includes("vina")) return "VinaPhone";
  if (lower.includes("vietnamobile") || lower.includes("vnm")) return "Vietnamobile";
  return rawCarrier;
}

function mapAuctionStatus(
  status: unknown,
  startAt?: string,
  endAt?: string,
  nowMs?: number
): "live" | "upcoming" | "ended" {
  const s = String(status).toUpperCase();
  const now = nowMs ?? 0;
  const start = startAt ? new Date(startAt).getTime() : 0;
  const end = endAt ? new Date(endAt).getTime() : 0;

  if (s === "END" || s === "ENDED" || s === "CANCELLED" || s === "3" || s === "4") {
    return "ended";
  }
  if (now > 0) {
    if (start > 0 && end > 0 && now >= start && now < end) return "live";
    if (start > 0 && now < start) return "upcoming";
    if (end > 0 && now >= end) return "ended";
  }
  if (s === "ACTIVE" || s === "2") return "live";
  if (s === "SCHEDULE" || s === "UPCOMING" || s === "0" || s === "1") return "upcoming";
  return "ended";
}

function mapAuctionType(type: unknown): "english" | "dutch" | "sealed" {
  const t = String(type).toUpperCase();
  if (t === "DUTCH" || t === "1") return "dutch";
  if (t === "SEALED" || t === "2") return "sealed";
  return "english";
}

function toCardData(item: AuctionDto, nowMs?: number): SimAuctionCardData {
  return {
    id: item.id,
    simNumber: item.simPhoneNumber || "---",
    carrier: formatCarrier(item.carrierName),
    type: mapAuctionType(item.auctionType),
    status: mapAuctionStatus(item.auctionStatus, item.startAt, item.endAt, nowMs),
    currentPrice: item.currentPrice ?? item.startingPrice,
    startPrice: item.startingPrice,
    finalPrice: item.result?.finalPrice,
    bidCount: item.totalBids ?? 0,
    startTime: item.startAt,
    endTime: item.endAt,
    registrationStartTime: item.registrationStartAt,
    registrationEndTime: item.registrationEndAt,
    cancelled: String(item.auctionStatus).toUpperCase() === "CANCELLED",
    minBidStep: item.minBidStep,
    maxStepMultiplier: item.maxStepMultiplier,
    extensionDurationSeconds: item.extensionDurationSeconds,
    dutchDecreaseAmount: item.dutchDecreaseAmount,
    dutchDecreaseIntervalSeconds: item.dutchDecreaseIntervalSeconds,
    dutchNextPrice: item.dutchNextPrice,
    dutchIsFloorReached: item.dutchIsFloorReached,
    reservePrice: item.reservePrice,
    rhythmName: item.formatRhythmName || undefined,
    category: item.categories?.[0] || undefined,
    seller: item.authorName || "TrustSim Đấu Giá",
  };
}

/* ─── Filter Definitions ─────────────────────────────────── */
interface CarrierOption {
  key: string;
  name: string;
  code: string;
  color: string;
}

const DEFAULT_CARRIER_OPTIONS: CarrierOption[] = [
  { key: "all", name: "Tất cả nhà mạng", code: "ALL", color: "#64748B" },
];

interface PriceOption {
  key: string;
  label: string;
  desc?: string;
  min?: number;
  max?: number;
}

const PRICE_OPTIONS: PriceOption[] = [
  { key: "all", label: "Mọi ngân sách" },
  { key: "under-10m", label: "Dưới 10 triệu", desc: "Dưới 10.000.000 ₫", max: 10_000_000 },
  { key: "10m-50m", label: "10 – 50 triệu", desc: "10M đến 50M ₫", min: 10_000_000, max: 50_000_000 },
  { key: "50m-100m", label: "50 – 100 triệu", desc: "50M đến 100M ₫", min: 50_000_000, max: 100_000_000 },
  { key: "above-100m", label: "Trên 100 triệu (VIP)", desc: "Từ 100.000.000 ₫ trở lên", min: 100_000_000 },
];

interface CategoryOption {
  key: string;
  label: string;
  tag?: string;
}

const DEFAULT_CATEGORY_OPTIONS: CategoryOption[] = [
  { key: "all", label: "Tất cả nhịp số" },
];

interface TypeOption {
  key: TypeFilter;
  label: string;
}

const TYPE_OPTIONS: TypeOption[] = [
  { key: "all", label: "Mọi kiểu đấu giá" },
  { key: "english", label: "Kiểu Anh (Tăng dần)" },
  { key: "dutch", label: "Kiểu Hà Lan (Giảm dần)" },
];

interface SortOption {
  key: string;
  label: string;
}

const SORT_OPTIONS: SortOption[] = [
  { key: "default", label: "Mới nhất (Mặc định)" },
  { key: "price-asc", label: "Giá tăng dần (Thấp → Cao)" },
  { key: "price-desc", label: "Giá giảm dần (Cao → Thấp)" },
  { key: "ending-soon", label: "Sắp kết thúc trước" },
  { key: "bids-desc", label: "Nhiều lượt trả giá nhất" },
];

/* ─── Filter Popover Component ───────────────────────────── */
function FilterPopover<T extends { key: string }>({
  label,
  icon,
  options,
  value,
  onChange,
  isOpen,
  onToggle,
  renderOption,
  width = 250,
}: {
  label: string;
  icon: React.ReactNode;
  options: T[];
  value: string;
  onChange: (key: string) => void;
  isOpen: boolean;
  onToggle: () => void;
  renderOption: (item: T, isSelected: boolean) => React.ReactNode;
  width?: number;
}) {
  const isActive = value !== "all" && value !== "default";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25 focus-visible:border-[#4C5FD5] ${
          isActive
            ? "border-[#001743] bg-[#001743] text-white"
            : "border-[rgba(0,23,67,0.12)] bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
        }`}
      >
        <span className={`flex items-center ${isActive ? "text-white" : "text-slate-400"}`}>
          {icon}
        </span>
        <span>{label}</span>
        <ChevronDown
          size={14}
          className={`transition-transform duration-150 motion-reduce:transition-none ${
            isOpen ? "rotate-180" : ""
          } ${isActive ? "text-white/75" : "text-slate-400"}`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          className="absolute top-[calc(100%+8px)] left-0 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_12px_32px_rgba(0,23,67,0.12)]"
          style={{ width }}
        >
          <div className="max-h-[300px] overflow-y-auto space-y-0.5">
            {options.map((item) => {
              const isSelected = value === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => onChange(item.key)}
                  className={`flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25 ${
                    isSelected
                      ? "bg-[#001743]/[0.06] font-bold text-[#001743]"
                      : "text-slate-700 hover:bg-slate-100/80 font-medium"
                  }`}
                >
                  <div className="min-w-0 flex-1">{renderOption(item, isSelected)}</div>
                  {isSelected && <Check size={14} className="shrink-0 text-[#001743] ml-2" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   MAIN PAGE COMPONENT
   ═══════════════════════════════════════════════════════════ */
export default function AuctionsPage() {
  /* ─── State ──────────────────────────────────────────────── */
  const [searchInput, setSearchInput] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [statusTab, setStatusTab] = useState<StatusTab>("live");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [carrierFilter, setCarrierFilter] = useState<string>("all");
  const [priceFilter, setPriceFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("default");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [carrierOptions, setCarrierOptions] = useState<CarrierOption[]>(DEFAULT_CARRIER_OPTIONS);
  const [categoryOptions, setCategoryOptions] = useState<CategoryOption[]>(DEFAULT_CATEGORY_OPTIONS);
  const [openDropdown, setOpenDropdown] = useState<DropdownKey>(null);
  const filterToolbarRef = useRef<HTMLDivElement>(null);

  const [pageIndex, setPageIndex] = useState(1);
  const pageSize = 12;

  const [auctions, setAuctions] = useState<AuctionDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const [counts, setCounts] = useState({ live: 0, upcoming: 0 });
  const [nowMs, setNowMs] = useState<number | undefined>(undefined);

  // Refs for SignalR callback to avoid stale cross-tab / cross-filter insertions
  const filterStateRef = useRef({
    statusTab,
    typeFilter,
    carrierFilter,
    categoryFilter,
    priceFilter,
    debouncedKeyword,
    pageIndex,
  });
  useEffect(() => {
    filterStateRef.current = {
      statusTab,
      typeFilter,
      carrierFilter,
      categoryFilter,
      priceFilter,
      debouncedKeyword,
      pageIndex,
    };
  }, [statusTab, typeFilter, carrierFilter, categoryFilter, priceFilter, debouncedKeyword, pageIndex]);

  /* ─── Shared Page-Level 30s Clock ────────────────────────── */
  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  /* ─── Debounce Search ────────────────────────────────────── */
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(searchInput);
      setPageIndex(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  /* ─── Load Carriers & Categories ─────────────────────────── */
  useEffect(() => {
    let active = true;
    Promise.all([getCarriers(), getCategories()])
      .then(([carriers, categories]) => {
        if (!active) return;
        setCarrierOptions([
          DEFAULT_CARRIER_OPTIONS[0],
          ...carriers.map((carrier) => ({
            key: carrier.id,
            name: carrier.carrierName,
            code: carrier.carrierCode,
            color: carrier.carrierName.toLowerCase().includes("viettel")
              ? "#E4011E"
              : carrier.carrierName.toLowerCase().includes("mobi")
                ? "#0284C7"
                : carrier.carrierName.toLowerCase().includes("vina")
                  ? "#2563EB"
                  : "#EA580C",
          })),
        ]);
        setCategoryOptions([
          DEFAULT_CATEGORY_OPTIONS[0],
          ...categories.map((category) => ({
            key: category.id,
            label: category.categoryName,
            tag: category.description,
          })),
        ]);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  /* ─── Realtime SignalR Listing Feed ──────────────────────── */
  useEffect(() => {
    let isMounted = true;
    const setupListingFeed = async () => {
      try {
        await auctionHubService.joinListingFeed();
        if (!isMounted) return;
        auctionHubService.onNewAuctionCreated((newAuction) => {
          if (!isMounted) return;
          const rawStatus = String(newAuction.auctionStatus).toUpperCase();
          if (rawStatus === "DRAFT" || rawStatus === "0") return;

          const mappedStatus = mapAuctionStatus(
            newAuction.auctionStatus,
            newAuction.startAt,
            newAuction.endAt,
            Date.now()
          );
          if (mappedStatus === "ended") return;
          const mappedType = mapAuctionType(newAuction.auctionType);

          setCounts((prev) => ({
            upcoming: mappedStatus === "upcoming" ? prev.upcoming + 1 : prev.upcoming,
            live: mappedStatus === "live" ? prev.live + 1 : prev.live,
          }));

          const current = filterStateRef.current;
          const matchesStatus = current.statusTab === mappedStatus;
          const matchesType = current.typeFilter === "all" || current.typeFilter === mappedType;
          const matchesKeyword =
            !current.debouncedKeyword.trim() ||
            (newAuction.simPhoneNumber || "")
              .replace(/\D/g, "")
              .includes(current.debouncedKeyword.replace(/\D/g, "") || current.debouncedKeyword.trim());
          const hasUnverifiedFacetFilter =
            current.carrierFilter !== "all" ||
            current.categoryFilter !== "all" ||
            current.priceFilter !== "all";

          if (matchesStatus && matchesType && matchesKeyword && !hasUnverifiedFacetFilter) {
            setTotalCount((prev) => prev + 1);
            if (current.pageIndex === 1) {
              setAuctions((prev) => [newAuction, ...prev.filter((a) => a.id !== newAuction.id)].slice(0, pageSize));
            }
          }
        });
        auctionHubService.onListingStatusChanged((changedAuctionId, newStatus, _winnerId, finalPrice) => {
          if (!isMounted || !changedAuctionId) return;
          const targetId = changedAuctionId.toLowerCase();
          const normalizedStatus = String(newStatus || "").toUpperCase();
          setAuctions((prev) =>
            prev.map((item) => {
              if (item.id.toLowerCase() !== targetId) return item;
              return {
                ...item,
                auctionStatus: normalizedStatus as AuctionDto["auctionStatus"],
                currentPrice:
                  typeof finalPrice === "number" && finalPrice > 0
                    ? finalPrice
                    : item.currentPrice,
              };
            })
          );
        });
      } catch (err) {
        console.warn("[SignalR] Lỗi kết nối listing feed:", err);
      }
    };
    setupListingFeed();
    return () => {
      isMounted = false;
      auctionHubService.leaveListingFeed();
      auctionHubService.removeListingListeners();
    };
  }, [pageSize]);

  /* ─── Fetch Tab Counts ───────────────────────────────────── */
  const fetchCounts = useCallback(async () => {
    try {
      const [liveRes, upRes] = await Promise.allSettled([
        auctionService.getAuctions({ status: "ACTIVE", pageSize: 1, pageIndex: 1 }),
        auctionService.getAuctions({ status: "SCHEDULE", pageSize: 1, pageIndex: 1 }),
      ]);
      const live = liveRes.status === "fulfilled" ? liveRes.value.totalCount : 0;
      const upcoming = upRes.status === "fulfilled" ? upRes.value.totalCount : 0;

      setCounts({
        live,
        upcoming,
      });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    fetchCounts();
  }, [fetchCounts]);

  /* ─── Main Data Fetch ────────────────────────────────────── */
  const loadAuctions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const statusParam = statusTab === "live" ? "ACTIVE" : "SCHEDULE";

      let typeParam: string | undefined = undefined;
      if (typeFilter === "english") typeParam = "ENGLISH";
      else if (typeFilter === "dutch") typeParam = "DUTCH";

      const selectedPrice = PRICE_OPTIONS.find((option) => option.key === priceFilter);
      const sortConfig =
        sortBy === "price-asc"
          ? { sortBy: AuctionSortBy.CurrentPrice, sortOrder: SortOrder.Asc }
          : sortBy === "price-desc"
            ? { sortBy: AuctionSortBy.CurrentPrice, sortOrder: SortOrder.Desc }
            : sortBy === "ending-soon"
              ? { sortBy: AuctionSortBy.EndAt, sortOrder: SortOrder.Asc }
              : sortBy === "bids-desc"
                ? { sortBy: AuctionSortBy.BidCount, sortOrder: SortOrder.Desc }
                : { sortBy: AuctionSortBy.CreatedDate, sortOrder: SortOrder.Desc };

      const res = await auctionService.getAuctions({
        keyword: debouncedKeyword.trim() || undefined,
        status: statusParam,
        type: typeParam,
        carrierId: carrierFilter !== "all" ? carrierFilter : undefined,
        categoryId: categoryFilter !== "all" ? categoryFilter : undefined,
        minPrice: selectedPrice?.min,
        maxPrice: selectedPrice?.max,
        ...sortConfig,
        pageIndex,
        pageSize,
      });

      const publicItems = (res.items || []).filter((a) => {
        const s = String(a.auctionStatus).toUpperCase();
        return s !== "DRAFT" && s !== "0" && s !== "END" && s !== "3" && s !== "CANCELLED" && s !== "4";
      });

      setAuctions(publicItems);
      setTotalCount(res.totalCount ?? publicItems.length);
      setTotalPages(res.totalPages || 1);
    } catch (err: unknown) {
      console.error("Lỗi khi tải danh sách đấu giá:", err);
      const message = err instanceof Error ? err.message : null;
      setError(message || "Không thể tải danh sách phiên đấu giá từ hệ thống.");
      setAuctions([]);
      setTotalCount(0);
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  }, [debouncedKeyword, statusTab, typeFilter, carrierFilter, categoryFilter, priceFilter, sortBy, pageIndex, pageSize]);

  useEffect(() => {
    loadAuctions();
  }, [loadAuctions]);

  /* ─── Click Outside & Escape To Close Popovers ───────────── */
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (filterToolbarRef.current && !filterToolbarRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  /* ─── Active Filters Count & Labels ──────────────────────── */
  const activeFilterCount = [
    carrierFilter !== "all",
    categoryFilter !== "all",
    priceFilter !== "all",
    sortBy !== "default",
    typeFilter !== "all",
  ].filter(Boolean).length;

  const selectedCarrier = carrierOptions.find((c) => c.key === carrierFilter) || carrierOptions[0];
  const selectedCategory = categoryOptions.find((c) => c.key === categoryFilter) || categoryOptions[0];
  const selectedPrice = PRICE_OPTIONS.find((p) => p.key === priceFilter) || PRICE_OPTIONS[0];
  const selectedType = TYPE_OPTIONS.find((t) => t.key === typeFilter) || TYPE_OPTIONS[0];
  const selectedSort = SORT_OPTIONS.find((s) => s.key === sortBy) || SORT_OPTIONS[0];

  /* ─── Reset All Filters ──────────────────────────────────── */
  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedKeyword("");
    setStatusTab("live");
    setTypeFilter("all");
    setCarrierFilter("all");
    setPriceFilter("all");
    setCategoryFilter("all");
    setSortBy("default");
    setOpenDropdown(null);
    setPageIndex(1);
  };

  return (
    <div className="auctions-listing flex-1 bg-[#F7F8FD] text-[#0B1630] font-sans pt-20 pb-14">
            <div className="mx-auto max-w-[1180px] px-3 sm:px-6"><SigningSetupNotice /></div>
      {/* ═══ 1. COMPACT INTRO STRIP ═══════════════════════════ */}
      <section className="px-3 sm:px-6 pt-2 pb-3">
        <div className="mx-auto max-w-[1180px] rounded-2xl border border-[rgba(0,23,67,0.08)] bg-white px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#001743] m-0">
              Sàn đấu giá SIM số đẹp
            </h1>
            <p className="mt-0.5 text-sm text-slate-600 m-0">
              Đấu giá minh bạch theo thời gian thực · Ký quỹ 100% và hoàn cọc tự động khi không trúng.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <AuctionAlertManager
              initial={{
                carrierId: carrierFilter === "all" ? null : carrierFilter,
                categoryId: categoryFilter === "all" ? null : categoryFilter,
                auctionType: typeFilter === "all" ? null : typeFilter === "english" ? 0 : 1,
                minPrice: selectedPrice.min,
                maxPrice: selectedPrice.max,
              }}
            />
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-[rgba(0,23,67,0.12)] bg-[#F4F6FF] px-5 text-sm font-semibold text-[#001743] transition-colors hover:border-[#4C5FD5] hover:bg-white focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[rgba(76,95,213,0.35)] focus-visible:outline-offset-2"
            >
              <BookOpen size={16} className="text-[#4C5FD5]" aria-hidden="true" />
              <span>Luật &amp; hướng dẫn tham gia</span>
            </button>
          </div>
        </div>
      </section>

      {/* ═══ 2. FILTER BAR (ROW 1: SEARCH + STATUS + FILTER TOGGLE) ═══ */}
      <section className="sticky top-[68px] z-30 px-3 sm:px-6 py-2.5 backdrop-blur-xl bg-[#F7F8FD]/90 border-b border-[rgba(0,23,67,0.06)]">
        <div ref={filterToolbarRef} className="mx-auto max-w-[1180px] space-y-2.5">
          {/* Row 1: Search Input + Status Tabs + Expandable Filter Toggle */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            {/* Search Input */}
            <div className="relative w-full lg:w-[290px] xl:w-[320px] shrink-0">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm số SIM (VD: 6868, 8888, 09…)"
                aria-label="Tìm số SIM"
                className="h-11 w-full rounded-xl border border-[rgba(0,23,67,0.12)] bg-white pl-10 pr-10 text-sm font-medium text-slate-800 outline-none transition-colors placeholder:text-slate-400 focus:border-[#4C5FD5] focus:ring-2 focus:ring-[#4C5FD5]/20"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
                  aria-label="Xóa từ khóa"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Status Tabs */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: "live" as StatusTab, label: "Đang diễn ra", count: counts.live, dot: true },
                { key: "upcoming" as StatusTab, label: "Sắp bắt đầu", count: counts.upcoming },
              ].map((tab) => {
                const isActive = statusTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStatusTab(tab.key);
                      setPageIndex(1);
                    }}
                    className={`inline-flex h-11 min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25 ${
                      isActive
                        ? "border-[#001743] bg-[#001743] text-white"
                        : "border-[rgba(0,23,67,0.10)] bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {tab.dot && (
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full motion-reduce:animate-none ${
                          isActive ? "bg-emerald-400 animate-pulse" : "bg-emerald-500"
                        }`}
                      />
                    )}
                    <span>{tab.label}</span>
                    <span
                      className={`text-xs font-normal tabular-nums ${
                        isActive ? "text-white/75" : "text-slate-400"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Expandable Filter Toggle */}
            <button
              type="button"
              onClick={() => {
                setFiltersOpen((prev) => !prev);
                setOpenDropdown(null);
              }}
              aria-expanded={filtersOpen}
              aria-controls="auctions-expandable-filters"
              className={`inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors lg:ml-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25 ${
                filtersOpen
                  ? "border-[#001743] bg-[#001743] text-white"
                  : activeFilterCount > 0
                    ? "border-[#001743] bg-[#001743]/[0.06] text-[#001743]"
                    : "border-[rgba(0,23,67,0.12)] bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>Bộ lọc</span>
              {activeFilterCount > 0 && (
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${
                    filtersOpen ? "bg-white/20 text-white" : "bg-[#001743] text-white"
                  }`}
                >
                  {activeFilterCount}
                </span>
              )}
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`transition-transform duration-150 motion-reduce:transition-none ${
                  filtersOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>

          {/* Row 2: Expandable Filter Row */}
          {filtersOpen && (
            <div
              id="auctions-expandable-filters"
              className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-slate-200/70"
            >
              {/* Carrier Filter Popover */}
              <FilterPopover
                label={carrierFilter === "all" ? "Nhà mạng" : selectedCarrier.name}
                icon={
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: selectedCarrier.color }}
                  />
                }
                options={carrierOptions}
                value={carrierFilter}
                onChange={(key) => {
                  setCarrierFilter(key);
                  setPageIndex(1);
                  setOpenDropdown(null);
                }}
                isOpen={openDropdown === "carrier"}
                onToggle={() => setOpenDropdown(openDropdown === "carrier" ? null : "carrier")}
                width={230}
                renderOption={(item, isSelected) => (
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className={isSelected ? "font-bold text-[#001743]" : "text-slate-700"}>
                      {item.name}
                    </span>
                  </div>
                )}
              />

              {/* Price Range Filter Popover */}
              <FilterPopover
                label={priceFilter === "all" ? "Khoảng giá" : selectedPrice.label}
                icon={<span className="font-bold text-sm">₫</span>}
                options={PRICE_OPTIONS}
                value={priceFilter}
                onChange={(key) => {
                  setPriceFilter(key);
                  setPageIndex(1);
                  setOpenDropdown(null);
                }}
                isOpen={openDropdown === "price"}
                onToggle={() => setOpenDropdown(openDropdown === "price" ? null : "price")}
                width={255}
                renderOption={(item, isSelected) => (
                  <div>
                    <div className={isSelected ? "font-bold text-[#001743]" : "text-slate-700"}>
                      {item.label}
                    </div>
                    {item.desc && <div className="text-xs text-slate-400 mt-0.5">{item.desc}</div>}
                  </div>
                )}
              />

              {/* Category / Number Pattern Popover */}
              <FilterPopover
                label={categoryFilter === "all" ? "Cấu trúc số" : selectedCategory.label}
                icon={<Layers size={14} />}
                options={categoryOptions}
                value={categoryFilter}
                onChange={(key) => {
                  setCategoryFilter(key);
                  setPageIndex(1);
                  setOpenDropdown(null);
                }}
                isOpen={openDropdown === "category"}
                onToggle={() => setOpenDropdown(openDropdown === "category" ? null : "category")}
                width={260}
                renderOption={(item, isSelected) => (
                  <div>
                    <div className={isSelected ? "font-bold text-[#001743]" : "text-slate-700"}>
                      {item.label}
                    </div>
                    {item.tag && <div className="text-xs text-slate-400 mt-0.5">{item.tag}</div>}
                  </div>
                )}
              />

              {/* Auction Type Popover */}
              <FilterPopover
                label={typeFilter === "all" ? "Kiểu đấu giá" : selectedType.label}
                icon={<Gavel size={14} />}
                options={TYPE_OPTIONS}
                value={typeFilter}
                onChange={(key) => {
                  setTypeFilter(key as TypeFilter);
                  setPageIndex(1);
                  setOpenDropdown(null);
                }}
                isOpen={openDropdown === "type"}
                onToggle={() => setOpenDropdown(openDropdown === "type" ? null : "type")}
                width={240}
                renderOption={(item, isSelected) => (
                  <span className={isSelected ? "font-bold text-[#001743]" : "text-slate-700"}>
                    {item.label}
                  </span>
                )}
              />

              {/* Sort Popover */}
              <FilterPopover
                label={sortBy === "default" ? "Sắp xếp" : selectedSort.label}
                icon={<ArrowUpDown size={14} />}
                options={SORT_OPTIONS}
                value={sortBy}
                onChange={(key) => {
                  setSortBy(key);
                  setPageIndex(1);
                  setOpenDropdown(null);
                }}
                isOpen={openDropdown === "sort"}
                onToggle={() => setOpenDropdown(openDropdown === "sort" ? null : "sort")}
                width={260}
                renderOption={(item, isSelected) => (
                  <span className={isSelected ? "font-bold text-[#001743]" : "text-slate-700"}>
                    {item.label}
                  </span>
                )}
              />

              {/* Reset Button */}
              {(activeFilterCount > 0 || debouncedKeyword.trim().length > 0) && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Đặt lại</span>
                </button>
              )}
            </div>
          )}

          {/* Active Filter Chips Bar */}
          {(debouncedKeyword ||
            carrierFilter !== "all" ||
            priceFilter !== "all" ||
            categoryFilter !== "all" ||
            sortBy !== "default" ||
            typeFilter !== "all") && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-semibold text-slate-500 mr-0.5">Đang lọc:</span>

              {debouncedKeyword && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
                  Từ khóa: <strong className="text-[#001743] font-mono">&quot;{debouncedKeyword}&quot;</strong>
                  <button
                    type="button"
                    aria-label="Xóa bộ lọc từ khóa"
                    onClick={() => {
                      setSearchInput("");
                      setDebouncedKeyword("");
                      setPageIndex(1);
                    }}
                    className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              )}

              {carrierFilter !== "all" && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
                  Nhà mạng: <strong className="text-[#001743]">{selectedCarrier.name}</strong>
                  <button
                    type="button"
                    aria-label="Xóa bộ lọc nhà mạng"
                    onClick={() => {
                      setCarrierFilter("all");
                      setPageIndex(1);
                    }}
                    className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              )}

              {priceFilter !== "all" && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
                  Khoảng giá: <strong className="text-[#001743]">{selectedPrice.label}</strong>
                  <button
                    type="button"
                    aria-label="Xóa bộ lọc khoảng giá"
                    onClick={() => {
                      setPriceFilter("all");
                      setPageIndex(1);
                    }}
                    className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              )}

              {categoryFilter !== "all" && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
                  Cấu trúc: <strong className="text-[#001743]">{selectedCategory.label}</strong>
                  <button
                    type="button"
                    aria-label="Xóa bộ lọc cấu trúc số"
                    onClick={() => {
                      setCategoryFilter("all");
                      setPageIndex(1);
                    }}
                    className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              )}

              {typeFilter !== "all" && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
                  Kiểu đấu giá:{" "}
                  <strong className="text-[#001743]">
                    {typeFilter === "english" ? "Kiểu Anh" : "Kiểu Hà Lan"}
                  </strong>
                  <button
                    type="button"
                    aria-label="Xóa bộ lọc kiểu đấu giá"
                    onClick={() => {
                      setTypeFilter("all");
                      setPageIndex(1);
                    }}
                    className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              )}

              {sortBy !== "default" && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
                  Sắp xếp: <strong className="text-[#001743]">{selectedSort.label}</strong>
                  <button
                    type="button"
                    aria-label="Xóa sắp xếp"
                    onClick={() => {
                      setSortBy("default");
                      setPageIndex(1);
                    }}
                    className="cursor-pointer rounded-full p-0.5 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </span>
              )}

              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-semibold text-slate-600 hover:text-[#001743] cursor-pointer underline ml-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25 rounded"
              >
                Xóa tất cả
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ═══ 3. RESULTS BAR ═══════════════════════════════════ */}
      <div className="mx-auto max-w-[1180px] w-full px-3 sm:px-6 pt-4 pb-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-600">
            {debouncedKeyword ? (
              <span>
                Tìm thấy <strong className="text-[#001743] tabular-nums">{totalCount}</strong> phiên phù hợp với &quot;
                <strong className="font-mono text-[#001743]">{debouncedKeyword}</strong>&quot;
              </span>
            ) : (
              <span>
                Hiển thị <strong className="text-[#001743] tabular-nums">{auctions.length}</strong> /{" "}
                <strong className="text-[#001743] tabular-nums">{totalCount}</strong> phiên đấu giá
              </span>
            )}
            {loading && (
              <span className="ml-2 inline-flex items-center gap-1 text-[#4C5FD5]">
                <RotateCcw size={13} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Đang làm mới...
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ═══ 4. MAIN AUCTION GRID ═════════════════════════════ */}
      <section aria-label="Danh sách phiên đấu giá" className="mx-auto max-w-[1180px] w-full px-3 sm:px-6 pt-3 pb-4">
        <AuctionRulesModal open={guideOpen} onClose={() => setGuideOpen(false)} />

        {error && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 p-4">
            <div className="text-sm text-rose-800">
              <strong>Lỗi tải dữ liệu:</strong> {error}
            </div>
            <button
              type="button"
              onClick={loadAuctions}
              className="inline-flex h-10 cursor-pointer items-center rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
            >
              Thử lại
            </button>
          </div>
        )}

        {loading ? (
          /* Skeletons */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="min-h-[212px] rounded-[14px] border border-[rgba(0,23,67,0.08)] bg-white p-5 animate-pulse motion-reduce:animate-none flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="h-4 w-32 rounded bg-slate-200" />
                  <div className="h-5 w-20 rounded-full bg-slate-200" />
                </div>
                <div className="my-4 space-y-2">
                  <div className="h-7 w-44 rounded-lg bg-slate-200" />
                  <div className="h-4 w-32 rounded-md bg-slate-100" />
                </div>
                <div className="border-t border-slate-100 pt-3 flex justify-between items-end">
                  <div className="space-y-1.5">
                    <div className="h-3 w-20 rounded bg-slate-100" />
                    <div className="h-6 w-32 rounded-lg bg-slate-200" />
                  </div>
                  <div className="h-4 w-24 rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : auctions.length === 0 ? (
          /* Empty State */
          <div className="mx-auto max-w-md rounded-2xl border border-[rgba(0,23,67,0.08)] bg-white p-8 sm:p-10 text-center">
            <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-[#f1f3ff] text-[#001743]">
              <Search size={24} aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-[#001743] mb-1.5">
              {debouncedKeyword
                ? `Không có phiên đấu giá cho "${debouncedKeyword}"`
                : "Không có phiên đấu giá nào phù hợp"}
            </h2>
            <p className="mx-auto max-w-xs text-sm text-slate-500 mb-5 leading-relaxed">
              {debouncedKeyword
                ? "Thử tìm kiếm với số thuê bao khác hoặc xóa bớt tiêu chí lọc."
                : "Hiện tại chưa có phiên nào đáp ứng tất cả bộ lọc bạn chọn."}
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#001743] hover:bg-[#00266B] px-5 text-sm font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Xem toàn bộ các phiên</span>
            </button>
          </div>
        ) : (
          /* Cards Grid (3 cols desktop, 2 cols tablet, 1 col mobile) */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {auctions.map((item) => (
              <SimAuctionCard key={item.id} data={toCardData(item, nowMs)} nowMs={nowMs} />
            ))}
          </div>
        )}

        {/* ═══ 5. PAGINATION ═══════════════════════════════════ */}
        {!loading && totalPages > 1 && (
          <nav aria-label="Phân trang danh sách phiên đấu giá" className="mt-10 flex flex-wrap justify-center items-center gap-2">
            <button
              type="button"
              onClick={() => setPageIndex((p) => Math.max(1, p - 1))}
              disabled={pageIndex <= 1}
              className={`inline-flex h-10 min-h-[40px] items-center gap-1 rounded-xl border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25 ${
                pageIndex <= 1
                  ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
                  : "border-slate-200 bg-white text-[#001743] hover:bg-slate-50 cursor-pointer"
              }`}
            >
              <ChevronLeft size={15} aria-hidden="true" />
              <span>Trước</span>
            </button>

            <div className="flex items-center gap-1.5">
              {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                let pageNum: number;
                if (totalPages <= 7) {
                  pageNum = i + 1;
                } else if (pageIndex <= 4) {
                  pageNum = i + 1;
                } else if (pageIndex >= totalPages - 3) {
                  pageNum = totalPages - 6 + i;
                } else {
                  pageNum = pageIndex - 3 + i;
                }
                const isCurrent = pageIndex === pageNum;
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setPageIndex(pageNum)}
                    aria-current={isCurrent ? "page" : undefined}
                    aria-label={`Trang ${pageNum}`}
                    className={`grid h-10 w-10 min-w-[40px] place-items-center rounded-xl text-sm font-semibold tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25 ${
                      isCurrent
                        ? "bg-[#001743] text-white"
                        : "border border-transparent text-slate-600 hover:border-slate-200 hover:bg-white"
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setPageIndex((p) => Math.min(totalPages, p + 1))}
              disabled={pageIndex >= totalPages}
              className={`inline-flex h-10 min-h-[40px] items-center gap-1 rounded-xl border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5]/25 ${
                pageIndex >= totalPages
                  ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
                  : "border-slate-200 bg-white text-[#001743] hover:bg-slate-50 cursor-pointer"
              }`}
            >
              <span>Sau</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </nav>
        )}
      </section>
    </div>
  );
}
