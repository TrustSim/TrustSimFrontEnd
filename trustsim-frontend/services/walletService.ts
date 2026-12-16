import { apiClient, apiFetch } from "./apiClient";
import type { ApiResponse } from "@/types/auth";
import type {
  WalletDto,
  WalletTransactionDto,
  DepositResponseDto,
  CreateDepositRequest,
  CreateWithdrawRequest,
  AdminWalletDetailDto,
  WalletTransactionFilter,
  AdminWalletFilter,
  AdminWalletListFilter,
  AdminLockWalletPayload,
  AdminFinancialOverviewDto,
  LedgerJournalDto,
  LedgerJournalFilter,
  LedgerIntegrityReportDto,
  PaymentIntentDto,
  UnifiedStatementFilter,
  UnifiedWalletTransactionDto,
  AdminWithdrawalFilter,
  AdminRevenueHistoryFilter,
} from "@/types/wallet";
import type { PagedResult } from "@/types/common";
import { withQuery } from "./queryParams";

const DEMO_DEPOSIT_STORAGE_KEY = "trustsim_demo_deposit_total";

function getDemoDepositTotal(): number {
  if (typeof window === "undefined") return 0;
  const value = Number.parseInt(localStorage.getItem(DEMO_DEPOSIT_STORAGE_KEY) || "0", 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function addDemoDeposit(amount: number): number {
  const nextTotal = getDemoDepositTotal() + amount;
  localStorage.setItem(DEMO_DEPOSIT_STORAGE_KEY, String(nextTotal));
  window.dispatchEvent(new CustomEvent("trustsim_demo_wallet_updated"));
  return nextTotal;
}

export const walletService = {
  // ─── User Wallet ──────────────────────────────────────────────────────────

  /** Lấy thông tin ví và số dư của tài khoản đang đăng nhập */
  async getMyWallet({ includeDemoDeposits = true } = {}): Promise<WalletDto> {
    const res = await apiFetch<WalletDto>("/Wallets/me");
    if (res.data) {
      // Demo-only overlay: không ghi dữ liệu giả lập vào backend.
      const demoAmount = includeDemoDeposits ? getDemoDepositTotal() : 0;
      if (demoAmount > 0) {
        return {
          ...res.data,
          availableBalance: res.data.availableBalance + demoAmount,
          totalBalance: res.data.totalBalance + demoAmount,
        };
      }
      return res.data;
    }
    throw new Error(res.message || "Không thể tải thông tin ví");
  },

  /** Lịch sử giao dịch ví cá nhân (có phân trang & lọc) */
  async getTransactions(
    filter: WalletTransactionFilter = {}
  ): Promise<PagedResult<WalletTransactionDto>> {
    const res = await apiFetch<PagedResult<WalletTransactionDto>>(
      withQuery("/Wallets/transactions", {
        ...filter,
        pageIndex: filter.pageIndex ?? 1,
        pageSize: filter.pageSize ?? 10,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải lịch sử giao dịch");
  },

  /** Sao kê hợp nhất giữa nạp/rút ví và toàn bộ biến động đấu giá, Escrow, bồi thường. */
  async getStatement(
    filter: UnifiedStatementFilter = {}
  ): Promise<PagedResult<UnifiedWalletTransactionDto>> {
    const res = await apiFetch<PagedResult<UnifiedWalletTransactionDto>>(
      withQuery("/Wallets/statement", {
        ...filter,
        pageIndex: filter.pageIndex ?? 1,
        pageSize: filter.pageSize ?? 10,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải sao kê ví hợp nhất");
  },

  /** Chi tiết một giao dịch ví */
  async getTransactionById(id: string): Promise<WalletTransactionDto> {
    const res = await apiFetch<WalletTransactionDto>(
      `/Wallets/transactions/${id}`
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không tìm thấy giao dịch");
  },

  /**
   * Tạo yêu cầu nạp tiền → Trả về VietQR QR code + cú pháp chuyển khoản SePay
   * @deprecated Dùng createDepositIntent thay thế để có Idempotency đảm bảo hơn
   */
  async createDeposit(data: CreateDepositRequest): Promise<DepositResponseDto> {
    const res = await apiFetch<DepositResponseDto>("/Wallets/deposit", {
      method: "POST",
      body: JSON.stringify(data),
    });
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tạo yêu cầu nạp tiền");
  },

  /**
   * [Idempotent] Tạo Payment Intent nạp tiền chuẩn Idempotent
   * → Endpoint: POST /api/Wallets/deposit-intent
   * → Dùng idempotencyKey để tránh tạo trùng lệnh nạp
   */
  async createDepositIntent(
    amount: number,
    idempotencyKey?: string
  ): Promise<PaymentIntentDto> {
    const key =
      idempotencyKey ||
      `DEP-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
    const res = await apiFetch<PaymentIntentDto>("/Wallets/deposit-intent", {
      method: "POST",
      body: JSON.stringify({ amount, idempotencyKey: key }),
    });
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tạo Payment Intent nạp tiền");
  },

  /** Rút tiền về tài khoản ngân hàng (instant, không cần duyệt) */
  async createWithdraw(
    data: CreateWithdrawRequest
  ): Promise<WalletTransactionDto> {
    const res = await apiFetch<WalletTransactionDto>("/Wallets/withdraw", {
      method: "POST",
      body: JSON.stringify(data),
    });
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể thực hiện rút tiền");
  },

  // ─── Admin Wallet ─────────────────────────────────────────────────────────

  /** [Admin] Danh sách ví người dùng + số dư */
  async adminGetWallets(
    filter: AdminWalletListFilter = {}
  ): Promise<PagedResult<AdminWalletDetailDto>> {
    const res = await apiFetch<PagedResult<AdminWalletDetailDto>>(
      withQuery("/Wallets/admin", {
        keyword: filter.keyword,
        status: filter.walletStatus,
        minBalance: filter.minBalance,
        maxBalance: filter.maxBalance,
        fromDate: filter.fromDate,
        toDate: filter.toDate,
        sortBy: filter.sortBy,
        sortOrder: filter.sortOrder,
        pageIndex: filter.pageIndex ?? 1,
        pageSize: filter.pageSize ?? 10,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải danh sách ví");
  },

  /** [Admin] Toàn bộ lịch sử giao dịch toàn sàn */
  async adminGetAllTransactions(
    filter: AdminWalletFilter = {}
  ): Promise<PagedResult<WalletTransactionDto>> {
    const res = await apiFetch<PagedResult<WalletTransactionDto>>(
      withQuery("/Wallets/admin/transactions", {
        ...filter,
        status: filter.status,
        pageIndex: filter.pageIndex ?? 1,
        pageSize: filter.pageSize ?? 10,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải lịch sử giao dịch");
  },

  /** [Admin] Danh sách yêu cầu rút tiền, hỗ trợ tra cứu theo người dùng và ví. */
  async adminGetWithdrawals(
    filter: AdminWithdrawalFilter = {}
  ): Promise<PagedResult<WalletTransactionDto>> {
    const res = await apiFetch<PagedResult<WalletTransactionDto>>(
      withQuery("/Wallets/admin/withdrawals", {
        ...filter,
        pageIndex: filter.pageIndex ?? 1,
        pageSize: filter.pageSize ?? 10,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải danh sách yêu cầu rút tiền");
  },

  /** [Admin] Báo cáo tổng quan tài chính toàn sàn (bao gồm totalAdminAdjustment) */
  async adminGetFinancialOverview(): Promise<AdminFinancialOverviewDto> {
    const res = await apiFetch<AdminFinancialOverviewDto>(
      "/Wallets/admin/financial/overview"
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải báo cáo tổng quan tài chính");
  },

  /** [Admin] Lịch sử doanh thu sàn với phân trang đã được backend tính đúng. */
  async adminGetRevenueHistory(
    filter: AdminRevenueHistoryFilter = {}
  ): Promise<PagedResult<LedgerJournalDto>> {
    const res = await apiFetch<PagedResult<LedgerJournalDto>>(
      withQuery("/Wallets/admin/financial/revenue-history", {
        ...filter,
        pageIndex: filter.pageIndex ?? 1,
        pageSize: filter.pageSize ?? 10,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải lịch sử doanh thu sàn");
  },

  /** [Admin] Đóng băng hoặc mở đóng băng ví (chỉ dùng cho ACTIVE <-> FROZEN) */
  async adminFreezeWallet(
    walletId: string,
    freeze: boolean
  ): Promise<ApiResponse<boolean>> {
    return apiFetch<boolean>(`/Wallets/admin/${walletId}/freeze`, {
      method: "PATCH",
      body: JSON.stringify({ freeze }),
    });
  },

  /** [Admin] Khóa toàn phần (LOCKED) hoặc mở khóa ví có kiểm tra đối soát sổ cái */
  async adminLockOrUnlockWallet(
    walletId: string,
    payload: AdminLockWalletPayload
  ): Promise<ApiResponse<boolean>> {
    return apiFetch<boolean>(`/Wallets/admin/${walletId}/lock`, {
      method: "PATCH",
      body: JSON.stringify({
        lock: payload.lock,
        reason: payload.reason.trim(),
        alsoLockUserAccount: payload.lock ? (payload.alsoLockUserAccount ?? false) : false,
        alsoUnlockUserAccount: !payload.lock ? (payload.alsoUnlockUserAccount ?? true) : true,
      }),
    });
  },

  /** [Admin] Điều chỉnh số dư ví thủ công (ghi nhận TK 5010 ADMIN_ADJUSTMENT) */
  async adminAdjustBalance(
    walletId: string,
    amount: number,
    reason: string
  ): Promise<ApiResponse<boolean>> {
    return apiFetch<boolean>(`/Wallets/admin/${walletId}/adjust-balance`, {
      method: "POST",
      body: JSON.stringify({
        amount,
        reason: reason.trim(),
      }),
    });
  },

  // ─── Admin Ledger (Sổ cái kế toán ghi kép) ───────────────────────────────

  /** [Admin] Danh sách chứng từ kế toán ghi kép (phân trang & lọc theo loại, ngày) */
  async adminGetLedgerJournals(
    filter: LedgerJournalFilter = {}
  ): Promise<PagedResult<LedgerJournalDto>> {
    const res = await apiFetch<PagedResult<LedgerJournalDto>>(
      withQuery("/Wallets/admin/ledger/journals", {
        ...filter,
        pageIndex: filter.pageIndex ?? 1,
        pageSize: filter.pageSize ?? 10,
      })
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải danh sách chứng từ");
  },

  /** [Admin] Chi tiết một chứng từ kế toán (Nợ/Có, Hash, Chữ ký số) */
  async adminGetLedgerJournalDetail(id: string): Promise<LedgerJournalDto> {
    const res = await apiFetch<LedgerJournalDto>(
      `/Wallets/admin/ledger/journals/${id}`
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không tìm thấy chứng từ");
  },

  /** [Admin] Báo cáo đối soát tài chính: Sổ cái kép vs Materialized Balance */
  async adminGetLedgerAudit(): Promise<LedgerIntegrityReportDto> {
    const res = await apiFetch<LedgerIntegrityReportDto>(
      "/Wallets/admin/ledger/audit"
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể tải báo cáo đối soát");
  },

  /** [Admin] Kiểm tra tính toàn vẹn chuỗi Hash SHA-256 + Chữ ký ECDsa */
  async adminVerifyLedgerChain(
    fromSequence = 1,
    limit = 10000
  ): Promise<LedgerIntegrityReportDto> {
    const res = await apiFetch<LedgerIntegrityReportDto>(
      `/Wallets/admin/ledger/verify-chain?fromSequence=${fromSequence}&limit=${limit}`,
      { method: "POST" }
    );
    if (res.data) return res.data;
    throw new Error(res.message || "Không thể kiểm tra chuỗi giao dịch");
  },

  /** [Admin] Xuất lịch sử giao dịch toàn sàn ra file Excel (.xlsx) */
  async adminExportTransactions(filter: AdminWalletFilter = {}): Promise<Blob> {
    const { pageIndex: _pageIndex, pageSize: _pageSize, ...exportFilter } = filter;
    const query = new URLSearchParams(Object.entries(exportFilter).filter(([, value]) => value !== undefined && value !== null && value !== "").map(([key, value]) => [key, String(value)])).toString();
    const response = await apiClient.get<Blob>(
      `/api/Wallets/admin/transactions/export${query ? `?${query}` : ""}`,
      { responseType: "blob" }
    );
    return response.data;
  },
};
