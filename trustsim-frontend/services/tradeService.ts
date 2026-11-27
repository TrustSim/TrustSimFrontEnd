import { apiClient, apiFetch } from "./apiClient";
import type {
  TradeTransactionDto,
  CreateTradeTransactionRequest,
  TradeFilter,
  ContractPreviewDto,
  LiquidationPreviewDto,
  SignContractResultDto,
  SimTransferDetailsDto,
  PendingTransferReviewDto,
  ReviewSimTransferProofRequest,
  VerifyContractIntegrityResponse,
} from "@/types/trade";
import type { PagedResult } from "@/types/common";
import { withQuery } from "./queryParams";

export interface SmartCaStatus {
  isEkycVerified: boolean;
  hasSmartCaCertificate: boolean;
  activeCertificate: { serialNumber: string; serviceName: string; certStatus: string } | null;
}

export interface SmartCaSignRequest {
  tranCode: string;
  deepLinkUrl: string;
  expiredInSeconds: number;
  isCompletedImmediately: boolean;
}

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
  async getSmartCaStatus(): Promise<SmartCaStatus> {
    const res = await apiFetch<SmartCaStatus>("/Users/me/smartca-status");
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể kiểm tra chứng thư SmartCA");
  },

  async initiateSmartCaSign(tradeId: string): Promise<SmartCaSignRequest> {
    const res = await apiFetch<SmartCaSignRequest>(`/Contracts/${tradeId}/smartca/sign`, {
      method: "POST", body: JSON.stringify({}),
    });
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể gửi yêu cầu ký SmartCA");
  },

  async getPendingSmartCaSign(tradeId: string): Promise<SmartCaSignRequest | null> {
    const res = await apiFetch<SmartCaSignRequest | null>(`/Contracts/${tradeId}/smartca/pending`);
    return res.data ?? null;
  },

  async checkSmartCaSign(tradeId: string, tranCode: string): Promise<SignContractResultDto> {
    const res = await apiFetch<SignContractResultDto>(
      `/Contracts/${tradeId}/smartca/sign/${encodeURIComponent(tranCode)}/check`, { method: "POST" }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "SmartCA chưa xác nhận chữ ký");
  },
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

  /** Gửi OTP ký hợp đồng điện tử qua Email */
  async sendSigningOtp(tradeId: string): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch<any>(`/Contracts/${tradeId}/send-otp`, { method: "POST" });
    if (res.success) return { success: true, message: res.message || "Mã OTP đã được gửi về email của bạn" };
    throw new Error(res.message || "Không thể gửi mã OTP");
  },

  /** Ký hợp đồng bằng mã OTP Email */
  async signContract(tradeId: string, otpCode: string): Promise<SignContractResultDto> {
    const res = await apiFetch<SignContractResultDto>(`/Contracts/${tradeId}/sign`, {
      method: "POST",
      body: JSON.stringify({ otpCode }),
    });
    if (res.data) return res.data;
    throw new Error(res.message || "Ký hợp đồng thất bại");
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

  async withdrawProof(proofId: string): Promise<SimTransferDetailsDto> {
    const response = await apiFetch<SimTransferDetailsDto>(`/SimTransfers/proofs/${proofId}/withdraw`, { method: 'POST' });
    if (response.success && response.data) return response.data;
    throw new Error(response.message || 'Không thể thu hồi hồ sơ.');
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
    const res = await apiFetch<SimTransferDetailsDto>(
      `/SimTransfers/admin/proofs/${encodeURIComponent(transferProofId)}/review`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể xử lý kiểm duyệt bộ bằng chứng");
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
