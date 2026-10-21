import api from '@/lib/api';

export type JrfClaimStatus = 'ISSUED' | 'USED' | 'EXPIRED' | 'REJECTED';

export type JrfClaim = {
  id: string;
  bib: string;
  category: '5K' | '10K' | 'HM' | 'FM';
  nama: string;
  phone: string;
  email: string;
  screenshotUrl: string;
  voucherId: string;
  ipAddress: string | null;
  claimedAt: string;
  code: string;
  nominal: number;
  expiredAt: string;
  status: JrfClaimStatus;
  orderId: string | null;
  orderNumber: string | null;
  orderStatus: string | null;
  orderTotal: number | null;
  discountUsed: number | null;
  usedAt: string | null;
};

export const jrfService = {
  async claims(): Promise<JrfClaim[]> {
    const { data } = await api.get<JrfClaim[]>('/jrf/claims');
    return data;
  },

  /** Nonaktifkan / aktifkan lagi kode klaim (mis. screenshot ternyata palsu). */
  async setVoucherActive(voucherId: string, isActive: boolean): Promise<void> {
    await api.patch(`/vouchers/${voucherId}`, { isActive });
  },
};
