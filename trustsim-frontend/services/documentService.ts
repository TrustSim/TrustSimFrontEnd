import { apiFetch } from "./apiClient";
import { withQuery } from "./queryParams";
import type { PagedResult } from "@/types/common";
import type { DocumentQueryFilter } from "@/types/api-filters";

// --- Enums ---

export type DocumentTypeEnum =
  | "MARKET_RESEARCH"
  | "FENG_SHUI_RULE"
  | "PRICING_GUIDELINE"
  | "GENERAL";

export type DocumentStatusEnum =
  | "PENDING"
  | "CRAWLING"
  | "PROCESSING"
  | "INDEXED"
  | "FAILED";

// --- DTOs (mirror backend DocumentsController) ---

export interface DocumentDto {
  id: string;
  documentName: string;
  linkUrl: string;
  documentType: DocumentTypeEnum | string;
  status: DocumentStatusEnum | string;
  totalChunks: number;
  totalTokens: number;
  crawledAt?: string | null;
  errorMessage?: string | null;
  isActive: boolean;
  createdDate: string;
  createdBy?: string | null;
  updatedDate?: string;
  updatedBy?: string | null;
}

export interface CreateDocumentPayload {
  documentName: string;
  linkUrl: string;
  documentType?: DocumentTypeEnum;
}

export interface UpdateDocumentPayload {
  id?: string;
  documentName: string;
  documentType?: DocumentTypeEnum;
  isActive?: boolean;
}

export interface IngestDocumentResponseDto {
  documentId: string;
  documentName: string;
  linkUrl: string;
  documentType: DocumentTypeEnum | string;
  status: DocumentStatusEnum | string;
  totalChunks: number;
  totalTokens: number;
  crawledAt?: string | null;
  errorMessage?: string | null;
}

export interface IngestDocumentPayload {
  documentName: string;
  linkUrl: string;
  documentType: DocumentTypeEnum | string;
}

export interface PdfFontAuditResultDto {
  isCrossDeviceSafe: boolean;
  totalPages: number;
  totalFonts: number;
  embeddedFontsCount: number;
  unembeddedFonts: string[];
  missingUnicodeMapFonts: string[];
  legacyNonUnicodeFonts: string[];
  hasReplacementCharacters: boolean;
  warnings: string[];
  errors: string[];
}

// --- API Calls ---

/**
 * Lấy danh sách tài liệu / quy chế sàn / chính sách.
 * Với caller không phải Admin, backend tự động lọc chỉ trả về tài liệu isActive = true & status = INDEXED.
 */
export async function getDocuments(filter: DocumentQueryFilter = {}): Promise<PagedResult<DocumentDto>> {
  const pageIndex = filter.pageIndex ?? 1;
  const pageSize = filter.pageSize ?? 20;
  const res = await apiFetch<PagedResult<DocumentDto>>(withQuery("/Documents", {
    ...filter,
    pageIndex,
    pageSize,
  }));
  return res.data ?? {
    items: [],
    pageIndex,
    pageSize,
    totalCount: 0,
    totalPages: 0,
    hasPreviousPage: false,
    hasNextPage: false,
  };
}

/**
 * [Admin] Lấy chi tiết tài liệu theo ID
 */
export async function getDocumentById(id: string): Promise<DocumentDto> {
  const res = await apiFetch<DocumentDto>(`/Documents/${id}`);
  if (!res.data) {
    throw new Error(res.message || "Không tìm thấy thông tin tài liệu.");
  }
  return res.data;
}

/**
 * [Admin] Tạo văn bản điều khoản / chính sách mới (Status = PENDING)
 */
export async function createDocument(payload: CreateDocumentPayload): Promise<DocumentDto> {
  const res = await apiFetch<DocumentDto>("/Documents", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!res.data) {
    throw new Error(res.message || "Tạo văn bản điều khoản thất bại.");
  }
  return res.data;
}

/**
 * [Admin] Cập nhật tên, phân loại hoặc trạng thái kích hoạt tài liệu (linkUrl là bất biến).
 */
export async function updateDocument(
  id: string,
  payload: UpdateDocumentPayload
): Promise<DocumentDto> {
  const res = await apiFetch<DocumentDto>(`/Documents/${id}`, {
    method: "PUT",
    body: JSON.stringify({ ...payload, id }),
  });
  if (!res.data) {
    throw new Error(res.message || "Cập nhật văn bản điều khoản thất bại.");
  }
  return res.data;
}

/**
 * [Admin] Xóa cứng tài liệu / chính sách cùng toàn bộ vector chunks RAG liên quan.
 */
export async function deleteDocument(id: string): Promise<boolean> {
  const res = await apiFetch<boolean>(`/Documents/${id}`, {
    method: "DELETE",
  });
  return res.data ?? res.success ?? false;
}

// --- AI Documents (RAG Ingestion Pipeline) ---

/**
 * [Admin] Nạp tài liệu từ URL công khai để chạy RAG Ingestion Pipeline
 */
export async function ingestDocumentFromUrl(
  payload: IngestDocumentPayload
): Promise<IngestDocumentResponseDto> {
  const res = await apiFetch<IngestDocumentResponseDto>("/Documents/ai/ingest", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!res.data) {
    throw new Error(res.message || "Yêu cầu nạp tài liệu từ URL thất bại.");
  }
  return res.data;
}

/**
 * [Admin] Tải lên trực tiếp tệp tài liệu (PDF, DOCX, TXT, MD, HTML, HTM, CSV; tối đa 50MB) để chạy RAG Ingestion Pipeline
 */
export async function uploadDocumentFile(
  formData: FormData
): Promise<IngestDocumentResponseDto> {
  const res = await apiFetch<IngestDocumentResponseDto>("/Documents/ai/upload", {
    method: "POST",
    body: formData,
  });
  if (!res.data) {
    throw new Error(res.message || "Tải lên tệp tài liệu thất bại.");
  }
  return res.data;
}

/**
 * [Admin] Nạp lại (Re-ingest) tài liệu URL đã tồn tại (không hỗ trợ tài liệu uploaded://).
 */
export async function reingestDocument(id: string): Promise<IngestDocumentResponseDto> {
  const res = await apiFetch<IngestDocumentResponseDto>(`/Documents/ai/${id}/reingest`, {
    method: "POST",
  });
  if (!res.data) {
    throw new Error(res.message || "Yêu cầu nạp lại tài liệu thất bại.");
  }
  return res.data;
}

/**
 * [Admin] Kiểm tra tiến độ xử lý và số lượng vector chunks đã tạo của tài liệu
 */
export async function getDocumentIngestStatus(
  id: string
): Promise<IngestDocumentResponseDto> {
  const res = await apiFetch<IngestDocumentResponseDto>(`/Documents/ai/${id}/status`);
  if (!res.data) {
    throw new Error(res.message || "Không thể lấy trạng thái xử lý tài liệu.");
  }
  return res.data;
}

/**
 * Kiểm định tính tương thích Font chữ đa thiết bị (Embedded Fonts & Unicode CMap) của tệp PDF tải lên.
 */
export async function verifyPdfFonts(file: File): Promise<PdfFontAuditResultDto> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await apiFetch<PdfFontAuditResultDto>("/Documents/pdf/verify-fonts", {
    method: "POST",
    body: formData,
  });
  if (!res.data) {
    throw new Error(res.message || "Không thể kiểm định font tệp PDF.");
  }
  return res.data;
}
