"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Users } from "lucide-react";
import AuctionHelpPopover from "./AuctionHelpPopover";
import SimNumber from "./SimNumber";

export interface SimAuctionCardData {
  id: string;
  simNumber: string;
  carrier: "Viettel" | "Mobifone" | "Vinaphone" | "Vietnamobile" | string;
  type?: "english" | "dutch" | "sealed" | string;
  status?: "live" | "upcoming" | "ended" | string;
  currentPrice: number;
  startPrice?: number;
  bidCount?: number;
  startTime?: Date | string;
  endTime?: Date | string;
  finalPrice?: number;
  dutchNextPrice?: number | null;
  dutchIsFloorReached?: boolean;
  rhythmName?: string;
  category?: string;
  featuredReason?: string;
  seller?: string;
  minBidStep?: number;
  maxStepMultiplier?: number;
  extensionDurationSeconds?: number;
  dutchDecreaseAmount?: number;
  dutchDecreaseIntervalSeconds?: number;
  reservePrice?: number;
  registrationStartTime?: string;
  registrationEndTime?: string;
  cancelled?: boolean;
}

export interface SimAuctionCardProps {
  data: SimAuctionCardData;
  featured?: boolean;
  nowMs?: number;
}

const CARRIER_CONFIG: Record<"viettel" | "mobifone" | "vinaphone" | "vietnamobile", { dot: string; label: string }> = {
  viettel: { dot: "#E4011E", label: "Viettel" },
  mobifone: { dot: "#0284C7", label: "MobiFone" },
  vinaphone: { dot: "#2563EB", label: "VinaPhone" },
  vietnamobile: { dot: "#EA580C", label: "Vietnamobile" },
};

function resolveCarrierInfo(rawCarrier?: string): { dot: string; label: string } {
  const normalized = (rawCarrier || "").trim().toLowerCase();
  if (normalized.includes("viettel")) return CARRIER_CONFIG.viettel;
  if (normalized.includes("mobi")) return CARRIER_CONFIG.mobifone;
  if (normalized.includes("vina")) return CARRIER_CONFIG.vinaphone;
  if (normalized.includes("vietnamobile") || normalized.includes("vnm")) return CARRIER_CONFIG.vietnamobile;
  return {
    dot: "#64748B",
    label: rawCarrier?.trim() || "Nhà mạng",
  };
}


function parseMs(value?: Date | string): number | null {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

function formatStartTimeLabel(startMs: number | null, nowMs: number | null): string {
  if (startMs === null) return "Sắp mở phiên";
  const d = new Date(startMs);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  if (nowMs !== null) {
    const nowDate = new Date(nowMs);
    const sameDay =
      d.getFullYear() === nowDate.getFullYear() &&
      d.getMonth() === nowDate.getMonth() &&
      d.getDate() === nowDate.getDate();
    if (sameDay) {
      return `Bắt đầu lúc ${hh}:${mm} hôm nay`;
    }
  }
  const dd = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  return `Bắt đầu lúc ${hh}:${mm} · ${dd}/${mo}`;
}

function formatLiveRemainingLabel(endMs: number | null, nowMs: number | null): string {
  if (nowMs === null || endMs === null) return "Đang mở phiên";
  const diff = endMs - nowMs;
  if (diff <= 0) return "Đã kết thúc";
  const totalMinutes = Math.floor(diff / 60_000);
  if (diff >= 24 * 3_600_000) {
    const days = Math.floor(diff / (24 * 3_600_000));
    const hours = Math.floor((diff % (24 * 3_600_000)) / 3_600_000);
    return `Còn ${days} ngày ${hours} giờ`;
  }
  if (diff >= 3_600_000) {
    const hours = Math.floor(diff / 3_600_000);
    const minutes = Math.floor((diff % 3_600_000) / 60_000);
    return `Còn ${hours} giờ ${minutes} phút`;
  }
  if (totalMinutes >= 1) {
    return `Còn ${totalMinutes} phút`;
  }
  return "Dưới 1 phút";
}

export const SimAuctionCard: React.FC<SimAuctionCardProps> = ({ data, nowMs }) => {
  const [mountedNowMs, setMountedNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (nowMs !== undefined) return;
    setMountedNowMs(Date.now());
  }, [nowMs]);

  const effectiveNowMs = nowMs ?? mountedNowMs;
  const startMs = parseMs(data.startTime);
  const endMs = parseMs(data.endTime);

  // Resolve status safely against live clock when available
  let resolvedStatus: "live" | "upcoming" | "ended";
  if (data.status === "ended" || (effectiveNowMs !== null && endMs !== null && endMs <= effectiveNowMs)) {
    resolvedStatus = "ended";
  } else if (data.status === "upcoming" || (effectiveNowMs !== null && startMs !== null && effectiveNowMs < startMs)) {
    resolvedStatus = "upcoming";
  } else if (data.status === "live") {
    resolvedStatus = "live";
  } else {
    resolvedStatus = "ended";
  }

  const carrierInfo = resolveCarrierInfo(data.carrier);
  const typeLabel =
    data.type === "english"
      ? "Đấu giá Anh"
      : data.type === "dutch"
        ? "Đấu giá Hà Lan"
        : data.type === "sealed"
          ? "Đấu giá kín"
          : null;

  const registrationStartMs = parseMs(data.registrationStartTime);
  const registrationEndMs = parseMs(data.registrationEndTime);
  const registrationOpen = resolvedStatus === "upcoming" && effectiveNowMs !== null && registrationStartMs !== null && registrationEndMs !== null && effectiveNowMs >= registrationStartMs && effectiveNowMs < registrationEndMs;
  const registrationClosed = resolvedStatus === "upcoming" && effectiveNowMs !== null && registrationEndMs !== null && effectiveNowMs >= registrationEndMs;

  // Real-data-only metadata (no "SIM VIP" or "Mã: ..." fallback)
  const rawCategory = data.rhythmName || data.category || data.featuredReason;
  const trimmedCategory = rawCategory?.trim() || "";
  const cleanCategory =
    trimmedCategory !== "" &&
    trimmedCategory !== "---" &&
    !/^Mã:\s*/i.test(trimmedCategory) &&
    !/^sim\s*vip$/i.test(trimmedCategory)
      ? trimmedCategory
      : null;

  const showBidCount = typeof data.bidCount === "number" && data.bidCount > 0;

  // Status-specific pricing & time copy (no seconds on listing)
  let priceLabel = "Giá hiện tại";
  let displayPrice = data.currentPrice;
  let secondaryPriceNote: string | null = null;
  let timeLabel = "";

  if (resolvedStatus === "upcoming") {
    priceLabel = "Giá khởi điểm";
    displayPrice = data.startPrice ?? data.currentPrice;
    secondaryPriceNote = null;
    timeLabel = formatStartTimeLabel(startMs, effectiveNowMs);
    if (registrationOpen) timeLabel = `Hạn đăng ký: ${new Date(registrationEndMs!).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}`;
    else if (!registrationClosed && registrationStartMs !== null) timeLabel = `Mở đăng ký: ${new Date(registrationStartMs).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}`;
  } else if (resolvedStatus === "live") {
    priceLabel = "Giá hiện tại";
    displayPrice = data.currentPrice;
    if (data.type === "dutch") {
      priceLabel = "Giá mua hiện tại";
      if (data.dutchIsFloorReached) {
        secondaryPriceNote = "Đã chạm giá sàn";
      } else if (typeof data.dutchNextPrice === "number" && data.dutchNextPrice > 0) {
        secondaryPriceNote = `Kế tiếp: ${data.dutchNextPrice.toLocaleString("vi-VN")} ₫`;
      } else if (typeof data.startPrice === "number" && data.startPrice > 0) {
        secondaryPriceNote = `Khởi điểm: ${data.startPrice.toLocaleString("vi-VN")} ₫`;
      }
    } else if (typeof data.startPrice === "number" && data.startPrice > 0) {
      secondaryPriceNote = `Khởi điểm: ${data.startPrice.toLocaleString("vi-VN")} ₫`;
    }
    timeLabel = formatLiveRemainingLabel(endMs, effectiveNowMs);
    if (data.type === "dutch" && !data.dutchIsFloorReached && effectiveNowMs !== null && startMs !== null && endMs !== null && (data.dutchDecreaseIntervalSeconds ?? 0) > 0) {
      const interval = data.dutchDecreaseIntervalSeconds! * 1000;
      const nextDrop = startMs + (Math.floor((effectiveNowMs - startMs) / interval) + 1) * interval;
      if (nextDrop < endMs) timeLabel = `Giảm tiếp: ${new Date(nextDrop).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    }
  } else {
    const hasFinalPrice = typeof data.finalPrice === "number" && data.finalPrice > 0;
    const hasBids = typeof data.bidCount === "number" && data.bidCount > 0;
    priceLabel = hasFinalPrice ? "Giá chốt" : hasBids ? "Giá cuối phiên" : "Giá khởi điểm";
    displayPrice = hasFinalPrice
      ? (data.finalPrice as number)
      : hasBids
        ? data.currentPrice
        : (data.startPrice ?? data.currentPrice);
    secondaryPriceNote = !hasFinalPrice && !hasBids ? "Chưa có giá chốt" : null;
    timeLabel = "Đã kết thúc";
  }

  if (data.cancelled) {
    priceLabel = "Giá khởi điểm";
    displayPrice = data.startPrice ?? data.currentPrice;
    secondaryPriceNote = null;
  }
  const hasNumericPrice = typeof displayPrice === "number" && Number.isFinite(displayPrice);
  const formattedDisplayPrice = hasNumericPrice ? displayPrice.toLocaleString("vi-VN") : "---";

  // Informative price-change motion (180–240ms + brief delta)
  const prevIdRef = useRef<string>(data.id);
  const prevPriceRef = useRef<number>(displayPrice);
  const [priceDelta, setPriceDelta] = useState<number | null>(null);
  const [isPriceUpdating, setIsPriceUpdating] = useState(false);

  useEffect(() => {
    if (prevIdRef.current !== data.id) {
      prevIdRef.current = data.id;
      prevPriceRef.current = displayPrice;
      setPriceDelta(null);
      setIsPriceUpdating(false);
      return;
    }

    if (prevPriceRef.current !== displayPrice && Number.isFinite(displayPrice) && Number.isFinite(prevPriceRef.current)) {
      const diff = displayPrice - prevPriceRef.current;
      prevPriceRef.current = displayPrice;
      setPriceDelta(diff);
      setIsPriceUpdating(true);
      const tHighlight = setTimeout(() => setIsPriceUpdating(false), 600);
      const tDelta = setTimeout(() => setPriceDelta(null), 2400);
      return () => {
        clearTimeout(tHighlight);
        clearTimeout(tDelta);
      };
    }
  }, [data.id, displayPrice]);

  // Bottom timeline progress bar
  let timelineProgressPct = 0;
  if (resolvedStatus === "ended") {
    timelineProgressPct = 100;
  } else if (resolvedStatus === "live" && effectiveNowMs !== null && endMs !== null) {
    if (startMs !== null && endMs > startMs) {
      const total = endMs - startMs;
      const elapsed = Math.max(0, Math.min(total, effectiveNowMs - startMs));
      timelineProgressPct = Math.round((elapsed / total) * 1000) / 10;
    } else {
      const remaining = Math.max(0, endMs - effectiveNowMs);
      const inferredDuration = remaining > 24 * 3_600_000 ? remaining * 1.5 : 24 * 3_600_000;
      const pct = ((inferredDuration - remaining) / inferredDuration) * 100;
      timelineProgressPct = Math.round(Math.min(96, Math.max(8, pct)) * 10) / 10;
    }
  }

  // Active Dutch next-drop marker on timeline track (no whole-card flashing)
  let dutchNextDropPct: number | null = null;
  if (
    resolvedStatus === "live" &&
    data.type === "dutch" &&
    !data.dutchIsFloorReached &&
    data.dutchDecreaseIntervalSeconds &&
    data.dutchDecreaseIntervalSeconds > 0 &&
    effectiveNowMs !== null &&
    startMs !== null &&
    endMs !== null &&
    endMs > startMs
  ) {
    const intervalMs = data.dutchDecreaseIntervalSeconds * 1000;
    const elapsedMs = Math.max(0, effectiveNowMs - startMs);
    const nextDropMs = startMs + (Math.floor(elapsedMs / intervalMs) + 1) * intervalMs;
    if (nextDropMs < endMs) {
      dutchNextDropPct = Math.round(((nextDropMs - startMs) / (endMs - startMs)) * 1000) / 10;
    }
  }

  const statusBadgeLabel =
    data.cancelled ? "Đã hủy" : resolvedStatus === "live" ? "Đang diễn ra" : registrationOpen ? "Đang nhận đăng ký" : registrationClosed ? "Đã đóng đăng ký" : resolvedStatus === "upcoming" ? "Sắp mở đăng ký" : "Đã kết thúc";
  const statusBadgeClass =
    resolvedStatus === "live"
      ? "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700"
      : resolvedStatus === "upcoming"
        ? "inline-flex shrink-0 items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800"
        : "inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600";

  const priceFigureClassName = `sim-price-value text-[19px] font-bold tabular-nums leading-tight ${
    isPriceUpdating
      ? `sim-price-value--changed ${priceDelta !== null && priceDelta < 0 ? "text-amber-700" : "text-emerald-700"}`
      : "text-[#001743]"
  }`;

  const deltaPillClassName = `sim-price-delta ${
    priceDelta !== null && priceDelta < 0 ? "sim-price-delta--down" : "sim-price-delta--up"
  }`;

  return (
    <article className="sim-phieu-card group/card relative rounded-2xl shadow-[0_4px_16px_rgba(0,23,67,.05)] hover:shadow-[0_12px_26px_rgba(0,23,67,.09)] flex min-h-[212px] flex-col justify-between transition-transform duration-200 ease-out hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      {/* Layer 0: Visual Phiếu SIM shell (chamfered 1px border + bg-white + bottom timeline bar) */}
      <div
        aria-hidden="true"
        className="sim-phieu-shell pointer-events-none absolute inset-0 bg-[#E2E7F2] transition-colors duration-200 group-hover/card:bg-[#4C5FD5] group-focus-within/card:bg-[#4C5FD5] motion-reduce:transition-none"
      >
        <div className="sim-phieu-inner relative h-full w-full overflow-hidden bg-white">
          <div className="absolute inset-x-0 top-0 h-[3px] bg-[#001743]" />
          <div className="sim-timeline-track absolute inset-x-0 bottom-0">
            {timelineProgressPct > 0 && (
              <div
                className={`sim-timeline-fill ${resolvedStatus === "ended" ? "bg-slate-300" : "bg-[#001743]"}`}
                style={{ width: `${timelineProgressPct}%` }}
              />
            )}
            {dutchNextDropPct !== null && (
              <span className="sim-timeline-marker" style={{ left: `${dutchNextDropPct}%` }} />
            )}
          </div>
        </div>
      </div>

      {/* Layer 1: Card Content (unclipped for accessible stretched-link focus ring) */}
      <div className="relative flex flex-1 flex-col justify-between p-5">
        {/* Row 1: Carrier · Type + Help Popover (z-10) | Status-only badge */}
        <div className="flex items-start justify-between gap-2.5 pr-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] leading-snug">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#001743]">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: carrierInfo.dot }}
              />
              {carrierInfo.label}
            </span>
            {typeLabel && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-medium text-slate-600">{typeLabel}</span>
              </>
            )}
            {(data.type === "english" || data.type === "dutch") && (
              <AuctionHelpPopover
                topic={data.type === "dutch" ? "dutch" : "english"}
                className="relative z-10 ml-0.5"
              />
            )}
          </div>

          <span className={statusBadgeClass}>
            {resolvedStatus === "live" && (
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            )}
            {statusBadgeLabel}
          </span>
        </div>

        {/* Row 2: SIM Number (largest, stretched <Link>) + Real Category & Bid Count */}
        <div className="my-4">
          <h3 className="m-0">
            <Link
              href={`/auctions/${data.id}`}
              className="sim-card-link inline-block font-sans text-[24px] leading-[1.15] font-extrabold tracking-[-0.02em] text-[#001743] tabular-nums transition-colors duration-150 group-hover/card:text-[#0b2a6b] after:absolute after:inset-0 after:z-0 after:rounded-[14px] after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-[#4C5FD5] focus-visible:after:ring-offset-2 motion-reduce:transition-none"
            >
              <SimNumber value={data.simNumber} />
            </Link>
          </h3>

          {(cleanCategory || showBidCount) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-slate-600">
              {cleanCategory && <span className="font-medium text-slate-700">{cleanCategory}</span>}
              {cleanCategory && showBidCount && (
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
              )}
              {showBidCount && (
                <span className="inline-flex items-center gap-1 tabular-nums text-slate-500">
                  <Users size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
                  {data.bidCount} lượt trả giá
                </span>
              )}
            </div>
          )}
        </div>

        {/* Row 3: Status-aware Price (2nd largest) + Time (no seconds) */}
        <div className="flex items-end justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="min-w-0">
            <span className="block text-[12px] font-medium text-slate-500">{priceLabel}</span>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
              <span className={priceFigureClassName}>
                {formattedDisplayPrice}
                {hasNumericPrice && (
                  <span className="ml-0.5 text-[13px] font-semibold text-slate-500">₫</span>
                )}
              </span>
              {priceDelta !== null && priceDelta !== 0 && (
                <span className={deltaPillClassName}>
                  {priceDelta > 0 ? "+" : ""}
                  {priceDelta.toLocaleString("vi-VN")} ₫
                </span>
              )}
            </div>
            {secondaryPriceNote && (
              <span className="mt-0.5 block truncate text-[12px] text-slate-500 tabular-nums">
                {secondaryPriceNote}
              </span>
            )}
          </div>

          <div className="shrink-0 text-right">
            <span className="block max-w-36 text-[12px] font-medium text-slate-500 tabular-nums">{data.cancelled ? "Phiên đã hủy" : timeLabel}</span>
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <Link href={`/auctions/${data.id}`} className="relative z-10 inline-flex min-h-11 items-center justify-center rounded-lg bg-[#001743] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#153569] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 motion-reduce:transition-none" aria-label={`${data.cancelled ? "Xem phiên" : resolvedStatus === "live" ? "Vào phiên" : registrationOpen ? "Xem và đăng ký" : resolvedStatus === "ended" ? "Xem kết quả" : "Xem phiên"} ${data.simNumber}`}>
            {data.cancelled ? "Xem phiên" : resolvedStatus === "live" ? "Vào phiên" : registrationOpen ? "Xem & đăng ký" : resolvedStatus === "ended" ? "Xem kết quả" : "Xem phiên"}
          </Link>
        </div>
      </div>
    </article>
  );
};

export default SimAuctionCard;
