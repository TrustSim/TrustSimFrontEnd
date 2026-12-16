"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { App, Button, Input, InputNumber, Segmented, Select, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { AlertTriangle, RefreshCw, ShieldCheck } from "lucide-react";
import { AdminDataTable, AdminFilterBar, AdminPageHeader } from "@/components/admin/AdminDataPrimitives";
import { walletService } from "@/services/walletService";
import type { AdminFinancialOverviewDto, LedgerJournalDto, WalletTransactionDto } from "@/types/wallet";

type ViewMode = "REVENUE" | "TRANSACTIONS" | "WITHDRAWALS";
type FinancialRow = LedgerJournalDto | WalletTransactionDto;

const formatVnd = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value || 0);
const isJournal = (row: FinancialRow): row is LedgerJournalDto => "journalCode" in row;

function statusColor(value: unknown) {
  const status = String(value || "").toUpperCase();
  if (["SUCCESS", "COMPLETED", "POSTED"].some((item) => status.includes(item))) return "success";
  if (["FAILED", "REJECTED", "CANCELLED"].some((item) => status.includes(item))) return "error";
  if (["PENDING", "PROCESSING"].some((item) => status.includes(item))) return "processing";
  return "default";
}

export function AdminFinancialActivityTab() {
  const { message } = App.useApp();
  const [mode, setMode] = useState<ViewMode>("REVENUE");
  const [rows, setRows] = useState<FinancialRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [totalCount, setTotalCount] = useState(0);
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [userId, setUserId] = useState("");
  const [walletId, setWalletId] = useState("");
  const [status, setStatus] = useState("");
  const [minAmount, setMinAmount] = useState<number | null>(null);
  const [maxAmount, setMaxAmount] = useState<number | null>(null);
  const [revenueType, setRevenueType] = useState("");
  const [overview, setOverview] = useState<AdminFinancialOverviewDto | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => { setDebouncedKeyword(keyword.trim()); setPageIndex(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const data = await walletService.adminGetFinancialOverview();
      setOverview(data);
    } catch {
      // Giữ trạng thái hiện tại nếu tải tổng quan lỗi tạm thời
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === "REVENUE") {
        const result = await walletService.adminGetRevenueHistory({ pageIndex, pageSize, keyword: debouncedKeyword || undefined, transactionType: revenueType as "ESCROW_RELEASE" | "AUCTION_DEPOSIT_FORFEITED" | "ADMIN_PROFIT_WITHDRAW" || undefined, sortOrder: "Desc" });
        setRows(result.items);
        setTotalCount(result.totalCount);
      } else if (mode === "WITHDRAWALS") {
        const result = await walletService.adminGetWithdrawals({ pageIndex, pageSize, keyword: debouncedKeyword || undefined, userId: userId.trim() || undefined, walletId: walletId.trim() || undefined, status: status as "PENDING" | "SUCCESS" | "FAILED" || undefined, minAmount: minAmount ?? undefined, maxAmount: maxAmount ?? undefined, sortOrder: "Desc" });
        setRows(result.items);
        setTotalCount(result.totalCount);
      } else {
        const result = await walletService.adminGetAllTransactions({ pageIndex, pageSize, keyword: debouncedKeyword || undefined, userId: userId.trim() || undefined, walletId: walletId.trim() || undefined, status: (status || undefined) as "PENDING" | "SUCCESS" | "FAILED" | undefined, minAmount: minAmount ?? undefined, maxAmount: maxAmount ?? undefined, sortOrder: "Desc" });
        setRows(result.items);
        setTotalCount(result.totalCount);
      }
    } catch {
      void message.error("Không thể tải dữ liệu tài chính.");
    } finally {
      setLoading(false);
    }
  }, [debouncedKeyword, maxAmount, message, minAmount, mode, pageIndex, pageSize, revenueType, status, userId, walletId]);

  useEffect(() => { void loadOverview(); }, [loadOverview]);
  useEffect(() => { void loadData(); }, [loadData]);

  const columns = useMemo<ColumnsType<FinancialRow>>(() => [
    {
      title: "Thời gian",
      key: "time",
      width: 164,
      render: (_, row) => <span className="whitespace-nowrap">{new Date(isJournal(row) ? row.postedAt : row.createdAt).toLocaleString("vi-VN")}</span>,
    },
    {
      title: "Mã / loại nghiệp vụ",
      key: "code",
      width: 230,
      render: (_, row) => <div><strong className="block text-xs text-[var(--admin-ink)]">{isJournal(row) ? row.journalCode : row.transactionCode}</strong><span className="text-[11px] text-slate-500">{isJournal(row) ? row.transactionTypeName || row.transactionType : row.walletTransactionType}</span></div>,
    },
    {
      title: "Nội dung",
      dataIndex: "description",
      key: "description",
      ellipsis: true,
      render: (value) => value || "—",
    },
    {
      title: "Số tiền",
      key: "amount",
      width: 168,
      align: "right",
      render: (_, row) => <strong className="whitespace-nowrap font-mono text-xs text-[var(--admin-ink)]">{formatVnd(isJournal(row) ? row.totalAmount : row.amount)}</strong>,
    },
    {
      title: "Trạng thái",
      key: "status",
      width: 140,
      render: (_, row) => {
        const value = isJournal(row) ? row.statusName || row.status : row.transactionStatus;
        return <Tag color={statusColor(value)}>{String(value)}</Tag>;
      },
    },
  ], []);

  const changeMode = (value: ViewMode) => {
    setMode(value);
    setPageIndex(1);
    setStatus("");
    setRevenueType("");
  };

  return (
    <div className="admin-tab space-y-4">
      <AdminPageHeader
        title="Dòng tiền & doanh thu sàn"
        description="Tra cứu tổng quan tài chính, doanh thu, giao dịch ví và yêu cầu rút theo phân trang backend."
        badge={`${totalCount} bản ghi`}
        actions={
          <Button
            onClick={() => {
              void loadOverview();
              void loadData();
            }}
            loading={loading || overviewLoading}
            icon={<RefreshCw size={14} aria-hidden="true" />}
          >
            Làm mới
          </Button>
        }
      />

      {overview && (
        <section className="space-y-3" aria-label="Tổng quan tài chính toàn sàn">
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[#e4e7ec] bg-[#e4e7ec] sm:grid-cols-2 xl:grid-cols-4">
            <div className="bg-white px-4 py-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Tổng tiền ngân hàng (TK 1010)
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#001743]">
                {formatVnd(overview.totalBankBalance)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Khả dụng ví: {formatVnd(overview.userObligations.userAvailableBalance)}
              </p>
            </div>

            <div className="bg-white px-4 py-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Nghĩa vụ khách hàng (2010+2020+2030)
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#001743]">
                {formatVnd(overview.userObligations.totalCustomerFunds)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Khóa cọc: {formatVnd(overview.userObligations.userLockedBalance)} · Escrow: {formatVnd(overview.userObligations.platformEscrowBalance)}
              </p>
            </div>

            <div className="bg-white px-4 py-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Lợi nhuận sàn khả dụng
              </p>
              <p className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700">
                {formatVnd(overview.platformRevenue.availableProfitForWithdrawal)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Thu gộp: {formatVnd(overview.platformRevenue.totalGrossRevenue)} · Đã rút: {formatVnd(overview.platformRevenue.totalProfitWithdrawn)}
              </p>
            </div>

            <div className="bg-white px-4 py-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Điều chỉnh quản trị ròng (TK 5010)
              </p>
              <p className={`mt-1 font-mono text-base font-bold tabular-nums ${
                overview.totalAdminAdjustment === 0
                  ? "text-slate-700"
                  : overview.totalAdminAdjustment > 0
                    ? "text-amber-700"
                    : "text-rose-700"
              }`}>
                {formatVnd(overview.totalAdminAdjustment)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Phí sàn: {formatVnd(overview.platformRevenue.totalFeeRevenueCollected)} · Phạt cọc: {formatVnd(overview.platformRevenue.totalPenaltyRevenueCollected)}
              </p>
            </div>
          </div>

          <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            overview.integrity.isAccountingEquationBalanced && overview.integrity.isChainValid
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
              : "border-rose-200 bg-rose-50/70 text-rose-800"
          }`}>
            <div className="flex items-center gap-2 font-semibold">
              {overview.integrity.isAccountingEquationBalanced && overview.integrity.isChainValid ? (
                <ShieldCheck size={15} className="shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle size={15} className="shrink-0 text-rose-600" />
              )}
              <span>
                Phương trình kế toán (1010 + 5010 = Khách hàng + Lợi nhuận):{" "}
                {overview.integrity.isAccountingEquationBalanced ? "Cân bằng" : "Mất cân bằng"} ·{" "}
                Chuỗi sổ cái: {overview.integrity.isChainValid ? "Hợp lệ" : "Bất thường"}
              </span>
            </div>
            <span className="text-[11px] opacity-80">
              Kiểm toán lúc: {new Date(overview.integrity.lastAuditedAt).toLocaleString("vi-VN")}
            </span>
          </div>
        </section>
      )}

      <AdminFilterBar>
        <Segmented<ViewMode>
          block
          className="mb-4 max-w-2xl"
          value={mode}
          onChange={changeMode}
          options={[{ value: "REVENUE", label: "Doanh thu sàn" }, { value: "TRANSACTIONS", label: "Giao dịch ví" }, { value: "WITHDRAWALS", label: "Yêu cầu rút" }]}
        />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="admin-filter-field xl:col-span-2"><span>Tìm kiếm</span><Input allowClear value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="Mã chứng từ hoặc nội dung" /></label>
          {mode === "REVENUE" ? (
            <label className="admin-filter-field xl:col-span-2"><span>Nguồn doanh thu</span><Select allowClear value={revenueType || undefined} placeholder="Tất cả nguồn doanh thu" onChange={(value) => { setRevenueType(value || ""); setPageIndex(1); }} options={[{ value: "ESCROW_RELEASE", label: "Phí giao dịch Escrow" }, { value: "AUCTION_DEPOSIT_FORFEITED", label: "Tịch thu cọc" }, { value: "ADMIN_PROFIT_WITHDRAW", label: "Admin rút doanh thu" }]} /></label>
          ) : (
            <>
              <label className="admin-filter-field"><span>User ID</span><Input allowClear value={userId} onChange={(event) => { setUserId(event.target.value); setPageIndex(1); }} /></label>
              <label className="admin-filter-field"><span>Wallet ID</span><Input allowClear value={walletId} onChange={(event) => { setWalletId(event.target.value); setPageIndex(1); }} /></label>
              <label className="admin-filter-field"><span>Trạng thái</span><Select allowClear value={status || undefined} placeholder="Tất cả trạng thái" onChange={(value) => { setStatus(value || ""); setPageIndex(1); }} options={[{ value: "PENDING", label: "Đang xử lý" }, { value: "SUCCESS", label: "Thành công" }, { value: "FAILED", label: "Thất bại" }]} /></label>
              <label className="admin-filter-field"><span>Số tiền từ</span><InputNumber min={0} value={minAmount} onChange={(value) => { setMinAmount(value); setPageIndex(1); }} formatter={(value) => new Intl.NumberFormat("vi-VN").format(Number(value || 0))} /></label>
              <label className="admin-filter-field"><span>Số tiền đến</span><InputNumber min={0} value={maxAmount} onChange={(value) => { setMaxAmount(value); setPageIndex(1); }} formatter={(value) => new Intl.NumberFormat("vi-VN").format(Number(value || 0))} /></label>
            </>
          )}
        </div>
      </AdminFilterBar>

      <AdminDataTable<FinancialRow>
        rowKey="id"
        loading={loading}
        columns={columns}
        dataSource={rows}
        pagination={{ current: pageIndex, pageSize, total: totalCount, onChange: (page, size) => { setPageIndex(page); setPageSize(size); } }}
      />
    </div>
  );
}
