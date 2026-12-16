export type ProfileTab =
  | "overview"
  | "ekyc"
  | "auctions"
  | "bids"
  | "settlements"
  | "transactions"
  | "contracts"
  | "settings";

export interface OwnedSim {
  id: string;
  simNumber: string;
  carrier: string;
  carrierLogo?: string;
  carrierCode?: string;
  simType: "Trả trước" | "Trả sau";
  acquiredFrom: "PLATFORM_AUCTION" | "PERSONAL_IMPORT";
  ownershipStatus: "VERIFIED_OWNER" | "UNVERIFIED";
  simStatus?: string;
  estimatedValue: number;
  createdDate: string;
  hasActiveAuction?: boolean;
  activeAuctionId?: string;
  formatRhythmId?: string;
  formatRhythmName?: string;
  phonePrefixId?: string;
  categoryNames?: string[];
}

export interface OwnedSimLifecycleMeta {
  label: string;
  canCreateAuction: boolean;
  canMutate: boolean;
  badgeCls: string;
}

export function getOwnedSimLifecycleMeta(
  sim: Pick<OwnedSim, "simStatus" | "hasActiveAuction">
): OwnedSimLifecycleMeta {
  if (sim.hasActiveAuction || sim.simStatus === "IN_AUCTION") {
    return {
      label: "Đang đấu giá",
      canCreateAuction: false,
      canMutate: false,
      badgeCls: "bg-indigo-50/80 text-indigo-700 border-indigo-200",
    };
  }
  if (sim.simStatus === "TRANSFERRED") {
    return {
      label: "Đã chuyển nhượng",
      canCreateAuction: false,
      canMutate: false,
      badgeCls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (sim.simStatus === "TRANSFERRING") {
    return {
      label: "Đang chuyển nhượng",
      canCreateAuction: false,
      canMutate: false,
      badgeCls: "bg-amber-50 text-amber-700 border-amber-200",
    };
  }
  if (sim.simStatus === "SUSPENDED") {
    return {
      label: "Đang đình chỉ",
      canCreateAuction: false,
      canMutate: false,
      badgeCls: "bg-rose-50 text-rose-700 border-rose-200",
    };
  }
  return {
    label: "Trong kho cá nhân",
    canCreateAuction: true,
    canMutate: true,
    badgeCls: "bg-slate-100 text-slate-600 border-slate-200",
  };
}
