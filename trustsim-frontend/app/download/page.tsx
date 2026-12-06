import Link from "next/link";

function downloadUrl(value?: string) {
  try { const url = new URL(value || ""); return url.protocol === "https:" ? url.href : null; } catch { return null; }
}

export default function DownloadPage() {
  const links = [
    { label: "Tải trên Google Play", url: downloadUrl(process.env.NEXT_PUBLIC_MOBILE_ANDROID_URL) },
    { label: "Tải trên App Store", url: downloadUrl(process.env.NEXT_PUBLIC_MOBILE_IOS_URL) },
    { label: "Tải APK Android", url: downloadUrl(process.env.NEXT_PUBLIC_MOBILE_APK_URL) },
  ].filter(link => link.url);
  return <div className="mx-auto max-w-3xl px-4 pb-16 pt-28 text-[#001743]">
    <Link href="/profile" className="inline-flex min-h-11 items-center text-sm underline">Về tài khoản</Link>
    <h1 className="mt-5 text-3xl font-bold">Tiếp tục trên ứng dụng TrustSim</h1>
    <p className="mt-4 text-base leading-7 text-slate-600">Thiết lập PIN và chữ ký mẫu trên điện thoại để tham gia đấu giá và ký hợp đồng. Dùng cùng tài khoản bạn đang đăng nhập trên website.</p>
    <div className="my-6 flex flex-wrap gap-3">{links.map(link => <a key={link.label} href={link.url!} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg bg-[#001743] px-5 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">{link.label}</a>)}</div>
    {links.length === 0 && <p role="status" className="my-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Link tải ứng dụng chính thức chưa được cung cấp tại đây. Nếu đã cài TrustSim, hãy mở ứng dụng để tiếp tục; nếu chưa, liên hệ hỗ trợ để nhận hướng dẫn tải.</p>}
    <ol className="list-decimal space-y-5 rounded-2xl border border-slate-200 bg-white p-6 pl-11 text-base leading-7">
      <li><strong>Đăng nhập cùng tài khoản.</strong> Không cần tạo tài khoản mới trên điện thoại.</li>
      <li><strong>Mở mục Chữ ký số.</strong> Thiết lập mã PIN 6 số và ghi nhớ để xác nhận khi ký.</li>
      <li><strong>Tạo chữ ký mẫu và kích hoạt.</strong> Vẽ chữ ký của bạn theo hướng dẫn trên app.</li>
      <li><strong>Quay lại website.</strong> Bấm “Tôi đã thiết lập — kiểm tra lại” để cập nhật điều kiện tham gia đấu giá.</li>
    </ol>
    <p className="mt-6 text-sm leading-6 text-slate-600">Khi ký hợp đồng: mở đúng giao dịch trên app, đọc nội dung, vẽ lại chữ ký rồi nhập PIN. Giữ PIN riêng tư. Việc mở app chưa đồng nghĩa hợp đồng đã được ký.</p>
  </div>;
}
