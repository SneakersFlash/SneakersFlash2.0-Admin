import type { OrderStatus } from '@/types/order.types';
import type { ProductStatus } from '@/types/product.types';
import type { VoucherStatus, CampaignStatus } from '@/types/index';
import { TransactionStatus } from '@/types/payment.types';

// ─── Order Status Config ──────────────────────────────────────────────────────

// ─── Order Status Config ──────────────────────────────────────────────────────
export const ORDER_STATUS_CONFIG: Record<
  OrderStatus,
  { label: string; color: string; bgColor: string; icon: string }
> = {
  pending: { label: 'Pending', color: 'text-gray-700', bgColor: 'bg-gray-100', icon: 'clock' },
  waiting_payment: { label: 'Menunggu Pembayaran', color: 'text-yellow-700', bgColor: 'bg-yellow-100', icon: 'clock' },
  paid: { label: 'Sudah Dibayar', color: 'text-blue-700', bgColor: 'bg-blue-100', icon: 'check-circle' },
  processing: { label: 'Sudah dibayar', color: 'text-indigo-700', bgColor: 'bg-indigo-100', icon: 'loader' },
  shipped: { label: 'Dikirim', color: 'text-orange-700', bgColor: 'bg-orange-100', icon: 'truck' },
  delivered: { label: 'Terkirim', color: 'text-teal-700', bgColor: 'bg-teal-100', icon: 'check-circle' },
  completed: { label: 'Selesai', color: 'text-green-700', bgColor: 'bg-green-100', icon: 'check-circle' },
  cancelled: { label: 'Dibatalkan', color: 'text-red-700', bgColor: 'bg-red-100', icon: 'x-circle' },
  returned: { label: 'Diretur', color: 'text-purple-700', bgColor: 'bg-purple-100', icon: 'refresh-cw' },
};

// QRIS manual: bukti bayar masuk (atau ditandai admin) → status order tetap
// waiting_payment, tapi payment_status = awaiting_verification. Tampilkan sebagai
// "Sedang Verifikasi" supaya tidak dikira belum bayar.
export const ORDER_VERIFYING_CONFIG = {
  label: 'Sedang Verifikasi',
  color: 'text-sky-700',
  bgColor: 'bg-sky-100',
  icon: 'clock',
};

export function orderStatusConfig(order: { status: string; paymentStatus?: string | null }) {
  if (
    order.paymentStatus === 'awaiting_verification' &&
    (order.status === 'pending' || order.status === 'waiting_payment')
  )
    return ORDER_VERIFYING_CONFIG;
  return ORDER_STATUS_CONFIG[order.status as OrderStatus];
}

// ─── Payment Status Config ────────────────────────────────────────────────────

export const PAYMENT_STATUS_CONFIG: Record<
  TransactionStatus,
  { label: string; color: string; bgColor: string }
> = {
  pending:    { label: 'Pending',     color: 'text-yellow-700', bgColor: 'bg-yellow-100' },
  capture:    { label: 'Berhasil',    color: 'text-blue-700',   bgColor: 'bg-blue-100'   }, // Added missing 'capture'
  settlement: { label: 'Lunas',       color: 'text-green-700',  bgColor: 'bg-green-100'  },
  expire:     { label: 'Kadaluarsa',  color: 'text-gray-700',   bgColor: 'bg-gray-100'   },
  cancel:     { label: 'Dibatalkan',  color: 'text-red-700',    bgColor: 'bg-red-100'    },
  deny:       { label: 'Ditolak',     color: 'text-red-700',    bgColor: 'bg-red-100'    },
  failure:    { label: 'Gagal',       color: 'text-red-800',    bgColor: 'bg-red-200'    }, // Added missing 'failure'
  refund:     { label: 'Refund',      color: 'text-purple-700', bgColor: 'bg-purple-100' },
};

// ─── Product Status Config ────────────────────────────────────────────────────

export const PRODUCT_STATUS_CONFIG: Record<
  ProductStatus,
  { label: string; color: string; bgColor: string }
> = {
  ACTIVE:   { label: 'Aktif',      color: 'text-green-700', bgColor: 'bg-green-100' },
  DRAFT:    { label: 'Draft',      color: 'text-gray-700',  bgColor: 'bg-gray-100'  },
  ARCHIVED: { label: 'Diarsipkan', color: 'text-red-700',   bgColor: 'bg-red-100'   },
};

// ─── Voucher Status Config ────────────────────────────────────────────────────

export const VOUCHER_STATUS_CONFIG: Record<
  VoucherStatus,
  { label: string; color: string; bgColor: string }
> = {
  ACTIVE:    { label: 'Aktif',      color: 'text-green-700',  bgColor: 'bg-green-100'  },
  INACTIVE:  { label: 'Nonaktif',   color: 'text-gray-700',   bgColor: 'bg-gray-100'   },
  EXPIRED:   { label: 'Kadaluarsa', color: 'text-yellow-700', bgColor: 'bg-yellow-100' },
  EXHAUSTED: { label: 'Habis',      color: 'text-red-700',    bgColor: 'bg-red-100'    },
};

// ─── Campaign Status Config ───────────────────────────────────────────────────

export const CAMPAIGN_STATUS_CONFIG: Record<
  CampaignStatus,
  { label: string; color: string; bgColor: string }
> = {
  DRAFT:     { label: 'Draft',     color: 'text-gray-700',  bgColor: 'bg-gray-100'  },
  SCHEDULED: { label: 'Terjadwal', color: 'text-blue-700',  bgColor: 'bg-blue-100'  },
  ACTIVE:    { label: 'Aktif',     color: 'text-green-700', bgColor: 'bg-green-100' },
  ENDED:     { label: 'Berakhir',  color: 'text-gray-700',  bgColor: 'bg-gray-100'  },
};

// ─── Nav Items ────────────────────────────────────────────────────────────────

export interface NavItem {
  title: string;
  href: string;
  icon: string;
  badge?: 'pendingOrders';
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Menu Utama',
    items: [
      { title: 'Dashboard', href: '/dashboard', icon: 'layout-dashboard' },
    ]
  },
  {
    title: 'Manajemen Katalog',
    items: [
      { title: 'Produk', href: '/dashboard/products', icon: 'package' },
      { title: 'Kategori', href: '/dashboard/categories', icon: 'tag' },
      { title: 'Merek (Brand)', href: '/dashboard/brands', icon: 'handshake' },
    ]
  },
  {
    title: 'Transaksi & Penjualan',
    items: [
      { title: 'Pesanan', href: '/dashboard/orders', icon: 'shopping-cart', badge: 'pendingOrders' },
      { title: 'Pembayaran', href: '/dashboard/payments', icon: 'credit-card' },
      { title: 'Verifikasi QRIS ShopeePay', href: '/dashboard/manual-qris', icon: 'qr-code' },
      { title: 'Logistik', href: '/dashboard/logistics', icon: 'truck' },
    ]
  },
  {
    title: 'Marketing & Promosi',
    items: [
      { title: 'Banner Promo', href: '/dashboard/banners', icon: 'image-icon' },
      { title: 'Events', href: '/dashboard/campaigns', icon: 'megaphone' },
      { title: 'Blog & Artikel', href: '/dashboard/blog', icon: 'newspaper' },
      { title: 'Promo & Voucher', href: '/dashboard/promo-campaigns', icon: 'ticket' },
      { title: 'Dashboard Voucher', href: '/dashboard/voucher-report', icon: 'chart-column' },
      { title: 'Klaim JRF 2026', href: '/dashboard/jrf', icon: 'medal' },
      { title: 'Price Drop', href: '/dashboard/price-drops', icon: 'trending-down' },
      { title: 'Merdeka Game', href: '/dashboard/game', icon: 'gamepad' },
      { title: 'Master Spin (One More Thing)', href: '/dashboard/spin', icon: 'disc' },
      { title: 'Pick Your Box (Flash Day)', href: '/dashboard/pick-your-box', icon: 'gift' },
      { title: 'Tracking KOL / UTM', href: '/dashboard/attribution', icon: 'link' },
    ]
  },
  {
    title: 'Sistem & Operasional',
    items: [
      { title: 'Pengguna', href: '/dashboard/users', icon: 'users' },
      { title: 'Inventori', href: '/dashboard/inventory', icon: 'warehouse' },
      { title: 'Cetak Label', href: '/dashboard/labels', icon: 'printer' },
      { title: 'Ginee Logs', href: '/dashboard/ginee-logs', icon: 'logs' },
      { title: 'Notifikasi', href: '/dashboard/notifications', icon: 'bell' },
    ]
  }
];

// ─── Thresholds & Defaults ───────────────────────────────────────────────────

export const LOW_STOCK_THRESHOLD = 5;
export const DEFAULT_PAGE_SIZE = 20;
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

// Jalur pembayaran: QRIS manual dibayar ke QRIS toko via ShopeePay Merchant
// (dicek admin), selain itu lewat Midtrans (lunas otomatis via webhook).
export function paymentChannel(method?: string | null): {
  label: string; detail: string | null; className: string;
} {
  if (!method) return { label: '-', detail: null, className: 'bg-gray-100 text-gray-500' };
  if (method === 'qris_manual')
    return { label: 'ShopeePay', detail: 'QRIS manual', className: 'bg-orange-100 text-orange-700' };
  if (method === 'cod') return { label: 'COD', detail: null, className: 'bg-gray-100 text-gray-700' };
  return { label: 'Midtrans', detail: method, className: 'bg-blue-100 text-blue-700' };
}
