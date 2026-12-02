import api from '@/lib/api';

export type SpinCodeStatus = 'AVAILABLE' | 'RESERVED' | 'USED';

export type SpinPrize = {
  id: string;
  rewardKey: string;
  label: string;
  type: 'FLASH_POINT' | 'PHYSICAL' | 'REDEEM' | 'GIMMICK' | null;
  pointValue: number | null;
  stock: number;
  weight: number;
  isGimmick: boolean;
  forceNextWin: boolean;
  winnableFrom: string | null;
  winnableUntil: string | null;
  /** Hadiah tebus: artikel (sku_parent) yang boleh ditebus. */
  redeemSkus?: string[];
  redeemPrice?: number | null;
  isActive: boolean;
  /** Sudah dimenangkan (hadiah nyata). */
  awarded: number;
  /** Roda berhenti di sini saat hadiahnya pajangan (pembeli tidak dapat apa-apa). */
  missed: number;
};

export type UpdateSpinPrizePayload = Partial<{
  stock: number;
  weight: number;
  isActive: boolean;
  isGimmick: boolean;
  forceNextWin: boolean;
  winnableFrom: string | null;
  winnableUntil: string | null;
  redeemSkus: string[];
}>;

export type SpinOverview = {
  campaign: {
    slug: string;
    isActive: boolean;
    startsAt: string | null;
    endsAt: string | null;
    open: boolean;
  } | null;
  codes: Record<SpinCodeStatus, number> & { total: number };
  prizes: SpinPrize[];
};

export type SpinCode = {
  id: string;
  code: string;
  status: SpinCodeStatus;
  reservedAt: string | null;
  usedAt: string | null;
  rewardKey: string | null;
  outcome: 'won' | 'already_won' | null;
  label: string | null;
  pointValue: number | null;
  fulfilledAt: string | null;
  adminNote: string | null;
  user: { id: string; name: string | null; email: string; phone: string | null } | null;
  /** Order tempat hadiah barang ikut dikirim. Batal = hadiah menunggu order berikutnya. */
  order: { id: string; orderNumber: string; status: string } | null;
};

/** Master Spin ONE MORE THING — backend: /admin/spin. */
export const spinService = {
  async overview(): Promise<SpinOverview> {
    const { data } = await api.get<SpinOverview>('/admin/spin/overview');
    return data;
  },
  async codes(): Promise<SpinCode[]> {
    const { data } = await api.get<SpinCode[]>('/admin/spin/codes');
    return data;
  },
  async updatePrize(id: string, body: UpdateSpinPrizePayload) {
    await api.patch(`/admin/spin/prizes/${id}`, body);
  },
  async updateCampaign(body: { isActive?: boolean; startsAt?: string | null; endsAt?: string | null }) {
    await api.patch('/admin/spin/campaign', body);
  },
  async importCodes(codes: string[]) {
    const { data } = await api.post<{ received: number; added: number; duplicates: number; invalid: string[] }>(
      '/admin/spin/codes/import',
      { codes },
    );
    return data;
  },
  async toggleFulfilled(id: string, note?: string) {
    await api.post(`/admin/spin/codes/${id}/fulfill`, { note });
  },
};
