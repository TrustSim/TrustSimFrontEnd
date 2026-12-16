"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import {
  Alert,
  Button,
  Empty,
  Form,
  Input,
  Modal,
  Pagination,
  Segmented,
  Select,
  Space,
  Spin,
  Tag,
  Timeline,
  Tooltip,
} from "antd";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileImage,
  Flag,
  Inbox,
  List,
  Maximize2,
  RefreshCw,
  RotateCw,
  UserCheck,
  UserCog,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { createDisputeRequestId, disputeService } from "@/services/disputeService";
import { userService } from "@/services/userService";
import { authService } from "@/services/authService";
import { notificationHubService } from "@/services/notificationHubService";
import { NotificationTypeEnum } from "@/services/notificationService";
import { AdminDataTable } from "@/components/admin/AdminDataPrimitives";
import { RightDrawer, DrawerBody } from "@/components/ui/RightDrawer";
import styles from "@/components/admin/AdminTransferReviewTab.module.css";
import softStyles from "./SoftCloudDetail.module.css";
import { DisputeCaseActions, DisputeCaseStatus } from "./DisputeCaseActions";
import type {
  DisputeEligibility,
  DisputeEvent,
  DisputeEvidence,
  DisputeHold,
  DisputeMutation,
  DisputeTicketDto,
  ResolveDisputeRequest,
} from "@/types/dispute";
import type { PagedResult } from "@/types/common";

const statusLabels: Record<string, string> = {
  OPEN: "Chưa phân công",
  INVESTIGATING: "Đang xác minh",
  RESOLVED_FAVOR_BUYER: "Có lợi người mua",
  RESOLVED_FAVOR_SELLER: "Có lợi người bán",
  REJECTED: "Từ chối khiếu nại",
};

const eventLabels: Record<string, string> = {
  CREATED: "Tiếp nhận phản ánh",
  OPENED: "Mở hồ sơ",
  CLAIMED: "Nhận xử lý",
  REASSIGNED: "Chuyển người xử lý",
  UNASSIGNED: "Bỏ phân công",
  PRIORITY_CHANGED: "Thay đổi ưu tiên",
  NOTE_ADDED: "Ghi chú nội bộ",
  EVIDENCE_ADDED: "Bổ sung bằng chứng",
  EVIDENCE_REQUESTED: "Yêu cầu bổ sung bằng chứng",
  RESOLVED: "Ghi kết luận",
  REJECTED: "Bác phản ánh",
  HOLD_CREATED: "Tạm dừng giao dịch",
  HOLD_RELEASED: "Tiếp tục giao dịch",
};

const categories = [
  { value: "MISREPRESENTATION", label: "Thông tin SIM không đúng" },
  { value: "TRANSFER_DELAY", label: "Chậm sang tên" },
  { value: "SUSPECTED_FRAUD", label: "Nghi ngờ gian lận" },
  { value: "AFTERCARE", label: "Sự cố sau sang tên" },
  { value: "OTHER", label: "Vấn đề khác" },
];

const categoryLabelMap: Record<string, string> = Object.fromEntries(
  categories.map((c) => [c.value, c.label])
);

const QUEUE_KPI_OPTIONS: Array<{ value: string; label: string; sub: string }> = [
  { value: "UNASSIGNED", label: "Chưa phân công", sub: "Cần bấm Nhận xử lý" },
  { value: "MINE", label: "Hồ sơ của tôi", sub: "Đang phụ trách xác minh" },
  { value: "OVERDUE", label: "Quá hạn SLA", sub: "Vượt hạn phản hồi" },
  { value: "PRIORITY", label: "Cần ưu tiên", sub: "Gắn cờ xử lý gấp" },
];

const formatTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "Chưa có";

const statusTagClass = (status: string): string => {
  switch (status) {
    case "OPEN":
    case "INVESTIGATING":
      return styles.pending;
    case "RESOLVED_FAVOR_BUYER":
    case "RESOLVED_FAVOR_SELLER":
      return styles.approved;
    case "REJECTED":
      return styles.rejected;
    default:
      return styles.withdrawn;
  }
};

const errorMessage = (error: unknown) =>
  axios.isAxiosError(error)
    ? error.response?.status === 409
      ? "Hồ sơ vừa thay đổi. Đã tải trạng thái mới; nội dung bạn đang soạn vẫn được giữ. Hãy kiểm tra trước khi gửi lại."
      : error.response?.data?.message || "Không thể kết nối. Vui lòng thử lại."
    : error instanceof Error
      ? error.message
      : "Không thể xử lý yêu cầu.";

function isDisputeNotification(notificationType: unknown): boolean {
  const upper = typeof notificationType === "string" ? notificationType.trim().toUpperCase() : "";
  return (
    notificationType === NotificationTypeEnum.DISPUTE_OPENED ||
    notificationType === NotificationTypeEnum.DISPUTE_RESOLVED ||
    upper === "DISPUTE_OPENED" ||
    upper === "DISPUTE_RESOLVED" ||
    upper === "23" ||
    upper === "24"
  );
}

// Each response belongs to a request sequence; older polls cannot replace a newer refresh.
function useLiveQuery<T>(load: () => Promise<T>, interval = 5000) {
  const [result, setResult] = useState<{ source: () => Promise<T>; value: T }>();
  const [error, setError] = useState("");
  const seq = useRef(0);
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    const request = ++seq.current;
    try {
      const value = await load();
      if (alive.current && request === seq.current) {
        setResult({ source: load, value });
        setError("");
      }
    } catch (e) {
      if (alive.current && request === seq.current) setError(errorMessage(e));
    }
  }, [load]);

  useEffect(() => {
    alive.current = true;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (document.visibilityState === "visible") await refresh();
      if (!stopped) timer = setTimeout(poll, interval);
    };
    void poll();
    const focus = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      stopped = true;
      alive.current = false;
      clearTimeout(timer);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [refresh, interval]);

  return { data: result?.source === load ? result.value : undefined, error, refresh };
}

/**
 * Trình xem bằng chứng khiếu nại đồng bộ giao diện với AdminTransferReviewTab:
 * - Tải byte đã xác thực qua disputeService.evidence (không lộ URL lưu trữ công khai)
 * - Hỗ trợ Zoom, Xoay, Chuyển ảnh, Thu nhỏ thumbnail và Phóng toàn màn hình
 */
function DisputeEvidenceStage({
  ticketId,
  proofs,
}: {
  ticketId: string;
  proofs: DisputeEvidence[];
}) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [loadingIds, setLoadingIds] = useState<Record<string, boolean>>({});
  const [failedIds, setFailedIds] = useState<Record<string, string>>({});
  const blobUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    setIndex(0);
    setZoom(1);
    setRotation(0);
  }, [ticketId]);

  useEffect(() => {
    if (index >= proofs.length && proofs.length > 0) {
      setIndex(0);
    }
  }, [index, proofs.length]);

  useEffect(() => {
    const urls = blobUrlsRef.current;
    return () => {
      Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const currentProof = proofs[index];

  const loadAsset = useCallback(
    async (assetId: string) => {
      if (blobUrlsRef.current[assetId]) return;
      setLoadingIds((prev) => ({ ...prev, [assetId]: true }));
      setFailedIds((prev) => {
        const next = { ...prev };
        delete next[assetId];
        return next;
      });
      try {
        const blob = await disputeService.evidence(ticketId, assetId);
        const url = URL.createObjectURL(blob);
        blobUrlsRef.current[assetId] = url;
        setBlobUrls((prev) => ({ ...prev, [assetId]: url }));
      } catch (e) {
        setFailedIds((prev) => ({ ...prev, [assetId]: errorMessage(e) }));
      } finally {
        setLoadingIds((prev) => ({ ...prev, [assetId]: false }));
      }
    },
    [ticketId]
  );

  useEffect(() => {
    if (currentProof?.id) {
      void loadAsset(currentProof.id);
    }
  }, [currentProof?.id, loadAsset]);

  // Preload thumbnails nhẹ cho tối đa 6 ảnh đầu
  useEffect(() => {
    proofs.slice(0, 6).forEach((p) => {
      if (!blobUrlsRef.current[p.id]) {
        void loadAsset(p.id);
      }
    });
  }, [proofs, loadAsset]);

  const currentUrl = currentProof ? blobUrls[currentProof.id] : undefined;
  const currentLoading = currentProof ? loadingIds[currentProof.id] : false;
  const currentError = currentProof ? failedIds[currentProof.id] : undefined;

  return (
    <div className={styles.viewer}>
      <div className={styles.viewerHeading}>
        <span>
          Bằng chứng khiếu nại ({proofs.length}/10)
        </span>
        {currentProof && (
          <span className={styles.muted}>
            {currentProof.fileName} · {formatTime(currentProof.uploadedAtUtc)}
          </span>
        )}
      </div>

      {proofs.length > 0 && (
        <div className={styles.tools}>
          <Tooltip title="Ảnh trước">
            <Button
              size="small"
              type="text"
              disabled={index <= 0}
              onClick={() => {
                setIndex((i) => Math.max(0, i - 1));
                setZoom(1);
                setRotation(0);
              }}
              icon={<ChevronLeft size={16} />}
            />
          </Tooltip>
          <span className={styles.imageCounter}>
            {index + 1} / {proofs.length}
          </span>
          <Tooltip title="Ảnh tiếp">
            <Button
              size="small"
              type="text"
              disabled={index >= proofs.length - 1}
              onClick={() => {
                setIndex((i) => Math.min(proofs.length - 1, i + 1));
                setZoom(1);
                setRotation(0);
              }}
              icon={<ChevronRight size={16} />}
            />
          </Tooltip>

          <div className={styles.toolGroup}>
            <Tooltip title="Thu nhỏ">
              <Button
                size="small"
                type="text"
                disabled={zoom <= 0.5}
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                icon={<ZoomOut size={15} />}
              />
            </Tooltip>
            <span className={styles.imageCounter}>{Math.round(zoom * 100)}%</span>
            <Tooltip title="Phóng to">
              <Button
                size="small"
                type="text"
                disabled={zoom >= 2.5}
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                icon={<ZoomIn size={15} />}
              />
            </Tooltip>
            <Tooltip title="Xoay 90°">
              <Button
                size="small"
                type="text"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                icon={<RotateCw size={15} />}
              />
            </Tooltip>
            <Tooltip title="Xem toàn màn hình">
              <Button
                size="small"
                type="text"
                disabled={!currentUrl}
                onClick={() => setFullscreen(true)}
                icon={<Maximize2 size={15} />}
              />
            </Tooltip>
          </div>
        </div>
      )}

      <div className={styles.canvas}>
        {proofs.length === 0 ? (
          <div className={styles.imageFallback}>
            <FileImage size={28} color="#5b6477" />
            <strong>Chưa có ảnh bằng chứng đính kèm</strong>
            <p className={styles.muted}>
              Các bên có thể bổ sung tối đa 10 ảnh bằng chứng trong quá trình xác minh hồ sơ.
            </p>
          </div>
        ) : currentLoading && !currentUrl ? (
          <Spin />
        ) : currentError ? (
          <div className={styles.imageFallback}>
            <FileImage size={28} color="#a91838" />
            <strong>Không thể tải ảnh bằng chứng</strong>
            <p className={styles.muted}>{currentError}</p>
            <Button size="small" onClick={() => currentProof && void loadAsset(currentProof.id)}>
              Thử tải lại
            </Button>
          </div>
        ) : currentUrl ? (
          <div className={styles.imageFrame}>
            <img
              src={currentUrl}
              alt={currentProof?.fileName || "Bằng chứng giao dịch"}
              className={styles.realImage}
              style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
            />
          </div>
        ) : (
          <Spin />
        )}
      </div>

      {proofs.length > 1 && (
        <div className={styles.thumbnails}>
          {proofs.map((proof, idx) => (
            <button
              key={proof.id}
              type="button"
              className={idx === index ? styles.activeThumb : undefined}
              onClick={() => {
                setIndex(idx);
                setZoom(1);
                setRotation(0);
              }}
            >
              {blobUrls[proof.id] ? (
                <img src={blobUrls[proof.id]} alt={proof.fileName} className={styles.thumbImg} />
              ) : (
                <div className={styles.thumbImg} style={{ display: "grid", placeItems: "center" }}>
                  <FileImage size={16} />
                </div>
              )}
              <span>Ảnh {idx + 1}</span>
            </button>
          ))}
        </div>
      )}

      <Modal
        open={fullscreen}
        onCancel={() => setFullscreen(false)}
        footer={null}
        width="min(1040px, 94vw)"
        title={currentProof?.fileName || "Bằng chứng giao dịch"}
        destroyOnHidden
      >
        <div className={`${styles.canvas} ${styles.fullscreenCanvas}`}>
          {currentUrl && (
            <img
              src={currentUrl}
              alt={currentProof?.fileName || "Bằng chứng giao dịch"}
              className={styles.realImage}
              style={{ transform: `rotate(${rotation}deg)` }}
            />
          )}
        </div>
      </Modal>
    </div>
  );
}

function EvidenceButton({
  ticketId,
  assetId,
  label,
}: {
  ticketId: string;
  assetId: string;
  label: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState<string>();
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  return (
    <>
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            setUrl(URL.createObjectURL(await disputeService.evidence(ticketId, assetId)));
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {label}
      </Button>
      {error && <span role="alert" className="text-xs text-rose-700">{error}</span>}
      <Modal
        open={!!url}
        onCancel={() => setUrl(undefined)}
        footer={null}
        title="Bằng chứng giao dịch"
        destroyOnHidden
      >
        {url && <img src={url} alt="Bằng chứng do một bên giao dịch cung cấp" className="h-auto w-full object-contain" />}
      </Modal>
    </>
  );
}

function EvidenceUpload({
  tradeId,
  onUploaded,
  disabled,
}: {
  tradeId: string;
  onUploaded: (ids: string[]) => Promise<void>;
  disabled?: boolean;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const assets = useRef<{ file: File; id: string }[]>([]);

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-[#001743]">
        Bổ sung ảnh bằng chứng (JPEG, PNG, WebP; tối đa 5 MB/ảnh)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={busy || disabled}
          className="mt-1.5 block w-full text-xs"
          onChange={(e) => {
            setFiles(Array.from(e.target.files || []));
            assets.current = [];
          }}
        />
      </label>
      <Button
        size="small"
        disabled={disabled || files.length === 0}
        loading={busy}
        onClick={async () => {
          setError("");
          if (files.length > 10 || files.some((f) => f.size > 5 * 1024 * 1024)) {
            setError("Chọn tối đa 10 ảnh, mỗi ảnh không vượt 5 MB.");
            return;
          }
          setBusy(true);
          try {
            for (const file of files) {
              if (!assets.current.some((a) => a.file === file)) {
                assets.current.push({ file, id: await disputeService.upload(tradeId, file) });
              }
            }
            await onUploaded(assets.current.map((a) => a.id));
            setFiles([]);
            assets.current = [];
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Bổ sung {files.length || ""} ảnh
      </Button>
      {error && <Alert role="alert" type="error" title={error} />}
    </div>
  );
}

export function TradeDisputePanel({ tradeId }: { tradeId: string }) {
  const load = useCallback(() => disputeService.eligibility(tradeId), [tradeId]);
  const { data, error, refresh } = useLiveQuery<DisputeEligibility>(load, 10000);
  const [reason, setReason] = useState("");
  const [category, setCategory] = useState("OTHER");
  const [assets, setAssets] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const key = useRef<string | null>(null);
  const requestKey = () => (key.current ??= createDisputeRequestId());

  return (
    <section className={`dispute-workspace ${softStyles.sheet}`} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h2 style={{ fontSize: 17, fontWeight: 700, color: "#001743", margin: 0, letterSpacing: "-0.02em" }}>
          Phản ánh về giao dịch
        </h2>
        <p style={{ fontSize: 13, color: "#4c566b", margin: "4px 0 0" }}>
          Bạn có thể gửi phản ánh khi nghi ngờ có vấn đề. Hai bên cùng theo dõi và bổ sung bằng chứng trong hồ sơ.
        </p>
      </div>
      {(error || message) && (
        <Alert
          role="alert"
          type="info"
          title={message || error}
          action={<Button onClick={() => void refresh()}>Tải lại</Button>}
        />
      )}
      {data?.existingDisputeId ? (
        <>
          <p className="text-sm">{data.reason}</p>
          <Link className="font-semibold text-[#001743] underline" href={`/disputes/${data.existingDisputeId}`}>
            Xem và bổ sung hồ sơ hiện có
          </Link>
        </>
      ) : data?.canCreateDispute ? (
        <>
          <Form layout="vertical">
            <Form.Item label="Loại vấn đề">
              <Select
                value={category}
                options={categories}
                onChange={(v) => {
                  setCategory(v);
                  key.current = null;
                }}
              />
            </Form.Item>
            <Form.Item label="Mô tả điều bạn nghi ngờ">
              <Input.TextArea
                value={reason}
                maxLength={1000}
                showCount
                rows={4}
                onChange={(e) => {
                  setReason(e.target.value);
                  key.current = null;
                }}
              />
            </Form.Item>
          </Form>
          <EvidenceUpload
            tradeId={tradeId}
            onUploaded={async (ids) => {
              setAssets(ids);
              key.current = null;
            }}
            disabled={busy}
          />
          {assets.length > 0 && <p className="text-sm">Đã chọn {assets.length} ảnh cho phản ánh.</p>}
          <Button
            type="primary"
            loading={busy}
            disabled={reason.trim().length < 10}
            onClick={async () => {
              setBusy(true);
              setMessage("");
              try {
                const d = await disputeService.createDispute({
                  tradeTransactionId: tradeId,
                  reason,
                  category,
                  assetIds: assets,
                  createRequestId: requestKey(),
                });
                setMessage("Đã tiếp nhận phản ánh. Bạn có thể theo dõi trong hồ sơ.");
                await refresh();
                window.location.assign(`/disputes/${d.id}`);
              } catch (e) {
                setMessage(errorMessage(e));
                await refresh();
              } finally {
                setBusy(false);
              }
            }}
          >
            Gửi phản ánh
          </Button>
        </>
      ) : data ? (
        <p className="text-sm text-slate-600">{data.reason}</p>
      ) : (
        !error && <Spin />
      )}
    </section>
  );
}

/**
 * Chi tiết hồ sơ khiếu nại dùng cho cả trang độc lập (/disputes/[id]) và Drawer.
 */
export function DisputeDetails({
  id,
  staff = false,
  standalone = false,
  onMutated,
}: {
  id: string;
  staff?: boolean;
  standalone?: boolean;
  onMutated?: () => void;
}) {
  const [eventPage, setEventPage] = useState(1);
  const load = useCallback(async () => {
    let internal = staff;
    let ticket: DisputeTicketDto;
    try {
      ticket = await disputeService.detail(id, internal);
    } catch (e) {
      if (staff && axios.isAxiosError(e) && e.response?.status === 403) {
        internal = false;
        ticket = await disputeService.detail(id);
      } else {
        throw e;
      }
    }
    return { ticket, events: await disputeService.events(id, internal, eventPage) };
  }, [id, staff, eventPage]);

  const { data, error, refresh } = useLiveQuery(load);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<string>();
  const [reason, setReason] = useState("");
  const [assignee, setAssignee] = useState<string>();
  const [outcome, setOutcome] = useState<ResolveDisputeRequest["resolutionStatus"]>("REJECTED");
  const [candidates, setCandidates] = useState<{ label: string; value: string }[]>([]);
  const openId = useRef<string | null>(null);
  const attachment = useRef<{ assets: string; key: string } | null>(null);

  useEffect(() => {
    if (!staff) return;
    openId.current ??= createDisputeRequestId();
    void disputeService.open(id, openId.current).catch(() => {});
  }, [id, staff]);

  useEffect(() => {
    const unsubscribe = notificationHubService.subscribeNotification((notif) => {
      if (!isDisputeNotification(notif.notificationType)) return;
      if (!notif.referenceId || notif.referenceId.toLowerCase() === id.toLowerCase()) {
        void refresh();
      }
    });
    return () => {
      unsubscribe();
    };
  }, [id, refresh]);

  const searchStaff = async (keyword = "") => {
    if (authService.getUser()?.role?.toUpperCase() !== "ADMIN") return;
    try {
      const users = await userService.getAdminUsers({ pageSize: 100, keyword });
      setCandidates(
        users.items
          .filter((u) => u.isActive && [1, 2, "ADMIN", "CONSULTANT"].includes(u.role))
          .map((u) => ({ label: u.fullName || u.userName, value: u.id }))
      );
    } catch (e) {
      setMessage(errorMessage(e));
    }
  };

  const change = async (operation: string, body: DisputeMutation = {}) => {
    if (!data) return;
    setBusy(true);
    setMessage("");
    try {
      await disputeService.mutate(id, operation, { ...body, expectedVersion: data.ticket.version });
      await refresh();
      onMutated?.();
    } catch (e) {
      setMessage(errorMessage(e));
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return error ? (
      <Alert type="error" title={error} action={<Button onClick={() => void refresh()}>Thử lại</Button>} />
    ) : (
      <div className="py-12 text-center">
        <Spin />
      </div>
    );
  }

  const d = data.ticket;
  const c = d.capabilities;

  const userStatusLabel =
    d.status === "OPEN"
      ? "Đã tiếp nhận"
      : d.status === "INVESTIGATING"
        ? "Đang xác minh"
        : d.status === "REJECTED"
          ? "Đã đóng · Không chấp nhận"
          : statusLabels[d.status] || "Đã có kết luận";
  const statusDotClass =
    d.status === "INVESTIGATING"
      ? softStyles.dotWarn
      : d.status === "REJECTED"
        ? softStyles.dotDanger
        : d.status === "OPEN"
          ? ""
          : softStyles.dotOk;

  const staffActionBar = (c.canClaim ||
    c.canResolve ||
    c.canAddNote ||
    c.canReassign ||
    c.canUnassign ||
    c.canSetPriority ||
    d.hold?.canResume) && (
    <Space wrap>
      {c.canClaim && (
        <Button type="primary" loading={busy} onClick={() => void change("claim")}>
          Nhận xử lý
        </Button>
      )}
      {c.canResolve && (
        <Button type="primary" onClick={() => { setAction("resolve"); setReason(""); }}>
          Ghi kết luận
        </Button>
      )}
      {c.canAddNote && (
        <Button onClick={() => { setAction("notes"); setReason(""); }}>
          Ghi chú nội bộ
        </Button>
      )}
      {c.canReassign && (
        <Button onClick={() => { setAction("reassign"); setReason(""); void searchStaff(); }}>
          Chuyển người xử lý
        </Button>
      )}
      {c.canUnassign && (
        <Button onClick={() => { setAction("unassign"); setReason(""); }}>
          Bỏ phân công
        </Button>
      )}
      {c.canSetPriority && (
        <Button onClick={() => { setAction("priority"); setReason(""); }}>
          {d.isPriority ? "Bỏ ưu tiên" : "Đánh dấu ưu tiên"}
        </Button>
      )}
      {d.hold?.canResume && (
        <Button onClick={() => { setAction("resume"); setReason(""); }}>
          Tiếp tục giao dịch
        </Button>
      )}
    </Space>
  );

  const evidenceUploadControl = c.canAddEvidence && (
    <EvidenceUpload
      tradeId={d.tradeTransactionId}
      disabled={busy}
      onUploaded={async (ids) => {
        try {
          const signature = [...ids].sort().join(",");
          if (attachment.current?.assets !== signature) {
            attachment.current = { assets: signature, key: createDisputeRequestId() };
          }
          await disputeService.attach(id, {
            expectedVersion: d.version,
            requestId: attachment.current.key,
            assetIds: ids,
          });
          await refresh();
          onMutated?.();
        } catch (e) {
          await refresh();
          throw e;
        }
      }}
    />
  );

  const actionModal = (
    <Modal
      className="dispute-workspace"
      styles={{ container: { background: "var(--admin-surface, #fff)" } }}
      open={!!action}
      title={
        action === "resolve"
          ? "Ghi kết luận hồ sơ"
          : action === "resume"
            ? "Tiếp tục giao dịch"
            : "Cập nhật xử lý hồ sơ"
      }
      onCancel={() => setAction(undefined)}
      confirmLoading={busy}
      okText="Xác nhận"
      cancelText="Đóng"
      okButtonProps={{
        disabled:
          reason.trim().length < (action === "resolve" ? 10 : 1) ||
          (action === "reassign" && !assignee),
      }}
      onOk={async () => {
        setBusy(true);
        setMessage("");
        try {
          if (action === "resolve") {
            await disputeService.resolveDispute(id, {
              expectedVersion: d.version,
              resolutionStatus: outcome,
              resolutionNotes: reason,
            });
          } else if (action === "resume" && d.hold) {
            await disputeService.resume(d.hold, reason);
          } else if (action) {
            await disputeService.mutate(id, action, {
              expectedVersion: d.version,
              reason,
              assigneeUserId: assignee,
              isPriority: !d.isPriority,
              requestId: createDisputeRequestId(),
            });
          }
          setAction(undefined);
          setReason("");
          await refresh();
          onMutated?.();
        } catch (e) {
          setMessage(errorMessage(e));
          await refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      <Form layout="vertical">
        {action === "resolve" && (
          <Form.Item label="Kết quả">
            <Select
              value={outcome}
              onChange={setOutcome}
              options={["RESOLVED_FAVOR_BUYER", "RESOLVED_FAVOR_SELLER", "REJECTED"].map(
                (value) => ({ value, label: statusLabels[value] })
              )}
            />
          </Form.Item>
        )}
        {action === "reassign" && (
          <Form.Item label="Nhân viên tiếp nhận">
            <Select
              showSearch
              filterOption={false}
              onSearch={(v) => void searchStaff(v)}
              options={candidates}
              value={assignee}
              onChange={setAssignee}
            />
          </Form.Item>
        )}
        <Form.Item
          label={
            action === "resolve"
              ? "Kết luận công khai cho hai bên"
              : action === "notes"
                ? "Ghi chú chỉ nhân viên thấy"
                : "Lý do"
          }
        >
          <Input.TextArea
            value={reason}
            rows={5}
            maxLength={action === "notes" || action === "resolve" ? 2000 : 500}
            showCount
            onChange={(e) => setReason(e.target.value)}
          />
        </Form.Item>
        {message && <Alert role="alert" type="warning" title={message} />}
      </Form>
    </Modal>
  );

  if (standalone) {
    return (
      <article className="dispute-workspace">
        <div className={softStyles.crumbRow}>
          <Link href="/disputes" className={softStyles.crumbLink}>
            ← Hồ sơ phản ánh của bạn
          </Link>
          <div className={softStyles.crumbActions}>
            <button
              type="button"
              onClick={() => void refresh()}
              className={softStyles.btnGhost}
            >
              <RefreshCw size={14} />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        <div className={softStyles.pageHead}>
          <div>
            <h1 className={softStyles.pageTitle}>
              Hồ sơ phản ánh {d.tradeTransactionCode ? `#${d.tradeTransactionCode}` : ""}
            </h1>
            <p className={`${softStyles.pageSubtitle} ${softStyles.num}`}>
              Mở lúc {formatTime(d.createdDate)} · {categoryLabelMap[d.category] || d.category}
              {d.isPriority ? " · Ưu tiên" : ""}
              {d.isOverdue ? " · Quá hạn SLA" : ""}
            </p>
          </div>
          <span className={`${softStyles.statusPill} ${softStyles.statusPillBoxed}`}>
            <span className={`${softStyles.dot} ${statusDotClass}`} />
            {userStatusLabel}
          </span>
        </div>

        {(error || message) && (
          <div role="alert" className={`${softStyles.callout} ${softStyles.calloutWarn}`}>
            {message || error}
          </div>
        )}

        <div className={softStyles.splitLayout}>
          <div className={softStyles.mainColumn}>
            <section className={softStyles.sheet}>
              <DisputeCaseStatus ticket={d} />
              {d.hold?.isActive && (
                <div className={`${softStyles.callout} ${softStyles.calloutWarn}`}>
                  <strong>Giao dịch đang tạm giữ tiền ký quỹ.</strong> Việc hoàn tất và xử lý tiền của giao dịch đang được giữ lại trong quá trình xác minh. Kết luận hồ sơ không đồng nghĩa đã hoàn tiền hoặc giải ngân.
                </div>
              )}

              {d.adminResolutionNotes && (
                <div className={`${softStyles.callout} ${softStyles.calloutOk}`}>
                  <strong>Kết luận xử lý ({formatTime(d.resolvedAt)}):</strong>{" "}
                  <span style={{ whiteSpace: "pre-wrap" }}>{d.adminResolutionNotes}</span>
                </div>
              )}

              {staffActionBar && (
                <div style={{ marginBottom: 20, paddingBottom: 16, borderBottom: "1px solid rgba(0,23,67,0.085)" }}>
                  {staffActionBar}
                </div>
              )}

              <div className={softStyles.sectionKicker}>Nội dung phản ánh</div>
              <p
                style={{
                  margin: "0 0 22px",
                  fontSize: 14,
                  lineHeight: 1.65,
                  color: "#0b1630",
                  whiteSpace: "pre-wrap",
                }}
              >
                {d.reason}
              </p>

              <div className={softStyles.sectionKicker}>
                Bằng chứng đính kèm ({d.proofs?.length || 0}/10)
              </div>
              {d.proofs?.length ? (
                <Space wrap style={{ marginBottom: c.canAddEvidence ? 14 : 0 }}>
                  {d.proofs.map((p) => (
                    <EvidenceButton
                      key={p.id}
                      ticketId={id}
                      assetId={p.id}
                      label={`${p.fileName} · ${formatTime(p.uploadedAtUtc)}`}
                    />
                  ))}
                </Space>
              ) : (
                <p style={{ margin: "0 0 12px", fontSize: 13, color: "#768299" }}>
                  Chưa có ảnh bằng chứng nào được tải lên.
                </p>
              )}

              {evidenceUploadControl && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid rgba(0,23,67,0.085)" }}>
                  {evidenceUploadControl}
                </div>
              )}
            </section>

            <section className={softStyles.sheet}>
              <div className={softStyles.sectionKicker} style={{ marginBottom: 16 }}>
                Diễn biến hồ sơ
              </div>
              {data.events.items.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "#768299" }}>
                  Chưa ghi nhận mốc xử lý nào.
                </p>
              ) : (
                <ul className={softStyles.timeline}>
                  {data.events.items.map((e: DisputeEvent) => (
                    <li key={e.id} className={softStyles.timelineItem}>
                      <div className={softStyles.tlTime}>
                        {formatTime(e.occurredAtUtc)}
                        {e.actorDisplayName ? ` · ${e.actorDisplayName}` : ""}
                        {e.isInternal ? " · Nội bộ" : ""}
                      </div>
                      <div className={softStyles.tlTitle}>
                        {eventLabels[e.action] || e.action}
                      </div>
                      {e.reason && <p className={softStyles.tlDesc}>{e.reason}</p>}
                    </li>
                  ))}
                </ul>
              )}
              {data.events.totalCount > 20 && (
                <Pagination
                  size="small"
                  className="mt-4"
                  current={eventPage}
                  pageSize={20}
                  total={data.events.totalCount}
                  onChange={setEventPage}
                  showSizeChanger={false}
                />
              )}
            </section>
          </div>

          <aside className={softStyles.lightRail}>
            <div className={softStyles.sectionKicker} style={{ marginBottom: 0 }}>
              Thông tin hồ sơ
            </div>
            <div className={softStyles.ledger}>
              <div className={softStyles.ledgerRow}>
                <span className={softStyles.ledgerKey}>Mã giao dịch</span>
                <span className={softStyles.ledgerVal}>{d.tradeTransactionCode || "—"}</span>
              </div>
              <div className={softStyles.ledgerRow}>
                <span className={softStyles.ledgerKey}>Loại vấn đề</span>
                <span className={softStyles.ledgerVal}>
                  {categoryLabelMap[d.category] || d.category}
                </span>
              </div>
              <div className={softStyles.ledgerRow}>
                <span className={softStyles.ledgerKey}>Người gửi</span>
                <span className={softStyles.ledgerVal}>{d.complainantName || "—"}</span>
              </div>
              <div className={softStyles.ledgerRow}>
                <span className={softStyles.ledgerKey}>Phụ trách</span>
                <span className={softStyles.ledgerVal}>
                  {d.assignedToDisplayName || "Chờ phân công"}
                </span>
              </div>
              <div className={`${softStyles.ledgerRow} ${softStyles.ledgerRowLast}`}>
                <span className={softStyles.ledgerKey}>Hạn phản hồi</span>
                <span className={softStyles.ledgerVal}>{formatTime(d.reviewDueAt)}</span>
              </div>
            </div>

            {d.tradeTransactionId && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <Link
                  href={`/trades/${d.tradeTransactionId}`}
                  className={softStyles.btnPrimary}
                  style={{ width: "100%" }}
                >
                  Xem chi tiết giao dịch
                </Link>
                <Link
                  href={`/trades/${d.tradeTransactionId}/documents/contract`}
                  className={softStyles.btnGhost}
                  style={{ width: "100%" }}
                >
                  Xem hợp đồng chuyển nhượng
                </Link>
              </div>
            )}
          </aside>
        </div>

        {actionModal}
      </article>
    );
  }

  return (
    <article className="dispute-workspace space-y-5 text-[#001743]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold m-0">Hồ sơ phản ánh</h1>
          <p className="text-sm text-slate-600 m-0 mt-1">
            {d.tradeTransactionCode} · {formatTime(d.createdDate)}
          </p>
        </div>
        <Button icon={<RefreshCw size={14} />} onClick={() => void refresh()}>
          Làm mới
        </Button>
      </div>
      {(error || message) && <Alert role="alert" type="warning" title={message || error} />}
      <Space wrap>
        <Tag className={statusTagClass(d.status)}>{statusLabels[d.status] || d.status}</Tag>
        <Tag>{categoryLabelMap[d.category] || d.category}</Tag>
        {d.isPriority && <Tag color="red">Cần ưu tiên</Tag>}
        {d.isOverdue && <Tag color="orange">Quá hạn SLA</Tag>}
      </Space>
      {d.hold?.isActive && (
        <Alert
          type="warning"
          title="Giao dịch đang tạm dừng"
          description="Việc hoàn tất và xử lý tiền của giao dịch đang được giữ lại. Kết luận hồ sơ không đồng nghĩa đã hoàn tiền hoặc giải ngân."
        />
      )}
      {d.assignedToUserId && (
        <p className="text-sm text-slate-700 m-0">
          Đang được <strong>{d.assignedToDisplayName || "nhân viên"}</strong> xử lý · Hạn SLA: {formatTime(d.reviewDueAt)}
        </p>
      )}
      <section>
        <h2 className="text-sm font-semibold mb-1.5">Nội dung phản ánh</h2>
        <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700 rounded-lg border border-[#e4e8f2] bg-[#f8faff] p-3.5 m-0">
          {d.reason}
        </p>
      </section>
      {staffActionBar}
      {d.adminResolutionNotes && (
        <section className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5">
          <h2 className="text-sm font-semibold text-emerald-900 m-0">
            Kết luận · {formatTime(d.resolvedAt)}
          </h2>
          <p className="whitespace-pre-wrap text-sm leading-6 text-emerald-950 mt-1.5 mb-0">
            {d.adminResolutionNotes}
          </p>
        </section>
      )}
      <DisputeCaseStatus ticket={d} />
      {staff && <DisputeCaseActions key={d.id} ticket={d}
        admin={authService.getUser()?.role?.toUpperCase() === "ADMIN"}
        onChanged={() => { void refresh(); onMutated?.(); }} />}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Bằng chứng ({d.proofs?.length || 0}/10)</h2>
        <Space wrap>
          {d.proofs?.map((p) => (
            <EvidenceButton
              key={p.id}
              ticketId={id}
              assetId={p.id}
              label={`${p.fileName} · ${formatTime(p.uploadedAtUtc)}`}
            />
          ))}
        </Space>
        {evidenceUploadControl}
      </section>
      <section>
        <h2 className="mb-3 text-sm font-semibold">Lịch sử xử lý</h2>
        <Timeline
          items={data.events.items.map((e: DisputeEvent) => ({
            key: e.id,
            content: (
              <div className="text-xs">
                <p className="m-0">
                  <strong>{eventLabels[e.action] || e.action}</strong>{" "}
                  {e.isInternal && <Tag>Nội bộ</Tag>}
                </p>
                <p className="text-[11px] text-slate-500 m-0 mt-0.5">
                  {formatTime(e.occurredAtUtc)} {e.actorDisplayName && `· ${e.actorDisplayName}`}
                </p>
                {e.reason && <p className="mt-1 mb-0 whitespace-pre-wrap text-slate-700">{e.reason}</p>}
              </div>
            ),
          }))}
        />
        <Pagination
          size="small"
          className="mt-3"
          current={eventPage}
          pageSize={20}
          total={data.events.totalCount}
          onChange={setEventPage}
          showSizeChanger={false}
        />
      </section>

      {actionModal}
    </article>
  );
}

/**
 * Màn quản trị Khiếu nại đồng bộ bố cục Workbench 3 cột, KPI, bộ lọc và trình xem bằng chứng
 * theo mẫu màn Kiểm duyệt chuyển nhượng (AdminTransferReviewTab).
 */
export function DisputeQueue({ initialTicketId }: { initialTicketId?: string } = {}) {
  const isAdmin = authService.getUser()?.role?.toUpperCase() === "ADMIN";
  const [view, setView] = useState("UNASSIGNED");
  const [displayMode, setDisplayMode] = useState<"workbench" | "list">("workbench");
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [sortOption, setSortOption] = useState<string>("priority");
  const [selectedId, setSelectedId] = useState<string>("");
  const [drawerTicketId, setDrawerTicketId] = useState<string | undefined>(initialTicketId);
  const [rightTab, setRightTab] = useState<"detail" | "history">("detail");
  const [eventPage, setEventPage] = useState(1);

  // KPI counts across 4 main queues
  const [kpiCounts, setKpiCounts] = useState<Record<string, number>>({
    UNASSIGNED: 0,
    MINE: 0,
    OVERDUE: 0,
    PRIORITY: 0,
  });

  // Action modal state for workbench right rail
  const [busy, setBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [action, setAction] = useState<string>();
  const [reason, setReason] = useState("");
  const [assignee, setAssignee] = useState<string>();
  const [outcome, setOutcome] = useState<ResolveDisputeRequest["resolutionStatus"]>("REJECTED");
  const [candidates, setCandidates] = useState<{ label: string; value: string }[]>([]);
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const openedRef = useRef<Set<string>>(new Set());

  const loadQueue = useCallback(() => {
    if (view === "HOLDS") return disputeService.holds(page);
    const [sortBy, sortOrder] =
      sortOption === "priority"
        ? [undefined, undefined]
        : (sortOption.split(":") as [string, "Asc" | "Desc"]);
    return disputeService.queue(view, page, keyword, sortBy, sortOrder);
  }, [view, page, keyword, sortOption]);
  const { data, error, refresh } = useLiveQuery<PagedResult<DisputeTicketDto> | PagedResult<DisputeHold>>(
    loadQueue,
    10000
  );

  const loadKpis = useCallback(async () => {
    try {
      const [unassigned, mine, overdue, priority] = await Promise.all([
        disputeService.queue("UNASSIGNED", 1, ""),
        disputeService.queue("MINE", 1, ""),
        disputeService.queue("OVERDUE", 1, ""),
        disputeService.queue("PRIORITY", 1, ""),
      ]);
      setKpiCounts({
        UNASSIGNED: unassigned.totalCount,
        MINE: mine.totalCount,
        OVERDUE: overdue.totalCount,
        PRIORITY: priority.totalCount,
      });
    } catch {
      // Ignore transient KPI poll errors
    }
  }, []);

  useEffect(() => {
    void loadKpis();
  }, [loadKpis, data]);

  const ticketItems = useMemo(
    () => (view === "HOLDS" ? [] : ((data?.items as DisputeTicketDto[] | undefined) ?? [])),
    [data, view]
  );

  // Tự động chọn hồ sơ đầu tiên trong hàng đợi ở chế độ Workbench
  useEffect(() => {
    if (view === "HOLDS" || ticketItems.length === 0) return;
    if (!selectedId || !ticketItems.some((item) => item.id === selectedId)) {
      setSelectedId(ticketItems[0].id);
      setRightTab("detail");
      setEventPage(1);
    }
  }, [selectedId, ticketItems, view]);

  // Chi tiết + lịch sử cho hồ sơ đang chọn trong Workbench
  const loadSelectedDetail = useCallback(async () => {
    if (!selectedId || view === "HOLDS") return null;
    const [ticket, events] = await Promise.all([
      disputeService.detail(selectedId, true),
      disputeService.events(selectedId, true, eventPage),
    ]);
    return { ticket, events };
  }, [selectedId, view, eventPage]);

  const {
    data: detailData,
    error: detailError,
    refresh: refreshDetail,
  } = useLiveQuery(loadSelectedDetail, 8000);

  // Ghi nhận mở hồ sơ 1 lần cho mỗi ticket khi nhân viên xem
  useEffect(() => {
    if (!selectedId || view === "HOLDS" || openedRef.current.has(selectedId)) return;
    openedRef.current.add(selectedId);
    void disputeService.open(selectedId, createDisputeRequestId()).catch(() => {});
  }, [selectedId, view]);

  // Realtime SignalR sync
  useEffect(() => {
    const unsubscribe = notificationHubService.subscribeNotification((notif) => {
      if (!isDisputeNotification(notif.notificationType)) return;
      void refresh();
      void loadKpis();
      if (selectedId) void refreshDetail();
    });
    return () => {
      unsubscribe();
    };
  }, [loadKpis, refresh, refreshDetail, selectedId]);

  const searchStaff = async (q = "") => {
    if (!isAdmin) return;
    try {
      const users = await userService.getAdminUsers({ pageSize: 100, keyword: q });
      setCandidates(
        users.items
          .filter((u) => u.isActive && [1, 2, "ADMIN", "CONSULTANT"].includes(u.role))
          .map((u) => ({ label: u.fullName || u.userName, value: u.id }))
      );
    } catch (e) {
      setActionMessage(errorMessage(e));
    }
  };

  const runMutation = async (operation: string, body: DisputeMutation = {}) => {
    if (!detailData?.ticket) return;
    setBusy(true);
    setActionMessage("");
    try {
      await disputeService.mutate(detailData.ticket.id, operation, {
        ...body,
        expectedVersion: detailData.ticket.version,
      });
      await Promise.all([refresh(), refreshDetail(), loadKpis()]);
    } catch (e) {
      setActionMessage(errorMessage(e));
      await Promise.all([refresh(), refreshDetail()]);
    } finally {
      setBusy(false);
    }
  };

  const activeTicket = detailData?.ticket ?? ticketItems.find((t) => t.id === selectedId) ?? null;

  const queueSelectOptions = [
    { value: "UNASSIGNED", label: "Chưa phân công (UNASSIGNED)" },
    { value: "MINE", label: "Hồ sơ của tôi (MINE)" },
    { value: "OVERDUE", label: "Quá hạn SLA (OVERDUE)" },
    { value: "PRIORITY", label: "Cần ưu tiên (PRIORITY)" },
    { value: "HISTORY", label: "Tất cả hồ sơ (HISTORY)" },
    ...(isAdmin ? [
      { value: "SETTLEMENT", label: "Chờ xử lý ký quỹ" },
      { value: "HOLDS", label: "Giao dịch đang tạm giữ (HOLDS)" },
    ] : []),
  ];

  return (
    <div className={styles.page}>
      {/* 1. Viewbar đồng bộ với AdminTransferReviewTab */}
      <div className={styles.viewbar}>
        <div className={styles.viewbarLeft}>
          <Segmented
            value={view === "HOLDS" ? "list" : displayMode}
            disabled={view === "HOLDS"}
            onChange={(val) => setDisplayMode(val as "workbench" | "list")}
            options={[
              {
                value: "workbench",
                label: (
                  <>
                    <Eye size={14} /> Không gian xử lý
                  </>
                ),
              },
              {
                value: "list",
                label: (
                  <>
                    <List size={14} /> Danh sách
                  </>
                ),
              },
            ]}
          />
          <span className={styles.pendingBadge}>
            <Inbox size={13} /> {kpiCounts.UNASSIGNED} hồ sơ chưa phân công
          </span>
        </div>

        <div className={styles.viewbarRight}>
          {isAdmin && (
            <Button
              size="small"
              icon={<Download size={14} />}
              loading={exporting}
              onClick={async () => {
                setExporting(true);
                setExportError("");
                try {
                  const blob = await disputeService.exportDisputes({ keyword });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "Bao-cao-khieu-nai.xlsx";
                  link.click();
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                } catch (e) {
                  setExportError(errorMessage(e));
                } finally {
                  setExporting(false);
                }
              }}
            >
              Xuất Excel
            </Button>
          )}
          <Button
            size="small"
            icon={<RefreshCw size={14} />}
            onClick={() => {
              void refresh();
              void loadKpis();
              if (selectedId) void refreshDetail();
            }}
          >
            Làm mới
          </Button>
        </div>
      </div>

      {/* 2. KPI 4 ô đồng bộ với AdminTransferReviewTab */}
      <div className={styles.kpiGrid}>
        {QUEUE_KPI_OPTIONS.map((kpi) => {
          const isActive = view === kpi.value;
          return (
            <button
              key={kpi.value}
              type="button"
              onClick={() => {
                setView(kpi.value);
                setPage(1);
              }}
              className={`${styles.kpiCard} ${isActive ? styles.kpiCardActive : ""}`}
            >
              <div className={styles.kpiTop}>
                <span>{kpi.label}</span>
                {kpi.value === "PRIORITY" && <Flag size={13} color="#a91838" />}
              </div>
              <div className={styles.kpiBottom}>
                <span className={styles.kpiValue}>{kpiCounts[kpi.value] ?? 0}</span>
                <span className={styles.kpiSub}>{kpi.sub}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Toolbar lọc & tìm kiếm */}
      <div className={styles.toolbar}>
        <Input.Search
          aria-label="Tìm hồ sơ khiếu nại"
          placeholder="Tìm theo mã giao dịch hoặc nội dung phản ánh…"
          allowClear
          value={searchInput}
          onChange={(e) => {
            setSearchInput(e.target.value);
            if (!e.target.value) {
              setKeyword("");
              setPage(1);
            }
          }}
          onSearch={(val) => {
            setKeyword(val.trim());
            setPage(1);
          }}
        />
        <Select
          aria-label="Chọn hàng đợi khiếu nại"
          value={view}
          options={queueSelectOptions}
          onChange={(v) => {
            setView(v);
            setPage(1);
          }}
        />
        <Select
          aria-label="Sắp xếp hồ sơ khiếu nại"
          disabled={view === "HOLDS"}
          value={sortOption}
          onChange={(v) => {
            setSortOption(v);
            setPage(1);
          }}
          options={[
            { value: "priority", label: "Sắp xếp: Ưu tiên & SLA" },
            { value: "CreatedDate:Desc", label: "Mới gửi nhất" },
            { value: "CreatedDate:Asc", label: "Cũ nhất trước" },
            { value: "ReviewDueAt:Asc", label: "Sắp hết hạn SLA" },
            { value: "UpdatedAt:Desc", label: "Cập nhật gần nhất" },
            { value: "Status:Asc", label: "Theo trạng thái" },
            { value: "TradeTransactionId:Asc", label: "Mã giao dịch (A → Z)" },
          ]}
        />
        <div className={styles.toolbarHint}>
          Hiển thị <strong>{data?.items?.length ?? 0}</strong> / {data?.totalCount ?? 0} hồ sơ
        </div>
      </div>

      {exportError && <Alert role="alert" type="error" title={exportError} />}
      {error && (
        <Alert
          role="alert"
          type="error"
          title={error}
          action={<Button onClick={() => void refresh()}>Thử lại</Button>}
        />
      )}

      {/* 4. Nội dung chính: Bảng HOLDS / Danh sách / Không gian Workbench 3 cột */}
      {view === "HOLDS" ? (
        <AdminDataTable<DisputeHold>
          rowKey="id"
          loading={!data && !error}
          dataSource={data?.items as DisputeHold[]}
          columns={[
            { title: "Tạm giữ từ", dataIndex: "heldAtUtc", render: formatTime },
            {
              title: "Bước tiếp theo",
              render: (_, h) =>
                h.canResume
                  ? "Có thể tiếp tục giao dịch sau kết luận"
                  : "Cần quản trị xử lý giao dịch riêng",
            },
            {
              title: "Hồ sơ",
              width: 130,
              align: "right",
              render: (_, h) => (
                <Button size="small" onClick={() => setDrawerTicketId(h.ticketId)}>
                  Xem hồ sơ
                </Button>
              ),
            },
          ]}
          pagination={{
            current: page,
            pageSize: 20,
            total: data?.totalCount,
            onChange: setPage,
            showSizeChanger: false,
          }}
        />
      ) : displayMode === "list" ? (
        <AdminDataTable<DisputeTicketDto>
          rowKey="id"
          loading={!data && !error}
          dataSource={ticketItems}
          onRow={(d) => ({
            onClick: () => {
              setSelectedId(d.id);
              setDisplayMode("workbench");
            },
          })}
          columns={[
            {
              title: "Giao dịch",
              dataIndex: "tradeTransactionCode",
              width: 170,
              render: (code, d) => (
                <div>
                  <strong className="block font-mono text-xs text-[#001743]">
                    {code || d.tradeTransactionId.slice(0, 8)}
                  </strong>
                  <span className="text-[11px] text-slate-500">{d.complainantName}</span>
                </div>
              ),
            },
            {
              title: "Phản ánh",
              dataIndex: "reason",
              ellipsis: true,
              render: (val, d) => (
                <div>
                  <span className="text-xs font-medium text-[#001743]">{val}</span>
                  <span className="block text-[11px] text-slate-500">
                    {categoryLabelMap[d.category] || d.category}
                  </span>
                </div>
              ),
            },
            {
              title: "Trạng thái",
              dataIndex: "status",
              width: 150,
              render: (s) => <Tag className={statusTagClass(s)}>{statusLabels[s] || s}</Tag>,
            },
            {
              title: "Người xử lý",
              dataIndex: "assignedToDisplayName",
              width: 150,
              render: (v) => v || <span className="text-slate-400">Chưa phân công</span>,
            },
            {
              title: "Hạn SLA",
              width: 180,
              render: (_, d) => (
                <div className="space-y-1">
                  <span className="block text-xs">{formatTime(d.reviewDueAt)}</span>
                  <Space size={4} wrap>
                    {d.isOverdue && <Tag className={styles.rejected}>Quá hạn</Tag>}
                    {d.isPriority && <Tag color="red">Ưu tiên</Tag>}
                  </Space>
                </div>
              ),
            },
            {
              title: "Thao tác",
              width: 110,
              align: "right",
              render: (_, d) => (
                <Button
                  size="small"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(d.id);
                    setDisplayMode("workbench");
                  }}
                >
                  Xử lý
                </Button>
              ),
            },
          ]}
          locale={{ emptyText: <Empty description="Không có hồ sơ trong hàng đợi này" /> }}
          pagination={{
            current: page,
            pageSize: 20,
            total: data?.totalCount,
            onChange: setPage,
            showSizeChanger: false,
          }}
        />
      ) : (
        /* ── KHÔNG GIAN XỬ LÝ 3 CỘT ĐỒNG BỘ ADMINTRANSFERREVIEWTAB ── */
        <div className={styles.workbench}>
          {/* Cột 1: Hàng đợi hồ sơ */}
          <aside className={styles.queue}>
            <div className={styles.queueHeading}>
              Hàng đợi ({data?.totalCount ?? ticketItems.length})
            </div>
            <div className={styles.queueList}>
              {!data && !error ? (
                <div className="py-12 text-center">
                  <Spin />
                </div>
              ) : ticketItems.length === 0 ? (
                <div className="p-6">
                  <Empty description="Không có hồ sơ phù hợp" />
                </div>
              ) : (
                ticketItems.map((item) => {
                  const isSelected = item.id === selectedId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(item.id);
                        setActionMessage("");
                        setRightTab("detail");
                        setEventPage(1);
                      }}
                      className={`${styles.queueItem} ${isSelected ? styles.selected : ""}`}
                    >
                      <strong>{item.tradeTransactionCode || item.tradeTransactionId.slice(0, 8)}</strong>
                      <span className={styles.muted}>
                        {item.complainantName} · {categoryLabelMap[item.category] || item.category}
                      </span>
                      <span className="line-clamp-2 text-xs text-slate-700">{item.reason}</span>
                      <div>
                        <Tag className={statusTagClass(item.status)}>
                          {statusLabels[item.status] || item.status}
                        </Tag>
                        {item.isPriority && <Tag color="red">Ưu tiên</Tag>}
                        {item.isOverdue && <Tag className={styles.rejected}>Quá hạn</Tag>}
                      </div>
                      <span className={styles.muted}>
                        {item.assignedToDisplayName
                          ? `Phụ trách: ${item.assignedToDisplayName}`
                          : "Chưa phân công"}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            {(data?.totalCount ?? 0) > 20 && (
              <div className="border-t border-[#e4e8f2] p-2 text-center">
                <Pagination
                  size="small"
                  simple
                  current={page}
                  pageSize={20}
                  total={data?.totalCount}
                  onChange={setPage}
                />
              </div>
            )}
          </aside>

          {/* Cột 2: Trình xem bằng chứng */}
          {activeTicket ? (
            <DisputeEvidenceStage ticketId={activeTicket.id} proofs={activeTicket.proofs ?? []} />
          ) : (
            <div className={styles.viewer}>
              <div className={styles.canvas}>
                <Empty description="Chọn một hồ sơ khiếu nại bên trái để xem bằng chứng và xử lý" />
              </div>
            </div>
          )}

          {/* Cột 3: Chi tiết, Lịch sử & Thao tác */}
          <aside className={styles.context}>
            <div className={styles.contextTabs}>
              <button
                type="button"
                onClick={() => setRightTab("detail")}
                className={`${styles.contextTabBtn} ${rightTab === "detail" ? styles.contextTabActive : ""}`}
              >
                Hồ sơ &amp; Xử lý
              </button>
              <button
                type="button"
                onClick={() => setRightTab("history")}
                className={`${styles.contextTabBtn} ${rightTab === "history" ? styles.contextTabActive : ""}`}
              >
                Lịch sử ({detailData?.events.totalCount ?? 0})
              </button>
            </div>

            {!activeTicket ? (
              <div className={styles.contextBody}>
                <Empty description="Chưa chọn hồ sơ" />
              </div>
            ) : rightTab === "detail" ? (
              <>
                <div className={styles.contextBody}>
                  {(detailError || actionMessage) && (
                    <Alert
                      role="alert"
                      type="warning"
                      className="mb-3"
                      title={actionMessage || detailError}
                    />
                  )}

                  <div className={styles.contextHeading}>
                    <h3 className="m-0">
                      {activeTicket.tradeTransactionCode || activeTicket.tradeTransactionId.slice(0, 8)}
                    </h3>
                    <Tag className={statusTagClass(activeTicket.status)}>
                      {statusLabels[activeTicket.status] || activeTicket.status}
                    </Tag>
                  </div>

                  <Space wrap size={4} className="mb-3 mt-2">
                    <Tag>{categoryLabelMap[activeTicket.category] || activeTicket.category}</Tag>
                    {activeTicket.isPriority && <Tag color="red">Ưu tiên</Tag>}
                    {activeTicket.isOverdue && <Tag className={styles.rejected}>Quá hạn SLA</Tag>}
                  </Space>

                  {activeTicket.hold?.isActive && (
                    <Alert
                      type="warning"
                      className="mb-3"
                      title="Giao dịch đang tạm dừng"
                      description="Tiền ký quỹ đang được giữ lại cho tới khi xử lý xong."
                    />
                  )}

                  <dl>
                    <dt>Giao dịch liên quan</dt>
                    <dd>
                      <Link
                        href={`/trades/${activeTicket.tradeTransactionId}`}
                        className={styles.tradeLink}
                      >
                        Mở trang giao dịch <ExternalLink size={12} />
                      </Link>
                    </dd>

                    <dt>Người gửi phản ánh</dt>
                    <dd>{activeTicket.complainantName || "—"}</dd>

                    <dt>Người phụ trách</dt>
                    <dd>{activeTicket.assignedToDisplayName || "Chưa phân công"}</dd>

                    <dt>Thời điểm gửi / Hạn SLA</dt>
                    <dd>
                      {formatTime(activeTicket.createdDate)}
                      <br />
                      <span className={styles.muted}>Hạn: {formatTime(activeTicket.reviewDueAt)}</span>
                    </dd>

                    <dt>Nội dung phản ánh</dt>
                    <dd className="whitespace-pre-wrap">{activeTicket.reason}</dd>

                    {activeTicket.adminResolutionNotes && (
                      <>
                        <dt>Kết luận ({formatTime(activeTicket.resolvedAt)})</dt>
                        <dd className="whitespace-pre-wrap">{activeTicket.adminResolutionNotes}</dd>
                      </>
                    )}
                  </dl>

                  <DisputeCaseStatus ticket={activeTicket} />
                  <DisputeCaseActions key={activeTicket.id} ticket={activeTicket} admin={isAdmin}
                    onChanged={() => { void refresh(); void refreshDetail(); void loadKpis(); }} />
                  {activeTicket.capabilities.canAddEvidence && (
                    <EvidenceUpload
                      tradeId={activeTicket.tradeTransactionId}
                      disabled={busy}
                      onUploaded={async (ids) => {
                        await disputeService.attach(activeTicket.id, {
                          expectedVersion: activeTicket.version,
                          requestId: createDisputeRequestId(),
                          assetIds: ids,
                        });
                        await Promise.all([refresh(), refreshDetail()]);
                      }}
                    />
                  )}
                </div>

                {/* Thanh thao tác cố định đáy cột phải */}
                <div className={styles.actions}>
                  {activeTicket.capabilities.canClaim && (
                    <Button
                      type="primary"
                      block
                      icon={<UserCheck size={15} />}
                      loading={busy}
                      onClick={() => void runMutation("claim")}
                    >
                      Nhận xử lý (Claim)
                    </Button>
                  )}

                  {activeTicket.capabilities.canResolve && (
                    <Button
                      type="primary"
                      block
                      onClick={() => {
                        setAction("resolve");
                        setReason("");
                      }}
                    >
                      Ghi kết luận hồ sơ
                    </Button>
                  )}

                  <div className={styles.decisionButtons}>
                    {activeTicket.capabilities.canAddNote && (
                      <Button
                        size="small"
                        onClick={() => {
                          setAction("notes");
                          setReason("");
                        }}
                      >
                        Ghi chú nội bộ
                      </Button>
                    )}
                    {activeTicket.capabilities.canSetPriority && (
                      <Button
                        size="small"
                        icon={<Flag size={13} />}
                        onClick={() => {
                          setAction("priority");
                          setReason("");
                        }}
                      >
                        {activeTicket.isPriority ? "Bỏ ưu tiên" : "Ưu tiên"}
                      </Button>
                    )}
                    {activeTicket.capabilities.canReassign && (
                      <Button
                        size="small"
                        icon={<UserCog size={13} />}
                        onClick={() => {
                          setAction("reassign");
                          setReason("");
                          void searchStaff();
                        }}
                      >
                        Chuyển xử lý
                      </Button>
                    )}
                    {activeTicket.capabilities.canUnassign && (
                      <Button
                        size="small"
                        onClick={() => {
                          setAction("unassign");
                          setReason("");
                        }}
                      >
                        Bỏ phân công
                      </Button>
                    )}
                  </div>

                  {activeTicket.hold?.canResume && (
                    <Button
                      block
                      onClick={() => {
                        setAction("resume");
                        setReason("");
                      }}
                    >
                      Tiếp tục giao dịch (Gỡ tạm giữ)
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <div className={styles.contextBody}>
                {!detailData ? (
                  <div className="py-8 text-center">
                    <Spin />
                  </div>
                ) : detailData.events.items.length === 0 ? (
                  <Empty description="Chưa có lịch sử xử lý" />
                ) : (
                  <>
                    <Timeline
                      items={detailData.events.items.map((e: DisputeEvent) => ({
                        key: e.id,
                        content: (
                          <div>
                            <strong>{eventLabels[e.action] || e.action}</strong>{" "}
                            {e.isInternal && <Tag>Nội bộ</Tag>}
                            <p className="m-0 text-[11px]">
                              {formatTime(e.occurredAtUtc)}
                              {e.actorDisplayName ? ` · ${e.actorDisplayName}` : ""}
                            </p>
                            {e.reason && <p className="whitespace-pre-wrap">{e.reason}</p>}
                          </div>
                        ),
                      }))}
                    />
                    {detailData.events.totalCount > 20 && (
                      <Pagination
                        size="small"
                        current={eventPage}
                        pageSize={20}
                        total={detailData.events.totalCount}
                        onChange={setEventPage}
                        showSizeChanger={false}
                      />
                    )}
                  </>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Modal cập nhật hành động trong Workbench */}
      <Modal
        className="dispute-workspace"
        styles={{ container: { background: "var(--admin-surface, #fff)" } }}
        open={!!action}
        title={
          action === "resolve"
            ? "Ghi kết luận hồ sơ"
            : action === "resume"
              ? "Tiếp tục giao dịch"
              : "Cập nhật xử lý hồ sơ"
        }
        onCancel={() => setAction(undefined)}
        confirmLoading={busy}
        okText="Xác nhận"
        cancelText="Đóng"
        okButtonProps={{
          disabled:
            reason.trim().length < (action === "resolve" ? 10 : 1) ||
            (action === "reassign" && !assignee),
        }}
        onOk={async () => {
          if (!activeTicket) return;
          setBusy(true);
          setActionMessage("");
          try {
            if (action === "resolve") {
              await disputeService.resolveDispute(activeTicket.id, {
                expectedVersion: activeTicket.version,
                resolutionStatus: outcome,
                resolutionNotes: reason,
              });
              setDrawerTicketId(activeTicket.id);
            } else if (action === "resume" && activeTicket.hold) {
              await disputeService.resume(activeTicket.hold, reason);
            } else if (action) {
              await disputeService.mutate(activeTicket.id, action, {
                expectedVersion: activeTicket.version,
                reason,
                assigneeUserId: assignee,
                isPriority: !activeTicket.isPriority,
                requestId: crypto.randomUUID(),
              });
            }
            setAction(undefined);
            setReason("");
            await Promise.all([refresh(), refreshDetail(), loadKpis()]);
          } catch (e) {
            setActionMessage(errorMessage(e));
            await Promise.all([refresh(), refreshDetail()]);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Form layout="vertical">
          {action === "resolve" && (
            <Form.Item label="Kết quả">
              <Select
                value={outcome}
                onChange={setOutcome}
                options={["RESOLVED_FAVOR_BUYER", "RESOLVED_FAVOR_SELLER", "REJECTED"].map(
                  (value) => ({ value, label: statusLabels[value] })
                )}
              />
            </Form.Item>
          )}
          {action === "reassign" && (
            <Form.Item label="Nhân viên tiếp nhận">
              <Select
                showSearch
                filterOption={false}
                onSearch={(v) => void searchStaff(v)}
                options={candidates}
                value={assignee}
                onChange={setAssignee}
              />
            </Form.Item>
          )}
          <Form.Item
            label={
              action === "resolve"
                ? "Kết luận công khai cho hai bên"
                : action === "notes"
                  ? "Ghi chú chỉ nhân viên thấy"
                  : "Lý do"
            }
          >
            <Input.TextArea
              value={reason}
              rows={5}
              maxLength={action === "notes" || action === "resolve" ? 2000 : 500}
              showCount
              onChange={(e) => setReason(e.target.value)}
            />
          </Form.Item>
          {actionMessage && <Alert role="alert" type="warning" title={actionMessage} />}
        </Form>
      </Modal>

      {/* Drawer xem nhanh khi mở từ tab HOLDS */}
      <RightDrawer
        open={!!drawerTicketId}
        size="xl"
        onClose={() => {
          setDrawerTicketId(undefined);
          void refresh();
        }}
        title="Xử lý phản ánh & khiếu nại"
      >
        <DrawerBody>
          {drawerTicketId && (
            <DisputeDetails
              key={drawerTicketId}
              id={drawerTicketId}
              staff
              onMutated={() => {
                void refresh();
                void loadKpis();
              }}
            />
          )}
        </DrawerBody>
      </RightDrawer>
    </div>
  );
}
