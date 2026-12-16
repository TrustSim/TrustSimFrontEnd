import type {
  BaseQueryFilter,
  LedgerJournalSortBy,
  WalletSortBy,
  WalletTransactionSortBy,
} from "./common";
import type { RevenueHistoryQueryFilter } from "./api-filters";

// ─── Wallet DTOs ──────────────────────────────────────────────────────────────

export type WalletStatus = "ACTIVE" | "FROZEN" | "LOCKED";

export interface WalletDto {
  id: string;
  userAccountId: string;
  availableBalance: number;
  lockedBalance: number;
  totalBalance: number;
  walletStatus: WalletStatus;
  lockVersion: number;
  createdAt?: string;
  updatedAt?: string;
}

export type WalletTransactionType = "TOP_UP" | "WITHDRAW" | string;

export type TransactionStatus =
  | "PENDING"
  | "SUCCESS"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export interface WalletTransactionDto {
  id: string;
  walletId: string;
  transactionCode: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  description?: string;
  qrCodeUrl?: string;
  destinationBankCode?: string;
  destinationBankName?: string;
  destinationAccountNumberMasked?: string;
  destinationAccountHolderName?: string;
  transactionStatus: TransactionStatus;
  walletTransactionType: WalletTransactionType;
  createdAt: string;
  completedAt?: string;
  expiredAt?: string;
}

export interface DepositResponseDto {
  transactionId: string;
  transactionCode: string;
  amount: number;
  transferContent: string;
  qrCodeUrl: string;
  expiredAt: string;
}

export interface CreateDepositRequest {
  amount: number;
  note?: string;
  idempotencyKey?: string;
}

export interface CreateWithdrawRequest {
  amount: number;
  destinationBankCode: string;
  destinationBankName: string;
  destinationAccountNumber: string;
  destinationAccountHolderName: string;
  note?: string;
}

// ─── Admin Wallet DTOs ───────────────────────────────────────────────────────

export interface AdminWalletDetailDto {
  id: string;
  userAccountId: string;
  userName: string;
  email: string;
  fullName: string;
  availableBalance: number;
  lockedBalance: number;
  walletStatus: WalletStatus;
  isAdminFrozen?: boolean;
  frozenReason?: string | null;
  frozenAt?: string | null;
  createdDate: string;
}

export interface WalletTransactionFilter extends BaseQueryFilter<WalletTransactionSortBy> {
  type?: WalletTransactionType;
  status?: TransactionStatus;
  minAmount?: number;
  maxAmount?: number;
}

export interface AdminWalletListFilter extends BaseQueryFilter<WalletSortBy> {
  walletStatus?: WalletStatus;
  minBalance?: number;
  maxBalance?: number;
}

export interface AdminWalletFilter extends WalletTransactionFilter {
  keyword?: string;
  userId?: string;
  walletId?: string;
  walletStatus?: WalletStatus;
  minBalance?: number;
  maxBalance?: number;
}

export interface AdminLockWalletPayload {
  lock: boolean;
  reason: string;
  alsoLockUserAccount?: boolean;
  alsoUnlockUserAccount?: boolean;
}

export interface AdminFreezeWalletPayload {
  freeze: boolean;
}

export interface AdminAdjustBalancePayload {
  amount: number;
  reason: string;
}

export interface CustomerFundsBreakdownDto {
  userAvailableBalance: number;
  userLockedBalance: number;
  platformEscrowBalance: number;
  totalCustomerFunds: number;
}

export interface PlatformRevenueBreakdownDto {
  totalFeeRevenueCollected: number;
  totalPenaltyRevenueCollected: number;
  totalGrossRevenue: number;
  totalProfitWithdrawn: number;
  availableProfitForWithdrawal: number;
}

export interface FinancialIntegritySummaryDto {
  isAccountingEquationBalanced: boolean;
  isChainValid: boolean;
  lastAuditedAt: string;
}

export interface AdminFinancialOverviewDto {
  totalBankBalance: number;
  userObligations: CustomerFundsBreakdownDto;
  platformRevenue: PlatformRevenueBreakdownDto;
  totalAdminAdjustment: number;
  integrity: FinancialIntegritySummaryDto;
}

export interface UnifiedWalletTransactionDto {
  id: string;
  source: "WALLET" | "AUCTION" | string;
  transactionType: string;
  direction: "CREDIT" | "DEBIT" | "LOCK" | string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  status: string;
  referenceCode?: string;
  description?: string;
  createdAt: string;
}

export interface UnifiedStatementFilter extends BaseQueryFilter<WalletTransactionSortBy> {
  sourceType?: "WALLET" | "AUCTION" | "AUCTION_DEPOSIT" | "ESCROW" | "COMPENSATION";
  direction?: "CREDIT" | "DEBIT" | "LOCK";
  status?: "PENDING" | "SUCCESS" | "FAILED";
  transactionType?: string;
  minAmount?: number;
  maxAmount?: number;
}

export interface AdminWithdrawalFilter extends BaseQueryFilter<WalletTransactionSortBy> {
  userId?: string;
  walletId?: string;
  status?: "PENDING" | "SUCCESS" | "FAILED";
  minAmount?: number;
  maxAmount?: number;
}

export type AdminRevenueHistoryFilter = RevenueHistoryQueryFilter;

// ─── Ledger DTOs (aligned with backend response) ─────────────────────────────

/** Backend: LedgerEntryDto — một dòng bút toán Nợ/Có trong sổ cái */
export interface LedgerEntryDto {
  id: string;
  journalId: string;
  walletId?: string;
  /** Tên enum tài khoản kế toán (e.g. "USER_WALLET_1010") */
  accountType: string;
  accountTypeName: string;
  accountTypeCode: number;
  /** "DEBIT" | "CREDIT" */
  entryType: string;
  entryTypeName: string;
  /** Số tiền (luôn > 0, không phân biệt Nợ/Có) */
  amount: number;
  sequenceNumber: number;
  prevHash: string;
  entryHash: string;
  signature: string;
  createdAt: string;
  description?: string;
}

/** Backend: LedgerJournalDto — chứng từ kế toán ghi kép */
export interface LedgerJournalDto {
  id: string;
  journalCode: string;
  /** Enum string, e.g. "TOP_UP" | "WITHDRAW" | "ESCROW_LOCK" … */
  transactionType: string;
  transactionTypeName: string;
  referenceType?: string;
  referenceId?: string;
  idempotencyKey?: string;
  description?: string;
  /** Tổng giá trị giao dịch (Nợ = Có = totalAmount trong kế toán ghi kép) */
  totalAmount: number;
  status: string;
  statusName: string;
  signedHash?: string;
  postedAt: string;
  entries: LedgerEntryDto[];
}

/** Backend: AccountReconciliationDetail — đối soát từng tài khoản */
export interface AccountReconciliationDetail {
  accountCode: string;
  accountName: string;
  walletId?: string;
  ledgerCalculatedBalance: number;
  snapshotBalance: number;
  discrepancy: number;
  isBalanced: boolean;
}

export type LedgerAnomalyType =
  | "SEQUENCE_GAP"
  | "PREV_HASH_BROKEN"
  | "HASH_MISMATCH"
  | "SIGNATURE_INVALID"
  | "DOUBLE_ENTRY_UNBALANCED"
  | "JOURNAL_SIGNATURE_INVALID"
  | string;

/** Backend: ChainAnomalyDetail — chi tiết bất thường chuỗi hash */
export interface ChainAnomalyDetail {
  sequenceNumber: number;
  entryId: string;
  anomalyType: LedgerAnomalyType;
  description: string;
  expectedValue: string;
  actualValue: string;
}

/** Backend: LedgerIntegrityReportDto — báo cáo kiểm toán toàn vẹn */
export interface LedgerIntegrityReportDto {
  isChainValid: boolean;
  isSignatureValid: boolean;
  isBalanceReconciled: boolean;
  isAccountingEquationBalanced: boolean;
  hasFraudDetected: boolean;
  isFraudDetected: boolean;
  fraudStatus: string;
  fraudAlertMessage: string;
  totalEntriesScanned: number;
  totalJournalsScanned: number;
  auditedAt: string;
  executionTimeMs: number;
  anomalies: ChainAnomalyDetail[];
  reconciliations: AccountReconciliationDetail[];
}

export interface LedgerJournalFilter extends BaseQueryFilter<LedgerJournalSortBy> {
  transactionType?: string;
  minAmount?: number;
  maxAmount?: number;
}

// ─── Payment Intent ──────────────────────────────────────────────────────────

export interface PaymentIntentDto {
  intentId: string;
  transactionId: string;
  transactionCode: string;
  amount: number;
  transferContent: string;
  qrCodeUrl: string;
  status: string;
  expiredAt: string;
  idempotencyKey: string;
}
