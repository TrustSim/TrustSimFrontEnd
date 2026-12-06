import { apiFetch } from "./apiClient";

export interface SigningEligibility {
  hasPin: boolean;
  hasActiveSignature: boolean;
  canParticipateInAuction: boolean;
  activeSignatureId?: string;
  activeSignatureName?: string;
  requireHandwrittenMatch: boolean;
}

export async function getSigningEligibility(): Promise<SigningEligibility> {
  const response = await apiFetch<SigningEligibility>("/Users/me/signing-eligibility");
  if (!response.success || !response.data) throw new Error(response.message || "Không thể kiểm tra điều kiện ký hợp đồng.");
  return response.data;
}
