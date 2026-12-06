"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Check,
  Clock3,
  Lock,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import {
  AUCTION_RULE_CHAPTERS,
  AUCTION_TYPE_COMPARISON,
  BIDDING_PRINCIPLES,
  type AuctionRuleSectionId,
  matchesRuleSearch,
} from "./auctionRulesData";

export interface AuctionRulesModalProps {
  open: boolean;
  onClose: () => void;
  initialSection?: AuctionRuleSectionId;
}

const NAVY_CALLOUT_STYLE: React.CSSProperties = {
  background:
    "radial-gradient(circle at 90% 10%, rgba(140, 156, 255, 0.28) 0%, transparent 48%), linear-gradient(145deg, #07142d, #001743 72%)",
  boxShadow: "0 12px 28px rgba(0, 23, 67, 0.16)",
};

const MODAL_HEADER_STYLE: React.CSSProperties = {
  background:
    "radial-gradient(45% 130% at 96% 0%, rgba(140, 156, 255, 0.20), transparent 72%), #ffffff",
};

const PRIMARY_BTN_STYLE: React.CSSProperties = {
  background: "linear-gradient(180deg, #0b2a6b, #001743)",
  boxShadow: "0 6px 16px rgba(0, 23, 67, 0.24)",
};

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[rgba(76,95,213,0.35)] focus-visible:outline-offset-2";

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(Math.max(0, Math.round(amount)))} ₫`;
}

export function AuctionRulesModal({
  open,
  onClose,
  initialSection = "deposit",
}: AuctionRulesModalProps) {
  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <AuctionRulesModalContent
      key={initialSection}
      onClose={onClose}
      initialSection={initialSection}
    />,
    document.body
  );
}

function AuctionRulesModalContent({
  onClose,
  initialSection,
}: {
  onClose: () => void;
  initialSection: AuctionRuleSectionId;
}) {
  const [activeIndex, setActiveIndex] = useState(() => {
    const idx = AUCTION_RULE_CHAPTERS.findIndex((c) => c.id === initialSection);
    return idx >= 0 ? idx : 0;
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [calcBid, setCalcBid] = useState("35000000");
  const [calcDeposit, setCalcDeposit] = useState("1000000");
  const [calcWallet, setCalcWallet] = useState("2000000");

  const contentRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  // Body scroll lock & Escape handler while mounted
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const raf = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const matchFlags = useMemo(
    () => AUCTION_RULE_CHAPTERS.map((ch) => matchesRuleSearch(ch, searchQuery)),
    [searchQuery]
  );

  const matchCount = useMemo(
    () => matchFlags.filter(Boolean).length,
    [matchFlags]
  );

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    const trimmed = value.trim();
    if (!trimmed) return;
    if (!matchesRuleSearch(AUCTION_RULE_CHAPTERS[activeIndex], trimmed)) {
      const firstMatch = AUCTION_RULE_CHAPTERS.findIndex((ch) =>
        matchesRuleSearch(ch, trimmed)
      );
      if (firstMatch !== -1) {
        setActiveIndex(firstMatch);
        contentRef.current?.scrollTo({ top: 0 });
      }
    }
  };

  const selectChapter = (idx: number) => {
    setActiveIndex(idx);
    contentRef.current?.scrollTo({ top: 0 });
  };

  const marginEval = useMemo(() => {
    const bid = Math.max(0, Number(calcBid) || 0);
    const dep = Math.max(0, Number(calcDeposit) || 0);
    const wal = Math.max(0, Number(calcWallet) || 0);
    const required = Math.round(bid * 0.1);
    const delta = Math.max(0, required - dep);
    const ok = wal >= delta;
    const missing = Math.max(0, delta - wal);
    return { bid, dep, wal, required, delta, ok, missing };
  }, [calcBid, calcDeposit, calcWallet]);

  const currentChapter = AUCTION_RULE_CHAPTERS[activeIndex];

  return (
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center bg-[#001743]/45 p-3 sm:p-6 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auction-rules-modal-title"
        className="flex max-h-[min(88vh,760px)] w-full max-w-[920px] flex-col overflow-hidden rounded-[24px] border border-white/85 bg-white text-[#0B1630] shadow-[0_24px_64px_rgba(0,23,67,0.22)]"
      >
        {/* ─── HEADER ──────────────────────────────────────────── */}
        <div
          style={MODAL_HEADER_STYLE}
          className="shrink-0 border-b border-[rgba(0,23,67,0.08)] px-5 py-4 sm:px-7 sm:py-5"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(0,23,67,0.08)] bg-white/90 px-3 py-1 text-xs font-semibold text-[#001743] shadow-[0_2px_10px_rgba(0,23,67,0.04)]">
                <ShieldCheck
                  size={13}
                  className="text-[#4C5FD5]"
                  aria-hidden="true"
                />
                <span>Cẩm nang TrustSim</span>
              </span>
              <h2
                id="auction-rules-modal-title"
                className="mt-2.5 text-xl sm:text-2xl font-semibold tracking-[-0.035em] leading-tight text-[#0B1630] m-0"
              >
                Luật &amp; hướng dẫn tham gia đấu giá
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[#5B6477] m-0">
                Nắm rõ quy định đặt cọc, ký quỹ, cách trả giá và bảo vệ quyền lợi trước khi vào phiên.
              </p>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Đóng hướng dẫn"
              className={`inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[rgba(0,23,67,0.10)] bg-white text-[#5B6477] transition-colors hover:border-[rgba(0,23,67,0.22)] hover:text-[#001743] ${FOCUS_RING}`}
            >
              <X size={18} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>

          {/* Search input */}
          <div className="relative mt-4 max-w-lg">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#8B95A8]"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Tìm nhanh quy định (VD: cọc, 10%, á quân, mồi giá, 24 giờ...)"
              aria-label="Tìm nhanh quy định đấu giá"
              className={`h-11 w-full rounded-full border border-[rgba(0,23,67,0.10)] bg-[#F7F8FD] pl-10 pr-16 text-xs sm:text-sm text-[#0B1630] placeholder:text-[#8B95A8] transition-colors focus:border-[#4C5FD5] focus:bg-white ${FOCUS_RING}`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                className={`absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-[#EEF1FB] px-3 py-1 text-xs font-semibold text-[#001743] hover:bg-[#DFE5FF] ${FOCUS_RING}`}
              >
                Xóa
              </button>
            )}
          </div>
        </div>

        {/* ─── MOBILE HORIZONTAL TABS ──────────────────────────── */}
        <div className="shrink-0 overflow-x-auto border-b border-[rgba(0,23,67,0.08)] bg-[#F7F8FD] px-3 py-2.5 md:hidden">
          <div
            className="flex min-w-max gap-1.5"
            role="tablist"
            aria-label="Mục lục hướng dẫn"
          >
            {AUCTION_RULE_CHAPTERS.map((chapter, idx) => {
              const isActive = idx === activeIndex;
              const matched = matchFlags[idx];
              return (
                <button
                  key={chapter.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => selectChapter(idx)}
                  className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                    isActive
                      ? "bg-[#001743] text-white"
                      : matched
                        ? "border border-[rgba(0,23,67,0.10)] bg-white text-[#5B6477]"
                        : "border border-[rgba(0,23,67,0.08)] bg-white/60 text-[#8B95A8] opacity-50"
                  }`}
                >
                  <span>{chapter.num}</span>
                  <span>{chapter.shortTitle}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ─── BODY (2 COLUMNS DESKTOP / 1 COLUMN MOBILE) ──────── */}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[256px_1fr]">
          {/* Sidebar TOC (Desktop) */}
          <aside className="hidden flex-col justify-between overflow-y-auto border-r border-[rgba(0,23,67,0.08)] bg-[#F7F8FD] p-4 md:flex scroll-pt-6">
            <div>
              <p className="px-2 pb-2.5 text-xs font-semibold text-[#8B95A8] m-0">
                Nội dung gồm 6 phần
              </p>
              <nav className="space-y-1.5" aria-label="Mục lục hướng dẫn">
                {AUCTION_RULE_CHAPTERS.map((chapter, idx) => {
                  const isActive = idx === activeIndex;
                  const matched = matchFlags[idx];
                  return (
                    <button
                      key={chapter.id}
                      type="button"
                      onClick={() => selectChapter(idx)}
                      aria-current={isActive ? "step" : undefined}
                      className={`flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs font-semibold transition-all ${FOCUS_RING} ${
                        isActive
                          ? "border border-[rgba(0,23,67,0.08)] bg-white text-[#0B1630] shadow-[0_6px_20px_rgba(0,23,67,0.06)]"
                          : matched
                            ? "border border-transparent text-[#5B6477] hover:bg-white/75 hover:text-[#0B1630]"
                            : "border border-transparent text-[#8B95A8] opacity-45 hover:opacity-80"
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                          isActive
                            ? "bg-[#001743] text-white"
                            : "bg-[rgba(0,23,67,0.06)] text-[#001743]"
                        }`}
                      >
                        {chapter.num}
                      </span>
                      <span className="flex-1 truncate">{chapter.shortTitle}</span>
                      {searchQuery.trim() && matched && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-[#4C5FD5]"
                          aria-label="Khớp từ khóa"
                        />
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="mt-6 border-t border-[rgba(0,23,67,0.08)] px-2 pt-4">
              <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#5B6477]">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8F8EF] text-[#116B3C]">
                  <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                </span>
                <span>
                  Không trúng đấu giá, hệ thống tự động{" "}
                  <strong className="text-[#0B1630]">hoàn 100% tiền cọc</strong> về ví ngay khi phiên kết thúc.
                </span>
              </div>
            </div>
          </aside>

          {/* Main Chapter Content */}
          <main
            ref={contentRef}
            className="min-h-0 overflow-y-auto bg-white p-5 sm:p-7 space-y-6 scroll-pt-6"
          >
            {searchQuery.trim() && (
              <div className="rounded-xl bg-[#F4F6FF] px-3.5 py-2 text-xs text-[#001743]">
                Tìm thấy <strong>{matchCount}</strong> mục có liên quan đến từ khóa{" "}
                <strong>&quot;{searchQuery.trim()}&quot;</strong>.
              </div>
            )}

            <header className="border-b border-[rgba(0,23,67,0.08)] pb-4">
              <div className="text-xs font-semibold text-[#4C5FD5]">
                Phần {currentChapter.num} / 06
              </div>
              <h3 className="mt-1 text-lg sm:text-xl font-semibold tracking-[-0.03em] leading-snug text-[#0B1630] m-0">
                {currentChapter.title}
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-[#5B6477] m-0">
                {currentChapter.subtitle}
              </p>
            </header>

            {/* ── PHẦN 01: ĐIỀU KIỆN & ĐẶT CỌC ── */}
            {currentChapter.id === "deposit" && (
              <div className="space-y-6">
                <div
                  style={NAVY_CALLOUT_STYLE}
                  className="rounded-[18px] p-4 sm:p-5 text-white"
                >
                  <div className="flex items-center gap-2 text-xs font-medium text-[#B9C6FF]">
                    <Clock3 size={14} aria-hidden="true" />
                    <span>Quy định bắt buộc</span>
                  </div>
                  <div className="mt-2 text-sm sm:text-base font-semibold tracking-[-0.02em] text-white">
                    Chỉ được đăng ký và đặt cọc trước khi phiên bắt đầu
                  </div>
                  <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-white/80 m-0">
                    Bạn chỉ có thể đặt cọc khi phiên đang ở mục{" "}
                    <strong className="text-white">Sắp mở phiên</strong> và còn trong khung giờ đăng ký. Khi phiên đã chính thức mở sàn, hệ thống đóng cổng đăng ký mới — người chưa cọc chỉ có thể theo dõi, không thể trả giá hoặc bấm mua ngay.
                  </p>
                </div>

                <section className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#8B95A8] m-0">
                    Ba điều kiện cần chuẩn bị trước khi đăng ký
                  </h4>
                  <ul className="m-0 list-none divide-y divide-[rgba(0,23,67,0.08)] border-y border-[rgba(0,23,67,0.08)] p-0">
                    <li className="flex items-start gap-3 py-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EEF1FB] text-[#001743]">
                        <Lock size={14} aria-hidden="true" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-[#0B1630]">
                          Mã PIN 6 số &amp; Chữ ký số đang kích hoạt
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#5B6477] m-0">
                          Tài khoản cần cài sẵn Mã PIN giao dịch và ít nhất 1 chữ ký số để sẵn sàng ký hợp đồng điện tử ngay khi trúng phiên.
                        </p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 py-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EEF1FB] text-[#001743]">
                        <Wallet size={14} aria-hidden="true" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-[#0B1630]">
                          Ví đang hoạt động &amp; đủ tiền cọc ban đầu
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#5B6477] m-0">
                          Tiền cọc được giữ riêng trên tài khoản trung gian để xác nhận cam kết tài chính, ngăn tình trạng đăng ký ảo.
                        </p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 py-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EEF1FB] text-[#001743]">
                        <Clock3 size={14} aria-hidden="true" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-[#0B1630]">
                          Không trùng lịch &amp; không tự đấu giá SIM của mình
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#5B6477] m-0">
                          Chủ SIM không thể tham gia phiên do mình mở. Mỗi tài khoản cũng không được đăng ký đồng thời 2 phiên có khung giờ trùng nhau.
                        </p>
                      </div>
                    </li>
                  </ul>
                </section>

                <section className="space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#8B95A8] m-0">
                    Điều gì xảy ra với tiền cọc và ví của bạn?
                  </h4>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#EEF1FB] text-xs font-bold text-[#001743]">
                          1
                        </span>
                        <span className="text-xs font-semibold text-[#0B1630]">
                          Trước giờ mở
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                        Hệ thống tạm giữ đúng khoản cọc ban đầu của phiên để ghi nhận tư cách tham gia.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#001743] text-xs font-bold text-white">
                          2
                        </span>
                        <span className="text-xs font-semibold text-[#0B1630]">
                          Trong lúc diễn ra
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                        Ví người tham gia <strong className="text-[#0B1630]">tạm khóa nạp/rút</strong> trong suốt phiên để bảo toàn số dư đối chiếu khi trả giá.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#E8F8EF] text-xs font-bold text-[#116B3C]">
                          3
                        </span>
                        <span className="text-xs font-semibold text-[#0B1630]">
                          Sau khi hết giờ
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                        Ví mở lại tự động. Nếu không trúng phiên, bạn nhận lại{" "}
                        <strong className="text-[#0B1630]">100% tiền cọc</strong> ngay lập tức.
                      </p>
                    </div>
                  </div>
                </section>

                <p className="border-t border-dashed border-[rgba(0,23,67,0.10)] pt-3 text-xs leading-relaxed text-[#5B6477] m-0">
                  <strong className="text-[#0B1630]">Với Người bán:</strong> Khi đưa SIM lên sàn, Người bán cũng tạm khóa khoản{" "}
                  <strong className="text-[#0B1630]">cọc cam kết bán 10% giá khởi điểm</strong> (từ 500.000 ₫ đến 500.000.000 ₫) để đảm bảo nghĩa vụ sang tên sau khi phiên có người thắng.
                </p>
              </div>
            )}

            {/* ── PHẦN 02: HAI KIỂU ĐẤU GIÁ ── */}
            {currentChapter.id === "types" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <article
                    className="space-y-3 rounded-[20px] border border-[rgba(0,23,67,0.08)] p-5"
                    style={{
                      background:
                        "linear-gradient(145deg, #ffffff 45%, #eef1ff)",
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#4C5FD5]">
                        Giá tăng dần
                      </span>
                      <TrendingUp
                        size={16}
                        className="text-[#001743]"
                        aria-hidden="true"
                      />
                    </div>
                    <h4 className="text-base font-semibold tracking-[-0.02em] text-[#001743] m-0">
                      Đấu giá Kiểu Anh
                    </h4>
                    <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                      Khởi đầu từ mức giá khởi điểm. Người tham gia lần lượt trả giá cao hơn theo từng bước giá quy định cho đến hết giờ.
                    </p>
                    <div className="space-y-1.5 border-t border-dashed border-[rgba(0,23,67,0.10)] pt-2.5 text-xs text-[#0B1630]">
                      <div>
                        <strong>Người thắng:</strong> Giữ mức giá cao nhất khi đồng hồ về 0.
                      </div>
                      <div>
                        <strong>Bù giờ phút chót:</strong> Tự động cộng giờ khi có trả giá sát giờ đóng.
                      </div>
                      <div>
                        <strong>Người về nhì:</strong> Có thể được xét chuyển quyền nếu người nhất bỏ mua.
                      </div>
                    </div>
                  </article>

                  <article
                    className="space-y-3 rounded-[20px] border border-[rgba(0,23,67,0.08)] p-5"
                    style={{
                      background:
                        "linear-gradient(145deg, #ffffff 45%, #ecf8f3)",
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#116B3C]">
                        Giá giảm dần
                      </span>
                      <TrendingDown
                        size={16}
                        className="text-[#116B3C]"
                        aria-hidden="true"
                      />
                    </div>
                    <h4 className="text-base font-semibold tracking-[-0.02em] text-[#001743] m-0">
                      Đấu giá Kiểu Hà Lan
                    </h4>
                    <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                      Bắt đầu từ mức giá cao và tự động hạ dần sau mỗi chu kỳ (ví dụ mỗi 60 giây) cho tới khi chạm{" "}
                      <strong className="text-[#0B1630]">giá sàn thấp nhất</strong>.
                    </p>
                    <div className="space-y-1.5 border-t border-dashed border-[rgba(0,23,67,0.10)] pt-2.5 text-xs text-[#0B1630]">
                      <div>
                        <strong>Người thắng:</strong> Người đã đặt cọc bấm{" "}
                        <strong>&quot;Mua ngay&quot;</strong> đầu tiên.
                      </div>
                      <div>
                        <strong>Kết thúc tức thì:</strong> Phiên khép lại ngay khi có 1 người chốt mua.
                      </div>
                      <div>
                        <strong>Không có người mua:</strong> Chạm giá sàn hoặc hết giờ → hoàn cọc 100%.
                      </div>
                    </div>
                  </article>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[rgba(0,23,67,0.12)] text-[#8B95A8]">
                        <th className="py-2.5 pr-3 font-semibold">
                          Điểm so sánh
                        </th>
                        <th className="px-3 py-2.5 font-semibold text-[#001743]">
                          Kiểu Anh (Tăng dần)
                        </th>
                        <th className="py-2.5 pl-3 font-semibold text-[#001743]">
                          Kiểu Hà Lan (Giảm dần)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[rgba(0,23,67,0.08)] text-[#5B6477]">
                      {AUCTION_TYPE_COMPARISON.map((row) => (
                        <tr key={row.criterion}>
                          <td className="py-2.5 pr-3 font-medium text-[#0B1630]">
                            {row.criterion}
                          </td>
                          <td className="px-3 py-2.5">{row.english}</td>
                          <td className="py-2.5 pl-3">{row.dutch}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ── PHẦN 03: QUY TẮC TRẢ GIÁ ── */}
            {currentChapter.id === "bidding" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
                  {BIDDING_PRINCIPLES.map((item) => (
                    <div
                      key={item.num}
                      className="border-t border-[rgba(0,23,67,0.10)] pt-3"
                    >
                      <div className="text-xs font-semibold text-[#4C5FD5]">
                        {item.num}
                      </div>
                      <h4 className="mt-1 text-sm font-semibold text-[#0B1630] m-0">
                        {item.title}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-[#5B6477] m-0">
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>

                <div
                  className="space-y-3.5 rounded-[20px] border border-[rgba(0,23,67,0.08)] p-5"
                  style={{
                    background:
                      "radial-gradient(60% 100% at 100% 50%, rgba(140, 156, 255, 0.18), transparent 72%), #ffffff",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-[#001743] m-0">
                      Cơ chế tự động bù giờ phút chót
                    </h4>
                    <span className="rounded-full bg-[#EEF1FF] px-3 py-0.5 text-xs font-semibold text-[#001743]">
                      Tối đa 3 lần mỗi người
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                    Để mọi người đều có cơ hội phản hồi công bằng và tránh tình trạng cướp giá ở 1–2 giây cuối, hệ thống tự động gia hạn đồng hồ khi có lượt trả giá sát giờ đóng phiên:
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
                    <div className="rounded-xl bg-[#F7F8FD] px-3.5 py-2.5">
                      <span className="text-[#8B95A8]">Điều kiện kích hoạt</span>
                      <div className="mt-0.5 font-semibold text-[#0B1630]">
                        Còn từ 30 giây trở xuống
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F7F8FD] px-3.5 py-2.5">
                      <span className="text-[#8B95A8]">Khi có lượt mới</span>
                      <div className="mt-0.5 font-semibold text-[#0B1630]">
                        Ghi nhận giá hợp lệ
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#001743] px-3.5 py-2.5 text-white">
                      <span className="text-white/70">Kết quả tức thì</span>
                      <div className="mt-0.5 font-semibold">
                        Tự động cộng thêm 30 giây
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── PHẦN 04: KÝ QUỸ LŨY TIẾN 10% ── */}
            {currentChapter.id === "margin" && (
              <div className="space-y-6">
                <div
                  style={NAVY_CALLOUT_STYLE}
                  className="rounded-[18px] p-4 sm:p-5 text-white"
                >
                  <div className="flex items-center gap-2 text-xs font-medium text-[#B9C6FF]">
                    <ShieldCheck size={14} aria-hidden="true" />
                    <span>Nguyên tắc ký quỹ lũy tiến</span>
                  </div>
                  <div className="mt-2 text-sm sm:text-base font-semibold tracking-[-0.02em] text-white">
                    Cọc ban đầu + Ví khả dụng phải đạt tối thiểu 10% giá định đặt
                  </div>
                  <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-white/80 m-0">
                    Khi giá đấu tăng cao hơn nhiều so với giá khởi điểm, mức cọc ban đầu không còn đủ bảo đảm. Nếu số dư khả dụng trong ví không đủ bù phần chênh lệch lên mức{" "}
                    <strong className="text-white">10% giá đặt</strong>, lệnh trả giá sẽ bị từ chối ngay lập tức.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                  <div className="rounded-2xl border border-[rgba(0,23,67,0.08)] bg-white p-3.5">
                    <div className="text-[#8B95A8]">1. Mức ký quỹ cần đạt</div>
                    <div className="mt-1 text-sm font-semibold text-[#001743] tabular-nums">
                      10% × Giá định đặt
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[rgba(0,23,67,0.08)] bg-white p-3.5">
                    <div className="text-[#8B95A8]">2. Phần cần có thêm</div>
                    <div className="mt-1 text-sm font-semibold text-[#001743] tabular-nums">
                      Mức 10% − Cọc ban đầu
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[rgba(0,23,67,0.08)] bg-white p-3.5">
                    <div className="text-[#8B95A8]">3. Điều kiện đặt lệnh</div>
                    <div className="mt-1 text-sm font-semibold text-[#116B3C] tabular-nums">
                      Ví khả dụng ≥ Phần thiếu
                    </div>
                  </div>
                </div>

                {/* Interactive Margin Calculator */}
                <div className="space-y-4 rounded-[20px] border border-[rgba(0,23,67,0.08)] bg-[#F7F8FD] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#001743] shadow-sm">
                        <Calculator size={14} aria-hidden="true" />
                      </span>
                      <h4 className="text-sm font-semibold text-[#001743] m-0">
                        Ước tính nhanh số dư cần có
                      </h4>
                    </div>
                    <span className="text-xs text-[#8B95A8]">
                      Thay đổi số để xem kết quả ngay
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                    <label className="space-y-1.5">
                      <span className="block font-medium text-[#5B6477]">
                        Giá định đặt (VNĐ)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1000000}
                        value={calcBid}
                        onChange={(e) => setCalcBid(e.target.value)}
                        className={`h-11 w-full rounded-xl border border-[rgba(0,23,67,0.12)] bg-white px-3.5 text-sm font-semibold text-[#001743] tabular-nums ${FOCUS_RING}`}
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="block font-medium text-[#5B6477]">
                        Tiền cọc ban đầu (VNĐ)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={500000}
                        value={calcDeposit}
                        onChange={(e) => setCalcDeposit(e.target.value)}
                        className={`h-11 w-full rounded-xl border border-[rgba(0,23,67,0.12)] bg-white px-3.5 text-sm font-semibold text-[#001743] tabular-nums ${FOCUS_RING}`}
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="block font-medium text-[#5B6477]">
                        Ví khả dụng hiện có (VNĐ)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={500000}
                        value={calcWallet}
                        onChange={(e) => setCalcWallet(e.target.value)}
                        className={`h-11 w-full rounded-xl border border-[rgba(0,23,67,0.12)] bg-white px-3.5 text-sm font-semibold text-[#001743] tabular-nums ${FOCUS_RING}`}
                      />
                    </label>
                  </div>

                  {marginEval.ok ? (
                    <div className="rounded-2xl border border-[#B8E8CA] bg-[#E8F8EF] p-3.5 text-xs leading-relaxed text-[#116B3C]">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Check size={15} strokeWidth={2.4} aria-hidden="true" />
                        <span>
                          Đủ điều kiện đặt mức giá {formatVnd(marginEval.bid)}
                        </span>
                      </div>
                      <p className="mt-1 text-[#116B3C]/90 m-0">
                        Mức ký quỹ 10% là{" "}
                        <strong>{formatVnd(marginEval.required)}</strong> · Đã có cọc{" "}
                        <strong>{formatVnd(marginEval.dep)}</strong> · Ví khả dụng cần tối thiểu{" "}
                        <strong>{formatVnd(marginEval.delta)}</strong> (hiện có{" "}
                        {formatVnd(marginEval.wal)}).
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[#F7CBD2] bg-[#FEF3F2] p-3.5 text-xs leading-relaxed text-[#9F1224]">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <XCircle size={15} aria-hidden="true" />
                        <span>
                          Chưa đủ điều kiện đặt giá — lệnh sẽ bị từ chối
                        </span>
                      </div>
                      <p className="mt-1 m-0">
                        Mức ký quỹ 10% là{" "}
                        <strong>{formatVnd(marginEval.required)}</strong> · Đã có cọc{" "}
                        <strong>{formatVnd(marginEval.dep)}</strong> · Ví khả dụng cần tối thiểu{" "}
                        <strong>{formatVnd(marginEval.delta)}</strong> (bạn đang thiếu{" "}
                        <strong>{formatVnd(marginEval.missing)}</strong>).
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── PHẦN 05: THIẾU TIỀN, GIAN LẬN & Á QUÂN ── */}
            {currentChapter.id === "settlement" && (
              <div className="space-y-5">
                <ol className="relative m-0 ml-3.5 list-none space-y-5 border-l border-[rgba(0,23,67,0.12)] p-0 pl-6">
                  <li className="relative">
                    <span className="absolute -left-[37px] top-0 flex h-7 w-7 items-center justify-center rounded-full bg-[#001743] text-xs font-bold text-white">
                      1
                    </span>
                    <h4 className="text-sm font-semibold text-[#0B1630] m-0">
                      Ngay khi đồng hồ kết thúc phiên
                    </h4>
                    <div className="mt-2.5 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                      <div className="rounded-2xl border border-[rgba(0,23,67,0.08)] bg-[#F7F8FD] p-3.5">
                        <div className="font-semibold text-[#116B3C]">
                          Trường hợp ví đủ tiền
                        </div>
                        <p className="mt-1 leading-relaxed text-[#5B6477] m-0">
                          Hệ thống tự động trích phần còn lại (<em>Giá trúng − Tiền cọc</em>) vào tài khoản giữ tiền trung gian và mở ngay bước ký hợp đồng.
                        </p>
                      </div>
                      <div className="rounded-2xl border border-[rgba(0,23,67,0.08)] bg-[#F7F8FD] p-3.5">
                        <div className="font-semibold text-[#001743]">
                          Trường hợp ví chưa đủ tiền
                        </div>
                        <p className="mt-1 leading-relaxed text-[#5B6477] m-0">
                          <strong className="text-[#0B1630]">Chưa bị phạt ngay.</strong> Ví được mở khóa nạp tiền và Người thắng có thêm{" "}
                          <strong className="text-[#0B1630]">24 giờ</strong> để nạp bổ sung rồi bấm xác nhận thanh toán.
                        </p>
                      </div>
                    </div>
                  </li>

                  <li className="relative">
                    <span className="absolute -left-[37px] top-0 flex h-7 w-7 items-center justify-center rounded-full border border-[#F7CBD2] bg-[#FEF3F2] text-xs font-bold text-[#B80018]">
                      2
                    </span>
                    <h4 className="text-sm font-semibold text-[#0B1630] m-0">
                      Nếu quá 24 giờ không thanh toán hoặc tự ý bỏ mua
                    </h4>
                    <div className="mt-2 rounded-2xl border border-[#F7CBD2] bg-[#FEF3F2]/75 px-4 py-3 text-xs leading-relaxed text-[#7A1220]">
                      Hệ thống tịch thu <strong>100% tiền cọc</strong> của người vi phạm và phân bổ công khai theo tỷ lệ{" "}
                      <strong>50 / 50</strong>: <strong>50% cộng thẳng vào ví Người bán</strong> để bồi thường thiệt hại,{" "}
                      <strong>50% nộp Quỹ bảo đảm an toàn sàn</strong>.
                    </div>
                  </li>

                  <li className="relative">
                    <span className="absolute -left-[37px] top-0 flex h-7 w-7 items-center justify-center rounded-full bg-[#EEF1FB] text-xs font-bold text-[#001743]">
                      3
                    </span>
                    <h4 className="text-sm font-semibold text-[#0B1630] m-0">
                      Kiểm tra 3 điều kiện chống thông đồng mồi giá ảo
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#5B6477] m-0">
                      Trước khi xét chuyển quyền mua cho Người về nhì, hệ thống tự động rà soát để ngăn chiêu trò cài hai tài khoản đẩy giá rồi bỏ cọc mua rẻ:
                    </p>
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
                      <div className="rounded-xl border border-[rgba(0,23,67,0.08)] bg-white p-3">
                        <div className="font-semibold text-[#001743]">
                          Điều kiện 1 · Độc lập
                        </div>
                        <p className="mt-1 leading-relaxed text-[#5B6477] m-0">
                          Phiên có tối thiểu <strong className="text-[#0B1630]">2 người trả giá độc lập</strong>.
                        </p>
                      </div>
                      <div className="rounded-xl border border-[rgba(0,23,67,0.08)] bg-white p-3">
                        <div className="font-semibold text-[#001743]">
                          Điều kiện 2 · Chênh lệch ≤ 1,5 lần
                        </div>
                        <p className="mt-1 leading-relaxed text-[#5B6477] m-0">
                          Giá về nhất <strong className="text-[#0B1630]">không cao quá 1,5 lần (150%)</strong> giá về nhì. Vượt ngưỡng sẽ hủy kết quả phiên và trả SIM cho Người bán.
                        </p>
                      </div>
                      <div className="rounded-xl border border-[rgba(0,23,67,0.08)] bg-white p-3">
                        <div className="font-semibold text-[#001743]">
                          Điều kiện 3 · Người bán duyệt
                        </div>
                        <p className="mt-1 leading-relaxed text-[#5B6477] m-0">
                          Người bán có quyền <strong className="text-[#0B1630]">Đồng ý</strong> hoặc{" "}
                          <strong className="text-[#0B1630]">Từ chối</strong> chuyển quyền mua cho Người về nhì.
                        </p>
                      </div>
                    </div>
                  </li>

                  <li className="relative">
                    <span className="absolute -left-[37px] top-0 flex h-7 w-7 items-center justify-center rounded-full bg-[#E8F8EF] text-xs font-bold text-[#116B3C]">
                      4
                    </span>
                    <h4 className="text-sm font-semibold text-[#0B1630] m-0">
                      Quyền lợi của Người về nhì (Á quân)
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#5B6477] m-0">
                      Khi vượt qua 3 điều kiện trên, Người về nhì được ưu tiên mua theo{" "}
                      <strong className="text-[#0B1630]">đúng mức giá mình đã đặt</strong> (không bị ép trả theo giá người nhất) và có{" "}
                      <strong className="text-[#0B1630]">24 giờ</strong> quyết định &amp; thanh toán.
                    </p>
                    <p className="mt-1.5 text-xs font-medium text-[#116B3C] m-0">
                      Người về nhì hoàn toàn không bắt buộc mua — nếu từ chối (hoặc Người bán không đồng ý), bạn được hoàn 100% tiền cọc, không chịu bất kỳ khoản phạt nào.
                    </p>
                  </li>
                </ol>

                <p className="border-t border-dashed border-[rgba(0,23,67,0.10)] pt-3 text-xs leading-relaxed text-[#5B6477] m-0">
                  <strong className="text-[#0B1630]">Trường hợp hủy phiên do gian lận:</strong> Nếu Quản trị viên phát hiện hành vi gian lận và hủy phiên, tài khoản vi phạm sẽ bị khóa quyền tham gia; toàn bộ người tham gia hợp lệ được mở khóa ví và hoàn trả 100% tiền cọc.
                </p>
              </div>
            )}

            {/* ── PHẦN 06: HỢP ĐỒNG & SANG TÊN ── */}
            {currentChapter.id === "post" && (
              <ol className="m-0 list-none divide-y divide-[rgba(0,23,67,0.08)] border-y border-[rgba(0,23,67,0.08)] p-0">
                <li className="flex items-start gap-4 py-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#001743] text-xs font-bold text-white">
                    01
                  </span>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-[#0B1630] m-0">
                        Ký hợp đồng chuyển nhượng điện tử 3 bên
                      </h4>
                      <span className="rounded-full bg-[#EEF1FF] px-2.5 py-0.5 text-xs font-semibold text-[#001743]">
                        Trong vòng 24 giờ
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                      Ngay khi tài khoản giữ tiền trung gian đủ 100% giá trị SIM, hệ thống tạo hợp đồng điện tử. Người mua và Người bán xác nhận ký số trực tiếp qua ứng dụng{" "}
                      <strong className="text-[#0B1630]">VNPT SmartCA</strong> để niêm phong điện tử có giá trị pháp lý.
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-4 py-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF1FB] text-xs font-bold text-[#001743]">
                    02
                  </span>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-[#0B1630] m-0">
                        Sang tên chính chủ tại cửa hàng nhà mạng
                      </h4>
                      <span className="rounded-full bg-[#EEF1FB] px-2.5 py-0.5 text-xs font-semibold text-[#001743]">
                        Trong vòng 7 ngày
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                      Hai bên hoàn tất thủ tục chuyển quyền sử dụng thuê bao tại điểm giao dịch chính thức của nhà mạng (Viettel, VinaPhone, MobiFone...) và tải ảnh biên nhận bàn giao / tiếp nhận SIM lên hệ thống để sàn kiểm duyệt.
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-4 py-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E8F8EF] text-xs font-bold text-[#116B3C]">
                    03
                  </span>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-[#0B1630] m-0">
                        Xác nhận nhận SIM có sóng &amp; giải ngân
                      </h4>
                      <span className="rounded-full bg-[#E8F8EF] px-2.5 py-0.5 text-xs font-semibold text-[#116B3C]">
                        Hoàn tất giao dịch
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#5B6477] m-0">
                      Sau khi bạn kiểm tra SIM đã có sóng đứng tên chính chủ và hoàn tất biên bản nghiệm thu, hệ thống mới giải ngân tiền giữ hộ cho Người bán và cập nhật quyền sở hữu SIM sang tài khoản của bạn.
                    </p>
                  </div>
                </li>
              </ol>
            )}
          </main>
        </div>

        {/* ─── FOOTER ──────────────────────────────────────────── */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[rgba(0,23,67,0.08)] bg-[#F7F8FD] px-5 py-3.5 sm:px-7">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => selectChapter(Math.max(0, activeIndex - 1))}
              disabled={activeIndex === 0}
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-[rgba(0,23,67,0.12)] bg-white px-4 text-xs font-semibold text-[#001743] transition-colors hover:border-[rgba(0,23,67,0.24)] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Phần trước</span>
            </button>
            <button
              type="button"
              onClick={() =>
                selectChapter(
                  Math.min(AUCTION_RULE_CHAPTERS.length - 1, activeIndex + 1)
                )
              }
              disabled={activeIndex === AUCTION_RULE_CHAPTERS.length - 1}
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-[rgba(0,23,67,0.12)] bg-white px-4 text-xs font-semibold text-[#001743] transition-colors hover:border-[rgba(0,23,67,0.24)] disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
            >
              <span>Phần tiếp</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-4">
            <Link
              href="/regulations"
              onClick={onClose}
              className={`hidden items-center gap-1 text-xs font-semibold text-[#4C5FD5] underline-offset-4 hover:underline sm:inline-flex ${FOCUS_RING}`}
            >
              <span>Xem toàn văn Quy chế</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={onClose}
              style={PRIMARY_BTN_STYLE}
              className={`inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-full px-5 text-xs font-semibold text-white transition-transform hover:-translate-y-px ${FOCUS_RING}`}
            >
              Đã hiểu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AuctionRulesModal;
