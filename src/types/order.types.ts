// ─── Enums ────────────────────────────────────────────────────────────────────

export type OrderStatus =
  | 'pending'
  | 'waiting_payment'
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'completed'
  | 'cancelled'
  | 'returned';

export type PaymentMethod =
  | 'bca_va' | 'bni_va' | 'bri_va' | 'mandiri_va' | 'permata_va'
  | 'gopay' | 'shopeepay' | 'qris' | 'akulaku' | 'credit_card'
  | 'bank_transfer' | 'cod' | 'qris_manual';

export type PaymentStatus = 
  | 'pending'
  | 'success'
  | 'failed'
  | 'expired'
  | 'refunded';
  
// ─── Sub-entities ─────────────────────────────────────────────────────────────

export interface OrderAddress {
  recipientName: string;
  phone: string;
  street: string;
  subdistrict: string;      // Nama kecamatan, mis. "KEBAYORAN BARU"
  subdistrictId?: string;   // ID Komerce/RajaOngkir, mis. "17543"
  village?: string;         // Nama kelurahan/desa (order sejak 12 Okt 2026)
  city: string;
  province: string;
  postalCode: string;
  notes?: string;
}

export interface CourierInfo {
  name: string;
  service: string;
  cost: number;
  trackingNumber?: string;
}

export interface OrderItem {
  id: string;
  productName: string;
  variantSku: string;      // Menyesatkan: isinya variantName. Dipertahankan demi pemakai lama.
  sku?: string;            // SKU asli, mis. "IH7318677"
  variantName?: string;    // Nama varian, mis. "42"
  size: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  imageUrl?: string | string[] | null; // Backend mengirim array atau null
}

export interface OrderUser {
  name: string;
  email: string;
  phone?: string;
  // id tidak di-return oleh backend
}

export interface OrderVoucherDetail {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  discountType: 'percentage' | 'fixed_amount';
  discountValue: number;
  maxDiscountAmount?: number | null;
  minPurchaseAmount: number;
  campaignName?: string | null;
  scopedEventTitle?: string | null; // voucher yang cuma berlaku untuk satu event
}

export interface OrderPointsTransaction {
  id: string;
  type: 'earn' | 'redeem' | 'refund' | 'adjustment';
  amount: number;       // bertanda: negatif = poin dipotong
  balanceAfter: number;
  note?: string | null;
  createdAt: string;
}

export type OrderChannel = 'ads' | 'kol' | 'organik';

// ─── Main Order entity ────────────────────────────────────────────────────────

export interface Order {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  storefront?: 'SF' | 'TS' | null;
  // Sumber pesanan dari UTM klik terakhir (tercatat sejak 8 Okt 2026).
  channel?: OrderChannel;
  utm?: {
    source: string | null;
    medium: string | null;
    campaign: string | null;
    content: string | null;
  };
  paymentMethod: PaymentMethod;
  paymentStatus?: string | null;
  paymentProofUrl?: string | null;
  paymentExpiresAt?: string | null;
  cancellationReason?: string | null;
  /** Hadiah barang spin ONE MORE THING yang wajib ikut dikemas (catatan gudang). */
  bonusNote?: string | null;
  /** Hadiah spin yang ikut dikirim gratis, ditampilkan di rincian barang. */
  bonusItems?: { code: string; rewardKey: string; label: string; quantity: number; price: number; source?: string }[];
  cancellationSource?: string | null;
  cancelledAt?: string | null;
  voucherCode?: string | null;

  subtotal: number;
  shippingCost: number;
  discountAmount: number;   // potongan voucher (orders.discount_total)
  total: number;

  // ─── Komponen potongan & biaya lain ────────────────────────────────────────
  // final = subtotal + shippingCost - shippingSubsidy + taxAmount + uniqueCode
  //         - discountAmount - pointsRedeemed
  // shippingCashback TIDAK memotong tagihan customer (cashback kurir ke merchant).
  shippingSubsidy?:  number;
  shippingCashback?: number;
  taxAmount?:        number;
  uniqueCode?:       number;

  // Hanya terisi di GET /orders/:id, bukan di daftar order.
  voucher?: OrderVoucherDetail | null;
  voucherUsages?: { id: string; discountAmount: number; createdAt: string }[];
  pointsTransactions?: OrderPointsTransaction[];

  // ─── Lion Parcel / Komerce routing fields ──────────────────────────────────
  komerceOrderId?:    string | null;
  lionParcelSttId?:   string | null;
  shippingProvider?:  'LION_PARCEL' | 'KOMERCE' | null;
  awb?:               string | null;
  trackingNumber?:    string | null;
  awbTrackingNumber?: string | null;
  deeplinkUrl?:       string | null;
  pointsRedeemed?:    number;

  user: OrderUser | null; // Bisa null jika checkout sebagai guest
  address: OrderAddress;
  courier: CourierInfo;
  items: OrderItem[];

  createdAt: string;
  paidAt?: string | null;
}

// ─── API Payloads ─────────────────────────────────────────────────────────────

export interface UpdateOrderStatusPayload {
  status: OrderStatus;
  trackingNumber?: string;
  notes?: string;
}

// ─── Query Params ─────────────────────────────────────────────────────────────

export interface OrderQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: OrderStatus | 'ALL' | '';
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  dateFrom?: string; // "YYYY-MM-DD", hari kalender WIB
  dateTo?: string;
  channel?: OrderChannel;
}

// ─── Meta ─────────────────────────────────────────────────────────────────────

export interface OrderMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage?: boolean;
  hasPrevPage?: boolean;
}
