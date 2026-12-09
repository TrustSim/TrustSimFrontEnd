"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { tradeService } from "@/services/tradeService";

type DocumentKind = "winning-notice" | "contract" | "liquidation";

const DOCUMENT_META: Record<
  DocumentKind,
  { title: string; filePrefix: string }
> = {
  "winning-notice": {
    title: "Phiếu chốt giá trúng",
    filePrefix: "phieu-chot-gia-trung",
  },
  contract: {
    title: "Hợp đồng chuyển nhượng quyền sử dụng SIM",
    filePrefix: "hop-dong-chuyen-nhuong",
  },
  liquidation: {
    title: "Biên bản nghiệm thu và thanh lý",
    filePrefix: "bien-ban-nghiem-thu-thanh-ly",
  },
};

interface ViewerState {
  tradeCode: string;
  simPhoneNumber?: string | null;
  html?: string;
  pdfUrl?: string;
  hash?: string | null;
  statusLabel: string;
}

export default function TradeDocumentViewer({
  identifier,
  kind,
}: {
  identifier: string;
  kind: DocumentKind;
}) {
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const meta = DOCUMENT_META[kind];
  const tradeHref = `/trades/${encodeURIComponent(identifier)}`;

  const fileName = useMemo(
    () => `${meta?.filePrefix || "tai-lieu"}-${viewer?.tradeCode || identifier}.pdf`,
    [identifier, meta?.filePrefix, viewer?.tradeCode]
  );

  useEffect(() => {
    let disposed = false;
    let objectUrl: string | undefined;

    const loadDocument = async () => {
      if (!meta) {
        setError("Loại tài liệu không hợp lệ.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const trade = await tradeService.getTradeByIdentifier(identifier);
        let html: string | undefined;
        let hash: string | null | undefined;
        let hasPdf = false;
        let simPhoneNumber: string | null | undefined = trade.simPhoneNumber;
        let statusLabel = "Bản dự thảo chưa phát hành PDF";

        if (kind === "liquidation") {
          const liquidation = await tradeService.getLiquidationPreview(trade.id);
          html = liquidation.htmlContent;
          hash = liquidation.liquidationDocumentHash;
          hasPdf = Boolean(liquidation.liquidationDocumentUrl);
          statusLabel = hasPdf ? "Bản PDF đã niêm phong PAdES" : "Bản xem trước biên bản";
        } else {
          const contract = await tradeService.getContractPreview(trade.id);
          simPhoneNumber = contract.simPhoneNumber || simPhoneNumber;
          if (kind === "contract") {
            html = contract.htmlContent;
            hash = contract.documentHash;
            hasPdf = Boolean(contract.documentPdfUrl);
            if (hasPdf) {
              statusLabel = "Bản PDF đã niêm phong PAdES";
            } else if (contract.buyerSigned && !contract.sellerSigned) {
              statusLabel = "Bản dự thảo · Chờ Bên A ký";
            } else if (!contract.buyerSigned && contract.sellerSigned) {
              statusLabel = "Bản dự thảo · Chờ Bên B ký";
            } else if (!contract.buyerSigned && !contract.sellerSigned) {
              statusLabel = "Bản dự thảo · Chờ 2 bên ký";
            } else {
              statusLabel = "Đang niêm phong PDF PAdES";
            }
          } else {
            hash = contract.winningNoticeHash;
            hasPdf = Boolean(contract.winningNoticeUrl);
            statusLabel = hasPdf ? "Bản PDF đã phát hành" : "Chưa phát hành PDF";
          }
        }

        if (hasPdf) {
          const blob = await tradeService.getDocumentBlob(trade.id, kind);
          objectUrl = URL.createObjectURL(
            blob.type === "application/pdf"
              ? blob
              : new Blob([blob], { type: "application/pdf" })
          );
        }

        if (!objectUrl && !html) {
          throw new Error("Tài liệu chưa được phát hành trong hồ sơ giao dịch này.");
        }

        if (disposed) {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          return;
        }

        setViewer({
          tradeCode: trade.tradeTransactionCode,
          simPhoneNumber,
          html,
          pdfUrl: objectUrl,
          hash,
          statusLabel,
        });
      } catch (loadError) {
        if (!disposed) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Không thể mở tài liệu. Hãy kiểm tra kết nối và thử lại."
          );
        }
      } finally {
        if (!disposed) setLoading(false);
      }
    };

    void loadDocument();

    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [identifier, kind, meta]);

  if (!meta) {
    return <DocumentError message="Loại tài liệu không hợp lệ." tradeHref={tradeHref} />;
  }

  return (
    <main className="flex min-h-dvh flex-col bg-[#ebedf0] text-[#111111]">
      <header className="sticky top-0 z-20 border-b border-[#d6dae0] bg-white print:hidden">
        <div className="mx-auto flex min-h-[58px] w-full max-w-[1120px] flex-wrap items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              href={tradeHref}
              className="inline-flex min-h-[38px] shrink-0 items-center text-[13.5px] font-medium text-[#4a505c] no-underline transition-colors hover:text-[#111111] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#001743] focus-visible:outline-offset-2"
            >
              ← Hồ sơ giao dịch
            </Link>
            <span className="h-5 w-px shrink-0 bg-[#d6dae0]" aria-hidden="true" />
            <div className="min-w-0">
              <h1 className="m-0 truncate text-[14px] font-semibold leading-snug text-[#111111]">
                {meta.title}
              </h1>
              <p className="m-0 mt-0.5 truncate text-[12px] text-[#6e7582] tabular-nums">
                {viewer?.tradeCode || "Đang tải hồ sơ"}
                {viewer?.simPhoneNumber ? ` · Số thuê bao ${viewer.simPhoneNumber}` : ""}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {viewer ? (
              <span className="text-[12.5px] font-medium text-[#4a505c]">
                {viewer.statusLabel}
              </span>
            ) : null}
            {viewer?.hash ? (
              <span
                className="hidden max-w-[220px] truncate font-mono text-[11px] text-[#6e7582] lg:inline"
                title={`SHA-256: ${viewer.hash}`}
              >
                SHA-256: {viewer.hash}
              </span>
            ) : null}
            {viewer && !viewer.pdfUrl ? (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[36px] cursor-pointer items-center border border-[#d6dae0] bg-white px-3.5 text-[13px] font-medium text-[#111111] transition-colors hover:border-[#1f2329] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#001743] focus-visible:outline-offset-2"
              >
                In văn bản
              </button>
            ) : null}
            {viewer?.pdfUrl ? (
              <a
                href={viewer.pdfUrl}
                download={fileName}
                className="inline-flex min-h-[36px] items-center border border-[#001743] bg-[#001743] px-4 text-[13px] font-medium text-white no-underline transition-colors hover:border-[#0b2a6b] hover:bg-[#0b2a6b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#001743] focus-visible:outline-offset-2"
              >
                Tải bản PDF
              </a>
            ) : null}
          </div>
        </div>
      </header>

      {loading ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="border border-[#cfd4dc] bg-white px-8 py-6 text-center">
            <p className="m-0 text-[14px] font-semibold text-[#111111]">Đang mở tài liệu…</p>
            <p className="m-0 mt-1 text-[12.5px] text-[#6e7582]">
              Hệ thống đang xác thực quyền truy cập hồ sơ.
            </p>
          </div>
        </div>
      ) : error ? (
        <DocumentError message={error} tradeHref={tradeHref} />
      ) : viewer ? (
        viewer.pdfUrl ? (
          <iframe
            src={`${viewer.pdfUrl}#toolbar=1&navpanes=0&view=FitH`}
            title={meta.title}
            className="min-h-[calc(100dvh-59px)] w-full flex-1 border-0 bg-[#ebedf0]"
          />
        ) : (
          <div className="flex-1 overflow-auto px-3 py-6 sm:px-6 sm:py-8 print:overflow-visible print:bg-white print:p-0">
            <article
              className="mx-auto max-w-[794px] border border-[#cfd4dc] bg-white px-5 py-7 shadow-[0_2px_14px_rgba(0,0,0,0.06)] sm:px-[64px] sm:py-[54px] print:max-w-none print:border-0 print:p-0 print:shadow-none"
              dangerouslySetInnerHTML={{ __html: viewer.html || "" }}
            />
          </div>
        )
      ) : null}
    </main>
  );
}

function DocumentError({ message, tradeHref }: { message: string; tradeHref: string }) {
  return (
    <div className="flex min-h-dvh flex-1 items-center justify-center bg-[#ebedf0] p-5">
      <section className="w-full max-w-md border border-[#cfd4dc] bg-white p-7">
        <h1 className="m-0 text-[16px] font-semibold text-[#111111]">Không thể mở tài liệu</h1>
        <p className="m-0 mt-2 text-[13.5px] leading-6 text-[#4a505c]">{message}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-[38px] cursor-pointer items-center border border-[#d6dae0] bg-white px-4 text-[13px] font-medium text-[#111111] hover:border-[#1f2329]"
          >
            Thử lại
          </button>
          <Link
            href={tradeHref}
            className="inline-flex min-h-[38px] items-center border border-[#001743] bg-[#001743] px-4 text-[13px] font-medium text-white no-underline hover:bg-[#0b2a6b]"
          >
            Về hồ sơ giao dịch
          </Link>
        </div>
      </section>
    </div>
  );
}
