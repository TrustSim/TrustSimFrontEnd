import type React from "react";
import type { WalletStatus } from "@/types/wallet";

export interface WalletStatusMeta {
  status: WalletStatus;
  label: string;
  shortLabel: string;
  canDeposit: boolean;
  canWithdraw: boolean;
  canBid: boolean;
  canRegisterAuction: boolean;
  canCreateAuction: boolean;
  bannerText: string | null;
  badgeCls: string;
  dotCls: string;
  bannerCls: string;
  adminTone: "success" | "warning" | "danger";
}

const WALLET_STATUS_META_MAP: Record<WalletStatus, WalletStatusMeta> = {
  ACTIVE: {
    status: "ACTIVE",
    label: "Hoạt động",
    shortLabel: "Hoạt động",
    canDeposit: true,
    canWithdraw: true,
    canBid: true,
    canRegisterAuction: true,
    canCreateAuction: true,
    bannerText: null,
    badgeCls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotCls: "bg-emerald-500",
    bannerCls: "",
    adminTone: "success",
  },
  FROZEN: {
    status: "FROZEN",
    label: "Đang đóng băng",
    shortLabel: "Đóng băng",
    canDeposit: true,
    canWithdraw: false,
    canBid: true,
    canRegisterAuction: false,
    canCreateAuction: false,
    bannerText:
      "Ví đang bị đóng băng (đang tham gia phiên mua / chờ thanh toán tới bước ký hợp đồng, hoặc tạm đóng băng bởi quản trị viên). Không thể rút tiền, đăng ký mua phiên khác hoặc tạo phiên bán mới; vẫn có thể nạp tiền và đặt giá tại phiên hiện tại.",
    badgeCls: "bg-amber-50 text-amber-800 border-amber-200",
    dotCls: "bg-amber-500",
    bannerCls: "border-amber-200 bg-amber-50 text-amber-900",
    adminTone: "warning",
  },
  LOCKED: {
    status: "LOCKED",
    label: "Ví bị khóa toàn phần",
    shortLabel: "Bị khóa toàn phần",
    canDeposit: false,
    canWithdraw: false,
    canBid: false,
    canRegisterAuction: false,
    canCreateAuction: false,
    bannerText:
      "Ví tiền của bạn đang bị khóa toàn phần. Vui lòng liên hệ quản trị viên/hỗ trợ để kiểm tra.",
    badgeCls: "bg-rose-50 text-rose-700 border-rose-200",
    dotCls: "bg-rose-600",
    bannerCls: "border-rose-200 bg-rose-50 text-rose-900",
    adminTone: "danger",
  },
};

export function normalizeWalletStatus(status?: string | null): WalletStatus {
  const normalized = String(status || "ACTIVE").toUpperCase();
  if (normalized === "LOCKED") return "LOCKED";
  if (normalized === "FROZEN") return "FROZEN";
  return "ACTIVE";
}

export function getWalletStatusMeta(status?: string | null): WalletStatusMeta {
  return WALLET_STATUS_META_MAP[normalizeWalletStatus(status)];
}

export const WALLET_NAVY_CARD_STYLE: React.CSSProperties = {
  background:
    "radial-gradient(circle at 92% 12%, rgba(140, 156, 255, 0.28) 0%, transparent 48%), linear-gradient(145deg, #07142d, #001743 72%)",
  boxShadow: "0 12px 28px rgba(0, 23, 67, 0.16)",
};

export const WALLET_MODAL_HEAD_STYLE: React.CSSProperties = {
  background:
    "radial-gradient(45% 130% at 96% 0%, rgba(140, 156, 255, 0.18), transparent 72%), #ffffff",
};

export const WALLET_PRIMARY_BTN_STYLE: React.CSSProperties = {
  background: "linear-gradient(180deg, #0b2a6b, #001743)",
  boxShadow: "0 6px 16px rgba(0, 23, 67, 0.22)",
};

export const WALLET_FOCUS_RING =
  "focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[rgba(76,95,213,0.35)] focus-visible:outline-offset-2";

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(Math.max(0, Math.round(amount || 0)))} ₫`;
}

export function formatDateTimeVi(dateInput?: string | Date): string {
  const date = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(date.getTime())) return "Vừa xong";
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} · ${hh}:${min}`;
}

export function numberToVietnameseWords(amount: number): string {
  const n = Math.floor(Math.max(0, amount || 0));
  if (n === 0) return "Chưa nhập số tiền";

  const units = ["", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
  const scales = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ"];

  const readTriple = (triple: number, full: boolean): string => {
    const h = Math.floor(triple / 100);
    const t = Math.floor((triple % 100) / 10);
    const u = triple % 10;
    let out = "";

    if (h > 0 || full) {
      out += `${units[h]} trăm`;
      if (t === 0 && u > 0) out += " linh";
    }

    if (t > 1) {
      out += `${out ? " " : ""}${units[t]} mươi`;
      if (u === 1) out += " mốt";
      else if (u === 4) out += " tư";
      else if (u === 5) out += " lăm";
      else if (u > 0) out += ` ${units[u]}`;
    } else if (t === 1) {
      out += `${out ? " " : ""}mười`;
      if (u === 5) out += " lăm";
      else if (u > 0) out += ` ${units[u]}`;
    } else if (u > 0) {
      out += `${out ? " " : ""}${units[u]}`;
    }

    return out.trim();
  };

  const groups: number[] = [];
  let rem = n;
  while (rem > 0) {
    groups.push(rem % 1000);
    rem = Math.floor(rem / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue;
    const full = i < groups.length - 1;
    const scale = scales[i] ?? "";
    parts.push(`${readTriple(groups[i], full)}${scale ? ` ${scale}` : ""}`);
  }

  const sentence = `${parts.join(" ").trim()} đồng`;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
