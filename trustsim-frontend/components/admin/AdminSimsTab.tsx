/* Hallmark · genre: modern-minimal · macrostructure: Workbench · design-system: design.md · designed-as-app */
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Input, Select, Tag as AntTag } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  Smartphone,
  Search,
  Plus,
  Edit3,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Loader2,
  Eye,
  SlidersHorizontal,
  FolderTree,
  Tag,
  User,
  HelpCircle,
  Radio,
  Check,
  X,
  Sparkles,
  ArrowUpDown,
  Filter,
} from "lucide-react";
import ImportExportBar from "@/components/admin/ImportExportBar";
import { ExcelColumnDef, exportTableToExcel } from "@/services/excelService";
import { authService } from "@/services/authService";
import { isAdminRole } from "@/services/adminRbac";
import {
  getAdminSims,
  createAdminSim,
  updateAdminSim,
  deleteAdminSim,
  importAdminSims,
  getFormatRhythms,
  formatPhoneNumber,
  getSimStatusLabel,
  getCarrierColor,
  type AdminSimItemDto,
  type SimStatus,
  type FormatRhythmItemDto,
} from "@/services/simService";
import {
  getCarriers,
  getPrefixes,
  type SimCarrierDto,
  type PhonePrefixDto,
} from "@/services/carrierService";
import { getCategories, type SimCategoryDto } from "@/services/categoryService";
import {
  detectCarrierAndPrefix,
  normalizeVietnamPhoneInput,
} from "@/utils/simCarrierAutoDetect";
import addModalStyles from "@/components/profile/AddSimModal.module.css";
import { AdminDataTable, AdminIconButton, AdminPageHeader } from "@/components/admin/AdminDataPrimitives";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import {
  RightDrawer,
  DrawerBody,
  DrawerFooter,
  DrawerSection,
  FormField,
  BtnPrimary,
  BtnSecondary,
} from "@/components/ui/RightDrawer";
import { Pagination } from "@/components/ui/Pagination";
import { AdminSortButton, toggleSort, type SortDirection } from "@/components/admin/AdminPrimitives";
import { PhysicalSimCard } from "@/components/ui/PhysicalSimCard";

// --- Excel Export Columns ---
const SIM_EXPORT_COLUMNS: ExcelColumnDef<AdminSimItemDto>[] = [
  { header: "Mã SIM", key: "id", width: 14 },
  { header: "Số điện thoại", key: "phoneNumber", width: 16, formatter: (v) => formatPhoneNumber(String(v)) },
  { header: "Nhà mạng", key: "carrierName", width: 14 },
  { header: "Đầu số", key: "prefixValue", width: 10 },
  { header: "Định dạng", key: "formatRhythmName", width: 16 },
  { header: "Danh mục", key: "categoryNames", width: 22, formatter: (v) => Array.isArray(v) ? v.join(", ") : String(v || "") },
  { header: "Chủ sở hữu", key: "ownerFullName", width: 18, formatter: (v) => String(v || "Kho sàn TrustSim") },
  { header: "SĐT Chủ sở hữu", key: "ownerPhoneNumber", width: 16 },
  { header: "Trạng thái", key: "simStatus", width: 16, formatter: (v) => getSimStatusLabel(v as SimStatus) },
  { header: "Ngày tạo", key: "createdDate", width: 16, formatter: (v) => new Date(String(v)).toLocaleDateString("vi-VN") },
];

export function AdminSimsTab() {
  const isAdmin = isAdminRole(authService.getUser()?.role);
  // State: Data
  const [sims, setSims] = useState<AdminSimItemDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Master Data
  const [carriers, setCarriers] = useState<SimCarrierDto[]>([]);
  const [allPrefixes, setAllPrefixes] = useState<PhonePrefixDto[]>([]);
  const [categories, setCategories] = useState<SimCategoryDto[]>([]);
  const [rhythms, setRhythms] = useState<FormatRhythmItemDto[]>([]);

  // Pagination & Filtering
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState("");
  const [selectedCarrier, setSelectedCarrier] = useState<string>("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedStatus, setSelectedStatus] = useState<string>("");

  // Category Multi-Select Dropdown State

  // Sorting
  const [sortKey, setSortKey] = useState<"phone" | "status" | "category" | "categoryCount" | "carrier" | "created">("phone");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  // UI Selection
  const [selectedSimIds, setSelectedSimIds] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Drawer (View / Edit)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<"view" | "edit">("view");
  const [activeSim, setActiveSim] = useState<AdminSimItemDto | null>(null);

  // Modal (Create)
  const [createModalOpen, setCreateModalOpen] = useState(false);

  // Modal (Delete)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [simToDelete, setSimToDelete] = useState<AdminSimItemDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form states for Create / Edit
  const [formPhone, setFormPhone] = useState("");
  const [formCarrierId, setFormCarrierId] = useState("");
  const [formPrefixId, setFormPrefixId] = useState("");
  const [formRhythmId, setFormRhythmId] = useState("");
  const [formCategoryIds, setFormCategoryIds] = useState<string[]>([]);
  const [formCategorySearch, setFormCategorySearch] = useState("");
  const [isFormCarrierAutoDetected, setIsFormCarrierAutoDetected] = useState(false);
  const [formStatus, setFormStatus] = useState<SimStatus>("AVAILABLE");
  const [submitting, setSubmitting] = useState(false);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Load Master Data (Carriers, Prefixes, Categories, Rhythms)
  useEffect(() => {
    async function loadMasterData() {
      try {
        const [cList, pList, catList, rList] = await Promise.all([
          getCarriers(),
          getPrefixes().catch(() => []),
          getCategories(),
          getFormatRhythms(),
        ]);
        const enrichedCarriers = cList.map((c) => ({
          ...c,
          prefixes:
            c.prefixes && c.prefixes.length > 0
              ? c.prefixes
              : pList.filter((p) => p.simCarrierId === c.id),
        }));
        setCarriers(enrichedCarriers);
        setAllPrefixes(pList);
        setCategories(catList);
        setRhythms(rList);
      } catch (err) {
        console.error("Lỗi tải danh mục hệ thống:", err);
      }
    }
    loadMasterData();
  }, []);

  // Fetch SIM list from database
  const fetchSims = useCallback(async () => {
    try {
      setLoading(true);
      const res = await getAdminSims({
        pageIndex,
        pageSize,
        status: (selectedStatus as SimStatus) || undefined,
        carrierId: selectedCarrier || undefined,
        categoryId: selectedCategories.length === 1 ? selectedCategories[0] : undefined,
        search: search.trim() || undefined,
      });
      setSims(res.items);
      setTotalCount(res.totalCount);
    } catch (err: any) {
      console.error("Lỗi nạp danh sách SIM:", err);
      showToast(err.message || "Không thể tải danh sách số SIM.", "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [pageIndex, pageSize, selectedStatus, selectedCarrier, selectedCategories, search]);

  useEffect(() => {
    fetchSims();
  }, [fetchSims]);

  // Derived available prefixes based on selected carrier in form
  const availablePrefixes = useMemo(() => {
    if (!formCarrierId) return [];
    const carrier = carriers.find((c) => c.id === formCarrierId);
    return carrier?.prefixes || [];
  }, [formCarrierId, carriers]);

  // Total pages
  const totalPages = Math.ceil(totalCount / pageSize) || 1;

  // Filter SIMs locally if multi-categories selected
  const filteredSims = useMemo(() => {
    if (selectedCategories.length <= 1) return sims;

    const selectedCatNames = categories
      .filter((c) => selectedCategories.includes(c.id))
      .map((c) => c.categoryName.toLowerCase());

    return sims.filter((s) => {
      if (!s.categoryNames || s.categoryNames.length === 0) return false;
      return s.categoryNames.some((catName) =>
        selectedCatNames.some((sn) => catName.toLowerCase().includes(sn) || sn.includes(catName.toLowerCase()))
      );
    });
  }, [sims, selectedCategories, categories]);

  // Sort SIMs
  const displaySims = useMemo(() => {
    return [...filteredSims].sort((a, b) => {
      let result = 0;
      if (sortKey === "phone") {
        result = String(a.phoneNumber).localeCompare(String(b.phoneNumber), "vi");
      } else if (sortKey === "status") {
        result = String(a.simStatus).localeCompare(String(b.simStatus), "vi");
      } else if (sortKey === "category") {
        // Sort by primary category (A-Z)
        const catA = (a.categoryNames && a.categoryNames[0]) || "";
        const catB = (b.categoryNames && b.categoryNames[0]) || "";
        result = catA.localeCompare(catB, "vi");
        if (result === 0) {
          result = (b.categoryNames?.length || 0) - (a.categoryNames?.length || 0);
        }
      } else if (sortKey === "categoryCount") {
        // Sort by number of attached categories
        result = (a.categoryNames?.length || 0) - (b.categoryNames?.length || 0);
      } else if (sortKey === "carrier") {
        result = String(a.carrierName).localeCompare(String(b.carrierName), "vi");
      } else if (sortKey === "created") {
        const timeA = new Date(a.createdDate || 0).getTime();
        const timeB = new Date(b.createdDate || 0).getTime();
        result = timeA - timeB;
      }
      return sortDirection === "asc" ? result : -result;
    });
  }, [filteredSims, sortKey, sortDirection]);

  const changeSort = (key: "phone" | "status" | "category" | "categoryCount" | "carrier" | "created") => {
    const next = toggleSort(sortKey, sortDirection, key);
    setSortKey(next.key as any);
    setSortDirection(next.direction);
  };

  const tableColumns: ColumnsType<AdminSimItemDto> = [
    { title: <AdminSortButton label="Số SIM / Đầu số" active={sortKey === "phone"} direction={sortDirection} onClick={() => changeSort("phone")} />, key: "phone", width: 190, render: (_, sim) => <div><strong className="block whitespace-nowrap font-mono text-sm text-[var(--admin-ink)]">{formatPhoneNumber(sim.phoneNumber)}</strong><span className="font-mono text-[11px] text-slate-500">Đầu số {sim.prefixValue || "—"}</span></div> },
    { title: "Nhà mạng", dataIndex: "carrierName", key: "carrier", width: 130, render: (value) => <AntTag>{value}</AntTag> },
    { title: <AdminSortButton label="Thể loại" active={sortKey === "category" || sortKey === "categoryCount"} direction={sortDirection} onClick={() => changeSort("category")} />, key: "categories", width: 220, render: (_, sim) => <div className="flex flex-wrap gap-1">{sim.categoryNames?.length ? sim.categoryNames.slice(0, 3).map((name) => <AntTag key={name}>{name}</AntTag>) : "—"}</div> },
    { title: "Định dạng nhịp", dataIndex: "formatRhythmName", key: "rhythm", width: 170, ellipsis: true, render: (value) => value || "—" },
    { title: "Chủ sở hữu", key: "owner", width: 190, render: (_, sim) => sim.ownerFullName ? <div><span className="block font-medium text-slate-800">{sim.ownerFullName}</span><span className="font-mono text-[11px] text-slate-500">{sim.ownerPhoneNumber || "—"}</span></div> : <AntTag>Kho sàn TrustSim</AntTag> },
    { title: <AdminSortButton label="Trạng thái" align="center" active={sortKey === "status"} direction={sortDirection} onClick={() => changeSort("status")} />, dataIndex: "simStatus", key: "status", width: 145, align: "center", render: (value: SimStatus) => <AdminStatusBadge status={value} label={getSimStatusLabel(value)} tone={value === "IN_AUCTION" ? "info" : undefined} /> },
    { title: "Ngày tạo", dataIndex: "createdDate", key: "created", width: 112, render: (value) => value ? new Date(value).toLocaleDateString("vi-VN") : "—" },
    { title: "Thao tác", key: "actions", width: isAdmin ? 136 : 96, fixed: "right", align: "right", render: (_, sim) => <div className="flex justify-end gap-1" onClick={(event) => event.stopPropagation()}><AdminIconButton label="Xem chi tiết" icon={Eye} onClick={() => handleOpenDrawer(sim, "view")} /><AdminIconButton label="Chỉnh sửa SIM" icon={Edit3} onClick={() => handleOpenDrawer(sim, "edit")} />{isAdmin && <AdminIconButton label="Xóa SIM" icon={Trash2} danger onClick={() => { setSimToDelete(sim); setDeleteModalOpen(true); }} />}</div> },
  ];

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportTableToExcel("/Sims/export", {
        keyword: search.trim() || undefined,
        carrierId: selectedCarrier || undefined,
        categoryId: selectedCategories.length === 1 ? selectedCategories[0] : undefined,
        status: selectedStatus || undefined,
      }, "TrustSim_KhoSIM");
      showToast("Đã xuất toàn bộ SIM phù hợp với bộ lọc.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không thể xuất file Excel.", "error");
    } finally {
      setExporting(false);
    }
  };

  // KPIs
  const kpiAvailable = useMemo(() => sims.filter((s) => s.simStatus === "AVAILABLE").length, [sims]);
  const kpiAuction = useMemo(() => sims.filter((s) => s.simStatus === "IN_AUCTION").length, [sims]);
  const kpiTransfered = useMemo(() => sims.filter((s) => s.simStatus === "TRANFERED").length, [sims]);

  // Open Drawer for Viewing or Editing
  const handleOpenDrawer = (sim: AdminSimItemDto, mode: "view" | "edit" = "view") => {
    setActiveSim(sim);
    setDrawerMode(mode);

    // Find carrier id by name or prefix
    const matchedCarrier = carriers.find(
      (c) => c.carrierName.toLowerCase() === sim.carrierName.toLowerCase()
    );
    setFormPhone(sim.phoneNumber);
    setFormCarrierId(matchedCarrier?.id || "");
    const matchedPrefix = matchedCarrier?.prefixes?.find(
      (p) => p.prefixValue === sim.prefixValue
    );
    setFormPrefixId(matchedPrefix?.id || "");

    const matchedRhythm = rhythms.find((r) => r.formatRhythmName === sim.formatRhythmName);
    setFormRhythmId(matchedRhythm?.id || "");

    const matchedCatIds = categories
      .filter((cat) => sim.categoryNames?.includes(cat.categoryName))
      .map((cat) => cat.id);
    setFormCategoryIds(matchedCatIds);
    setFormStatus(sim.simStatus);

    setDrawerOpen(true);
  };

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setFormPhone("");
    setFormCarrierId(carriers[0]?.id || "");
    setFormPrefixId(carriers[0]?.prefixes?.[0]?.id || "");
    setFormRhythmId(rhythms[0]?.id || "");
    setFormCategoryIds([]);
    setFormCategorySearch("");
    setIsFormCarrierAutoDetected(false);
    setFormStatus("AVAILABLE");
    setCreateModalOpen(true);
  };

  const handleFormPhoneChange = (val: string) => {
    setFormPhone(val);
    const detected = detectCarrierAndPrefix(val, carriers, allPrefixes);
    if (detected) {
      setFormCarrierId(detected.carrier.id);
      if (detected.prefix?.id) {
        setFormPrefixId(detected.prefix.id);
      } else if (detected.carrier.prefixes && detected.carrier.prefixes.length > 0) {
        setFormPrefixId(detected.carrier.prefixes[0].id);
      }
      setIsFormCarrierAutoDetected(true);
    } else {
      setIsFormCarrierAutoDetected(false);
    }
  };

  // Handle Create SIM Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = normalizeVietnamPhoneInput(formPhone);
    if (cleanPhone.length < 9 || cleanPhone.length > 11) {
      showToast("Số điện thoại phải chứa từ 9 đến 11 chữ số.", "error");
      return;
    }
    if (!formPrefixId) {
      showToast("Vui lòng chọn đầu số nhà mạng hợp lệ.", "error");
      return;
    }

    setSubmitting(true);
    try {
      await createAdminSim({
        phoneNumber: cleanPhone,
        phonePrefixId: formPrefixId,
        formatRhythmId: formRhythmId || undefined,
        categoryIds: formCategoryIds.length > 0 ? formCategoryIds : undefined,
      });
      showToast(`Đã thêm mới SIM ${cleanPhone} vào kho thành công!`);
      setCreateModalOpen(false);
      fetchSims();
    } catch (err: any) {
      showToast(err.message || "Tạo SIM thất bại.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Edit SIM Submit
  const handleEditSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeSim) return;
    if (!formPrefixId) {
      showToast("Vui lòng chọn đầu số nhà mạng hợp lệ.", "error");
      return;
    }

    setSubmitting(true);
    try {
      await updateAdminSim(activeSim.id, {
        simStatus: formStatus,
        phonePrefixId: formPrefixId,
        formatRhythmId: formRhythmId || undefined,
        categoryIds: formCategoryIds,
      });
      showToast(`Đã cập nhật thông tin SIM ${activeSim.phoneNumber} thành công!`);
      setDrawerOpen(false);
      fetchSims();
    } catch (err: any) {
      showToast(err.message || "Cập nhật thất bại.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Delete Confirmation
  const handleDeleteConfirm = async () => {
    if (!simToDelete) return;
    setDeleting(true);
    try {
      await deleteAdminSim(simToDelete.id);
      showToast(`Đã xóa số SIM ${simToDelete.phoneNumber} khỏi hệ thống.`);
      setDeleteModalOpen(false);
      setSimToDelete(null);
      fetchSims();
    } catch (err: any) {
      showToast(err.message || "Xóa SIM thất bại.", "error");
    } finally {
      setDeleting(false);
    }
  };

  // Toggle category checkbox selection
  const handleToggleCategory = (catId: string) => {
    setFormCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  };

  // Selection checkboxes
  const handleToggleSelectAll = () => {
    if (selectedSimIds.length === sims.length) {
      setSelectedSimIds([]);
    } else {
      setSelectedSimIds(sims.map((s) => s.id));
    }
  };

  const handleToggleSelectOne = (id: string) => {
    setSelectedSimIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="admin-tab admin-tab-sims space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div
          className={`fixed top-4 right-4 z-[9999] px-4 py-3 rounded-lg shadow-xl text-xs font-semibold flex items-center gap-2 border animate-fade-in ${
            toastMessage.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}
        >
          {toastMessage.type === "success" ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{toastMessage.text}</span>
        </div>
      )}

      <AdminPageHeader
        title="Quản Lý Kho SIM Số Đẹp"
        description="Quản lý tập trung toàn bộ SIM số đẹp, thông tin nhà mạng, đầu số, phân loại và trạng thái giao dịch."
        badge={`${totalCount} số SIM`}
        actions={<>
          <ImportExportBar
            data={sims}
            columns={SIM_EXPORT_COLUMNS}
            filename={`TrustSim_KhoSIM_${new Date().toISOString().slice(0, 10)}`}
            entityName="SIM"
            onExport={handleExport}
            exportLoading={exporting}
            showExport={isAdmin}
            onImport={async (rows) => {
              showToast(`Đang xử lý ${rows.length} bản ghi nhập từ tệp…`);
              fetchSims();
            }}
          />
          <button
            onClick={() => {
              setRefreshing(true);
              fetchSims();
            }}
            disabled={refreshing || loading}
            title="Làm mới dữ liệu"
            className="p-1.5 text-[#4B5563] hover:text-[#001743] hover:bg-slate-100 border border-[#D1D5DB] rounded-[6px] transition-colors bg-white disabled:opacity-50"
          >
            <RefreshCw size={15} className={refreshing ? "animate-spin text-[#001743]" : ""} />
          </button>
          <button
            onClick={handleOpenCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#001743] hover:bg-[#00266B] text-white text-xs font-bold rounded-[6px] transition-colors shadow-xs shrink-0"
          >
            <Plus size={15} strokeWidth={1.75} />
            <span>Thêm SIM mới</span>
          </button>
        </>}
      />

      {/* 2. KPI Metric Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">Tổng số SIM</span>
            <div className="text-xl lg:text-2xl font-bold text-[#001743] tabular-nums mt-1">{totalCount}</div>
            <span className="text-[11px] text-slate-400">Toàn bộ kho số sàn</span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 text-[#001743] border border-slate-100">
            <Smartphone size={20} />
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-medium text-emerald-600 uppercase tracking-wider">Sẵn sàng bán</span>
            <div className="text-xl lg:text-2xl font-bold text-emerald-700 tabular-nums mt-1">{kpiAvailable}</div>
            <span className="text-[11px] text-slate-400">Đang niêm yết trong trang</span>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100">
            <CheckCircle2 size={20} />
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-medium text-amber-600 uppercase tracking-wider">Đang đấu giá</span>
            <div className="text-xl lg:text-2xl font-bold text-amber-700 tabular-nums mt-1">{kpiAuction}</div>
            <span className="text-[11px] text-slate-400">Phiên live thời gian thực</span>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 text-amber-600 border border-amber-100">
            <Radio size={20} />
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-medium text-blue-600 uppercase tracking-wider">Đã chuyển nhượng</span>
            <div className="text-xl lg:text-2xl font-bold text-blue-700 tabular-nums mt-1">{kpiTransfered}</div>
            <span className="text-[11px] text-slate-400">Bàn giao hợp đồng xong</span>
          </div>
          <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
            <Tag size={20} />
          </div>
        </div>
      </div>

      {/* 3. Filter Toolbar */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          {/* Search Box */}
          <div className="flex-1 min-w-[220px] max-w-sm">
            <Input allowClear prefix={<Search size={15} className="text-slate-400" />}
              placeholder="Tìm theo số SIM (ví dụ 0988, 8888)…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageIndex(1);
              }}
            />
          </div>

          {/* Carrier Select */}
          <Select
            value={selectedCarrier}
            onChange={(value) => {
              setSelectedCarrier(value);
              setPageIndex(1);
            }}
            className="min-w-44"
            options={[{ value: "", label: "Tất cả nhà mạng" }, ...carriers.map((c) => ({ value: c.id, label: `${c.carrierName} (${c.carrierCode})` }))]}
          />

          {/* Searchable category filter */}
          <Select
            mode="multiple"
            allowClear
            maxTagCount="responsive"
            placeholder="Tất cả thể loại"
            value={selectedCategories}
            onChange={(values: string[]) => {
              setSelectedCategories(values);
              setPageIndex(1);
            }}
            options={categories.map((category) => ({ value: category.id, label: category.categoryName }))}
            optionFilterProp="label"
            className="min-w-48 max-w-72"
          />

          {/* Status Select */}
          <Select
            value={selectedStatus}
            onChange={(value) => {
              setSelectedStatus(value);
              setPageIndex(1);
            }}
            className="min-w-48"
            options={[
              { value: "", label: "Tất cả trạng thái" },
              { value: "AVAILABLE", label: "Sẵn sàng (Đang bán)" },
              { value: "LISTED", label: "Đã niêm yết" },
              { value: "IN_AUCTION", label: "Đang đấu giá" },
              { value: "TRANFERING", label: "Đang chuyển nhượng" },
              { value: "TRANFERED", label: "Đã chuyển nhượng" },
              { value: "SUSPENED", label: "Tạm khóa" },
            ]}
          />

          {/* Clear Filter Button */}
          {(search || selectedCarrier || selectedCategories.length > 0 || selectedStatus) && (
            <button
              onClick={() => {
                setSearch("");
                setSelectedCarrier("");
                setSelectedCategories([]);
                setSelectedStatus("");
                setPageIndex(1);
              }}
              className="px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 font-medium transition-colors"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        <div className="text-xs text-slate-500">
          Hiển thị <strong className="text-[#001743]">{displaySims.length}</strong> / <strong>{totalCount}</strong> số SIM
        </div>
      </div>

      {/* 4. Data Table */}
      <AdminDataTable<AdminSimItemDto>
        rowKey="id"
        loading={loading}
        columns={tableColumns}
        dataSource={displaySims}
        rowSelection={{ selectedRowKeys: selectedSimIds, onChange: (keys) => setSelectedSimIds(keys.map(String)) }}
        onRow={(sim) => ({ onClick: () => handleOpenDrawer(sim, "view") })}
        locale={{ emptyText: "Không tìm thấy số SIM phù hợp" }}
        pagination={{ current: pageIndex, pageSize, total: totalCount, onChange: (page, size) => { setPageIndex(page); setPageSize(size); } }}
      />
      <div className="hidden bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-2xs" aria-hidden="true">
        <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-200 scrollbar-track-transparent">
          <table className="w-full min-w-[900px] text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 font-semibold uppercase text-[10px] tracking-wider h-10">
                <th className="py-3 px-4 w-10 text-center shrink-0">
                  <input
                    type="checkbox"
                    checked={sims.length > 0 && selectedSimIds.length === sims.length}
                    onChange={handleToggleSelectAll}
                    className="rounded border-slate-300 text-[#001743] focus:ring-0 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-4 whitespace-nowrap w-[160px]">
                  <AdminSortButton label="Số SIM / Đầu số" active={sortKey === "phone"} direction={sortDirection} onClick={() => changeSort("phone")} />
                </th>
                <th className="py-3 px-4 whitespace-nowrap w-[130px]">Nhà mạng</th>
                <th className="py-3 px-4 whitespace-nowrap w-[150px]">
                  <AdminSortButton
                    label="Thể loại"
                    active={sortKey === "category" || sortKey === "categoryCount"}
                    direction={sortDirection}
                    onClick={() => changeSort("category")}
                  />
                </th>
                <th className="py-3 px-4 whitespace-nowrap w-[160px]">Định dạng nhịp</th>
                <th className="py-3 px-4 whitespace-nowrap w-[170px]">Chủ sở hữu hiện tại</th>
                <th className="py-3 px-4 whitespace-nowrap w-[130px] text-center">
                  <AdminSortButton label="Trạng thái" align="center" active={sortKey === "status"} direction={sortDirection} onClick={() => changeSort("status")} />
                </th>
                <th className="py-3 px-4 whitespace-nowrap w-[100px]">Ngày tạo</th>
                <th className="py-3 px-4 whitespace-nowrap w-[90px] text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <Loader2 size={24} className="animate-spin mx-auto text-[#001743] mb-2" />
                    <span>Đang tải danh sách SIM từ cơ sở dữ liệu…</span>
                  </td>
                </tr>
              ) : displaySims.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <Smartphone size={32} className="mx-auto text-slate-300 mb-2" />
                    <p className="font-medium text-slate-600">Không tìm thấy số SIM phù hợp</p>
                    <p className="text-[11px] mt-1">Thử thay đổi từ khóa tìm kiếm hoặc làm mới bộ lọc.</p>
                  </td>
                </tr>
              ) : (
                displaySims.map((s) => {
                  const isSelected = selectedSimIds.includes(s.id);
                  const carrierColor = getCarrierColor(s.carrierName);

                  return (
                    <tr
                      key={s.id}
                      onClick={() => handleOpenDrawer(s, "view")}
                      className={`h-16 transition-colors cursor-pointer ${
                        isSelected ? "bg-blue-50/40" : "hover:bg-slate-50/70"
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-3 px-4 text-center shrink-0" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectOne(s.id)}
                          className="rounded border-slate-300 text-[#001743] focus:ring-0 cursor-pointer"
                        />
                      </td>

                      {/* Phone number */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-extrabold text-sm text-[#001743] font-mono tracking-wider tabular-nums whitespace-nowrap">
                          {formatPhoneNumber(s.phoneNumber)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5 whitespace-nowrap flex items-center gap-1">
                          <span>Đầu số:</span>
                          <strong className="text-slate-600">{s.prefixValue || "N/A"}</strong>
                        </div>
                      </td>

                      {/* Carrier */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {s.carrierLogo ? (
                            <img
                              src={s.carrierLogo}
                              alt={s.carrierName}
                              className="w-5 h-5 object-contain rounded-sm border border-slate-100 shrink-0 bg-white p-0.5"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = "none";
                              }}
                            />
                          ) : (
                            <div
                              style={{ backgroundColor: carrierColor }}
                              className="w-5 h-5 rounded-sm flex items-center justify-center text-white font-bold text-[9px] uppercase shrink-0"
                            >
                              {s.carrierName.slice(0, 2)}
                            </div>
                          )}
                          <span className="font-semibold text-slate-700 whitespace-nowrap">{s.carrierName}</span>
                        </div>
                      </td>

                      {/* Categories */}
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1 max-w-[220px]">
                          {s.categoryNames && s.categoryNames.length > 0 ? (
                            s.categoryNames.map((cat, idx) => {
                              const isMatched = selectedCategories.length > 0 && categories
                                .filter((c) => selectedCategories.includes(c.id))
                                .some((c) => c.categoryName.toLowerCase() === cat.toLowerCase());

                              return (
                                <span
                                  key={idx}
                                  className={`px-2 py-0.5 text-[10px] font-semibold rounded-md border whitespace-nowrap transition-colors ${
                                    isMatched
                                      ? "bg-blue-100/90 text-[#001743] border-blue-300 font-bold"
                                      : "bg-slate-100 text-[#001743] border-slate-200"
                                  }`}
                                >
                                  {cat}
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-slate-400 text-[11px]">—</span>
                          )}
                        </div>
                      </td>

                      {/* Format Rhythm */}
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        <span className="line-clamp-2" title={s.formatRhythmName || ""}>
                          {s.formatRhythmName || <span className="text-slate-400">—</span>}
                        </span>
                      </td>

                      {/* Current Owner */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        {s.ownerFullName ? (
                          <div>
                            <div className="font-medium text-slate-800 flex items-center gap-1.5 whitespace-nowrap">
                              <User size={12} className="text-slate-400 shrink-0" />
                              <span className="truncate max-w-[160px]" title={s.ownerFullName}>{s.ownerFullName}</span>
                            </div>
                            {s.ownerPhoneNumber && (
                              <div className="text-[10px] text-slate-400 font-mono mt-0.5 whitespace-nowrap">
                                {s.ownerPhoneNumber}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 whitespace-nowrap">
                            Kho sàn TrustSim
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                            s.simStatus === "AVAILABLE"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : s.simStatus === "IN_AUCTION"
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : s.simStatus === "TRANFERED"
                              ? "bg-blue-50 text-blue-700 border-blue-200"
                              : s.simStatus === "LISTED"
                              ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              s.simStatus === "AVAILABLE"
                                ? "bg-emerald-500"
                                : s.simStatus === "IN_AUCTION"
                                ? "bg-amber-500 animate-pulse"
                                : s.simStatus === "TRANFERED"
                                ? "bg-blue-500"
                                : s.simStatus === "LISTED"
                                ? "bg-indigo-500"
                                : "bg-slate-400"
                            }`}
                          />
                          <span>{getSimStatusLabel(s.simStatus)}</span>
                        </span>
                      </td>

                      {/* Created Date */}
                      <td className="py-3 px-4 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                        {s.createdDate ? new Date(s.createdDate).toLocaleDateString("vi-VN") : "—"}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenDrawer(s, "view")}
                            className="p-1.5 text-slate-500 hover:text-[#001743] hover:bg-slate-100 rounded-lg transition-colors"
                            title="Xem chi tiết"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenDrawer(s, "edit")}
                            className="p-1.5 text-slate-500 hover:text-[#001743] hover:bg-slate-100 rounded-lg transition-colors"
                            title="Chỉnh sửa SIM"
                          >
                            <Edit3 size={15} />
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setSimToDelete(s);
                                setDeleteModalOpen(true);
                              }}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Xóa SIM"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="p-4 border-t border-slate-100">
          <Pagination
            pageIndex={pageIndex}
            pageSize={pageSize}
            totalCount={totalCount}
            onPageChange={(p) => setPageIndex(p)}
            onPageSizeChange={(s) => {
              setPageSize(s);
              setPageIndex(1);
            }}
          />
        </div>
      </div>

      {/* 5. Right Drawer (View / Edit SIM) */}
      <RightDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={drawerMode === "view" ? "Chi tiết số SIM" : "Chỉnh sửa thông tin SIM"}
        badge={activeSim ? getSimStatusLabel(activeSim.simStatus) : undefined}
        badgeCls={
          activeSim?.simStatus === "AVAILABLE"
            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
            : activeSim?.simStatus === "IN_AUCTION"
            ? "bg-amber-50 text-amber-700 border-amber-200"
            : "bg-slate-100 text-slate-700 border-slate-200"
        }
        size="lg"
      >
        <DrawerBody>
          {activeSim && (
            <div className="space-y-6">
              {/* Luxury Physical SIM Preview */}
              <PhysicalSimCard
                phoneNumber={activeSim.phoneNumber}
                carrierName={activeSim.carrierName}
                categoryName={activeSim.categoryNames?.[0] || "Số đẹp"}
                patternDesc={`Định dạng: ${activeSim.formatRhythmName || "Chuẩn viễn thông"}`}
                price={activeSim.price ?? 0}
                badgeText={getSimStatusLabel(activeSim.simStatus)}
              />

              {drawerMode === "view" ? (
                /* View Mode */
                <div className="space-y-5">
                  <DrawerSection title="Thông tin viễn thông" subtitle="Đặc tả kỹ thuật của số SIM">
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                        <span className="text-slate-400 block text-[11px]">Số thuê bao</span>
                        <strong className="text-[#001743] font-mono text-sm">
                          {formatPhoneNumber(activeSim.phoneNumber)}
                        </strong>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                        <span className="text-slate-400 block text-[11px]">Nhà mạng viễn thông</span>
                        <strong className="text-[#001743]">{activeSim.carrierName}</strong>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                        <span className="text-slate-400 block text-[11px]">Đầu số định tuyến</span>
                        <strong className="text-[#001743] font-mono">{activeSim.prefixValue || "—"}</strong>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                        <span className="text-slate-400 block text-[11px]">Kiểu định dạng nhịp</span>
                        <strong className="text-[#001743]">{activeSim.formatRhythmName || "Mặc định"}</strong>
                      </div>
                    </div>
                  </DrawerSection>

                  <DrawerSection title="Hồ sơ sở hữu" subtitle="Chủ nhân hiện tại đăng ký trên hệ thống">
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-100 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Chủ sở hữu:</span>
                        <strong className="text-[#001743]">{activeSim.ownerFullName || "Kho sàn TrustSim"}</strong>
                      </div>
                      {activeSim.ownerPhoneNumber && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Số điện thoại liên hệ:</span>
                          <strong className="text-[#001743] font-mono">{activeSim.ownerPhoneNumber}</strong>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-slate-500">Ngày đăng ký lưu kho:</span>
                        <span className="text-slate-700 font-mono">
                          {activeSim.createdDate ? new Date(activeSim.createdDate).toLocaleDateString("vi-VN") : "—"}
                        </span>
                      </div>
                    </div>
                  </DrawerSection>

                  <DrawerSection title="Danh mục &amp; Phân loại thế số">
                    <div className="flex flex-wrap gap-1.5">
                      {activeSim.categoryNames && activeSim.categoryNames.length > 0 ? (
                        activeSim.categoryNames.map((c, i) => (
                          <span
                            key={i}
                            className="px-2.5 py-1 bg-slate-100 text-[#001743] rounded-md font-semibold text-xs border border-slate-200"
                          >
                            {c}
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-400 text-xs">Chưa gán danh mục thế số.</span>
                      )}
                    </div>
                  </DrawerSection>
                </div>
              ) : (
                /* Edit Mode */
                <form id="edit-sim-form" onSubmit={handleEditSubmit} className="space-y-5">
                  <DrawerSection title="Chỉnh sửa trạng thái" subtitle="Cập nhật vòng đời của số SIM trên sàn">
                    <FormField label="Trạng thái SIM" required>
                      <select
                        value={formStatus}
                        onChange={(e) => setFormStatus(e.target.value as SimStatus)}
                        className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:border-[#001743] focus:outline-none"
                      >
                        <option value="AVAILABLE">Sẵn sàng bán (AVAILABLE)</option>
                        <option value="LISTED">Đã niêm yết (LISTED)</option>
                        <option value="IN_AUCTION">Đang trong phiên đấu giá (IN_AUCTION)</option>
                        <option value="TRANFERING">Đang chuyển nhượng (TRANFERING)</option>
                        <option value="TRANFERED">Đã hoàn tất chuyển nhượng (TRANFERED)</option>
                        <option value="SUSPENED">Tạm khóa / Đình chỉ (SUSPENED)</option>
                      </select>
                    </FormField>
                  </DrawerSection>

                  <DrawerSection title="Quy tắc định tuyến viễn thông">
                    <div className="grid grid-cols-2 gap-3">
                      <FormField label="Nhà mạng">
                        <select
                          value={formCarrierId}
                          onChange={(e) => {
                            setFormCarrierId(e.target.value);
                            const found = carriers.find((c) => c.id === e.target.value);
                            setFormPrefixId(found?.prefixes?.[0]?.id || "");
                          }}
                          className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:border-[#001743] focus:outline-none"
                        >
                          <option value="">Chọn nhà mạng</option>
                          {carriers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.carrierName}
                            </option>
                          ))}
                        </select>
                      </FormField>

                      <FormField label="Đầu số định tuyến" required>
                        <select
                          value={formPrefixId}
                          onChange={(e) => setFormPrefixId(e.target.value)}
                          className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:border-[#001743] focus:outline-none"
                        >
                          <option value="">Chọn đầu số</option>
                          {availablePrefixes.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.prefixValue}
                            </option>
                          ))}
                        </select>
                      </FormField>
                    </div>

                    <FormField label="Kiểu định dạng nhịp">
                      <select
                        value={formRhythmId}
                        onChange={(e) => setFormRhythmId(e.target.value)}
                        className="w-full text-xs p-2.5 border border-slate-200 rounded-lg focus:border-[#001743] focus:outline-none"
                      >
                        <option value="">Mặc định hệ thống</option>
                        {rhythms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.formatRhythmName}
                          </option>
                        ))}
                      </select>
                    </FormField>
                  </DrawerSection>

                  <DrawerSection title="Danh mục thế số phong thủy">
                    <div className="grid grid-cols-2 gap-2">
                      {categories.map((cat) => {
                        const checked = formCategoryIds.includes(cat.id);
                        return (
                          <label
                            key={cat.id}
                            className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? "bg-blue-50/50 border-[#001743] text-[#001743] font-semibold"
                                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleCategory(cat.id)}
                              className="rounded border-slate-300 text-[#001743] focus:ring-0"
                            />
                            <span className="truncate">{cat.categoryName}</span>
                          </label>
                        );
                      })}
                    </div>
                  </DrawerSection>
                </form>
              )}
            </div>
          )}
        </DrawerBody>

        <DrawerFooter>
          {drawerMode === "view" ? (
            <div className="flex items-center justify-between w-full">
              <BtnSecondary onClick={() => setDrawerOpen(false)}>Đóng</BtnSecondary>
              <BtnPrimary onClick={() => setDrawerMode("edit")}>
                <Edit3 size={14} className="mr-1.5" />
                <span>Chuyển sang Chỉnh sửa</span>
              </BtnPrimary>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-2 w-full">
              <BtnSecondary onClick={() => setDrawerMode("view")} disabled={submitting}>
                Hủy bỏ
              </BtnSecondary>
              <BtnPrimary onClick={() => handleEditSubmit()} disabled={submitting}>
                {submitting ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Check size={14} className="mr-1.5" />}
                <span>Lưu thay đổi</span>
              </BtnPrimary>
            </div>
          )}
        </DrawerFooter>
      </RightDrawer>

      {/* 6. Modal: Thêm SIM mới (Soft-Cloud Navy) */}
      {createModalOpen && (
        <div
          className={addModalStyles.overlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setCreateModalOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-create-sim-title"
            className={`${addModalStyles.dialog} ${addModalStyles.dialogWide}`}
          >
            <header className={addModalStyles.header}>
              <div>
                <div className={addModalStyles.kicker}>Quản trị kho SIM</div>
                <h3 id="admin-create-sim-title" className={addModalStyles.title}>
                  Thêm SIM mới vào kho
                </h3>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setCreateModalOpen(false)}
                className={addModalStyles.closeBtn}
              >
                <X size={18} />
              </button>
            </header>

            <form onSubmit={handleCreateSubmit} className={addModalStyles.form}>
              <div className={addModalStyles.body}>
                <div className={addModalStyles.field}>
                  <label htmlFor="admin-add-sim-phone" className={addModalStyles.label}>
                    Số điện thoại SIM <span className={addModalStyles.req}>*</span>
                  </label>
                  <div className={addModalStyles.phoneBox}>
                    <input
                      id="admin-add-sim-phone"
                      type="tel"
                      required
                      value={formPhone}
                      onChange={(e) => handleFormPhoneChange(e.target.value)}
                      placeholder="Ví dụ: 0988 888 888"
                      className={addModalStyles.phoneInput}
                    />
                    {isFormCarrierAutoDetected && (() => {
                      const activeCarrier = carriers.find((c) => c.id === formCarrierId);
                      const activePrefix = availablePrefixes.find((p) => p.id === formPrefixId);
                      if (!activeCarrier) return null;
                      return (
                        <span className={addModalStyles.carrierPill}>
                          <span
                            className={addModalStyles.carrierBar}
                            style={{ backgroundColor: getCarrierColor(activeCarrier.carrierName) }}
                          />
                          {activeCarrier.carrierName}
                          {activePrefix ? ` · ${activePrefix.prefixValue}` : ""}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                <div className={addModalStyles.grid2}>
                  <div className={addModalStyles.field}>
                    <label htmlFor="admin-add-sim-carrier" className={addModalStyles.label}>
                      Nhà mạng <span className={addModalStyles.req}>*</span>
                    </label>
                    <select
                      id="admin-add-sim-carrier"
                      value={formCarrierId}
                      onChange={(e) => {
                        setFormCarrierId(e.target.value);
                        const found = carriers.find((c) => c.id === e.target.value);
                        setFormPrefixId(found?.prefixes?.[0]?.id || "");
                        setIsFormCarrierAutoDetected(false);
                      }}
                      className={`${addModalStyles.selectBox} ${
                        isFormCarrierAutoDetected ? addModalStyles.selectBoxMatched : ""
                      }`}
                    >
                      {carriers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.carrierName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={addModalStyles.field}>
                    <label htmlFor="admin-add-sim-prefix" className={addModalStyles.label}>
                      Đầu số định tuyến <span className={addModalStyles.req}>*</span>
                    </label>
                    <select
                      id="admin-add-sim-prefix"
                      value={formPrefixId}
                      onChange={(e) => setFormPrefixId(e.target.value)}
                      className={`${addModalStyles.selectBox} ${
                        isFormCarrierAutoDetected ? addModalStyles.selectBoxMatched : ""
                      }`}
                    >
                      {availablePrefixes.length === 0 && (
                        <option value="">Chọn đầu số</option>
                      )}
                      {availablePrefixes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.prefixValue}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className={addModalStyles.field}>
                  <label htmlFor="admin-add-sim-rhythm" className={addModalStyles.label}>
                    Kiểu định dạng nhịp
                  </label>
                  <select
                    id="admin-add-sim-rhythm"
                    value={formRhythmId}
                    onChange={(e) => setFormRhythmId(e.target.value)}
                    className={addModalStyles.selectBox}
                  >
                    <option value="">Mặc định hệ thống</option>
                    {rhythms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.formatRhythmName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={addModalStyles.field}>
                  <div className={addModalStyles.fieldHead}>
                    <span className={addModalStyles.label}>Phân loại thế số</span>
                    <span className={addModalStyles.helpText}>
                      Đã chọn {formCategoryIds.length} danh mục
                    </span>
                  </div>
                  <div className={addModalStyles.catBox}>
                    <div className={addModalStyles.catHead}>
                      <input
                        type="text"
                        placeholder="Tìm nhanh danh mục SIM..."
                        value={formCategorySearch}
                        onChange={(e) => setFormCategorySearch(e.target.value)}
                        className={addModalStyles.catSearch}
                      />
                      {formCategoryIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFormCategoryIds([])}
                          className={addModalStyles.resendBtn}
                        >
                          Bỏ chọn
                        </button>
                      )}
                    </div>
                    <div className={addModalStyles.catList}>
                      {categories
                        .filter((cat) =>
                          cat.categoryName
                            .toLowerCase()
                            .includes(formCategorySearch.trim().toLowerCase())
                        )
                        .map((cat) => {
                          const checked = formCategoryIds.includes(cat.id);
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => handleToggleCategory(cat.id)}
                              className={`${addModalStyles.catChip} ${
                                checked ? addModalStyles.catChipSelected : ""
                              }`}
                            >
                              {checked ? "✓ " : ""}
                              {cat.categoryName}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                </div>
              </div>

              <footer className={addModalStyles.footer}>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  disabled={submitting}
                  className={addModalStyles.btnGhost}
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={addModalStyles.btnPrimary}
                >
                  {submitting ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Check size={15} />
                  )}
                  <span>Tạo SIM mới</span>
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* 7. Modal: Xác nhận xóa SIM */}
      {deleteModalOpen && simToDelete && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 backdrop-blur-xs px-4 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl p-5 w-full max-w-sm animate-fade-up">
            <div className="flex items-start gap-3 mb-3">
              <div className="p-2 rounded-lg bg-rose-50 text-rose-600 shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#001743]">Xác nhận xóa số SIM</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Bạn có chắc chắn muốn xóa số SIM{" "}
                  <strong className="text-rose-600 font-mono">
                    {formatPhoneNumber(simToDelete.phoneNumber)}
                  </strong>{" "}
                  khỏi kho dữ liệu? Thao tác này sẽ chuyển SIM về trạng thái lưu trữ bảo mật.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setDeleteModalOpen(false);
                  setSimToDelete(null);
                }}
                disabled={deleting}
                className="px-3.5 py-1.5 border border-slate-200 text-xs font-semibold text-slate-600 rounded-lg hover:bg-slate-50 transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={deleting}
                className="flex items-center gap-1.5 px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50"
              >
                {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                <span>Xác nhận xóa</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
