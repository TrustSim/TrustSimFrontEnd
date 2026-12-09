"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/services/apiClient";
import type { EkycReviewedData, IdentityVerificationDto } from "@/services/ekycService";
import type { PagedResult } from "@/types/common";

interface Detail extends IdentityVerificationDto {
  reviewVersion: string; userConfirmedAt?: string; reviewedData?: EkycReviewedData; ocrRawData?: string;
}
const fields = [{ key: "fullName", label: "Họ tên" }, { key: "identityNumber", label: "Số căn cước" }, { key: "dateOfBirth", label: "Ngày sinh" }, { key: "address", label: "Địa chỉ trên giấy tờ" }] as const;
function extracted(raw?: string): Partial<EkycReviewedData> {
  try {
    const json = JSON.parse(raw || "{}");
    const data = json.extractedInfo || {};
    return { fullName: data.fullName, identityNumber: data.identityNumber, dateOfBirth: data.dateOfBirth, address: data.placeOfResidence || data.address };
  } catch { return {}; }
}

export default function KycReviewPage() {
  const [items, setItems] = useState<IdentityVerificationDto[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [message, setMessage] = useState("");
  const selection = useRef(0);
  useEffect(() => {
    let active = true; setLoading(true); setError("");
    apiFetch<PagedResult<IdentityVerificationDto>>(`/Users/admin/kyc?status=PENDING_VERIFICATION&pageIndex=${page}&pageSize=20`).then(response => {
      if (!response.success || !response.data) throw new Error(response.message || "Không tải được hồ sơ.");
      if (active) { setItems(response.data.items); setHasNext(response.data.hasNextPage); }
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Không tải được hồ sơ."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, revision]);
  async function open(id: string) {
    const current = ++selection.current; setDetail(null); setError(""); setReason(""); setChecked(false); setBusy(true);
    try {
      const response = await apiFetch<Detail>(`/Users/admin/kyc/${id}`);
      if (!response.success || !response.data) throw new Error(response.message || "Không tải được hồ sơ.");
      if (selection.current === current) setDetail(response.data);
    } catch (err) { setError(err instanceof Error ? err.message : "Không tải được hồ sơ."); }
    finally { if (selection.current === current) setBusy(false); }
  }
  async function review(status: "VERIFIED" | "REJECTED") {
    if (!detail || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await apiFetch<boolean>(`/Users/admin/kyc/${detail.id}/review`, { method: "POST", body: JSON.stringify({ status, rejectionReason: reason, expectedVersion: detail.reviewVersion, evidenceChecked: checked }) });
      if (!response.success) throw new Error(response.message || "Không thể duyệt hồ sơ.");
      setDetail(null); refresh(value => value + 1); setMessage(status === "VERIFIED" ? "Đã duyệt và cập nhật danh tính đã xác minh." : "Đã từ chối hồ sơ.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể duyệt hồ sơ.";
      setError(msg);
      if (
        status === "VERIFIED" &&
        !reason.trim() &&
        (msg.toLowerCase().includes("tài khoản khác") || msg.toLowerCase().includes("trùng cccd"))
      ) {
        setReason("Số CMND/CCCD đã được xác thực cho một tài khoản khác trên hệ thống.");
      }
    }
    finally { setBusy(false); }
  }
  const original = extracted(detail?.ocrRawData);
  const action = "min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-indigo-500";
  return <main className="mx-auto max-w-6xl space-y-5 p-4 text-[#001743] sm:p-8">
    <Link href="/admin" className="inline-flex min-h-11 items-center text-sm underline">Quay lại quản trị</Link>
    <h1 className="text-2xl font-bold">Đối soát hồ sơ định danh</h1>
    <p className="text-sm text-slate-600">Đối chiếu bản khai báo, OCR gốc, giấy tờ và chân dung. Điểm khớp mặt không thay thế việc kiểm tra bằng chứng.</p>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">{message}</p>}
    <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
      <section aria-label="Hồ sơ chờ duyệt" className="space-y-2">
        <button className={action} disabled={busy || loading} onClick={() => refresh(value => value + 1)}>Làm mới danh sách</button>
        {loading ? <p role="status">Đang tải…</p> : items.length === 0 ? <p className="text-sm">Không có hồ sơ chờ duyệt.</p> : items.map(item => <button key={item.id} disabled={busy} className={`${action} block w-full break-words text-left ${detail?.id === item.id ? "bg-blue-50" : "bg-white"}`} onClick={() => open(item.id)}>{item.userName || item.fullName || "Tài khoản"}<span className="mt-1 block text-xs text-slate-500">{new Date(item.submittedAt).toLocaleString("vi-VN")}</span></button>)}
        <div className="flex items-center justify-between gap-2"><button className={action} disabled={page === 1 || busy} onClick={() => setPage(value => value - 1)}>Trước</button><span>{page}</span><button className={action} disabled={!hasNext || busy} onClick={() => setPage(value => value + 1)}>Sau</button></div>
      </section>
      {detail ? <section className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-bold">Hồ sơ {detail.userName}</h2>
        <div className="grid gap-3 sm:grid-cols-3">{[["Mặt trước", detail.frontIdCardUrl], ["Mặt sau", detail.backIdCardUrl], ["Chân dung", detail.faceSelfieUrl]].map(([label, src]) => <figure key={label}>{src && <img src={src} alt={label} referrerPolicy="no-referrer" className="h-48 w-full rounded border object-contain" />}<figcaption className="mt-1 text-xs">{label}</figcaption></figure>)}</div>
        <button type="button" disabled={busy} className={action} onClick={() => open(detail.id)}>Tải lại ảnh / hồ sơ</button>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Thông tin</th><th className="p-2">OCR gốc</th><th className="p-2">Người dùng xác nhận</th></tr></thead><tbody>{fields.map(field => <tr key={field.key} className="border-t border-slate-200"><th className="p-2 font-medium">{field.label}</th><td className="break-words p-2">{original[field.key] || "Chưa đọc được"}</td><td className="break-words p-2">{detail.reviewedData?.[field.key] || "Hồ sơ cũ"}</td></tr>)}</tbody></table></div>
        <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" disabled={busy} checked={checked} onChange={event => setChecked(event.target.checked)} className="mt-0.5 h-5 w-5" />Tôi đã đối chiếu thông tin khai báo với giấy tờ và chân dung, kiểm tra dấu hiệu giả mạo trước khi duyệt.</label>
        <label className="block text-sm font-medium" htmlFor="rejection-reason">Lý do từ chối (bắt buộc khi từ chối)</label><textarea id="rejection-reason" value={reason} maxLength={500} disabled={busy} onChange={event => setReason(event.target.value)} className="min-h-24 w-full rounded-lg border border-slate-300 p-3" />
        <div className="flex flex-wrap gap-3"><button disabled={busy || !checked} className={`${action} bg-[#001743] text-white`} onClick={() => review("VERIFIED")}>Duyệt hồ sơ</button><button disabled={busy || !reason.trim()} className={`${action} text-red-800`} onClick={() => review("REJECTED")}>Từ chối</button></div>
      </section> : <p className="text-sm text-slate-600">{busy ? "Đang tải hồ sơ…" : "Chọn hồ sơ để đối chiếu."}</p>}
    </div>
  </main>;
}
