import api from '@/lib/api';

// QRIS manual ShopeePay / SPayLater — pembeli bayar ke QRIS toko lalu unggah
// bukti; admin mencocokkan dengan mutasi ShopeePay Merchant lalu terima/tolak.
export type ManualQrisFilter = 'awaiting' | 'unpaid' | 'approved' | 'rejected';

export type ManualQrisOrder = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string | null;
  finalAmount: number;
  createdAt: string;
  paidAt: string | null;
  paymentExpiresAt: string | null;
  paymentProofUrl: string | null;
  paymentProofAt: string | null;
  cancellationReason: string | null;
  shippingRecipientName: string;
  shippingPhone: string;
  itemCount: number;
  user: { name: string | null; email: string; phone: string | null } | null;
};

export type ManualQrisList = {
  data: ManualQrisOrder[];
  meta: { total: number; page: number; limit: number; lastPage: number; awaitingCount: number };
};

export const manualQrisService = {
  async list(status: ManualQrisFilter, page = 1): Promise<ManualQrisList> {
    const { data } = await api.get<ManualQrisList>('/manual-qris/admin', {
      params: { status, page, limit: 20 },
    });
    return data;
  },
  async approve(id: string) {
    const { data } = await api.patch(`/manual-qris/admin/${id}/approve`);
    return data;
  },
  async reject(id: string, reason: string) {
    const { data } = await api.patch(`/manual-qris/admin/${id}/reject`, { reason });
    return data;
  },
};
