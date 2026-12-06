import type { BaseQueryFilter, DisputeTicketSortBy } from "./common";

export type DisputeStatus =
  | "OPEN"
  | "INVESTIGATING"
  | "RESOLVED_FAVOR_SELLER"
  | "RESOLVED_FAVOR_BUYER"
  | "REJECTED";

export interface DisputeTicketDto {
  id: string;
  tradeTransactionId: string;
  complainantId: string;
  complainantName: string;
  reason: string;
  status: DisputeStatus;
  resolvedByAdminId?: string | null;
  adminResolutionNotes?: string | null;
  createdDate: string;
  category: string;
  version: number;
  updatedAt: string;
  serverTimeUtc: string;
  tradeTransactionCode?: string;
  assignedToUserId?: string | null;
  assignedToDisplayName?: string | null;
  claimedAt?: string | null;
  reviewDueAt?: string | null;
  isOverdue: boolean;
  isPriority: boolean;
  priorityReason?: string | null;
  resolvedAt?: string | null;
  capabilities: { canClaim: boolean; canResolve: boolean; canReassign: boolean; canUnassign: boolean; canSetPriority: boolean; canAddNote: boolean; canAddEvidence: boolean };
  hold?: DisputeHold | null;
  proofs: DisputeEvidence[];
}

export interface CreateDisputeRequest {
  tradeTransactionId: string;
  reason: string;
  category?: string;
  createRequestId?: string;
  assetIds?: string[];
}

export interface ResolveDisputeRequest {
  resolutionStatus: "RESOLVED_FAVOR_SELLER" | "RESOLVED_FAVOR_BUYER" | "REJECTED";
  resolutionNotes: string;
  expectedVersion: number;
}

export interface DisputeHold { id: string; ticketId: string; tradeId: string; version: number; heldAtUtc: string; isActive: boolean; canResume: boolean; releaseReason?: string | null }
export interface DisputeEvidence { id: string; uploadedByUserId: string; uploadedAtUtc: string; fileName: string; contentType: string; size: number; description?: string; contentUrl: string }
export interface DisputeEvent { id: string; action: string; reason?: string; occurredAtUtc: string; ticketVersion: number; actorDisplayName?: string; isInternal: boolean }
export interface DisputeEligibility { canCreateDispute: boolean; reason?: string; existingDisputeId?: string; isOnHold: boolean }
export interface DisputeMutation { expectedVersion?: number; assigneeUserId?: string; reason?: string; reviewDueAt?: string; isPriority?: boolean; requestId?: string; assetIds?: string[] }

export interface DisputeFilter extends BaseQueryFilter<DisputeTicketSortBy> {
  status?: DisputeStatus | string;
  tradeId?: string;
}
