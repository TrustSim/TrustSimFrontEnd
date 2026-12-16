export type PortalRole = "ADMIN" | "CONSULTANT" | "USER" | "";
export type PortalKind = "admin" | "staff";

export const STAFF_ALLOWED_TABS = [
  "overview",
  "sims",
  "transfer-review",
  "disputes",
  "support-chat",
  "transactions",
] as const;

export type StaffTabId = (typeof STAFF_ALLOWED_TABS)[number];

export const ADMIN_ALLOWED_TABS = [
  "dashboard",
  "sims",
  "auctions",
  "categories",
  "carriers",
  "transactions",
  "finance",
  "ledger",
  "wallets",
  "customers",
  "staff",
  "users",
  "transfer-review",
  "disputes",
  "support-chat",
  "documents",
  "audit-logs",
  "anomalies",
  "settings",
] as const;

export type AdminTabId = (typeof ADMIN_ALLOWED_TABS)[number];

const ADMIN_TAB_SET = new Set<string>(ADMIN_ALLOWED_TABS);
const STAFF_TAB_SET = new Set<string>(STAFF_ALLOWED_TABS);

export function normalizePortalRole(role: unknown): PortalRole {
  if (role === 1 || role === "1") return "ADMIN";
  if (role === 2 || role === "2") return "CONSULTANT";
  if (role === 0 || role === "0") return "USER";

  const upper = String(role || "")
    .trim()
    .toUpperCase();

  if (upper === "ADMIN") return "ADMIN";
  if (upper === "CONSULTANT" || upper === "STAFF") return "CONSULTANT";
  if (upper === "USER") return "USER";
  return "";
}

export function isAdminRole(role: unknown): boolean {
  return normalizePortalRole(role) === "ADMIN";
}

export function isStaffRole(role: unknown): boolean {
  return normalizePortalRole(role) === "CONSULTANT";
}

export function canAccessPortal(role: unknown, portal: PortalKind): boolean {
  const normalized = normalizePortalRole(role);
  if (portal === "admin") {
    return normalized === "ADMIN";
  }
  return normalized === "CONSULTANT" || normalized === "ADMIN";
}

export function isStaffTabAllowed(tab: string | null | undefined): tab is StaffTabId {
  const target = (tab || "overview").trim();
  return STAFF_TAB_SET.has(target);
}

export function isAdminTabAllowed(tab: string | null | undefined): tab is AdminTabId {
  const target = (tab || "dashboard").trim();
  return ADMIN_TAB_SET.has(target);
}

export function getDefaultPortalHome(role: unknown): string {
  const normalized = normalizePortalRole(role);
  if (normalized === "ADMIN") return "/admin";
  if (normalized === "CONSULTANT") return "/staff";
  return "/";
}

export function getPortalRoleLabel(role: unknown): string {
  const normalized = normalizePortalRole(role);
  if (normalized === "ADMIN") return "Quản trị viên (ADMIN)";
  if (normalized === "CONSULTANT") return "Nhân viên vận hành (STAFF)";
  if (normalized === "USER") return "Khách hàng (USER)";
  return "Không xác định";
}

export function resolvePostLoginRedirect(role: unknown, requestedRedirect?: string | null): string {
  const normalized = normalizePortalRole(role);
  const fallback = getDefaultPortalHome(normalized);

  if (!requestedRedirect) return fallback;

  let decoded = requestedRedirect;
  try {
    decoded = decodeURIComponent(requestedRedirect);
  } catch {
    return fallback;
  }

  // Only allow safe same-origin relative paths
  if (!decoded.startsWith("/") || decoded.startsWith("//")) {
    return fallback;
  }

  const pathname = decoded.split("?")[0] || "/";
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (normalized === "ADMIN") return decoded;
    if (normalized === "CONSULTANT") return "/staff";
    return "/";
  }

  if (pathname === "/staff" || pathname.startsWith("/staff/")) {
    if (normalized === "ADMIN" || normalized === "CONSULTANT") return decoded;
    return "/";
  }

  return decoded;
}
