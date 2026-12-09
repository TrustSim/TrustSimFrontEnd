"use client";

import { useState } from "react";
import type { EkycReviewedData, EkycVerificationResultDto } from "@/services/ekycService";

export default function EkycReviewForm({ result, frontPreview, backPreview, busy, onSubmit }: {
  result: EkycVerificationResultDto; frontPreview: string | null; backPreview: string | null;
  busy: boolean; onSubmit: (data: EkycReviewedData) => Promise<void>;
}) {
  const original: EkycReviewedData = { fullName: result.extractedFullName || "", identityNumber: result.extractedIdentityNumber || "", dateOfBirth: result.extractedDateOfBirth?.slice(0, 10) || "", address: result.extractedAddress || "" };
  const [data, setData] = useState(original);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const expired = !result.reviewExpiresAt || Date.parse(result.reviewExpiresAt) <= Date.now();
  const fields = [
    { key: "fullName", label: "Họ và tên trên giấy tờ", type: "text", max: 150 },
    { key: "identityNumber", label: "Số căn cước (12 chữ số)", type: "text", max: 12 },
    { key: "dateOfBirth", label: "Ngày sinh", type: "date", max: undefined },
    { key: "address", label: "Địa chỉ trên giấy tờ", type: "text", max: 200 },
  ] as const;
  return <form className="space-y-5" onSubmit={async event => {
    event.preventDefault(); setError("");
    if (expired) { setError("Phiên xem lại đã hết hạn. Vui lòng quay lại và phân tích ảnh mới."); return; }
    if (!accepted) { setError("Vui lòng xác nhận đã đối chiếu thông tin với giấy tờ."); return; }
    await onSubmit(data);
  }}>
    <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
      <h3 className="font-bold text-[#001743]">Kiểm tra thông tin định danh</h3>
      <p className="mt-2 text-sm text-slate-700">Ảnh khuôn mặt đã đạt ngưỡng tự động (≥ 80%). Hãy đối chiếu kỹ thông tin AI trích xuất với ảnh CCCD. Nếu dữ liệu OCR bị mờ hoặc không khớp, vui lòng chụp lại ảnh rõ nét và nộp lại để hệ thống tự duyệt ngay.</p>
      <p className="mt-2 text-xs text-slate-600">{result.reviewExpiresAt ? `Xác nhận trước ${new Date(result.reviewExpiresAt).toLocaleTimeString("vi-VN")}.` : "Vui lòng phân tích lại để tạo phiên mới."}</p>
    </div>
    <div className="grid gap-5 md:grid-cols-2">
      <div className="space-y-3">{[["Mặt trước căn cước", frontPreview], ["Mặt sau căn cước", backPreview]].map(([label, src]) => src && <figure key={label}><img src={src} alt={label!} className="max-h-72 w-full rounded-lg border border-slate-200 object-contain" /><figcaption className="mt-1 text-xs text-slate-600">{label}</figcaption></figure>)}</div>
      <div className="space-y-4">{fields.map(field => <div key={field.key}>
        <label htmlFor={`ekyc-${field.key}`} className="mb-1 block text-sm font-semibold text-[#001743]">{field.label}</label>
        <input id={`ekyc-${field.key}`} type={field.type} value={data[field.key]} required minLength={field.key === "fullName" ? 2 : field.key === "address" ? 3 : undefined} maxLength={field.max} max={field.type === "date" ? new Date().toISOString().slice(0, 10) : undefined} min={field.type === "date" ? "1900-01-01" : undefined} inputMode={field.key === "identityNumber" ? "numeric" : undefined} pattern={field.key === "identityNumber" ? "[0-9]{12}" : undefined} disabled={busy} autoComplete="off" className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-[#001743] focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-60" onChange={event => { setData(current => ({ ...current, [field.key]: event.target.value })); setAccepted(false); }} />
        {data[field.key] !== original[field.key] && <p className="mt-1 text-xs text-amber-800">Bạn đã chỉnh sửa · OCR: {original[field.key] || "Chưa đọc được"}</p>}
      </div>)}
      <button type="button" disabled={busy} className="min-h-11 text-sm font-semibold text-indigo-800 underline disabled:opacity-50" onClick={() => { setData(original); setAccepted(false); }}>Khôi phục thông tin AI đọc được</button>
      </div>
    </div>
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700"><input type="checkbox" checked={accepted} disabled={busy} required className="mt-0.5 h-5 w-5 shrink-0" onChange={event => setAccepted(event.target.checked)} />Tôi đã đối chiếu và xác nhận thông tin khai báo khớp với giấy tờ của mình.</label>
    {!!error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <button type="submit" disabled={busy || !accepted || expired} className="min-h-11 rounded-lg bg-[#001743] px-5 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Đang xác nhận…" : "Xác nhận & hoàn tất eKYC"}</button>
  </form>;
}
