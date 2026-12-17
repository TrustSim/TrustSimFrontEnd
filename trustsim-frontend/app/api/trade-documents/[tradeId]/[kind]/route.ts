import { NextRequest } from "next/server";
import { getApiBaseUrl } from "@/services/apiConfig";

const endpoints: Record<string, string> = {
  "winning-notice": "winning-notice",
  contract: "download",
  liquidation: "liquidation/download",
};
const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ tradeId: string; kind: string }> }) {
  const { tradeId, kind } = await params;
  if (!guid.test(tradeId) || !Object.prototype.hasOwnProperty.call(endpoints, kind)) {
    return new Response("Tài liệu không hợp lệ.", { status: 400 });
  }

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return new Response("Cần đăng nhập để xem tài liệu.", { status: 401 });

  try {
    const upstream = await fetch(`${getApiBaseUrl()}/api/Contracts/${tradeId}/${endpoints[kind]}?stream=true`, {
      headers: {
        Authorization: authorization,
        "ngrok-skip-browser-warning": "true",
      },
      cache: "no-store",
    });
    if (!upstream.ok) {
      return new Response(await upstream.text(), { status: upstream.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (!upstream.headers.get("content-type")?.toLowerCase().includes("pdf")) {
      return new Response("Máy chủ tài liệu không trả về PDF.", { status: 502 });
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${kind}-${tradeId}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("Không kết nối được kho tài liệu. Vui lòng thử lại.", { status: 502 });
  }
}
