"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, Button, Spin } from "antd";
import { authService } from "@/services/authService";
import { disputeService } from "@/services/disputeService";
import { DisputeDetails, TradeDisputePanel } from "./DisputeWorkspace";
import type { DisputeTicketDto } from "@/types/dispute";

export function DisputePage({ id }: { id: string }) {
  const [staff, setStaff] = useState<boolean>();
  useEffect(() => { setStaff(["ADMIN", "CONSULTANT"].includes(authService.getUser()?.role?.toUpperCase() || "")); }, []);
  return staff === undefined ? <Spin /> : <DisputeDetails id={id} staff={staff} />;
}
export function DisputesHome({ tradeId }: { tradeId?: string }) {
  const [items, setItems] = useState<DisputeTicketDto[]>(); const [page, setPage] = useState(1);
  const [error, setError] = useState(""); const [more, setMore] = useState(false);
  useEffect(() => { let active = true; void disputeService.getDisputes({ pageIndex: page, pageSize: 20 }).then(result => {
    if (active) { setItems(result.items); setMore(result.totalPages > page); setError(""); }
  }).catch(() => { if (active) setError("Không tải được hồ sơ. Vui lòng kiểm tra đăng nhập và tải lại trang."); }); return () => { active = false; }; }, [page]);
  return <div className="space-y-6">{tradeId && <TradeDisputePanel tradeId={tradeId} />}<h1 className="text-xl font-semibold">Hồ sơ phản ánh của bạn</h1>
    {error && <Alert type="error" title={error} />}
    {!items && !error && <Spin />}
    {items?.length === 0 && !error && <p>Chưa có hồ sơ. Bạn có thể gửi phản ánh từ trang chi tiết giao dịch.</p>}
    <ul className="divide-y divide-slate-200">{items?.map(d => <li key={d.id} className="py-4"><Link href={`/disputes/${d.id}`} className="font-semibold underline">{d.tradeTransactionCode || "Xem phản ánh"}</Link><p className="mt-1 text-sm">{d.reason}</p><p className="mt-1 text-sm text-slate-500">{d.status === "OPEN" ? "Đã tiếp nhận" : d.status === "INVESTIGATING" ? "Đang xác minh" : "Đã có kết luận"}</p></li>)}</ul>
    <div className="flex gap-3"><Button disabled={page === 1} onClick={() => setPage(p => p - 1)}>Trang trước</Button><Button disabled={!more} onClick={() => setPage(p => p + 1)}>Trang sau</Button></div>
  </div>;
}
