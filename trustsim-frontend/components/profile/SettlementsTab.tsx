"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Loader2, RefreshCw, X } from "lucide-react";
import { auctionService, PendingSettlementDto } from "@/services/auctionService";
import { formatPhoneNumber } from "@/services/simService";
import { ToastMessage } from "@/components/ui/Toast";
import { PendingSettlementSortBy } from "@/types/api-filters";
import styles from "./SettlementsTab.module.css";

interface SettlementsTabProps {
  addToast: (toast: Omit<ToastMessage, "id">) => void;
  onOpenDeposit: (amount: number) => void;
  refreshTrigger: number;
}

type RoleFilter = "ALL" | "WINNER" | "RUNNER_UP" | "SELLER";
type SettlementAction =
  | "PAY"
  | "FORFEIT"
  | "ACCEPT_RUNNER_UP"
  | "REJECT_RUNNER_UP"
  | "SELLER_APPROVE"
  | "SELLER_REJECT";

type DialogMode =
  | "PAY"
  | "FORFEIT"
  | "ACCEPT_RUNNER_UP"
  | "REJECT_RUNNER_UP"
  | "SELLER_APPROVE"
  | "SELLER_REJECT";

const FILTER_OPTIONS: ReadonlyArray<{ value: RoleFilter; label: string }> = [
  { value: "ALL", label: "Tất cả" },
  { value: "WINNER", label: "Chờ ký quỹ" },
  { value: "RUNNER_UP", label: "Được mời mua" },
  { value: "SELLER", label: "Duyệt bán cho á quân" },
];

function formatVND(value?: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function getRemaining(deadline?: string) {
  if (!deadline) return { text: "Chưa có hạn", detail: "", urgent: false, ended: false };

  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) {
    return { text: "Chưa có hạn", detail: "", urgent: false, ended: false };
  }
  const diff = date.getTime() - Date.now();
  const detail = `Hạn ${new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date)}`;

  if (diff <= 0) return { text: "Đã hết hạn", detail, urgent: true, ended: true };

  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;
  const text =
    days > 0
      ? `Còn ${days} ngày${hours > 0 ? ` ${hours} giờ` : ""}`
      : hours > 0
        ? `Còn ${hours} giờ${minutes > 0 ? ` ${minutes} phút` : ""}`
        : `Còn ${Math.max(minutes, 1)} phút`;

  return { text, detail, urgent: diff <= 2 * 60 * 60 * 1000, ended: false };
}

function isBuyer(item: PendingSettlementDto) {
  return item.role === "WINNER" || item.role === "RUNNER_UP";
}

function isSellerItem(item: PendingSettlementDto) {
  return item.actionRequired === "DECIDE_RUNNER_UP" || item.role === "SELLER";
}

function isRunnerUpItem(item: PendingSettlementDto) {
  return !isSellerItem(item) && (item.actionRequired === "RESPOND_RUNNER_UP_OFFER" || item.role === "RUNNER_UP");
}

function getRoleDisplay(item: PendingSettlementDto) {
  if (isSellerItem(item)) {
    return "Bạn bán";
  }
  if (isRunnerUpItem(item)) {
    return "Á quân";
  }
  return "Người thắng";
}

export default function SettlementsTab({
  addToast,
  onOpenDeposit,
  refreshTrigger,
}: SettlementsTabProps) {
  const [items, setItems] = useState<PendingSettlementDto[]>([]);
  const [filter, setFilter] = useState<RoleFilter>("ALL");
  const [pageIndex, setPageIndex] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [selected, setSelected] = useState<PendingSettlementDto | null>(null);
  const [dialogMode, setDialogMode] = useState<DialogMode>("PAY");
  const [, setTick] = useState(0);

  const fetchSettlements = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setLoadError(false);

      try {
        const data = await auctionService.getPendingSettlements({
          pageIndex,
          pageSize: 10,
          role: filter === "ALL" ? undefined : filter,
          sortBy: PendingSettlementSortBy.Deadline,
          sortOrder: "Asc",
        });
        setItems(data.items || []);
        setTotalCount(data.totalCount);
        setTotalPages(Math.max(data.totalPages, 1));
      } catch (error) {
        setLoadError(true);
        if (silent) {
          addToast({
            type: "error",
            title: "Chưa cập nhật được danh sách",
            message: error instanceof Error ? error.message : "Vui lòng kiểm tra lại kết nối mạng.",
          });
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [addToast, filter, pageIndex]
  );

  useEffect(() => {
    void fetchSettlements();
  }, [fetchSettlements, refreshTrigger]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selected) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !actionLoading) {
        setSelected(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selected, actionLoading]);

  const urgentCount = useMemo(
    () => items.filter((item) => getRemaining(item.deadline).urgent).length,
    [items]
  );

  const visibleItems = useMemo(() => {
    return [...items].sort((a, b) => {
      const aTime = a.deadline ? new Date(a.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.deadline ? new Date(b.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });
  }, [items]);

  const runAction = async (action: SettlementAction) => {
    if (!selected || actionLoading) return;
    setActionLoading(true);

    try {
      if (action === "PAY") await auctionService.confirmWinnerPayment(selected.auctionId);
      if (action === "FORFEIT") await auctionService.forfeitWinnerPurchase(selected.auctionId);
      if (action === "ACCEPT_RUNNER_UP") await auctionService.acceptRunnerUpOffer(selected.auctionId);
      if (action === "REJECT_RUNNER_UP") await auctionService.rejectRunnerUpOffer(selected.auctionId);
      if (action === "SELLER_APPROVE") await auctionService.sellerDecideRunnerUp(selected.auctionId, true);
      if (action === "SELLER_REJECT") await auctionService.sellerDecideRunnerUp(selected.auctionId, false);

      const messages: Record<SettlementAction, string> = {
        PAY: "Đã thanh toán đủ tiền ký quỹ và chuyển sang bước ký hợp đồng.",
        FORFEIT: "Đã ghi nhận việc từ bỏ quyền mua.",
        ACCEPT_RUNNER_UP:
          "Đã nhận quyền mua Á quân. Vui lòng hoàn tất thanh toán phần tiền còn lại trong thời hạn ân hạn để mở hợp đồng.",
        REJECT_RUNNER_UP: "Đã từ chối quyền mua.",
        SELLER_APPROVE: "Đã đồng ý bán cho người trả giá kế tiếp.",
        SELLER_REJECT: "Đã từ chối bán cho người trả giá kế tiếp.",
      };

      addToast({ type: "success", title: "Đã cập nhật", message: messages[action] });
      setSelected(null);
      await fetchSettlements(true);
    } catch (error) {
      addToast({
        type: "error",
        title: "Thao tác không thành công",
        message: error instanceof Error ? error.message : "Vui lòng thử lại sau.",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const openDialog = (item: PendingSettlementDto, mode: DialogMode) => {
    setDialogMode(mode);
    setSelected(item);
  };

  const handlePrimaryClick = (item: PendingSettlementDto) => {
    if (isSellerItem(item)) {
      openDialog(item, "SELLER_APPROVE");
      return;
    }
    if (isRunnerUpItem(item)) {
      openDialog(item, "ACCEPT_RUNNER_UP");
      return;
    }
    if (item.deficitAmount > 0 && isBuyer(item)) {
      onOpenDeposit(item.deficitAmount);
      return;
    }
    openDialog(item, "PAY");
  };

  const modalTitle = useMemo(() => {
    switch (dialogMode) {
      case "FORFEIT":
        return "Xác nhận từ bỏ quyền mua";
      case "PAY":
        return "Xác nhận thanh toán ký quỹ";
      case "ACCEPT_RUNNER_UP":
        return "Xác nhận nhận quyền mua";
      case "REJECT_RUNNER_UP":
        return "Từ chối đề nghị mua";
      case "SELLER_APPROVE":
        return "Đồng ý bán cho người trả giá kế tiếp";
      case "SELLER_REJECT":
        return "Từ chối bán cho á quân";
    }
  }, [dialogMode]);

  const modalPortal = selected ? (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !actionLoading) {
          setSelected(null);
        }
      }}
    >
      <section
        className={styles.modalCard}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settlement-dialog-title"
      >
        <header className={styles.modalHead}>
          <div>
            <h2 id="settlement-dialog-title" className={styles.modalTitle}>
              {modalTitle}
            </h2>
            <p className={styles.modalSim}>{formatPhoneNumber(selected.simPhoneNumber)}</p>
          </div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            disabled={actionLoading}
            aria-label="Đóng"
            className={styles.modalClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className={styles.modalBody}>
          {dialogMode === "FORFEIT" && (
            <>
              <p className={styles.modalAlertDanger}>
                Khi từ bỏ, bạn mất quyền mua SIM{" "}
                <strong>{formatPhoneNumber(selected.simPhoneNumber)}</strong> và khoản tiền cọc
                đang giữ <strong>{formatVND(selected.depositLocked)}</strong> sẽ bị xử lý theo
                quy chế sàn.
              </p>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setSelected(null)}
                  className={styles.btnSecondaryPill}
                >
                  Quay lại
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => void runAction("FORFEIT")}
                  className={styles.btnDangerPill}
                >
                  {actionLoading ? "Đang xử lý…" : "Xác nhận từ bỏ"}
                </button>
              </div>
            </>
          )}

          {dialogMode === "PAY" && (
            <>
              <div className={styles.modalBreakdown}>
                <div className={styles.mbRow}>
                  <span>Giá trúng đấu giá</span>
                  <strong>{formatVND(selected.finalPrice)}</strong>
                </div>
                <div className={styles.mbRow}>
                  <span>Đã trừ tiền cọc đang giữ</span>
                  <strong>− {formatVND(selected.depositLocked)}</strong>
                </div>
                <div className={`${styles.mbRow} ${styles.mbRowTotal}`}>
                  <span>Thanh toán ngay từ ví</span>
                  <strong>{formatVND(selected.remainingPaymentRequired)}</strong>
                </div>
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setSelected(null)}
                  className={styles.btnSecondaryPill}
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => void runAction("PAY")}
                  className={styles.btnPrimaryPill}
                >
                  {actionLoading
                    ? "Đang xử lý…"
                    : `Thanh toán ${formatVND(selected.remainingPaymentRequired)}`}
                </button>
              </div>
            </>
          )}

          {dialogMode === "ACCEPT_RUNNER_UP" && (
            <>
              <p className={styles.modalDesc}>
                Bạn là người trả giá kế tiếp cho SIM{" "}
                <strong>{formatPhoneNumber(selected.simPhoneNumber)}</strong>. Khi nhận quyền mua,
                hệ thống sẽ tái khóa khoản cọc tối thiểu quy định (nếu có) và chuyển sang bước
                thanh toán phần tiền còn lại trước khi ký hợp đồng.
              </p>
              <div className={styles.modalBreakdown}>
                <div className={styles.mbRow}>
                  <span>Giá đề nghị mua</span>
                  <strong>{formatVND(selected.finalPrice)}</strong>
                </div>
                <div className={styles.mbRow}>
                  <span>Đã trừ tiền cọc</span>
                  <strong>− {formatVND(selected.depositLocked)}</strong>
                </div>
                <div className={`${styles.mbRow} ${styles.mbRowTotal}`}>
                  <span>Số tiền cần thanh toán</span>
                  <strong>{formatVND(selected.remainingPaymentRequired)}</strong>
                </div>
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setSelected(null)}
                  className={styles.btnSecondaryPill}
                >
                  Để sau
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => void runAction("ACCEPT_RUNNER_UP")}
                  className={styles.btnPrimaryPill}
                >
                  {actionLoading ? "Đang xử lý…" : "Xác nhận nhận quyền mua"}
                </button>
              </div>
            </>
          )}

          {dialogMode === "REJECT_RUNNER_UP" && (
            <>
              <p className={styles.modalDesc}>
                Bạn xác nhận từ chối đề nghị mua quyền kế tiếp cho SIM{" "}
                <strong>{formatPhoneNumber(selected.simPhoneNumber)}</strong>? Tiền cọc của bạn sẽ
                được xử lý theo quy chế sàn.
              </p>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setSelected(null)}
                  className={styles.btnSecondaryPill}
                >
                  Quay lại
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => void runAction("REJECT_RUNNER_UP")}
                  className={styles.btnDangerPill}
                >
                  {actionLoading ? "Đang xử lý…" : "Xác nhận từ chối"}
                </button>
              </div>
            </>
          )}

          {dialogMode === "SELLER_APPROVE" && (
            <>
              <p className={styles.modalDesc}>
                Người thắng trước đã từ bỏ quyền mua. Bạn có đồng ý bán SIM cho người trả giá kế
                tiếp theo mức giá bên dưới không?
              </p>
              <div className={styles.modalBreakdown}>
                <div className={styles.mbRow}>
                  <span>Giá thắng trước (đã hủy)</span>
                  <strong>{formatVND(selected.finalPrice)}</strong>
                </div>
                <div className={`${styles.mbRow} ${styles.mbRowTotal}`}>
                  <span>Giá bán cho á quân</span>
                  <strong>{formatVND(selected.runnerUpFinalPrice)}</strong>
                </div>
              </div>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setSelected(null)}
                  className={styles.btnSecondaryPill}
                >
                  Để sau
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => void runAction("SELLER_APPROVE")}
                  className={styles.btnPrimaryPill}
                >
                  {actionLoading ? "Đang xử lý…" : "Xác nhận đồng ý bán"}
                </button>
              </div>
            </>
          )}

          {dialogMode === "SELLER_REJECT" && (
            <>
              <p className={styles.modalDesc}>
                Bạn xác nhận không bán SIM{" "}
                <strong>{formatPhoneNumber(selected.simPhoneNumber)}</strong> cho người trả giá kế
                tiếp ở mức <strong>{formatVND(selected.runnerUpFinalPrice)}</strong>?
              </p>
              <div className={styles.modalActions}>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setSelected(null)}
                  className={styles.btnSecondaryPill}
                >
                  Quay lại
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => void runAction("SELLER_REJECT")}
                  className={styles.btnDangerPill}
                >
                  {actionLoading ? "Đang xử lý…" : "Xác nhận từ chối bán"}
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  ) : null;

  if (loading) {
    return (
      <div className={styles.root}>
        <div className={styles.stateBox}>
          <Loader2 className="size-5 animate-spin text-[#001743]" aria-hidden="true" />
          <p className={styles.stateDesc}>Đang tải các giao dịch cần hoàn tất…</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <header className={styles.panelHead}>
        <h2 className={styles.panelTitle}>Ký quỹ &amp; quyền mua</h2>
        <div className={styles.panelCounters}>
          <span>
            <strong className={styles.counterStrong}>{totalCount}</strong>
            việc cần xử lý
          </span>
          {urgentCount > 0 && <span className={styles.counterUrgent}>{urgentCount} sắp hết hạn</span>}
        </div>
      </header>

      <div className={styles.filterBar}>
        <div className={styles.filterGroup} role="group" aria-label="Lọc theo vai trò">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(opt.value);
                  setPageIndex(1);
                }}
                className={`${styles.filterPill} ${active ? styles.filterPillActive : ""}`}
              >
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void fetchSettlements(true)}
          disabled={refreshing}
          aria-label="Tải lại danh sách"
          className={styles.btnRefresh}
        >
          <RefreshCw
            size={14}
            className={refreshing ? "animate-spin" : ""}
            aria-hidden="true"
          />
          <span>Làm mới</span>
        </button>
      </div>

      {loadError ? (
        <div className={styles.stateBox}>
          <h3 className={styles.stateTitle}>Chưa tải được danh sách</h3>
          <p className={styles.stateDesc}>
            Kết nối đang gián đoạn. Các giao dịch của bạn vẫn được giữ nguyên.
          </p>
          <button
            type="button"
            onClick={() => void fetchSettlements()}
            className={styles.btnSecondaryPill}
          >
            Tải lại
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className={styles.stateBox}>
          <h3 className={styles.stateTitle}>Không có giao dịch nào cần xử lý</h3>
          <p className={styles.stateDesc}>
            Khi một phiên kết thúc và cần bạn thanh toán ký quỹ hoặc xác nhận quyền mua, phiên đó
            sẽ xuất hiện tại đây.
          </p>
          <Link href="/auctions" className={styles.btnPrimaryPill}>
            Khám phá sàn đấu giá
          </Link>
        </div>
      ) : (
        <>
          <ul className={styles.cardStack}>
            {visibleItems.map((item) => {
              const remaining = getRemaining(item.deadline);
              const seller = isSellerItem(item);
              const runnerUp = isRunnerUpItem(item);
              const roleInfo = getRoleDisplay(item);
              const hasDeficit = !seller && item.deficitAmount > 0;

              const primaryLabel = seller
                ? "Đồng ý bán"
                : runnerUp
                  ? "Nhận quyền mua"
                  : hasDeficit
                    ? "Nạp thêm"
                    : "Thanh toán";
              return (
                <li
                  key={`${item.auctionId}-${item.role}`}
                  className={styles.card}
                >
                  <div className={styles.simIdentity}>
                    <p className={styles.simNumber}>{formatPhoneNumber(item.simPhoneNumber)}</p>
                    <p className={styles.simMeta}>{item.auctionCode} · {item.carrierName || "Chưa rõ nhà mạng"}</p>
                    <span className={styles.roleLabel}>{roleInfo}</span>
                  </div>

                  <div className={styles.paymentCell}>
                    <div className={styles.paymentLine}>
                      <span>{seller ? "Giá á quân đề nghị" : "Cần thanh toán"}</span>
                      <strong>{formatVND(seller ? item.runnerUpFinalPrice : item.remainingPaymentRequired)}</strong>
                    </div>
                    {seller ? (
                      <p className={styles.paymentMeta}>Giá thắng trước: {formatVND(item.finalPrice)}</p>
                    ) : (
                      <>
                        <p className={styles.paymentMeta}>
                          {runnerUp ? "Giá đề nghị" : "Giá trúng"} {formatVND(item.finalPrice)} · Cọc {formatVND(item.depositLocked)}
                        </p>
                        {hasDeficit && <p className={styles.deficit}>Ví thiếu {formatVND(item.deficitAmount)}</p>}
                      </>
                    )}
                  </div>

                  <div className={styles.deadlineBox}>
                    <div className={remaining.urgent ? styles.counterUrgent : styles.deadlineRemaining}>{remaining.text}</div>
                    {remaining.detail && <div className={styles.deadlineExact}>{remaining.detail}</div>}
                  </div>
                  <div className={styles.cardActions}>
                    <div className={styles.actionLeft}>
                      {!seller && !runnerUp && !remaining.ended && (
                        <button
                          type="button"
                          onClick={() => openDialog(item, "FORFEIT")}
                          className={styles.btnDestructiveLink}
                        >
                          Từ bỏ quyền mua
                        </button>
                      )}
                      {runnerUp && !remaining.ended && (
                        <button
                          type="button"
                          onClick={() => openDialog(item, "REJECT_RUNNER_UP")}
                          className={styles.btnDestructiveLink}
                        >
                          Từ chối đề nghị
                        </button>
                      )}
                      {seller && !remaining.ended && (
                        <button
                          type="button"
                          onClick={() => openDialog(item, "SELLER_REJECT")}
                          className={styles.btnDestructiveLink}
                        >
                          Từ chối bán
                        </button>
                      )}
                    </div>

                    <div className={styles.actionRight}>
                      {isBuyer(item) && (
                        <Link
                          href={`/auctions/${item.auctionId}/payment`}
                          className={styles.btnSecondaryPill}
                        >
                          Xem chi tiết
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={remaining.ended}
                        onClick={() => handlePrimaryClick(item)}
                        className={styles.btnPrimaryPill}
                      >
                        {primaryLabel}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {totalPages > 1 && (
            <nav className={styles.panelFooter} aria-label="Phân trang ký quỹ">
              <button type="button" disabled={pageIndex <= 1} onClick={() => setPageIndex((page) => Math.max(1, page - 1))} className={styles.pageBtn}>
                Trước
              </button>
              <span>Trang {pageIndex}/{totalPages}</span>
              <button type="button" disabled={pageIndex >= totalPages} onClick={() => setPageIndex((page) => Math.min(totalPages, page + 1))} className={styles.pageBtn}>
                Sau
              </button>
            </nav>
          )}
        </>
      )}

      {typeof document !== "undefined" && modalPortal
        ? createPortal(modalPortal, document.body)
        : null}
    </div>
  );
}
