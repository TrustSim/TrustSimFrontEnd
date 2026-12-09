"use client";

import Link from "next/link";
import { ShieldCheck, ArrowLeft } from "lucide-react";

export default function KycReviewRemovedPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 text-[#001743]">
      <div className="rounded-2xl border border-[#e2e8f4] bg-white p-6 shadow-xs space-y-4">
        <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#eef2ff] text-[#001743]">
          <ShieldCheck size={22} />
        </div>
        <h1 className="text-xl font-bold tracking-tight m-0">
          Quy trình đối soát eKYC thủ công đã ngừng hoạt động
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed m-0">
          Hệ thống TrustSim hiện xác thực danh tính tự động hoàn toàn bằng{" "}
          <strong>Amazon Rekognition</strong> với ngưỡng độ tương đồng khuôn mặt từ{" "}
          <strong>80% trở lên</strong>. Các hồ sơ đạt chuẩn và khớp thông tin OCR sau khi người
          dùng xác nhận sẽ được duyệt tự động ngay lập tức; các hồ sơ không đạt hoặc lệch thông tin
          sẽ được hướng dẫn chụp và nộp lại.
        </p>
        <div className="pt-2">
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 rounded-full bg-[#001743] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0b2a6b] transition-colors"
          >
            <ArrowLeft size={15} />
            <span>Quay lại trang quản trị</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
