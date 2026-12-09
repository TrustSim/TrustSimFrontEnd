import { apiClient, apiFetch } from "./apiClient";
import type {
  TradeTransactionDto,
  CreateTradeTransactionRequest,
  TradeFilter,
  ContractPreviewDto,
  LiquidationPreviewDto,
  SimTransferDetailsDto,
  PendingTransferReviewDto,
  ReviewSimTransferProofRequest,
  VerifyContractIntegrityResponse,
  TransferProofQueueView,
  TransferProofQueueResponseDto,
  TransferProofReviewDetailDto,
  TransferProofReviewStateDto,
  TransferProofEventsResponseDto,
  ReassignTransferProofRequest,
  UnassignTransferProofRequest,
  SetTransferProofPriorityRequest,
  WithdrawTransferProofRequest,
} from "@/types/trade";
import type { PagedResult } from "@/types/common";
import { withQuery } from "./queryParams";

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getTradeFilterQuery(filter: TradeFilter) {
  return {
    status: filter.status,
    role: filter.role === "all" ? undefined : filter.role,
    buyerId: filter.buyerId,
    sellerId: filter.sellerId,
    minAmount: filter.minAmount,
    maxAmount: filter.maxAmount,
    keyword: filter.keyword,
    fromDate: filter.fromDate,
    toDate: filter.toDate,
    sortBy: filter.sortBy,
    sortOrder: filter.sortOrder,
    pageIndex: filter.pageIndex ?? 1,
    pageSize: filter.pageSize ?? 10,
  };
}

export const tradeService = {
  /** Lấy danh sách giao dịch chuyển nhượng / ký quỹ của tôi */
  async getMyTrades(filter: TradeFilter = {}): Promise<PagedResult<TradeTransactionDto>> {
    const res = await apiFetch<PagedResult<TradeTransactionDto>>(
      withQuery("/TradeTransactions", getTradeFilterQuery(filter))
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải danh sách giao dịch");
  },

  /** Xem chi tiết một giao dịch chuyển nhượng */
  async getTradeById(id: string): Promise<TradeTransactionDto> {
    const res = await apiFetch<TradeTransactionDto>(`/TradeTransactions/${id}`);
    if (res.data) return res.data;
    throw new Error(res.message || "Không tìm thấy thông tin giao dịch");
  },

  /** Xem chi tiết giao dịch bằng mã nghiệp vụ (VD: TRD-...). */
  async getTradeByCode(tradeCode: string): Promise<TradeTransactionDto> {
    const res = await apiFetch<TradeTransactionDto>(
      `/TradeTransactions/code/${encodeURIComponent(tradeCode)}`
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không tìm thấy giao dịch theo mã");
  },

  /** Chấp nhận cả UUID hoặc tradeCode để dùng trực tiếp cho route chi tiết. */
  async getTradeByIdentifier(identifier: string): Promise<TradeTransactionDto> {
    return GUID_PATTERN.test(identifier)
      ? this.getTradeById(identifier)
      : this.getTradeByCode(identifier);
  },

  /** Khởi tạo giao dịch chuyển nhượng SIM (tạo tài khoản ký quỹ bảo đảm) */
  async createTrade(data: CreateTradeTransactionRequest): Promise<TradeTransactionDto> {
    const res = await apiFetch<TradeTransactionDto>("/TradeTransactions", {
      method: "POST",
      body: JSON.stringify(data),
    });
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể khởi tạo giao dịch");
  },

  /** [Admin] Lấy danh sách tất cả giao dịch chuyển nhượng trên toàn sàn */
  async adminGetAllTrades(filter: TradeFilter = {}): Promise<PagedResult<TradeTransactionDto>> {
    const res = await apiFetch<PagedResult<TradeTransactionDto>>(
      withQuery("/TradeTransactions/admin", getTradeFilterQuery(filter))
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải danh sách giao dịch toàn sàn");
  },

  /** [Admin] Xuất toàn bộ giao dịch theo đúng bộ lọc hiện tại. */
  async adminExportTrades(filter: TradeFilter = {}): Promise<Blob> {
    const query = withQuery("", getTradeFilterQuery(filter)).replace(/^\?/, "");
    const response = await apiClient.get<Blob>(
      `/api/TradeTransactions/export${query ? `?${query}` : ""}`,
      { responseType: "blob" }
    );
    return response.data;
  },

  /** Xem trước hợp đồng điện tử */
  async getContractPreview(tradeId: string): Promise<ContractPreviewDto> {
    const res = await apiFetch<ContractPreviewDto>(`/Contracts/${tradeId}/preview`);
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải bản xem trước hợp đồng");
  },

  /** Lấy chi tiết tiến trình sang tên SIM */
  async getSimTransferDetails(tradeId: string): Promise<SimTransferDetailsDto> {
    const res = await apiFetch<SimTransferDetailsDto>(`/SimTransfers/${tradeId}`);
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải thông tin sang tên");
  },

  /** Người bán nộp biên bản / bằng chứng sang tên SIM */
  async submitProofBatch(tradeId: string, files: File[], proofType: 'SELLER_HANDOVER' | 'BUYER_RECEIPT', description: string, idempotencyKey: string, onProgress?: (percent: number) => void): Promise<SimTransferDetailsDto> {
    const form = new FormData();
    files.forEach(file => form.append('Files', file));
    form.append('ProofType', proofType);
    form.append('Description', description);
    form.append('IdempotencyKey', idempotencyKey);
    const response = await apiClient.post(`/api/SimTransfers/${tradeId}/proofs`, form, {
      onUploadProgress: event => { if (event.total) onProgress?.(Math.round(event.loaded * 100 / event.total)); },
    });
    if (response.data.success && response.data.data) return response.data.data;
    throw new Error(response.data.message || 'Không thể nộp hồ sơ.');
  },

  async withdrawProof(
    proofId: string,
    expectedVersion?: number | null,
    reason?: string | null
  ): Promise<SimTransferDetailsDto> {
    const bodyPayload: WithdrawTransferProofRequest = {};
    if (typeof expectedVersion === "number" && Number.isInteger(expectedVersion) && expectedVersion >= 1) {
      bodyPayload.expectedVersion = expectedVersion;
    }
    if (reason?.trim()) {
      bodyPayload.reason = reason.trim();
    }
    const response = await apiFetch<SimTransferDetailsDto>(
      `/SimTransfers/proofs/${encodeURIComponent(proofId)}/withdraw`,
      {
        method: "POST",
        body: JSON.stringify(bodyPayload),
      }
    );
    if (response.success && response.data) return response.data;
    throw new Error(response.message || "Không thể thu hồi hồ sơ.");
  },

  async submitTransferProof(
    tradeId: string,
    imageUrl: string,
    description?: string
  ): Promise<SimTransferDetailsDto> {
    const res = await apiFetch<SimTransferDetailsDto>(`/SimTransfers/${tradeId}/proof`, {
      method: "POST",
      body: JSON.stringify({ imageUrl, description }),
    });
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể gửi biên bản sang tên");
  },

  /** [Admin / Consultant] Lấy danh sách giao dịch có hồ sơ bằng chứng sang tên SIM chờ duyệt */
  async adminGetPendingTransferReviews(params?: {
    auctionId?: string;
    keyword?: string;
  }): Promise<PendingTransferReviewDto[]> {
    const res = await apiFetch<PendingTransferReviewDto[]>(
      withQuery("/SimTransfers/admin/pending-reviews", {
        auctionId: params?.auctionId,
        keyword: params?.keyword,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải danh sách hồ sơ chờ kiểm duyệt");
  },

  /** [Admin / Consultant] Duyệt hoặc từ chối một bộ bằng chứng chuyển nhượng SIM */
  async reviewTransferProof(
    transferProofId: string,
    payload: ReviewSimTransferProofRequest
  ): Promise<SimTransferDetailsDto> {
    const bodyPayload: ReviewSimTransferProofRequest = {
      isApproved: payload.isApproved,
      rejectionReason: payload.isApproved ? null : payload.rejectionReason?.trim() || null,
    };
    if (
      typeof payload.expectedVersion === "number" &&
      Number.isInteger(payload.expectedVersion) &&
      payload.expectedVersion >= 1
    ) {
      bodyPayload.expectedVersion = payload.expectedVersion;
    }

    const res = await apiFetch<SimTransferDetailsDto>(
      `/SimTransfers/admin/proofs/${encodeURIComponent(transferProofId)}/review`,
      {
        method: "POST",
        body: JSON.stringify(bodyPayload),
      }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể xử lý kiểm duyệt bộ bằng chứng");
  },

  /** [Admin / Consultant] Lấy hàng đợi duyệt hồ sơ phân trang theo 4 view: UNASSIGNED | MINE | OVERDUE | PRIORITY */
  async getProofReviewQueue(params?: {
    view?: TransferProofQueueView;
    pageIndex?: number;
    pageSize?: number;
    auctionId?: string;
    keyword?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  }): Promise<TransferProofQueueResponseDto> {
    const res = await apiFetch<TransferProofQueueResponseDto>(
      withQuery("/SimTransfers/admin/proof-reviews", {
        view: params?.view ?? "UNASSIGNED",
        pageIndex: params?.pageIndex ?? 1,
        pageSize: params?.pageSize ?? 20,
        auctionId: params?.auctionId,
        keyword: params?.keyword?.trim() || undefined,
        sortBy: params?.sortBy || undefined,
        sortOrder: params?.sortOrder || undefined,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải hàng đợi duyệt bằng chứng");
  },

  /** [Admin / Consultant] Xem chi tiết trạng thái khóa mềm + timeline audit của một hồ sơ */
  async getProofReviewDetail(
    proofId: string,
    eventsPageIndex = 1,
    eventsPageSize = 20
  ): Promise<TransferProofReviewDetailDto> {
    const res = await apiFetch<TransferProofReviewDetailDto>(
      withQuery(`/SimTransfers/admin/proof-reviews/${encodeURIComponent(proofId)}`, {
        eventsPageIndex,
        eventsPageSize,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải chi tiết hồ sơ duyệt");
  },

  /** [Admin / Consultant] Lấy lịch sử sự kiện kiểm toán phân trang của hồ sơ */
  async getProofReviewEvents(
    proofId: string,
    pageIndex = 1,
    pageSize = 20
  ): Promise<TransferProofEventsResponseDto> {
    const res = await apiFetch<TransferProofEventsResponseDto>(
      withQuery(`/SimTransfers/admin/proof-reviews/${encodeURIComponent(proofId)}/events`, {
        pageIndex,
        pageSize,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải lịch sử kiểm toán hồ sơ");
  },

  /** [Admin / Consultant] Ghi nhận sự kiện OPENED (chống trùng theo openRequestId) */
  async openProofReview(
    proofId: string,
    openRequestId: string
  ): Promise<TransferProofReviewDetailDto> {
    const res = await apiFetch<TransferProofReviewDetailDto>(
      `/SimTransfers/admin/proof-reviews/${encodeURIComponent(proofId)}/open`,
      {
        method: "POST",
        body: JSON.stringify({ openRequestId }),
      }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể mở hồ sơ kiểm duyệt");
  },

  /** [Admin / Consultant] Nhận duyệt (Claim) phiên đấu giá & hồ sơ PENDING */
  async claimProofReview(
    proofId: string,
    expectedVersion?: number | null
  ): Promise<TransferProofReviewStateDto> {
    const bodyPayload: { expectedVersion?: number } = {};
    if (typeof expectedVersion === "number" && Number.isInteger(expectedVersion) && expectedVersion >= 1) {
      bodyPayload.expectedVersion = expectedVersion;
    }
    const res = await apiFetch<TransferProofReviewStateDto>(
      `/SimTransfers/admin/proof-reviews/${encodeURIComponent(proofId)}/claim`,
      {
        method: "POST",
        body: JSON.stringify(bodyPayload),
      }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể nhận duyệt (Claim) hồ sơ");
  },

  /** [Admin] Chuyển toàn bộ phiên duyệt bằng chứng sang nhân viên khác */
  async reassignProofReview(
    proofId: string,
    payload: ReassignTransferProofRequest
  ): Promise<TransferProofReviewStateDto> {
    const bodyPayload: ReassignTransferProofRequest = {
      assigneeUserId: payload.assigneeUserId,
      reason: payload.reason.trim(),
      reviewDueAt: payload.reviewDueAt ?? null,
    };
    if (
      typeof payload.expectedVersion === "number" &&
      Number.isInteger(payload.expectedVersion) &&
      payload.expectedVersion >= 1
    ) {
      bodyPayload.expectedVersion = payload.expectedVersion;
    }
    const res = await apiFetch<TransferProofReviewStateDto>(
      `/SimTransfers/admin/proof-reviews/${encodeURIComponent(proofId)}/reassign`,
      {
        method: "POST",
        body: JSON.stringify(bodyPayload),
      }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể chuyển người xử lý hồ sơ");
  },

  /** [Admin] Mở khóa toàn bộ phiên về hàng đợi chung UNASSIGNED */
  async unassignProofReview(
    proofId: string,
    payload: UnassignTransferProofRequest
  ): Promise<TransferProofReviewStateDto> {
    const bodyPayload: UnassignTransferProofRequest = {
      reason: payload.reason.trim(),
    };
    if (
      typeof payload.expectedVersion === "number" &&
      Number.isInteger(payload.expectedVersion) &&
      payload.expectedVersion >= 1
    ) {
      bodyPayload.expectedVersion = payload.expectedVersion;
    }
    const res = await apiFetch<TransferProofReviewStateDto>(
      `/SimTransfers/admin/proof-reviews/${encodeURIComponent(proofId)}/unassign`,
      {
        method: "POST",
        body: JSON.stringify(bodyPayload),
      }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể mở khóa hồ sơ về hàng đợi");
  },

  /** [Admin] Bật/tắt cờ ưu tiên thủ công cho hồ sơ PENDING */
  async setProofReviewPriority(
    proofId: string,
    payload: SetTransferProofPriorityRequest
  ): Promise<TransferProofReviewStateDto> {
    const bodyPayload: SetTransferProofPriorityRequest = {
      isPriority: payload.isPriority,
      reason: payload.reason.trim(),
    };
    if (
      typeof payload.expectedVersion === "number" &&
      Number.isInteger(payload.expectedVersion) &&
      payload.expectedVersion >= 1
    ) {
      bodyPayload.expectedVersion = payload.expectedVersion;
    }
    const res = await apiFetch<TransferProofReviewStateDto>(
      `/SimTransfers/admin/proof-reviews/${encodeURIComponent(proofId)}/priority`,
      {
        method: "POST",
        body: JSON.stringify(bodyPayload),
      }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể cập nhật trạng thái ưu tiên");
  },

  /** [Bên Bán / Bên Mua / Admin / Consultant đã Claim] Tải nội dung ảnh bằng chứng qua API bảo mật (Bearer + Cookie) */
  async getProofImageBlob(transferProofId: string, imageId: string): Promise<Blob> {
    const response = await apiClient.get<Blob>(
      `/api/SimTransfers/proofs/${encodeURIComponent(transferProofId)}/images/${encodeURIComponent(imageId)}/content`,
      { responseType: "blob" }
    );
    return response.data;
  },

  /** Người mua xác nhận đã nhận SIM chính chủ, hoàn tất giải ngân tiền ký quỹ */
  async confirmTransfer(tradeId: string): Promise<SimTransferDetailsDto> {
    const res = await apiFetch<SimTransferDetailsDto>(`/SimTransfers/${tradeId}/confirm`, {
      method: "POST",
    });
    if (res.data) return res.data;
    throw new Error(res.message || "Xác nhận nhận SIM thất bại");
  },

  /** Xem trước biên bản nghiệm thu và thanh lý. */
  async getLiquidationPreview(tradeId: string): Promise<LiquidationPreviewDto> {
    const res = await apiFetch<LiquidationPreviewDto>(
      `/Contracts/${tradeId}/liquidation/preview`
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải biên bản nghiệm thu và thanh lý");
  },

  /** Tải tài liệu qua API có xác thực; axios theo redirect CDN và trả về blob. */
  async getDocumentBlob(
    tradeId: string,
    document: "winning-notice" | "contract" | "liquidation"
  ): Promise<Blob> {
    const path = `/api/trade-documents/${encodeURIComponent(tradeId)}/${document}`;
    const response = await apiClient.get(
      `${window.location.origin}${path}`,
      { responseType: "blob" }
    );
    return response.data;
  },

  /** Đối chiếu SHA-256 của PDF đã tải với bản niêm phong trong backend. */
  async verifyContractIntegrity(
    tradeId: string,
    clientSha256: string
  ): Promise<VerifyContractIntegrityResponse> {
    const res = await apiFetch<VerifyContractIntegrityResponse>(
      `/Contracts/${tradeId}/verify-integrity`,
      {
        method: "POST",
        body: JSON.stringify({ clientSha256 }),
      }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể kiểm tra tính toàn vẹn hợp đồng");
  },
};
