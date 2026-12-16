"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { authService } from "@/services/authService";
import { USER_SESSION_KEY } from "@/services/authSession";
import {
  canAccessPortal,
  getDefaultPortalHome,
  getPortalRoleLabel,
  normalizePortalRole,
  type PortalKind,
  type PortalRole,
} from "@/services/adminRbac";
import type { AuthResponseDto, UserProfileDto } from "@/types/auth";

interface PortalAuthContextValue {
  user: AuthResponseDto | null;
  profile: UserProfileDto | null;
  verifiedRole: PortalRole;
}

const PortalAuthContext = createContext<PortalAuthContextValue>({
  user: null,
  profile: null,
  verifiedRole: "",
});

export function usePortalAuth(): PortalAuthContextValue {
  return useContext(PortalAuthContext);
}

type GuardState =
  | { status: "checking" }
  | { status: "authorized"; user: AuthResponseDto; profile: UserProfileDto; role: PortalRole }
  | { status: "forbidden"; role: PortalRole; reason: string }
  | { status: "error"; message: string };

interface PortalRoleGuardProps {
  portal: PortalKind;
  children: React.ReactNode;
}

function syncSessionWithServerProfile(profile: UserProfileDto): AuthResponseDto | null {
  if (typeof window === "undefined") return null;

  const existing = authService.getUser();
  const nextUser: AuthResponseDto = {
    userId: profile.userAccountId || profile.id || existing?.userId || "",
    userName: profile.userName || existing?.userName || "",
    email: profile.email || existing?.email || "",
    fullName: profile.fullName || existing?.fullName || "",
    phoneNumber: profile.phoneNumber || existing?.phoneNumber || "",
    role: profile.role,
    avatarImg: profile.avatarImg ?? existing?.avatarImg,
    token: existing?.token || authService.getToken() || "",
    expiresAt: existing?.expiresAt || "",
  };

  if (existing?.role !== profile.role || existing?.fullName !== profile.fullName) {
    localStorage.setItem(USER_SESSION_KEY, JSON.stringify(nextUser));
    window.dispatchEvent(new Event("trustsim_auth_change"));
  }

  return nextUser;
}

export function PortalRoleGuard({ portal, children }: PortalRoleGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [guardState, setGuardState] = useState<GuardState>({ status: "checking" });
  const currentTargetRef = React.useRef("/");

  useEffect(() => {
    const query = searchParams?.toString();
    currentTargetRef.current = `${pathname || "/"}${query ? `?${query}` : ""}`;
  }, [pathname, searchParams]);

  const redirectToLogin = useCallback(() => {
    router.replace(`/login?redirect=${encodeURIComponent(currentTargetRef.current)}`);
  }, [router]);

  const verifyAccess = useCallback(async () => {
    const storedUser = authService.getUser();
    const storedToken = authService.getToken();

    if (!storedUser && !storedToken) {
      setGuardState({ status: "checking" });
      redirectToLogin();
      return;
    }

    try {
      const profile = await authService.getProfile();
      if (profile.isActive === false) {
        authService.clearSession();
        redirectToLogin();
        return;
      }

      const verifiedRole = normalizePortalRole(profile.role);
      const syncedUser = syncSessionWithServerProfile(profile);

      if (!canAccessPortal(verifiedRole, portal)) {
        const reason =
          portal === "admin" && verifiedRole === "CONSULTANT"
            ? "Khu vực Quản trị Hệ thống chỉ dành riêng cho Quản trị viên (ADMIN). Tài khoản Nhân viên (Staff) vui lòng làm việc tại Cổng Nhân Viên."
            : "Tài khoản của bạn không có quyền truy cập vào khu vực quản trị nội bộ này.";

        setGuardState({
          status: "forbidden",
          role: verifiedRole,
          reason,
        });
        return;
      }

      if (!syncedUser) {
        redirectToLogin();
        return;
      }

      setGuardState({
        status: "authorized",
        user: syncedUser,
        profile,
        role: verifiedRole,
      });
    } catch (error) {
      const statusCode = (error as { status?: number })?.status;
      if (statusCode === 401 || (error instanceof Error && error.name === "SessionExpiredError")) {
        authService.clearSession();
        redirectToLogin();
        return;
      }

      if (statusCode === 403) {
        setGuardState({
          status: "forbidden",
          role: normalizePortalRole(authService.getUser()?.role),
          reason: "Phiên làm việc không đủ quyền truy cập khu vực này.",
        });
        return;
      }

      setGuardState({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "Không thể xác minh quyền truy cập từ máy chủ.",
      });
    }
  }, [portal, redirectToLogin]);

  useEffect(() => {
    void verifyAccess();

    const handleSessionChange = () => {
      void verifyAccess();
    };

    window.addEventListener("trustsim_auth_change", handleSessionChange);
    window.addEventListener("storage", handleSessionChange);

    return () => {
      window.removeEventListener("trustsim_auth_change", handleSessionChange);
      window.removeEventListener("storage", handleSessionChange);
    };
  }, [verifyAccess]);

  if (guardState.status === "checking") {
    return (
      <div className="min-h-screen bg-[#f7f8fd] flex flex-col items-center justify-center gap-3 px-4 text-center">
        <Loader2 size={24} className="animate-spin text-[#001743]" />
        <p className="text-xs font-medium text-slate-600">
          Đang xác thực quyền truy cập hệ thống...
        </p>
      </div>
    );
  }

  if (guardState.status === "error") {
    return (
      <div className="min-h-screen bg-[#f7f8fd] flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-xl border border-[#e2e7f2] bg-white p-6 text-center shadow-xs space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <ShieldAlert size={22} />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-bold text-[#001743]">
              Không thể xác thực phiên làm việc
            </h1>
            <p className="text-xs leading-relaxed text-slate-600">
              {guardState.message}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void verifyAccess()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#001743] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0b2a6b] cursor-pointer"
            >
              <RefreshCw size={14} />
              Thử xác minh lại
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft size={14} />
              Về trang chủ
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (guardState.status === "forbidden") {
    const safeHome = getDefaultPortalHome(guardState.role);
    const homeLabel =
      guardState.role === "CONSULTANT"
        ? "Về Cổng Nhân Viên (/staff)"
        : "Về trang chủ sàn đấu giá";

    return (
      <div className="min-h-screen bg-[#f7f8fd] flex items-center justify-center px-4">
        <div className="w-full max-w-lg rounded-xl border border-rose-200 bg-white p-7 text-center shadow-xs space-y-4">
          <div className="mx-auto flex h-13 w-13 items-center justify-center rounded-full bg-rose-50 text-[#C5162E]">
            <ShieldAlert size={26} />
          </div>
          <div className="space-y-2">
            <div className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700">
              403 · Quyền hiện tại: {getPortalRoleLabel(guardState.role)}
            </div>
            <h1 className="text-lg font-bold text-[#001743]">
              Không có quyền truy cập khu vực này
            </h1>
            <p className="text-xs leading-relaxed text-slate-600">
              {guardState.reason}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Link
              href={safeHome}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#001743] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0b2a6b]"
            >
              <ArrowLeft size={14} />
              {homeLabel}
            </Link>
            {guardState.role === "CONSULTANT" && (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Về trang chủ
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <PortalAuthContext.Provider
      value={{
        user: guardState.user,
        profile: guardState.profile,
        verifiedRole: guardState.role,
      }}
    >
      {children}
    </PortalAuthContext.Provider>
  );
}
