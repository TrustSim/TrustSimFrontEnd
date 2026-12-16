/* AuctionDetailPage · Visual hierarchy aligned with SimAuctionCard (SIM → status → price/time → action → history → rules) */
"use client";

import SigningSetupNotice from "@/components/signing/SigningSetupNotice";
import React, { useState, useEffect, useRef, use, useMemo } from "react";
import Link from "next/link";
import AuctionAlertManager from '@/components/auction/AuctionAlertManager';
import Navbar from "@/components/layout/Navbar";
import { auctionService, AuctionDto, BidDto, PendingSettlementDto } from "@/services/auctionService";
import { auctionHubService } from "@/services/auctionHubService";
import { authService } from "@/services/authService";
import { AuthResponseDto } from "@/types/auth";
import { walletService } from "@/services/walletService";
import type { WalletDto } from "@/types/wallet";
import { ToastContainer, ToastMessage } from "@/components/ui/Toast";
import AuctionHelpPopover from "@/components/ui/AuctionHelpPopover";
import { DepositModal } from "@/components/wallet/DepositModal";
import { getWalletStatusMeta } from "@/components/wallet/walletFormatters";
import PostAuctionSettlementTerminal from "@/components/auction/PostAuctionSettlementTerminal";
import { getCarrierColor } from "@/services/simService";
import { BidSortBy } from "@/types/api-filters";
import {
  ArrowLeft,
  RefreshCw,
  AlertTriangle,
  Copy,
  Check,
  X,
  ChevronDown,
  ChevronUp,
  BadgeCheck,
} from "lucide-react";

/* ─── Formatters ─────────────────────────────────────────── */
const formatPrice = (amount?: number) => {
  if (amount === undefined || amount === null || Number.isNaN(amount)) return "0 ₫";
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
};

const formatSimNumber = (phone?: string) => {
  const clean = (phone || "").replace(/\D/g, "");
  if (clean.length === 10) return `${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
  if (clean.length === 11) return `${clean.slice(0, 4)} ${clean.slice(4, 7)} ${clean.slice(7)}`;
  return phone?.trim() || "---";
};

const formatDateTime = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const time = d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const date = d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
  return `${time} · ${date}`;
};

const sortAndMergeBids = (items: BidDto[]) => {
  const unique = new Map<string, BidDto>();
  for (const bid of items) {
    const key = String(bid.id || `${bid.userAccountId}-${bid.placedAt}-${bid.bidAmount}`);
    if (!unique.has(key)) unique.set(key, bid);
  }
  return [...unique.values()]
    .sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime())
    .map((bid, index) => ({ ...bid, status: index === 0 ? "WINNING" : "OUTBID" }));
};

/* ─── Collapsible Rules Panel ────────────────────────────── */
function CollapsiblePanel({
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-2xl border border-[#E2E7F2] bg-white overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-slate-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4C5FD5] cursor-pointer"
      >
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold text-[#001743]">{title}</h2>
          {summary && !open && (
            <p className="mt-0.5 text-[13px] text-slate-500 truncate">{summary}</p>
          )}
        </div>
        {open ? (
          <ChevronUp size={18} className="shrink-0 text-slate-500" aria-hidden="true" />
        ) : (
          <ChevronDown size={18} className="shrink-0 text-slate-500" aria-hidden="true" />
        )}
      </button>
      {open && <div className="border-t border-slate-100 px-5 py-4">{children}</div>}
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════ */
export default function AuctionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const auctionId = resolvedParams.id;

  const [auction, setAuction] = useState<AuctionDto | null>(null);
  const [bids, setBids] = useState<BidDto[]>([]);
  const [bidPageIndex, setBidPageIndex] = useState(1);
  const [bidTotalCount, setBidTotalCount] = useState(0);
  const [bidTotalPages, setBidTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [bidding, setBidding] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [acceptingDutchBuy, setAcceptingDutchBuy] = useState(false);
  const [bidAmountInput, setBidAmountInput] = useState<string>("");
  const [inputError, setInputError] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const isDutch = useMemo(() => {
    if (!auction) return false;
    return (
      auction.auctionType === "DUTCH" ||
      String(auction.auctionType) === "1" ||
      (auction as unknown as { auctionType?: number }).auctionType === 1
    );
  }, [auction]);

  const [currentUser, setCurrentUser] = useState<AuthResponseDto | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);

  useEffect(() => {
    const syncAuth = () => {
      const user = authService.getUser();
      setCurrentUser(user);
      setIsLoggedIn(Boolean(user && user.userId));
    };
    syncAuth();
    window.addEventListener("trustsim_auth_change", syncAuth);
    window.addEventListener("storage", syncAuth);
    return () => {
      window.removeEventListener("trustsim_auth_change", syncAuth);
      window.removeEventListener("storage", syncAuth);
    };
  }, []);

  /* ─── Informative Price-Change Motion (180–240ms + brief delta) ─── */
  const [priceDelta, setPriceDelta] = useState<number | null>(null);
  const [isPriceUpdating, setIsPriceUpdating] = useState(false);
  const prevPriceRef = useRef<number | null>(null);

  useEffect(() => {
    if (auction?.currentPrice === undefined || auction?.currentPrice === null) return;
    if (prevPriceRef.current === null) {
      prevPriceRef.current = auction.currentPrice;
      return;
    }
    if (prevPriceRef.current !== auction.currentPrice) {
      const diff = auction.currentPrice - prevPriceRef.current;
      prevPriceRef.current = auction.currentPrice;
      setPriceDelta(diff);
      setIsPriceUpdating(true);
      const tHighlight = window.setTimeout(() => setIsPriceUpdating(false), 220);
      const tDelta = window.setTimeout(() => setPriceDelta(null), 2600);
      return () => {
        window.clearTimeout(tHighlight);
        window.clearTimeout(tDelta);
      };
    }
  }, [auction?.currentPrice]);

  const [antiSnipingFlash, setAntiSnipingFlash] = useState(false);
  const [newestBidId, setNewestBidId] = useState<string | null>(null);
  const previousEndAtRef = useRef<string | null>(null);

  /* ─── Real-time 1-Second Clock (detail page shows seconds) ─── */
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, []);

  const [mySettlement, setMySettlement] = useState<PendingSettlementDto | null>(null);
  const [wallet, setWallet] = useState<WalletDto | null>(null);
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [depositInitialAmount, setDepositInitialAmount] = useState<number | null>(null);
  const [dutchConfirmModalOpen, setDutchConfirmModalOpen] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const addToast = (toast: Omit<ToastMessage, "id">) => {
    const id = Date.now().toString() + Math.random().toString(36).substring(2, 5);
    setToasts((prev) => [...prev, { ...toast, id }]);
  };
  const removeToast = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  /* ─── Data Loading ─────────────────────────────────────── */
  const fetchAuctionData = async (isBackground: boolean = false) => {
    try {
      if (!isBackground) setLoading(true);
      const [auctionData, bidsData] = await Promise.all([
        auctionService.getAuctionById(auctionId),
        auctionService.getAuctionBids(auctionId, {
          pageIndex: bidPageIndex,
          pageSize: 10,
          sortBy: BidSortBy.PlacedAt,
          sortOrder: "Desc",
        }),
      ]);

      setAuction((prev) => {
        if (prev && prev.auctionStatus === "ACTIVE" && auctionData.auctionType !== "DUTCH") {
          const previousEnd = new Date(prev.endAt).getTime();
          const nextEnd = new Date(auctionData.endAt).getTime();
          if (Number.isFinite(previousEnd) && Number.isFinite(nextEnd) && nextEnd < previousEnd) {
            return { ...auctionData, endAt: prev.endAt };
          }
        }
        return auctionData;
      });

      if (previousEndAtRef.current && previousEndAtRef.current !== auctionData.endAt) {
        setAntiSnipingFlash(true);
        window.setTimeout(() => setAntiSnipingFlash(false), 4500);
      }
      previousEndAtRef.current = auctionData.endAt;

      setBidTotalCount(bidsData.totalCount);
      setBidTotalPages(Math.max(bidsData.totalPages, 1));
      if (bidsData.items.length > 0) {
        const sortedBids = sortAndMergeBids(bidsData.items);
        setBids((prev) => {
          if (prev.length > 0 && sortedBids[0].id !== prev[0]?.id) {
            setNewestBidId(sortedBids[0].id);
            window.setTimeout(() => setNewestBidId(null), 3000);
          }
          return sortedBids;
        });
      } else {
        setBids([]);
      }

      if (authService.isAuthenticated()) {
        try {
          const [settlements, myWallet] = await Promise.all([
            auctionService.getPendingSettlements({ keyword: auctionId, pageSize: 20 }).catch(() => null),
            walletService.getMyWallet().catch(() => null),
          ]);
          const match = settlements?.items.find(
            (s) => s.auctionId.toLowerCase() === auctionId.toLowerCase()
          );
          setMySettlement(match || null);
          if (myWallet) setWallet(myWallet);
        } catch {
          // Ignore background wallet/settlement sync error
        }
      } else {
        setMySettlement(null);
        setWallet(null);
      }

      if (!isBackground) {
        const isDutchAuction =
          auctionData.auctionType === "DUTCH" ||
          String(auctionData.auctionType) === "1" ||
          (auctionData as unknown as { auctionType?: number }).auctionType === 1;
        if (!isDutchAuction) {
          const nextPrice = auctionData.currentPrice + (auctionData.minBidStep || 500_000);
          setBidAmountInput(nextPrice.toLocaleString("vi-VN"));
        } else {
          setBidAmountInput(auctionData.currentPrice.toLocaleString("vi-VN"));
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Vui lòng kiểm tra đường truyền.";
      if (!isBackground) {
        addToast({ type: "error", title: "Không thể tải phiên đấu giá", message });
      }
    } finally {
      if (!isBackground) setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAuctionData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auctionId, bidPageIndex]);

  useEffect(() => {
    const refreshBids = async () => {
      try {
        const nextBids = await auctionService.getAuctionBids(auctionId, {
          pageIndex: bidPageIndex,
          pageSize: 10,
          sortBy: BidSortBy.PlacedAt,
          sortOrder: "Desc",
        });
        setBids(sortAndMergeBids(nextBids.items));
        setBidTotalCount(nextBids.totalCount);
        setBidTotalPages(Math.max(nextBids.totalPages, 1));
      } catch {
        // Silent background recovery
      }
    };
    const interval = window.setInterval(refreshBids, 5000);
    return () => window.clearInterval(interval);
  }, [auctionId, bidPageIndex]);

  const minBidStepRef = useRef<number>(auction?.minBidStep || 500_000);
  const isDutchRef = useRef<boolean>(isDutch);

  useEffect(() => {
    if (auction?.minBidStep) minBidStepRef.current = auction.minBidStep;
  }, [auction?.minBidStep]);

  useEffect(() => {
    isDutchRef.current = isDutch;
  }, [isDutch]);

  /* ─── SignalR Real-time ────────────────────────────────── */
  useEffect(() => {
    let isSubscribed = true;

    auctionHubService.onNewBid((newBid, newCurrentPrice, totalBidsCount) => {
      if (!isSubscribed) return;

      const rawBid = newBid as unknown as Record<string, unknown>;
      const bidId = String(newBid.id || rawBid.Id || `bid-${Date.now()}`);
      const bidAmount = Number(newBid.bidAmount ?? rawBid.BidAmount ?? newCurrentPrice);
      const placedAt = String(newBid.placedAt || rawBid.PlacedAt || new Date().toISOString());
      const userNameMasked = String(newBid.userNameMasked || rawBid.UserNameMasked || "Ẩn danh");
      const currentPriceVal = Number(newCurrentPrice ?? bidAmount);

      const normalizedBid: BidDto = {
        id: bidId,
        auctionId: String(newBid.auctionId || rawBid.AuctionId || auctionId),
        participantId: String(newBid.participantId || rawBid.ParticipantId || ""),
        userAccountId: String(newBid.userAccountId || rawBid.UserAccountId || ""),
        userNameMasked,
        bidAmount,
        placedAt,
        status: String(newBid.status || rawBid.Status || "ACCEPTED"),
      };

      setAuction((prev) => {
        if (!prev) return null;
        const nextTotalBids =
          typeof totalBidsCount === "number" && totalBidsCount > 0
            ? totalBidsCount
            : (prev.totalBids || 0) + 1;
        return {
          ...prev,
          currentPrice: currentPriceVal,
          totalBids: nextTotalBids,
        };
      });

      setBids((prev) => sortAndMergeBids([normalizedBid, ...prev]));
      setNewestBidId(normalizedBid.id);
      window.setTimeout(() => setNewestBidId(null), 3000);

      const step = minBidStepRef.current || 500_000;
      if (!isDutchRef.current) {
        setBidAmountInput((currentPriceVal + step).toLocaleString("vi-VN"));
      } else {
        setBidAmountInput(currentPriceVal.toLocaleString("vi-VN"));
      }
    });

    auctionHubService.onAuctionExtended((newEndAtStr) => {
      if (!isSubscribed) return;
      setAuction((prev) => (prev ? { ...prev, endAt: newEndAtStr } : null));
      setAntiSnipingFlash(true);
      window.setTimeout(() => setAntiSnipingFlash(false), 5000);
      void fetchAuctionData(true);
    });

    auctionHubService.onAuctionStatusChanged((aId, newStatus) => {
      if (!isSubscribed || aId?.toLowerCase() !== auctionId.toLowerCase()) return;
      setAuction((prev) => (prev ? { ...prev, auctionStatus: newStatus as AuctionDto["auctionStatus"] } : null));
      void fetchAuctionData(true);
    });

    auctionHubService.onAuctionEnded(() => {
      if (!isSubscribed) return;
      void fetchAuctionData(true);
    });

    auctionHubService.onAuctionFailed((reason) => {
      if (!isSubscribed) return;
      // Xác nhận lại trạng thái thật từ API trước khi đánh dấu FAILED để tránh race condition khi chuyển phiên nhanh
      void auctionService
        .getAuctionById(auctionId)
        .then((latest) => {
          if (!isSubscribed) return;
          if (String(latest?.auctionStatus || "").toUpperCase() === "FAILED") {
            setAuction(latest);
            if (reason) {
              addToast({
                type: "warning",
                title: "Phiên đấu giá đã kết thúc",
                message: reason,
              });
            }
          }
          void fetchAuctionData(true);
        })
        .catch(() => {
          if (isSubscribed) void fetchAuctionData(true);
        });
    });

    auctionHubService.onPriceDrop((newPrice) => {
      if (!isSubscribed) return;
      setAuction((prev) => (prev ? { ...prev, currentPrice: newPrice } : null));
      setBidAmountInput(newPrice.toLocaleString("vi-VN"));
    });

    auctionHubService.onAuctionNotification(() => {
      if (!isSubscribed) return;
      void fetchAuctionData(true);
    });

    auctionHubService.joinAuction(auctionId).catch((err) => {
      console.warn("[SignalR] Lỗi kết nối phòng đấu giá:", err);
    });

    return () => {
      isSubscribed = false;
      auctionHubService.leaveAuction(auctionId);
      auctionHubService.removeAuctionListeners();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auctionId]);

  /* ─── Phase Derivation ─────────────────────────────────── */
  const startMs = useMemo(() => (auction?.startAt ? new Date(auction.startAt).getTime() : 0), [auction]);
  const endMs = useMemo(() => (auction?.endAt ? new Date(auction.endAt).getTime() : 0), [auction]);

  const isTerminatedInDb = useMemo(() => {
    return (
      auction?.auctionStatus === "END" ||
      auction?.auctionStatus === "CANCELLED" ||
      auction?.auctionStatus === "FAILED"
    );
  }, [auction?.auctionStatus]);

  const isScheduledPhase = useMemo(() => {
    if (isTerminatedInDb || startMs <= 0) return false;
    return now < startMs;
  }, [isTerminatedInDb, startMs, now]);

  const isEndedPhase = useMemo(() => {
    if (isTerminatedInDb) return true;
    if (endMs > 0 && now >= endMs) return true;
    return false;
  }, [isTerminatedInDb, endMs, now]);

  const isActivePhase = !isEndedPhase && !isScheduledPhase;

  useEffect(() => {
    if (!auction || auction.auctionStatus !== "SCHEDULE" || !isActivePhase) return;
    const retry = window.setInterval(() => void fetchAuctionData(true), 3000);
    return () => window.clearInterval(retry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auction?.auctionStatus, isActivePhase, auctionId]);

  const transitionNotifiedRef = useRef<{ toActive?: boolean; toEnd?: boolean }>({});
  useEffect(() => {
    if (isActivePhase && !transitionNotifiedRef.current.toActive) {
      transitionNotifiedRef.current.toActive = true;
      void fetchAuctionData(true);
    }
    if (isEndedPhase && !transitionNotifiedRef.current.toEnd) {
      transitionNotifiedRef.current.toEnd = true;
      void fetchAuctionData(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActivePhase, isEndedPhase]);

  /* ─── Countdowns ───────────────────────────────────────── */
  const scheduledTimeLeft = useMemo(() => {
    if (!isScheduledPhase || startMs <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0 };
    const diff = Math.max(0, startMs - now);
    return {
      days: Math.floor(diff / 86_400_000),
      hours: Math.floor((diff % 86_400_000) / 3_600_000),
      minutes: Math.floor((diff % 3_600_000) / 60_000),
      seconds: Math.floor((diff % 60_000) / 1000),
    };
  }, [isScheduledPhase, startMs, now]);

  const englishTimeLeft = useMemo(() => {
    if (!isActivePhase || endMs <= 0) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0, isUrgentAmber: false, isUrgentRed: false };
    }
    const diff = Math.max(0, endMs - now);
    const days = Math.floor(diff / 86_400_000);
    const hours = Math.floor((diff % 86_400_000) / 3_600_000);
    const minutes = Math.floor((diff % 3_600_000) / 60_000);
    const seconds = Math.floor((diff % 60_000) / 1000);
    return {
      days,
      hours,
      minutes,
      seconds,
      isUrgentAmber: days === 0 && hours === 0 && minutes < 5 && minutes >= 1,
      isUrgentRed: days === 0 && hours === 0 && minutes === 0,
    };
  }, [isActivePhase, endMs, now]);

  const dutchCalc = useMemo(() => {
    if (!auction || !isDutch) {
      return {
        interval: 60,
        decreaseAmount: 0,
        completedCycles: 0,
        secondsRemainingInCycle: 60,
        progressPercent: 100,
        nextPrice: 0,
        isFloorReached: false,
        totalHours: 0,
        totalMinutes: 0,
        totalSeconds: 0,
      };
    }

    const interval =
      auction.dutchDecreaseIntervalSeconds && auction.dutchDecreaseIntervalSeconds > 0
        ? auction.dutchDecreaseIntervalSeconds
        : 60;
    const decreaseAmount = auction.dutchDecreaseAmount || 0;
    const reserve = auction.reservePrice || 0;
    const startPrice = auction.startingPrice || 0;

    if (now < startMs) {
      return {
        interval,
        decreaseAmount,
        completedCycles: 0,
        secondsRemainingInCycle: interval,
        progressPercent: 100,
        nextPrice: Math.max(reserve, startPrice - decreaseAmount),
        isFloorReached: false,
        totalHours: 0,
        totalMinutes: 0,
        totalSeconds: 0,
      };
    }

    const elapsedSeconds = Math.max(0, Math.floor((now - startMs) / 1000));
    const completedCycles = Math.floor(elapsedSeconds / interval);
    const currentCycleElapsed = elapsedSeconds % interval;
    const secondsRemainingInCycle = Math.max(1, interval - currentCycleElapsed);
    const progressPercent = Math.min(100, Math.max(0, ((interval - currentCycleElapsed) / interval) * 100));

    const computedPrice = Math.max(reserve, startPrice - completedCycles * decreaseAmount);
    const isFloorReached = auction.dutchIsFloorReached ?? computedPrice <= reserve;
    const nextPrice =
      auction.dutchNextPrice ?? (isFloorReached ? reserve : Math.max(reserve, computedPrice - decreaseAmount));

    const diffToEnd = Math.max(0, endMs - now);
    return {
      interval,
      decreaseAmount,
      completedCycles,
      secondsRemainingInCycle,
      progressPercent,
      nextPrice,
      isFloorReached,
      totalHours: Math.floor(diffToEnd / 3_600_000),
      totalMinutes: Math.floor((diffToEnd % 3_600_000) / 60_000),
      totalSeconds: Math.floor((diffToEnd % 60_000) / 1000),
    };
  }, [auction, isDutch, now, startMs, endMs]);

  const lastCompletedCyclesRef = useRef<number>(-1);
  useEffect(() => {
    if (!isActivePhase || !isDutch || !auction) return;
    if (lastCompletedCyclesRef.current === -1) {
      lastCompletedCyclesRef.current = dutchCalc.completedCycles;
      return;
    }
    if (dutchCalc.completedCycles > lastCompletedCyclesRef.current) {
      lastCompletedCyclesRef.current = dutchCalc.completedCycles;
      void fetchAuctionData(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dutchCalc.completedCycles, isActivePhase, isDutch]);

  /* ─── Quick Add Steps (single-line value chips, min 44px) ─ */
  const quickAddSteps = useMemo(() => {
    if (!auction || isDutch) return [];
    const step = auction.minBidStep || 500_000;
    const maxMul = auction.maxStepMultiplier && auction.maxStepMultiplier > 0 ? auction.maxStepMultiplier : 10;
    const multipliers: number[] = [1];
    if (maxMul >= 2) multipliers.push(2);
    if (maxMul >= 5 && !multipliers.includes(5)) multipliers.push(5);
    if (!multipliers.includes(maxMul) && maxMul > 1) multipliers.push(maxMul);
    const formatCompactIncrement = (amount: number): string => {
      if (amount >= 1_000_000_000) {
        const val = amount / 1_000_000_000;
        return `+${Number.isInteger(val) ? val : val.toFixed(1).replace(".", ",")}tỷ`;
      }
      if (amount >= 1_000_000) {
        const val = amount / 1_000_000;
        return `+${Number.isInteger(val) ? val : val.toFixed(1).replace(".", ",")}tr`;
      }
      if (amount >= 1_000) {
        const val = amount / 1_000;
        return `+${Number.isInteger(val) ? val : val.toFixed(1).replace(".", ",")}k`;
      }
      return `+${amount.toLocaleString("vi-VN")} ₫`;
    };
    return multipliers.slice(0, 4).map((mul) => {
      const val = step * mul;
      return {
        val,
        shortText: formatCompactIncrement(val),
        amountText: `+${val.toLocaleString("vi-VN")} ₫`,
      };
    });
  }, [auction, isDutch]);

  /* ─── Handlers ─────────────────────────────────────────── */
  const handleCopySim = () => {
    if (!auction?.simPhoneNumber) return;
    navigator.clipboard.writeText(auction.simPhoneNumber);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleQuickAdd = (increment: number) => {
    if (!auction) return;
    setBidAmountInput((auction.currentPrice + increment).toLocaleString("vi-VN"));
    setInputError("");
  };

  const handleInputChange = (val: string) => {
    const raw = val.replace(/\D/g, "");
    if (!raw) {
      setBidAmountInput("");
      setInputError("");
      return;
    }
    const num = parseInt(raw, 10);
    setBidAmountInput(num.toLocaleString("vi-VN"));
    if (auction && !isDutch) {
      const minStep = auction.minBidStep || 500_000;
      const minAllowed = auction.currentPrice + minStep;
      const maxMultiplier =
        auction.maxStepMultiplier && auction.maxStepMultiplier > 0 ? auction.maxStepMultiplier : 10;
      const maxAllowed = auction.currentPrice + maxMultiplier * minStep;
      if (num < minAllowed) setInputError(`Mức trả tối thiểu là ${formatPrice(minAllowed)}.`);
      else if (num > maxAllowed)
        setInputError(`Mức trả tối đa mỗi lượt là ${formatPrice(maxAllowed)} (${maxMultiplier}× bước giá).`);
      else setInputError("");
    }
  };

  const handleRegisterParticipant = async () => {
    if (!isLoggedIn) {
      window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    setRegistering(true);
    try {
      await auctionService.registerParticipant(auctionId);
      addToast({
        type: "success",
        title: "Đăng ký thành công",
        message: "Bạn đã được cấp quyền tham gia trả giá!",
        duration: 4000,
      });
      setAuction((prev) => (prev ? { ...prev, isUserRegistered: true } : null));
      void fetchAuctionData(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Vui lòng kiểm tra số dư ví.";
      addToast({ type: "error", title: "Đăng ký không thành công", message: msg, duration: 5000 });
      void walletService.getMyWallet().then(setWallet).catch(() => undefined);
      if (msg.includes("Số dư") || msg.includes("không đủ") || msg.includes("nạp thêm")) {
        window.setTimeout(() => setDepositModalOpen(true), 1200);
      }
    } finally {
      setRegistering(false);
    }
  };

  const handlePlaceBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auction) return;
    if (!isLoggedIn) {
      window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    const raw = bidAmountInput.replace(/\D/g, "");
    if (!raw) {
      setInputError("Vui lòng nhập số tiền muốn trả.");
      return;
    }
    const amount = parseInt(raw, 10);
    const minStep = auction.minBidStep || 500_000;
    const minAllowed = auction.currentPrice + minStep;
    const maxMultiplier =
      auction.maxStepMultiplier && auction.maxStepMultiplier > 0 ? auction.maxStepMultiplier : 10;
    const maxAllowed = auction.currentPrice + maxMultiplier * minStep;
    if (amount < minAllowed) {
      setInputError(`Mức trả tối thiểu là ${formatPrice(minAllowed)}.`);
      return;
    }
    if (amount > maxAllowed) {
      setInputError(`Mức trả tối đa mỗi lượt là ${formatPrice(maxAllowed)}.`);
      return;
    }

    setBidding(true);
    setInputError("");
    try {
      const newBid = await auctionService.placeBid(auctionId, amount);
      addToast({
        type: "success",
        title: "Đặt giá thành công!",
        message: `Bạn đang dẫn đầu với ${formatPrice(amount)}.`,
        duration: 4000,
      });
      setAuction((prev) =>
        prev ? { ...prev, currentPrice: newBid.bidAmount, totalBids: prev.totalBids + 1 } : null
      );
      setBids((prev) => sortAndMergeBids([newBid, ...prev]));
      setNewestBidId(newBid.id);
      setBidAmountInput((newBid.bidAmount + (auction.minBidStep || 500_000)).toLocaleString("vi-VN"));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể gửi lượt trả giá.";
      addToast({ type: "error", title: "Đặt giá thất bại", message: msg, duration: 5000 });
      void walletService.getMyWallet().then(setWallet).catch(() => undefined);
    } finally {
      setBidding(false);
    }
  };

  const handleOpenDutchConfirm = () => {
    if (!auction) return;
    if (!isLoggedIn) {
      window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    setDutchConfirmModalOpen(true);
  };

  const handleExecuteDutchBuy = async () => {
    if (!auction) return;
    setAcceptingDutchBuy(true);
    try {
      await auctionService.acceptDutchBuy(auctionId);
      setDutchConfirmModalOpen(false);
      addToast({
        type: "success",
        title: "Mua SIM thành công!",
        message: `Chúc mừng! Bạn đã sở hữu ${formatSimNumber(auction.simPhoneNumber)} với giá ${formatPrice(auction.currentPrice)}.`,
        duration: 6000,
      });
      void fetchAuctionData(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Đã có người mua trước.";
      addToast({ type: "error", title: "Không thể mua SIM", message: msg, duration: 5000 });
      void walletService.getMyWallet().then(setWallet).catch(() => undefined);
    } finally {
      setAcceptingDutchBuy(false);
    }
  };

  /* ─── Derived Display Values ───────────────────────────── */
  const carrierColor = getCarrierColor(auction?.carrierName || "");
  const minBidStep = auction?.minBidStep || 500_000;
  const maxStepMultiplier =
    auction?.maxStepMultiplier && auction.maxStepMultiplier > 0 ? auction.maxStepMultiplier : 10;
  const minAllowedBid = (auction?.currentPrice || 0) + minBidStep;
  const isOwner = Boolean(currentUser?.userId && auction?.authorId && currentUser.userId === auction.authorId);

  const statusMeta = isActivePhase
    ? {
      label: "Đang diễn ra",
      badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
      dot: true,
    }
    : isScheduledPhase
      ? {
        label: "Sắp mở",
        badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
        dot: false,
      }
      : {
        label: "Đã kết thúc",
        badgeClass: "border-slate-200 bg-slate-100 text-slate-600",
        dot: false,
      };

  const primaryPriceLabel = isScheduledPhase
    ? "Giá khởi điểm"
    : isEndedPhase
      ? bidTotalCount > 0 || (auction?.totalBids || 0) > 0
        ? "Giá chốt phiên"
        : "Giá khởi điểm"
      : "Giá hiện tại";

  const primaryPriceValue = isScheduledPhase ? auction?.startingPrice || 0 : auction?.currentPrice || 0;

  const countdownString = isScheduledPhase
    ? `${scheduledTimeLeft.days > 0 ? `${scheduledTimeLeft.days} ngày ` : ""}${String(scheduledTimeLeft.hours).padStart(2, "0")}:${String(scheduledTimeLeft.minutes).padStart(2, "0")}:${String(scheduledTimeLeft.seconds).padStart(2, "0")}`
    : isEndedPhase
      ? `Kết thúc lúc ${formatDateTime(auction?.endAt)}`
      : isDutch
        ? dutchCalc.isFloorReached
          ? "Đã chạm giá sàn"
          : `Hạ giá sau 00:${String(dutchCalc.secondsRemainingInCycle).padStart(2, "0")}`
        : `${englishTimeLeft.days > 0 ? `${englishTimeLeft.days} ngày ` : ""}${String(englishTimeLeft.hours).padStart(2, "0")}:${String(englishTimeLeft.minutes).padStart(2, "0")}:${String(englishTimeLeft.seconds).padStart(2, "0")}`;

  const countdownToneClass =
    !isEndedPhase && !isScheduledPhase && !isDutch && englishTimeLeft.isUrgentRed
      ? "text-rose-600"
      : !isEndedPhase && ((!isDutch && englishTimeLeft.isUrgentAmber) || isScheduledPhase)
        ? "text-amber-700"
        : "text-[#001743]";

  const timelineProgressPct = useMemo(() => {
    if (isEndedPhase) return 100;
    if (!isActivePhase || startMs <= 0 || endMs <= startMs) return 0;
    const total = endMs - startMs;
    const elapsed = Math.max(0, Math.min(total, now - startMs));
    return Math.round((elapsed / total) * 1000) / 10;
  }, [isEndedPhase, isActivePhase, startMs, endMs, now]);

  const cleanCategories = useMemo(() => {
    const items = (auction?.categories ?? []).filter((c) => c && !/^sim\s*vip$/i.test(c.trim()));
    if (auction?.formatRhythmName && !items.includes(auction.formatRhythmName)) {
      return [auction.formatRhythmName, ...items];
    }
    return items;
  }, [auction]);

  /* ─── Action Panel Body ────────────────────────────────── */
  const renderActionControls = () => {
    if (!auction) return null;

    if (isEndedPhase) {
      return (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm font-medium text-slate-600">
          Phiên đấu giá đã kết thúc. Xem trạng thái thanh toán ở khu vực kết quả phiên.
        </div>
      );
    }

    if (isActivePhase && auction.auctionStatus === "SCHEDULE") {
      return (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm font-medium text-slate-600">
          Đang mở phiên đấu giá…
        </div>
      );
    }

    if (isOwner) {
      return (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700">
          Đây là phiên do bạn tạo. Người bán không thể đặt cọc hoặc trả giá trong phiên của chính mình.
        </div>
      );
    }

    if (!isLoggedIn) {
      return (
        <Link
          href={`/login?redirect=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname : "")}`}
          className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#001743] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#0b2a6b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5] focus-visible:ring-offset-2"
        >
          Đăng nhập để {isScheduledPhase ? "đặt cọc" : isDutch ? "mua ngay" : "đặt giá"}
        </Link>
      );
    }

    const walletMeta = getWalletStatusMeta(wallet?.walletStatus);
    if (wallet && !walletMeta.canBid) {
      return (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] leading-relaxed text-rose-800 space-y-1.5">
          <div className="font-bold flex items-center gap-1.5 text-rose-900">
            <AlertTriangle size={15} className="shrink-0 text-rose-600" />
            <span>{walletMeta.label}</span>
          </div>
          <p>{walletMeta.bannerText}</p>
        </div>
      );
    }

    if (!auction.isUserRegistered && wallet && !walletMeta.canRegisterAuction) {
      return (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900 space-y-1.5">
          <div className="font-bold flex items-center gap-1.5 text-amber-950">
            <AlertTriangle size={15} className="shrink-0 text-amber-700" />
            <span>Không thể đăng ký phiên mới ({walletMeta.label})</span>
          </div>
          <p>{walletMeta.bannerText}</p>
        </div>
      );
    }

    const needsDeposit = !auction.isUserRegistered && (auction.depositAmount || 0) > 0;
    if (needsDeposit) {
      const missingAmount = wallet ? Math.max(0, auction.depositAmount - wallet.availableBalance) : 0;
      if (wallet && missingAmount > 0) {
        return (
          <div className="space-y-3">
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700">
              Số dư khả dụng còn thiếu <strong className="font-mono tabular-nums">{formatPrice(missingAmount)}</strong> để đặt cọc tham gia phiên.
            </div>
            <button
              type="button"
              onClick={() => {
                setDepositInitialAmount(missingAmount);
                setDepositModalOpen(true);
              }}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#001743] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#0b2a6b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5] focus-visible:ring-offset-2 cursor-pointer"
            >
              Nạp thêm tiền vào ví
            </button>
          </div>
        );
      }

      return (
        <div className="space-y-2.5">
          <p className="text-[13px] text-slate-600">
            Cần đặt cọc để tham gia phiên. Tiền cọc hoàn 100% về ví nếu bạn không trúng.
          </p>
          <button
            type="button"
            onClick={handleRegisterParticipant}
            disabled={registering}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#001743] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#0b2a6b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {registering && <RefreshCw size={16} className="animate-spin" aria-hidden="true" />}
            <span>{registering ? "Đang xác nhận…" : `Đặt cọc ${formatPrice(auction.depositAmount)}`}</span>
          </button>
        </div>
      );
    }

    if (isScheduledPhase) {
      if (!auction.isUserRegistered && (auction.depositAmount || 0) === 0) {
        return (
          <div className="space-y-2.5">
            <p className="text-[13px] text-slate-600">
              Phiên miễn cọc. Bấm đăng ký để giữ suất tham gia (mỗi ví chỉ được giữ tối đa 1 phiên mua tại một thời điểm).
            </p>
            <button
              type="button"
              onClick={handleRegisterParticipant}
              disabled={registering}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#001743] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#0b2a6b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {registering && <RefreshCw size={16} className="animate-spin" aria-hidden="true" />}
              <span>{registering ? "Đang đăng ký…" : "Đăng ký tham gia phiên"}</span>
            </button>
          </div>
        );
      }

      return (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-sm font-medium text-emerald-800">
          {auction.isUserRegistered
            ? "Bạn đã đăng ký · sẵn sàng tham gia khi phiên mở"
            : "Phiên miễn cọc · sẵn sàng tham gia khi phiên mở"}
        </div>
      );
    }

    if (isDutch) {
      return (
        <div className="space-y-3">
          <p className="text-[13px] leading-relaxed text-slate-600">
            Giá tự động giảm theo chu kỳ. Người đầu tiên xác nhận mua ở mức giá đang hiển thị sẽ sở hữu SIM ngay lập tức.
          </p>
          <button
            type="button"
            onClick={handleOpenDutchConfirm}
            disabled={acceptingDutchBuy}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#001743] px-4 text-[15px] font-bold text-white transition-colors hover:bg-[#0b2a6b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {acceptingDutchBuy && <RefreshCw size={16} className="animate-spin" aria-hidden="true" />}
            <span>
              {acceptingDutchBuy ? "Đang xác nhận…" : `Mua ngay · ${formatPrice(auction.currentPrice)}`}
            </span>
          </button>
        </div>
      );
    }

    /* English active bid form */
    return (
      <form onSubmit={handlePlaceBid} className="space-y-3">
        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <label htmlFor="auction-bid-input" className="text-[13px] font-semibold text-[#001743]">
              Mức giá muốn trả
            </label>
            <span className="font-mono text-xs font-medium text-slate-500 tabular-nums">
              Tối thiểu {formatPrice(minAllowedBid)}
            </span>
          </div>
          <div className="relative">
            <input
              id="auction-bid-input"
              type="text"
              inputMode="numeric"
              value={bidAmountInput}
              onChange={(e) => handleInputChange(e.target.value)}
              aria-invalid={Boolean(inputError)}
              placeholder="Nhập số tiền"
              className={`h-10 w-full rounded-lg border bg-white pl-3 pr-8 font-mono text-sm font-semibold tabular-nums text-[#001743] outline-none transition-colors ${inputError
                ? "border-rose-500 ring-2 ring-rose-100"
                : "border-slate-300 focus:border-[#4C5FD5] focus:ring-2 focus:ring-[#4C5FD5]/20"
                }`}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
              ₫
            </span>
          </div>
          {inputError && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
              {inputError}
            </p>
          )}
        </div>

        {/* Compact quick-add badges */}
        {quickAddSteps.length > 0 && (
          <div className="grid grid-cols-4 gap-1.5">
            {quickAddSteps.map((chip) => (
              <button
                key={chip.val}
                type="button"
                title={chip.amountText}
                onClick={() => handleQuickAdd(chip.val)}
                className="flex h-8 items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs font-semibold tabular-nums text-[#001743] transition-colors hover:border-[#001743] hover:bg-[#001743] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5] cursor-pointer"
              >
                {chip.shortText}
              </button>
            ))}
          </div>
        )}

        <button
          type="submit"
          disabled={bidding}
          className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#001743] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0b2a6b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          {bidding && <RefreshCw size={15} className="animate-spin" aria-hidden="true" />}
          <span>{bidding ? "Đang gửi…" : `Đặt giá · ${bidAmountInput || "0"} ₫`}</span>
        </button>
      </form>
    );
  };

  /* ═══════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════ */
  return (
    <div className="auction-detail min-h-screen bg-[#F5F7FC] text-[#001743] flex flex-col">
      <ToastContainer toasts={toasts} onClose={removeToast} />
      <DepositModal
        isOpen={depositModalOpen}
        onClose={() => setDepositModalOpen(false)}
        initialAmount={depositInitialAmount || auction?.depositAmount || 500_000}
        availableBalance={wallet?.availableBalance}
        walletStatus={wallet?.walletStatus}
        onSuccess={() => {
          addToast({
            type: "success",
            title: "Nạp tiền thành công",
            message: "Số dư ví đã được cập nhật!",
          });
          void fetchAuctionData(true);
        }}
      />

      {/* ─── Dutch Buy Confirmation Modal ─── */}
      {dutchConfirmModalOpen && auction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dutch-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E2E7F2] bg-white p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="dutch-confirm-title" className="text-base font-bold text-[#001743]">
                  Xác nhận mua ngay số SIM
                </h3>
                <p className="mt-0.5 text-[13px] text-slate-500">Khớp lệnh tức thì · Đấu giá Hà Lan</p>
              </div>
              <button
                type="button"
                aria-label="Đóng hộp thoại"
                onClick={() => setDutchConfirmModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50 px-4 py-1 text-sm">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500">Số thuê bao</dt>
                <dd className="font-mono font-bold text-[#001743] tabular-nums">
                  {formatSimNumber(auction.simPhoneNumber)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500">Nhà mạng</dt>
                <dd className="font-semibold text-[#001743]">{auction.carrierName || "—"}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500">Giá chốt mua</dt>
                <dd className="font-mono font-bold text-[#001743] tabular-nums">
                  {formatPrice(auction.currentPrice)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500">Tiền cọc đã giữ</dt>
                <dd className="font-mono font-medium text-slate-700 tabular-nums">
                  {auction.depositAmount > 0 ? `-${formatPrice(auction.depositAmount)}` : "0 ₫"}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3 text-[15px] font-bold">
                <dt className="text-[#001743]">Cần tất toán thêm</dt>
                <dd className="font-mono text-[#001743] tabular-nums">
                  {formatPrice(Math.max(0, auction.currentPrice - (auction.depositAmount || 0)))}
                </dd>
              </div>
            </dl>

            <p className="text-[13px] leading-relaxed text-slate-600">
              Sau khi xác nhận, bạn có <strong>{auction.paymentGracePeriodHours || 24} giờ</strong> để hoàn tất thanh toán và sang tên SIM chính chủ.
            </p>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDutchConfirmModalOpen(false)}
                disabled={acceptingDutchBuy}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
              >
                Xem lại
              </button>
              <button
                type="button"
                onClick={handleExecuteDutchBuy}
                disabled={acceptingDutchBuy}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#001743] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0b2a6b] disabled:opacity-60 cursor-pointer"
              >
                {acceptingDutchBuy && <RefreshCw size={15} className="animate-spin" aria-hidden="true" />}
                <span>{acceptingDutchBuy ? "Đang xử lý…" : "Xác nhận mua ngay"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <Navbar />

      <main className="flex-1 pt-20 pb-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 space-y-5">
          {/* ─── Breadcrumb & Sync ─── */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-slate-600">
            <nav aria-label="Đường dẫn" className="flex items-center gap-2 flex-wrap">
              <Link href="/auctions" className="inline-flex items-center gap-1.5 font-medium hover:text-[#001743]">
                <ArrowLeft size={14} aria-hidden="true" />
                <span>Danh sách phiên</span>
              </Link>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <span className="font-mono font-semibold text-[#001743]">
                {auction ? auction.auctionCode : "…"}
              </span>
            </nav>

            <button
              type="button"
              onClick={() => void fetchAuctionData(false)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
              <span>Đồng bộ</span>
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
              <div className="space-y-5">
                <div className="h-60 rounded-2xl bg-slate-200/70 animate-pulse" />
                <div className="h-72 rounded-2xl bg-slate-200/70 animate-pulse" />
              </div>
              <div className="h-[620px] rounded-2xl bg-slate-200/70 animate-pulse" />
            </div>
          ) : !auction ? (
            <div className="mx-auto max-w-lg rounded-2xl border border-[#E2E7F2] bg-white p-12 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600">
                <AlertTriangle size={22} />
              </div>
              <h1 className="text-lg font-bold text-[#001743]">Không tìm thấy phiên đấu giá</h1>
              <p className="mt-2 mb-6 text-sm text-slate-500">
                Phiên này không tồn tại hoặc đã bị gỡ khỏi hệ thống.
              </p>
              <Link
                href="/auctions"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#001743] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0b2a6b]"
              >
                <ArrowLeft size={15} />
                <span>Quay lại sàn đấu giá</span>
              </Link>
            </div>
          ) : (
            /* ═══ MAIN GRID ═══
               Desktop (lg): Left col = SIM + Rules | Right col = Unified Sticky Action & Bid History Sidebar
               Mobile (<lg): 1. SIM & Price/Time → 2. Action Panel + Bid History → 3. Rules */
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
              {/* ── BLOCK 1: SIM + STATUS + PRICE / TIME ── */}
              <section className="order-1 lg:col-start-1 lg:row-start-1 space-y-5">
          <SigningSetupNotice />
                <AuctionAlertManager label="Theo dõi SIM tương tự" initial={{ name: `SIM tương tự ${auction.simPhoneNumber}`,
                  carrierId: auction.carrierId, categoryId: auction.categoryIds?.[0], auctionType: isDutch ? 1 : 0,
                  minPrice: Math.floor(auction.startingPrice / 2), maxPrice: Math.ceil(auction.startingPrice * 2) }} />
                <div className="relative overflow-hidden rounded-2xl border border-[#E2E7F2] bg-white">
                  <div className="p-5 sm:p-6 space-y-5">
                    {/* Row 1: Carrier · Type | Status badge */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <span className="inline-flex items-center gap-2 font-semibold text-[#001743]">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: carrierColor }}
                          />
                          {auction.carrierName || "Nhà mạng"}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-medium text-slate-600">
                          {isDutch ? "Đấu giá Hà Lan (Giảm dần)" : "Đấu giá Kiểu Anh (Tăng dần)"}
                        </span>
                        <AuctionHelpPopover topic={isDutch ? "dutch" : "english"} />
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.dot && (
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        )}
                        {statusMeta.label}
                      </span>
                    </div>

                    {/* Row 2: SIM Number (largest) + real category & bid count */}
                    <div>
                      <div className="flex flex-wrap items-center gap-3">
                        <h1 className="font-sans text-[30px] sm:text-[38px] font-extrabold leading-tight tracking-[-0.025em] text-[#001743] tabular-nums select-all">
                          {formatSimNumber(auction.simPhoneNumber)}
                        </h1>
                        <button
                          type="button"
                          onClick={handleCopySim}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:text-[#001743] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4C5FD5] cursor-pointer"
                          title="Sao chép số SIM"
                        >
                          {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                          <span>{copied ? "Đã chép" : "Sao chép"}</span>
                        </button>
                      </div>

                      {(cleanCategories.length > 0 || bidTotalCount > 0) && (
                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                          {cleanCategories.length > 0 && (
                            <span className="font-medium text-slate-700">{cleanCategories.join(" · ")}</span>
                          )}
                          {cleanCategories.length > 0 && bidTotalCount > 0 && (
                            <span aria-hidden="true" className="text-slate-300">·</span>
                          )}
                          {bidTotalCount > 0 && (
                            <span className="tabular-nums text-slate-600">{bidTotalCount} lượt trả giá</span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Row 3: Price & Time (2nd largest) */}
                    <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 sm:items-end">
                      <div>
                        <span className="block text-[13px] font-medium text-slate-500">
                          {primaryPriceLabel}
                        </span>
                        <div className="mt-1 flex flex-wrap items-baseline gap-2">
                          <span
                            className={`sim-price-value font-mono text-[26px] sm:text-[30px] font-extrabold leading-none tabular-nums ${isPriceUpdating
                              ? `sim-price-value--changed ${priceDelta !== null && priceDelta < 0 ? "text-amber-700" : "text-emerald-700"}`
                              : "text-[#001743]"
                              }`}
                          >
                            {formatPrice(primaryPriceValue)}
                          </span>
                          {priceDelta !== null && priceDelta !== 0 && (
                            <span
                              className={`sim-price-delta ${priceDelta < 0 ? "sim-price-delta--down" : "sim-price-delta--up"
                                }`}
                            >
                              {priceDelta > 0 ? "+" : ""}
                              {priceDelta.toLocaleString("vi-VN")} ₫
                            </span>
                          )}
                        </div>
                        {!isScheduledPhase && auction.startingPrice > 0 && (
                          <span className="mt-1.5 block text-[13px] text-slate-500 tabular-nums">
                            Giá khởi điểm: {formatPrice(auction.startingPrice)}
                          </span>
                        )}
                      </div>

                      <div className="sm:text-right">
                        <span className="block text-[13px] font-medium text-slate-500">
                          {isScheduledPhase
                            ? "Mở phiên sau"
                            : isEndedPhase
                              ? "Thời gian phiên"
                              : isDutch
                                ? "Nhịp hạ giá kế tiếp"
                                : "Thời gian còn lại"}
                        </span>
                        <div className={`mt-1 font-mono text-[22px] sm:text-[24px] font-bold leading-tight tabular-nums ${countdownToneClass}`}>
                          {countdownString}
                        </div>
                        <span className="mt-1.5 block text-[13px] text-slate-500 tabular-nums">
                          {isScheduledPhase
                            ? `Mở lúc ${formatDateTime(auction.startAt)}`
                            : isEndedPhase
                              ? `Mở lúc ${formatDateTime(auction.startAt)}`
                              : isDutch && !dutchCalc.isFloorReached
                                ? `Giá kế tiếp: ${formatPrice(dutchCalc.nextPrice)} · Hạn phiên còn ${dutchCalc.totalHours > 0 ? `${dutchCalc.totalHours}h ` : ""}${dutchCalc.totalMinutes}m`
                                : `Chốt phiên: ${formatDateTime(auction.endAt)}`}
                        </span>
                      </div>
                    </div>

                    {/* Anti-sniping notification (English) */}
                    {!isDutch && antiSnipingFlash && (
                      <div
                        role="status"
                        className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13px] font-medium text-emerald-800"
                      >
                        Đã gia hạn thêm +{auction.extensionDurationSeconds || 30} giây do có lượt trả giá ở phút cuối.
                      </div>
                    )}

                    {/* Dutch cycle progress bar (subtle, informative) */}
                    {isActivePhase && isDutch && !dutchCalc.isFloorReached && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[13px] text-slate-600 tabular-nums">
                          <span>Mức giảm mỗi chu kỳ ({dutchCalc.interval}s): -{formatPrice(dutchCalc.decreaseAmount)}</span>
                          <span>Còn {dutchCalc.secondsRemainingInCycle}s</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-[#001743] transition-[width] duration-1000 ease-linear"
                            style={{ width: `${dutchCalc.progressPercent}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom timeline track matching SimAuctionCard */}
                  <div className="sim-timeline-track">
                    {timelineProgressPct > 0 && (
                      <div
                        className={`sim-timeline-fill ${isEndedPhase ? "bg-slate-300" : "bg-[#001743]"}`}
                        style={{ width: `${timelineProgressPct}%` }}
                      />
                    )}
                  </div>
                </div>

                {/* Post-Auction Settlement Terminal (only when ended) */}
                {isEndedPhase && (
                  <div className="rounded-2xl border border-[#E2E7F2] bg-white p-5">
                    <PostAuctionSettlementTerminal
                      auction={auction}
                      currentUser={currentUser}
                      isLoggedIn={isLoggedIn}
                      mySettlement={mySettlement}
                      onRefresh={() => fetchAuctionData(true)}
                      onOpenDeposit={(amt) => {
                        if (amt && amt > 0) setDepositInitialAmount(amt);
                        setDepositModalOpen(true);
                      }}
                      addToast={addToast}
                    />
                  </div>
                )}
              </section>

              {/* ── BLOCK 2: UNIFIED BID HISTORY & ACTION SIDEBAR (Sticky Right on Desktop, 2nd on Mobile) ── */}
              <aside
                aria-label="Lịch sử trả giá và khu vực đặt giá"
                className="order-2 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-24 overflow-hidden rounded-2xl border border-[#E2E7F2] bg-white"
              >
                {/* Part A (Top): Integrated Bid History */}
                <section aria-label={isDutch ? "Diễn biến phiên" : "Lịch sử trả giá"}>
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      {isActivePhase && bidTotalCount > 0 && (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full bg-emerald-500"
                        />
                      )}
                      <h2 className="text-sm font-bold text-[#001743]">
                        {isDutch ? "Diễn biến phiên" : "Lịch sử trả giá"}
                      </h2>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                      {bidTotalCount} lượt
                    </span>
                  </div>

                  {bids.length === 0 ? (
                    <div className="px-5 py-5 text-center">
                      <p className="text-[13px] font-medium text-slate-700">
                        {isDutch ? "Chưa có lệnh mua nào" : "Chưa có lượt trả giá nào"}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {isEndedPhase
                          ? "Phiên đã kết thúc mà không ghi nhận lượt trả giá."
                          : isDutch
                            ? `Mức giá hiện tại là ${formatPrice(auction.currentPrice)}.`
                            : "Hãy là người đầu tiên đặt giá cho số SIM này."}
                      </p>
                    </div>
                  ) : (
                    <ul className="max-h-[220px] divide-y divide-slate-100 overflow-y-auto">
                      {bids.map((bid, index) => {
                        const isTop = index === 0 && bidPageIndex === 1;
                        const isNewlyAdded = bid.id === newestBidId;
                        return (
                          <li
                            key={bid.id}
                            className={`flex items-center justify-between gap-3 px-5 py-2.5 transition-colors ${isNewlyAdded
                              ? "bg-emerald-50/70"
                              : isTop
                                ? "bg-slate-50/70"
                                : ""
                              }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-[13px] font-semibold text-[#001743] truncate">
                                  {bid.userNameMasked}
                                </span>
                                {isTop && (
                                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-emerald-700">
                                    Dẫn đầu
                                  </span>
                                )}
                              </div>
                              <span className="mt-0.5 block font-mono text-[11.5px] text-slate-500 tabular-nums">
                                {formatDateTime(bid.placedAt)}
                              </span>
                            </div>
                            <div className="shrink-0 text-right">
                              <span className="block font-mono text-[13.5px] font-bold text-[#001743] tabular-nums">
                                {formatPrice(bid.bidAmount)}
                              </span>
                              <span
                                className={`text-[11px] font-medium ${isTop ? "text-emerald-700" : "text-slate-400"
                                  }`}
                              >
                                {isTop ? "Giá cao nhất" : "Đã bị vượt"}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {bidTotalPages > 1 && (
                    <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-5 py-2 text-xs text-slate-600">
                      <span className="tabular-nums">
                        Trang {bidPageIndex} / {bidTotalPages}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={bidPageIndex <= 1}
                          onClick={() => setBidPageIndex((p) => Math.max(1, p - 1))}
                          className="min-h-[28px] rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-[#001743] hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          Trước
                        </button>
                        <button
                          type="button"
                          disabled={bidPageIndex >= bidTotalPages}
                          onClick={() => setBidPageIndex((p) => Math.min(bidTotalPages, p + 1))}
                          className="min-h-[28px] rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-[#001743] hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          Sau
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Part B (Bottom): Compact Bid Action Controls */}
                <div className="border-t border-[#E2E7F2] bg-white p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] font-bold text-[#001743]">
                      {isEndedPhase
                        ? "Tóm tắt phiên"
                        : isScheduledPhase
                          ? "Đăng ký tham gia"
                          : isDutch
                            ? "Mua ngay theo giá hiện tại"
                            : "Tham gia trả giá"}
                    </h2>
                    {auction.isUserRegistered && !isOwner && (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        Đã đặt cọc
                      </span>
                    )}
                  </div>

                  {/* Streamlined financial bar (no duplicate current price or deposit row) */}
                  <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-0.5 text-[13px]">
                    {isDutch && !isEndedPhase && (
                      <div className="flex items-center justify-between gap-3 py-2">
                        <dt className="text-slate-600">Giá nhịp kế tiếp</dt>
                        <dd className="font-mono font-semibold text-[#001743] tabular-nums">
                          {dutchCalc.isFloorReached ? "Đã chạm giá sàn" : formatPrice(dutchCalc.nextPrice)}
                        </dd>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3 py-2">
                      <dt className="text-slate-600">Số dư khả dụng</dt>
                      <dd className="font-mono font-semibold tabular-nums">
                        {!isLoggedIn ? (
                          <span className="font-sans text-xs font-medium text-slate-500">
                            Đăng nhập để xem
                          </span>
                        ) : wallet ? (
                          <span
                            className={
                              !auction.isUserRegistered &&
                                auction.depositAmount > 0 &&
                                wallet.availableBalance < auction.depositAmount
                                ? "text-rose-600"
                                : "text-emerald-700"
                            }
                          >
                            {formatPrice(wallet.availableBalance)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </dd>
                    </div>
                  </dl>

                  {/* Interactive Action Form / CTA */}
                  {renderActionControls()}

                  <p className="text-[12px] leading-relaxed text-slate-500">
                    Tiền giao dịch được ký quỹ an toàn tại TrustSim và chỉ giải ngân sau khi sang tên SIM chính chủ thành công.
                  </p>
                </div>
              </aside>

              {/* ── BLOCK 3: RULES & TECHNICAL PARAMETERS (3rd on Mobile, Below SIM on Desktop) ── */}
              <div className="order-3 lg:col-start-1 lg:row-start-2 space-y-4">
                <CollapsiblePanel
                  title="Quy định phiên"
                  summary={
                    isDutch
                      ? `Giảm ${formatPrice(auction.dutchDecreaseAmount || 0)} mỗi ${auction.dutchDecreaseIntervalSeconds || 60}s · Thanh toán trong ${auction.paymentGracePeriodHours || 24} giờ`
                      : `Bước giá ${formatPrice(minBidStep)} · Bù giờ +${auction.extensionDurationSeconds || 30}s · Thanh toán trong ${auction.paymentGracePeriodHours || 24} giờ`
                  }
                  defaultOpen={true}
                >
                  <div className="space-y-5 text-sm text-slate-700">
                    <p className="leading-relaxed text-slate-600">
                      {isDutch
                        ? "Giá khởi điểm bắt đầu từ mức cao nhất và tự động giảm đều theo từng chu kỳ. Người đầu tiên bấm “Mua ngay” sẽ sở hữu số SIM và phiên kết thúc ngay lập tức."
                        : "Người tham gia trả giá cao hơn mức hiện tại tối thiểu bằng một bước giá. Nếu có lượt trả giá ở 60 giây cuối, hệ thống tự động gia hạn thêm thời gian để đảm bảo công bằng."}
                    </p>

                    <dl className="divide-y divide-slate-100 border-y border-slate-100">
                      <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <dt className="text-slate-500">Thời gian mở – kết thúc</dt>
                        <dd className="font-mono font-medium text-[#001743] tabular-nums">
                          {formatDateTime(auction.startAt)} → {formatDateTime(auction.endAt)}
                        </dd>
                      </div>

                      {!isDutch ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                            <dt className="text-slate-500">Bước giá tối thiểu</dt>
                            <dd className="font-mono font-semibold text-[#001743] tabular-nums">
                              +{formatPrice(minBidStep)}
                            </dd>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                            <dt className="text-slate-500">Giới hạn mỗi lượt trả</dt>
                            <dd className="font-mono font-semibold text-[#001743] tabular-nums">
                              Tối đa {maxStepMultiplier}× bước (+{formatPrice(maxStepMultiplier * minBidStep)})
                            </dd>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                            <dt className="text-slate-500">Bù giờ phút chót (Anti-Sniping)</dt>
                            <dd className="font-mono font-semibold text-[#001743] tabular-nums">
                              +{auction.extensionDurationSeconds || 30}s / lượt (tối đa {auction.maxSnipeExtensionsPerParticipant || 3} lần/người)
                            </dd>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                            <dt className="text-slate-500">Mức giảm định kỳ</dt>
                            <dd className="font-mono font-semibold text-[#001743] tabular-nums">
                              -{formatPrice(auction.dutchDecreaseAmount || 0)} mỗi {auction.dutchDecreaseIntervalSeconds || 60} giây
                            </dd>
                          </div>
                          {auction.reservePrice > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                              <dt className="text-slate-500">Giá sàn bảo lưu</dt>
                              <dd className="font-mono font-semibold text-[#001743] tabular-nums">
                                {formatPrice(auction.reservePrice)}
                              </dd>
                            </div>
                          )}
                        </>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <dt className="text-slate-500">Tiền đặt cọc</dt>
                        <dd className="font-mono font-semibold text-[#001743] tabular-nums">
                          {auction.depositAmount > 0
                            ? `${formatPrice(auction.depositAmount)} (hoàn 100% nếu không trúng)`
                            : "Miễn cọc"}
                        </dd>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <dt className="text-slate-500">Thời hạn thanh toán sau trúng</dt>
                        <dd className="font-mono font-semibold text-[#001743] tabular-nums">
                          {auction.paymentGracePeriodHours || 24} giờ
                        </dd>
                      </div>
                    </dl>

                    {/* SIM & Seller info concise block */}
                    <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#001743]">Thông tin số SIM</h3>
                        <p className="mt-1 text-[13px] leading-relaxed text-slate-600">
                          {auction.carrierName || "Nhà mạng"} · Hỗ trợ SIM vật lý &amp; eSIM · Đã đối soát nguyên phôi, không nợ cước, sang tên chính chủ.
                        </p>
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[#001743]">Người bán</h3>
                        <div className="mt-1 flex items-center gap-1.5 text-[13px] font-medium text-slate-700">
                          <span>{auction.authorName || "Đối tác TrustSim"}</span>
                          <BadgeCheck size={15} className="text-emerald-600 shrink-0" aria-hidden="true" />
                        </div>
                        <p className="mt-0.5 text-[13px] text-slate-500">Đã xác minh căn cước chính chủ.</p>
                      </div>
                    </div>
                  </div>
                </CollapsiblePanel>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
