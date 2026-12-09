import api from '@/lib/api';

export type PybRewardKey = 'FREE_SNEAKERS' | 'SF_SOCKS' | 'FP_150K' | 'FP_100K' | 'FP_50K' | 'NONE';

export type PybPrize = {
  id: string;
  rewardKey: PybRewardKey;
  label: string;
  outcome: 'free-sneakers' | 'sf-socks' | 'flash-point' | 'none' | null;
  pointValue: number | null;
  stock: number;
  weight: number;
  forceNextWin: boolean;
  winnableFrom: string | null;
  winnableUntil: string | null;
  isActive: boolean;
  /** Ikut undian saat ini (stok, jadwal, aktif). */
  winnable: boolean;
  /** Sudah keluar (termasuk NOT THIS TIME untuk NONE). */
  awarded: number;
};

export type PybDay = {
  /** YYYY-MM-DD (WIB) */
  date: string;
  quota: number | null;
  won: number;
  none: number;
  left: number | null;
};

/** Alokasi harian per jenis hadiah (carry over), seperti sheet alokasi. */
export type PybAllocationDay = {
  /** YYYY-MM-DD (WIB) */
  date: string;
  /** Kuota baru hari itu. */
  planned: Record<string, number>;
  /** Hadiah yang benar-benar keluar hari itu. */
  issued: Record<string, number>;
  /** Kuota baru + sisa hari sebelumnya. */
  available: Record<string, number>;
  /** Sisa yang dibawa ke hari berikutnya. */
  carryOut: Record<string, number>;
};

export type PybOverview = {
  campaign: {
    slug: string;
    isActive: boolean;
    startsAt: string | null;
    endsAt: string | null;
    phase: 'before' | 'open' | 'ended';
  } | null;
  today: string;
  plays: number;
  /** Order lunas di website dalam periode yang belum dipakai main. */
  pendingChances: number;
  prizes: PybPrize[];
  days: PybDay[];
  allocationKeys: PybRewardKey[];
  allocation: PybAllocationDay[];
};

export type PybPlay = {
  id: string;
  createdAt: string;
  boxIndex: number;
  rewardKey: PybRewardKey;
  outcome: 'won' | 'none';
  label: string;
  pointValue: number | null;
  fulfilledAt: string | null;
  adminNote: string | null;
  user: { id: string; name: string | null; email: string; phone: string | null } | null;
  order: { id: string; orderNumber: string; status: string } | null;
};

export type UpdatePybPrizePayload = Partial<{
  stock: number;
  weight: number;
  isActive: boolean;
  forceNextWin: boolean;
  winnableFrom: string | null;
  winnableUntil: string | null;
}>;

/** Pengaturan PICK YOUR BOX! (FLASH DAY!) — backend: /admin/pick-your-box. */
export const pickYourBoxService = {
  async overview(): Promise<PybOverview> {
    const { data } = await api.get<PybOverview>('/admin/pick-your-box/overview');
    return data;
  },
  async plays(): Promise<PybPlay[]> {
    const { data } = await api.get<PybPlay[]>('/admin/pick-your-box/plays');
    return data;
  },
  async updateCampaign(body: { isActive?: boolean; startsAt?: string | null; endsAt?: string | null }) {
    await api.patch('/admin/pick-your-box/campaign', body);
  },
  async updatePrize(id: string, body: UpdatePybPrizePayload) {
    await api.patch(`/admin/pick-your-box/prizes/${id}`, body);
  },
  /** quota null = hapus batas hari itu. */
  async setQuota(date: string, quota: number | null) {
    await api.put('/admin/pick-your-box/quotas', { date, quota });
  },
  async setAllocation(date: string, rewardKey: PybRewardKey, quota: number) {
    await api.put('/admin/pick-your-box/allocations', { date, rewardKey, quota });
  },
  async toggleFulfilled(id: string, note?: string) {
    await api.post(`/admin/pick-your-box/plays/${id}/fulfill`, { note });
  },
};
