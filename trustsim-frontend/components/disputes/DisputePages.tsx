"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Spin } from "antd";
import { RefreshCw } from "lucide-react";
import { authService } from "@/services/authService";
import { disputeService } from "@/services/disputeService";
import { DisputeDetails, TradeDisputePanel } from "./DisputeWorkspace";
import type { DisputeTicketDto } from "@/types/dispute";
import { DisputeTicketSortBy } from "@/types/common";
import styles from "./SoftCloudDetail.module.css";

const CATEGORY_LABELS: Record<string, string> = {
  NON_TRANSFER: "Chậm sang tên SIM",
  INVALID_TRANSFER_PROOF: "Chứng từ chuyển nhượng",
  WRONG_SIM: "Sai thông tin thuê bao",
  CARRIER_REJECTED: "Nhà mạng từ chối sang tên",
  PAYMENT_ISSUE: "Vấn đề thanh toán",
  OTHER: "Khác",
};

type StatusFilter = "ALL" | "OPEN" | "INVESTIGATING" | "RESOLVED";

function formatShortDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusMeta(status: DisputeTicketDto["status"]) {
  if (status === "OPEN") {
    return { label: "Đã tiếp nhận", dotClass: "" };
  }
  if (status === "INVESTIGATING") {
    return { label: "Đang xác minh", dotClass: styles.dotWarn };
  }
  if (status === "REJECTED") {
    return { label: "Đã đóng · Không chấp nhận", dotClass: styles.dotDanger };
  }
  return { label: "Đã có kết luận", dotClass: styles.dotOk };
}

export function DisputePage({ id }: { id: string }) {
  const [staff, setStaff] = useState<boolean>();
  useEffect(() => {
    setStaff(
      ["ADMIN", "CONSULTANT"].includes(
        authService.getUser()?.role?.toUpperCase() || ""
      )
    );
  }, []);

  if (staff === undefined) {
    return (
      <div className={styles.sheet}>
        <div className={styles.emptyBox}>
          <Spin />
          <p className={styles.pageSubtitle}>Đang tải hồ sơ phản ánh...</p>
        </div>
      </div>
    );
  }

  return <DisputeDetails id={id} staff={staff} standalone />;
}

export function DisputesHome({ tradeId }: { tradeId?: string }) {
  const [items, setItems] = useState<DisputeTicketDto[]>();
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [sortOption, setSortOption] = useState<string>("CreatedDate:Desc");
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    const [sortKey, sortOrder] =
      sortOption === "default"
        ? [undefined, undefined]
        : (sortOption.split(":") as [keyof typeof DisputeTicketSortBy, "Asc" | "Desc"]);
    const sortBy = sortKey ? DisputeTicketSortBy[sortKey] : undefined;
    void disputeService
      .getDisputes({
        pageIndex: page,
        pageSize: 20,
        sortBy,
        sortOrder,
      })
      .then((result) => {
        if (active) {
          setItems(result.items);
          setTotalPages(Math.max(1, result.totalPages || 1));
          setError("");
        }
      })
      .catch(() => {
        if (active) {
          setError(
            "Không tải được danh sách hồ sơ phản ánh. Vui lòng kiểm tra đăng nhập và thử lại."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [page, reloadKey, sortOption]);

  const filteredItems = useMemo(() => {
    if (!items) return [];
    if (filter === "ALL") return items;
    if (filter === "OPEN") return items.filter((d) => d.status === "OPEN");
    if (filter === "INVESTIGATING") {
      return items.filter((d) => d.status === "INVESTIGATING");
    }
    return items.filter(
      (d) =>
        d.status === "RESOLVED_FAVOR_BUYER" ||
        d.status === "RESOLVED_FAVOR_SELLER" ||
        d.status === "REJECTED"
    );
  }, [items, filter]);

  const counts = useMemo(() => {
    const list = items || [];
    return {
      all: list.length,
      open: list.filter((d) => d.status === "OPEN").length,
      investigating: list.filter((d) => d.status === "INVESTIGATING").length,
      resolved: list.filter(
        (d) =>
          d.status === "RESOLVED_FAVOR_BUYER" ||
          d.status === "RESOLVED_FAVOR_SELLER" ||
          d.status === "REJECTED"
      ).length,
    };
  }, [items]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className={styles.pageHead} style={{ marginBottom: 4 }}>
        <div>
          <h1 className={styles.pageTitle}>Hồ sơ phản ánh của bạn</h1>
          <p className={styles.pageSubtitle}>
            Theo dõi tiến độ xác minh, bổ sung bằng chứng và xem kết luận xử lý
            từ bộ phận vận hành TrustSim.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          className={styles.btnGhost}
        >
          <RefreshCw size={14} />
          <span>Làm mới</span>
        </button>
      </div>

      {tradeId && <TradeDisputePanel tradeId={tradeId} />}

      <section className={styles.sheet}>
        <div className={styles.filterRow}>
          <div className={styles.pillTabs} role="tablist" aria-label="Lọc trạng thái hồ sơ">
            {(
              [
                { k: "ALL", l: `Tất cả${items ? ` (${counts.all})` : ""}` },
                { k: "OPEN", l: `Đã tiếp nhận${counts.open ? ` (${counts.open})` : ""}` },
                {
                  k: "INVESTIGATING",
                  l: `Đang xác minh${counts.investigating ? ` (${counts.investigating})` : ""}`,
                },
                {
                  k: "RESOLVED",
                  l: `Đã có kết luận${counts.resolved ? ` (${counts.resolved})` : ""}`,
                },
              ] as { k: StatusFilter; l: string }[]
            ).map((tab) => (
              <button
                key={tab.k}
                type="button"
                role="tab"
                aria-selected={filter === tab.k}
                onClick={() => setFilter(tab.k)}
                className={`${styles.pillTab} ${
                  filter === tab.k ? styles.pillTabActive : ""
                }`}
              >
                {tab.l}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <label
              htmlFor="user-disputes-sort"
              style={{ fontSize: 12.5, color: "#768299", whiteSpace: "nowrap" }}
            >
              Sắp xếp
            </label>
            <select
              id="user-disputes-sort"
              value={sortOption}
              onChange={(e) => {
                setSortOption(e.target.value);
                setPage(1);
              }}
              style={{
                height: 34,
                padding: "0 12px",
                borderRadius: 999,
                border: "1px solid rgba(0, 23, 67, 0.16)",
                background: "#ffffff",
                color: "#0b1630",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <option value="CreatedDate:Desc">Mới nhất</option>
              <option value="CreatedDate:Asc">Cũ nhất</option>
              <option value="UpdatedAt:Desc">Cập nhật gần nhất</option>
              <option value="Status:Asc">Theo trạng thái</option>
              <option value="TradeTransactionId:Asc">Mã giao dịch (A → Z)</option>
            </select>
          </div>
        </div>

        {error && (
          <div className={`${styles.callout} ${styles.calloutWarn}`} style={{ marginTop: 18, marginBottom: 0 }}>
            <strong>Không thể tải dữ liệu.</strong> {error}
          </div>
        )}

        {!items && !error && (
          <div className={styles.emptyBox}>
            <Spin />
            <p className={styles.pageSubtitle}>Đang tải danh sách hồ sơ...</p>
          </div>
        )}

        {items && !error && filteredItems.length === 0 && (
          <div className={styles.emptyBox}>
            <h3 style={{ fontSize: 15.5, fontWeight: 700, color: "#001743", margin: 0 }}>
              {items.length === 0
                ? "Bạn chưa có hồ sơ phản ánh nào"
                : "Không có hồ sơ thuộc trạng thái này"}
            </h3>
            <p
              className={styles.pageSubtitle}
              style={{ maxWidth: 440, margin: "4px auto 0" }}
            >
              {items.length === 0
                ? "Khi phát sinh vấn đề trong quá trình bàn giao SIM hoặc đối soát chứng từ, bạn có thể gửi phản ánh trực tiếp từ trang chi tiết giao dịch."
                : "Hãy chuyển sang mục Tất cả để xem các hồ sơ khác của bạn."}
            </p>
            <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
              {items.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setFilter("ALL")}
                  className={styles.btnGhost}
                >
                  Xem tất cả hồ sơ
                </button>
              ) : (
                <Link href="/profile?tab=contracts" className={styles.btnGhost}>
                  Về danh sách hợp đồng
                </Link>
              )}
            </div>
          </div>
        )}

        {items && !error && filteredItems.length > 0 && (
          <>
            <ul className={styles.disputeList}>
              {filteredItems.map((d) => {
                const statusMeta = getStatusMeta(d.status);
                const categoryLabel =
                  CATEGORY_LABELS[d.category] || d.category || "Phản ánh giao dịch";
                return (
                  <li key={d.id}>
                    <Link
                      href={`/disputes/${d.id}`}
                      className={styles.disputeRowLink}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className={styles.disputeMeta}>
                          <span className={styles.disputeCode}>
                            {d.tradeTransactionCode || "Hồ sơ phản ánh"}
                          </span>
                          <span>·</span>
                          <span>{categoryLabel}</span>
                          {d.hold?.isActive && (
                            <>
                              <span>·</span>
                              <span style={{ color: "#92400e", fontWeight: 600 }}>
                                Đang tạm giữ tiền
                              </span>
                            </>
                          )}
                        </div>
                        <p className={styles.disputeExcerpt}>{d.reason}</p>
                      </div>

                      <div className={styles.disputeRight}>
                        <span className={styles.statusPill}>
                          <span
                            className={`${styles.dot} ${statusMeta.dotClass}`}
                          />
                          {statusMeta.label}
                        </span>
                        <span className={styles.disputeDate}>
                          {formatShortDate(d.createdDate)}
                        </span>
                        <span className={styles.disputeActionText}>
                          Xem hồ sơ →
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className={styles.pagerRow}>
              <span className={styles.disputeDate}>
                Trang {page} / {totalPages} · Hiển thị {filteredItems.length} hồ sơ
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className={styles.btnGhost}
                >
                  Trang trước
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className={styles.btnGhost}
                >
                  Trang sau
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
