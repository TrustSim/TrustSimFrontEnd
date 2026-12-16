"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Menu } from "lucide-react";
import { App as AntApp, ConfigProvider } from "antd";
import viVN from "antd/locale/vi_VN";
import AdminSidebar from "@/components/admin/AdminSidebar";
import { AuthSessionGuard } from "@/components/auth/AuthSessionGuard";
import { PortalRoleGuard, usePortalAuth } from "@/components/auth/PortalRoleGuard";
import { NotificationDropdown, UserMenuDropdown } from "@/components/layout/Navbar";
import type { PortalKind } from "@/services/adminRbac";

function PortalShellInner({
  portal,
  children,
}: {
  portal: PortalKind;
  children: React.ReactNode;
}) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { user, verifiedRole } = usePortalAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const routeTab = pathname?.split("/")[2];
  const defaultTab = portal === "staff" ? "overview" : "dashboard";
  const currentTab = searchParams?.get("tab") || routeTab || defaultTab;

  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) setCollapsed(true);
  }, []);

  useEffect(() => {
    const handleSidebarAutoCollapse = (e: Event) => {
      if (window.innerWidth < 1024) return;
      const detail = (e as CustomEvent<{ collapsed?: boolean }>).detail;
      if (typeof detail?.collapsed === "boolean") {
        setCollapsed(detail.collapsed);
      }
    };
    window.addEventListener("trustsim_admin_sidebar_collapse", handleSidebarAutoCollapse);
    return () => {
      window.removeEventListener("trustsim_admin_sidebar_collapse", handleSidebarAutoCollapse);
    };
  }, []);

  return (
    <div className="admin-shell min-h-screen flex text-[#001743] font-sans antialiased overflow-x-hidden">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/45 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}
      <AdminSidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((value) => !value)}
        currentTab={currentTab}
        userRole={verifiedRole}
        portalMode={portal}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div
        className={`admin-main flex min-h-screen min-w-0 w-full max-w-full flex-1 flex-col transition-[margin] duration-200 ${
          collapsed ? "lg:ml-[68px]" : "lg:ml-[248px]"
        }`}
      >
        <header className="admin-topbar sticky top-0 z-30 flex h-[60px] items-center justify-between border-b px-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-md p-2 text-[#001743] hover:bg-[#eaf0ff]"
              aria-label={portal === "staff" ? "Mở danh mục nhân viên" : "Mở danh mục quản trị"}
            >
              <Menu size={19} strokeWidth={1.8} />
            </button>
            <span
              className={`hidden sm:inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                portal === "staff"
                  ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                  : "bg-[#eef2ff] text-[#001743] border border-[#d5dbeb]"
              }`}
            >
              {portal === "staff" ? "Cổng Nhân Viên Vận Hành" : "Trung Tâm Quản Trị (ADMIN)"}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {portal === "staff" && verifiedRole === "ADMIN" && (
              <Link
                href="/admin"
                className="hidden md:inline-flex items-center rounded-md border border-[#d5dbeb] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#001743] hover:bg-[#f1f4fc]"
              >
                Sang Quản Trị Admin
              </Link>
            )}
            <NotificationDropdown />
            {user && <UserMenuDropdown user={user} isAdmin={verifiedRole === "ADMIN"} />}
          </div>
        </header>
        <main className="admin-content mx-auto w-full max-w-[1680px] min-w-0 flex-1 px-3 py-4 sm:px-5 sm:py-5 lg:px-7 lg:py-7">
          {children}
        </main>
      </div>
    </div>
  );
}

export function PortalShell({
  portal,
  children,
}: {
  portal: PortalKind;
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f7f8fd] flex items-center justify-center text-xs text-slate-500">
          {portal === "staff" ? "Đang tải cổng nhân viên…" : "Đang tải giao diện quản trị…"}
        </div>
      }
    >
      <AuthSessionGuard>
        <PortalRoleGuard portal={portal}>
          <ConfigProvider
            locale={viVN}
            theme={{
              token: {
                colorPrimary: "#001743",
                colorInfo: "#4C5FD5",
                colorSuccess: "#15803D",
                colorWarning: "#B45309",
                colorError: "#C5162E",
                colorText: "#0B1630",
                colorTextHeading: "#001743",
                colorTextSecondary: "#5B6477",
                colorBorder: "#D5DBEB",
                colorBorderSecondary: "#E7EBF5",
                colorBgLayout: "#F7F8FD",
                colorBgContainer: "#FFFFFF",
                borderRadius: 8,
                controlHeight: 40,
                fontFamily: "var(--font-inter), Inter, sans-serif",
                fontSize: 13,
                motionDurationFast: "0.12s",
                motionDurationMid: "0.18s",
              },
              components: {
                Table: {
                  headerBg: "#F3F5FB",
                  headerColor: "#52617B",
                  borderColor: "#E7EBF5",
                  rowHoverBg: "#F4F6FC",
                  cellPaddingBlockSM: 11,
                  cellPaddingInlineSM: 14,
                },
                Button: { fontWeight: 600, primaryShadow: "none" },
                Drawer: { paddingLG: 20 },
                Form: { itemMarginBottom: 16, labelColor: "#344054" },
                Pagination: { itemActiveBg: "#001743" },
                Tabs: { itemColor: "#667085", itemSelectedColor: "#001743", inkBarColor: "#4C5FD5" },
              },
            }}
          >
            <AntApp>
              <PortalShellInner portal={portal}>{children}</PortalShellInner>
            </AntApp>
          </ConfigProvider>
        </PortalRoleGuard>
      </AuthSessionGuard>
    </Suspense>
  );
}
