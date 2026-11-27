'use client';

import { useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, List, Modal, Select, Space, Switch, Typography } from 'antd';
import { Bell } from 'lucide-react';
import { auctionAlertService, AuctionAlertInput, AuctionAlertPreference } from '@/services/auctionAlertService';
import { getCarriers, SimCarrierDto } from '@/services/carrierService';
import { getCategories, SimCategoryDto } from '@/services/categoryService';

export default function AuctionAlertManager({ initial, label = 'Lưu nhu cầu & nhận thông báo' }: {
  initial?: Partial<AuctionAlertInput>; label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AuctionAlertPreference[]>([]);
  const [carriers, setCarriers] = useState<SimCarrierDto[]>([]);
  const [categories, setCategories] = useState<SimCategoryDto[]>([]);
  const [editing, setEditing] = useState<AuctionAlertPreference>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [ready, setReady] = useState(false);
  const [form] = Form.useForm<AuctionAlertInput>();
  const report = (e: unknown) => setError(e instanceof Error ? e.message : 'Thao tác thất bại. Vui lòng tải lại nếu nhu cầu đã thay đổi.');
  const refresh = async () => setItems(await auctionAlertService.list());
  async function show() {
    setOpen(true); setBusy(true); setReady(false); setError(''); setNotice(''); setEditing(undefined);
    form.resetFields(); form.setFieldsValue({ name: 'SIM phù hợp với tôi', isEnabled: true, ...initial });
    try {
      const [saved, c, g] = await Promise.all([auctionAlertService.list(), getCarriers(), getCategories()]);
      setItems(saved); setCarriers(c); setCategories(g); setReady(true);
    } catch (e) { report(e); } finally { setBusy(false); }
  }
  async function save(values: AuctionAlertInput) {
    setBusy(true); setError(''); setNotice('');
    try {
      await auctionAlertService.save({ ...values, expectedVersion: editing?.version }, editing?.id);
      await refresh(); setEditing(undefined); form.resetFields();
      setNotice('Đã lưu nhu cầu. Bạn có thể bật/tắt gợi ý trong danh sách bên dưới.');
    } catch (e) { report(e); } finally { setBusy(false); }
  }
  async function toggle(p: AuctionAlertPreference) {
    setBusy(true); setError('');
    try { await auctionAlertService.save({ ...p, isEnabled: !p.isEnabled, expectedVersion: p.version }, p.id); await refresh(); }
    catch (e) { report(e); } finally { setBusy(false); }
  }
  async function remove(p: AuctionAlertPreference) {
    setBusy(true); setError('');
    try { await auctionAlertService.remove(p); await refresh(); if (editing?.id === p.id) { setEditing(undefined); form.resetFields(); } }
    catch (e) { report(e); } finally { setBusy(false); }
  }
  return <>
    <Button onClick={() => void show()} icon={<Bell size={16} aria-hidden="true" />} style={{ minHeight: 44 }}>{label}</Button>
    <Modal open={open} title="Nhu cầu đã lưu" onCancel={() => setOpen(false)} footer={null} width={680} forceRender>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Paragraph>Chỉ nhận gợi ý khi phiên mới phù hợp mở đăng ký. Tối đa 2 gợi ý/24 giờ, cách nhau 6 giờ; các giới hạn có thể được điều chỉnh. Từ khóa tìm SIM và trạng thái phiên không được lưu. Chỉ thông báo trong ứng dụng.</Typography.Paragraph>
        {error && <Alert type="error" title={error} showIcon action={<Button disabled={busy} onClick={() => void show()}>Tải lại</Button>} />}
        {notice && <div role="status"><Alert type="success" title={notice} showIcon /></div>}
        <Form form={form} layout="vertical" onFinish={save} initialValues={{ name: 'SIM phù hợp với tôi', isEnabled: true }} disabled={busy || !ready}>
          <Form.Item name="name" label="Tên nhu cầu" rules={[{ required: true, whitespace: true, max: 100 }]}><Input maxLength={100} /></Form.Item>
          <Form.Item name="carrierId" label="Nhà mạng"><Select allowClear placeholder="Mọi nhà mạng" options={carriers.map(c => ({ value: c.id, label: c.carrierName }))} /></Form.Item>
          <Form.Item name="categoryId" label="Danh mục SIM"><Select allowClear placeholder="Mọi danh mục" options={categories.map(c => ({ value: c.id, label: c.categoryName }))} /></Form.Item>
          <Form.Item name="auctionType" label="Kiểu đấu giá"><Select allowClear placeholder="Mọi kiểu đấu giá" options={[{ value: 0, label: 'Kiểu Anh' }, { value: 1, label: 'Kiểu Hà Lan' }]} /></Form.Item>
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <Form.Item name="minPrice" label="Giá khởi điểm từ (VND)"><InputNumber min={0} precision={0} style={{ width: '100%' }} /></Form.Item>
            <Form.Item name="maxPrice" label="Giá khởi điểm đến (VND)"><InputNumber min={1} precision={0} style={{ width: '100%' }} /></Form.Item>
          </div>
          <Form.Item name="isEnabled" label="Nhận gợi ý trong ứng dụng" valuePropName="checked"><Switch /></Form.Item>
          <Space wrap><Button type="primary" htmlType="submit" loading={busy}>{editing ? 'Lưu thay đổi' : 'Lưu nhu cầu'}</Button>
            {editing && <Button onClick={() => { setEditing(undefined); form.resetFields(); }}>Hủy sửa</Button>}</Space>
        </Form>
        <List loading={busy} dataSource={items} locale={{ emptyText: 'Chưa có nhu cầu. Chọn ít nhất một tiêu chí rồi lưu để nhận gợi ý.' }} renderItem={p => <List.Item>
          <div style={{ width: '100%' }}><Typography.Text strong>{p.name}</Typography.Text>
            <div>{p.isEnabled ? 'Đang bật' : 'Đã tắt'} · Lần gửi gần nhất: {p.lastSentAt ? new Date(p.lastSentAt).toLocaleString('vi-VN') : 'Chưa gửi'}</div>
            <Space wrap><Button disabled={busy} onClick={() => { setEditing(p); form.resetFields(); form.setFieldsValue(p); }}>Sửa</Button>
              <Button disabled={busy} onClick={() => void toggle(p)}>{p.isEnabled ? 'Tắt gợi ý' : 'Bật gợi ý'}</Button>
              <Button danger disabled={busy} onClick={() => Modal.confirm({ title: `Xóa nhu cầu “${p.name}”?`, okText: 'Xóa', cancelText: 'Giữ lại', onOk: () => remove(p) })}>Xóa</Button></Space>
          </div>
        </List.Item>} />
      </Space>
    </Modal>
  </>;
}
