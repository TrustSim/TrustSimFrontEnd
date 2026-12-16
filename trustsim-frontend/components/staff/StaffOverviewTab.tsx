"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  CreditCard,
  FileText,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { Button } from "antd";
import { AdminPageHeader } from "@/components/admin/AdminDataPrimitives";
import { usePortalAuth } from "@/components/auth/PortalRoleGuard";
import { chatService, type ChatConversation } from "@/services/chatService";
import { disputeService } from "@/services/disputeService";
import { getAdminSims } from "@/services/simService";
import { tradeService } from "@/services/tradeService";
import type { TradeTransactionDto, TransferProofQueueItemDto } from "@/types/trade";
import type { DisputeTicketDto } from "@/types/dispute";

interface StaffOverviewStats {
  pendingProofCount: number;
  myProofCount: number;
  unassignedDisputeCount: number;
  myDisputeCount: number;
  pendingSupportCount: number;
  activeTradeCount: number;
  totalSimCount: number;
  recentProofs: TransferProofQueueItemDto[];
  recentDisputes: DisputeTicketDto[];
  recentSupport: ChatConversation[];
  recentTrades: TradeTransactionDto[];
}

const INITIAL_STATS: StaffOverviewStats = {
  pendingProofCount: 0,
  myProofCount: 0,
  unassignedDisputeCount: 0,
  myDisputeCount: 0,
  pendingSupportCount: 0,
  activeTradeCount: 0,
  totalSimCount: 0,
  recentProofs: [],
  recentDisputes: [],
  recentSupport: [],
  recentTrades: [],
};

export function StaffOverviewTab() {
  const { profile } = usePortalAuth();
  const [stats, setStats] = useState<StaffOverviewStats>(INITIAL_STATS);
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [
        unassignedProofsRes,
        myProofsRes,
        unassignedDisputesRes,
        myDisputesRes,
        supportRes,
        tradesRes,
        simsRes,
      ] = await Promise.allSettled([
        tradeService.getProofReviewQueue({ view: "UNASSIGNED", pageIndex: 1, pageSize: 5 }),
        tradeService.getProofReviewQueue({ view: "MINE", pageIndex: 1, pageSize: 5 }),
        disputeService.queue("UNASSIGNED", 1),
        disputeService.queue("MINE", 1),
        chatService.list("SUPPORT"),
        tradeService.adminGetAllTrades({ pageIndex: 1, pageSize: 5 }),
        getAdminSims({ pageIndex: 1, pageSize: 1 }),
      ]);

      const supportItems =
        supportRes.status === "fulfilled" ? supportRes.value.items || [] : [];
      const pendingSupport = supportItems.filter(
        (c) => c.supportStatus === "PENDING"
      );

      const tradeItems =
        tradesRes.status === "fulfilled" ? tradesRes.value.items || [] : [];

      setStats({
        pendingProofCount:
          unassignedProofsRes.status === "fulfilled"
            ? unassignedProofsRes.value.totalCount
            : 0,
        myProofCount:
          myProofsRes.status === "fulfilled" ? myProofsRes.value.totalCount : 0,
        unassignedDisputeCount:
          unassignedDisputesRes.status === "fulfilled"
            ? unassignedDisputesRes.value.totalCount
            : 0,
        myDisputeCount:
          myDisputesRes.status === "fulfilled"
            ? myDisputesRes.value.totalCount
            : 0,
        pendingSupportCount: pendingSupport.length,
        activeTradeCount:
          tradesRes.status === "fulfilled" ? tradesRes.value.totalCount : 0,
        totalSimCount:
          simsRes.status === "fulfilled" ? simsRes.value.totalCount : 0,
        recentProofs:
          unassignedProofsRes.status === "fulfilled"
            ? unassignedProofsRes.value.items.slice(0, 4)
            : [],
        recentDisputes:
          unassignedDisputesRes.status === "fulfilled"
            ? unassignedDisputesRes.value.items.slice(0, 4)
            : [],
        recentSupport: pendingSupport.slice(0, 4),
        recentTrades: tradeItems.slice(0, 4),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const cards = [
    {
      title: "Hồ sơ chuyển nhượng chờ duyệt",
      value: stats.pendingProofCount,
      sub: `${stats.myProofCount} hồ sơ đang nhận xử lý`,
      href: "/staff?tab=transfer-review",
      icon: FileText,
      accent: "text-[#001743]",
      badgeBg: "bg-[#eef2ff] text-[#001743]",
    },
    {
      title: "Khiếu nại chưa phân công",
      value: stats.unassignedDisputeCount,
      sub: `${stats.myDisputeCount} hồ sơ khiếu nại của bạn`,
      href: "/staff?tab=disputes",
      icon: AlertOctagon,
      accent: "text-[#C5162E]",
      badgeBg: "bg-rose-50 text-[#C5162E]",
    },
    {
      title: "Hội thoại hỗ trợ đang chờ",
      value: stats.pendingSupportCount,
      sub: "Khách hàng cần chuyên viên tiếp nhận",
      href: "/staff?tab=support-chat",
      icon: MessageCircle,
      accent: "text-indigo-700",
      badgeBg: "bg-indigo-50 text-indigo-700",
    },
    {
      title: "Giao dịch Ký quỹ trên sàn",
      value: stats.activeTradeCount,
      sub: "Theo dõi tiến độ ký quỹ & sang tên",
      href: "/staff?tab=transactions",
      icon: CreditCard,
      accent: "text-emerald-700",
      badgeBg: "bg-emerald-50 text-emerald-700",
    },
    {
      title: "Kho SIM hệ thống",
      value: stats.totalSimCount,
      sub: "Xem, thêm mới và cập nhật thông tin SIM",
      href: "/staff?tab=sims",
      icon: Smartphone,
      accent: "text-[#001743]",
      badgeBg: "bg-slate-100 text-[#001743]",
    },
  ];

  return (
    <div className="admin-tab space-y-6">
      <AdminPageHeader
        title={`Xin chào, ${profile?.fullName || profile?.userName || "Nhân viên vận hành"}`}
        description="Không gian làm việc dành riêng cho Nhân viên (Staff) — chỉ hiển thị các nghiệp vụ được phân quyền."
        badge="Staff Workspace"
        actions={
          <Button
            icon={<RefreshCw size={14} />}
            loading={loading}
            onClick={() => void loadOverview()}
          >
            Làm mới
          </Button>
        }
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              className="group rounded-xl border border-[#e2e7f2] bg-white p-4 transition-all hover:border-[#4c5fd5] hover:shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className={`rounded-lg p-2 ${card.badgeBg}`}>
                  <Icon size={18} strokeWidth={1.8} />
                </div>
                <ArrowRight
                  size={15}
                  className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#001743]"
                />
              </div>
              <div className="mt-3">
                <div className={`text-2xl font-bold tabular-nums ${card.accent}`}>
                  {loading ? "—" : card.value.toLocaleString("vi-VN")}
                </div>
                <div className="mt-1 text-xs font-semibold text-[#001743]">
                  {card.title}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">{card.sub}</div>
              </div>
            </Link>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#e2e7f2] bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#001743] m-0">
              Hồ sơ sang tên mới chưa nhận
            </h2>
            <Link
              href="/staff?tab=transfer-review"
              className="text-xs font-semibold text-[#4c5fd5] hover:underline"
            >
              Mở hàng đợi
            </Link>
          </div>
          {stats.recentProofs.length === 0 ? (
            <div className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-500">
              Hiện chưa có hồ sơ chuyển nhượng mới cần nhận duyệt.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.recentProofs.map((item) => (
                <div
                  key={item.proofId}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#001743] truncate">
                      {item.simPhoneNumber} · {item.tradeTransactionCode}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {item.proofType === "SELLER_HANDOVER" ? "Bên bán nộp" : "Bên mua nộp"}
                    </div>
                  </div>
                  <Link
                    href="/staff?tab=transfer-review"
                    className="shrink-0 rounded-md border border-[#d5dbeb] px-2.5 py-1 text-[11px] font-semibold text-[#001743] hover:bg-[#f1f4fc]"
                  >
                    Kiểm duyệt
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#e2e7f2] bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#001743] m-0">
              Khiếu nại mới cần tiếp nhận
            </h2>
            <Link
              href="/staff?tab=disputes"
              className="text-xs font-semibold text-[#4c5fd5] hover:underline"
            >
              Mở xử lý khiếu nại
            </Link>
          </div>
          {stats.recentDisputes.length === 0 ? (
            <div className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-500">
              Hiện chưa có hồ sơ khiếu nại mới chờ phân công.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.recentDisputes.map((ticket) => (
                <div
                  key={ticket.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#001743] truncate">
                      {ticket.tradeTransactionCode} · {ticket.category}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {ticket.reason}
                    </div>
                  </div>
                  <Link
                    href={`/staff?tab=disputes&ticketId=${encodeURIComponent(ticket.id)}`}
                    className="shrink-0 rounded-md border border-[#d5dbeb] px-2.5 py-1 text-[11px] font-semibold text-[#001743] hover:bg-[#f1f4fc]"
                  >
                    Xem hồ sơ
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-[#e2e7f2] bg-white p-4 flex items-center gap-3 text-xs text-slate-600">
        <ShieldCheck size={18} className="shrink-0 text-emerald-700" />
        <span>
          Phạm vi tài khoản Nhân viên (Staff) bao gồm{" "}
          <strong>Quản lý SIM (xem/thêm/sửa)</strong>,{" "}
          <strong>Kiểm duyệt chuyển nhượng</strong>,{" "}
          <strong>Xử lý khiếu nại</strong>, <strong>Hộp thư hỗ trợ</strong> và{" "}
          <strong>Theo dõi giao dịch Ký quỹ</strong>. Các tính năng xóa/xuất dữ liệu,
          cấu hình hệ thống, nhân sự, ví tiền và sổ cái thuộc quyền riêng của Quản trị viên (ADMIN).
        </span>
      </section>
    </div>
  );
}
