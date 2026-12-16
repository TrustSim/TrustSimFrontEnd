"use client";

import React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { StaffOverviewTab } from "@/components/staff/StaffOverviewTab";
import { AdminSimsTab } from "@/components/admin/AdminSimsTab";
import AdminTransferReviewTab from "@/components/admin/AdminTransferReviewTab";
import AdminDisputesTab from "@/components/admin/AdminDisputesTab";
import ChatWorkspace from "@/components/chat/ChatWorkspace";
import AdminEscrowTab from "@/components/admin/AdminEscrowTab";
import { usePortalAuth } from "@/components/auth/PortalRoleGuard";
import { canAccessPortal, isStaffTabAllowed } from "@/services/adminRbac";

export default function StaffPortalPage() {
  const searchParams = useSearchParams();
  const { verifiedRole } = usePortalAuth();
  const currentTab = searchParams?.get("tab") || "overview";

  const allowed =
    canAccessPortal(verifiedRole, "staff") && isStaffTabAllowed(currentTab);

  if (!allowed) {
    return (
      <div className="rounded-xl border border-rose-200 bg-white p-8 text-center space-y-3">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-[#C5162E]">
          <ShieldAlert size={22} />
        </div>
        <h2 className="text-base font-bold text-[#001743]">
          Mục này không thuộc quyền hạn Nhân viên (Staff)
        </h2>
        <p className="text-xs text-slate-600">
          Bạn chỉ có thể truy cập Tổng quan vận hành, Quản lý SIM, Kiểm duyệt chuyển nhượng,
          Khiếu nại, Hộp thư hỗ trợ và Giao dịch Ký quỹ.
        </p>
        <Link
          href="/staff"
          className="inline-flex items-center rounded-lg bg-[#001743] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0b2a6b]"
        >
          Về Tổng quan Nhân viên
        </Link>
      </div>
    );
  }

  return (
    <div>
      {currentTab === "overview" && <StaffOverviewTab />}
      {currentTab === "sims" && <AdminSimsTab />}
      {currentTab === "transfer-review" && <AdminTransferReviewTab />}
      {currentTab === "disputes" && (
        <AdminDisputesTab ticketId={searchParams?.get("ticketId") || undefined} />
      )}
      {currentTab === "support-chat" && <ChatWorkspace staff />}
      {currentTab === "transactions" && <AdminEscrowTab />}
    </div>
  );
}
