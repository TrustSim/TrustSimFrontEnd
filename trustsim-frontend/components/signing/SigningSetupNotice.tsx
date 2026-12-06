"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Smartphone, RefreshCw } from "lucide-react";
import { authService } from "@/services/authService";
import { getSigningEligibility, type SigningEligibility } from "@/services/signingEligibilityService";

export default function SigningSetupNotice({ signing = false, tradeId, onRefresh }: { signing?: boolean; tradeId?: string; onRefresh?: () => Promise<void> }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [result, setResult] = useState<{ userId: string; value: SigningEligibility } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const invalidate = useCallback(() => { generation.current++; }, []);
  const check = useCallback(async () => {
    const id = authService.getUser()?.userId;
    const request = ++generation.current;
    setUserId(id || null); setError("");
    if (!id) { setResult(null); setLoading(false); return; }
    setLoading(true);
    try {
      const value = await getSigningEligibility();
      if (request === generation.current && authService.getUser()?.userId === id) setResult({ userId: id, value });
    } catch { if (request === generation.current) { setResult(null); setError("Chưa kiểm tra được trạng thái PIN và chữ ký. Vui lòng thử lại."); } }
    finally { if (request === generation.current) setLoading(false); }
  }, []);
  useEffect(() => {
    const refresh = () => { void check(); };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    refresh(); window.addEventListener("trustsim_auth_change", refresh); window.addEventListener("storage", refresh); window.addEventListener("focus", refresh); document.addEventListener("visibilitychange", visible);
    return () => { invalidate(); window.removeEventListener("trustsim_auth_change", refresh); window.removeEventListener("storage", refresh); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", visible); };
  }, [check, invalidate]);
  const eligibility = result?.userId === userId ? result.value : null;
  const ready = eligibility?.canParticipateInAuction && eligibility.hasPin && eligibility.hasActiveSignature;
  if (!userId || (!signing && ready)) return null;
  const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500";
  return <aside aria-label={signing ? "Ký hợp đồng trên ứng dụng" : "Thiết lập tài khoản giao dịch"} className="my-4 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-[#001743] sm:p-5">
    <div className="flex items-start gap-3"><Smartphone size={23} className="mt-0.5 shrink-0" aria-hidden="true" /><div className="min-w-0">
      <h3 className="text-base font-bold">{error || loading ? "Kiểm tra điều kiện giao dịch" : signing && ready ? "Ký hợp đồng trên ứng dụng TrustSim" : "Thiết lập PIN và chữ ký mẫu trên ứng dụng"}</h3>
      {error ? <p role="alert" className="mt-2 text-sm text-red-800">{error}</p> : loading ? <p role="status" className="mt-2 text-sm text-slate-700">Đang kiểm tra trạng thái tài khoản…</p> : ready ? <p className="mt-2 text-sm leading-6 text-slate-700">Đăng nhập cùng tài khoản trên ứng dụng TrustSim, mở hợp đồng này, vẽ lại chữ ký và nhập PIN 6 số. Website cập nhật trạng thái sau khi máy chủ ghi nhận kết quả ký.</p> : <>
        <p className="mt-2 text-sm leading-6 text-slate-700">Để tham gia hoặc tổ chức đấu giá và ký hợp đồng, bạn cần tải ứng dụng TrustSim, đăng nhập cùng tài khoản rồi hoàn tất thiết lập.</p>
        {eligibility && <ul className="mt-2 space-y-1 text-sm text-slate-700"><li>PIN 6 số: {eligibility.hasPin ? "Đã thiết lập" : "Cần thiết lập trên app"}</li><li>Chữ ký mẫu: {eligibility.hasActiveSignature ? "Đã kích hoạt" : "Cần tạo và kích hoạt trên app"}</li></ul>}
      </>}
    </div></div>
    <div className="mt-3 flex flex-wrap gap-2">
      {!error && !loading && <Link href="/download" className={`${button} bg-[#001743] text-white hover:bg-[#153569]`}>{ready ? "Hướng dẫn mở app" : "Tải app & xem hướng dẫn"}</Link>}
      {signing && ready && tradeId && <a href={`trustsimmobile://contract/${encodeURIComponent(tradeId)}`} className={`${button} border border-blue-300 bg-white`}>Mở hợp đồng trong app</a>}
      <button type="button" disabled={loading} onClick={async () => { await check(); if (onRefresh) await onRefresh().catch(() => setError("Chưa cập nhật được trạng thái hợp đồng. Vui lòng thử lại.")); }} className={`${button} border border-blue-300 bg-white disabled:opacity-50`}><RefreshCw size={15} aria-hidden="true" />{loading ? "Đang kiểm tra…" : signing ? "Kiểm tra trạng thái ký" : error ? "Thử kiểm tra lại" : "Tôi đã thiết lập — kiểm tra lại"}</button>
    </div>
  </aside>;
}
