"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Alert, App, Button, Empty, Input, Modal, Select, Segmented, Spin, Table, Tag, Timeline, Tooltip } from "antd";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FileImage,
  Inbox,
  List,
  Maximize2,
  RefreshCw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { getApiBaseUrl } from "@/services/apiConfig";
import { tradeService } from "@/services/tradeService";
import type {
  PendingTransferReviewDto,
  SimTransferDetailsDto,
  TradeTransactionDto,
  TransferProofDto,
  TransferProofImageDto,
} from "@/types/trade";
import styles from "./AdminTransferReviewTab.module.css";

type ReviewStatus = "pending" | "approved" | "rejected" | "withdrawn";
type ReviewParty = "seller" | "buyer";

interface ProofHistoryEntry {
  id: string;
  attempt: number;
  status: ReviewStatus;
  createdDate: string;
  verifiedAt?: string | null;
  imageCount: number;
  rejectionReason?: string | null;
  description?: string | null;
}

interface ReviewRow {
  id: string;
  tradeId: string;
  tradeCode: string;
  auctionCode?: string;
  sim: string;
  party: ReviewParty;
  name: string;
  sellerName: string;
  buyerName: string;
  escrowAmount: number;
  simTransferStatus: string;
  hasApprovedSeller: boolean;
  hasApprovedBuyer: boolean;
  liquidationDocumentUrl?: string | null;
  images: TransferProofImageDto[];
  submitted: string;
  verifiedAt?: string | null;
  attempt: number;
  status: ReviewStatus;
  note: string;
  reason?: string;
  partyHistory: ProofHistoryEntry[];
}

interface TradeProofSource {
  tradeId: string;
  tradeTransactionCode: string;
  simPhoneNumber: string;
  sellerName: string;
  buyerName: string;
  escrowAmount: number;
  simTransferStatus: string;
  hasApprovedSeller: boolean;
  hasApprovedBuyer: boolean;
  liquidationDocumentUrl?: string | null;
  auctionCode?: string;
  sellerProofs: TransferProofDto[];
  buyerProofs: TransferProofDto[];
}

const statusLabels: Record<ReviewStatus, string> = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Đã từ chối",
  withdrawn: "Đã rút",
};

const formatVND = (value: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value);

const formatPhone = (phone: string) => {
  const cleaned = (phone || "").replace(/\D/g, "");
  if (cleaned.length === 10) {
    return `${cleaned.slice(0, 4)} ${cleaned.slice(4, 7)} ${cleaned.slice(7)}`;
  }
  return phone || "—";
};

const partyLabel = (row: ReviewRow) => (row.party === "seller" ? "Bên bán" : "Bên mua");

const dateLabel = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};

function mapProofStatus(status?: string): ReviewStatus {
  const normalized = (status || "").toUpperCase();
  if (normalized === "APPROVED") return "approved";
  if (normalized === "REJECTED") return "rejected";
  if (normalized === "WITHDRAWN") return "withdrawn";
  return "pending";
}

function resolveImageUrl(url?: string | null): string {
  if (!url) return "";
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  const base = getApiBaseUrl().replace(/\/+$/, "");
  const path = url.startsWith("/") ? url : `/${url}`;
  return `${base}${path}`;
}

function normalizeImages(proof: TransferProofDto): TransferProofImageDto[] {
  const list = [...(proof.images ?? [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  if (list.length > 0) return list;
  if (proof.imageUrl) {
    return [
      {
        id: proof.id,
        imageUrl: proof.imageUrl,
        fileName: "Bằng chứng chuyển nhượng",
        sortOrder: 0,
      },
    ];
  }
  return [];
}

function buildRowsFromTradeSource(source: TradeProofSource): ReviewRow[] {
  const rows: ReviewRow[] = [];

  const processParty = (proofs: TransferProofDto[], party: ReviewParty) => {
    const sorted = [...proofs].sort(
      (a, b) => new Date(a.createdDate).getTime() - new Date(b.createdDate).getTime()
    );

    let activeAttempt = 0;
    const historyEntries: ProofHistoryEntry[] = [];

    const numbered = sorted.map((proof) => {
      const status = mapProofStatus(proof.proofStatus);
      const images = normalizeImages(proof);
      const attempt = status === "withdrawn" ? 0 : ++activeAttempt;

      if (status !== "withdrawn") {
        historyEntries.push({
          id: proof.id,
          attempt,
          status,
          createdDate: proof.createdDate,
          verifiedAt: proof.verifiedAt,
          imageCount: images.length,
          rejectionReason: proof.rejectionReason,
          description: proof.description,
        });
      }

      return { proof, status, images, attempt };
    });

    for (const item of numbered) {
      const upToIndex = historyEntries.findIndex((entry) => entry.id === item.proof.id);
      const relevantHistory =
        upToIndex >= 0 ? historyEntries.slice(0, upToIndex + 1) : [...historyEntries];

      rows.push({
        id: item.proof.id,
        tradeId: source.tradeId,
        tradeCode: source.tradeTransactionCode,
        auctionCode: source.auctionCode,
        sim: source.simPhoneNumber,
        party,
        name: party === "seller" ? source.sellerName : source.buyerName,
        sellerName: source.sellerName,
        buyerName: source.buyerName,
        escrowAmount: source.escrowAmount,
        simTransferStatus: source.simTransferStatus,
        hasApprovedSeller: source.hasApprovedSeller,
        hasApprovedBuyer: source.hasApprovedBuyer,
        liquidationDocumentUrl: source.liquidationDocumentUrl,
        images: item.images,
        submitted: item.proof.createdDate,
        verifiedAt: item.proof.verifiedAt,
        attempt: item.attempt || 1,
        status: item.status,
        note: item.proof.description?.trim() || "",
        reason: item.proof.rejectionReason?.trim() || undefined,
        partyHistory: relevantHistory,
      });
    }
  };

  processParty(source.sellerProofs, "seller");
  processParty(source.buyerProofs, "buyer");
  return rows;
}

function sourceFromPendingDto(dto: PendingTransferReviewDto): TradeProofSource {
  return {
    tradeId: dto.tradeId,
    tradeTransactionCode: dto.tradeTransactionCode,
    simPhoneNumber: dto.simPhoneNumber,
    sellerName: dto.sellerName || "Người bán",
    buyerName: dto.buyerName || "Người mua",
    escrowAmount: Number(dto.escrowAmount || 0),
    simTransferStatus: dto.simTransferStatus,
    hasApprovedSeller: dto.hasApprovedSeller,
    hasApprovedBuyer: dto.hasApprovedBuyer,
    liquidationDocumentUrl: dto.liquidationDocumentUrl,
    auctionCode: dto.auctionCode || undefined,
    sellerProofs: dto.sellerProofs ?? [],
    buyerProofs: dto.buyerProofs ?? [],
  };
}

function sourceFromDetailsDto(
  details: SimTransferDetailsDto,
  trade?: TradeTransactionDto,
  fallback?: ReviewRow
): TradeProofSource {
  const proofs = details.proofs ?? [];
  const sellerProofs = proofs.filter((p) => p.proofType === "SELLER_HANDOVER");
  const buyerProofs = proofs.filter((p) => p.proofType === "BUYER_RECEIPT");

  return {
    tradeId: details.tradeId,
    tradeTransactionCode: details.tradeTransactionCode || trade?.tradeTransactionCode || fallback?.tradeCode || "",
    simPhoneNumber: details.simPhoneNumber || trade?.simPhoneNumber || fallback?.sim || "",
    sellerName: trade?.sellerName || fallback?.sellerName || "Người bán",
    buyerName: trade?.buyerName || fallback?.buyerName || "Người mua",
    escrowAmount: Number(details.escrowAmount ?? trade?.escrowAmount ?? fallback?.escrowAmount ?? 0),
    simTransferStatus: details.simTransferStatus,
    hasApprovedSeller: sellerProofs.some((p) => mapProofStatus(p.proofStatus) === "approved"),
    hasApprovedBuyer: buyerProofs.some((p) => mapProofStatus(p.proofStatus) === "approved"),
    liquidationDocumentUrl: fallback?.liquidationDocumentUrl,
    auctionCode: fallback?.auctionCode,
    sellerProofs,
    buyerProofs,
  };
}

function waitLabel(row: ReviewRow, nowMs: number) {
  if (row.status !== "pending") return "Đã xử lý";
  const submittedMs = new Date(row.submitted).getTime();
  if (Number.isNaN(submittedMs)) return "—";
  const diffMs = Math.max(0, nowMs - submittedMs);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} phút`;
  const hours = Math.floor(minutes / 60);
  return hours >= 24 ? `${Math.floor(hours / 24)} ngày ${hours % 24} giờ` : `${hours} giờ`;
}

function StatusTag({ status }: { status: ReviewStatus }) {
  return <Tag className={styles[status]}>{statusLabels[status]}</Tag>;
}

export default function AdminTransferReviewTab() {
  const { modal } = App.useApp();
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [archiveLoaded, setArchiveLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [rejectError, setRejectError] = useState("");

  const [view, setView] = useState<"table" | "inbox">("table");
  const [party, setParty] = useState<"all" | ReviewParty>("all");
  const [status, setStatus] = useState<"all" | ReviewStatus>("pending");
  const [period, setPeriod] = useState<"all" | "today" | "7d" | "30d">("all");
  const [sort, setSort] = useState<"oldest" | "newest">("oldest");
  const [keyword, setKeyword] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [scale, setScale] = useState(1);
  const [imageError, setImageError] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const tableScroll = useRef(0);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const loadData = useCallback(async (includeArchive: boolean) => {
    if (includeArchive) {
      setLoadingArchive(true);
    } else {
      setLoading(true);
    }
    setLoadError("");

    try {
      const pendingDtos = await tradeService.adminGetPendingTransferReviews();
      const sourceByTradeId = new Map<string, TradeProofSource>();

      for (const dto of pendingDtos) {
        sourceByTradeId.set(dto.tradeId, sourceFromPendingDto(dto));
      }

      if (includeArchive) {
        const [pendingTradesRes, completedTradesRes] = await Promise.allSettled([
          tradeService.adminGetAllTrades({ status: "PendingTransfer", pageSize: 50 }),
          tradeService.adminGetAllTrades({ status: "Completed", pageSize: 20 }),
        ]);

        const candidateTrades: TradeTransactionDto[] = [];
        if (pendingTradesRes.status === "fulfilled") {
          candidateTrades.push(...(pendingTradesRes.value.items ?? []));
        }
        if (completedTradesRes.status === "fulfilled") {
          candidateTrades.push(...(completedTradesRes.value.items ?? []));
        }

        const missingTrades = candidateTrades.filter((t) => !sourceByTradeId.has(t.id));
        if (missingTrades.length > 0) {
          const detailResults = await Promise.allSettled(
            missingTrades.map((t) => tradeService.getSimTransferDetails(t.id))
          );

          detailResults.forEach((res, idx) => {
            if (res.status === "fulfilled") {
              const trade = missingTrades[idx];
              sourceByTradeId.set(trade.id, sourceFromDetailsDto(res.value, trade));
            }
          });
        }
        setArchiveLoaded(true);
      }

      const nextRows: ReviewRow[] = [];
      for (const source of sourceByTradeId.values()) {
        nextRows.push(...buildRowsFromTradeSource(source));
      }

      setRows(nextRows);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Không thể tải danh sách hồ sơ kiểm duyệt."
      );
    } finally {
      setLoading(false);
      setLoadingArchive(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    if (status !== "pending" && !archiveLoaded && !loading) {
      void loadData(true);
    }
  }, [status, archiveLoaded, loading, loadData]);

  const pendingCount = useMemo(
    () => rows.filter((row) => row.status === "pending").length,
    [rows]
  );

  const filtered = useMemo(() => {
    const cleanKeyword = keyword.trim().toLocaleLowerCase("vi");
    const todayStr = new Date(nowMs).toDateString();

    return rows
      .filter((row) => {
        if (party !== "all" && row.party !== party) return false;
        if (status !== "all" && row.status !== status) return false;

        if (period !== "all") {
          const submittedDate = new Date(row.submitted);
          if (Number.isNaN(submittedDate.getTime())) return false;
          if (period === "today" && submittedDate.toDateString() !== todayStr) return false;
          if (period === "7d" && nowMs - submittedDate.getTime() > 7 * 86400000) return false;
          if (period === "30d" && nowMs - submittedDate.getTime() > 30 * 86400000) return false;
        }

        if (!cleanKeyword) return true;
        const searchable = `${row.tradeCode} ${row.auctionCode || ""} ${row.sim} ${row.name} ${row.sellerName} ${row.buyerName}`.toLocaleLowerCase("vi");
        return searchable.includes(cleanKeyword);
      })
      .sort((a, b) =>
        sort === "oldest"
          ? a.submitted.localeCompare(b.submitted)
          : b.submitted.localeCompare(a.submitted)
      );
  }, [rows, party, status, period, keyword, sort, nowMs]);

  const selected = rows.find((row) => row.id === selectedId) ?? null;
  const next = filtered.find((row) => row.status === "pending" && row.id !== selectedId);
  const queueRows =
    selected && !filtered.some((row) => row.id === selected.id) ? [selected, ...filtered] : filtered;

  const images = selected?.images ?? [];
  const currentImage = images[imageIndex] ?? null;
  const currentImageUrl = resolveImageUrl(currentImage?.imageUrl);

  function open(row: ReviewRow) {
    if (view === "table") tableScroll.current = window.scrollY;
    setSelectedId(row.id);
    setView("inbox");
    setImageIndex(0);
    setRotation(0);
    setScale(1);
    setImageError(false);
    setResult("");
    setActionError("");
    setRejecting(false);
    setRejectError("");
    setReason("");
  }

  function back() {
    setView("table");
    requestAnimationFrame(() => window.scrollTo({ top: tableScroll.current }));
  }

  function changeImage(index: number) {
    setImageIndex(index);
    setScale(1);
    setRotation(0);
    setImageError(false);
  }

  const mergeTradeDetails = useCallback((details: SimTransferDetailsDto, fallbackRow: ReviewRow) => {
    const updatedSource = sourceFromDetailsDto(details, undefined, fallbackRow);
    const updatedTradeRows = buildRowsFromTradeSource(updatedSource);

    setRows((previous) => {
      const otherRows = previous.filter((r) => r.tradeId !== details.tradeId);
      return [...updatedTradeRows, ...otherRows];
    });
  }, []);

  async function submitDecision(outcome: "approved" | "rejected", rejectionReason?: string) {
    if (!selected || selected.status !== "pending" || submitting) return;
    setSubmitting(true);
    setActionError("");
    setRejectError("");

    try {
      const updated = await tradeService.reviewTransferProof(selected.id, {
        isApproved: outcome === "approved",
        rejectionReason: outcome === "rejected" ? rejectionReason?.trim() : undefined,
      });

      mergeTradeDetails(updated, selected);
      setRejecting(false);
      setReason("");
      setResult(
        updated.message ||
          (outcome === "approved"
            ? "Đã phê duyệt bộ bằng chứng."
            : "Đã từ chối bộ bằng chứng và gửi lý do yêu cầu nộp lại.")
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Không thể xử lý duyệt hồ sơ. Vui lòng thử lại.";
      if (outcome === "rejected") {
        setRejectError(msg);
      } else {
        setActionError(msg);
      }
      throw err;
    } finally {
      setSubmitting(false);
    }
  }

  function approve() {
    if (!selected) return;
    modal.confirm({
      title: selected.party === "buyer" ? "Phê duyệt hồ sơ nhận SIM?" : "Phê duyệt hồ sơ chuyển nhượng?",
      content:
        selected.party === "buyer"
          ? "Phê duyệt hồ sơ bên mua sẽ xác nhận hoàn tất chuyển nhượng SIM, tự động niêm phong biên bản thanh lý và giải ngân ký quỹ cho người bán."
          : "Sau khi phê duyệt hồ sơ bên bán, người mua sẽ được thông báo để kiểm tra sóng và nộp hồ sơ nhận SIM.",
      okText: "Xác nhận phê duyệt",
      cancelText: "Quay lại",
      onOk: () => submitDecision("approved"),
    });
  }

  function renderViewerCanvas() {
    if (!selected) return null;
    if (!images.length || !currentImage) {
      return <Empty description="Bộ hồ sơ không có hình ảnh đính kèm" />;
    }
    if (imageError || !currentImageUrl) {
      return (
        <div className={styles.imageFallback}>
          <FileImage size={28} aria-hidden />
          <strong>Không thể hiển thị ảnh xem trước</strong>
          <span className={styles.muted}>{currentImage.fileName || `Ảnh ${imageIndex + 1}`}</span>
          {currentImageUrl && (
            <a
              href={currentImageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.tradeLink}
            >
              Mở ảnh trong tab mới <ExternalLink size={13} />
            </a>
          )}
        </div>
      );
    }

    return (
      <div className={styles.imageFrame}>
        <img
          key={`${currentImage.id}-${currentImageUrl}`}
          src={currentImageUrl}
          alt={currentImage.fileName || `Bằng chứng ${imageIndex + 1} - ${selected.tradeCode}`}
          className={styles.realImage}
          style={{ transform: `scale(${scale}) rotate(${rotation}deg)` }}
          onError={() => setImageError(true)}
          draggable={false}
        />
      </div>
    );
  }

  const stage2Class = selected
    ? selected.hasApprovedBuyer
      ? styles.done
      : selected.hasApprovedSeller
        ? styles.current
        : ""
    : "";

  const stage3Done = Boolean(
    selected &&
      (selected.simTransferStatus === "COMPLETED" ||
        (selected.hasApprovedSeller && selected.hasApprovedBuyer))
  );

  return (
    <div className={styles.page}>
      {loadError && (
        <Alert
          type="error"
          showIcon
          title="Lỗi tải dữ liệu kiểm duyệt"
          description={loadError}
          action={
            <Button size="small" onClick={() => void loadData(status !== "pending")}>
              Thử lại
            </Button>
          }
        />
      )}

      <div className={styles.viewbar}>
        <div className={styles.viewbarLeft}>
          {view === "inbox" ? (
            <Button type="text" icon={<ArrowLeft size={16} />} onClick={back}>
              Về danh sách
            </Button>
          ) : (
            <span className={styles.muted}>Mỗi dòng là một lượt nộp bằng chứng chuyển nhượng SIM</span>
          )}
          <span className={styles.pendingBadge}>{pendingCount} hồ sơ chờ duyệt</span>
        </div>

        <div className={styles.viewbarRight}>
          <Button
            icon={<RefreshCw size={14} />}
            loading={loading || loadingArchive}
            onClick={() => void loadData(status !== "pending" || archiveLoaded)}
          >
            Làm mới
          </Button>
          <Segmented
            aria-label="Cách xem hồ sơ"
            value={view}
            options={[
              { value: "table", label: "Danh sách", icon: <List size={15} /> },
              { value: "inbox", label: "Duyệt liên tục", icon: <Inbox size={15} /> },
            ]}
            onChange={(value) => {
              if (value === "table") back();
              else if (selected) setView("inbox");
              else if (filtered[0]) open(filtered[0]);
              else setView("inbox");
            }}
          />
        </div>
      </div>

      <div className={styles.toolbar}>
        <Input.Search
          aria-label="Tìm hồ sơ"
          placeholder="SIM, mã giao dịch, mã phiên, người nộp"
          value={keyword}
          allowClear
          onChange={(e) => setKeyword(e.target.value)}
        />
        <Select
          aria-label="Bên nộp"
          value={party}
          onChange={setParty}
          options={[
            { value: "all", label: "Tất cả bên nộp" },
            { value: "seller", label: "Bên bán" },
            { value: "buyer", label: "Bên mua" },
          ]}
        />
        <Select
          aria-label="Trạng thái"
          value={status}
          onChange={setStatus}
          options={[
            { value: "all", label: "Mọi trạng thái" },
            ...Object.entries(statusLabels).map(([value, label]) => ({ value, label })),
          ]}
        />
        <Select
          aria-label="Ngày nộp"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "all", label: "Mọi thời gian" },
            { value: "today", label: "Hôm nay" },
            { value: "7d", label: "7 ngày qua" },
            { value: "30d", label: "30 ngày qua" },
          ]}
        />
        <Select
          aria-label="Thứ tự hồ sơ"
          value={sort}
          onChange={setSort}
          options={[
            { value: "oldest", label: "Cũ nhất trước" },
            { value: "newest", label: "Mới nhất trước" },
          ]}
        />
      </div>

      {view === "table" ? (
        <Table<ReviewRow>
          rowKey="id"
          loading={loading || loadingArchive}
          dataSource={filtered}
          scroll={{ x: 980 }}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{
            emptyText: (
              <Empty
                description={
                  status === "pending"
                    ? "Không có hồ sơ bằng chứng nào đang chờ duyệt"
                    : "Không có hồ sơ phù hợp bộ lọc"
                }
              />
            ),
          }}
          columns={[
            {
              title: "Hồ sơ",
              render: (_, row) => (
                <>
                  <strong>{formatPhone(row.sim)}</strong>
                  <div className={styles.muted}>
                    {row.tradeCode}
                    {row.auctionCode ? ` · ${row.auctionCode}` : ""}
                  </div>
                </>
              ),
            },
            {
              title: "Người nộp",
              render: (_, row) => (
                <>
                  {row.name}
                  <div className={styles.muted}>
                    {partyLabel(row)} · {row.party === "seller" ? "Chuyển nhượng" : "Nhận SIM"}
                  </div>
                </>
              ),
            },
            {
              title: "Bằng chứng",
              render: (_, row) => (
                <>
                  {row.images.length} ảnh · Lần {row.attempt}
                  {row.attempt > 1 && <div className={styles.resubmitted}>Đã bổ sung</div>}
                </>
              ),
            },
            {
              title: "Trạng thái",
              render: (_, row) => <StatusTag status={row.status} />,
            },
            {
              title: "Thời gian chờ",
              render: (_, row) => (
                <>
                  {waitLabel(row, nowMs)}
                  <div className={styles.muted}>{dateLabel(row.submitted)}</div>
                </>
              ),
            },
            {
              title: "Thao tác",
              width: 88,
              align: "center",
              render: (_, row) => (
                <Tooltip title="Mở hồ sơ">
                  <Button
                    type="text"
                    aria-label={`Mở ${row.tradeCode}`}
                    icon={<Eye size={18} />}
                    onClick={() => open(row)}
                  />
                </Tooltip>
              ),
            },
          ]}
        />
      ) : (
        <div className={styles.workbench}>
          <aside className={styles.queue} aria-label="Hàng đợi kiểm duyệt">
            <div className={styles.queueHeading}>
              Hàng đợi theo bộ lọc ({queueRows.length})
              {selected && !filtered.some((row) => row.id === selected.id) && (
                <p className={styles.muted}>
                  Giữ hồ sơ đang mở để bạn xem lại kết quả. Hồ sơ này nằm ngoài bộ lọc hiện tại.
                </p>
              )}
            </div>
            <div className={styles.queueList}>
              {loading && !queueRows.length ? (
                <div className="flex justify-center py-10">
                  <Spin />
                </div>
              ) : queueRows.length ? (
                queueRows.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    className={`${styles.queueItem} ${selectedId === row.id ? styles.selected : ""}`}
                    aria-current={selectedId === row.id ? "true" : undefined}
                    onClick={() => open(row)}
                  >
                    <strong>{formatPhone(row.sim)}</strong>
                    <span>{row.tradeCode}</span>
                    <span>
                      {partyLabel(row)} · {row.images.length} ảnh
                      {row.attempt > 1 ? " · Đã bổ sung" : ""}
                    </span>
                    <div>
                      <StatusTag status={row.status} />
                      <span className={styles.muted}>{waitLabel(row, nowMs)}</span>
                    </div>
                  </button>
                ))
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có hồ sơ phù hợp" />
              )}
            </div>
          </aside>

          {selected ? (
            <>
              <section className={styles.viewer} aria-label="Xem bằng chứng">
                <div className={styles.viewerHeading}>
                  <div>
                    <strong>{selected.tradeCode}</strong>{" "}
                    <span className={styles.muted}>· {formatPhone(selected.sim)}</span>
                  </div>
                  <span className={styles.muted}>Lượt nộp {selected.attempt}</span>
                </div>

                <div className={styles.tools}>
                  <Button
                    type="text"
                    aria-label="Ảnh trước"
                    disabled={!images.length || imageIndex === 0}
                    icon={<ChevronLeft size={17} />}
                    onClick={() => changeImage(imageIndex - 1)}
                  />
                  <span className={styles.imageCounter}>
                    Ảnh {images.length ? imageIndex + 1 : 0} / {images.length}
                  </span>
                  <Button
                    type="text"
                    aria-label="Ảnh sau"
                    disabled={!images.length || imageIndex >= images.length - 1}
                    icon={<ChevronRight size={17} />}
                    onClick={() => changeImage(imageIndex + 1)}
                  />
                  <div className={styles.toolGroup}>
                    <Button
                      type="text"
                      aria-label="Thu nhỏ"
                      disabled={!images.length || scale <= 0.5}
                      icon={<ZoomOut size={17} />}
                      onClick={() => setScale((n) => Math.max(0.5, Number((n - 0.25).toFixed(2))))}
                    />
                    <span className={styles.muted}>{Math.round(scale * 100)}%</span>
                    <Button
                      type="text"
                      aria-label="Phóng to"
                      disabled={!images.length || scale >= 2.5}
                      icon={<ZoomIn size={17} />}
                      onClick={() => setScale((n) => Math.min(2.5, Number((n + 0.25).toFixed(2))))}
                    />
                    <Button
                      type="text"
                      aria-label="Xoay ảnh"
                      disabled={!images.length}
                      icon={<RotateCw size={17} />}
                      onClick={() => setRotation((n) => n + 90)}
                    />
                    <Button
                      type="text"
                      aria-label="Xem toàn màn hình"
                      disabled={!images.length}
                      icon={<Maximize2 size={17} />}
                      onClick={() => setFullscreen(true)}
                    />
                  </div>
                </div>

                <div className={styles.canvas}>{renderViewerCanvas()}</div>

                <div className={styles.thumbnails} aria-label="Các ảnh trong bộ hồ sơ">
                  {images.map((img, i) => {
                    const thumbUrl = resolveImageUrl(img.imageUrl);
                    return (
                      <button
                        key={img.id || i}
                        type="button"
                        aria-label={`Xem ảnh ${i + 1}`}
                        aria-pressed={imageIndex === i}
                        className={imageIndex === i ? styles.activeThumb : ""}
                        onClick={() => changeImage(i)}
                      >
                        {thumbUrl ? (
                          <img src={thumbUrl} alt={`Ảnh ${i + 1}`} className={styles.thumbImg} />
                        ) : (
                          <FileImage size={20} />
                        )}
                        <span>Ảnh {i + 1}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <aside className={styles.context}>
                <div className={styles.contextBody}>
                  <div className={styles.contextHeading}>
                    <h3>Thông tin đối chiếu</h3>
                    <StatusTag status={selected.status} />
                  </div>
                  <dl>
                    <dt>Số SIM</dt>
                    <dd>
                      <strong>{formatPhone(selected.sim)}</strong>
                    </dd>
                    <dt>Giao dịch</dt>
                    <dd>
                      <Link
                        href={`/trades/${encodeURIComponent(selected.tradeCode || selected.tradeId)}`}
                        target="_blank"
                        className={styles.tradeLink}
                      >
                        {selected.tradeCode} <ExternalLink size={12} />
                      </Link>
                      {selected.escrowAmount > 0 && (
                        <div className={styles.muted}>Ký quỹ: {formatVND(selected.escrowAmount)}</div>
                      )}
                    </dd>
                    <dt>Người nộp</dt>
                    <dd>
                      {selected.name} · {partyLabel(selected)}
                      <div className={styles.muted}>
                        Bán: {selected.sellerName} · Mua: {selected.buyerName}
                      </div>
                    </dd>
                    <dt>Thời điểm nộp</dt>
                    <dd>{dateLabel(selected.submitted)}</dd>
                    <dt>Ghi chú người nộp</dt>
                    <dd>{selected.note || "Không có ghi chú"}</dd>
                    {selected.reason && (
                      <>
                        <dt>Lý do từ chối</dt>
                        <dd>{selected.reason}</dd>
                      </>
                    )}
                  </dl>

                  <h3>Tiến trình chuyển nhượng</h3>
                  <ol className={styles.stages}>
                    <li className={selected.hasApprovedSeller ? styles.done : styles.current}>
                      <strong>Hồ sơ bên bán</strong>
                      <span>
                        {selected.hasApprovedSeller
                          ? "Đã duyệt"
                          : selected.party === "seller"
                            ? statusLabels[selected.status]
                            : "Chờ hồ sơ bên bán"}
                      </span>
                    </li>
                    <li className={stage2Class}>
                      <strong>Hồ sơ bên mua</strong>
                      <span>
                        {selected.hasApprovedBuyer
                          ? "Đã duyệt"
                          : !selected.hasApprovedSeller
                            ? "Chờ bên bán được duyệt"
                            : selected.party === "buyer"
                              ? statusLabels[selected.status]
                              : "Chờ bên mua nộp"}
                      </span>
                    </li>
                    <li className={stage3Done ? styles.done : ""}>
                      <strong>Hoàn tất &amp; giải ngân</strong>
                      <span>
                        {stage3Done ? "Đã hoàn tất & giải ngân" : "Sau khi duyệt hồ sơ bên mua"}
                      </span>
                    </li>
                  </ol>

                  <h3>Lịch sử lượt nộp</h3>
                  <Timeline
                    items={selected.partyHistory.flatMap((entry) => {
                      const items = [
                        {
                          key: `${entry.id}-submit`,
                          content: (
                            <>
                              <strong>Đã nộp bộ hồ sơ · Lần {entry.attempt}</strong>
                              <p>
                                {dateLabel(entry.createdDate)} · {entry.imageCount} ảnh
                              </p>
                            </>
                          ),
                        },
                      ];

                      if (entry.status === "rejected") {
                        items.push({
                          key: `${entry.id}-rejected`,
                          content: (
                            <>
                              <strong>Đã từ chối</strong>
                              <p>
                                {entry.verifiedAt ? `${dateLabel(entry.verifiedAt)} · ` : ""}
                                {entry.rejectionReason || "Không đạt yêu cầu"}
                              </p>
                            </>
                          ),
                        });
                      } else if (entry.status === "approved") {
                        items.push({
                          key: `${entry.id}-approved`,
                          content: (
                            <>
                              <strong>Đã duyệt</strong>
                              {entry.verifiedAt && <p>{dateLabel(entry.verifiedAt)}</p>}
                            </>
                          ),
                        });
                      }

                      return items;
                    })}
                  />
                </div>

                <div className={styles.actions} aria-live="polite">
                  {actionError && <Alert type="error" showIcon title={actionError} />}

                  {result ? (
                    <>
                      <Alert type="success" showIcon title={result} />
                      <Button
                        type="primary"
                        block
                        disabled={!next}
                        icon={<ArrowRight size={16} />}
                        onClick={() => next && open(next)}
                      >
                        {next ? "Hồ sơ tiếp theo" : "Đã hết hồ sơ chờ"}
                      </Button>
                    </>
                  ) : selected.status === "pending" ? (
                    <>
                      {selected.party === "buyer" && !selected.hasApprovedSeller ? (
                        <Alert
                          type="warning"
                          showIcon
                          title="Cần phê duyệt hồ sơ bên bán trước khi duyệt bên mua."
                        />
                      ) : (
                        selected.party === "buyer" && (
                          <p className={styles.muted}>
                            Duyệt hồ sơ này sẽ hoàn tất chuyển nhượng, niêm phong biên bản thanh lý
                            và giải ngân ký quỹ.
                          </p>
                        )
                      )}
                      <div className={styles.decisionButtons}>
                        <Button
                          disabled={submitting}
                          onClick={() => {
                            setReason("");
                            setRejectError("");
                            setRejecting(true);
                          }}
                        >
                          Từ chối
                        </Button>
                        <Button
                          type="primary"
                          loading={submitting}
                          disabled={selected.party === "buyer" && !selected.hasApprovedSeller}
                          onClick={approve}
                        >
                          Phê duyệt
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className={styles.muted}>
                        Hồ sơ đã xử lý. Bạn có thể xem lại tài liệu và lịch sử.
                      </p>
                      <Button block disabled={!next} onClick={() => next && open(next)}>
                        {next ? "Hồ sơ tiếp theo" : "Đã hết hồ sơ chờ"}
                      </Button>
                    </>
                  )}
                </div>
              </aside>
            </>
          ) : (
            <div className={styles.noSelection}>
              <Empty description="Chọn hồ sơ trong hàng đợi để bắt đầu" />
            </div>
          )}
        </div>
      )}

      <Modal
        title="Từ chối bộ hồ sơ"
        open={rejecting}
        onCancel={() => !submitting && setRejecting(false)}
        okText="Gửi lý do từ chối"
        cancelText="Quay lại"
        confirmLoading={submitting}
        okButtonProps={{ disabled: !reason.trim() }}
        onOk={() => submitDecision("rejected", reason)}
      >
        <p className={styles.modalCopy}>
          Nêu rõ giấy tờ hoặc nội dung cần bổ sung. Lý do sẽ được gửi thông báo và hiển thị cho người
          nộp để tải lại hồ sơ.
        </p>
        {rejectError && <Alert className="mb-3" type="error" showIcon title={rejectError} />}
        <Input.TextArea
          aria-label="Lý do từ chối"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={1000}
          showCount
          disabled={submitting}
          placeholder="Ví dụ: Ảnh biên nhận chưa rõ số thuê bao. Vui lòng chụp lại trang này."
          rows={4}
        />
      </Modal>

      <Modal
        title={`Ảnh ${images.length ? imageIndex + 1 : 0} / ${images.length} · ${selected?.tradeCode ?? ""}`}
        width="95vw"
        open={fullscreen}
        footer={null}
        onCancel={() => setFullscreen(false)}
      >
        <div className={styles.fullscreenTools}>
          <Button disabled={imageIndex === 0} onClick={() => changeImage(imageIndex - 1)}>
            Ảnh trước
          </Button>
          <Button
            disabled={!images.length || scale <= 0.5}
            icon={<ZoomOut size={16} />}
            onClick={() => setScale((n) => Math.max(0.5, Number((n - 0.25).toFixed(2))))}
          >
            Thu nhỏ
          </Button>
          <span className={styles.muted}>{Math.round(scale * 100)}%</span>
          <Button
            disabled={!images.length || scale >= 2.5}
            icon={<ZoomIn size={16} />}
            onClick={() => setScale((n) => Math.min(2.5, Number((n + 0.25).toFixed(2))))}
          >
            Phóng to
          </Button>
          <Button onClick={() => setRotation((n) => n + 90)} icon={<RotateCw size={16} />}>
            Xoay
          </Button>
          <Button
            disabled={!images.length || imageIndex >= images.length - 1}
            onClick={() => changeImage(imageIndex + 1)}
          >
            Ảnh sau
          </Button>
        </div>
        <div className={`${styles.canvas} ${styles.fullscreenCanvas}`}>{renderViewerCanvas()}</div>
      </Modal>
    </div>
  );
}
