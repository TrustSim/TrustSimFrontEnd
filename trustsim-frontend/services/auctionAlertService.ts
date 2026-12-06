import { apiFetch } from './apiClient';

export interface AuctionAlertInput {
  name: string;
  isEnabled: boolean;
  auctionType?: number | null;
  carrierId?: string | null;
  categoryId?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  expectedVersion?: number;
}
export interface AuctionAlertPreference extends AuctionAlertInput {
  id: string;
  version: number;
  lastSentAt?: string | null;
}
function normalize(p: AuctionAlertPreference): AuctionAlertPreference {
  const type = String(p.auctionType ?? '');
  return { ...p, auctionType: type === 'ENGLISH' || type === '0' ? 0 : type === 'DUTCH' || type === '1' ? 1 : null };
}

export const auctionAlertService = {
  async list() {
    const r = await apiFetch<AuctionAlertPreference[]>('/AuctionAlerts');
    if (!r.success || !r.data) throw new Error(r.message || 'Không tải được nhu cầu. Vui lòng đăng nhập và thử lại.');
    return r.data.map(normalize);
  },
  async save(input: AuctionAlertInput, id?: string) {
    const r = await apiFetch<AuctionAlertPreference>(`/AuctionAlerts${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST', body: JSON.stringify(input),
    });
    if (!r.success || !r.data) throw new Error(r.message || 'Không lưu được nhu cầu.');
    return normalize(r.data);
  },
  async remove(p: AuctionAlertPreference) {
    const r = await apiFetch<boolean>(`/AuctionAlerts/${p.id}?expectedVersion=${p.version}`, { method: 'DELETE' });
    if (!r.success) throw new Error(r.message || 'Không xóa được nhu cầu.');
  },
};
