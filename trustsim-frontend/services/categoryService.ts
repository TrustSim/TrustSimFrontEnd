import apiClient, { apiFetch } from "./apiClient";

export type SimCategoryMatchScope =
  | "ANY_BLOCK"
  | "TAIL_BLOCK"
  | "FORMATTED_CADENCE"
  | "FULL_NUMBER"
  | "FALLBACK_DEFAULT";

export const SIM_CATEGORY_MATCH_SCOPE_OPTIONS: Array<{
  value: SimCategoryMatchScope;
  label: string;
  description: string;
}> = [
  {
    value: "ANY_BLOCK",
    label: "Bất kỳ cụm số nào (ANY_BLOCK)",
    description: "Khớp trọn trên bất kỳ cụm con nào được tách theo nhịp (VD: Tứ quý, Tam hoa).",
  },
  {
    value: "TAIL_BLOCK",
    label: "Cụm đuôi số (TAIL_BLOCK)",
    description: "Chỉ khớp trên cụm cuối cùng của nhịp số (VD: Năm sinh, đuôi 68/79).",
  },
  {
    value: "FORMATTED_CADENCE",
    label: "Chuỗi đã tách nhịp dấu chấm (FORMATTED_CADENCE)",
    description: "Khớp trên chuỗi đã định dạng dấu chấm theo nhịp (VD: 09.86.86.86.86).",
  },
  {
    value: "FULL_NUMBER",
    label: "Toàn bộ 10 chữ số gốc (FULL_NUMBER)",
    description: "Khớp trên toàn bộ 10 chữ số gốc không phụ thuộc nhịp (VD: Không thất bát).",
  },
  {
    value: "FALLBACK_DEFAULT",
    label: "Mặc định dự phòng (FALLBACK_DEFAULT)",
    description: "Danh mục mặc định (VD: SIM_THUONG) chỉ gán khi không khớp danh mục nào khác.",
  },
];

const SCOPE_BY_INDEX: SimCategoryMatchScope[] = [
  "ANY_BLOCK",
  "TAIL_BLOCK",
  "FORMATTED_CADENCE",
  "FULL_NUMBER",
  "FALLBACK_DEFAULT",
];

export function normalizeCategoryMatchScope(
  raw?: SimCategoryMatchScope | number | string | null
): SimCategoryMatchScope {
  if (typeof raw === "number" && raw >= 0 && raw < SCOPE_BY_INDEX.length) {
    return SCOPE_BY_INDEX[raw];
  }
  if (typeof raw === "string") {
    const upper = raw.trim().toUpperCase();
    if (SCOPE_BY_INDEX.includes(upper as SimCategoryMatchScope)) {
      return upper as SimCategoryMatchScope;
    }
    const asNumber = Number(upper);
    if (Number.isInteger(asNumber) && asNumber >= 0 && asNumber < SCOPE_BY_INDEX.length) {
      return SCOPE_BY_INDEX[asNumber];
    }
  }
  return "ANY_BLOCK";
}

export function getMatchScopeLabel(scope?: SimCategoryMatchScope | number | string | null): string {
  const normalized = normalizeCategoryMatchScope(scope);
  return (
    SIM_CATEGORY_MATCH_SCOPE_OPTIONS.find((item) => item.value === normalized)?.label ?? normalized
  );
}

// --- DTOs (mirror backend) ---
export interface SimCategoryDto {
  id: string;
  categoryCode: string;
  categoryName: string;
  description: string;
  valuationMultiplier: number;
  patternRegex?: string | null;
  matchScope?: SimCategoryMatchScope | number;
  isActive?: boolean;
}

export interface CreateCategoryPayload {
  categoryCode: string;
  categoryName: string;
  description?: string;
  valuationMultiplier?: number;
  patternRegex?: string | null;
  matchScope?: SimCategoryMatchScope;
}

export interface UpdateCategoryPayload extends CreateCategoryPayload {
  id: string;
}

export interface CategoryImportResult {
  totalRows: number;
  successCount: number;
  failedCount: number;
  errors?: Array<{ rowNumber?: number; field?: string; message?: string } | string>;
}

function normalizeCategoryDto(item: SimCategoryDto): SimCategoryDto {
  return {
    ...item,
    patternRegex: item.patternRegex ?? null,
    matchScope: normalizeCategoryMatchScope(item.matchScope),
  };
}

// --- API calls ---
export async function getCategories(): Promise<SimCategoryDto[]> {
  const res = await apiFetch<SimCategoryDto[]>("/Categories");
  return (res.data ?? []).map(normalizeCategoryDto);
}

export async function createCategory(payload: CreateCategoryPayload): Promise<SimCategoryDto> {
  const res = await apiFetch<SimCategoryDto>("/Categories", {
    method: "POST",
    body: JSON.stringify({
      ...payload,
      patternRegex: payload.patternRegex?.trim() ? payload.patternRegex.trim() : null,
      matchScope: normalizeCategoryMatchScope(payload.matchScope),
    }),
  });
  if (!res.data) throw new Error(res.message || "Tạo thể loại thất bại.");
  return normalizeCategoryDto(res.data);
}

export async function updateCategory(
  id: string,
  payload: CreateCategoryPayload
): Promise<SimCategoryDto> {
  const res = await apiFetch<SimCategoryDto>(`/Categories/${id}`, {
    method: "PUT",
    body: JSON.stringify({
      ...payload,
      id,
      // Truyền chuỗi rỗng "" khi người dùng xóa regex để BE biết xóa về null, và giữ nguyên giá trị cũ khi không đổi
      patternRegex: payload.patternRegex !== undefined ? (payload.patternRegex ?? "").trim() : undefined,
      matchScope: payload.matchScope ? normalizeCategoryMatchScope(payload.matchScope) : undefined,
    }),
  });
  if (!res.data) throw new Error(res.message || "Cập nhật thể loại thất bại.");
  return normalizeCategoryDto(res.data);
}

export async function deleteCategory(id: string): Promise<void> {
  await apiFetch<boolean>(`/Categories/${id}`, { method: "DELETE" });
}

export async function importCategoriesFile(file: File): Promise<CategoryImportResult> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await apiFetch<CategoryImportResult>("/Categories/import", {
    method: "POST",
    body: formData,
  });
  if (!res.data) throw new Error(res.message || "Nhập danh mục từ Excel thất bại.");
  return res.data;
}

export async function downloadCategoryExcel(kind: "export" | "template"): Promise<void> {
  const endpoint = kind === "template" ? "/api/Categories/import-template" : "/api/Categories/export";
  const fileName =
    kind === "template"
      ? "SimCategory_Import_Template.xlsx"
      : `TrustSim_Categories_${new Date().toISOString().slice(0, 10)}.xlsx`;
  const response = await apiClient.get<Blob>(endpoint, { responseType: "blob" });
  const blobUrl = URL.createObjectURL(response.data);
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}
