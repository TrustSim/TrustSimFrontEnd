"use client";

import { useEffect, useRef, useState } from 'react';
import { Button, Image, Input, Modal, Progress, Tag, Upload, Alert } from 'antd';
import { Camera, Upload as UploadIcon } from 'lucide-react';
import { tradeService } from '@/services/tradeService';
import type { SimTransferDetailsDto } from '@/types/trade';

const statusLabels: Record<string, string> = { PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Cần nộp lại', WITHDRAWN: 'Đã thu hồi' };
const statusColors: Record<string, string> = { PENDING: 'gold', APPROVED: 'green', REJECTED: 'red', WITHDRAWN: 'default' };

export default function TransferEvidencePanel({ tradeId, transfer, onRefresh }: { tradeId: string; transfer: SimTransferDetailsDto | null; onRefresh: () => Promise<void> }) {
  const [files, setFiles] = useState<File[]>([]);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const key = useRef<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => { const urls = files.map(file => URL.createObjectURL(file)); setPreviews(urls); return () => urls.forEach(url => URL.revokeObjectURL(url)); }, [files]);
  if (!transfer) return <Alert type="warning" message="Không tải được tiến trình chuyển nhượng" action={<Button onClick={() => void onRefresh()}>Thử lại</Button>} />;
  const proofs = transfer.proofs ?? [];
  const sellerApproved = proofs.some(p => p.proofType === 'SELLER_HANDOVER' && p.proofStatus === 'APPROVED');
  const buyerApproved = proofs.some(p => p.proofType === 'BUYER_RECEIPT' && p.proofStatus === 'APPROVED');
  const completed = transfer.simTransferStatus === 'COMPLETED' || Boolean(transfer.completedAt);
  const ownType = transfer.isSeller ? 'SELLER_HANDOVER' : 'BUYER_RECEIPT';
  const pending = proofs.find(p => p.proofType === ownType && p.proofStatus === 'PENDING');
  const add = (next: File[]) => { if (next.some(file => !file.type.startsWith('image/'))) { setError('Vui lòng chọn tệp hình ảnh.'); return; } key.current = null; setError(''); setFiles(current => [...current, ...next]); };
  const submit = async () => {
    if (!files.length || busy) return;
    setBusy(true); setError(''); setProgress(0);
    key.current ??= crypto.randomUUID();
    try { await tradeService.submitProofBatch(tradeId, files, ownType, description, key.current, setProgress); setFiles([]); setDescription(''); key.current = null; await onRefresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không thể gửi hồ sơ. Ảnh của bạn vẫn được giữ để thử lại.'); }
    finally { setBusy(false); }
  };
  const withdraw = (id: string, version?: number) => Modal.confirm({ title: 'Thu hồi bộ hồ sơ?', content: 'Bộ hồ sơ này sẽ dừng chờ duyệt. Bạn có thể chọn ảnh và nộp bộ mới.', okText: 'Thu hồi', cancelText: 'Giữ hồ sơ', onOk: async () => { try { await tradeService.withdrawProof(id, version); await onRefresh(); } catch(e) { setError(e instanceof Error ? e.message : 'Không thể thu hồi.'); await onRefresh(); throw e; } } });
  return <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
    <h2 className="text-lg font-semibold text-[#001743]">{completed ? 'Chuyển nhượng đã hoàn tất' : transfer.isSeller ? 'Hồ sơ chuyển nhượng của bạn' : 'Hồ sơ nhận SIM của bạn'}</h2>
    <ol className="my-5 grid gap-3 border-y border-slate-100 py-4 sm:grid-cols-3">{[['Người bán nộp hồ sơ', sellerApproved ? 'Đã duyệt' : transfer.hasPendingSellerProof ? 'Chờ TrustSim duyệt' : 'Chờ nộp'], ['Người mua nộp hồ sơ', buyerApproved ? 'Đã duyệt' : transfer.hasPendingBuyerProof ? 'Chờ TrustSim duyệt' : sellerApproved ? 'Có thể nộp' : 'Chờ hồ sơ người bán'], ['Hoàn tất', completed ? 'Đã sang tên và giải ngân' : 'Sau khi hai bên được duyệt']].map(([label, state]) => <li key={label}><div className="text-sm font-semibold text-[#001743]">{label}</div><div className="mt-1 text-xs text-slate-500">{state}</div></li>)}</ol>
    {error && <Alert className="mb-4" type="error" showIcon message={error} />}
    {transfer.canSubmitProof && !completed ? <div className="space-y-4">
      <p className="text-sm text-slate-600">{transfer.isSeller ? 'Sau khi sang tên tại cửa hàng, tải các ảnh giấy tờ chuyển nhượng rõ nét để TrustSim kiểm tra.' : 'Hồ sơ người bán đã được duyệt. Tải ảnh giấy tờ nhận SIM và thông tin thuê bao liên quan để TrustSim kiểm tra.'}</p>
      <Upload.Dragger accept="image/*" multiple showUploadList={false} disabled={busy} beforeUpload={file => { add([file]); return false; }}><UploadIcon className="mx-auto mb-2" size={22} /><p>Chọn hoặc kéo ảnh vào đây</p><p className="mt-1 text-xs text-slate-500">Nhiều ảnh trong một bộ hồ sơ</p></Upload.Dragger>
      <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={e => { add(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <Button disabled={busy} icon={<Camera size={15} />} onClick={() => camera.current?.click()}>Chụp ảnh</Button>
      <Image.PreviewGroup><div className="flex flex-wrap gap-3">{files.map((file, i) => <div key={`${file.name}-${i}`} className="w-24"><Image src={previews[i]} width={96} height={80} style={{ objectFit:'cover' }} alt={file.name} /><Button disabled={busy} type="text" size="small" onClick={() => { key.current = null; setFiles(items => items.filter((_, n) => n !== i)); }}>Bỏ ảnh {i + 1}</Button></div>)}</div></Image.PreviewGroup>
      <Input.TextArea disabled={busy} value={description} maxLength={500} rows={2} placeholder="Ghi chú về bộ hồ sơ (không bắt buộc)" onChange={e => { key.current = null; setDescription(e.target.value); }} />
      {busy && <Progress percent={progress} />}
      <Button type="primary" loading={busy} disabled={!files.length} onClick={submit}>{transfer.isSeller ? 'Nộp hồ sơ chuyển nhượng' : 'Nộp hồ sơ nhận SIM'}</Button>
    </div> : !completed ? <p className="text-sm text-slate-600">{pending ? 'Hồ sơ đã được gửi. TrustSim đang kiểm tra; bạn có thể thu hồi nếu cần thay ảnh.' : !sellerApproved ? 'Đang chờ người bán hoàn tất hồ sơ chuyển nhượng.' : 'Đang chờ người mua hoặc TrustSim hoàn tất kiểm tra hồ sơ.'}</p> : <p className="text-sm text-slate-600">Hồ sơ hai bên đã được duyệt. Xem chứng từ tất toán trong tài liệu giao dịch.</p>}
    <div className="mt-6 divide-y divide-slate-100"><h3 className="pb-3 text-sm font-semibold">Hồ sơ và lịch sử nộp</h3>{!proofs.length && <p className="py-4 text-sm text-slate-500">Chưa có bộ hồ sơ được nộp.</p>}{proofs.map(proof => <article className="py-4" key={proof.id}><div className="flex flex-wrap items-center gap-2"><strong className="text-sm">{proof.proofType === 'SELLER_HANDOVER' ? 'Hồ sơ người bán' : 'Hồ sơ người mua'}</strong><Tag color={statusColors[proof.proofStatus]}>{statusLabels[proof.proofStatus] ?? proof.proofStatus}</Tag><span className="text-xs text-slate-500">{new Date(proof.createdDate).toLocaleString('vi-VN')}</span>{proof.proofStatus === 'PENDING' && proof.proofType === ownType && <Button size="small" onClick={() => withdraw(proof.id, proof.version)}>Thu hồi</Button>}</div>{proof.description && <p className="mt-2 text-sm text-slate-600">{proof.description}</p>}{proof.rejectionReason && <Alert className="my-2" type="error" message={`Lý do yêu cầu nộp lại: ${proof.rejectionReason}`} />}<Image.PreviewGroup><div className="mt-3 flex flex-wrap gap-2">{(proof.images ?? []).map(image => <Image key={image.id} src={image.imageUrl} width={88} height={72} style={{objectFit:'cover'}} alt={image.fileName || 'Ảnh hồ sơ'} />)}</div></Image.PreviewGroup></article>)}</div>
  </section>;
}
