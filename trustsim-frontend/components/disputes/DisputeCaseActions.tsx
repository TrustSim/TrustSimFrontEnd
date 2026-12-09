"use client";

import { useState } from "react";
import { Alert, Button, Checkbox, Input, Modal, Select, Space } from "antd";
import axios from "axios";
import { createDisputeRequestId, disputeService } from "@/services/disputeService";
import type { DisputeSettlementPreview, DisputeTicketDto } from "@/types/dispute";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 2 });
const partyLabels = { BUYER: "Bên mua", SELLER: "Bên bán", BOTH: "Cả hai bên" };
const errorText = (error: unknown) =>
  (axios.isAxiosError(error) && error.response?.data?.message) ||
  (error instanceof Error ? error.message : "Không thể cập nhật hồ sơ.");

export function DisputeCaseStatus({ ticket }: { ticket: DisputeTicketDto }) {
  const request = ticket.evidenceRequest;
  const resolution = ticket.resolution;
  const settlement = resolution?.settlement;
  const financial = settlement
    ? `${settlement.action === "BUYER_REFUND" ? "Đã hoàn tiền vào ví người mua" : "Đã giải ngân vào ví người bán"} · ${money.format(settlement.recipientAmount)}`
    : resolution?.financialStatus === "PENDING_ADMIN_ACTION"
      ? ticket.status === "RESOLVED_FAVOR_BUYER" ? "Chờ admin xác nhận hoàn tiền" : "Chờ admin xử lý ký quỹ"
      : resolution?.financialStatus === "AWAITING_TRADE_RESUME" ? "Chờ admin gỡ tạm giữ" : null;
  return (
    <Space orientation="vertical" className="w-full">
      {request && (
        <Alert type={request.isAnswered ? "success" : "warning"}
          title={request.isAnswered ? "Đã bổ sung · Chờ xem xét" : `Yêu cầu bổ sung · ${partyLabels[request.party]}`}
          description={<><p className="whitespace-pre-wrap">{request.instructions}</p><p>Hạn gửi {new Date(request.dueAt).toLocaleString("vi-VN")}</p></>} />
      )}
      {financial && <Alert type={settlement ? "success" : "info"} title={financial} />}
    </Space>
  );
}

export function DisputeCaseActions({ ticket, admin, onChanged }: {
  ticket: DisputeTicketDto; admin: boolean; onChanged: () => void;
}) {
  const [mode, setMode] = useState<"evidence" | "settlement">();
  const [party, setParty] = useState<keyof typeof partyLabels>("BOTH");
  const [due, setDue] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState<DisputeSettlementPreview>();
  const [requestId, setRequestId] = useState("");
  const [version, setVersion] = useState(ticket.version);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const maySettle = admin && ticket.hold?.isActive &&
    (ticket.status === "RESOLVED_FAVOR_BUYER" || ticket.status === "RESOLVED_FAVOR_SELLER");
  const refund = preview?.allowedAction === "BUYER_REFUND";

  async function open(next: "evidence" | "settlement") {
    setMode(next);
    setReason("");
    setDue("");
    setParty("BOTH");
    setConfirmed(false);
    setPreview(undefined);
    setError("");
    setVersion(ticket.version);
    if (next === "evidence") return;
    setRequestId(createDisputeRequestId());
    setBusy(true);
    try {
      setPreview(await disputeService.settlementPreview(ticket.id));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    setError("");
    try {
      if (mode === "evidence") {
        await disputeService.mutate(ticket.id, "request-evidence", {
          expectedVersion: version, reason: reason.trim(), evidenceParty: party, evidenceDueAt: new Date(due).toISOString(),
        });
      } else if (preview?.canSettle && preview.allowedAction && preview.expectedHoldVersion && confirmed) {
        await disputeService.settle(ticket.id, {
          expectedVersion: preview.expectedVersion, expectedHoldVersion: preview.expectedHoldVersion,
          requestId, action: preview.allowedAction, reason: reason.trim(),
          transferCompletedConfirmed: !refund, transferNotCompletedConfirmed: refund,
        });
      } else {
        return;
      }
      setMode(undefined);
      onChanged();
    } catch (cause) {
      setError(errorText(cause));
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Space wrap>
        {ticket.capabilities.canResolve && <Button onClick={() => void open("evidence")}>Yêu cầu bổ sung</Button>}
        {maySettle && <Button type="primary" onClick={() => void open("settlement")}>Xử lý ký quỹ</Button>}
      </Space>
      <Modal open={!!mode} title={mode === "evidence" ? "Yêu cầu bổ sung bằng chứng" : "Xử lý ký quỹ"}
        onCancel={() => { if (!busy) setMode(undefined); }}
        onOk={() => void submit()} confirmLoading={busy}
        okText={mode === "evidence" ? "Gửi yêu cầu" : refund ? "Xác nhận hoàn tiền" : "Xác nhận giải ngân"}
        okButtonProps={{ disabled: reason.trim().length < 10 || (mode === "evidence"
          ? !(Date.parse(due) > Date.now()) : !preview?.canSettle || !confirmed) }}
        cancelText="Đóng">
        <Space orientation="vertical" className="w-full">
          {error && <Alert type="error" title={error} />}
          {mode === "evidence" ? (
            <>
              <div><label htmlFor={`evidence-party-${ticket.id}`}>Bên cần bổ sung</label>
                <Select id={`evidence-party-${ticket.id}`} className="w-full" value={party} onChange={setParty}
                  options={Object.entries(partyLabels).map(([value, label]) => ({ value, label }))} />
              </div>
              <label>Hạn gửi (giờ địa phương)
                <Input type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} />
              </label>
            </>
          ) : preview && (
            <>
              {preview.blockedReason && <Alert type="warning" title={preview.blockedReason} />}
              <p>Tiền ký quỹ {money.format(preview.escrowAmount)} · Phí {money.format(preview.platformFeeAmount)}</p>
              {preview.allowedAction && <p>Ví {refund ? "người mua" : "người bán"} nhận <strong>{money.format(preview.recipientAmount)}</strong></p>}
              {preview.canSettle && <Checkbox checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)}>
                {refund ? "Tôi xác nhận SIM chưa được bàn giao cho người mua" : "Tôi xác nhận SIM đã được bàn giao cho người mua"}
              </Checkbox>}
            </>
          )}
          {(mode === "evidence" || preview?.canSettle) && (
            <label>{mode === "evidence" ? "Bằng chứng cần bổ sung" : "Lý do xử lý tiền"}
              <Input.TextArea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows={3} />
            </label>
          )}
        </Space>
      </Modal>
    </>
  );
}
