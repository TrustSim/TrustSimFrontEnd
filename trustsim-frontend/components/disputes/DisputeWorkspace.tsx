"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { Alert, Button, Empty, Form, Input, Modal, Pagination, Select, Space, Spin, Tag } from "antd";
import { disputeService } from "@/services/disputeService";
import { userService } from "@/services/userService";
import { authService } from "@/services/authService";
import { notificationHubService } from "@/services/notificationHubService";
import { NotificationTypeEnum } from "@/services/notificationService";
import { AdminDataTable } from "@/components/admin/AdminDataPrimitives";
import { RightDrawer, DrawerBody } from "@/components/ui/RightDrawer";
import type { DisputeEligibility, DisputeEvent, DisputeHold, DisputeMutation, DisputeTicketDto, ResolveDisputeRequest } from "@/types/dispute";
import type { PagedResult } from "@/types/common";

const labels: Record<string, string> = { OPEN: "Chưa phân công", INVESTIGATING: "Đang xác minh", RESOLVED_FAVOR_BUYER: "Kết luận có lợi người mua", RESOLVED_FAVOR_SELLER: "Kết luận có lợi người bán", REJECTED: "Phản ánh chưa đủ cơ sở" };
const eventLabels: Record<string, string> = { CREATED: "Tiếp nhận phản ánh", OPENED: "Mở hồ sơ", CLAIMED: "Nhận xử lý", REASSIGNED: "Chuyển người xử lý", UNASSIGNED: "Bỏ phân công", PRIORITY_CHANGED: "Thay đổi ưu tiên", NOTE_ADDED: "Ghi chú nội bộ", EVIDENCE_ADDED: "Bổ sung bằng chứng", RESOLVED: "Ghi kết luận", REJECTED: "Bác phản ánh", HOLD_CREATED: "Tạm dừng giao dịch", HOLD_RELEASED: "Tiếp tục giao dịch" };
const categories = [{ value: "MISREPRESENTATION", label: "Thông tin SIM không đúng" }, { value: "TRANSFER_DELAY", label: "Chậm sang tên" }, { value: "SUSPECTED_FRAUD", label: "Nghi ngờ gian lận" }, { value: "AFTERCARE", label: "Sự cố sau sang tên" }, { value: "OTHER", label: "Vấn đề khác" }];
const time = (value?: string | null) => value ? new Date(value).toLocaleString("vi-VN") : "Chưa có";
const errorMessage = (error: unknown) => axios.isAxiosError(error) ? error.response?.status === 409
  ? "Hồ sơ vừa thay đổi. Đã tải trạng thái mới; nội dung bạn đang soạn vẫn được giữ. Hãy kiểm tra trước khi gửi lại."
  : error.response?.data?.message || "Không thể kết nối. Vui lòng thử lại."
  : error instanceof Error ? error.message : "Không thể xử lý yêu cầu.";

// Each response belongs to a request sequence; older polls cannot replace a newer refresh.
function useLiveQuery<T>(load: () => Promise<T>, interval = 5000) {
  const [result, setResult] = useState<{ source: () => Promise<T>; value: T }>(); const [error, setError] = useState("");
  const seq = useRef(0); const alive = useRef(true);
  const refresh = useCallback(async () => {
    const request = ++seq.current;
    try { const value = await load(); if (alive.current && request === seq.current) { setResult({ source: load, value }); setError(""); } }
    catch (e) { if (alive.current && request === seq.current) setError(errorMessage(e)); }
  }, [load]);
  useEffect(() => {
    alive.current = true; let stopped = false; let timer: ReturnType<typeof setTimeout>;
    const poll = async () => { if (document.visibilityState === "visible") await refresh(); if (!stopped) timer = setTimeout(poll, interval); };
    void poll(); const focus = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", focus); document.addEventListener("visibilitychange", focus);
    return () => { stopped = true; alive.current = false; clearTimeout(timer); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", focus); };
  }, [refresh, interval]);
  return { data: result?.source === load ? result.value : undefined, error, refresh };
}

function EvidenceButton({ ticketId, assetId, label }: { ticketId: string; assetId: string; label: string }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [url, setUrl] = useState<string>();
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return <><Button loading={busy} onClick={async () => { setBusy(true); setError(""); try { setUrl(URL.createObjectURL(await disputeService.evidence(ticketId, assetId))); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } }}>{label}</Button>
    {error && <span role="alert">{error}</span>}
    <Modal open={!!url} onCancel={() => setUrl(undefined)} footer={null} title="Bằng chứng giao dịch" destroyOnHidden>
      {/* Authenticated bytes are rendered locally; no public storage URL is exposed. */}
      {url && <img src={url} alt="Bằng chứng do một bên giao dịch cung cấp" className="h-auto w-full object-contain" />}
    </Modal></>;
}

function EvidenceUpload({ tradeId, onUploaded, disabled }: { tradeId: string; onUploaded: (ids: string[]) => Promise<void>; disabled?: boolean }) {
  const [files, setFiles] = useState<File[]>([]); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const assets = useRef<{ file: File; id: string }[]>([]);
  return <div className="space-y-2"><label className="block text-sm font-medium">Ảnh bằng chứng (JPEG, PNG, WebP; tối đa 5 MB/ảnh)
    <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy || disabled} className="mt-2 block w-full text-sm" onChange={e => { setFiles(Array.from(e.target.files || [])); assets.current = []; }} /></label>
    <Button disabled={disabled || files.length === 0} loading={busy} onClick={async () => {
      setError(""); if (files.length > 10 || files.some(f => f.size > 5 * 1024 * 1024)) { setError("Chọn tối đa 10 ảnh, mỗi ảnh không vượt 5 MB."); return; }
      setBusy(true); try { for (const file of files) if (!assets.current.some(a => a.file === file)) assets.current.push({ file, id: await disputeService.upload(tradeId, file) });
        await onUploaded(assets.current.map(a => a.id)); setFiles([]); assets.current = [];
      } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
    }}>Bổ sung {files.length || ""} ảnh</Button>{error && <Alert role="alert" type="error" title={error} />}</div>;
}

export function TradeDisputePanel({ tradeId }: { tradeId: string }) {
  const load = useCallback(() => disputeService.eligibility(tradeId), [tradeId]);
  const { data, error, refresh } = useLiveQuery<DisputeEligibility>(load, 10000);
  const [reason, setReason] = useState(""); const [category, setCategory] = useState("OTHER"); const [assets, setAssets] = useState<string[]>([]);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState(""); const key = useRef<string | null>(null);
  const requestKey = () => key.current ??= crypto.randomUUID();
  return <section className="dispute-workspace space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-slate-800">
    <h2 className="text-lg font-semibold">Phản ánh về giao dịch</h2><p className="text-sm text-slate-600">Bạn có thể gửi phản ánh khi nghi ngờ có vấn đề. Hai bên cùng theo dõi và bổ sung bằng chứng trong hồ sơ.</p>
    {(error || message) && <Alert role="alert" type="info" title={message || error} action={<Button onClick={() => void refresh()}>Tải lại</Button>} />}
    {data?.existingDisputeId ? <><p>{data.reason}</p><Link className="font-semibold underline" href={`/disputes/${data.existingDisputeId}`}>Xem và bổ sung hồ sơ hiện có</Link></>
      : data?.canCreateDispute ? <><Form layout="vertical"><Form.Item label="Loại vấn đề"><Select value={category} options={categories} onChange={v => { setCategory(v); key.current = null; }} /></Form.Item>
        <Form.Item label="Mô tả điều bạn nghi ngờ"><Input.TextArea value={reason} maxLength={1000} showCount rows={4} onChange={e => { setReason(e.target.value); key.current = null; }} /></Form.Item></Form>
        <EvidenceUpload tradeId={tradeId} onUploaded={async ids => { setAssets(ids); key.current = null; }} disabled={busy} />
        {assets.length > 0 && <p className="text-sm">Đã chọn {assets.length} ảnh cho phản ánh.</p>}
        <Button type="primary" loading={busy} disabled={reason.trim().length < 10} onClick={async () => { setBusy(true); setMessage(""); try {
          const d = await disputeService.createDispute({ tradeTransactionId: tradeId, reason, category, assetIds: assets, createRequestId: requestKey() });
          setMessage("Đã tiếp nhận phản ánh. Bạn có thể theo dõi trong hồ sơ."); await refresh(); window.location.assign(`/disputes/${d.id}`);
        } catch (e) { setMessage(errorMessage(e)); await refresh(); } finally { setBusy(false); } }}>Gửi phản ánh</Button></>
        : data ? <p className="text-sm text-slate-600">{data.reason}</p> : !error && <Spin />}
  </section>;
}

export function DisputeDetails({ id, staff = false }: { id: string; staff?: boolean }) {
  const [eventPage, setEventPage] = useState(1);
  const load = useCallback(async () => {
    let internal = staff; let ticket: DisputeTicketDto;
    try { ticket = await disputeService.detail(id, internal); }
    catch (e) { if (staff && axios.isAxiosError(e) && e.response?.status === 403) { internal = false; ticket = await disputeService.detail(id); } else throw e; }
    return { ticket, events: await disputeService.events(id, internal, eventPage) };
  }, [id, staff, eventPage]);
  const { data, error, refresh } = useLiveQuery(load);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const [action, setAction] = useState<string>(); const [reason, setReason] = useState(""); const [assignee, setAssignee] = useState<string>();
  const [outcome, setOutcome] = useState<ResolveDisputeRequest["resolutionStatus"]>("REJECTED");
  const [candidates, setCandidates] = useState<{ label: string; value: string }[]>([]);
  const openId = useRef<string | null>(null);
  const attachment = useRef<{ assets: string; key: string } | null>(null);
  useEffect(() => { if (!staff) return; openId.current ??= crypto.randomUUID(); void disputeService.open(id, openId.current).catch(() => {}); }, [id, staff]);
  useEffect(() => {
    const unsubscribe = notificationHubService.subscribeNotification((notif) => {
      const t = notif.notificationType;
      const upper = typeof t === "string" ? t.trim().toUpperCase() : "";
      const isDisputeEvent =
        t === NotificationTypeEnum.DISPUTE_OPENED ||
        t === NotificationTypeEnum.DISPUTE_RESOLVED ||
        upper === "DISPUTE_OPENED" ||
        upper === "DISPUTE_RESOLVED" ||
        upper === "23" ||
        upper === "24";
      if (!isDisputeEvent) return;
      if (!notif.referenceId || notif.referenceId.toLowerCase() === id.toLowerCase()) {
        void refresh();
      }
    });
    return () => { unsubscribe(); };
  }, [id, refresh]);
  const searchStaff = async (keyword = "") => {
    try { const users = await userService.getAdminUsers({ pageSize: 100, keyword }); setCandidates(users.items.filter(u => u.isActive && [1, 2, "ADMIN", "CONSULTANT"].includes(u.role)).map(u => ({ label: u.fullName || u.userName, value: u.id }))); }
    catch (e) { setMessage(errorMessage(e)); }
  };
  const change = async (operation: string, body: DisputeMutation = {}) => {
    if (!data) return; setBusy(true); setMessage("");
    try { await disputeService.mutate(id, operation, { ...body, expectedVersion: data.ticket.version }); await refresh(); }
    catch (e) { setMessage(errorMessage(e)); await refresh(); } finally { setBusy(false); }
  };
  if (!data) return error ? <Alert type="error" title={error} action={<Button onClick={() => void refresh()}>Thử lại</Button>} /> : <Spin />;
  const d = data.ticket; const c = d.capabilities;
  return <article className="dispute-workspace space-y-5 text-slate-800">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-semibold">Hồ sơ phản ánh</h1><p className="text-sm text-slate-600">{d.tradeTransactionCode} · {time(d.createdDate)}</p></div><Button onClick={() => void refresh()}>Làm mới</Button></div>
    {(error || message) && <Alert role="alert" type="warning" title={message || error} />}
    <Space wrap><Tag>{labels[d.status] || d.status}</Tag>{d.isPriority && <Tag color="red">Cần ưu tiên</Tag>}{d.isOverdue && <Tag color="orange">Quá hạn</Tag>}</Space>
    {d.hold?.isActive && <Alert type="warning" title="Giao dịch đang tạm dừng" description="Việc hoàn tất và xử lý tiền của giao dịch đang được giữ lại. Kết luận hồ sơ không đồng nghĩa đã hoàn tiền hoặc giải ngân." />}
    {d.assignedToUserId && <p className="text-sm">Đang được <strong>{d.assignedToDisplayName || "nhân viên"}</strong> xử lý · Hạn: {time(d.reviewDueAt)}</p>}
    <section><h2 className="font-semibold">Nội dung phản ánh</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{d.reason}</p></section>
    <Space wrap>
      {c.canClaim && <Button type="primary" loading={busy} onClick={() => void change("claim")}>Nhận xử lý</Button>}
      {c.canResolve && <Button type="primary" onClick={() => { setAction("resolve"); setReason(""); }}>Ghi kết luận</Button>}
      {c.canAddNote && <Button onClick={() => { setAction("notes"); setReason(""); }}>Ghi chú nội bộ</Button>}
      {c.canReassign && <Button onClick={() => { setAction("reassign"); setReason(""); void searchStaff(); }}>Chuyển người xử lý</Button>}
      {c.canUnassign && <Button onClick={() => { setAction("unassign"); setReason(""); }}>Bỏ phân công</Button>}
      {c.canSetPriority && <Button onClick={() => { setAction("priority"); setReason(""); }}>{d.isPriority ? "Bỏ ưu tiên" : "Đánh dấu ưu tiên"}</Button>}
      {d.hold?.canResume && <Button onClick={() => { setAction("resume"); setReason(""); }}>Tiếp tục giao dịch</Button>}
    </Space>
    {d.adminResolutionNotes && <section className="border-l-4 border-slate-300 pl-4"><h2 className="font-semibold">Kết luận · {time(d.resolvedAt)}</h2><p className="whitespace-pre-wrap text-sm leading-6">{d.adminResolutionNotes}</p></section>}
    <section className="space-y-3"><h2 className="font-semibold">Bằng chứng ({d.proofs?.length || 0}/10)</h2><Space wrap>{d.proofs?.map(p => <EvidenceButton key={p.id} ticketId={id} assetId={p.id} label={`${p.fileName} · ${time(p.uploadedAtUtc)}`} />)}</Space>
      {c.canAddEvidence && <EvidenceUpload tradeId={d.tradeTransactionId} disabled={busy} onUploaded={async ids => {
        try { const signature = [...ids].sort().join(",");
          if (attachment.current?.assets !== signature) attachment.current = { assets: signature, key: crypto.randomUUID() };
          await disputeService.attach(id, { expectedVersion: d.version, requestId: attachment.current.key, assetIds: ids }); await refresh(); }
        catch (e) { await refresh(); throw e; }
      }} />}
    </section>
    <section><h2 className="mb-3 font-semibold">Lịch sử xử lý</h2><ol className="space-y-3 border-l border-slate-200 pl-4">{data.events.items.map((e: DisputeEvent) => <li key={e.id} className="text-sm"><p><strong>{eventLabels[e.action] || e.action}</strong> {e.isInternal && <Tag>Nội bộ</Tag>}</p><p className="text-xs text-slate-500">{time(e.occurredAtUtc)} {e.actorDisplayName && `· ${e.actorDisplayName}`}</p>{e.reason && <p className="mt-1 whitespace-pre-wrap">{e.reason}</p>}</li>)}</ol>
      <Pagination size="small" className="mt-4" current={eventPage} pageSize={20} total={data.events.totalCount} onChange={setEventPage} showSizeChanger={false} />
    </section>
    <Modal className="dispute-workspace" styles={{ container: { background: "var(--admin-surface, #fff)" } }} open={!!action} title={action === "resolve" ? "Ghi kết luận hồ sơ" : action === "resume" ? "Tiếp tục giao dịch" : "Cập nhật xử lý hồ sơ"} onCancel={() => setAction(undefined)} confirmLoading={busy} okText="Xác nhận" cancelText="Đóng" okButtonProps={{ disabled: reason.trim().length < (action === "resolve" ? 10 : 1) || (action === "reassign" && !assignee) }} onOk={async () => {
      setBusy(true); setMessage(""); try {
        if (action === "resolve") await disputeService.resolveDispute(id, { expectedVersion: d.version, resolutionStatus: outcome, resolutionNotes: reason });
        else if (action === "resume" && d.hold) await disputeService.resume(d.hold, reason);
        else if (action) await disputeService.mutate(id, action, { expectedVersion: d.version, reason, assigneeUserId: assignee, isPriority: !d.isPriority, requestId: crypto.randomUUID() });
        setAction(undefined); setReason(""); await refresh();
      } catch (e) { setMessage(errorMessage(e)); await refresh(); } finally { setBusy(false); }
    }}>
      <Form layout="vertical">{action === "resolve" && <Form.Item label="Kết quả"><Select value={outcome} onChange={setOutcome} options={["RESOLVED_FAVOR_BUYER", "RESOLVED_FAVOR_SELLER", "REJECTED"].map(value => ({ value, label: labels[value] }))} /></Form.Item>}
        {action === "reassign" && <Form.Item label="Nhân viên tiếp nhận"><Select showSearch filterOption={false} onSearch={v => void searchStaff(v)} options={candidates} value={assignee} onChange={setAssignee} /></Form.Item>}
        <Form.Item label={action === "resolve" ? "Kết luận công khai cho hai bên" : action === "notes" ? "Ghi chú chỉ nhân viên thấy" : "Lý do"}><Input.TextArea value={reason} rows={5} maxLength={action === "notes" || action === "resolve" ? 2000 : 500} showCount onChange={e => setReason(e.target.value)} /></Form.Item>
        {message && <Alert role="alert" type="warning" title={message} />}
      </Form>
    </Modal>
  </article>;
}

export function DisputeQueue() {
  const [view, setView] = useState("UNASSIGNED"); const [page, setPage] = useState(1); const [keyword, setKeyword] = useState("");
  const load = useCallback(() => view === "HOLDS" ? disputeService.holds(page) : disputeService.queue(view, page, keyword), [view, page, keyword]);
  const { data, error, refresh } = useLiveQuery<PagedResult<DisputeTicketDto> | PagedResult<DisputeHold>>(load, 10000);
  const [selected, setSelected] = useState<string>();
  const [exportError, setExportError] = useState(""); const [exporting, setExporting] = useState(false);
  useEffect(() => {
    const unsubscribe = notificationHubService.subscribeNotification((notif) => {
      const t = notif.notificationType;
      const upper = typeof t === "string" ? t.trim().toUpperCase() : "";
      const isDisputeEvent =
        t === NotificationTypeEnum.DISPUTE_OPENED ||
        t === NotificationTypeEnum.DISPUTE_RESOLVED ||
        upper === "DISPUTE_OPENED" ||
        upper === "DISPUTE_RESOLVED" ||
        upper === "23" ||
        upper === "24";
      if (isDisputeEvent) {
        void refresh();
      }
    });
    return () => { unsubscribe(); };
  }, [refresh]);
  return <div className="dispute-workspace space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold">Khiếu nại và phản ánh</h1><p className="text-sm text-slate-500">Nhận xử lý, xác minh và theo dõi kết quả theo giao dịch.</p></div><Button onClick={() => void refresh()}>Làm mới</Button></div>
    <Space wrap><label className="text-sm">Hàng đợi <Select value={view} style={{ minWidth: 190 }} onChange={v => { setView(v); setPage(1); }} options={[
      ["UNASSIGNED", "Chưa phân công"], ["MINE", "Của tôi"], ["OVERDUE", "Quá hạn"], ["PRIORITY", "Cần ưu tiên"], ["HISTORY", "Tất cả hồ sơ"],
      ...(authService.getUser()?.role?.toUpperCase() === "ADMIN" ? [["HOLDS", "Giao dịch đang tạm giữ"]] : [])].map(([value, label]) => ({ value, label }))} /></label>
      <Input.Search aria-label="Tìm hồ sơ" placeholder="Mã giao dịch hoặc nội dung" allowClear onSearch={v => { setKeyword(v); setPage(1); }} />
    </Space>
    {authService.getUser()?.role?.toUpperCase() === "ADMIN" && <Button loading={exporting} onClick={async () => {
      setExporting(true); setExportError(""); try {
        const blob = await disputeService.exportDisputes({ keyword }); const url = URL.createObjectURL(blob);
        const link = document.createElement("a"); link.href = url; link.download = "Bao-cao-phan-anh.xlsx"; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (e) { setExportError(errorMessage(e)); } finally { setExporting(false); }
    }}>Xuất báo cáo Excel theo từ khóa</Button>}
    {exportError && <Alert role="alert" type="error" title={exportError} />}
    {error && <Alert role="alert" type="error" title={error} action={<Button onClick={() => void refresh()}>Thử lại</Button>} />}
    {view === "HOLDS" ? <AdminDataTable<DisputeHold> rowKey="id" loading={!data && !error} dataSource={data?.items as DisputeHold[]} columns={[
      { title: "Tạm giữ từ", dataIndex: "heldAtUtc", render: time }, { title: "Bước tiếp theo", render: (_, h) => h.canResume ? "Có thể tiếp tục sau kết luận" : "Cần quản trị xử lý giao dịch riêng" },
      { title: "Hồ sơ", render: (_, h) => <Button onClick={() => setSelected(h.ticketId)}>Xem hồ sơ</Button> }]} pagination={{ current: page, pageSize: 20, total: data?.totalCount, onChange: setPage, showSizeChanger: false }} />
      : <AdminDataTable<DisputeTicketDto> rowKey="id" loading={!data && !error} dataSource={data?.items as DisputeTicketDto[]} columns={[
        { title: "Giao dịch", dataIndex: "tradeTransactionCode", width: 180 }, { title: "Phản ánh", dataIndex: "reason", width: 280, ellipsis: true },
        { title: "Trạng thái", dataIndex: "status", render: s => labels[s] || s }, { title: "Người xử lý", dataIndex: "assignedToDisplayName", render: v => v || "Chưa phân công" },
        { title: "Hạn xử lý", render: (_, d) => <span>{time(d.reviewDueAt)}{d.isOverdue && <Tag color="orange">Quá hạn</Tag>}{d.isPriority && <Tag color="red">Ưu tiên</Tag>}</span> },
        { title: "Thao tác", render: (_, d) => <Button onClick={() => setSelected(d.id)}>Mở hồ sơ</Button> }
      ]} locale={{ emptyText: <Empty description="Không có hồ sơ trong hàng đợi này" /> }} pagination={{ current: page, pageSize: 20, total: data?.totalCount, onChange: setPage, showSizeChanger: false }} />}
    <RightDrawer open={!!selected} size="xl" onClose={() => { setSelected(undefined); void refresh(); }} title="Xử lý phản ánh & khiếu nại">
      <DrawerBody>
        {selected && <DisputeDetails key={selected} id={selected} staff />}
      </DrawerBody>
    </RightDrawer>
  </div>;
}
