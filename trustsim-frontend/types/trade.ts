import type { BaseQueryFilter, TradeTransactionSortBy } from "./common";
export type TradeTransactionStatus =
  | "PendingEscrow"
  | "PendingSignature"
  | "PendingTransfer"
  | "Completed"
  | "Cancelled_EscrowTimeout"
  | "Cancelled_SigningTimeout"
  | "Cancelled_TransferTimeout"
  | "Cancelled_ByAdmin"
  | "Disputed"
  | string;

export type EscrowStatus =
  | "PENDING_FUNDING"
  | "HELD"
  | "FROZEN"
  | "RELEASED"
  | "REFUNDED"
  | "CANCELLED"
  | string;

export interface TradeTransactionDto {
  id: string;
  tradeTransactionCode: string;
  auctionId?: string;
  buyerId: string;
  buyerName?: string;
  sellerId: string;
  sellerName?: string;
  simNumberId: string;
  simPhoneNumber: string;
  escrowAmount: number;
  status: TradeTransactionStatus;
  escrowStatus: EscrowStatus;
  escrowDeadline?: string | null;
  signingDeadline?: string | null;
  transferDeadline?: string | null;
  liquidationDeadline?: string | null;
  completedAt?: string | null;
  cancelledReason?: string;
  documentUrl?: string;
  documentHash?: string;
  blockchainTxHash?: string;
  contractStatus?: string;
  createdDate: string;
}

export interface CreateTradeTransactionRequest {
  sellerId: string;
  simNumberId: string;
  escrowAmount: number;
  auctionId?: string;
}

export interface TradeFilter extends BaseQueryFilter<TradeTransactionSortBy> {
  status?: TradeTransactionStatus;
  role?: "buyer" | "seller" | "all";
  buyerId?: string;
  sellerId?: string;
  minAmount?: number;
  maxAmount?: number;
}

export interface ContractPreviewDto {
  tradeId: string;
  tradeTransactionCode: string;
  htmlContent: string;
  buyerSigned: boolean;
  buyerSignedAt?: string | null;
  sellerSigned: boolean;
  sellerSignedAt?: string | null;
  isFullySigned: boolean;
  contractStatus: string;
  documentPdfUrl?: string | null;
  signingDeadline?: string | null;
  documentHash?: string | null;
  padesSignatureSerial?: string | null;
  padesSignatureHash?: string | null;
  tsaTimestamp?: string | null;
  tsaAuthority?: string | null;
  isAutoEnforced?: boolean;
  sealedAt?: string | null;
  buyerIp?: string | null;
  buyerAuthMethod?: string | null;
  sellerIp?: string | null;
  sellerAuthMethod?: string | null;
  simPhoneNumber?: string | null;
  escrowAmount?: number | null;
  buyerName?: string | null;
  sellerName?: string | null;
  winningNoticeUrl?: string | null;
  winningNoticeHash?: string | null;
  liquidationDocumentUrl?: string | null;
  liquidationDocumentHash?: string | null;
  liquidationSealedAt?: string | null;
  transferDeadline?: string | null;
  liquidationDeadline?: string | null;
}

export interface TransferProofImageDto {
  id: string;
  imageUrl: string;
  fileName?: string | null;
  contentType?: string | null;
  fileSizeBytes?: number | null;
  sortOrder: number;
}

export interface TransferProofDto {
  id: string;
  auctionId?: string;
  simTransferId?: string | null;
  imageUrl?: string;
  description?: string | null;
  proofStatus: string;
  verifiedByAdminId?: string | null;
  verifiedAt?: string | null;
  createdDate: string;
  proofType: 'SELLER_HANDOVER' | 'BUYER_RECEIPT' | string;
  rejectionReason?: string | null;
  submittedByUserId: string;
  withdrawnAt?: string | null;
  images: TransferProofImageDto[];
  version?: number;
  updatedAt?: string | null;
  assignedToUserId?: string | null;
  assignedToDisplayName?: string | null;
  claimedAt?: string | null;
  reviewDueAt?: string | null;
  isPriority?: boolean;
}

export type TransferProofQueueView = "UNASSIGNED" | "MINE" | "OVERDUE" | "PRIORITY";

export interface TransferProofReviewCapabilitiesDto {
  canClaim: boolean;
  canReview: boolean;
  canReassign: boolean;
  canUnassign: boolean;
  canSetPriority: boolean;
}

export interface TransferProofReviewStateDto {
  proofId: string;
  proofStatus: string;
  version: number;
  updatedAt: string;
  assignedToUserId?: string | null;
  assignedToDisplayName?: string | null;
  claimedAt?: string | null;
  reviewDueAt?: string | null;
  isPriority: boolean;
  priorityReason?: string | null;
  prioritySetAt?: string | null;
  isOverdue: boolean;
  serverTimeUtc: string;
  capabilities: TransferProofReviewCapabilitiesDto;
}

export interface TransferProofConflictDataDto {
  code?: string;
  latest?: TransferProofReviewStateDto;
}

export interface TransferProofReviewEventDto {
  id: string;
  transferProofId: string;
  actorUserId: string;
  actorDisplayName: string;
  action: string;
  reason?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  fromAssigneeUserId?: string | null;
  toAssigneeUserId?: string | null;
  oldReviewDueAt?: string | null;
  newReviewDueAt?: string | null;
  proofVersion: number;
  metadataJson?: string | null;
  occurredAtUtc: string;
}

export interface TransferProofQueueItemDto {
  proofId: string;
  auctionId: string;
  tradeId: string;
  tradeTransactionCode: string;
  auctionCode: string;
  simPhoneNumber: string;
  proofType: 'SELLER_HANDOVER' | 'BUYER_RECEIPT' | string;
  proofStatus: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  assignedToUserId?: string | null;
  assignedToDisplayName?: string | null;
  claimedAt?: string | null;
  reviewDueAt?: string | null;
  isPriority: boolean;
  priorityReason?: string | null;
  prioritySetAt?: string | null;
  isOverdue: boolean;
  imageCount: number;
  description?: string | null;
  submittedByUserId: string;
  submitterDisplayName: string;
  serverTimeUtc: string;
  capabilities: TransferProofReviewCapabilitiesDto;
}

export interface TransferProofQueueResponseDto {
  view: TransferProofQueueView | string;
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  serverTimeUtc: string;
  items: TransferProofQueueItemDto[];
}

export interface TransferProofEventsResponseDto {
  proofId: string;
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  serverTimeUtc: string;
  items: TransferProofReviewEventDto[];
}

export interface TransferProofReviewDetailDto {
  state: TransferProofReviewStateDto;
  auctionId: string;
  tradeId?: string | null;
  tradeTransactionCode?: string | null;
  auctionCode?: string | null;
  simPhoneNumber?: string | null;
  proofType: 'SELLER_HANDOVER' | 'BUYER_RECEIPT' | string;
  description?: string | null;
  rejectionReason?: string | null;
  submittedByUserId: string;
  submitterDisplayName: string;
  verifiedByAdminId?: string | null;
  verifiedAt?: string | null;
  withdrawnAt?: string | null;
  createdAt: string;
  images: TransferProofImageDto[];
  events: {
    items: TransferProofReviewEventDto[];
    pageIndex: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasPreviousPage?: boolean;
    hasNextPage?: boolean;
  };
}

export interface ReassignTransferProofRequest {
  assigneeUserId: string;
  reason: string;
  reviewDueAt?: string | null;
  expectedVersion?: number | null;
}

export interface UnassignTransferProofRequest {
  reason: string;
  expectedVersion?: number | null;
}

export interface SetTransferProofPriorityRequest {
  isPriority: boolean;
  reason: string;
  expectedVersion?: number | null;
}

export interface WithdrawTransferProofRequest {
  expectedVersion?: number | null;
  reason?: string | null;
}

export interface PendingTransferReviewDto {
  tradeId: string;
  tradeTransactionCode: string;
  simPhoneNumber: string;
  sellerId: string;
  sellerName: string;
  buyerId: string;
  buyerName: string;
  escrowAmount: number;
  simTransferStatus: string;
  sellerProofs: TransferProofDto[];
  buyerProofs: TransferProofDto[];
  hasApprovedSeller: boolean;
  hasApprovedBuyer: boolean;
  createdDate: string;
  liquidationDocumentUrl?: string | null;
  auctionId?: string;
  auctionCode?: string;
  auctionType?: string;
  auctionStatus?: string;
  winningPrice?: number;
  pendingSellerProofCount?: number;
  pendingBuyerProofCount?: number;
  pendingSellerImageCount?: number;
  pendingBuyerImageCount?: number;
}

export interface ReviewSimTransferProofRequest {
  isApproved: boolean;
  rejectionReason?: string | null;
  expectedVersion?: number | null;
}

export interface SimTransferDetailsDto {
  tradeId: string;
  tradeTransactionCode: string;
  simTransferId?: string;
  simTransferStatus: string;
  startAt?: string | null;
  deadline?: string | null;
  cancelledReason?: string | null;
  isSeller: boolean;
  isBuyer: boolean;
  canSubmitProof: boolean;
  canConfirmTransfer: boolean;
  hasPendingSellerProof: boolean;
  hasPendingBuyerProof: boolean;
  simPhoneNumber: string;
  proofs: TransferProofDto[];
  escrowAmount: number;
  escrowStatus: string;
  platformFeePercent: number;
  platformFeeAmount: number;
  netSellerPayout: number;
  completedAt?: string | null;
  message?: string | null;
}

export interface LiquidationPreviewDto {
  tradeId: string;
  tradeTransactionCode: string;
  htmlContent: string;
  liquidationDocumentUrl?: string | null;
  liquidationDocumentHash?: string | null;
  liquidationSealedAt?: string | null;
  isCompleted: boolean;
  simPhoneNumber: string;
  escrowAmount: number;
  buyerName: string;
  sellerName: string;
  transferDeadline?: string | null;
  liquidationDeadline?: string | null;
}

export interface SignContractResultDto {
  tradeId: string;
  tradeTransactionCode: string;
  signatureRole: "BUYER" | "SELLER" | string;
  signedAt: string;
  isFullySigned: boolean;
  contractStatus: string;
  message: string;
}

export interface VerifyContractIntegrityResponse {
  isValid: boolean;
  documentStatus: string;
  expectedDocumentHash?: string | null;
  providedSha256?: string | null;
  hashMatched: boolean;
  padesSignatureSerial?: string | null;
  padesSignatureHash?: string | null;
  tsaTimestamp?: string | null;
  tsaAuthority?: string | null;
  sealedAt?: string | null;
  isAutoEnforced: boolean;
  totalSignatures: number;
  message: string;
}
