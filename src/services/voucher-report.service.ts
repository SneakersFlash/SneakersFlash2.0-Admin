import api from '@/lib/api';

// ─── Tipe ─────────────────────────────────────────────────────────────────────

export type VoucherReportTotals = {
  orders: number;
  paidOrders: number;
  cancelledOrders: number;
  discount: number;
  revenue: number;
};

export type VoucherReportRow = VoucherReportTotals & {
  id: string;
  code: string;
  name: string;
  discountType: 'percentage' | 'fixed_amount' | 'free_shipping';
  discountValue: number;
  isActive: boolean;
  expiresAt: string;
  campaignId: string;
  campaignName: string;
  buyers: number;
  lastUsedAt: string;
};

export type VoucherReportCampaign = VoucherReportTotals & {
  id: string;
  name: string;
  vouchersUsed: number;
};

export type VoucherReport = {
  total: VoucherReportTotals & {
    vouchersUsed: number;
    allPaidOrders: number;
    allRevenue: number;
  };
  byCampaign: VoucherReportCampaign[];
  byVoucher: VoucherReportRow[];
  daily: { date: string; orders: number; paidOrders: number; discount: number }[];
  campaigns: { id: string; name: string }[];
};

export type VoucherReportQuery = {
  from?: string;
  to?: string;
  campaignId?: string;
};

// ─── Service ──────────────────────────────────────────────────────────────────

export const voucherReportService = {
  async report(query: VoucherReportQuery): Promise<VoucherReport> {
    const { data } = await api.get<VoucherReport>('/admin/vouchers/report', {
      params: query,
    });
    return data;
  },
};
