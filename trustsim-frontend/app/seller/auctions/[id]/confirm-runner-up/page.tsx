"use client";

import React, { useState, useEffect, use, useMemo, useCallback } from "react";
import Link from "next/link";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import {
  auctionService,
  AuctionDto,
  AuctionResultDto,
  BidDto,
  PendingSettlementDto,
} from "@/services/auctionService";
import { formatPhoneNumber } from "@/services/simService";
import { ToastContainer, ToastMessage } from "@/components/ui/Toast";
import { RefreshCw, X } from "lucide-react";
import styles from "@/components/disputes/SoftCloudDetail.module.css";

function formatVND(val?: number | null): string {
  if (val === undefined || val === null || isNaN(val)) return "0 ₫";
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(val);
}

function formatBidTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function SellerConfirmRunnerUpPage({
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
  const [bids, setBids] = useState<BidDto[]>([]);
  const [mySettlement, setMySettlement] =
    useState<PendingSettlementDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [actionLoading, setActionLoading] = useState<
    "APPROVE" | "REJECT" | null
  >(null);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [decisionCompleted, setDecisionCompleted] = useState<
    "APPROVED" | "REJECTED" | null
  >(null);

  const addToast = useCallback((toast: Omit<ToastMessage, "id">) => {
    const id = Date.now().toString() + Math.random().toString();
    setToasts((prev) => [...prev, { ...toast, id }]);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [auctionData, bidsData] = await Promise.all([
        auctionService.getAuctionById(auctionId),
        auctionService
          .getAuctionBids(auctionId, { pageSize: 15 })
          .catch(() => null),
      ]);
      setAuction(auctionData);
      setBids(bidsData?.items || []);

      try {
        const settlements = await auctionService.getPendingSettlements();
        const matched = settlements.items.find(
          (s: PendingSettlementDto) => s.auctionId === auctionId
        );
        setMySettlement(matched ?? null);
      } catch {
        // Fallback silently if unavailable
      }
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Tải thông tin thất bại",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Không thể tải dữ liệu phiên đấu giá.",
      });
    } finally {
      setLoading(false);
    }
  }, [auctionId, addToast]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const result: AuctionResultDto | undefined = auction?.result;

  const initialPrice =
    result?.initialWinningPrice ||
    result?.finalPrice ||
    auction?.currentPrice ||
    0;

  const runnerUpPrice =
    mySettlement?.runnerUpFinalPrice ||
    result?.runnerUpFinalPrice ||
    Math.round(initialPrice * 0.95);

  const compensation =
    result?.sellerCompensationAmount ||
    (auction?.depositAmount ? Math.round(auction.depositAmount / 2) : 500_000);

  const totalSellerRevenue = runnerUpPrice + compensation;
  const netDiff = totalSellerRevenue - initialPrice;
  const netDiffPercent =
    initialPrice > 0 ? ((netDiff / initialPrice) * 100).toFixed(1) : "0";

  const deadlineDateStr =
    mySettlement?.deadline ||
    result?.paymentDeadline ||
    result?.runnerUpPaymentDeadline;

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (!deadlineDateStr) {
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
  }, [deadlineDateStr]);

  const formattedCountdown = useMemo(() => {
    if (remainingSeconds === null) return null;
    if (remainingSeconds <= 0) return "Đã hết hạn ra quyết định";
    const hours = Math.floor(remainingSeconds / 3600);
    const minutes = Math.floor((remainingSeconds % 3600) / 60);
    const secs = remainingSeconds % 60;
    return `Hạn quyết định: ${hours.toString().padStart(2, "0")}h ${minutes
      .toString()
      .padStart(2, "0")}m ${secs.toString().padStart(2, "0")}s`;
  }, [remainingSeconds]);

  const isExpired = remainingSeconds !== null && remainingSeconds <= 0;

  const handleApprove = async () => {
    if (!auction) return;
    setActionLoading("APPROVE");
    try {
      await auctionService.sellerDecideRunnerUp(auction.id, true);
      setDecisionCompleted("APPROVED");
      addToast({
        type: "success",
        title: "Đã phê duyệt bán cho Á quân",
        message:
          "Hệ thống đã gửi thông báo để Á quân thanh toán số tiền còn lại trong vòng 24 giờ.",
      });
      await fetchData();
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Phê duyệt thất bại",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Đã xảy ra lỗi trong quá trình phê duyệt.",
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async () => {
    if (!auction) return;
    setActionLoading("REJECT");
    try {
      await auctionService.sellerDecideRunnerUp(
        auction.id,
        false,
        rejectReason.trim() || "Người bán từ chối bán theo mức giá của Á quân"
      );
      setDecisionCompleted("REJECTED");
      setRejectModalOpen(false);
      addToast({
        type: "info",
        title: "Đã từ chối chuyển nhượng cho Á quân",
        message:
          "Phiên đấu giá đã đóng. Khoản bồi thường phạt cọc vẫn giữ nguyên trong ví và SIM đã sẵn sàng mở phiên mới.",
      });
      await fetchData();
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Từ chối thất bại",
        message:
          err instanceof Error && err.message
            ? err.message
            : "Đã xảy ra lỗi khi từ chối.",
      });
    } finally {
      setActionLoading(null);
    }
  };

  const runnerUpName =
    result?.runnerUpFullName ||
    result?.runnerUpUserName ||
    "Người tham gia #2";

  return (
    <div className={styles.pageShell}>
      <Navbar />

      <main className={styles.pageMain}>
        <div className={styles.crumbRow}>
          <Link href="/profile?tab=settlements" className={styles.crumbLink}>
            ← Ký quỹ &amp; quyền mua
          </Link>
          <div className={styles.crumbActions}>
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
                Đang tải bảng cân đối dòng tiền và lịch sử trả giá...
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
                Phiên đấu giá không tồn tại hoặc bạn không có quyền truy cập hồ
                sơ này.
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
        ) : (
          <>
            <div className={styles.pageHead}>
              <div>
                <h1 className={styles.pageTitle}>Xét duyệt bán cho Á quân</h1>
                <p className={styles.pageSubtitle}>
                  Phiên đấu giá #{auction.auctionCode} · Cân đối tổng tiền thực
                  nhận trước khi quyết định chuyển quyền mua.
                </p>
              </div>
            </div>

            <div className={styles.splitLayout}>
              {/* ── CỘT TRÁI: BẢNG CÂN ĐỐI DÒNG TIỀN & TOP LƯỢT TRẢ GIÁ ── */}
              <div className={styles.mainColumn}>
                <section className={styles.sheet}>
                  {decisionCompleted === "APPROVED" ? (
                    <div className={`${styles.callout} ${styles.calloutOk}`}>
                      <strong>Bạn đã đồng ý chuyển quyền mua cho Á quân.</strong>{" "}
                      Á quân đã nhận được thông báo thanh toán phần còn lại trong
                      24 giờ. Hợp đồng chuyển nhượng sẽ tự kích hoạt ngay khi ký
                      quỹ hoàn tất.
                    </div>
                  ) : decisionCompleted === "REJECTED" ? (
                    <div className={styles.callout}>
                      <strong>Bạn đã từ chối bán cho Á quân.</strong> Phiên đã
                      đóng, khoản bồi thường{" "}
                      <strong className={styles.num}>
                        {formatVND(compensation)}
                      </strong>{" "}
                      vẫn giữ nguyên trong ví và số SIM đã quay về kho cá nhân.
                    </div>
                  ) : (
                    <div className={`${styles.callout} ${styles.calloutWarn}`}>
                      <strong>
                        Người thắng ban đầu đã vi phạm nghĩa vụ thanh toán.
                      </strong>{" "}
                      Hệ thống đã tịch thu cọc và cộng ngay{" "}
                      <strong className={styles.num}>
                        {formatVND(compensation)}
                      </strong>{" "}
                      bồi thường vào ví của bạn. Bạn có quyền đồng ý hoặc từ chối
                      chuyển quyền mua cho người trả giá cao thứ hai.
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
                        · Mã phiên <strong>#{auction.auctionCode}</strong>
                      </div>
                    </div>
                    {decisionCompleted ? (
                      <span className={styles.statusPill}>
                        <span
                          className={`${styles.dot} ${
                            decisionCompleted === "APPROVED"
                              ? styles.dotOk
                              : ""
                          }`}
                        />
                        {decisionCompleted === "APPROVED"
                          ? "Đã duyệt bán"
                          : "Đã từ chối"}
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
                    Cân đối dòng tiền thực nhận của người bán
                  </div>
                  <div className={styles.ledger}>
                    <div className={styles.ledgerRow}>
                      <span className={styles.ledgerKey}>
                        Giá thắng Quán quân ban đầu
                        <span className={styles.ledgerKeySub}>
                          Đã hủy do vi phạm nghĩa vụ thanh toán
                        </span>
                      </span>
                      <span
                        className={`${styles.ledgerVal} ${styles.ledgerValStrike}`}
                      >
                        {formatVND(initialPrice)}
                      </span>
                    </div>

                    <div className={styles.ledgerRow}>
                      <span className={styles.ledgerKey}>
                        Tiền bồi thường phạt cọc
                        <span className={styles.ledgerKeySub}>
                          Đã cộng trực tiếp vào ví khả dụng của bạn
                        </span>
                      </span>
                      <span
                        className={`${styles.ledgerVal} ${styles.ledgerValPlus}`}
                      >
                        + {formatVND(compensation)}
                      </span>
                    </div>

                    <div className={styles.ledgerRow}>
                      <span className={styles.ledgerKey}>
                        Mức giá Á quân sẵn sàng mua ({runnerUpName})
                        <span className={styles.ledgerKeySub}>
                          Lượt trả giá hợp lệ cao thứ hai trong phiên
                        </span>
                      </span>
                      <span className={styles.ledgerVal}>
                        {formatVND(runnerUpPrice)}
                      </span>
                    </div>

                    <div
                      className={`${styles.ledgerRow} ${styles.ledgerRowTotal}`}
                    >
                      <span
                        className={styles.ledgerKey}
                        style={{ fontWeight: 700, color: "#001743" }}
                      >
                        Tổng tiền thực tế bạn nhận được
                        <span className={styles.ledgerKeySub}>
                          {netDiff >= 0
                            ? `Cao hơn hoặc bằng giá thắng ban đầu (+${formatVND(
                                netDiff
                              )})`
                            : `Chênh ${netDiffPercent}% so với giá Quán quân ban đầu`}
                        </span>
                      </span>
                      <span
                        className={`${styles.ledgerVal} ${styles.ledgerValGrand}`}
                      >
                        {formatVND(totalSellerRevenue)}
                      </span>
                    </div>
                  </div>

                  <div className={styles.policyList}>
                    <div>
                      <strong>Quyền lợi của Người bán:</strong>
                    </div>
                    <div>
                      1. Nếu đồng ý, Á quân có thời hạn 24 giờ để nộp toàn bộ số
                      tiền còn lại vào tài khoản ký quỹ. Nếu Á quân tiếp tục bỏ
                      cọc, cọc của Á quân tiếp tục được bồi thường cho bạn.
                    </div>
                    <div>
                      2. Nếu từ chối, phiên đấu giá đóng ngay; khoản bồi thường{" "}
                      <strong className={styles.num}>
                        {formatVND(compensation)}
                      </strong>{" "}
                      vẫn thuộc về bạn 100% và SIM quay về kho để mở phiên mới.
                    </div>
                  </div>
                </section>

                {/* Lịch sử trả giá tham khảo */}
                <section className={styles.sheet}>
                  <div className={styles.sectionKicker}>
                    Các lượt trả giá cao nhất trong phiên ({auction.totalBids}{" "}
                    lượt)
                  </div>
                  {bids.length === 0 ? (
                    <p className={styles.pageSubtitle}>
                      Chưa có dữ liệu lượt trả giá chi tiết.
                    </p>
                  ) : (
                    <table className={styles.bidTable}>
                      <thead>
                        <tr>
                          <th>Hạng</th>
                          <th>Người tham gia</th>
                          <th>Thời điểm</th>
                          <th>Mức giá</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bids.slice(0, 5).map((b, idx) => {
                          const isFirst = idx === 0;
                          const isSecond = idx === 1;
                          return (
                            <tr key={b.id || idx}>
                              <td>
                                {isFirst ? (
                                  <span style={{ color: "#768299" }}>
                                    #1 (Bỏ cọc)
                                  </span>
                                ) : isSecond ? (
                                  <strong style={{ color: "#001743" }}>
                                    #2 (Á quân)
                                  </strong>
                                ) : (
                                  `#${idx + 1}`
                                )}
                              </td>
                              <td>
                                {isSecond ? (
                                  <strong style={{ color: "#001743" }}>
                                    {b.userNameMasked || "Thành viên"}
                                  </strong>
                                ) : (
                                  b.userNameMasked || "Thành viên"
                                )}
                              </td>
                              <td className={styles.num}>
                                {formatBidTime(b.placedAt)}
                              </td>
                              <td className={styles.num}>
                                {isFirst ? (
                                  <span
                                    style={{
                                      textDecoration: "line-through",
                                      color: "#98a2b3",
                                    }}
                                  >
                                    {formatVND(b.bidAmount)}
                                  </span>
                                ) : isSecond ? (
                                  <strong style={{ color: "#001743" }}>
                                    {formatVND(b.bidAmount)}
                                  </strong>
                                ) : (
                                  formatVND(b.bidAmount)
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </section>
              </div>

              {/* ── CỘT PHẢI: MIDNIGHT NAVY DECISION RAIL ── */}
              <aside className={styles.navyRail}>
                <div>
                  <div className={styles.railKicker}>
                    Tổng thực nhận dự kiến
                  </div>
                  <div className={styles.railAmount}>
                    {formatVND(totalSellerRevenue)}
                  </div>
                  <div className={styles.railSub}>
                    Gồm {formatVND(runnerUpPrice)} giá Á quân +{" "}
                    {formatVND(compensation)} bồi thường
                  </div>
                </div>

                <div className={styles.railDivider} />

                <div className={styles.railKv}>
                  <span>Á quân nhận mua</span>
                  <strong>{runnerUpName}</strong>
                </div>
                <div className={styles.railKv}>
                  <span>Hạn thanh toán của Á quân</span>
                  <strong>24 giờ</strong>
                </div>
                <div className={styles.railKv}>
                  <span>Tiền bồi thường nếu từ chối</span>
                  <strong className={styles.railValOk}>
                    Vẫn giữ {formatVND(compensation)}
                  </strong>
                </div>

                {decisionCompleted ? (
                  <>
                    <div
                      className={`${styles.railAlert} ${
                        decisionCompleted === "APPROVED"
                          ? styles.railAlertOk
                          : ""
                      }`}
                    >
                      Quyết định của bạn đã được ghi nhận vào hệ thống.
                    </div>
                    <Link
                      href="/profile?tab=settlements"
                      className={styles.btnOnNavy}
                    >
                      Về Ký quỹ &amp; quyền mua
                    </Link>
                    <Link
                      href={`/auctions/${auctionId}`}
                      className={styles.btnOnNavyGhost}
                    >
                      Xem diễn biến phiên
                    </Link>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={actionLoading !== null || isExpired}
                      onClick={handleApprove}
                      className={styles.btnOnNavy}
                    >
                      {actionLoading === "APPROVE" && (
                        <RefreshCw size={15} className="animate-spin" />
                      )}
                      <span>Đồng ý bán cho Á quân</span>
                    </button>

                    <button
                      type="button"
                      disabled={actionLoading !== null || isExpired}
                      onClick={() => setRejectModalOpen(true)}
                      className={styles.btnOnNavyGhost}
                    >
                      Từ chối &amp; giữ lại SIM
                    </button>

                    <div className={styles.railNote}>
                      Nếu quá hạn quyết định mà chưa phản hồi, hệ thống sẽ tự
                      đóng phiên và hoàn SIM về kho cá nhân của bạn.
                    </div>
                  </>
                )}
              </aside>
            </div>
          </>
        )}
      </main>

      <Footer />

      {/* ── MODAL XÁC NHẬN TỪ CHỐI BÁN CHO Á QUÂN ── */}
      {rejectModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-runner-up-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setRejectModalOpen(false);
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
                  id="reject-runner-up-title"
                  style={{
                    margin: 0,
                    fontSize: 16.5,
                    fontWeight: 700,
                    color: "#001743",
                  }}
                >
                  Xác nhận từ chối bán cho Á quân
                </h3>
                <p className={styles.pageSubtitle} style={{ marginTop: 2 }}>
                  Đóng phiên đấu giá #{auction?.auctionCode}
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setRejectModalOpen(false)}
                className={styles.btnGhost}
                style={{ width: 34, minHeight: 34, padding: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: 13.5,
                color: "#4c566b",
                lineHeight: 1.55,
              }}
            >
              Bạn đang quyết định từ chối chuyển nhượng SIM cho Á quân. Khoản
              bồi thường phạt cọc{" "}
              <strong style={{ color: "#001743" }} className={styles.num}>
                {formatVND(compensation)}
              </strong>{" "}
              vẫn thuộc về bạn và số SIM sẽ quay về kho cá nhân.
            </p>

            <div>
              <label
                htmlFor="reject-runner-up-reason"
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                Lý do từ chối (tùy chọn)
              </label>
              <textarea
                id="reject-runner-up-reason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Ví dụ: Mức giá chưa đạt kỳ vọng của người bán..."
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
                onClick={() => setRejectModalOpen(false)}
                className={styles.btnGhost}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={actionLoading === "REJECT"}
                onClick={handleReject}
                className={styles.btnDanger}
              >
                {actionLoading === "REJECT" && (
                  <RefreshCw size={13} className="animate-spin" />
                )}
                <span>Xác nhận từ chối</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ToastContainer toasts={toasts} onClose={removeToast} />
    </div>
  );
}
