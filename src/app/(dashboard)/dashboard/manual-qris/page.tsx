'use client';

// Verifikasi pembayaran QRIS manual ShopeePay / SPayLater. Tidak ada webhook:
// cocokkan nominal & jam di bukti dengan mutasi aplikasi ShopeePay Merchant,
// lalu Terima (order lunas → diproses & dikirim seperti biasa) atau Tolak
// (order batal, stok kembali).
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, XCircle, ExternalLink, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  manualQrisService, type ManualQrisFilter, type ManualQrisOrder,
} from '@/services/manual-qris.service';

const TABS: { id: ManualQrisFilter; label: string }[] = [
  { id: 'awaiting', label: 'Perlu dicek' },
  { id: 'unpaid', label: 'Belum unggah bukti' },
  { id: 'approved', label: 'Diterima' },
  { id: 'rejected', label: 'Ditolak / batal' },
];

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
const waktu = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('id-ID', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
      })
    : '-';

export default function ManualQrisPage() {
  const [tab, setTab] = useState<ManualQrisFilter>('awaiting');
  const [rows, setRows] = useState<ManualQrisOrder[]>([]);
  const [awaitingCount, setAwaitingCount] = useState(0);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ManualQrisOrder | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await manualQrisService.list(tab, page);
      setRows(res.data);
      setAwaitingCount(res.meta.awaitingCount);
      setLastPage(Math.max(1, res.meta.lastPage));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [tab, page]);

  useEffect(() => {
    load();
  }, [load]);

  const approve = async (o: ManualQrisOrder) => {
    if (!confirm(`Terima pembayaran ${o.orderNumber} sebesar ${rupiah(o.finalAmount)}?\n\nPastikan dana sudah masuk di ShopeePay Merchant. Order langsung lanjut ke pengiriman.`)) return;
    setBusy(o.id);
    try {
      await manualQrisService.approve(o.id);
      toast.success(`${o.orderNumber} diterima, order diproses.`);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const reject = async () => {
    if (!rejecting) return;
    setBusy(rejecting.id);
    try {
      await manualQrisService.reject(rejecting.id, reason);
      toast.success(`${rejecting.orderNumber} ditolak, order dibatalkan.`);
      setRejecting(null);
      setReason('');
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const actionable = tab === 'awaiting' || tab === 'unpaid';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <QrCode className="h-6 w-6" /> Verifikasi QRIS ShopeePay
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Pembeli membayar ke QRIS toko (NMID ID2026651736236) lewat ShopeePay / SPayLater.
            Cocokkan nominal &amp; jam di bukti dengan mutasi aplikasi ShopeePay Merchant sebelum menerima.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={cn('h-4 w-4 mr-2', loading && 'animate-spin')} /> Muat ulang
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => { setTab(t.id); setPage(1); }}
            className={cn(
              'px-3 py-1.5 rounded-full text-sm border transition-colors',
              tab === t.id ? 'bg-primary text-primary-foreground border-primary' : 'bg-background hover:bg-muted',
            )}
          >
            {t.label}
            {t.id === 'awaiting' && awaitingCount > 0 && (
              <span className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-red-500 px-1.5 text-xs text-white">
                {awaitingCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground py-10 text-center">Memuat…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground py-10 text-center border rounded-lg">Tidak ada pesanan di tab ini.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((o) => (
            <div key={o.id} className="rounded-xl border bg-card p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-semibold">{o.orderNumber}</p>
                  <p className="text-xs text-muted-foreground">Dibuat {waktu(o.createdAt)}</p>
                </div>
                <p className="text-lg font-bold tabular-nums">{rupiah(o.finalAmount)}</p>
              </div>

              <div className="text-sm">
                <p className="font-medium">{o.user?.name || o.shippingRecipientName}</p>
                <p className="text-xs text-muted-foreground">
                  {o.user?.email} · {o.shippingPhone} · {o.itemCount} barang
                </p>
              </div>

              {o.paymentProofUrl ? (
                <a href={o.paymentProofUrl} target="_blank" rel="noreferrer" className="block group">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={o.paymentProofUrl}
                    alt={`Bukti bayar ${o.orderNumber}`}
                    className="w-full max-h-72 object-contain rounded-lg border bg-muted"
                  />
                  <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1 group-hover:underline">
                    Diunggah {waktu(o.paymentProofAt)} <ExternalLink className="h-3 w-3" />
                  </p>
                </a>
              ) : o.paymentStatus === 'awaiting_verification' ? (
                <p className="text-xs text-sky-700 bg-sky-50 rounded-lg p-3">
                  Sedang diverifikasi (ditandai manual, tanpa foto bukti). Tidak batal otomatis —
                  cocokkan dengan mutasi ShopeePay Merchant lalu Terima / Tolak.
                </p>
              ) : (
                <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-3">
                  Belum ada bukti (batas bayar {waktu(o.paymentExpiresAt)}). Tidak batal otomatis —
                  Terima kalau dana sudah masuk di ShopeePay Merchant, atau Tolak untuk membatalkan.
                </p>
              )}

              {tab === 'approved' && (
                <p className="text-xs text-emerald-700">Diterima {waktu(o.paidAt)} · status {o.status}</p>
              )}
              {tab === 'rejected' && o.cancellationReason && (
                <p className="text-xs text-red-700">{o.cancellationReason}</p>
              )}

              {actionable && (
                <div className="flex gap-2 mt-auto">
                  <Button className="flex-1" size="sm" disabled={busy === o.id} onClick={() => approve(o)}>
                    <CheckCircle2 className="h-4 w-4 mr-1" /> Terima
                  </Button>
                  <Button
                    className="flex-1"
                    size="sm"
                    variant="destructive"
                    disabled={busy === o.id}
                    onClick={() => { setRejecting(o); setReason(''); }}
                  >
                    <XCircle className="h-4 w-4 mr-1" /> Tolak
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {lastPage > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</Button>
          <span className="text-sm">{page} / {lastPage}</span>
          <Button variant="outline" size="sm" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Berikutnya</Button>
        </div>
      )}

      <Dialog open={!!rejecting} onOpenChange={(v) => !v && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak pembayaran {rejecting?.orderNumber}?</DialogTitle>
            <DialogDescription>
              Order dibatalkan, stok dikembalikan, voucher &amp; FlashPoint pembeli dikembalikan.
              Alasan ditampilkan ke pembeli.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Mis. dana tidak ditemukan di ShopeePay Merchant / nominal tidak sesuai"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>Batal</Button>
            <Button variant="destructive" disabled={busy === rejecting?.id} onClick={reject}>
              Tolak &amp; batalkan order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
