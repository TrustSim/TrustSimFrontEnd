"use client";

import React, { useState, useEffect, use, useMemo, useCallback } from "react";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import {
  auctionService,
  AuctionDto,
  AuctionResultDto,
  PendingSettlementDto,
} from "@/services/auctionService";
import { walletService } from "@/services/walletService";
import { tradeService } from "@/services/tradeService";
import type { TradeTransactionDto } from "@/types/trade";
import { WalletDto } from "@/types/wallet";
import { formatPhoneNumber } from "@/services/simService";
import { ToastContainer, ToastMessage } from "@/components/ui/Toast";
import { DepositModal } from "@/components/wallet/DepositModal";
import { getWalletStatusMeta } from "@/components/wallet/walletFormatters";
import { RefreshCw, ArrowRight, X } from "lucide-react";
import styles from "@/components/disputes/SoftCloudDetail.module.css";

function formatVND(val?: number | null): string {
  if (val === undefined || val === null || isNaN(val)) return "0 ₫";
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(val);
}

function formatDeadline(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export default function AuctionPaymentTerminalPage({
  params,
}: {
  params: Promise<{ id: string }> | { id: string };
}) {
  const resolvedParams =
    typeof (params as { then?: unknown })?.then === "function"
      ? use(params as Promise<{ id: string }>)
      : (params as { id: string });
  const auctionId = resolvedParams.id;

  const [auction, setAuction] = useState<AuctionDto | null>(null);
  const [wallet, setWallet] = useState<WalletDto | null>(null);
  const [settlement, setSettlement] = useState<PendingSettlementDto | null>(
    null
  );
  const [trade, setTrade] = useState<TradeTransactionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [depositInitialAmount, setDepositInitialAmount] = useState(0);
  const [forfeitModalOpen, setForfeitModalOpen] = useState(false);
  const [forfeitReason, setForfeitReason] = useState("");
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [runnerUpRejected, setRunnerUpRejected] = useState(false);

  const addToast = useCallback((toast: Omit<ToastMessage, "id">) => {
    const id = Date.now().toString() + Math.random().toString();
    setToasts((prev) => [...prev, { ...toast, id }]);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const fetchData = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const [auctionData, walletData, myTrades] = await Promise.all([
          auctionService.getAuctionById(auctionId),
          walletService
            .getMyWallet({ includeDemoDeposits: false })
            .catch(() => null),
          tradeService.getMyTrades({ pageSize: 50 }).catch(() => null),
        ]);

        setAuction(auctionData);
        setWallet(walletData);
        setTrade(
          myTrades?.items?.find((t) => t.auctionId === auctionId) ?? null
        );

        const settlements = await auctionService.getPendingSettlements({
          keyword: auctionData.auctionCode,
          pageSize: 20,
        });
        const matched = settlements.items.find(
          (s: PendingSettlementDto) => s.auctionId === auctionId
        );
        setSettlement(matched ?? null);
      } catch (err: unknown) {
        setSettlement(null);
        addToast({
          type: "error",
          title: "Tải dữ liệu thất bại",
          message:
            err instanceof Error && err.message
              ? err.message
              : "Không thể tải thông tin thanh toán quyết toán.",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [auctionId, addToast]
  );

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const result: AuctionResultDto | undefined = auction?.result;

  const isAlreadyPaid = Boolean(
    paymentSuccess ||
      result?.auctionResultStatus === "CONFIRMED" ||
      result?.auctionResultStatus === "SETTLED" ||
      result?.auctionResultStatus === 2 ||
      result?.auctionResultStatus === 4 ||
      Boolean(result?.settledAt) ||
      Boolean(trade)
  );

  const isRunnerUp = settlement
    ? settlement.role === "RUNNER_UP"
    : result?.winType === "RUNNER_UP_TAKEOVER" || result?.winType === 1;

  const purchasePrice = useMemo(() => {
    if (trade?.escrowAmount) return trade.escrowAmount;
    if (settlement?.finalPrice) return settlement.finalPrice;
    if (isRunnerUp && result?.runnerUpFinalPrice)
      return result.runnerUpFinalPrice;
    return result?.finalPrice || auction?.currentPrice || 0;
  }, [trade, settlement, isRunnerUp, result, auction]);

  const depositLocked = useMemo(() => {
    if (isAlreadyPaid) return 0;
    return settlement?.depositLocked ?? 0;
  }, [settlement, isAlreadyPaid]);

  const remainingPaymentRequired = useMemo(() => {
    if (isAlreadyPaid) return 0;
    return settlement?.remainingPaymentRequired ?? 0;
  }, [settlement, isAlreadyPaid]);

  const availableBalance =
    settlement?.availableBalance ?? wallet?.availableBalance ?? 0;

  const deficitAmount = useMemo(() => {
    if (isAlreadyPaid) return 0;
    return settlement?.deficitAmount ?? 0;
  }, [settlement, isAlreadyPaid]);

  const hasPaymentAction =
    settlement?.role === "WINNER" || settlement?.role === "RUNNER_UP";
  const isRunnerUpOffer =
    isRunnerUp && settlement?.actionRequired === "RESPOND_RUNNER_UP_OFFER";
  const walletStatusMeta = getWalletStatusMeta(wallet?.walletStatus);
  const isWalletLocked = wallet?.walletStatus === "LOCKED";
  const isWalletFrozenForRunnerUp = Boolean(
    isRunnerUpOffer && wallet && wallet.walletStatus !== "ACTIVE"
  );
  const canPay = hasPaymentAction && deficitAmount === 0 && !isWalletLocked;
  const balanceAfterPay = availableBalance - remainingPaymentRequired;

  const deadlineDateStr =
    settlement?.deadline ||
    result?.paymentDeadline ||
    result?.runnerUpPaymentDeadline;

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (!deadlineDateStr || isAlreadyPaid) {
      setRemainingSeconds(null);
      return;
    }
    const target = new Date(deadlineDateStr).getTime();
    const updateTimer = () => {
      const diff = Math.floor((target - Date.now()) / 1000);
      setRemainingSeconds(diff > 0 ? diff : 0);
    };
    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [deadlineDateStr, isAlreadyPaid]);

  const formattedCountdown = useMemo(() => {
    if (remainingSeconds === null || isAlreadyPaid) return null;
    if (remainingSeconds <= 0) return "Đã hết hạn thanh toán";
    const hours = Math.floor(remainingSeconds / 3600);
    const minutes = Math.floor((remainingSeconds % 3600) / 60);
    const secs = remainingSeconds % 60;
    return `Còn ${hours.toString().padStart(2, "0")}h ${minutes
      .toString()
      .padStart(2, "0")}m ${secs.toString().padStart(2, "0")}s`;
  }, [remainingSeconds, isAlreadyPaid]);

  const isExpired =
    remainingSeconds !== null && remainingSeconds <= 0 && !isAlreadyPaid;
  const deadlineLabel = formatDeadline(deadlineDateStr);

  const handleConfirmPayment = async () => {
    if (!auction) return;
    if (!canPay) {
      setDepositInitialAmount(deficitAmount);
      setDepositModalOpen(true);
      return;
    }

    setActionLoading("PAY");
    try {
      await auctionService.confirmWinnerPayment(auction.id);
      setPaymentSuccess(true);
      addToast({
        type: "success",
        title: "Thanh toán ký quỹ thành công",
        message: `Đã chuyển ${formatVND(
          remainingPaymentRequired
        )} vào tài khoản ký quỹ. Hợp đồng chuyển nhượng số đã sẵn sàng ký kết.`,
      });
      await fetchData(true);
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Thanh toán thất bại",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Không thể thực hiện thanh toán quyết toán.",
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAcceptRunnerUp = async () => {
    if (!auction) return;
    if (wallet && wallet.walletStatus !== "ACTIVE") {
      addToast({
        type: "error",
        title: "Ví không ở trạng thái ACTIVE",
        message:
          walletStatusMeta.bannerText ||
          "Ví tiền phải ở trạng thái ACTIVE mới có thể nhận quyền mua Á quân.",
      });
      return;
    }
    setActionLoading("ACCEPT_RUNNER_UP");
    try {
      await auctionService.acceptRunnerUpOffer(auction.id);
      addToast({
        type: "success",
        title: "Đã nhận quyền mua Á quân",
        message:
          "Hệ thống đã khóa cọc quy định (nếu có) và chuyển sang bước Thanh toán phần tiền còn lại trước hạn để mở hợp đồng.",
      });
      await fetchData(true);
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Thao tác thất bại",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Không thể chấp thuận quyền mua.",
      });
      void walletService.getMyWallet({ includeDemoDeposits: false }).then(setWallet).catch(() => undefined);
    } finally {
      setActionLoading(null);
    }
  };

  const handleRejectRunnerUp = async () => {
    if (!auction) return;
    setActionLoading("REJECT_RUNNER_UP");
    try {
      await auctionService.rejectRunnerUpOffer(auction.id);
      setRunnerUpRejected(true);
      addToast({
        type: "info",
        title: "Đã từ chối lời mời mua SIM",
        message: `Bạn đã từ chối nhận mua SIM ${formatPhoneNumber(
          auction.simPhoneNumber
        )}. Tiền cọc đã được hoàn trả về ví khả dụng.`,
      });
      await fetchData(true);
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Thao tác thất bại",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Không thể từ chối nhận mua.",
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleForfeit = async () => {
    if (!auction) return;
    setActionLoading("FORFEIT");
    try {
      await auctionService.forfeitWinnerPurchase(
        auction.id,
        forfeitReason.trim() || "Người mua chủ động từ bỏ quyền mua SIM"
      );
      setForfeitModalOpen(false);
      addToast({
        type: "warning",
        title: "Đã từ bỏ quyền mua SIM",
        message:
          "Hệ thống đã ghi nhận việc từ bỏ quyền mua và xử lý tiền cọc theo quy chế sàn.",
      });
      await fetchData(true);
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Thao tác thất bại",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Không thể từ bỏ quyền mua.",
      });
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className={styles.pageShell}>
      <Navbar />

      <main className={styles.pageMain}>
        <div className={styles.crumbRow}>
          <Link href="/profile?tab=settlements" className={styles.crumbLink}>
            ← Ký quỹ &amp; quyền mua
          </Link>
          <div className={styles.crumbActions}>
            <button
              type="button"
              onClick={() => void fetchData(true)}
              disabled={refreshing}
              className={styles.btnGhost}
            >
              <RefreshCw
                size={14}
                className={refreshing ? "animate-spin" : ""}
              />
              <span>Đồng bộ</span>
            </button>
            <Link href={`/auctions/${auctionId}`} className={styles.btnGhost}>
              Xem phòng đấu giá
            </Link>
          </div>
        </div>

        {loading ? (
          <section className={styles.sheet}>
            <div className={styles.emptyBox}>
              <RefreshCw size={24} className="animate-spin text-[#001743]" />
              <p className={styles.pageSubtitle}>
                Đang đối soát thông tin ký quỹ và số dư ví...
              </p>
            </div>
          </section>
        ) : !auction ? (
          <section className={styles.sheet}>
            <div className={styles.emptyBox}>
              <h1 className={styles.pageTitle} style={{ fontSize: 18 }}>
                Không tìm thấy phiên đấu giá
              </h1>
              <p className={styles.pageSubtitle} style={{ maxWidth: 420 }}>
                Phiên đấu giá không tồn tại hoặc bạn không có quyền thanh toán
                phiên này.
              </p>
              <Link
                href="/profile?tab=settlements"
                className={styles.btnPrimary}
                style={{ marginTop: 10 }}
              >
                Về Ký quỹ &amp; quyền mua
              </Link>
            </div>
          </section>
        ) : !isAlreadyPaid && !hasPaymentAction ? (
          <section className={styles.sheet}>
            <div className={styles.emptyBox}>
              <h1 className={styles.pageTitle} style={{ fontSize: 18 }}>
                Không có yêu cầu ký quỹ đang chờ
              </h1>
              <p className={styles.pageSubtitle} style={{ maxWidth: 420 }}>
                Phiên #{auction.auctionCode} hiện không có khoản thanh toán nào
                đang chờ bạn xử lý.
              </p>
              <Link
                href="/profile?tab=settlements"
                className={styles.btnGhost}
                style={{ marginTop: 10 }}
              >
                Về Ký quỹ &amp; quyền mua
              </Link>
            </div>
          </section>
        ) : (
          <>
            <div className={styles.pageHead}>
              <div>
                <h1 className={styles.pageTitle}>
                  {isAlreadyPaid
                    ? "Đã hoàn tất ký quỹ bảo chứng"
                    : isRunnerUp
                      ? "Nhận quyền mua SIM (Á quân)"
                      : "Thanh toán ký quỹ trúng đấu giá"}
                </h1>
                <p className={styles.pageSubtitle}>
                  Phiên đấu giá #{auction.auctionCode} ·{" "}
                  {isRunnerUp
                    ? "Quyền mua được chuyển giao sau khi người thắng trước bỏ cọc"
                    : "Khoản tiền được bảo chứng an toàn cho đến khi sang tên SIM thành công"}
                </p>
              </div>
            </div>

            <div className={styles.splitLayout}>
              {/* ── CỘT TRÁI: BẢNG QUYẾT TOÁN KÝ QUỸ ── */}
              <section className={styles.sheet}>
                {isAlreadyPaid && (
                  <div className={`${styles.callout} ${styles.calloutOk}`}>
                    <strong>
                      Đã phong tỏa đủ 100% giá trị giao dịch (
                      {formatVND(trade?.escrowAmount || purchasePrice)}).
                    </strong>{" "}
                    Hợp đồng chuyển nhượng điện tử đã được kích hoạt để hai bên
                    ký kết xác thực qua VNPT SmartCA.
                  </div>
                )}

                {runnerUpRejected && (
                  <div className={styles.callout}>
                    <strong>Bạn đã từ chối lời mời mua SIM.</strong> Tiền cọc
                    tham gia đã được hoàn trả về ví khả dụng của bạn theo quy
                    định.
                  </div>
                )}

                {!isAlreadyPaid && !runnerUpRejected && isRunnerUpOffer && (
                  <div className={styles.callout}>
                    <strong>Bạn đang được mời mua theo mức giá Á quân.</strong>{" "}
                    Nếu từ chối lời mời này, tiền cọc tham gia của bạn sẽ được
                    hoàn trả 100% về ví mà không bị phạt.
                  </div>
                )}

                <div className={styles.simStrip}>
                  <div>
                    <div className={styles.simPhone}>
                      {formatPhoneNumber(auction.simPhoneNumber)}
                    </div>
                    <div className={styles.simMeta}>
                      {auction.carrierName} ·{" "}
                      {auction.auctionType === "DUTCH"
                        ? "Đấu giá giảm dần"
                        : "Đấu giá tăng dần"}{" "}
                      ·{" "}
                      <strong>
                        {isRunnerUp ? "Vai trò: Á quân" : "Vai trò: Người thắng"}
                      </strong>
                    </div>
                  </div>
                  {isAlreadyPaid ? (
                    <span className={styles.statusPill}>
                      <span className={`${styles.dot} ${styles.dotOk}`} />
                      Đã ký quỹ 100%
                    </span>
                  ) : formattedCountdown ? (
                    <div
                      className={`${styles.timerPill} ${
                        isExpired ? styles.timerPillExpired : ""
                      }`}
                    >
                      {formattedCountdown}
                    </div>
                  ) : null}
                </div>

                <div className={styles.sectionKicker}>
                  Chi tiết quyết toán ký quỹ
                </div>
                <div className={styles.ledger}>
                  <div className={styles.ledgerRow}>
                    <span className={styles.ledgerKey}>
                      {isRunnerUp
                        ? "Mức giá Á quân của bạn"
                        : "Giá trúng đấu giá chính thức"}
                    </span>
                    <span className={styles.ledgerVal}>
                      {formatVND(purchasePrice)}
                    </span>
                  </div>

                  {!isAlreadyPaid && depositLocked > 0 && (
                    <div className={styles.ledgerRow}>
                      <span className={styles.ledgerKey}>
                        Tiền cọc đang tạm khóa (tự động cấn trừ)
                        <span className={styles.ledgerKeySub}>
                          Đã giữ từ lúc đăng ký tham gia phiên
                        </span>
                      </span>
                      <span
                        className={`${styles.ledgerVal} ${styles.ledgerValPlus}`}
                      >
                        − {formatVND(depositLocked)}
                      </span>
                    </div>
                  )}

                  <div className={styles.ledgerRow}>
                    <span className={styles.ledgerKey}>
                      Phí nền tảng người mua
                    </span>
                    <span className={styles.ledgerVal}>0 ₫</span>
                  </div>

                  <div
                    className={`${styles.ledgerRow} ${styles.ledgerRowTotal}`}
                  >
                    <span
                      className={styles.ledgerKey}
                      style={{ fontWeight: 700, color: "#001743" }}
                    >
                      {isAlreadyPaid
                        ? "Tổng tiền đã đưa vào ký quỹ"
                        : "Số tiền cần thanh toán thêm"}
                      <span className={styles.ledgerKeySub}>
                        {isAlreadyPaid
                          ? "Đang được TrustSim bảo chứng an toàn"
                          : deadlineLabel
                            ? `Hạn cuối thanh toán: ${deadlineLabel}`
                            : "Giữ an toàn trong quỹ ký quỹ trung gian"}
                      </span>
                    </span>
                    <span
                      className={`${styles.ledgerVal} ${styles.ledgerValGrand}`}
                    >
                      {formatVND(
                        isAlreadyPaid
                          ? trade?.escrowAmount || purchasePrice
                          : remainingPaymentRequired
                      )}
                    </span>
                  </div>
                </div>

                <div className={styles.policyList}>
                  <div>
                    <strong>Cơ chế bảo vệ 3 lớp của TrustSim:</strong>
                  </div>
                  <div>
                    1. Toàn bộ tiền mua được giữ trong tài khoản ký quỹ, chỉ
                    giải ngân cho người bán sau khi hoàn tất sang tên chính chủ.
                  </div>
                  <div>
                    2. Hợp đồng chuyển nhượng điện tử được ký xác thực qua VNPT
                    SmartCA ngay sau bước ký quỹ.
                  </div>
                  <div>
                    3. Nếu bên bán không bàn giao SIM đúng hạn hoặc phát sinh
                    tranh chấp hợp lệ, bạn được hoàn 100% số tiền đã ký quỹ.
                  </div>
                </div>
              </section>

              {/* ── CỘT PHẢI: MIDNIGHT NAVY CHECKOUT RAIL ── */}
              <aside className={styles.navyRail}>
                <div>
                  <div className={styles.railKicker}>
                    {isAlreadyPaid
                      ? "Trạng thái ký quỹ"
                      : "Đối chiếu ví cá nhân"}
                  </div>
                  <div className={styles.railAmount}>
                    {formatVND(
                      isAlreadyPaid
                        ? trade?.escrowAmount || purchasePrice
                        : remainingPaymentRequired
                    )}
                  </div>
                  <div className={styles.railSub}>
                    {isAlreadyPaid
                      ? "Đã bảo chứng 100% giá trị SIM"
                      : "Số tiền cần trừ thêm từ ví khả dụng"}
                  </div>
                </div>

                <div className={styles.railDivider} />

                {isAlreadyPaid ? (
                  <>
                    {trade?.tradeTransactionCode && (
                      <div className={styles.railKv}>
                        <span>Mã giao dịch</span>
                        <strong>{trade.tradeTransactionCode}</strong>
                      </div>
                    )}
                    <div className={styles.railKv}>
                      <span>Bước tiếp theo</span>
                      <strong className={styles.railValOk}>
                        Ký hợp đồng SmartCA
                      </strong>
                    </div>

                    <Link
                      href={
                        trade
                          ? `/trades/${trade.id}`
                          : "/profile?tab=contracts"
                      }
                      className={styles.btnOnNavy}
                    >
                      <span>
                        {trade
                          ? "Vào ký hợp đồng chuyển nhượng"
                          : "Xem danh sách hợp đồng"}
                      </span>
                      <ArrowRight size={15} />
                    </Link>
                    <Link
                      href={`/auctions/${auctionId}`}
                      className={styles.btnOnNavyGhost}
                    >
                      Về trang phiên đấu giá
                    </Link>
                  </>
                ) : runnerUpRejected ? (
                  <Link
                    href="/profile?tab=settlements"
                    className={styles.btnOnNavy}
                  >
                    Về Ký quỹ &amp; quyền mua
                  </Link>
                ) : (
                  <>
                    <div className={styles.railKv}>
                      <span>Số dư ví khả dụng</span>
                      <strong>{formatVND(availableBalance)}</strong>
                    </div>
                    {depositLocked > 0 && (
                      <div className={styles.railKv}>
                        <span>Cọc đang giữ sẽ cấn trừ</span>
                        <strong>{formatVND(depositLocked)}</strong>
                      </div>
                    )}
                    <div className={styles.railKv}>
                      <span>
                        {deficitAmount > 0
                          ? "Còn thiếu trong ví"
                          : "Số dư sau thanh toán"}
                      </span>
                      <strong
                        className={
                          deficitAmount > 0
                            ? styles.railValWarn
                            : styles.railValOk
                        }
                      >
                        {deficitAmount > 0
                          ? formatVND(deficitAmount)
                          : formatVND(Math.max(0, balanceAfterPay))}
                      </strong>
                    </div>

                    {(isWalletLocked || isWalletFrozenForRunnerUp) && walletStatusMeta.bannerText ? (
                      <div className={styles.railAlert}>
                        <strong>{walletStatusMeta.label}:</strong>{" "}
                        {walletStatusMeta.bannerText}
                      </div>
                    ) : isRunnerUpOffer ? (
                      <>
                        <div className={`${styles.railAlert} ${styles.railAlertOk}`}>
                          Khi nhận quyền mua Á quân, hệ thống sẽ tái khóa khoản cọc tối thiểu{" "}
                          <strong>{formatVND(auction.depositAmount)}</strong> (nếu có) và chuyển
                          sang bước thanh toán phần tiền còn lại trong thời hạn ân hạn.
                        </div>
                        <button
                          type="button"
                          disabled={actionLoading !== null || isExpired}
                          onClick={handleAcceptRunnerUp}
                          className={styles.btnOnNavy}
                        >
                          {actionLoading === "ACCEPT_RUNNER_UP" && (
                            <RefreshCw size={15} className="animate-spin" />
                          )}
                          <span>Nhận quyền mua SIM</span>
                        </button>
                      </>
                    ) : deficitAmount > 0 ? (
                      <>
                        <div className={styles.railAlert}>
                          Ví hiện còn thiếu{" "}
                          <strong>{formatVND(deficitAmount)}</strong>. Nạp bổ
                          sung trực tiếp để hoàn tất thanh toán trước hạn.
                        </div>
                        <button
                          type="button"
                          disabled={isExpired || !walletStatusMeta.canDeposit}
                          onClick={() => {
                            setDepositInitialAmount(deficitAmount);
                            setDepositModalOpen(true);
                          }}
                          className={styles.btnOnNavy}
                        >
                          Nạp thêm {formatVND(deficitAmount)}
                        </button>
                      </>
                    ) : (
                      <>
                        <div
                          className={`${styles.railAlert} ${styles.railAlertOk}`}
                        >
                          Số dư ví đủ điều kiện. Bấm xác nhận để chuyển tiền vào
                          ký quỹ và mở hợp đồng ngay.
                        </div>
                        <button
                          type="button"
                          disabled={actionLoading !== null || isExpired}
                          onClick={handleConfirmPayment}
                          className={styles.btnOnNavy}
                        >
                          {actionLoading === "PAY" && (
                            <RefreshCw size={15} className="animate-spin" />
                          )}
                          <span>
                            {`Thanh toán ${formatVND(remainingPaymentRequired)}`}
                          </span>
                        </button>
                      </>
                    )}

                    {isRunnerUpOffer ? (
                      <button
                        type="button"
                        disabled={actionLoading !== null || isExpired}
                        onClick={handleRejectRunnerUp}
                        className={styles.btnOnNavyGhost}
                      >
                        {actionLoading === "REJECT_RUNNER_UP" ? (
                          <RefreshCw size={14} className="animate-spin" />
                        ) : (
                          "Từ chối lời mời mua (hoàn cọc)"
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={actionLoading !== null || isExpired}
                        onClick={() => setForfeitModalOpen(true)}
                        className={styles.btnOnNavyDangerText}
                      >
                        Từ bỏ quyền mua (mất tiền cọc)
                      </button>
                    )}
                  </>
                )}
              </aside>
            </div>
          </>
        )}
      </main>

      <Footer />

      {/* ── MODAL XÁC NHẬN TỪ BỎ QUYỀN MUA ── */}
      {forfeitModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="forfeit-modal-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setForfeitModalOpen(false);
          }}
          className={styles.modalOverlay}
        >
          <div className={styles.modalCard}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div>
                <h3
                  id="forfeit-modal-title"
                  style={{
                    margin: 0,
                    fontSize: 16.5,
                    fontWeight: 700,
                    color: "#001743",
                  }}
                >
                  Xác nhận từ bỏ quyền mua SIM
                </h3>
                <p className={styles.pageSubtitle} style={{ marginTop: 2 }}>
                  Phiên #{auction?.auctionCode}
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setForfeitModalOpen(false)}
                className={styles.btnGhost}
                style={{ width: 34, minHeight: 34, padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              className={`${styles.callout} ${styles.calloutWarn}`}
              style={{ marginBottom: 0 }}
            >
              <strong>Lưu ý chế tài:</strong> Khi từ bỏ quyền mua, toàn bộ tiền
              cọc bảo chứng{" "}
              <strong className={styles.num}>
                {formatVND(depositLocked)}
              </strong>{" "}
              sẽ bị tịch thu để bồi thường cho Người bán và chi phí vận hành
              sàn.
            </div>

            <div>
              <label
                htmlFor="forfeit-reason-input"
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                Lý do từ bỏ (tùy chọn)
              </label>
              <textarea
                id="forfeit-reason-input"
                value={forfeitReason}
                onChange={(e) => setForfeitReason(e.target.value)}
                placeholder="Ví dụ: Thay đổi nhu cầu cá nhân..."
                rows={3}
                className={styles.textarea}
              />
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 8,
                paddingTop: 4,
              }}
            >
              <button
                type="button"
                onClick={() => setForfeitModalOpen(false)}
                className={styles.btnGhost}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={actionLoading === "FORFEIT"}
                onClick={handleForfeit}
                className={styles.btnDanger}
              >
                {actionLoading === "FORFEIT" && (
                  <RefreshCw size={13} className="animate-spin" />
                )}
                <span>Chấp nhận phạt cọc &amp; Từ bỏ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <DepositModal
        isOpen={depositModalOpen}
        initialAmount={depositInitialAmount}
        availableBalance={wallet?.availableBalance}
        walletStatus={wallet?.walletStatus}
        onClose={() => {
          setDepositModalOpen(false);
          void fetchData(true);
        }}
        onSuccess={() => {
          setDepositModalOpen(false);
          addToast({
            type: "success",
            title: "Nạp tiền thành công",
            message: "Số dư ví đã được cập nhật.",
          });
          void fetchData(true);
        }}
      />

      <ToastContainer toasts={toasts} onClose={removeToast} />
    </div>
  );
}
