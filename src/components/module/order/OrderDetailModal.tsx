// src/components/module/order/OrderDetailModal.tsx
import { useState, useEffect } from 'react';
import { Package, Truck, CheckCircle2, User, MapPin, Phone, Printer, TrendingUp, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import OrdersService, { LionParcelTrackingResult, type TrackingResult } from '@/services/orders.service';
import api from '@/lib/api';
import { manualQrisService } from '@/services/manual-qris.service';
import { getErrorMessage } from '@/lib/api';
import { ORDER_STATUS_CONFIG, orderStatusConfig } from '@/lib/constants';
import { getLionStatus, isLionParcelDelivered, isLionParcelProblem, LION_STATUS_CLASSES, LION_JOURNEY_TYPE } from '@/lib/constants/lionParcelStatus';
import type { Order, OrderStatus } from '@/types/order.types';

// Order Komerce baru dibooking saat webhook Midtrans jalan, dan AWB kurir belum
// terbit di detik itu — jadi backend menyimpan order_no Komerce ("KOM...") ke
// kolom trackingNumber. Nomor itu bukan resi: nggak bisa dilacak, nggak bisa
// discan kurir. Semua yang butuh resi asli harus lewat resolveAwb().
const isKomerceOrderNo = (value: string, komerceOrderId?: string | null) =>
  /^KOM\d/i.test(value) || (!!komerceOrderId && value === komerceOrderId);

// Logo kurir diambil dari berkas di /public/images/couriers — nama kurir cuma
// menentukan berkas mana yang dipakai, bukan digambar ulang pakai CSS. Nambah
// kurir = taruh berkasnya lalu tambah satu baris di sini. Kalau berkasnya belum
// ada, label otomatis jatuh ke nama kurir sebagai teks.
const COURIER_LOGOS: { match: string; file: string }[] = [
  { match: 'JNE', file: 'jne.png' },
  { match: 'GOSEND', file: 'gosend.png' },
  { match: 'GRAB', file: 'grab.png' },
  { match: 'SICEPAT', file: 'sicepat.png' },
  { match: 'J&T', file: 'jnt.png' },
  { match: 'ANTERAJA', file: 'anteraja.png' },
  { match: 'NINJA', file: 'ninja.png' },
  { match: 'IDEXPRESS', file: 'idexpress.png' },
  { match: 'TIKI', file: 'tiki.png' },
  { match: 'POS', file: 'pos.png' },
];

const courierLogoFile = (courierName: string): string | null =>
  COURIER_LOGOS.find((c) => courierName.includes(c.match))?.file ?? null;

// Satu admin melayani dua storefront, jadi brand di label ikut order-nya —
// jangan sampai paket Thunder Sports keluar berlogo Sneakers Flash.
//
// `phone` HARUS sama dengan STORE_SHIPPER_PHONE di .env backend, karena nilai
// itu yang dikirim ke Komerce saat booking: nomor yang tertempel di kardus dan
// nomor yang ada di sistem kurir harus nomor yang sama. Sempat beda (label
// pakai 081280642219, booking pakai 081313911391).
//
// Domain TS sengaja .id — thundersports.com itu domain parkir milik orang lain.
const BRANDS = {
  SF: {
    name: 'Sneakers Flash',
    // Versi hitam pekat khusus label: petir kuning-oranye di Logo.png pudar di printer thermal.
    logo: '/images/logo-label-sf.png',
    fallback: 'SNKRS FLASH',
    site: 'www.sneakersflash.com',
    phone: '0813 1391 1391',
  },
  TS: {
    name: 'Thunder Sports',
    logo: '/images/logo-ts.png',
    fallback: 'THUNDER SPORTS',
    site: 'www.thundersports.id',
    phone: '0813 1391 1391',
  },
} as const;

const brandOf = (order: Order | any) =>
  order?.storefront === 'TS' ? BRANDS.TS : BRANDS.SF;

// Data pelanggan (nama, alamat, catatan) dan nama produk ikut masuk ke dokumen
// cetak. Tanpa escape, satu karakter `<` atau `&` saja merusak layout label —
// dan alamat itu diisi pelanggan sendiri, jadi bisa dipakai menyuntik markup ke
// jendela cetak yang se-origin dengan admin.
const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const resolveAwb = (order: Order | any): string => {
  // Urutan disamakan dengan prefill di useEffect dan handleTrackOrder.
  const candidates = [
    order?.awb,
    order?.awbTrackingNumber,
    order?.trackingNumber,
    order?.courier?.trackingNumber,
  ];
  for (const candidate of candidates) {
    const value = String(candidate ?? '').trim();
    if (value && !isKomerceOrderNo(value, order?.komerceOrderId)) return value;
  }
  return '';
};

const isInstantCourierOrder = (order: Order | any): boolean => {
  const courier = String(order?.courier?.name || order?.courierName || '').toUpperCase();
  return courier.includes('GOSEND') || courier.includes('GRAB');
};

const PAYMENT_LABELS: Record<string, string> = {
  bca_va: 'BCA Virtual Account',
  bni_va: 'BNI Virtual Account',
  bri_va: 'BRI Virtual Account',
  mandiri_va: 'Mandiri Bill Payment',
  permata_va: 'Permata Virtual Account',
  gopay: 'GoPay',
  shopeepay: 'ShopeePay',
  qris: 'GoPay Dynamic QRIS',
  akulaku: 'Akulaku PayLater',
  credit_card: 'Kartu Kredit / Debit',
  bank_transfer: 'Transfer Bank',
  cod: 'COD',
  qris_manual: 'QRIS Manual — ShopeePay (bukan Midtrans)',
};

const CANCELLATION_SOURCE_LABELS: Record<string, string> = {
  admin: 'Admin',
  customer: 'Customer',
  system_expiry: 'Sistem — expiry pembayaran',
  midtrans: 'Midtrans',
  historical: 'Data historis',
};

interface OrderDetailModalProps {
  order: Order | any;
  isOpen: boolean;
  onClose: () => void;
  onRefresh: () => void;
}

export default function OrderDetailModal({ order, isOpen, onClose, onRefresh }: OrderDetailModalProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [trackingData, setTrackingData] = useState<LionParcelTrackingResult | TrackingResult | null>(null);
  const [deeplinkInput, setDeeplinkInput] = useState('');
  const [isSavingDeeplink, setIsSavingDeeplink] = useState(false);
  const [komerceStatus, setKomerceStatus] = useState<{ driverName?: string; driverPhone?: string } | null>(null);
  // Detail lengkap dari GET /orders/:id. Daftar order tidak membawa detail
  // voucher & mutasi FlashPoint (sengaja, biar query daftar tetap ringan), jadi
  // rincian potongan diambil sekali saat modal dibuka.
  const [detail, setDetail] = useState<any | null>(null);

  useEffect(() => {
    // `awb` = resi kurir asli (terisi saat pickup). Didahulukan supaya prefill
    // tidak keisi order_no Komerce ("KOM...") yang bukan resi dan ikut tersimpan
    // saat admin menandai pesanan dikirim.
    if (order?.awb) {
      setTrackingNumber(order.awb);
    } else if (order?.awbTrackingNumber) {
      setTrackingNumber(order.awbTrackingNumber);
    } else if (order?.trackingNumber) {
      setTrackingNumber(order.trackingNumber);
    } else if (order?.courier?.trackingNumber) {
      setTrackingNumber(order.courier.trackingNumber);
    } else {
      setTrackingNumber('');
    }
    setDeeplinkInput(order?.deeplinkUrl || '');
    setCancelReason('');
    setTrackingData(null);
    setKomerceStatus(null);
    setDetail(null);

    // Ambil rincian potongan (voucher + FlashPoint). Kalau gagal, modal tetap
    // jalan memakai angka dari daftar order — cuma detail voucher yang hilang.
    if (order?.id) {
      OrdersService.getOrder(String(order.id))
        .then((full) => setDetail(full))
        .catch(() => {});
    }

    // Auto-fetch Komerce live tracking URL untuk instant courier
    if (isInstantCourierOrder(order) && order?.komerceOrderId) {
      api.get(`/logistics/komerce-detail/${order.komerceOrderId}`)
        .then(({ data }) => {
          setKomerceStatus({ driverName: data.driverName, driverPhone: data.driverPhone });
          if (data.liveTrackingUrl && !order.deeplinkUrl) {
            setDeeplinkInput(data.liveTrackingUrl);
            // Auto-simpan ke DB jika belum ada
            OrdersService.updateDeeplinkUrl(String(order.id), data.liveTrackingUrl).catch(() => {});
          }
        })
        .catch(() => {});
    }
  }, [order]);

  if (!order) return null;

  const statusConf = orderStatusConfig(order);

  // ── Rincian potongan & biaya ────────────────────────────────────────────────
  // `detail` (GET /orders/:id) ditumpuk di atas data daftar order karena hanya
  // dia yang membawa detail voucher dan mutasi FlashPoint.
  const fin: any = { ...order, ...(detail ?? {}) };
  const rp = (n: number) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;

  const subtotalBarang   = Number(fin.subtotal ?? 0);
  const ongkir           = Number(fin.shippingCost ?? fin.courier?.cost ?? 0);
  const subsidiOngkir    = Number(fin.shippingSubsidy ?? 0);
  const pajak            = Number(fin.taxAmount ?? 0);
  const kodeUnik         = Number(fin.uniqueCode ?? 0);
  const diskonVoucher    = Number(fin.discountAmount ?? fin.discountTotal ?? 0);
  const poinDipakai      = Number(fin.pointsRedeemed ?? 0);
  const cashbackOngkir   = Number(fin.shippingCashback ?? 0);
  const totalDibayar     = Number(fin.finalAmount ?? fin.total ?? 0);
  const totalPotongan    = subsidiOngkir + diskonVoucher + poinDipakai;

  // Rumus yang dipakai backend saat checkout. Kalau hasilnya beda dari
  // finalAmount yang tersimpan, angkanya ditandai — jangan didiamkan, itu
  // artinya ada potongan yang tidak tercatat di kolom mana pun.
  const totalHitungUlang =
    subtotalBarang + ongkir - subsidiOngkir + pajak + kodeUnik - diskonVoucher - poinDipakai;
  const totalTidakCocok = Math.abs(totalHitungUlang - totalDibayar) >= 1;

  const poinMutasi: any[] = Array.isArray(fin.pointsTransactions) ? fin.pointsTransactions : [];
  const sumPoin = (type: string) =>
    poinMutasi.filter((t) => t.type === type).reduce((acc, t) => acc + Math.abs(Number(t.amount || 0)), 0);
  const poinDidapat      = sumPoin('earn');
  const poinDikembalikan = sumPoin('refund');

  const v = fin.voucher;
  const voucherAturan = v
    ? v.discountType === 'percentage'
      ? `${Number(v.discountValue)}%${v.maxDiscountAmount ? ` · maks ${rp(v.maxDiscountAmount)}` : ''}`
      : `potongan tetap ${rp(v.discountValue)}`
    : null;

  // QRIS manual (ShopeePay Merchant) tidak lewat Midtrans, jadi tidak pernah
  // jadi `paid` sendiri. Admin cocokkan mutasi ShopeePay lalu Terima/Tolak.
  const isManualQrisUnpaid =
    order.paymentMethod === 'qris_manual' && ['pending', 'waiting_payment'].includes(order.status);

  const handleApproveManualQris = async () => {
    if (!confirm(`Terima pembayaran QRIS ShopeePay ${order.orderNumber}?\n\nPastikan dana sudah masuk di ShopeePay Merchant.`)) return;
    try {
      setIsProcessing(true);
      await manualQrisService.approve(String(order.id));
      toast.success(`${order.orderNumber} diterima, status jadi Dibayar.`);
      onRefresh();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRejectManualQris = async () => {
    const reason = prompt(`Tolak pembayaran ${order.orderNumber}? Order akan dibatalkan.\n\nAlasan:`, 'Pembayaran QRIS tidak ditemukan');
    if (reason === null) return;
    try {
      setIsProcessing(true);
      await manualQrisService.reject(String(order.id), reason);
      toast.success(`${order.orderNumber} ditolak, order dibatalkan.`);
      onRefresh();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUpdateStatus = async (newStatus: OrderStatus) => {
    const isLionParcelOrder = order.shippingProvider === 'LION_PARCEL';
    const isInstantOrder = isInstantCourierOrder(order);
    // LP sudah punya STT dari backend, sedangkan kurir instant memakai link
    // tracking dan memang tidak selalu menerbitkan AWB/resi.
    if (newStatus === 'shipped' && !isLionParcelOrder && !isInstantOrder && !trackingNumber.trim()) {
      return toast.error('Nomor Resi wajib diisi untuk mengirim barang secara manual!');
    }
    try {
      setIsProcessing(true);

      // Admin tidak perlu menekan "Simpan Link" lebih dulu. Kalau link instant
      // diubah di input, simpan sebelum status dipindah agar customer langsung
      // memperoleh link tracking ketika order menjadi shipped.
      const trackingUrl = deeplinkInput.trim();
      if (
        newStatus === 'shipped' &&
        isInstantOrder &&
        trackingUrl &&
        trackingUrl !== String(order.deeplinkUrl || '').trim()
      ) {
        await OrdersService.updateDeeplinkUrl(String(order.id), trackingUrl);
      }

      await OrdersService.updateStatus(String(order.id), { 
        status: newStatus, 
        trackingNumber: newStatus === 'shipped' && !isInstantOrder ? trackingNumber : undefined
      });
      toast.success(`Status pesanan diperbarui menjadi ${ORDER_STATUS_CONFIG[newStatus]?.label || newStatus}`);
      onRefresh();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleKomercePickup = async () => {
    try {
      setIsProcessing(true);
      await OrdersService.requestKomercePickup(String(order.id));
      toast.success('Kurir Komerce berhasil dijadwalkan untuk pickup!');
      onRefresh();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIsProcessing(false);
    }
  };

  // Cetak label Lion Parcel — buka URL genesis LP (label resmi LP)
  const handlePrintLabelLP = () => {
    const stt = order.trackingNumber || order.courier?.trackingNumber || order.awbTrackingNumber;
    if (!stt) return toast.error('STT Lion Parcel belum tersedia.');
    window.open(`https://genesis.lionparcel.com/print/stt?q=${stt}&client=40477`, '_blank', 'noopener,noreferrer');
  };

  // Cetak label custom Sneakers Flash (untuk non-LP: instant, Komerce reguler)
  const handlePrintLabelSF = () => {
    // Kalau AWB kurir asli belum terbit — kasus normal untuk GoSend/Grab, yang
    // memang tidak pernah menerbitkan AWB — nomor booking Komerce dipakai
    // sebagai nomor resi, karena cuma itu nomor yang kita punya. AWB asli tetap
    // menang kalau ada; dia yang dikenali sistem kurir.
    const awb       = resolveAwb(order);
    const bookingNo = String(order.komerceOrderId ?? '').trim();
    const resi      = awb || bookingNo;
    if (!awb && bookingNo) {
      toast.warning('AWB kurir belum terbit — label memakai no. booking Komerce.');
    } else if (!resi) {
      toast.warning('Resi kurir belum terbit — label dicetak tanpa nomor resi.');
    }
    const courier = String(order.courier?.name || order.courierName || '-').toUpperCase();
    const note    = String(order.address?.notes ?? '').trim();
    const address = [
      order.address?.street,
      order.address?.village ? `Kel. ${order.address.village}` : '',
      order.address?.subdistrict ? `Kec. ${order.address.subdistrict}` : '',
      order.address?.city,
      order.address?.province,
      order.address?.postalCode,
    ].filter(Boolean).join(', ');

    // CODE128 hanya perlu alfanumerik; sekalian menutup kemungkinan nilai aneh
    // menembus ke dalam <script> di dokumen cetak.
    const barcodeValue = resi.replace(/[^A-Za-z0-9-]/g, '');
    const orderBarcodeValue = String(order.orderNumber ?? '').replace(/[^A-Za-z0-9-]/g, '');

    // Jendela cetak dibuka sebagai about:blank, yang tidak punya base URL — URL
    // gambar harus absolut, kalau relatif tidak akan ketemu.
    const origin = window.location.origin;
    const brand = brandOf(order);
    const logoFile = courierLogoFile(courier);

    // Tiap logo punya teks cadangan yang muncul lewat onerror kalau berkasnya
    // belum ada. Label tetap kepakai walau asetnya belum dipasang.
    const brandMark = `<div class="brand-slot">
          <img class="brand-logo" src="${origin}${brand.logo}" alt="${esc(brand.name)}"
               onerror="this.style.display='none';this.nextElementSibling.style.display='block'" />
          <div class="brand-text" style="display:none">${esc(brand.fallback)}</div>
        </div>`;

    const courierMark = `<div class="courier-slot">
          ${logoFile ? `<img class="courier-logo" src="${origin}/images/couriers/${logoFile}" alt="${esc(courier)}"
               onerror="this.style.display='none';this.nextElementSibling.style.display='block'" />` : ''}
          <div class="courier-text"${logoFile ? ' style="display:none"' : ''}>${esc(courier)}</div>
        </div>`;


    const productRows = (order.items || []).map((i: any) => `
          <tr>
            <td class="cprod">${esc(i.productName)}</td>
            <td class="csku">${esc(i.sku || i.variantSku || '-')}</td>
            <td class="cvar">${esc(i.variantName || i.size || '-')}</td>
            <td class="cqty">${esc(i.quantity)}</td>
          </tr>`).join('')
      || `<tr><td class="cprod" colspan="4">-</td></tr>`;

    const printedAt = new Date().toLocaleString('id-ID', {
      day: 'numeric', month: 'numeric', year: '2-digit',
      hour: '2-digit', minute: '2-digit',
    });

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Label Pengiriman - ${esc(order.orderNumber)}</title>
<style>
  /* Ukuran halaman = proporsi persis kayak gambar (~A-ratio, 105 x 150mm).
     Ganti ke \`100mm 150mm\` kalau mau di-lock ke thermal standar. */
  @page { size: 105mm 150mm; margin: 0; }

  * {
    margin: 0; padding: 0; box-sizing: border-box;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  html, body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }

  @media screen {
    body { background: #d9d9d9; display: flex; justify-content: center; padding: 24px; }
  }

  .sheet {
    width: 105mm; height: 150mm; background: #fff;
    padding: 2mm 2mm 1.5mm; display: flex; flex-direction: column; overflow: hidden;
  }

  /* ---- baris atas (tanggal + judul) ---- */
  .topbar {
    display: flex; justify-content: space-between; align-items: baseline;
    font-family: "Courier New", monospace; font-size: 2.2mm; margin-bottom: 1.8mm;
  }

  /* ---- kartu ber-border ---- */
  .card { border: 0.35mm solid #000; display: flex; flex-direction: column; }
  .rule { border-top: 0.35mm solid #000; }
  .pad { padding-left: 3.5mm; padding-right: 3.5mm; }

  /* ---- logo ---- */
  .logos { display: flex; justify-content: space-between; align-items: center; gap: 3mm; padding-top: 1.5mm; padding-bottom: 1.5mm; }
  .brand-slot, .courier-slot { min-width: 0; }
  .courier-slot { text-align: right; }
  .logos img { max-height: 10mm; max-width: 40mm; width: auto; object-fit: contain; display: block; }
  .courier-slot img { margin-left: auto; }
  .brand-text { line-height: 0.9; font-weight: 900; font-style: italic; font-size: 4.6mm; letter-spacing: 0.2mm; }
  .courier-text { font-size: 6.4mm; font-weight: 900; font-style: italic; letter-spacing: -0.3mm; text-align: right; text-transform: uppercase; }

  /* ---- barcode ---- */
  .barcode { text-align: center; padding-top: 2mm; padding-bottom: 1.5mm; }
  #barcode { height: 12mm; width: auto; max-width: 88mm; display: inline-block; }
  .barnum { font-family: "Courier New", monospace; font-size: 5.3mm; font-weight: 700; letter-spacing: 0.3mm; margin-top: 0.5mm; }
  .barnum.empty { font-size: 3.4mm; letter-spacing: 0.6mm; color: #555; }

  /* ---- pills & badge ---- */
  .head { display: flex; justify-content: space-between; align-items: center; padding-top: 2.5mm; margin-bottom: 1.5mm; }
  .pill { background: #000; color: #fff; font-weight: 800; font-size: 3.6mm; padding: 1.1mm 4mm; border-radius: 6mm; }
  .home { font-size: 4.2mm; font-weight: 500; padding: 1.2mm 6mm; border: 0.45mm solid #000; border-radius: 6mm; }

  /* ---- penerima ---- */
  .rname { font-size: 4.6mm; font-weight: 800; }
  .rphone { font-size: 4.6mm; font-weight: 800; margin-bottom: 1mm; }
  .raddr { font-size: 2.9mm; line-height: 1.3; padding-bottom: 2.5mm; }

  .note { font-size: 2.9mm; padding-top: 2mm; padding-bottom: 2mm; }

  .order { font-size: 3.6mm; padding-top: 1.8mm; padding-bottom: 1.5mm; }
  .order .no { font-weight: 800; }
  .order-barcode { text-align: center; padding-bottom: 1.5mm; }
  #order-barcode { height: 7mm; width: auto; max-width: 88mm; display: inline-block; }

  /* ---- pengirim ---- */
  .sender { display: flex; align-items: center; gap: 3mm; padding-top: 1.8mm; padding-bottom: 1.8mm; font-size: 3.4mm; font-weight: 700; white-space: nowrap; }

  /* ---- tabel produk ---- */
  table.prod { width: 100%; border-collapse: collapse; }
  table.prod th { font-size: 3mm; font-weight: 800; text-align: left; padding: 2mm 0 2mm 3.5mm; border-bottom: 0.35mm solid #000; }
  table.prod td { font-size: 2.7mm; padding: 2mm 0 2mm 3.5mm; vertical-align: top; line-height: 1.2; }
  table.prod .cprod { width: 44%; font-weight: 700; padding-left: 6mm; }
  table.prod th.cprod { padding-left: 3.5mm; }
  table.prod .csku { width: 22%; }
  table.prod .cvar { width: 19%; text-align: center; padding-left: 0; }
  table.prod .cqty { width: 15%; text-align: center; padding-left: 0; }

  /* ---- footer ---- */
  .foot { text-align: center; font-size: 2.3mm; color: #333; margin-top: 2mm; }
</style>
</head>
<body>
  <div class="sheet">

    <div class="topbar">
      <span>${esc(printedAt)}</span>
      <span>Label Pengiriman - ${esc(order.orderNumber)}</span>
    </div>

    <div class="card">

      <!-- LOGO -->
      <div class="logos pad">
        ${brandMark}
        ${courierMark}
      </div>

      <div class="rule"></div>

      <!-- BARCODE -->
      <div class="barcode pad">
        ${barcodeValue ? '<svg id="barcode"></svg>' : ''}
        <div class="barnum${resi ? '' : ' empty'}">${resi ? esc(resi) : 'RESI BELUM TERBIT'}</div>
      </div>

      <div class="rule"></div>

      <!-- PENERIMA -->
      <div class="head pad">
        <span class="pill">Penerima</span>
        <span class="home">HOME</span>
      </div>
      <div class="pad">
        <div class="rname">${esc(order.address?.recipientName || '-')}</div>
        <div class="rphone">${esc(order.address?.phone || '-')}</div>
        <div class="raddr">${esc(address || '-')}</div>
      </div>

      <div class="rule"></div>
      ${note ? `<div class="note pad">Note: ${esc(note)}</div>\n      <div class="rule"></div>` : ''}

      <!-- NO. ORDER -->
      <div class="order pad">No. Order&nbsp;&nbsp;&nbsp;&nbsp;:&nbsp;&nbsp;&nbsp;&nbsp;<span class="no">${esc(order.orderNumber)}</span></div>
      ${orderBarcodeValue ? '<div class="order-barcode pad"><svg id="order-barcode"></svg></div>' : ''}

      <div class="rule"></div>

      <!-- PENGIRIM -->
      <div class="sender pad">
        <span class="pill">Pengirim</span>
        <span>${esc(brand.name)}</span>
        <span>${esc(brand.phone)}</span>
      </div>

      <div class="rule"></div>

      <!-- TABEL PRODUK -->
      <table class="prod">
        <thead>
          <tr>
            <th class="cprod">PRODUK</th>
            <th class="csku">SKU</th>
            <th class="cvar">VARIASI</th>
            <th class="cqty">QTY</th>
          </tr>
        </thead>
        <tbody>${productRows}
        </tbody>
      </table>

    </div><!-- /card -->

    <div class="foot">${esc(brand.site)}</div>

  </div>

  <script>
    // Barcode digambar dari CDN. Kalau CDN diblokir atau lambat, label tetap
    // harus kecetak — makanya print dipicu lewat onload/onerror plus timeout,
    // dan dijaga supaya cuma jalan sekali.
    var BARCODE_VALUE = ${JSON.stringify(barcodeValue)};
    var ORDER_BARCODE_VALUE = ${JSON.stringify(orderBarcodeValue)};
    var alreadyPrinted = false;

    // Logo yang belum selesai dimuat akan hilang dari hasil cetak, jadi print
    // ditahan sampai semua gambar kelar — sukses maupun gagal.
    function whenImagesReady(done) {
      var pending = Array.prototype.slice.call(document.images)
        .filter(function (img) { return !img.complete; });
      if (!pending.length) return done();
      var left = pending.length;
      var tick = function () { if (--left <= 0) done(); };
      pending.forEach(function (img) {
        img.addEventListener('load', tick);
        img.addEventListener('error', tick);
      });
    }

    function renderAndPrint() {
      if (alreadyPrinted) return;
      alreadyPrinted = true;
      try {
        if (BARCODE_VALUE && window.JsBarcode) {
          JsBarcode("#barcode", BARCODE_VALUE, {
            format: "CODE128", width: 2, height: 70, displayValue: false, margin: 0
          });
        }
      } catch (e) {}
      try {
        if (ORDER_BARCODE_VALUE && window.JsBarcode) {
          JsBarcode("#order-barcode", ORDER_BARCODE_VALUE, {
            format: "CODE128", width: 2, height: 40, displayValue: false, margin: 0
          });
        }
      } catch (e) {}
      whenImagesReady(function () { window.print(); });
    }
    setTimeout(renderAndPrint, 3000);
  <\/script>
  <script
    src="https://cdnjs.cloudflare.com/ajax/libs/jsbarcode/3.11.6/JsBarcode.all.min.js"
    onload="renderAndPrint()" onerror="renderAndPrint()"><\/script>
</body>
</html>`;

    const printWindow = window.open('', '_blank');
    if (!printWindow) return toast.error('Pop-up diblokir browser. Izinkan pop-up dan coba lagi.');
    printWindow.document.write(html);
    printWindow.document.close();
  };

  // Router: LP pakai genesis LP, non-LP pakai custom SF label
  const handlePrintLabel = () => {
    if (order.shippingProvider === 'LION_PARCEL') return handlePrintLabelLP();
    return handlePrintLabelSF();
  };

  const handleSaveDeeplink = async () => {
    if (!deeplinkInput.trim()) return toast.error('Masukkan URL tracking terlebih dahulu.');
    try {
      setIsSavingDeeplink(true);
      await OrdersService.updateDeeplinkUrl(String(order.id), deeplinkInput.trim());
      toast.success('Link tracking berhasil disimpan');
      onRefresh();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIsSavingDeeplink(false);
    }
  };

  const handleTrackOrder = async () => {
    if (isInstantCourierOrder(order)) {
      const trackingUrl = deeplinkInput.trim() || String(order.deeplinkUrl || '').trim();
      if (!trackingUrl) return toast.error('Link tracking kurir instant belum tersedia.');
      window.open(trackingUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    const isLionParcel = order.shippingProvider === 'LION_PARCEL';
    // Satu resolver untuk admin tracking dan label. Ini memastikan AWB asli
    // dipakai, bukan order_no Komerce (KOM...) yang ditolak RajaOngkir.
    const awb = resolveAwb(order);

    const courier = (order.courierName || order.courier?.name || '').toLowerCase();
    const lastPhone = order.address?.phone || order.user?.phone || '';

    if (!awb) return toast.error('Nomor resi belum tersedia untuk pesanan ini.');
    if (!isLionParcel && !courier) return toast.error('Nama kurir tidak ditemukan.');

    try {
      setIsProcessing(true);
      const result = await OrdersService.trackAny({
        awb,
        courier,
        shippingProvider: order.shippingProvider ?? null,
        lastPhone,
      });
      setTrackingData(result as LionParcelTrackingResult | TrackingResult);
      if ('trackingPending' in result && result.trackingPending) {
        toast.info(result.message || 'Resi belum aktif di sistem kurir.');
      } else {
        toast.success('Berhasil memuat status pengiriman');
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIsProcessing(false);
    }
  };

  // Lepas booking Komerce tapi pesanan tetap jalan — dipakai kalau
  // GoSend/Grab kelamaan dapat driver dan barang mau dikirim manual.
  const handleCancelKomerceBooking = async () => {
    if (!window.confirm('Batalkan booking kurir di Komerce? Pesanan TIDAK ikut dibatalkan — barang harus dikirim manual.')) return;
    try {
      setIsProcessing(true);
      const res = await OrdersService.cancelKomerceBooking(String(order.id));
      toast.success(res.message || 'Booking kurir dibatalkan');
      onRefresh();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!cancelReason.trim()) return toast.error('Alasan pembatalan wajib diisi!');
    try {
      setIsProcessing(true);
      await OrdersService.cancelOrder(String(order.id), cancelReason);
      toast.success('Pesanan berhasil dibatalkan');
      onRefresh();
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[750px] max-h-[90vh] overflow-y-auto" aria-describedby={undefined}>
        <DialogHeader className="flex flex-row items-center justify-between pr-6 border-b pb-4">
          <div>
            <DialogTitle className="text-xl font-bold font-mono">Pesanan #{order.orderNumber || order.id}</DialogTitle>
            <p className="text-sm text-gray-500 mt-1">
              {new Date(order.createdAt).toLocaleString('id-ID', { dateStyle: 'full', timeStyle: 'short' })}
            </p>
          </div>
          <Badge className={`${statusConf?.bgColor || 'bg-gray-100'} ${statusConf?.color || 'text-gray-700'} border-none text-sm px-3 py-1`}>
            {statusConf?.label || order.status}
          </Badge>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-4">
          {/* Info Pelanggan & Pengiriman */}
          <div className="space-y-4">
            <div>
              <h4 className="text-sm font-bold text-gray-900 mb-2 flex items-center"><User className="w-4 h-4 mr-2"/> Info Pelanggan</h4>
              <div className="bg-gray-50 p-3 rounded-lg text-sm space-y-1 border border-gray-100">
                <p className="font-semibold text-gray-900">{order.user?.name || order.address?.recipientName || 'Guest'}</p>
                <p className="text-gray-600 flex items-center"><Phone className="w-3 h-3 mr-2"/> {order.user?.phone || order.address?.phone || '-'}</p>
              </div>
            </div>

            {order.bonusNote && (
              <div>
                <h4 className="text-sm font-bold text-gray-900 mb-2">🎁 Bonus Gratis (Pick Your Box / Promo)</h4>
                <div className="bg-amber-50 p-3 rounded-lg text-sm font-medium text-amber-900 border border-amber-200 whitespace-pre-line">
                  {order.bonusNote}
                </div>
              </div>
            )}

            <div>
              <h4 className="text-sm font-bold text-gray-900 mb-2 flex items-center"><MapPin className="w-4 h-4 mr-2"/> Alamat Pengiriman</h4>
              <div className="bg-gray-50 p-3 rounded-lg text-sm text-gray-700 leading-relaxed border border-gray-100">
                <p className="font-medium text-gray-900">{order.address?.recipientName}</p>
                <p>{order.address?.phone}</p>
                <p className="mt-1">{order.address?.street}</p>
                {/* Kelurahan & provinsi baru tersimpan untuk order sejak 12 Okt 2026; order lama dilewati kalau kosong */}
                <p>
                  {[
                    order.address?.village && `Kel. ${order.address.village}`,
                    order.address?.subdistrict && `Kec. ${order.address.subdistrict}`,
                    order.address?.city,
                    order.address?.province,
                  ].filter(Boolean).join(', ')}
                  {order.address?.postalCode ? ` ${order.address.postalCode}` : ''}
                </p>
                {order.address?.notes && (
                  <p className="mt-2 text-xs italic text-gray-500">Catatan: {order.address.notes}</p>
                )}
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-gray-900 mb-2 flex items-center"><Truck className="w-4 h-4 mr-2"/> Kurir Pengiriman</h4>
              <div className="bg-gray-50 p-3 rounded-lg text-sm border border-gray-100">
                <p className="font-semibold text-gray-900 uppercase">{order.courierName || order.courier?.name} - {order.courierService || order.courier?.service}</p>
                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                  <p className="text-gray-600 text-xs">
                    Ongkir dibayar: <span className="font-medium">Rp {Number(order.shippingCost || order.courier?.cost || 0).toLocaleString('id-ID')}</span>
                  </p>
                  {/* Tampilkan tarif LP jika tracking sudah dimuat dan ada selisih */}
                  {trackingData && (trackingData as any).chargeable_total_tariff > 0 &&
                   (trackingData as any).chargeable_total_tariff !== Number(order.shippingCost || 0) && (
                    <span className="text-[10px] font-bold text-orange-600 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full">
                      LP tagih: Rp {Number((trackingData as any).chargeable_total_tariff).toLocaleString('id-ID')}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Rincian Item */}
          <div>
            <h4 className="text-sm font-bold text-gray-900 mb-2 flex items-center"><Package className="w-4 h-4 mr-2"/> Rincian Barang</h4>
            <div className="bg-gray-50 p-3 rounded-lg border border-gray-100 space-y-3">
              {order.items?.map((item: any) => (
                <div key={item.id} className="flex gap-3 items-center border-b border-gray-200 pb-2 last:border-0 last:pb-0">
                  <div className="w-12 h-12 bg-white rounded border overflow-hidden flex-shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {item.imageUrl ? <img src={Array.isArray(item.imageUrl) ? item.imageUrl[0] : item.imageUrl} alt="" className="object-cover w-full h-full"/> : <Package className="w-6 h-6 m-3 text-gray-300"/>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{item.productName}</p>
                    <p className="text-xs text-gray-500">Var: {item.variantName || item.variantSku} | Qty: {item.quantity}</p>
                  </div>
                  <div className="text-sm font-bold text-gray-900">
                    Rp {Number(item.subtotal).toLocaleString('id-ID')}
                  </div>
                </div>
              ))}
              {/* Hadiah barang (ONE MORE THING / PICK YOUR BOX!): menyatu dengan barang yang dibeli, wajib ikut dikemas. */}
              {order.bonusItems?.map((b: { code: string; label: string; quantity: number; source?: string }) => (
                <div key={b.code} className="flex gap-3 items-center border-b border-gray-200 pb-2 last:border-0 last:pb-0">
                  <div className="w-12 h-12 bg-amber-50 rounded border border-amber-300 flex-shrink-0 flex items-center justify-center text-xl">🎁</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{b.label} <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">BONUS GRATIS</span></p>
                    <p className="text-xs text-gray-500">Hadiah {b.source ?? 'spin ONE MORE THING'} · kode {b.code} | Qty: {b.quantity}</p>
                  </div>
                  <div className="text-sm font-bold text-emerald-700">Gratis</div>
                </div>
              ))}
              <Separator className="my-2" />

              {/* Rincian potongan: setiap komponen yang membentuk total ditulis
                  satu baris, biar admin bisa jawab "kenapa cuma bayar segini". */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Subtotal barang</span>
                  <span className="text-gray-900 tabular-nums">{rp(subtotalBarang)}</span>
                </div>

                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">
                    Ongkir
                    {(order.courierName || order.courier?.name) && (
                      <span className="text-xs text-gray-400"> ({order.courierName || order.courier?.name} {order.courierService || order.courier?.service})</span>
                    )}
                  </span>
                  <span className="text-gray-900 tabular-nums">{rp(ongkir)}</span>
                </div>

                {subsidiOngkir > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-emerald-700">
                      Subsidi ongkir
                      <span className="text-xs text-emerald-600/70"> (maks Rp 50.000)</span>
                    </span>
                    <span className="text-emerald-700 tabular-nums">− {rp(subsidiOngkir)}</span>
                  </div>
                )}

                {pajak > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Pajak</span>
                    <span className="text-gray-900 tabular-nums">{rp(pajak)}</span>
                  </div>
                )}

                {kodeUnik !== 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-500">Kode unik</span>
                    <span className="text-gray-900 tabular-nums">{rp(kodeUnik)}</span>
                  </div>
                )}

                {(diskonVoucher > 0 || fin.voucherCode) && (
                  <div>
                    <div className="flex justify-between text-sm">
                      <span className="text-emerald-700">
                        Voucher <span className="font-mono font-semibold">{fin.voucherCode || v?.code || '-'}</span>
                      </span>
                      <span className="text-emerald-700 tabular-nums">− {rp(diskonVoucher)}</span>
                    </div>
                    {(v?.name || voucherAturan) && (
                      <p className="text-[11px] text-gray-500 pl-1">
                        {[v?.name, voucherAturan].filter(Boolean).join(' · ')}
                        {v?.campaignName ? ` · kampanye ${v.campaignName}` : ''}
                        {v?.scopedEventTitle ? ` · khusus event ${v.scopedEventTitle}` : ''}
                      </p>
                    )}
                  </div>
                )}

                {poinDipakai > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-emerald-700">
                      FlashPoint dipakai
                      <span className="text-xs text-emerald-600/70"> ({poinDipakai.toLocaleString('id-ID')} poin)</span>
                    </span>
                    <span className="text-emerald-700 tabular-nums">− {rp(poinDipakai)}</span>
                  </div>
                )}

                {totalPotongan > 0 && (
                  <div className="flex justify-between text-xs pt-1 border-t border-dashed border-gray-200">
                    <span className="text-gray-500">Total potongan</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">− {rp(totalPotongan)}</span>
                  </div>
                )}

                <div className="flex justify-between text-sm pt-1.5 border-t border-gray-200">
                  <span className="font-semibold text-gray-700">Total Pembayaran</span>
                  <span className="font-bold text-emerald-600 tabular-nums">{rp(totalDibayar)}</span>
                </div>

                {totalTidakCocok && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                    Rincian di atas berjumlah {rp(totalHitungUlang)}, beda {rp(Math.abs(totalHitungUlang - totalDibayar))} dari total tersimpan. Ada potongan yang tidak tercatat per komponen.
                  </p>
                )}
              </div>

              {(cashbackOngkir > 0 || poinDidapat > 0 || poinDikembalikan > 0) && (
                <div className="text-[11px] text-gray-500 space-y-0.5 pt-1">
                  {cashbackOngkir > 0 && (
                    <p>Cashback ongkir dari kurir: {rp(cashbackOngkir)} — tidak memotong tagihan customer.</p>
                  )}
                  {poinDidapat > 0 && (
                    <p>FlashPoint cair dari pesanan ini: +{poinDidapat.toLocaleString('id-ID')} poin.</p>
                  )}
                  {poinDikembalikan > 0 && (
                    <p>FlashPoint dikembalikan (pesanan batal): +{poinDikembalikan.toLocaleString('id-ID')} poin.</p>
                  )}
                </div>
              )}

              <Separator className="my-2" />
              <div className="flex justify-between gap-4 text-sm">
                <span className="text-gray-500">Metode Pembayaran</span>
                <span className="font-semibold text-right text-gray-900">
                  {PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod || '-'}
                </span>
              </div>
              {order.paymentStatus && (
                <div className="flex justify-between gap-4 text-sm">
                  <span className="text-gray-500">Status Pembayaran</span>
                  <span className="font-mono text-xs font-semibold text-gray-700">{order.paymentStatus}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {order.status === 'cancelled' && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4">
            <h4 className="text-sm font-bold text-red-900">Alasan Pembatalan</h4>
            <p className="mt-1 text-sm text-red-800">
              {order.cancellationReason || 'Alasan pembatalan tidak tercatat.'}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-red-700">
              <span>Sumber: {CANCELLATION_SOURCE_LABELS[order.cancellationSource] || order.cancellationSource || '-'}</span>
              {order.cancelledAt && (
                <span>
                  Waktu: {new Date(order.cancelledAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              )}
            </div>
          </div>
        )}

        {/* ── Area Aksi Status ─────────────────────── */}
        <div className="border-t pt-4 space-y-4">
          
          {/* QRIS MANUAL (ShopeePay) BELUM DIVERIFIKASI -> PAID */}
          {isManualQrisUnpaid && (
            <div className="bg-orange-50 p-4 rounded-lg border border-orange-200 flex flex-col gap-3">
              <div className="space-y-1">
                <p className="text-sm font-bold text-orange-900">Pembayaran QRIS manual (ShopeePay)</p>
                <p className="text-xs text-orange-800">
                  Bukan Midtrans — cek mutasi di ShopeePay Merchant. Kalau dana sudah masuk, Terima
                  (walau pembeli belum unggah bukti); setelah itu lanjut Proses seperti biasa.
                </p>
                {order.paymentProofUrl ? (
                  <a href={order.paymentProofUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-orange-900 underline">Lihat bukti bayar</a>
                ) : (
                  <p className="text-xs text-orange-700">Pembeli belum unggah bukti bayar.</p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={handleRejectManualQris} disabled={isProcessing}>Tolak</Button>
                <Button onClick={handleApproveManualQris} disabled={isProcessing} className="bg-orange-600 hover:bg-orange-700">Terima Pembayaran</Button>
              </div>
            </div>
          )}

          {/* PAID -> PROCESSING */}
          {order.status === 'paid' && (
            <div className="flex justify-end gap-2">
              <Button variant="outline" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={handleCancelOrder} disabled={isProcessing}>Batalkan</Button>
              <Button onClick={() => handleUpdateStatus('processing')} disabled={isProcessing} className="bg-indigo-600 hover:bg-indigo-700">Terima & Proses Pesanan</Button>
            </div>
          )}

          {/* PROCESSING -> SHIPPED */}
          {order.status === 'processing' && (() => {
            const courierUpper = (order.courier?.name || order.courierName || '').toUpperCase();
            const isInstant = courierUpper.includes('GOSEND') || courierUpper.includes('GRAB');
            const isLP = order.shippingProvider === 'LION_PARCEL';
            return (
              <div className="bg-indigo-50 p-4 rounded-lg border border-indigo-100 flex flex-col gap-3">
                {isLP ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-sm font-bold text-indigo-900">Pesanan Lion Parcel</label>
                      <p className="text-xs text-indigo-700">STT: <span className="font-mono font-bold">{order.trackingNumber || order.lionParcelSttId || '-'}</span></p>
                      <p className="text-xs text-indigo-700">Kemas barang, cetak label, kurir LP akan pickup.</p>
                    </div>
                    <div className="flex gap-2 mt-1">
                      <Button variant="outline" onClick={handlePrintLabel} disabled={isProcessing} className="bg-white text-blue-600 border-blue-200 hover:bg-blue-50 w-1/2">
                        <Printer className="w-4 h-4 mr-2" /> Cetak Label
                      </Button>
                      <Button onClick={() => handleUpdateStatus('shipped')} disabled={isProcessing} className="bg-indigo-600 hover:bg-indigo-700 shadow-sm flex-1">
                        <Truck className="w-4 h-4 mr-2" /> Tandai Dikirim
                      </Button>
                    </div>
                  </>
                ) : isInstant ? (
                  <>
                    <div className="space-y-1">
                      <label className="text-sm font-bold text-indigo-900">Kurir Instant ({courierUpper})</label>
                      <p className="text-xs text-indigo-700">Kemas barang dan cetak label. Link tracking di bawah akan otomatis disimpan saat pesanan ditandai dikirim.</p>
                    </div>
                    {komerceStatus?.driverName && (
                      <p className="text-xs text-indigo-700">
                        Driver: <span className="font-semibold">{komerceStatus.driverName}</span>
                        {komerceStatus.driverPhone ? ` · ${komerceStatus.driverPhone}` : ''}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Input
                        placeholder="https://gosend.id/track/... atau link Grab"
                        value={deeplinkInput}
                        onChange={(e) => setDeeplinkInput(e.target.value)}
                        className="text-xs bg-white"
                      />
                      <Button variant="outline" onClick={handleSaveDeeplink} disabled={isSavingDeeplink} className="bg-white text-indigo-600 border-indigo-200 whitespace-nowrap text-xs px-3">
                        Simpan Link
                      </Button>
                    </div>
                    <div className="flex gap-2 mt-1">
                      <Button variant="outline" onClick={handlePrintLabel} disabled={isProcessing} className="bg-white text-blue-600 border-blue-200 hover:bg-blue-50 w-1/3">
                        <Printer className="w-4 h-4 mr-2" /> Cetak Label
                      </Button>
                      <Button onClick={() => handleUpdateStatus('shipped')} disabled={isProcessing || isSavingDeeplink} className="bg-indigo-600 hover:bg-indigo-700 shadow-sm flex-1">
                        <Truck className="w-4 h-4 mr-2" /> Tandai Dikirim
                      </Button>
                    </div>
                    {order.komerceOrderId && (
                      <button
                        type="button"
                        onClick={handleCancelKomerceBooking}
                        disabled={isProcessing}
                        className="text-xs text-red-600 hover:underline disabled:opacity-50 self-start"
                      >
                        Driver kelamaan? Lepas booking {courierUpper} (pesanan tetap jalan, kirim manual)
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <div className="space-y-1">
                      <label className="text-sm font-bold text-indigo-900">Pesanan Siap Dikirim?</label>
                      <p className="text-xs text-indigo-700">Kemas barang, <span className="font-semibold">panggil kurir dulu</span>, baru cetak label — resi kurir baru terbit dari Komerce saat pickup diminta.</p>
                    </div>
                    <div className="flex gap-2 mt-1">
                      {/* Sengaja dimatikan sampai pickup diminta: sebelum itu Komerce
                          belum menerbitkan resi kurir, jadi label yang tercetak
                          barcode-nya belum bisa discan petugas. Tombolnya tetap
                          ditampilkan supaya jelas ini cuma urusan urutan, bukan hilang. */}
                      {order.komerceOrderId && (
                        <Button
                          variant="outline"
                          disabled
                          title="Panggil kurir dulu. Resi kurir baru terbit saat pickup diminta, jadi label yang dicetak sekarang barcode-nya belum bisa discan."
                          className="bg-white text-blue-600 border-blue-200 w-1/3 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Printer className="w-4 h-4 mr-2" /> Cetak Label
                        </Button>
                      )}
                      <Button onClick={handleKomercePickup} disabled={isProcessing} className="bg-indigo-600 hover:bg-indigo-700 shadow-sm flex-1">
                        <Truck className="w-4 h-4 mr-2" /> Panggil Kurir (Pickup)
                      </Button>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {/* SHIPPED -> DELIVERED */}
          {order.status === 'shipped' && (
            <div className="space-y-4">
              {/* Deeplink input untuk instant courier di status shipped */}
              {(() => {
                const courierUpper = (order.courier?.name || order.courierName || '').toUpperCase();
                const isInstant = courierUpper.includes('GOSEND') || courierUpper.includes('GRAB');
                if (!isInstant) return null;
                return (
                  <div className="bg-orange-50 p-3 rounded-lg border border-orange-100 flex flex-col gap-2">
                    <label className="text-xs font-bold text-orange-800">Link Tracking Kurir Instant</label>
                    {order.deeplinkUrl && (
                      <a href={order.deeplinkUrl} target="_blank" rel="noopener noreferrer"
                        className="text-xs text-blue-600 underline break-all">{order.deeplinkUrl}</a>
                    )}
                    <div className="flex gap-2">
                      <Input
                        placeholder="https://gosend.id/track/..."
                        value={deeplinkInput}
                        onChange={(e) => setDeeplinkInput(e.target.value)}
                        className="text-xs bg-white"
                      />
                      <Button variant="outline" onClick={handleSaveDeeplink} disabled={isSavingDeeplink} className="bg-white text-orange-600 border-orange-200 whitespace-nowrap text-xs px-3">
                        Simpan
                      </Button>
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-col md:flex-row md:items-center justify-between bg-gray-50 p-4 rounded-lg border gap-4">
                <div>
                  <p className="text-sm text-gray-500">Nomor Resi Pengiriman</p>
                  <p className="font-bold text-lg font-mono tracking-wider text-gray-900">{resolveAwb(order) || trackingNumber || '-'}</p>
                </div>

                <div className="flex flex-wrap gap-1">
                  <Button variant="outline" onClick={handlePrintLabel} disabled={isProcessing} className="text-blue-600 border-blue-200 hover:bg-blue-50 bg-white">
                    <Printer className="w-4 h-4 mr-2" /> Cetak Label
                  </Button>

                  {/* Tombol Lacak Pesanan */}
                  <Button variant="outline" onClick={handleTrackOrder} disabled={isProcessing} className="text-indigo-600 border-indigo-200 hover:bg-indigo-50 bg-white">
                    <MapPin className="w-4 h-4 mr-2" /> Lacak Pesanan
                  </Button>
                  
                  <Button variant="outline" onClick={() => handleUpdateStatus('delivered')} disabled={isProcessing} className="text-green-600 border-green-200 hover:bg-green-50 bg-white">
                    <CheckCircle2 className="w-4 h-4 mr-2" /> Tandai Terkirim
                  </Button>
                </div>
              </div>

              {/* TAMPILAN TIMELINE TRACKING (Lion Parcel) */}
              {trackingData && 'history' in trackingData && (() => {
                const lpData  = trackingData as LionParcelTrackingResult;
                const history: any[] = lpData.history ?? [];
                const bkdEvent      = history.find((ev: any) => ev.status_code === 'BKD' && !ev.stt_journey_type);
                const adjustedEvent = history.find((ev: any) =>
                  ev.status_code === 'STT ADJUSTED' || ev.status_code === 'STT ADJUSTED POD'
                );
                const hasTariffChange = !!(adjustedEvent && bkdEvent && adjustedEvent.total_tariff > 0);
                const originalTariff  = bkdEvent?.total_tariff ?? 0;
                const newTariff       = adjustedEvent?.total_tariff ?? 0;
                const tariffDiff      = newTariff - originalTariff;
                const bookedWeightKg  = adjustedEvent?.request_gross_weight_kg;
                const actualWeightKg  = adjustedEvent?.chargeable_weight;
                const grossWeightKg   = adjustedEvent?.total_gross_weight;
                const volumeWeightKg  = adjustedEvent?.total_volume_weight;
                const adjustmentPhotos: string[] = adjustedEvent?.attachment?.filter(Boolean) ?? [];
                const fmtPrice = (n: number) =>
                  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(n);
                const fmtDt = (iso: string) => {
                  if (!iso) return '';
                  const d = new Date(iso);
                  const p = (n: number) => String(n).padStart(2, '0');
                  return `${p(d.getDate())}/${p(d.getMonth()+1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
                };
                const extractResi = (remarks: string) => {
                  const m = remarks?.match(/RESI\s+(?:TERBARU|BARU)\s+([A-Z0-9]+)/i);
                  return m?.[1] ?? null;
                };
                const TRANS_CODES = new Set(['REROUTE', 'RTS', 'RTSHQ', 'CNX', 'SCRAP']);
                const sections: { type: string; journeyType?: string; events?: any[]; event?: any }[] = [];
                let curJT: string | null = null;
                let curEvs: any[] = [];
                const flush = () => { if (curEvs.length) { sections.push({ type: 'journey', journeyType: curJT ?? '', events: [...curEvs] }); curEvs = []; } };
                for (const ev of history) {
                  const jt = ev.stt_journey_type || '';
                  if (TRANS_CODES.has(ev.status_code) && !ev.stt_journey_type) { flush(); sections.push({ type: 'transition', event: ev }); curJT = null; }
                  else if (jt !== curJT) { flush(); curJT = jt; curEvs.push(ev); }
                  else { curEvs.push(ev); }
                }
                flush();
                const jLabelMap: Record<string, { label: string; cls: string }> = {
                  reroute:          { label: 'Pengiriman Ulang (Reroute)',   cls: 'bg-orange-50 text-orange-700 border-orange-200' },
                  return:           { label: 'Perjalanan Retur ke Pengirim', cls: 'bg-red-50 text-red-700 border-red-200' },
                  returnhq:         { label: 'Retur ke Lion Parcel HQ',      cls: 'bg-red-50 text-red-700 border-red-200' },
                  cancel:           { label: 'Pengembalian (Cancel)',         cls: 'bg-red-50 text-red-700 border-red-200' },
                  'return-reroute': { label: 'Retur + Alamat Baru',          cls: 'bg-red-50 text-red-700 border-red-200' },
                };
                return (
                  <div className="bg-white border rounded-lg p-4 animate-in fade-in slide-in-from-top-2 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                        <Truck className="w-4 h-4" /> Riwayat Perjalanan Paket
                      </h4>
                      <div className="flex items-center gap-2 flex-wrap justify-end">
                        {lpData.current_status && (() => { const cfg = getLionStatus(lpData.current_status); const cls = LION_STATUS_CLASSES[cfg.color]; return <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${cls.badge}`}>{cfg.label}</span>; })()}
                        {(() => { const jt = history[0]?.stt_journey_type; const jtCfg = jt ? LION_JOURNEY_TYPE[jt] : null; if (!jtCfg) return null; return <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${LION_STATUS_CLASSES[jtCfg.color].badge}`}>{jtCfg.label}</span>; })()}
                        <span className="text-xs text-gray-400">Lion Parcel · {lpData.product_type}</span>
                      </div>
                    </div>
                    {(lpData.origin || lpData.destination) && (
                      <div className="flex items-center gap-2 text-xs text-gray-500 bg-gray-50 px-3 py-2 rounded-lg border border-gray-100">
                        <MapPin className="w-3 h-3 text-gray-400 flex-shrink-0" />
                        <span className="font-medium text-gray-700">{lpData.origin}</span>
                        <span className="text-gray-300">→</span>
                        <span className="font-medium text-gray-700">{lpData.destination}</span>
                      </div>
                    )}

                    {/* ── Perbandingan Ongkir: dibayar vs ditagih LP ─────── */}
                    {(() => {
                      const paidShipping  = Number(order.shippingCost || order.courier?.cost || 0);
                      const chargedByLP   = Number((trackingData as any).chargeable_total_tariff || 0);
                      if (chargedByLP <= 0 || chargedByLP === paidShipping) return null;
                      const diff = chargedByLP - paidShipping;

                      // Deteksi penyebab selisih
                      const hasRTS      = history.some((ev: any) => ev.status_code === 'RTS');
                      const hasReroute  = history.some((ev: any) => ev.status_code === 'REROUTE');
                      const hasAdjusted = history.some((ev: any) => ev.status_code === 'STT ADJUSTED' || ev.status_code === 'STT ADJUSTED POD');

                      const reasons: string[] = [];
                      if (hasRTS)      reasons.push('biaya retur ke pengirim');
                      if (hasReroute)  reasons.push('biaya pengiriman ulang');
                      if (hasAdjusted) reasons.push('penyesuaian berat/dimensi');

                      return (
                        <div className="p-3 rounded-lg border border-orange-200 bg-orange-50">
                          <p className="text-[10px] font-bold text-orange-700 uppercase tracking-widest mb-2">
                            ⚠ Perubahan Ongkir Lion Parcel
                          </p>
                          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs mb-2">
                            <span className="text-gray-500">Ongkir dibayar customer</span>
                            <span className="font-semibold text-gray-700">{fmtPrice(paidShipping)}</span>
                            <span className="text-gray-500">Total tarif Lion Parcel</span>
                            <span className="font-bold text-orange-700">{fmtPrice(chargedByLP)}</span>
                          </div>
                          <div className={`flex items-center gap-2 pt-2 border-t border-orange-200 ${diff > 0 ? 'text-red-600' : 'text-green-600'}`}>
                            <span className="text-[11px] font-bold">
                              {diff > 0 ? 'Kelebihan tagih' : 'Lebih bayar'}:
                              <span className="ml-1 font-mono">{diff > 0 ? '+' : ''}{fmtPrice(diff)}</span>
                            </span>
                          </div>
                          {reasons.length > 0 && (
                            <p className="text-[10px] text-orange-600 mt-1.5">
                              Termasuk: {reasons.join(', ')}
                            </p>
                          )}
                        </div>
                      );
                    })()}
                    {hasTariffChange && (
                      <div className="p-3 rounded-lg border border-amber-200 bg-amber-50">
                        <p className="text-[10px] font-bold text-amber-700 uppercase tracking-widest mb-2 flex items-center gap-1"><TrendingUp className="w-3 h-3" /> Tarif & Berat Disesuaikan</p>
                        <div className="flex items-center gap-2 flex-wrap mb-2">
                          <span className="text-xs text-gray-400 line-through">{fmtPrice(originalTariff)}</span>
                          <span className="text-gray-300">→</span>
                          <span className="text-sm font-bold text-amber-700">{fmtPrice(newTariff)}</span>
                          {tariffDiff !== 0 && <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${tariffDiff > 0 ? 'bg-red-50 text-red-600 border-red-200' : 'bg-green-50 text-green-600 border-green-200'}`}>{tariffDiff > 0 ? '+' : ''}{fmtPrice(tariffDiff)}</span>}
                        </div>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 text-[11px]">
                          {bookedWeightKg != null && <><span className="text-gray-400">Berat booking</span><span className="font-medium text-gray-600">{bookedWeightKg} kg</span></>}
                          {actualWeightKg != null && <><span className="text-gray-400">Berat aktual</span><span className={`font-bold ${bookedWeightKg != null && actualWeightKg > bookedWeightKg ? 'text-red-600' : 'text-gray-700'}`}>{actualWeightKg} kg</span></>}
                          {grossWeightKg != null && <><span className="text-gray-400">Gross weight</span><span className="font-medium text-gray-600">{grossWeightKg} kg</span></>}
                          {volumeWeightKg != null && <><span className="text-gray-400">Volume weight</span><span className="font-medium text-gray-600">{volumeWeightKg} kg</span></>}
                        </div>
                        {adjustmentPhotos.length > 0 && <div className="mt-2 flex gap-2 flex-wrap">{adjustmentPhotos.map((url, i) => <a key={i} href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={`Bukti ${i+1}`} className="w-14 h-14 object-cover rounded-lg border border-amber-200 hover:opacity-80 transition-opacity" onError={(e) => { e.currentTarget.style.display = 'none'; }} /></a>)}</div>}
                      </div>
                    )}
                    <div className="space-y-4">
                      {sections.map((section, si) => {
                        if (section.type === 'transition') {
                          const ev = section.event!; const cfg = getLionStatus(ev.status_code); const cls = LION_STATUS_CLASSES[cfg.color]; const newResi = extractResi(ev.remarks || '');
                          return (
                            <div key={si} className={`rounded-lg px-4 py-3 border ${cls.badge} space-y-1`}>
                              <div className="flex items-center gap-2"><span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${cls.badge}`}>{ev.status_code}</span><span className="text-xs font-bold">{cfg.label}</span></div>
                              <p className="text-xs leading-relaxed">{ev.remarks}</p>
                              {newResi && <p className="text-xs font-semibold">Nomor resi baru: <span className="font-mono">{newResi}</span></p>}
                              <p className="text-[10px] opacity-70">{fmtDt(ev.datetime)} · {ev.city}</p>
                            </div>
                          );
                        }
                        const events = section.events!; const jt = section.journeyType!; const jInfo = jLabelMap[jt];
                        return (
                          <div key={si}>
                            {jt && jInfo && <div className={`flex items-center gap-2 mb-2 px-3 py-1.5 rounded-lg border text-[10px] font-bold uppercase tracking-widest ${jInfo.cls}`}>{jInfo.label}</div>}
                            {!jt && si > 0 && (<div className="flex items-center gap-2 mb-3"><div className="flex-1 h-px bg-gray-100" /><span className="text-[10px] text-gray-400 uppercase tracking-widest whitespace-nowrap">Perjalanan Awal</span><div className="flex-1 h-px bg-gray-100" /></div>)}
                            <div className="relative pl-6 border-l-2 border-indigo-100 space-y-4">
                              {events.map((ev: any, idx: number) => {
                                const cfg = getLionStatus(ev.status_code || ev.current_status); const cls = LION_STATUS_CLASSES[cfg.color];
                                const isFirst = idx === 0 && si === 0; const isAdjusted = ev.status_code === 'STT ADJUSTED' || ev.status_code === 'STT ADJUSTED POD';
                                const isPOD = ev.status_code === 'POD'; const isDEL = ev.status_code === 'DEL';
                                const podPhotos: string[] = isPOD ? (ev.attachment?.filter(Boolean) ?? []) : [];
                                const receivedBy = isPOD ? (ev.received_by || ev.proof?.name) : null;
                                return (
                                  <div key={idx} className="relative">
                                    <div className={`absolute -left-[31px] w-4 h-4 rounded-full border-2 border-white ${isFirst ? cls.dot : 'bg-gray-300'}`} />
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${isFirst ? cls.badge : 'bg-gray-50 text-gray-400 border-gray-200'}`}>{ev.status_code}</span>
                                        <span className={`text-xs font-semibold ${isFirst ? 'text-gray-900' : 'text-gray-500'}`}>{cfg.label}</span>
                                        {ev.stt_journey_type && LION_JOURNEY_TYPE[ev.stt_journey_type] && <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${isFirst ? LION_STATUS_CLASSES[LION_JOURNEY_TYPE[ev.stt_journey_type].color].badge : 'bg-gray-50 text-gray-400 border-gray-200'}`}>{LION_JOURNEY_TYPE[ev.stt_journey_type].label}</span>}
                                      </div>
                                      <p className={`text-xs leading-relaxed ${isFirst ? 'text-gray-700' : 'text-gray-400'}`}>{ev.remarks}</p>
                                      {(isDEL || isPOD) && ev.courier_name && <p className="text-[10px] text-gray-500">Kurir: <span className="font-medium">{ev.courier_name}</span></p>}
                                      {isPOD && receivedBy && <p className={`text-[10px] ${isFirst ? 'text-green-600 font-semibold' : 'text-gray-400'}`}>Diterima oleh: {receivedBy}</p>}
                                      {isPOD && podPhotos.length > 0 && <div className="flex gap-2 mt-1 flex-wrap">{podPhotos.map((url: string, i: number) => <a key={i} href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={`Bukti ${i+1}`} className="w-14 h-14 object-cover rounded-lg border border-gray-200 hover:opacity-80 transition-opacity" onError={(e) => { e.currentTarget.style.display = 'none'; }} /></a>)}</div>}
                                      {isAdjusted && ev.total_tariff > 0 && <div className="text-[10px] text-amber-600 flex flex-wrap gap-x-3"><span>Tarif baru: <strong>{fmtPrice(ev.total_tariff)}</strong></span>{ev.chargeable_weight && <span>Berat: <strong>{ev.chargeable_weight} kg</strong></span>}{ev.total_volume_weight && <span>Volume: <strong>{ev.total_volume_weight} kg</strong></span>}</div>}
                                      <div className="flex items-center gap-2 text-[11px] text-gray-400"><span>{fmtDt(ev.datetime)}</span>{ev.city && <><span>·</span><span className="font-medium text-gray-500">{ev.city}</span></>}</div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {isLionParcelDelivered(lpData.current_status) && (
                      <div className="pt-3 border-t border-dashed border-gray-200 text-xs text-gray-500 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-green-500" />
                        <span>Paket telah diterima oleh <span className="font-semibold text-gray-700">{lpData.recipient_name}</span></span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Resi Komerce sudah dibuat, tapi belum dipindai kurir. */}
              {trackingData && 'trackingPending' in trackingData && trackingData.trackingPending && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 animate-in fade-in slide-in-from-top-2">
                  <div className="flex items-start gap-3">
                    <Clock className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
                    <div>
                      <p className="text-sm font-bold text-amber-900">Resi belum aktif di sistem kurir</p>
                      <p className="mt-1 text-xs text-amber-700">{trackingData.message}</p>
                      <p className="mt-2 text-xs font-mono font-semibold text-amber-900">
                        {trackingData.summary?.waybill_number}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* TAMPILAN TIMELINE TRACKING (Komerce / RajaOngkir) */}
              {trackingData && (trackingData as any).manifest && !('trackingPending' in trackingData && trackingData.trackingPending) && (
                <div className="bg-white border rounded-lg p-4 animate-in fade-in slide-in-from-top-2">
                  <div className="flex items-center justify-between mb-4">
                    <h4 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <Truck className="w-4 h-4" /> Riwayat Perjalanan Paket
                    </h4>
                    <div className="flex items-center gap-2">
                      {(trackingData as any).delivered && (
                        <span className="text-xs font-semibold text-green-600 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Terkirim
                        </span>
                      )}
                      <span className="text-xs text-gray-500">
                        {(trackingData as any).summary?.courier_name} · {(trackingData as any).summary?.service_code}
                      </span>
                    </div>
                  </div>
                  <div className="relative pl-6 border-l-2 border-indigo-100 space-y-5">
                    {((trackingData as any).manifest as any[]).map((item: any, idx: number) => (
                      <div key={idx} className="relative">
                        <div className={`absolute -left-[31px] w-4 h-4 rounded-full border-2 border-white ${idx === 0 ? 'bg-indigo-600' : 'bg-gray-300'}`} />
                        <p className={`text-xs font-semibold ${idx === 0 ? 'text-indigo-700' : 'text-gray-500'}`}>
                          {item.manifest_date} {item.manifest_time}
                          {item.city_name && <span className="text-gray-400 ml-1">· {item.city_name}</span>}
                        </p>
                        <p className={`text-sm ${idx === 0 ? 'text-gray-900 font-medium' : 'text-gray-600'}`}>{item.manifest_description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* DELIVERED -> COMPLETED */}
          {order.status === 'delivered' && (
            <div className="flex justify-end gap-2">
              <Button onClick={() => handleUpdateStatus('completed')} disabled={isProcessing} className="bg-teal-600 hover:bg-teal-700">
                <CheckCircle2 className="w-4 h-4 mr-2" /> Selesaikan Pesanan
              </Button>
            </div>
          )}

          {/* ZONA PEMBATALAN
              'processing' ikut karena order yang sudah dibooking ke Komerce
              statusnya processing — pembatalan di sini otomatis melepas
              booking kurirnya juga. */}
          {['pending', 'waiting_payment', 'paid', 'processing'].includes(order.status) && (
            <div className="mt-6 pt-4 border-t border-dashed">
              <p className="text-xs font-bold text-red-600 mb-2">Zona Bahaya: Pembatalan</p>
              {order.komerceOrderId && (
                <p className="text-xs text-gray-500 mb-2">Booking kurir di Komerce ikut dibatalkan otomatis.</p>
              )}
              <div className="flex gap-2">
                <Input placeholder="Alasan pembatalan (misal: Stok Habis)..." value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
                <Button variant="destructive" onClick={handleCancelOrder} disabled={isProcessing || !cancelReason}>Batalkan Pesanan</Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
