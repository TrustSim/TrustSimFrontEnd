import { apiClient, apiFetch } from "./apiClient";
import type {
  DisputeTicketDto,
  CreateDisputeRequest,
  ResolveDisputeRequest,
  DisputeFilter,
  DisputeSettlement,
  DisputeSettlementPreview,
} from "@/types/dispute";
import type { PagedResult } from "@/types/common";
import { withQuery } from "./queryParams";
import type { DisputeEligibility, DisputeEvent, DisputeHold, DisputeMutation } from "@/types/dispute";
import type { ApiResponse } from "@/types/auth";

export function createDisputeRequestId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  // Keep the structured 409 response available to the caller (apiFetch strips data on errors).
  const res = await apiClient.request<ApiResponse<T>>({ url: `/api/Disputes${path}`, method: body === undefined ? "GET" : "POST", data: body });
  if (!res.data.success || res.data.data === undefined) throw new Error(res.data.message || "Không thể xử lý hồ sơ.");
  return res.data.data;
}

export const disputeService = {
  eligibility: (tradeId: string) => request<DisputeEligibility>(`/eligibility?tradeId=${encodeURIComponent(tradeId)}`),
  queue: (
    view: string,
    pageIndex = 1,
    keyword = "",
    sortBy?: string | number,
    sortOrder?: "Asc" | "Desc"
  ) =>
    request<PagedResult<DisputeTicketDto>>(
      withQuery("/admin/reviews", {
        view,
        pageIndex,
        pageSize: 20,
        keyword: keyword || undefined,
        sortBy: sortBy ?? undefined,
        sortOrder: sortBy !== undefined ? sortOrder : undefined,
      })
    ),
  detail: (id: string, staff = false) => request<DisputeTicketDto>(`${staff ? "/admin/reviews" : ""}/${id}`),
  activeHold: (tradeId: string) => request<{ ticketId: string | null }>(`/admin/trades/${tradeId}/active-hold`),
  settlementPreview: (id: string) => request<DisputeSettlementPreview>(`/admin/reviews/${id}/settlement`),
  settle: (id: string, body: {
    expectedVersion: number; expectedHoldVersion: number; requestId: string;
    action: DisputeSettlement["action"]; reason: string;
    transferCompletedConfirmed: boolean; transferNotCompletedConfirmed: boolean;
  }) => request<DisputeTicketDto>(`/admin/reviews/${id}/settlement`, body),
  events: (id: string, staff = false, pageIndex = 1) => request<PagedResult<DisputeEvent>>(`${staff ? "/admin/reviews" : ""}/${id}/events?pageIndex=${pageIndex}&pageSize=20`),
  mutate: (id: string, action: string, body: DisputeMutation) => request<DisputeTicketDto>(`/admin/reviews/${id}/${action}`, body),
  open: (id: string, openRequestId: string) => request<DisputeTicketDto>(`/admin/reviews/${id}/open`, { openRequestId }),
  attach: (id: string, body: DisputeMutation) => request<DisputeTicketDto>(`/${id}/proofs`, body),
  holds: (pageIndex = 1) => request<PagedResult<DisputeHold>>(`/admin/holds?pageIndex=${pageIndex}&pageSize=20`),
  resume: (hold: DisputeHold, reason: string) => request<DisputeHold>(`/admin/holds/${hold.id}/resume`, { expectedVersion: hold.version, reason }),
  async upload(tradeId: string, file: File): Promise<string> {
    const form = new FormData(); form.append("tradeId", tradeId); form.append("file", file);
    return (await request<{ assetId: string }>("/evidence-uploads", form)).assetId;
  },
  async evidence(id: string, assetId: string): Promise<Blob> {
    return (await apiClient.get<Blob>(`/api/Disputes/${id}/proofs/${assetId}/content`, { responseType: "blob" })).data;
  },
  /** Lấy danh sách khiếu nại tranh chấp (có phân trang và lọc theo trạng thái) */
  async getDisputes(filter: DisputeFilter = {}): Promise<PagedResult<DisputeTicketDto>> {
    const res = await apiFetch<PagedResult<DisputeTicketDto>>(
      withQuery("/Disputes", {
        ...filter,
        status: filter.status === "all" ? undefined : filter.status,
        pageIndex: filter.pageIndex ?? 1,
        pageSize: filter.pageSize ?? 10,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải danh sách khiếu nại.");
  },

  /** Lấy chi tiết một khiếu nại tranh chấp theo ID */
  async getDisputeById(id: string): Promise<DisputeTicketDto> {
    const res = await apiFetch<DisputeTicketDto>(`/Disputes/${id}`);
    if (res.data) return res.data;
    throw new Error(res.message || "Không tìm thấy thông tin khiếu nại.");
  },

  /** Tạo yêu cầu khiếu nại / mở tranh chấp giao dịch */
  async createDispute(data: CreateDisputeRequest): Promise<DisputeTicketDto> {
    return request<DisputeTicketDto>("", { ...data, category: data.category ?? "OTHER", createRequestId: data.createRequestId ?? createDisputeRequestId() });
  },

  /** [Admin] Phán quyết và giải quyết khiếu nại tranh chấp */
  async resolveDispute(id: string, data: ResolveDisputeRequest): Promise<boolean> {
    return request<boolean>(`/${id}/resolve`, data);
  },

  /** [Admin] Xuất báo cáo khiếu nại và tranh chấp ra file Excel (.xlsx) */
  async exportDisputes(filter: DisputeFilter = {}): Promise<Blob> {
    const { pageIndex: _pageIndex, pageSize: _pageSize, ...exportFilter } = filter;
    const query = new URLSearchParams(Object.entries(exportFilter).filter(([, value]) => value !== undefined && value !== null && value !== "" && value !== "all").map(([key, value]) => [key, String(value)])).toString();
    const response = await apiClient.get<Blob>(
      `/api/Disputes/export${query ? `?${query}` : ""}`,
      { responseType: "blob" }
    );
    return response.data;
  },
};
