"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Alert,
  App,
  Badge,
  Button,
  Empty,
  Input,
  Modal,
  Select,
  Segmented,
  Space,
  Spin,
  Table,
  Tag,
  Timeline,
  Tooltip,
} from "antd";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  FileImage,
  Flag,
  Inbox,
  List,
  Lock,
  Maximize2,
  RefreshCw,
  RotateCw,
  Unlock,
  UserCheck,
  UserCog,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { ApiError } from "@/services/apiClient";
import { getApiBaseUrl } from "@/services/apiConfig";
import { authService } from "@/services/authService";
import { notificationHubService } from "@/services/notificationHubService";
import { tradeService } from "@/services/tradeService";
import { disputeService } from "@/services/disputeService";
import { userService, UserRoleEnum, type AdminUserDetailDto } from "@/services/userService";
import type {
  SimTransferDetailsDto,
  TransferProofConflictDataDto,
  TransferProofDto,
  TransferProofImageDto,
  TransferProofQueueItemDto,
  TransferProofQueueView,
  TransferProofReviewCapabilitiesDto,
  TransferProofReviewDetailDto,
  TransferProofReviewEventDto,
  TransferProofReviewStateDto,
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
  auctionId: string;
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
  images: TransferProofImageDto[];
  imageCount: number;
  submitted: string;
  verifiedAt?: string | null;
  attempt: number;
  status: ReviewStatus;
  note: string;
  reason?: string;
  partyHistory: ProofHistoryEntry[];
  version: number;
  assignedToUserId?: string | null;
  assignedToDisplayName?: string | null;
  claimedAt?: string | null;
  reviewDueAt?: string | null;
  isPriority: boolean;
  priorityReason?: string | null;
  isOverdue: boolean;
  capabilities: TransferProofReviewCapabilitiesDto;
}

const statusLabels: Record<ReviewStatus, string> = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Đã từ chối",
  withdrawn: "Đã rút",
};

const QUEUE_TAB_OPTIONS: { value: TransferProofQueueView; label: string; sub: string }[] = [
  { value: "UNASSIGNED", label: "Chờ nhận xử lý", sub: "Cần bấm Claim để mở khóa" },
  { value: "MINE", label: "Hồ sơ của tôi", sub: "Gồm hồ sơ tự gán nộp lại & Buyer" },
  { value: "OVERDUE", label: "Quá hạn SLA", sub: "Vượt hạn xử lý 24 giờ" },
  { value: "PRIORITY", label: "Ưu tiên", sub: "Gắn cờ xử lý gấp" },
];

function getAutoAssignedBadge(row: ReviewRow): string | null {
  if (!row.assignedToUserId || row.status !== "pending") return null;
  if (row.party === "buyer" && row.version === 1) return "Tự gán · Bên mua nghiệm thu";
  if (row.party === "seller" && row.version === 1) return "Tự gán theo phiên";
  return null;
}

const CLAIM_REQUIRED_BANNER =
  "Phiên này chưa được bạn nhận duyệt (hoặc đã được chuyển cho người khác). Vui lòng bấm Nhận duyệt (Claim) ở tab Chờ nhận xử lý (UNASSIGNED) để mở khóa.";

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

function mapParty(proofType?: string): ReviewParty {
  return (proofType || "").toUpperCase() === "BUYER_RECEIPT" ? "buyer" : "seller";
}

function resolveImageUrl(url?: string | null): string {
  if (!url) return "";
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  const base = getApiBaseUrl().replace(/\/+$/, "");
  const path = url.startsWith("/") ? url : `/${url}`;
  return `${base}${path}`;
}

function normalizeImages(proof: {
  id: string;
  imageUrl?: string | null;
  images?: TransferProofImageDto[] | null;
}): TransferProofImageDto[] {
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

function rowFromQueueItem(item: TransferProofQueueItemDto, existing?: ReviewRow): ReviewRow {
  const party = mapParty(item.proofType);
  return {
    id: item.proofId,
    auctionId: item.auctionId,
    tradeId: item.tradeId,
    tradeCode: item.tradeTransactionCode,
    auctionCode: item.auctionCode || undefined,
    sim: item.simPhoneNumber,
    party,
    name: item.submitterDisplayName || (party === "seller" ? "Người bán" : "Người mua"),
    sellerName: existing?.sellerName || (party === "seller" ? item.submitterDisplayName : "Người bán"),
    buyerName: existing?.buyerName || (party === "buyer" ? item.submitterDisplayName : "Người mua"),
    escrowAmount: existing?.escrowAmount ?? 0,
    simTransferStatus: existing?.simTransferStatus ?? "PENDING",
    hasApprovedSeller: existing?.hasApprovedSeller ?? party === "buyer",
    hasApprovedBuyer: existing?.hasApprovedBuyer ?? false,
    images: existing?.id === item.proofId ? existing.images : [],
    imageCount: item.imageCount,
    submitted: item.createdAt,
    verifiedAt: existing?.verifiedAt ?? null,
    attempt: existing?.attempt ?? 1,
    status: mapProofStatus(item.proofStatus),
    note: item.description?.trim() || "",
    reason: existing?.reason,
    partyHistory: existing?.partyHistory ?? [],
    version: item.version,
    assignedToUserId: item.assignedToUserId ?? null,
    assignedToDisplayName: item.assignedToDisplayName ?? null,
    claimedAt: item.claimedAt ?? null,
    reviewDueAt: item.reviewDueAt ?? null,
    isPriority: item.isPriority,
    priorityReason: item.priorityReason ?? null,
    isOverdue: item.isOverdue,
    capabilities: item.capabilities,
  };
}

function applyStateToRow(row: ReviewRow, state: TransferProofReviewStateDto): ReviewRow {
  return {
    ...row,
    status: mapProofStatus(state.proofStatus),
    version: state.version,
    assignedToUserId: state.assignedToUserId ?? null,
    assignedToDisplayName: state.assignedToDisplayName ?? null,
    claimedAt: state.claimedAt ?? null,
    reviewDueAt: state.reviewDueAt ?? null,
    isPriority: state.isPriority,
    priorityReason: state.priorityReason ?? null,
    isOverdue: state.isOverdue,
    capabilities: state.capabilities,
  };
}

function buildPartyHistory(proofs: TransferProofDto[], targetParty: ReviewParty, targetProofId: string): {
  attempt: number;
  history: ProofHistoryEntry[];
} {
  const partyProofs = proofs
    .filter((p) => mapParty(p.proofType) === targetParty)
    .sort((a, b) => new Date(a.createdDate).getTime() - new Date(b.createdDate).getTime());

  let activeAttempt = 0;
  const entries: ProofHistoryEntry[] = [];
  let matchedAttempt = 1;

  for (const proof of partyProofs) {
    const status = mapProofStatus(proof.proofStatus);
    const images = normalizeImages(proof);
    const attempt = status === "withdrawn" ? 0 : ++activeAttempt;
    if (proof.id === targetProofId) {
      matchedAttempt = attempt || 1;
    }
    if (status !== "withdrawn") {
      entries.push({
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
  }

  const upToIndex = entries.findIndex((e) => e.id === targetProofId);
  return {
    attempt: matchedAttempt,
    history: upToIndex >= 0 ? entries.slice(0, upToIndex + 1) : entries,
  };
}

function hydrateRowWithTradeDetails(
  row: ReviewRow,
  details: SimTransferDetailsDto,
  reviewDetail?: TransferProofReviewDetailDto | null
): ReviewRow {
  const proofs = details.proofs ?? [];
  const sellerProofs = proofs.filter((p) => mapParty(p.proofType) === "seller");
  const buyerProofs = proofs.filter((p) => mapParty(p.proofType) === "buyer");
  const matchedProof = proofs.find((p) => p.id === row.id);
  const images = matchedProof
    ? normalizeImages(matchedProof)
    : reviewDetail?.images?.length
      ? reviewDetail.images
      : row.images;

  const { attempt, history } = buildPartyHistory(proofs, row.party, row.id);
  const nextVersion =
    reviewDetail?.state.version ??
    (typeof matchedProof?.version === "number" && matchedProof.version >= 1 ? matchedProof.version : row.version);

  const hydrated: ReviewRow = {
    ...row,
    tradeCode: details.tradeTransactionCode || row.tradeCode,
    sim: details.simPhoneNumber || row.sim,
    escrowAmount: Number(details.escrowAmount ?? row.escrowAmount ?? 0),
    simTransferStatus: details.simTransferStatus || row.simTransferStatus,
    hasApprovedSeller: sellerProofs.some((p) => mapProofStatus(p.proofStatus) === "approved"),
    hasApprovedBuyer: buyerProofs.some((p) => mapProofStatus(p.proofStatus) === "approved"),
    images,
    imageCount: images.length || row.imageCount,
    attempt,
    partyHistory: history.length ? history : row.partyHistory,
    status: matchedProof ? mapProofStatus(matchedProof.proofStatus) : row.status,
    note: matchedProof?.description?.trim() ?? reviewDetail?.description?.trim() ?? row.note,
    reason: matchedProof?.rejectionReason?.trim() ?? reviewDetail?.rejectionReason?.trim() ?? row.reason,
    verifiedAt: matchedProof?.verifiedAt ?? reviewDetail?.verifiedAt ?? row.verifiedAt,
    version: nextVersion,
  };

  return reviewDetail?.state ? applyStateToRow(hydrated, reviewDetail.state) : hydrated;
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

function extractConflictLatest(err: unknown): TransferProofReviewStateDto | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const payload = err.data as TransferProofConflictDataDto | undefined;
  return payload?.latest ?? null;
}

function parseNotificationMetadata(raw?: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default function AdminTransferReviewTab() {
  const { modal, message } = App.useApp();
  const currentUser = authService.getUser();
  const currentRole = (currentUser?.role || "").toUpperCase();
  const isAdmin = currentRole === "ADMIN";

  const [queueTab, setQueueTab] = useState<TransferProofQueueView>("UNASSIGNED");
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize] = useState(20);
  const [totalCount, setTotalCount] = useState(0);
  const [tabCounts, setTabCounts] = useState<{ UNASSIGNED: number; MINE: number; OVERDUE: number; PRIORITY: number }>({
    UNASSIGNED: 0,
    MINE: 0,
    OVERDUE: 0,
    PRIORITY: 0,
  });

  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [selectedSnapshot, setSelectedSnapshot] = useState<ReviewRow | null>(null);
  const [selectedEvents, setSelectedEvents] = useState<TransferProofReviewEventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [claimLockedMessage, setClaimLockedMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [rejectError, setRejectError] = useState("");

  const [view, setView] = useState<"table" | "inbox">("table");
  const [contextTab, setContextTab] = useState<"info" | "history">("info");
  const [party, setParty] = useState<"all" | ReviewParty>("all");
  const [sortOption, setSortOption] = useState<string>("priority");
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [scale, setScale] = useState(1);
  const [imageError, setImageError] = useState(false);
  const [blobImageUrl, setBlobImageUrl] = useState<string | null>(null);
  const [blobLoading, setBlobLoading] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Admin Reassign / Unassign / Priority modals
  const [staffOptions, setStaffOptions] = useState<AdminUserDetailDto[]>([]);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignTargetUserId, setReassignTargetUserId] = useState<string>("");
  const [reassignReason, setReassignReason] = useState("");
  const [unassignOpen, setUnassignOpen] = useState(false);
  const [unassignReason, setUnassignReason] = useState("");
  const [priorityOpen, setPriorityOpen] = useState(false);
  const [priorityReason, setPriorityReason] = useState("");

  const tableScroll = useRef(0);
  const selectedRef = useRef<ReviewRow | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedKeyword(keyword.trim());
      setPageIndex(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshBadgeCounts = useCallback(async () => {
    try {
      const [unassigned, mine, overdue, priority] = await Promise.allSettled([
        tradeService.getProofReviewQueue({ view: "UNASSIGNED", pageIndex: 1, pageSize: 1 }),
        tradeService.getProofReviewQueue({ view: "MINE", pageIndex: 1, pageSize: 1 }),
        tradeService.getProofReviewQueue({ view: "OVERDUE", pageIndex: 1, pageSize: 1 }),
        tradeService.getProofReviewQueue({ view: "PRIORITY", pageIndex: 1, pageSize: 1 }),
      ]);
      setTabCounts({
        UNASSIGNED: unassigned.status === "fulfilled" ? unassigned.value.totalCount : 0,
        MINE: mine.status === "fulfilled" ? mine.value.totalCount : 0,
        OVERDUE: overdue.status === "fulfilled" ? overdue.value.totalCount : 0,
        PRIORITY: priority.status === "fulfilled" ? priority.value.totalCount : 0,
      });
    } catch {
      // Giữ nguyên số đếm hiện tại nếu gọi phụ thất bại
    }
  }, []);

  const loadQueue = useCallback(
    async (targetView: TransferProofQueueView = queueTab, targetPage: number = pageIndex) => {
      setLoading(true);
      setLoadError("");
      try {
        const [sortBy, sortOrder] =
          sortOption === "priority"
            ? [undefined, undefined]
            : (sortOption.split(":") as [string, "asc" | "desc"]);
        const res = await tradeService.getProofReviewQueue({
          view: targetView,
          pageIndex: targetPage,
          pageSize,
          keyword: debouncedKeyword || undefined,
          sortBy,
          sortOrder,
        });

        setTotalCount(res.totalCount);
        setTabCounts((prev) => ({ ...prev, [targetView]: res.totalCount }));
        setRows((previous) => {
          const prevMap = new Map(previous.map((r) => [r.id, r]));
          return res.items.map((item) => rowFromQueueItem(item, prevMap.get(item.proofId)));
        });
        void refreshBadgeCounts();
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : "Không thể tải hàng đợi kiểm duyệt bằng chứng."
        );
      } finally {
        setLoading(false);
      }
    },
    [queueTab, pageIndex, pageSize, debouncedKeyword, sortOption, refreshBadgeCounts]
  );

  useEffect(() => {
    void loadQueue(queueTab, pageIndex);
  }, [loadQueue, queueTab, pageIndex]);

  const hydrateProofDetail = useCallback(async (row: ReviewRow) => {
    setDetailLoading(true);
    setClaimLockedMessage("");
    try {
      const [reviewDetailRes, transferDetailsRes] = await Promise.allSettled([
        tradeService.getProofReviewDetail(row.id, 1, 20),
        tradeService.getSimTransferDetails(row.tradeId),
      ]);

      const reviewDetail =
        reviewDetailRes.status === "fulfilled" ? reviewDetailRes.value : null;
      if (reviewDetail?.events?.items) {
        setSelectedEvents(reviewDetail.events.items);
      }

      let updatedRow = reviewDetail?.state ? applyStateToRow(row, reviewDetail.state) : row;
      if (reviewDetail?.images?.length && updatedRow.images.length === 0) {
        updatedRow = {
          ...updatedRow,
          images: reviewDetail.images,
          imageCount: reviewDetail.images.length,
        };
      }

      if (transferDetailsRes.status === "fulfilled") {
        updatedRow = hydrateRowWithTradeDetails(updatedRow, transferDetailsRes.value, reviewDetail);
      } else {
        const err = transferDetailsRes.reason;
        if (err instanceof ApiError && err.status === 403) {
          const rawMsg = err.message || "";
          const isClaimGate =
            updatedRow.capabilities.canClaim ||
            rawMsg.toLowerCase().includes("claim") ||
            rawMsg.toLowerCase().includes("nhận duyệt");
          setClaimLockedMessage(isClaimGate ? CLAIM_REQUIRED_BANNER : rawMsg);
        } else if (err instanceof Error) {
          setActionError(err.message);
        }
      }

      setSelectedSnapshot(updatedRow);
      setRows((prev) => prev.map((r) => (r.id === updatedRow.id ? updatedRow : r)));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const selected = useMemo(() => {
    if (!selectedId) return null;
    if (selectedSnapshot && selectedSnapshot.id === selectedId) {
      const inList = rows.find((r) => r.id === selectedId);
      if (inList && inList.version > selectedSnapshot.version) {
        return {
          ...selectedSnapshot,
          ...inList,
          images: selectedSnapshot.images.length ? selectedSnapshot.images : inList.images,
          partyHistory: selectedSnapshot.partyHistory.length
            ? selectedSnapshot.partyHistory
            : inList.partyHistory,
        };
      }
      return selectedSnapshot;
    }
    return rows.find((r) => r.id === selectedId) ?? null;
  }, [rows, selectedId, selectedSnapshot]);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  // Realtime SignalR: Tự động làm mới tab MINE & chi tiết giao dịch khi có TRANSFER_PROOF_SUBMITTED
  useEffect(() => {
    const unsubscribe = notificationHubService.subscribeNotification((notif) => {
      const meta = parseNotificationMetadata(notif.metadataJson);
      const stage = String(meta.stage || meta.Stage || "").toUpperCase();
      const rawType = String(notif.notificationType ?? "").toUpperCase();
      const isProofSubmitted =
        rawType.includes("TRANSFER_PROOF_SUBMITTED") ||
        stage === "SELLER_PROOF_SUBMITTED" ||
        stage === "BUYER_PROOF_SUBMITTED";

      if (!isProofSubmitted) return;

      void refreshBadgeCounts();
      void loadQueue(queueTab, pageIndex);

      const active = selectedRef.current;
      const notifTradeId = String(meta.tradeId || meta.TradeId || notif.referenceId || "").toLowerCase();
      const notifAuctionId = String(meta.auctionId || meta.AuctionId || "").toLowerCase();
      if (
        active &&
        ((notifTradeId && active.tradeId.toLowerCase() === notifTradeId) ||
          (notifAuctionId && active.auctionId.toLowerCase() === notifAuctionId))
      ) {
        void hydrateProofDetail(active);
      }
    });
    return () => {
      unsubscribe();
    };
  }, [queueTab, pageIndex, loadQueue, refreshBadgeCounts, hydrateProofDetail]);

  const filtered = useMemo(() => {
    return rows.filter((row) => {
      if (party !== "all" && row.party !== party) return false;
      return true;
    });
  }, [rows, party]);

  const next = filtered.find((row) => row.status === "pending" && row.id !== selectedId);
  const queueRows =
    selected && !filtered.some((row) => row.id === selected.id) ? [selected, ...filtered] : filtered;

  const images = selected?.images ?? [];
  const currentImage = images[imageIndex] ?? null;
  const currentImageUrl = blobImageUrl || resolveImageUrl(currentImage?.imageUrl);

  // Tự động thu gọn Admin Sidebar khi vào chế độ Duyệt liên tục (Workbench) để mở rộng vùng xem ảnh
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("trustsim_admin_sidebar_collapse", {
        detail: { collapsed: view === "inbox" },
      })
    );
    return () => {
      if (view === "inbox") {
        window.dispatchEvent(
          new CustomEvent("trustsim_admin_sidebar_collapse", {
            detail: { collapsed: false },
          })
        );
      }
    };
  }, [view]);

  // Nạp ảnh bằng chứng qua Blob bảo mật (gửi kèm Bearer token) để tránh 403/CORS trên đường dẫn API nội bộ
  const selectedProofId = selected?.id ?? null;
  const selectedTradeId = selected?.tradeId;
  const [disputeHold, setDisputeHold] = useState<{ tradeId: string; ticketId: string } | null>(null);
  useEffect(() => {
    if (!selectedTradeId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const checkHold = async () => {
      try {
        const { ticketId } = await disputeService.activeHold(selectedTradeId);
        if (!cancelled) setDisputeHold(ticketId ? { tradeId: selectedTradeId, ticketId } : null);
      } catch {
        // Keep the last confirmed hold during a temporary network error.
      } finally {
        if (!cancelled) timer = setTimeout(checkHold, 10000);
      }
    };
    void checkHold();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [selectedTradeId]);
  const holdTicketId = disputeHold?.tradeId === selectedTradeId ? disputeHold?.ticketId : undefined;
  const currentImageId = currentImage?.id ?? null;
  const currentImageRawUrl = currentImage?.imageUrl ?? "";

  useEffect(() => {
    if (!selectedProofId || !currentImageId || claimLockedMessage) {
      setBlobImageUrl(null);
      setBlobLoading(false);
      return;
    }

    const isProtectedApiImage =
      currentImageRawUrl.includes("/api/SimTransfers/proofs/") ||
      currentImageRawUrl.includes("/SimTransfers/proofs/");
    const hasImageGuid = Boolean(
      currentImageId !== selectedProofId &&
        /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(
          currentImageId
        )
    );

    if (!isProtectedApiImage && !imageError) {
      setBlobImageUrl(null);
      setBlobLoading(false);
      return;
    }
    if (!hasImageGuid) return;

    let active = true;
    let createdUrl: string | null = null;
    setBlobLoading(true);

    tradeService
      .getProofImageBlob(selectedProofId, currentImageId)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobImageUrl(createdUrl);
        setImageError(false);
      })
      .catch((err) => {
        if (!active) return;
        const status = err?.response?.status ?? (err instanceof ApiError ? err.status : 0);
        if (status === 403) {
          setClaimLockedMessage(CLAIM_REQUIRED_BANNER);
        } else {
          setImageError(true);
        }
      })
      .finally(() => {
        if (active) setBlobLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [selectedProofId, currentImageId, currentImageRawUrl, claimLockedMessage, imageError]);

  function open(row: ReviewRow) {
    if (view === "table") tableScroll.current = window.scrollY;
    setSelectedId(row.id);
    setSelectedSnapshot(row);
    setSelectedEvents([]);
    setContextTab("info");
    setView("inbox");
    setImageIndex(0);
    setRotation(0);
    setScale(1);
    setImageError(false);
    setBlobImageUrl(null);
    setResult("");
    setActionError("");
    setRejecting(false);
    setRejectError("");
    setReason("");
    void hydrateProofDetail(row);
  }

  // Hỗ trợ phím mũi tên ↑ / ↓ chuyển nhanh giữa các hồ sơ khi đang ở Workbench
  useEffect(() => {
    if (view !== "inbox") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!queueRows.length) return;
      const idx = queueRows.findIndex((r) => r.id === selectedId);
      const nextIdx =
        e.key === "ArrowDown"
          ? Math.min(queueRows.length - 1, idx + 1)
          : Math.max(0, idx - 1);
      if (nextIdx !== idx && queueRows[nextIdx]) {
        e.preventDefault();
        open(queueRows[nextIdx]);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, queueRows, selectedId]);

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

  const handleConflictOrError = useCallback(
    (err: unknown, targetRow: ReviewRow, targetSetter: (msg: string) => void) => {
      const latest = extractConflictLatest(err);
      if (latest) {
        const synced = applyStateToRow(targetRow, latest);
        setSelectedSnapshot((prev) => (prev?.id === synced.id ? synced : prev));
        setRows((prev) => prev.map((r) => (r.id === synced.id ? synced : r)));
        void loadQueue(queueTab, pageIndex);
        targetSetter(
          err instanceof Error
            ? err.message
            : "Phiên bản hồ sơ đã thay đổi, hệ thống đã cập nhật trạng thái mới nhất."
        );
        return;
      }

      if (err instanceof ApiError && err.status === 403) {
        const msg = err.message || CLAIM_REQUIRED_BANNER;
        targetSetter(msg);
        if (msg.toLowerCase().includes("claim") || msg.toLowerCase().includes("nhận duyệt")) {
          setClaimLockedMessage(msg);
        }
        return;
      }

      targetSetter(
        err instanceof Error ? err.message : "Không thể xử lý thao tác. Vui lòng thử lại."
      );
    },
    [loadQueue, queueTab, pageIndex]
  );

  async function handleClaim(row: ReviewRow) {
    if (!row.capabilities.canClaim || submitting) return;
    setSubmitting(true);
    setActionError("");
    try {
      const updatedState = await tradeService.claimProofReview(row.id, row.version);
      const claimedRow = applyStateToRow(row, updatedState);
      setSelectedId(claimedRow.id);
      setSelectedSnapshot(claimedRow);
      setClaimLockedMessage("");
      message.success("Đã nhận duyệt (Claim) phiên đấu giá thành công.");

      // Mở khóa ảnh + chi tiết ngay sau khi Claim, đồng thời cập nhật UNASSIGNED & MINE
      await hydrateProofDetail(claimedRow);
      setQueueTab("MINE");
      setPageIndex(1);
      await loadQueue("MINE", 1);
      if (view === "table") {
        setView("inbox");
      }
    } catch (err) {
      handleConflictOrError(err, row, (msg) => {
        setActionError(msg);
        message.error(msg);
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function submitDecision(outcome: "approved" | "rejected", rejectionReason?: string) {
    if (!selected || selected.status !== "pending" || submitting) return;
    const trimmedReason = rejectionReason?.trim() || "";
    if (outcome === "rejected" && (trimmedReason.length < 1 || trimmedReason.length > 500)) {
      setRejectError("Lý do từ chối hồ sơ là bắt buộc (1–500 ký tự).");
      return;
    }

    setSubmitting(true);
    setActionError("");
    setRejectError("");

    try {
      const updated = await tradeService.reviewTransferProof(selected.id, {
        isApproved: outcome === "approved",
        rejectionReason: outcome === "rejected" ? trimmedReason : null,
        expectedVersion: selected.version >= 1 ? selected.version : undefined,
      });

      const hydrated = hydrateRowWithTradeDetails(selected, updated);
      setSelectedSnapshot(hydrated);
      setRows((prev) => prev.map((r) => (r.id === hydrated.id ? hydrated : r)));
      setRejecting(false);
      setReason("");
      setResult(
        updated.message ||
          (outcome === "approved"
            ? "Đã phê duyệt bộ bằng chứng."
            : "Đã từ chối bộ bằng chứng và gửi lý do yêu cầu nộp lại.")
      );
      void loadQueue(queueTab, pageIndex);
    } catch (err) {
      handleConflictOrError(err, selected, outcome === "rejected" ? setRejectError : setActionError);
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

  async function openReassignModal() {
    if (!selected || !isAdmin) return;
    setReassignTargetUserId("");
    setReassignReason("");
    setReassignOpen(true);
    if (staffOptions.length === 0) {
      try {
        const [consultants, admins] = await Promise.all([
          userService.getAdminUsers({ role: UserRoleEnum.CONSULTANT, isActive: true, pageSize: 100 }),
          userService.getAdminUsers({ role: UserRoleEnum.ADMIN, isActive: true, pageSize: 50 }),
        ]);
        const merged = [...consultants.items, ...admins.items];
        const unique = Array.from(new Map(merged.map((u) => [u.id, u])).values());
        setStaffOptions(unique);
      } catch {
        setStaffOptions([]);
      }
    }
  }

  async function submitReassign() {
    if (!selected || !reassignTargetUserId || !reassignReason.trim() || submitting) return;
    setSubmitting(true);
    setActionError("");
    try {
      const nextState = await tradeService.reassignProofReview(selected.id, {
        assigneeUserId: reassignTargetUserId,
        reason: reassignReason.trim(),
        expectedVersion: selected.version >= 1 ? selected.version : undefined,
      });
      const updated = applyStateToRow(selected, nextState);
      setSelectedSnapshot(updated);
      setReassignOpen(false);
      message.success("Đã chuyển người phụ trách phiên duyệt bằng chứng.");
      await hydrateProofDetail(updated);
      void loadQueue(queueTab, pageIndex);
    } catch (err) {
      handleConflictOrError(err, selected, (msg) => {
        setActionError(msg);
        message.error(msg);
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function submitUnassign() {
    if (!selected || !unassignReason.trim() || submitting) return;
    setSubmitting(true);
    setActionError("");
    try {
      const nextState = await tradeService.unassignProofReview(selected.id, {
        reason: unassignReason.trim(),
        expectedVersion: selected.version >= 1 ? selected.version : undefined,
      });
      const updated = applyStateToRow(selected, nextState);
      setSelectedSnapshot(updated);
      setUnassignOpen(false);
      message.success("Đã mở khóa phiên về hàng đợi chung (UNASSIGNED).");
      await hydrateProofDetail(updated);
      void loadQueue(queueTab, pageIndex);
    } catch (err) {
      handleConflictOrError(err, selected, (msg) => {
        setActionError(msg);
        message.error(msg);
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function submitPriority() {
    if (!selected || !priorityReason.trim() || submitting) return;
    setSubmitting(true);
    setActionError("");
    try {
      const nextState = await tradeService.setProofReviewPriority(selected.id, {
        isPriority: !selected.isPriority,
        reason: priorityReason.trim(),
        expectedVersion: selected.version >= 1 ? selected.version : undefined,
      });
      const updated = applyStateToRow(selected, nextState);
      setSelectedSnapshot(updated);
      setPriorityOpen(false);
      message.success(
        updated.isPriority ? "Đã đánh dấu hồ sơ ưu tiên." : "Đã bỏ đánh dấu ưu tiên."
      );
      await hydrateProofDetail(updated);
      void loadQueue(queueTab, pageIndex);
    } catch (err) {
      handleConflictOrError(err, selected, (msg) => {
        setActionError(msg);
        message.error(msg);
      });
    } finally {
      setSubmitting(false);
    }
  }

  function renderViewerCanvas() {
    if (!selected) return null;
    if ((detailLoading && !images.length) || blobLoading) {
      return <Spin tip="Đang tải bộ bằng chứng..." />;
    }
    if (claimLockedMessage) {
      return (
        <div className={styles.imageFallback}>
          <Lock size={28} aria-hidden />
          <strong>Chưa mở khóa xem bằng chứng</strong>
          <p className={styles.muted} style={{ maxWidth: 420, textAlign: "center" }}>
            {claimLockedMessage}
          </p>
          {selected.capabilities.canClaim && (
            <Button
              type="primary"
              loading={submitting}
              icon={<UserCheck size={15} />}
              onClick={() => void handleClaim(selected)}
            >
              Nhận duyệt (Claim) phiên này
            </Button>
          )}
        </div>
      );
    }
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

  // Consultant bắt buộc có capabilities.canReview; Admin có thể duyệt trực tiếp (1A) nếu chưa ai giữ
  const canPerformDecision = Boolean(
    selected &&
      selected.status === "pending" &&
      (selected.capabilities.canReview || (isAdmin && !selected.assignedToUserId))
  );

  return (
    <div className={styles.page}>
      {loadError && (
        <Alert
          type="error"
          showIcon
          title="Lỗi tải hàng đợi kiểm duyệt"
          description={loadError}
          action={
            <Button size="small" onClick={() => void loadQueue(queueTab, pageIndex)}>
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
            <span className={styles.muted}>
              Claim 1 lần theo phiên đấu giá · Hồ sơ nộp lại &amp; bên mua nghiệm thu tự động vào tab Hồ sơ của tôi
            </span>
          )}
        </div>

        <div className={styles.viewbarRight}>
          <Button
            icon={<RefreshCw size={14} />}
            loading={loading}
            onClick={() => void loadQueue(queueTab, pageIndex)}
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

      {/* 4 thẻ KPI hàng đợi bấm lọc trực tiếp (đồng nhất ngôn ngữ .admin-kpi) */}
      <div className={styles.kpiGrid} role="tablist" aria-label="Hàng đợi kiểm duyệt">
        {QUEUE_TAB_OPTIONS.map((opt) => {
          const isActive = queueTab === opt.value;
          const count = tabCounts[opt.value];
          const valueColor =
            opt.value === "OVERDUE" && count > 0
              ? "#a91838"
              : opt.value === "MINE"
                ? "#118a4a"
                : opt.value === "PRIORITY" && count > 0
                  ? "#865b05"
                  : "#001743";
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`${styles.kpiCard} ${isActive ? styles.kpiCardActive : ""}`}
              onClick={() => {
                setQueueTab(opt.value);
                setPageIndex(1);
              }}
            >
              <div className={styles.kpiTop}>
                <span>{opt.label}</span>
                {isActive && <Badge status="processing" />}
              </div>
              <div className={styles.kpiBottom}>
                <span className={styles.kpiValue} style={{ color: valueColor }}>
                  {count}
                </span>
                <span className={styles.kpiSub}>{opt.sub}</span>
              </div>
            </button>
          );
        })}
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
          aria-label="Sắp xếp hồ sơ"
          value={sortOption}
          onChange={(value) => {
            setSortOption(value);
            setPageIndex(1);
          }}
          options={[
            { value: "priority", label: "Sắp xếp: Ưu tiên & SLA" },
            { value: "createdAt:desc", label: "Mới nộp nhất" },
            { value: "createdAt:asc", label: "Cũ nhất trước" },
            { value: "reviewDueAt:asc", label: "Sắp hết hạn SLA" },
            { value: "simPhoneNumber:asc", label: "Số SIM (A → Z)" },
            { value: "tradeCode:asc", label: "Mã giao dịch (A → Z)" },
          ]}
        />
        <div className={styles.toolbarHint}>
          {view === "inbox"
            ? "Phím ↑ / ↓ chuyển nhanh hồ sơ · Sidebar đã tự thu gọn cho vùng xem ảnh"
            : "Chọn \"Mở hồ sơ\" để vào không gian duyệt ảnh toàn chiều rộng"}
        </div>
      </div>

      {view === "table" ? (
        <Table<ReviewRow>
          rowKey="id"
          loading={loading}
          dataSource={filtered}
          scroll={{ x: 1060 }}
          pagination={{
            current: pageIndex,
            pageSize,
            total: totalCount,
            onChange: (nextPage) => setPageIndex(nextPage),
            hideOnSinglePage: true,
          }}
          locale={{
            emptyText: (
              <Empty description="Không có hồ sơ bằng chứng nào trong hàng đợi này" />
            ),
          }}
          columns={[
            {
              title: "Hồ sơ",
              render: (_, row) => (
                <>
                  <Space size={6}>
                    <strong>{formatPhone(row.sim)}</strong>
                    {row.isPriority && <Tag color="red">Ưu tiên</Tag>}
                    {row.isOverdue && <Tag color="volcano">Quá hạn</Tag>}
                  </Space>
                  <div className={styles.muted}>
                    {row.tradeCode}
                    {row.auctionCode ? ` · ${row.auctionCode}` : ""}
                  </div>
                </>
              ),
            },
            {
              title: "Người nộp",
              render: (_, row) => {
                const autoBadge = getAutoAssignedBadge(row);
                return (
                  <>
                    {row.name}
                    <div className={styles.muted}>
                      {partyLabel(row)} · {row.party === "seller" ? "Chuyển nhượng" : "Nhận SIM"}
                    </div>
                    {autoBadge && <span className={styles.autoBadge}>{autoBadge}</span>}
                  </>
                );
              },
            },
            {
              title: "Phụ trách phiên",
              render: (_, row) =>
                row.assignedToDisplayName ? (
                  <>
                    <span>{row.assignedToDisplayName}</span>
                    {row.reviewDueAt && (
                      <div className={styles.muted}>Hạn SLA: {dateLabel(row.reviewDueAt)}</div>
                    )}
                  </>
                ) : (
                  <span className={styles.muted}>Chưa nhận xử lý</span>
                ),
            },
            {
              title: "Bằng chứng",
              render: (_, row) => (
                <>
                  {row.imageCount} ảnh · v{row.version}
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
              width: 170,
              align: "right",
              render: (_, row) => (
                <Space size={4}>
                  {row.capabilities.canClaim && (
                    <Button
                      type="primary"
                      size="small"
                      loading={submitting && selectedId === row.id}
                      icon={<UserCheck size={14} />}
                      onClick={() => void handleClaim(row)}
                    >
                      Nhận duyệt
                    </Button>
                  )}
                  <Tooltip title="Mở hồ sơ">
                    <Button
                      type="text"
                      aria-label={`Mở ${row.tradeCode}`}
                      icon={<Eye size={18} />}
                      onClick={() => open(row)}
                    />
                  </Tooltip>
                </Space>
              ),
            },
          ]}
        />
      ) : (
        <div className={styles.workbench}>
          <aside className={styles.queue} aria-label="Hàng đợi kiểm duyệt">
            <div className={styles.queueHeading}>
              Hàng đợi ({queueRows.length})
              {selected && !filtered.some((row) => row.id === selected.id) && (
                <p className={styles.muted}>
                  Giữ hồ sơ đang mở để bạn xem lại kết quả.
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
                      {partyLabel(row)} · {row.imageCount} ảnh
                      {row.isPriority ? " · Ưu tiên" : ""}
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
                  <span className={styles.muted}>
                    Lượt nộp {selected.attempt} · v{selected.version}
                  </span>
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
                <div className={styles.contextTabs} role="tablist" aria-label="Chi tiết hồ sơ">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={contextTab === "info"}
                    className={`${styles.contextTabBtn} ${contextTab === "info" ? styles.contextTabActive : ""}`}
                    onClick={() => setContextTab("info")}
                  >
                    Đối chiếu hồ sơ
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={contextTab === "history"}
                    className={`${styles.contextTabBtn} ${contextTab === "history" ? styles.contextTabActive : ""}`}
                    onClick={() => setContextTab("history")}
                  >
                    Lịch sử phiên ({selected.partyHistory.length + selectedEvents.length})
                  </button>
                </div>

                <div className={styles.contextBody}>
                  {contextTab === "info" ? (
                    <>
                      <div className={styles.contextHeading}>
                        <h3>Thông tin đối chiếu</h3>
                        <Space size={4}>
                          {selected.isPriority && <Tag color="red">Ưu tiên</Tag>}
                          {selected.isOverdue && <Tag color="volcano">Quá hạn</Tag>}
                          <StatusTag status={selected.status} />
                        </Space>
                      </div>
                      {getAutoAssignedBadge(selected) && (
                        <div style={{ marginBottom: 10 }}>
                          <span className={styles.autoBadge}>{getAutoAssignedBadge(selected)}</span>
                        </div>
                      )}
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
                        <dt>Người phụ trách</dt>
                        <dd>
                          {selected.assignedToDisplayName || "Chưa nhận xử lý"}
                          {selected.reviewDueAt && (
                            <div className={styles.muted}>Hạn SLA: {dateLabel(selected.reviewDueAt)}</div>
                          )}
                        </dd>
                        <dt>Người nộp</dt>
                        <dd>
                          {selected.name} · {partyLabel(selected)}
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

                      {(selected.capabilities.canReassign ||
                        selected.capabilities.canUnassign ||
                        selected.capabilities.canSetPriority) && (
                        <Space wrap size={6} style={{ marginBottom: 14 }}>
                          {selected.capabilities.canReassign && (
                            <Button
                              size="small"
                              icon={<UserCog size={13} />}
                              disabled={submitting}
                              onClick={() => void openReassignModal()}
                            >
                              Chuyển người xử lý
                            </Button>
                          )}
                          {selected.capabilities.canUnassign && (
                            <Button
                              size="small"
                              icon={<Unlock size={13} />}
                              disabled={submitting}
                              onClick={() => {
                                setUnassignReason("");
                                setUnassignOpen(true);
                              }}
                            >
                              Mở khóa
                            </Button>
                          )}
                          {selected.capabilities.canSetPriority && (
                            <Button
                              size="small"
                              icon={<Flag size={13} />}
                              disabled={submitting}
                              onClick={() => {
                                setPriorityReason("");
                                setPriorityOpen(true);
                              }}
                            >
                              {selected.isPriority ? "Bỏ ưu tiên" : "Đánh dấu ưu tiên"}
                            </Button>
                          )}
                        </Space>
                      )}

                      <h3>Tiến trình chuyển nhượng</h3>
                      {holdTicketId && (
                        <Alert type="warning" showIcon title="Giao dịch đang tạm giữ do khiếu nại"
                          description={<Link href={`/admin?tab=disputes&ticketId=${encodeURIComponent(holdTicketId)}`}>Xem hồ sơ khiếu nại</Link>} />
                      )}
                      {selected.status === "rejected" && selected.reason && (
                        <Alert type="warning" title="Cần nộp lại bằng chứng" description={selected.reason} />
                      )}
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
                            {stage3Done ? "Đã hoàn tất & giải ngân" : holdTicketId ? "Chờ xử lý khiếu nại" : "Sau khi duyệt hồ sơ bên mua"}
                          </span>
                        </li>
                      </ol>
                    </>
                  ) : (
                    <>
                      {selected.partyHistory.length > 0 && (
                        <>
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
                        </>
                      )}

                      {selectedEvents.length > 0 ? (
                        <>
                          <h3>Nhật ký kiểm toán</h3>
                          <Timeline
                            items={selectedEvents.slice(0, 12).map((ev) => ({
                              key: ev.id,
                              content: (
                                <>
                                  <strong>{ev.action}</strong>{" "}
                                  <span className={styles.muted}>· {ev.actorDisplayName}</span>
                                  <p>
                                    {dateLabel(ev.occurredAtUtc)}
                                    {ev.reason ? ` — ${ev.reason}` : ""}
                                  </p>
                                </>
                              ),
                            }))}
                          />
                        </>
                      ) : (
                        selected.partyHistory.length === 0 && (
                          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có lịch sử kiểm toán" />
                        )
                      )}
                    </>
                  )}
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
                      {selected.capabilities.canClaim && (
                        <Button
                          type="primary"
                          block
                          loading={submitting}
                          icon={<UserCheck size={15} />}
                          onClick={() => void handleClaim(selected)}
                        >
                          Nhận duyệt (Claim) phiên này
                        </Button>
                      )}

                      {canPerformDecision ? (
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
                              disabled={!!holdTicketId || (selected.party === "buyer" && !selected.hasApprovedSeller)}
                              onClick={approve}
                            >
                              Phê duyệt
                            </Button>
                          </div>
                        </>
                      ) : !selected.capabilities.canClaim ? (
                        <Alert
                          type="info"
                          showIcon
                          title={
                            selected.assignedToDisplayName
                              ? `Hồ sơ đang được phụ trách bởi ${selected.assignedToDisplayName}.`
                              : "Bạn không có quyền duyệt hồ sơ này."
                          }
                        />
                      ) : null}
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

      {/* Modal Từ chối bộ hồ sơ */}
      <Modal
        title="Từ chối bộ hồ sơ"
        open={rejecting}
        onCancel={() => !submitting && setRejecting(false)}
        okText="Gửi lý do từ chối"
        cancelText="Quay lại"
        confirmLoading={submitting}
        okButtonProps={{ disabled: !reason.trim() || reason.trim().length > 500 }}
        onOk={() => submitDecision("rejected", reason)}
      >
        <p className={styles.modalCopy}>
          Nêu rõ giấy tờ hoặc nội dung cần bổ sung (1–500 ký tự). Lý do sẽ được gửi thông báo và
          hiển thị cho người nộp để tải lại hồ sơ.
        </p>
        {rejectError && <Alert className="mb-3" type="error" showIcon title={rejectError} />}
        <Input.TextArea
          aria-label="Lý do từ chối"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          showCount
          disabled={submitting}
          placeholder="Ví dụ: Ảnh biên nhận chưa rõ số thuê bao. Vui lòng chụp lại trang này."
          rows={4}
        />
      </Modal>

      {/* Modal Chuyển người xử lý (Admin Reassign) */}
      <Modal
        title="Chuyển người phụ trách phiên duyệt"
        open={reassignOpen}
        onCancel={() => !submitting && setReassignOpen(false)}
        okText="Xác nhận chuyển"
        cancelText="Hủy"
        confirmLoading={submitting}
        okButtonProps={{ disabled: !reassignTargetUserId || !reassignReason.trim() }}
        onOk={() => void submitReassign()}
      >
        <p className={styles.modalCopy}>
          Toàn bộ phiên đấu giá và các hồ sơ đang chờ duyệt sẽ được chuyển sang nhân viên được chọn.
          Nhân viên cũ sẽ mất quyền truy cập ngay lập tức.
        </p>
        <Space direction="vertical" style={{ width: "100%" }} size={12}>
          <Select
            placeholder="Chọn nhân viên tiếp nhận"
            value={reassignTargetUserId || undefined}
            onChange={setReassignTargetUserId}
            showSearch
            optionFilterProp="label"
            options={staffOptions.map((u) => ({
              value: u.id,
              label: `${u.fullName || u.userName} (${u.userName})`,
            }))}
          />
          <Input.TextArea
            value={reassignReason}
            onChange={(e) => setReassignReason(e.target.value)}
            maxLength={500}
            showCount
            rows={3}
            placeholder="Nhập lý do chuyển người xử lý (bắt buộc)"
          />
        </Space>
      </Modal>

      {/* Modal Mở khóa về hàng đợi chung (Admin Unassign) */}
      <Modal
        title="Mở khóa phiên về hàng đợi chung"
        open={unassignOpen}
        onCancel={() => !submitting && setUnassignOpen(false)}
        okText="Xác nhận mở khóa"
        cancelText="Hủy"
        confirmLoading={submitting}
        okButtonProps={{ disabled: !unassignReason.trim() }}
        onOk={() => void submitUnassign()}
      >
        <p className={styles.modalCopy}>
          Phiên đấu giá sẽ được đưa về tab Chờ nhận xử lý (UNASSIGNED) để nhân viên khác có thể
          nhận duyệt.
        </p>
        <Input.TextArea
          value={unassignReason}
          onChange={(e) => setUnassignReason(e.target.value)}
          maxLength={500}
          showCount
          rows={3}
          placeholder="Nhập lý do mở khóa (bắt buộc)"
        />
      </Modal>

      {/* Modal Đánh dấu ưu tiên (Admin Priority) */}
      <Modal
        title={selected?.isPriority ? "Bỏ đánh dấu ưu tiên" : "Đánh dấu hồ sơ ưu tiên"}
        open={priorityOpen}
        onCancel={() => !submitting && setPriorityOpen(false)}
        okText="Xác nhận"
        cancelText="Hủy"
        confirmLoading={submitting}
        okButtonProps={{ disabled: !priorityReason.trim() }}
        onOk={() => void submitPriority()}
      >
        <Input.TextArea
          value={priorityReason}
          onChange={(e) => setPriorityReason(e.target.value)}
          maxLength={500}
          showCount
          rows={3}
          placeholder="Nhập lý do thay đổi mức ưu tiên (bắt buộc)"
        />
      </Modal>

      {/* Modal Xem toàn màn hình */}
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
