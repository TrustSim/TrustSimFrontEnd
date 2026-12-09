/* Hallmark · genre: modern-minimal · macrostructure: Workbench · design-system: design.md · designed-as-app */
"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Button, Input } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  Plus, Edit3, Trash2, AlertTriangle, Check,
  Loader2, RefreshCw, TrendingUp, Search, Code2, Download, Upload, FileSpreadsheet, X,
} from "lucide-react";
import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  importCategoriesFile,
  downloadCategoryExcel,
  normalizeCategoryMatchScope,
  getMatchScopeLabel,
  SIM_CATEGORY_MATCH_SCOPE_OPTIONS,
  type SimCategoryDto,
  type CreateCategoryPayload,
  type SimCategoryMatchScope,
} from "@/services/categoryService";
import {
  RightDrawer, DrawerBody, DrawerFooter, DrawerSection, FormField,
  BtnPrimary, BtnSecondary,
} from "@/components/ui/RightDrawer";
import { AdminSortButton, toggleSort, type SortDirection } from "@/components/admin/AdminPrimitives";
import { simValidators } from "@/utils/validators";
import { AdminDataTable, AdminIconButton, AdminPageHeader } from "@/components/admin/AdminDataPrimitives";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";

const MAX_REGEX_LENGTH = 500;

// --- Delete Modal ---
function DeleteModal({ name, onConfirm, onCancel, loading }: {
  name: string; onConfirm: () => void; onCancel: () => void; loading: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs px-4 animate-fade-in">
      <div className="bg-white border border-[#e4e7ec] rounded-xl shadow-xl p-5 w-full max-w-sm animate-fade-up">
        <div className="flex items-start gap-3 mb-3">
          <div className="p-2 rounded-lg bg-rose-50 text-rose-600 shrink-0">
            <AlertTriangle size={18} strokeWidth={2} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#001743]">Xác nhận xóa thể loại SIM</h3>
            <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
              Bạn có chắc chắn muốn xóa thể loại <span className="font-bold text-slate-800">&quot;{name}&quot;</span>?
              Hành động này sẽ gỡ liên kết danh mục khỏi toàn bộ SIM liên quan trong kho.
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-3.5 py-1.5 border border-[#e4e7ec] text-xs font-semibold text-[#4B5563] rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-[#E4011E] hover:bg-[#c8001a] text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
            <span>Xác nhận xóa</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Category Form inside RightDrawer ---
function CategoryForm({ initial, onSave, onClose }: {
  initial?: SimCategoryDto | null;
  onSave: (p: CreateCategoryPayload, id?: string) => Promise<void>;
  onClose: () => void;
}) {
  const isEdit = !!initial;
  const [form, setForm] = useState<CreateCategoryPayload>({
    categoryCode: initial?.categoryCode ?? "",
    categoryName: initial?.categoryName ?? "",
    description: initial?.description ?? "",
    valuationMultiplier: initial?.valuationMultiplier ?? 1.0,
    patternRegex: initial?.patternRegex ?? "",
    matchScope: normalizeCategoryMatchScope(initial?.matchScope),
  });
  const [errors, setErrors] = useState<Partial<Record<keyof CreateCategoryPayload, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof CreateCategoryPayload>(k: K, v: CreateCategoryPayload[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
    setServerError(null);
  };

  const validate = () => {
    const e: typeof errors = {};
    const res = simValidators.validateCategory(form.categoryName, form.categoryCode);
    if (!res.isValid && res.error) {
      if (res.error.includes("Tên")) {
        e.categoryName = res.error;
      } else if (res.error.includes("Mã")) {
        e.categoryCode = res.error;
      } else {
        e.categoryName = res.error;
      }
    }
    if ((form.valuationMultiplier ?? 0) <= 0) {
      e.valuationMultiplier = "Hệ số AI phải lớn hơn 0.";
    }
    const trimmedRegex = (form.patternRegex ?? "").trim();
    if (trimmedRegex.length > MAX_REGEX_LENGTH) {
      e.patternRegex = `Biểu thức PatternRegex không được vượt quá ${MAX_REGEX_LENGTH} ký tự.`;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!validate()) return;
    setSaving(true);
    setServerError(null);
    try {
      await onSave(form, initial?.id);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lưu thể loại SIM thất bại.";
      if (msg.toLowerCase().includes("regex") || msg.toLowerCase().includes("pattern")) {
        setErrors((prev) => ({ ...prev, patternRegex: msg }));
      }
      setServerError(msg);
    } finally {
      setSaving(false);
    }
  };

  const selectedScopeMeta = SIM_CATEGORY_MATCH_SCOPE_OPTIONS.find(
    (opt) => opt.value === (form.matchScope ?? "ANY_BLOCK")
  );
  const regexLen = (form.patternRegex ?? "").length;

  return (
    <form id="category-drawer-form" onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
      <DrawerBody>
        {serverError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 flex items-start gap-2"
          >
            <AlertTriangle size={15} className="text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{serverError}</span>
          </div>
        )}

        {/* Live Preview Card */}
        <div className="p-4 rounded-xl border border-indigo-100 bg-indigo-50/50 flex items-center justify-between shadow-2xs gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#001743] truncate">{form.categoryName || "Tên thể loại SIM"}</div>
            <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
              {form.categoryCode || "CODE"} · {form.matchScope || "ANY_BLOCK"}
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[10px] text-indigo-600 block font-bold">Hệ số định giá AI</span>
            <span className="text-base font-black text-indigo-700 tabular-nums">
              x{form.valuationMultiplier || 1.0} AI Score
            </span>
          </div>
        </div>

        <DrawerSection title="Thông tin định danh thể loại" subtitle="Tên hiển thị và mã kỹ thuật nhận diện thế số">
          <FormField label="Mã thể loại (Category Code)" required error={errors.categoryCode} hint="Viết hoa, không dấu, dùng gạch dưới. VD: BAT_QUY, THAN_TAI, LOC_PHAT">
            <input
              type="text"
              value={form.categoryCode}
              disabled={isEdit}
              onChange={(e) => set("categoryCode", e.target.value.toUpperCase())}
              placeholder="VD: BAT_QUY"
              className="w-full text-xs p-2.5 border border-[#e4e7ec] rounded-lg focus:border-[#001743] focus:outline-none font-mono font-bold uppercase text-[#001743] transition-colors disabled:bg-slate-50 disabled:text-slate-500"
            />
          </FormField>

          <FormField label="Tên hiển thị thể loại" required error={errors.categoryName} hint="VD: Bát quý (88888888), Lộc phát (6868), Tứ quý kép">
            <input
              type="text"
              value={form.categoryName}
              onChange={(e) => set("categoryName", e.target.value)}
              placeholder="VD: Bát quý (88888888)"
              className="w-full text-xs p-2.5 border border-[#e4e7ec] rounded-lg focus:border-[#001743] focus:outline-none font-semibold text-[#001743] transition-colors"
            />
          </FormField>
        </DrawerSection>

        <DrawerSection
          title="Quy tắc phân loại tự động (Regex & Phạm vi khớp)"
          subtitle="Biểu thức chính quy .NET và phạm vi áp dụng khi bóc tách nhịp số SIM"
        >
          <FormField
            label="Phạm vi khớp (MatchScope)"
            required
            error={errors.matchScope}
            hint={selectedScopeMeta?.description}
          >
            <select
              aria-label="Phạm vi khớp (MatchScope)"
              value={form.matchScope ?? "ANY_BLOCK"}
              onChange={(e) => set("matchScope", e.target.value as SimCategoryMatchScope)}
              className="w-full text-xs p-2.5 border border-[#e4e7ec] rounded-lg bg-white focus:border-[#001743] focus:outline-none font-semibold text-[#001743] transition-colors"
            >
              {SIM_CATEGORY_MATCH_SCOPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </FormField>

          <FormField
            label={`Biểu thức chính quy .NET (PatternRegex — tùy chọn, ${regexLen}/${MAX_REGEX_LENGTH})`}
            error={errors.patternRegex}
            hint="Để trống đối với danh mục mặc định (FALLBACK_DEFAULT) hoặc khi không dùng regex. Hỗ trợ tối đa 500 ký tự cú pháp .NET Regex."
          >
            <div className="relative">
              <Code2 size={14} className="absolute left-3 top-3 text-slate-400 pointer-events-none" />
              <input
                type="text"
                maxLength={MAX_REGEX_LENGTH + 20}
                value={form.patternRegex ?? ""}
                onChange={(e) => set("patternRegex", e.target.value)}
                placeholder="VD: ^(\d)\1{3}$ hoặc ^168$"
                className={`w-full pl-9 pr-8 py-2.5 text-xs border rounded-lg focus:outline-none font-mono text-[#001743] transition-colors ${
                  errors.patternRegex
                    ? "border-rose-400 focus:border-rose-500 bg-rose-50/30"
                    : "border-[#e4e7ec] focus:border-[#001743]"
                }`}
              />
              {form.patternRegex ? (
                <button
                  type="button"
                  onClick={() => set("patternRegex", "")}
                  title="Xóa biểu thức regex"
                  aria-label="Xóa biểu thức regex"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
          </FormField>
        </DrawerSection>

        <DrawerSection title="Mô hình định giá AI (AI Valuation Engine)" subtitle="Hệ số nhân bản định giá tự động và thanh khoản thị trường">
          <FormField label="Hệ số định giá AI (Multiplier)" required error={errors.valuationMultiplier} hint="Giá định giá AI = Hệ số x Giá sàn thị trường. Mặc định 1.0.">
            <div className="relative">
              <TrendingUp size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-600" strokeWidth={1.75} />
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={form.valuationMultiplier}
                onChange={(e) => set("valuationMultiplier", parseFloat(e.target.value) || 1.0)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-[#e4e7ec] rounded-lg focus:border-[#001743] focus:outline-none tabular-nums font-bold text-[#001743] transition-colors"
              />
            </div>
          </FormField>
        </DrawerSection>

        <DrawerSection title="Mô tả quy tắc & Phong thủy" subtitle="Đặc điểm thế số, ý nghĩa phong thủy và nhận diện">
          <FormField label="Mô tả phong thủy" hint="Giải thích quy luật chữ số và độ hiếm cho khách hàng">
            <textarea
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="VD: Dãy số tiến liên tục hoặc lặp lại chữ số đại cát, mang lại tài lộc và hanh thông…"
              rows={3}
              className="w-full p-2.5 text-xs border border-[#e4e7ec] rounded-lg focus:border-[#001743] focus:outline-none text-slate-700 resize-none leading-relaxed transition-colors"
            />
          </FormField>
        </DrawerSection>
      </DrawerBody>

      <DrawerFooter>
        <div className="flex items-center justify-end gap-2 w-full">
          <BtnSecondary type="button" onClick={onClose} disabled={saving}>
            Hủy bỏ
          </BtnSecondary>
          <BtnPrimary type="submit" disabled={saving}>
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            <span>{isEdit ? "Lưu thay đổi" : "Thêm thể loại"}</span>
          </BtnPrimary>
        </div>
      </DrawerFooter>
    </form>
  );
}

// --- Main Tab ---
export function AdminCategoriesTab() {
  const [categories, setCategories] = useState<SimCategoryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [scopeFilter, setScopeFilter] = useState<SimCategoryMatchScope | "">("");
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sortKey, setSortKey] = useState<"name" | "multiplier">("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const [updatedId, setUpdatedId] = useState<string | null>(null);
  const [excelBusy, setExcelBusy] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<"create" | "edit">("create");
  const [editingCat, setEditingCat] = useState<SimCategoryDto | null>(null);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<SimCategoryDto | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const showToast = (text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => setToast(null), 4500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCategories(await getCategories());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Không thể tải danh mục SIM.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingCat(null);
    setDrawerMode("create");
    setDrawerOpen(true);
  };

  const openEdit = (c: SimCategoryDto) => {
    setEditingCat(c);
    setDrawerMode("edit");
    setDrawerOpen(true);
  };

  const handleSave = async (payload: CreateCategoryPayload, id?: string) => {
    if (id) {
      const updated = await updateCategory(id, payload);
      setCategories((prev) => prev.map((c) => (c.id === id ? updated : c)));
      showToast(`Đã cập nhật thể loại "${updated.categoryName}" thành công.`);
      setUpdatedId(id);
      window.setTimeout(() => setUpdatedId(null), 1600);
    } else {
      const created = await createCategory(payload);
      setCategories((prev) => [...prev, created]);
      showToast(`Đã thêm mới thể loại "${created.categoryName}" thành công.`);
      setUpdatedId(created.id);
      window.setTimeout(() => setUpdatedId(null), 1600);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await deleteCategory(deleteTarget.id);
      setCategories((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      showToast(`Đã xóa thể loại "${deleteTarget.categoryName}" thành công.`);
      setDeleteTarget(null);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Xóa thể loại thất bại.", true);
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleExcelDownload = async (kind: "export" | "template") => {
    if (excelBusy) return;
    setExcelBusy(true);
    try {
      await downloadCategoryExcel(kind);
      showToast(
        kind === "template"
          ? "Đã tải file Excel mẫu danh mục SIM (gồm PatternRegex & MatchScope)."
          : "Đã xuất danh sách danh mục SIM ra Excel."
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Không thể tải tệp Excel.", true);
    } finally {
      setExcelBusy(false);
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setExcelBusy(true);
    try {
      const res = await importCategoriesFile(file);
      await load();
      showToast(
        `Import hoàn tất: ${res.successCount}/${res.totalRows} dòng thành công${res.failedCount > 0 ? ` (${res.failedCount} dòng lỗi)` : ""}.`,
        res.failedCount > 0 && res.successCount === 0
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Import danh mục thất bại.", true);
    } finally {
      setExcelBusy(false);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const query = search.trim().toLowerCase();
  const filtered = categories.filter((c) => {
    const scope = normalizeCategoryMatchScope(c.matchScope);
    if (scopeFilter && scope !== scopeFilter) return false;
    if (!query) return true;
    return (
      c.categoryName.toLowerCase().includes(query) ||
      c.categoryCode.toLowerCase().includes(query) ||
      (c.description || "").toLowerCase().includes(query) ||
      (c.patternRegex || "").toLowerCase().includes(query) ||
      scope.toLowerCase().includes(query)
    );
  });

  const sorted = [...filtered].sort((a, b) => {
    const left = sortKey === "name" ? a.categoryName : Number(a.valuationMultiplier ?? 0);
    const right = sortKey === "name" ? b.categoryName : Number(b.valuationMultiplier ?? 0);
    const result =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : String(left).localeCompare(String(right), "vi");
    return sortDirection === "asc" ? result : -result;
  });

  const changeSort = (key: "name" | "multiplier") => {
    const next = toggleSort(sortKey, sortDirection, key);
    setSortKey(next.key);
    setSortDirection(next.direction);
    setPageIndex(1);
  };

  const tableColumns: ColumnsType<SimCategoryDto> = [
    {
      title: <AdminSortButton label="Thể loại / Mã thế số" active={sortKey === "name"} direction={sortDirection} onClick={() => changeSort("name")} />,
      key: "category",
      width: 220,
      render: (_, cat) => (
        <div>
          <strong className="block text-xs text-[var(--admin-ink)]">{cat.categoryName}</strong>
          <span className="font-mono text-[11px] text-slate-500">{cat.categoryCode}</span>
        </div>
      ),
    },
    {
      title: "Phạm vi & Regex nhận diện",
      key: "pattern",
      width: 260,
      render: (_, cat) => {
        const scope = normalizeCategoryMatchScope(cat.matchScope);
        return (
          <div className="space-y-1 min-w-0">
            <span
              className="inline-block rounded-md border border-[#d6e0f0] bg-[#f7f9fd] px-2 py-0.5 text-[10.5px] font-mono font-semibold text-[#001743]"
              title={getMatchScopeLabel(scope)}
            >
              {scope}
            </span>
            {cat.patternRegex ? (
              <code className="block truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-mono text-slate-700" title={cat.patternRegex}>
                {cat.patternRegex}
              </code>
            ) : (
              <span className="block text-[11px] text-slate-400">Không dùng regex</span>
            )}
          </div>
        );
      },
    },
    {
      title: <AdminSortButton label="Hệ số AI" align="center" active={sortKey === "multiplier"} direction={sortDirection} onClick={() => changeSort("multiplier")} />,
      key: "multiplier",
      width: 140,
      align: "center",
      render: (_, cat) => <AdminStatusBadge status="Hệ số định giá" label={`x${cat.valuationMultiplier.toFixed(1)}`} tone="info" />,
    },
    {
      title: "Mô tả phong thủy",
      dataIndex: "description",
      key: "description",
      ellipsis: true,
      render: (value) => value || <span className="text-slate-400">Chưa có mô tả chi tiết</span>,
    },
    {
      title: "Thao tác",
      key: "actions",
      width: 100,
      fixed: "right",
      align: "right",
      render: (_, cat) => (
        <div className="flex justify-end gap-1" onClick={(event) => event.stopPropagation()}>
          <AdminIconButton label="Chỉnh sửa thể loại" icon={Edit3} onClick={() => openEdit(cat)} />
          <AdminIconButton label="Xóa thể loại" icon={Trash2} danger onClick={() => setDeleteTarget(cat)} />
        </div>
      ),
    },
  ];

  return (
    <div className="admin-tab admin-tab-categories space-y-4">
      <AdminPageHeader
        title="Quản Lý Thể Loại SIM & Quy Tắc Phân Loại"
        description="Cấu hình thế số, biểu thức chính quy (.NET Regex), phạm vi khớp và hệ số định giá AI."
        badge={`${categories.length} thể loại`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx,.csv"
              className="hidden"
              onChange={(e) => void handleImportFile(e)}
            />
            <button
              type="button"
              disabled={excelBusy}
              onClick={() => void handleExcelDownload("template")}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#d6e0f0] bg-white px-3 py-2 text-xs font-semibold text-[#001743] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              title="Tải mẫu Excel có sẵn cột PatternRegex & MatchScope"
            >
              <FileSpreadsheet size={14} />
              <span>Mẫu Excel</span>
            </button>
            <button
              type="button"
              disabled={excelBusy}
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#d6e0f0] bg-white px-3 py-2 text-xs font-semibold text-[#001743] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Upload size={14} />
              <span>Import Excel</span>
            </button>
            <button
              type="button"
              disabled={excelBusy}
              onClick={() => void handleExcelDownload("export")}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#d6e0f0] bg-white px-3 py-2 text-xs font-semibold text-[#001743] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Download size={14} />
              <span>Xuất Excel</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#001743] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#00266b] cursor-pointer"
            >
              <Plus size={15} strokeWidth={1.75} />
              <span>Thêm thể loại</span>
            </button>
          </div>
        }
      />

      {/* Filter Toolbar */}
      <div className="bg-white border border-[#e4e7ec] rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="w-full sm:w-72">
            <Input
              allowClear
              prefix={<Search size={15} className="text-slate-400" />}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageIndex(1);
              }}
              placeholder="Tìm tên, mã, regex, mô tả…"
            />
          </div>
          <select
            aria-label="Lọc theo phạm vi khớp"
            value={scopeFilter}
            onChange={(e) => {
              setScopeFilter(e.target.value as SimCategoryMatchScope | "");
              setPageIndex(1);
            }}
            className="h-8 rounded-lg border border-[#d9d9d9] bg-white px-2.5 text-xs text-[#001743] font-medium"
          >
            <option value="">Tất cả phạm vi (MatchScope)</option>
            {SIM_CATEGORY_MATCH_SCOPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.value}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="p-1.5 text-[#4B5563] hover:text-[#001743] hover:bg-slate-50 border border-[#e4e7ec] rounded-lg transition-colors bg-white disabled:opacity-50 cursor-pointer"
            title="Tải lại danh sách"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} strokeWidth={1.75} />
          </button>
        </div>
        <div className="text-xs text-[#6B7280]">
          Hiển thị <strong className="text-[#001743]">{filtered.length}</strong> thể loại trong danh mục
        </div>
      </div>

      {/* Table */}
      <AdminDataTable<SimCategoryDto>
        rowKey="id"
        loading={loading}
        columns={tableColumns}
        dataSource={sorted}
        onRow={(cat) => ({ onClick: () => openEdit(cat) })}
        rowClassName={(cat) => (cat.id === updatedId ? "bg-emerald-50" : "")}
        locale={{
          emptyText: error ? (
            <div className="py-8">
              <AlertTriangle size={24} className="mx-auto mb-2 text-amber-500" />
              <p>{error}</p>
              <Button className="mt-3" onClick={() => void load()}>
                Thử lại
              </Button>
            </div>
          ) : search || scopeFilter ? (
            "Không tìm thấy thể loại phù hợp"
          ) : (
            "Chưa có thể loại nào"
          ),
        }}
        pagination={{
          current: pageIndex,
          pageSize,
          total: filtered.length,
          onChange: (page, size) => {
            setPageIndex(page);
            setPageSize(size);
          },
        }}
      />

      {/* RightDrawer (Create / Edit) */}
      <RightDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={drawerMode === "edit" ? "Chỉnh sửa thể loại SIM" : "Thêm thể loại mới"}
        badge={editingCat?.categoryCode || "MỚI"}
        badgeCls="bg-slate-100 text-slate-700 font-mono"
        size="md"
      >
        <CategoryForm
          key={editingCat?.id || "create"}
          initial={editingCat}
          onSave={handleSave}
          onClose={() => setDrawerOpen(false)}
        />
      </RightDrawer>

      {/* Delete Safeguard Modal */}
      {deleteTarget && (
        <DeleteModal
          name={deleteTarget.categoryName}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleteTarget(null)}
          loading={deleteLoading}
        />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 animate-fade-up ${
            toast.isError
              ? "bg-rose-700 text-white border-rose-800"
              : "bg-[#001743] text-white border-slate-700"
          }`}
        >
          {toast.isError ? (
            <AlertTriangle size={16} className="text-rose-200 shrink-0" />
          ) : (
            <Check size={16} className="text-emerald-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
