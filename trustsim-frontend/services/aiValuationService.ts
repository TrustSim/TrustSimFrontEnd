import { ApiError, apiFetch } from "./apiClient";
import { getApiBaseUrl } from "./apiConfig";
import { ensureFreshAccessToken } from "./authSession";
import { withQuery } from "./queryParams";
import { updateSimPrice } from "./simService";
import type { PagedResult } from "@/types/common";
import type { SimValuationQueryFilter } from "@/types/api-filters";

export const ACTIVE_VALUATION_JOB_STORAGE_KEY = "trustsim_active_valuation_job";
export const VALUATION_BACKGROUND_START_EVENT = "trustsim_valuation_background_start";
export const VALUATION_OPEN_RESULT_EVENT = "trustsim_valuation_open_result";
export const VALUATION_SIM_APPLIED_EVENT = "trustsim_valuation_sim_applied";

const GUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function isValidGuid(value?: string | null): value is string {
  return typeof value === "string" && GUID_REGEX.test(value.trim());
}

export interface ValuationSimAppliedDetail {
  simNumberId?: string;
  valuationId?: string;
  phoneNumber?: string;
  price: number;
}

let foregroundValuationKey: string | null = null;

export function setForegroundValuationKey(key: string | null): void {
  foregroundValuationKey = key ? key.trim().toLowerCase() : null;
}

export function isForegroundValuationActive(jobId?: string | null, simNumberId?: string | null): boolean {
  if (!foregroundValuationKey) return false;
  if (jobId && foregroundValuationKey === `job:${jobId.trim().toLowerCase()}`) return true;
  if (simNumberId && foregroundValuationKey === `sim:${simNumberId.trim().toLowerCase()}`) return true;
  return false;
}

export const VALUATION_STEP_LABELS = [
  "Bóc tách nhịp số & tổ hợp Regex từ DB",
  "Tính giá cơ sở toán học Power-Exponential",
  "Truy vấn RAG DB & Khảo sát Internet (SearXNG)",
  "AI LLM tổng hợp & lập luận đa chiều",
  "Hoàn tất, đồng bộ & gửi thông báo",
] as const;

export interface SimValuationDto {
  jobId?: string;
  valuationId: string;
  simNumberId?: string;
  phoneNumber: string;
  formattedNumber: string;
  suggestedPrice: number;
  minPrice: number;
  maxPrice: number;
  retailPrice: number;
  p2pPrice: number;
  dealerPrice: number;
  totalPoints: number;
  prefixGroup: string;
  middleGroup: string;
  tailGroup: string;
  confidenceScore: number;
  baselinePrice: number;
  marketMultiplier: number;
  selectedRhythmValue?: string;
  detectedRhythmName: string;
  detectedRhythmCode?: string;
  detectedCategories: string[];
  valuationReasoning: string;
  fengShuiAnalysis?: string;
  alternativeRhythmsComparison?: string;
  referencedDocuments?: string[];
  externalMarketSummary?: string;
  aiModelName?: string;
  engineSource?: string;
  executionTimeMs?: number;
  appliedToSim?: boolean;
  createdDate?: string;
}

export interface SimValuationProgressEvent {
  eventType: "job" | "stage" | "completed" | "error" | string;
  jobId: string;
  stage: string;
  step: number;
  totalSteps: number;
  message: string;
  timestampUtc?: string;
  partialData?: unknown;
  result?: SimValuationDto | null;
  errorMessage?: string | null;
}

export interface SimValuationJobStatusDto {
  jobId: string;
  simNumberId?: string | null;
  phoneNumber?: string | null;
  status: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | string;
  currentStep: number;
  totalSteps: number;
  currentStage: string;
  statusMessage: string;
  createdAtUtc?: string;
  completedAtUtc?: string | null;
  result?: SimValuationDto | null;
  errorMessage?: string | null;
}

export interface StartAsyncValuationResponseDto {
  jobId: string;
  status: string;
  streamUrl: string;
  resultUrl: string;
}

export interface ActiveBackgroundValuationJob {
  jobId: string;
  phoneNumber: string;
  simNumberId?: string;
  currentStep?: number;
  totalSteps?: number;
  statusMessage?: string;
  startedAt: number;
}

export interface OpenValuationResultPayload {
  jobId: string;
  phoneNumber?: string;
  simNumberId?: string;
  result?: SimValuationDto | null;
}

export function getActiveBackgroundValuationJob(): ActiveBackgroundValuationJob | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(ACTIVE_VALUATION_JOB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveBackgroundValuationJob>;
    if (!parsed?.jobId) return null;
    // Bỏ qua job quá 2 giờ (khớp TTL cache Backend)
    if (parsed.startedAt && Date.now() - parsed.startedAt > 2 * 60 * 60 * 1000) {
      localStorage.removeItem(ACTIVE_VALUATION_JOB_STORAGE_KEY);
      return null;
    }
    return {
      jobId: parsed.jobId,
      phoneNumber: parsed.phoneNumber || "",
      simNumberId: parsed.simNumberId,
      currentStep: parsed.currentStep ?? 1,
      totalSteps: parsed.totalSteps ?? 5,
      statusMessage: parsed.statusMessage,
      startedAt: parsed.startedAt || Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveActiveBackgroundValuationJob(job: ActiveBackgroundValuationJob): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ACTIVE_VALUATION_JOB_STORAGE_KEY, JSON.stringify(job));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearActiveBackgroundValuationJob(jobId?: string): void {
  if (typeof window === "undefined") return;
  try {
    if (jobId) {
      const current = getActiveBackgroundValuationJob();
      if (current && current.jobId.toLowerCase() !== jobId.toLowerCase()) {
        return;
      }
    }
    localStorage.removeItem(ACTIVE_VALUATION_JOB_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function dispatchBackgroundValuationStart(job: ActiveBackgroundValuationJob): void {
  saveActiveBackgroundValuationJob(job);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(VALUATION_BACKGROUND_START_EVENT, { detail: job }));
  }
}

export function dispatchOpenValuationResult(payload: OpenValuationResultPayload): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(VALUATION_OPEN_RESULT_EVENT, { detail: payload }));
  }
}

const isGuid = (id?: string | null) =>
  Boolean(id && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(id));

function buildValuationRequestBody(params: { simNumberId?: string; phoneNumber?: string }) {
  const body: { simNumberId?: string; phoneNumber?: string } = {};
  if (params.phoneNumber) {
    body.phoneNumber = params.phoneNumber.replace(/\D/g, "");
  }
  if (isGuid(params.simNumberId)) {
    body.simNumberId = params.simNumberId;
  }
  return body;
}

function mapValuationAuthError(err: unknown, fallback: string): Error {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return new ApiError(
        err.message || "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.",
        401,
        err.errors,
        err.data
      );
    }
    if (err.status === 403) {
      return new ApiError(
        err.message || "Bạn không có quyền truy cập hoặc áp dụng định giá cho số SIM này.",
        403,
        err.errors,
        err.data
      );
    }
    if (err.status === 404) {
      return new ApiError(
        err.message || "Yêu cầu định giá không tồn tại hoặc đã hết hạn lưu trữ (TTL 2 giờ).",
        404,
        err.errors,
        err.data
      );
    }
    return err;
  }
  return err instanceof Error ? err : new Error(fallback);
}

async function parseFetchError(response: Response): Promise<ApiError> {
  const body = await response.json().catch(() => null);
  const msg =
    body?.message ||
    (response.status === 401
      ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
      : response.status === 403
        ? "Bạn không có quyền theo dõi phiên định giá của tài khoản khác."
        : response.status === 404
          ? "Phiên định giá không tồn tại hoặc đã hết hạn lưu trữ (TTL 2 giờ)."
          : `Không thể kết nối luồng định giá (${response.status}).`);
  return new ApiError(msg, response.status, body?.errors, body?.data);
}

async function consumeSseResponse(
  response: Response,
  handlers: {
    onJobStarted?: (jobId: string) => void;
    onEvent?: (event: SimValuationProgressEvent) => void;
  }
): Promise<SimValuationDto | null> {
  if (!response.body) {
    throw new Error("Trình duyệt không hỗ trợ đọc luồng SSE.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let seenJobId = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() || "";

      for (const block of blocks) {
        if (!block.trim()) continue;
        let eventName = "stage";
        const dataLines: string[] = [];
        for (const rawLine of block.split("\n")) {
          const line = rawLine.replace(/\r$/, "");
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;

        let payload: SimValuationProgressEvent;
        try {
          payload = JSON.parse(dataLines.join("\n")) as SimValuationProgressEvent;
        } catch {
          continue;
        }

        const normalizedEvent: SimValuationProgressEvent = {
          ...payload,
          eventType: payload.eventType || eventName,
          totalSteps: payload.totalSteps || 5,
        };

        if (normalizedEvent.jobId && normalizedEvent.jobId !== seenJobId) {
          seenJobId = normalizedEvent.jobId;
          handlers.onJobStarted?.(seenJobId);
        }

        handlers.onEvent?.(normalizedEvent);

        if ((eventName === "completed" || normalizedEvent.eventType === "completed") && normalizedEvent.result) {
          return normalizedEvent.result;
        }

        if (eventName === "error" || normalizedEvent.eventType === "error") {
          throw new Error(
            normalizedEvent.errorMessage || normalizedEvent.message || "Định giá SIM thất bại."
          );
        }
      }
    }
    return null;
  } finally {
    reader.releaseLock();
  }
}

export const aiValuationService = {
  /**
   * Thẩm định & định giá SIM đồng bộ (tương thích ngược)
   */
  async estimatePrice(params: { simNumberId?: string; phoneNumber?: string }): Promise<SimValuationDto> {
    const body = buildValuationRequestBody(params);
    try {
      const res = await apiFetch<SimValuationDto>("/ai/valuation/estimate", {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (!res.data) throw new Error(res.message || "Không thể định giá SIM lúc này.");
      return res.data;
    } catch (err) {
      throw mapValuationAuthError(err, "Không thể định giá SIM lúc này.");
    }
  },

  /**
   * Thẩm định SIM theo luồng SSE 5 bước thời gian thực.
   * Nếu client abort giữa chừng (đóng modal / chuyển tab), tác vụ vẫn chạy tiếp trên server.
   */
  async streamEstimatePrice(
    params: { simNumberId?: string; phoneNumber?: string },
    handlers: {
      onJobStarted?: (jobId: string) => void;
      onEvent?: (event: SimValuationProgressEvent) => void;
    },
    signal?: AbortSignal
  ): Promise<SimValuationDto | null> {
    const token = await ensureFreshAccessToken(60).catch(() => null);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const base = getApiBaseUrl().replace(/\/+$/, "");
    const response = await fetch(`${base}/api/ai/valuation/estimate/stream`, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify(buildValuationRequestBody(params)),
      signal,
    });

    if (!response.ok) {
      throw await parseFetchError(response);
    }

    return consumeSseResponse(response, handlers);
  },

  /**
   * Kết nối lại luồng SSE 5 bước cho một jobId đang chạy nền
   */
  async streamExistingJob(
    jobId: string,
    handlers: {
      onJobStarted?: (jobId: string) => void;
      onEvent?: (event: SimValuationProgressEvent) => void;
    },
    signal?: AbortSignal
  ): Promise<SimValuationDto | null> {
    const response = await this.openValuationJobStream(jobId, signal);
    return consumeSseResponse(response, handlers);
  },

  /**
   * Áp dụng kết quả định giá AI vào giá niêm yết số SIM (Chủ sở hữu SIM hoặc Admin)
   */
  async applyValuationPrice(valuationId: string): Promise<boolean> {
    try {
      const res = await apiFetch<boolean>(`/ai/valuation/apply/${encodeURIComponent(valuationId)}`, {
        method: "POST",
      });
      if (res.success === false) {
        throw new Error(res.message || "Không thể áp dụng giá định giá AI.");
      }
      return res.data ?? true;
    } catch (err) {
      throw mapValuationAuthError(err, "Không thể áp dụng giá định giá AI.");
    }
  },

  /**
   * Helper hợp nhất để áp dụng giá định giá AI vào SIM:
   * - Yêu cầu suggestedPrice > 0 và ít nhất 1 GUID hợp lệ (valuationId ưu tiên, fallback simNumberId).
   * - Nếu thiếu cả hai ID hợp lệ sẽ ném lỗi rõ ràng (tuyệt đối không báo thành công giả).
   * - Chỉ phát sự kiện VALUATION_SIM_APPLIED_EVENT sau khi API xác nhận thành công.
   */
  async applySimValuationPrice(params: {
    valuationId?: string | null;
    simNumberId?: string | null;
    phoneNumber?: string;
    suggestedPrice?: number | null;
  }): Promise<{ price: number; appliedVia: "valuation" | "simPrice" }> {
    const newPrice = typeof params.suggestedPrice === "number" ? Math.round(params.suggestedPrice) : NaN;
    if (!Number.isFinite(newPrice) || newPrice <= 0) {
      throw new Error("Mức giá định giá AI không hợp lệ để áp dụng vào SIM.");
    }

    const validValuationId = isValidGuid(params.valuationId) ? params.valuationId.trim() : null;
    const validSimNumberId = isValidGuid(params.simNumberId) ? params.simNumberId.trim() : null;

    if (!validValuationId && !validSimNumberId) {
      throw new Error(
        "Thiếu mã định giá hoặc mã SIM hợp lệ từ hệ thống. Vui lòng thẩm định lại trước khi áp dụng giá."
      );
    }

    let appliedVia: "valuation" | "simPrice";
    if (validValuationId) {
      await this.applyValuationPrice(validValuationId);
      appliedVia = "valuation";
    } else {
      await updateSimPrice(validSimNumberId!, newPrice);
      appliedVia = "simPrice";
    }

    if (typeof window !== "undefined") {
      const detail: ValuationSimAppliedDetail = {
        simNumberId: validSimNumberId || undefined,
        valuationId: validValuationId || undefined,
        phoneNumber: params.phoneNumber,
        price: newPrice,
      };
      window.dispatchEvent(new CustomEvent<ValuationSimAppliedDetail>(VALUATION_SIM_APPLIED_EVENT, { detail }));
    }

    return { price: newPrice, appliedVia };
  },

  /**
   * Khởi tạo tác vụ định giá SIM chạy nền (202 Accepted)
   */
  async estimateAsync(params: { simNumberId?: string; phoneNumber?: string }): Promise<StartAsyncValuationResponseDto> {
    try {
      const res = await apiFetch<StartAsyncValuationResponseDto>("/ai/valuation/estimate/async", {
        method: "POST",
        body: JSON.stringify(buildValuationRequestBody(params)),
      });
      if (!res.data) throw new Error(res.message || "Không thể khởi tạo phiên định giá.");
      return res.data;
    } catch (err) {
      throw mapValuationAuthError(err, "Không thể khởi tạo phiên định giá.");
    }
  },

  /**
   * Tra cứu trạng thái & kết quả job định giá (chỉ chủ job hoặc Admin: 401/403/404)
   */
  async getValuationJob(jobId: string): Promise<SimValuationJobStatusDto> {
    try {
      const res = await apiFetch<SimValuationJobStatusDto>(`/ai/valuation/jobs/${encodeURIComponent(jobId)}`);
      if (!res.data) throw new Error(res.message || "Không tìm thấy phiên định giá.");
      return res.data;
    } catch (err) {
      throw mapValuationAuthError(err, "Không tìm thấy phiên định giá.");
    }
  },

  /**
   * Mở luồng SSE cho job định giá SIM với xác thực Bearer token + credentials: "include"
   */
  async openValuationJobStream(jobId: string, signal?: AbortSignal): Promise<Response> {
    const token = await ensureFreshAccessToken(60).catch(() => null);
    const headers: Record<string, string> = { Accept: "text/event-stream" };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const base = getApiBaseUrl().replace(/\/+$/, "");
    const response = await fetch(`${base}/api/ai/valuation/jobs/${encodeURIComponent(jobId)}/stream`, {
      method: "GET",
      headers,
      credentials: "include",
      signal,
    });
    if (!response.ok) {
      throw await parseFetchError(response);
    }
    return response;
  },

  async getHistory(simId: string, filter: SimValuationQueryFilter = {}): Promise<PagedResult<SimValuationDto>> {
    const pageIndex = filter.pageIndex ?? 1;
    const pageSize = filter.pageSize ?? 10;
    const res = await apiFetch<PagedResult<SimValuationDto>>(
      withQuery(`/ai/valuation/sim/${simId}/history`, {
        ...filter,
        pageIndex,
        pageSize,
      })
    );
    return (
      res.data || {
        items: [],
        pageIndex,
        pageSize,
        totalCount: 0,
        totalPages: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      }
    );
  },
};
