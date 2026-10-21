'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw, Ticket, CheckCircle2, BadgePercent, Wallet, Search,
} from 'lucide-react';
import {
  ComposedChart, Area, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  voucherReportService,
  type VoucherReport,
  type VoucherReportRow,
} from '@/services/voucher-report.service';

const SEMUA = '__semua__';

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
const angka = (n: number) => n.toLocaleString('id-ID');
const persen = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '-');
const rupiahPendek = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}jt` : n >= 1000 ? `${Math.round(n / 1000)}rb` : `${n}`;
const tanggal = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });

function nilaiVoucher(v: VoucherReportRow) {
  if (v.discountType === 'percentage') return `${v.discountValue}%`;
  if (v.discountType === 'free_shipping') return 'Gratis ongkir';
  return rupiah(v.discountValue);
}

type Urutan = 'paidOrders' | 'orders' | 'discount' | 'revenue';

export default function VoucherReportPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [campaignId, setCampaignId] = useState(SEMUA);
  const [cari, setCari] = useState('');
  const [urutan, setUrutan] = useState<Urutan>('paidOrders');
  const [data, setData] = useState<VoucherReport | null>(null);
  const [memuat, setMemuat] = useState(true);

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      setData(
        await voucherReportService.report({
          from: from || undefined,
          to: to || undefined,
          campaignId: campaignId === SEMUA ? undefined : campaignId,
        }),
      );
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMemuat(false);
    }
  }, [from, to, campaignId]);

  useEffect(() => {
    muat();
  }, [muat]);

  const total = data?.total;

  const vouchers = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return [...(data?.byVoucher ?? [])]
      .filter((v) => !q || v.code.toLowerCase().includes(q) || v.name.toLowerCase().includes(q) || v.campaignName.toLowerCase().includes(q))
      .sort((a, b) => b[urutan] - a[urutan] || b.orders - a.orders);
  }, [data, cari, urutan]);

  // Hari tanpa pemakaian diisi nol supaya sumbu waktunya utuh, bukan lompat-lompat.
  const harian = useMemo(() => {
    const daily = data?.daily ?? [];
    if (!daily.length) return [];
    const per = new Map(daily.map((d) => [d.date, d]));
    const hasil = [];
    const akhir = new Date(`${daily[daily.length - 1].date}T00:00:00Z`);
    for (let t = new Date(`${daily[0].date}T00:00:00Z`); t <= akhir; t.setUTCDate(t.getUTCDate() + 1)) {
      const date = t.toISOString().slice(0, 10);
      const d = per.get(date) ?? { date, orders: 0, paidOrders: 0, discount: 0 };
      hasil.push({ ...d, label: date.slice(5).split('-').reverse().join('/') });
    }
    if (hasil.length <= 60) return hasil;
    // Lebih dari 60 hari: per minggu (mulai Senin), kalau tidak grafiknya berduri.
    const mingguan = new Map<string, (typeof hasil)[number]>();
    for (const d of hasil) {
      const t = new Date(`${d.date}T00:00:00Z`);
      t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
      const kunci = t.toISOString().slice(0, 10);
      const m = mingguan.get(kunci) ?? {
        date: kunci, orders: 0, paidOrders: 0, discount: 0,
        label: kunci.slice(5).split('-').reverse().join('/'),
      };
      m.orders += d.orders;
      m.paidOrders += d.paidOrders;
      m.discount += d.discount;
      mingguan.set(kunci, m);
    }
    return [...mingguan.values()];
  }, [data]);
  const perMinggu = (data?.daily.length ?? 0) > 0 &&
    harian.length > 1 &&
    Date.parse(`${harian[1].date}T00:00:00Z`) - Date.parse(`${harian[0].date}T00:00:00Z`) > 86_400_000;

  return (
    <div className="space-y-6 p-6">
      {/* ── Kepala ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard Voucher</h1>
          <p className="text-sm text-muted-foreground">
            Pemakaian voucher di checkout. Diskon dan omzet dihitung dari order terjual
            (sudah dibayar, tidak batal/retur). Tanggal dibaca sebagai hari WIB.
          </p>
        </div>
        <Button variant="outline" onClick={muat} disabled={memuat}>
          <RefreshCw className={cn('mr-2 h-4 w-4', memuat && 'animate-spin')} />
          Muat Ulang
        </Button>
      </div>

      {/* ── Filter ── */}
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="block text-xs font-medium text-muted-foreground">Dari</span>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        </label>
        <label className="space-y-1">
          <span className="block text-xs font-medium text-muted-foreground">Sampai</span>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </label>
        <label className="space-y-1">
          <span className="block text-xs font-medium text-muted-foreground">Campaign</span>
          <Select value={campaignId} onValueChange={setCampaignId}>
            <SelectTrigger className="w-60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEMUA}>Semua campaign</SelectItem>
              {data?.campaigns.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      </div>

      {/* ── Ringkasan ── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KartuAngka
          ikon={<Ticket className="h-4 w-4" />}
          judul="Order pakai voucher"
          nilai={angka(total?.orders ?? 0)}
          catatan={`${angka(total?.vouchersUsed ?? 0)} kode berbeda · ${angka(total?.cancelledOrders ?? 0)} batal`}
        />
        <KartuAngka
          ikon={<CheckCircle2 className="h-4 w-4" />}
          judul="Terjual pakai voucher"
          nilai={angka(total?.paidOrders ?? 0)}
          catatan={`${persen(total?.paidOrders ?? 0, total?.allPaidOrders ?? 0)} dari ${angka(total?.allPaidOrders ?? 0)} order terjual`}
        />
        <KartuAngka
          ikon={<BadgePercent className="h-4 w-4" />}
          judul="Total diskon"
          nilai={rupiah(total?.discount ?? 0)}
          catatan={`Rata-rata ${rupiah(total?.paidOrders ? total.discount / total.paidOrders : 0)} / order`}
        />
        <KartuAngka
          ikon={<Wallet className="h-4 w-4" />}
          judul="Omzet order bervoucher"
          nilai={rupiah(total?.revenue ?? 0)}
          catatan={`${persen(total?.revenue ?? 0, total?.allRevenue ?? 0)} dari total omzet`}
        />
      </div>

      {/* ── Tren harian ── */}
      <div className="rounded-xl border bg-card p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold">Pemakaian per {perMinggu ? 'minggu' : 'hari'}</h3>
          <p className="text-xs text-muted-foreground">Order terjual bervoucher (batang) dan diskon yang diberikan (garis)</p>
        </div>
        {harian.length === 0 ? (
          <div className="flex h-[240px] items-center justify-center text-sm text-muted-foreground">
            {memuat ? 'Memuat…' : 'Belum ada pemakaian voucher di rentang ini.'}
          </div>
        ) : (
          <div className={cn('transition-opacity', memuat && 'opacity-50')}>
            <ResponsiveContainer width="100%" height={240}>
              <ComposedChart data={harian} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="diskonFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                <YAxis yAxisId="diskon" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} width={56} tickFormatter={rupiahPendek} />
                <YAxis yAxisId="order" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={28} />
                <Tooltip content={<TooltipHarian />} cursor={{ fill: '#f8fafc' }} />
                <Bar yAxisId="order" dataKey="paidOrders" fill="#e2e8f0" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Area yAxisId="diskon" type="linear" dataKey="discount" stroke="#6366f1" strokeWidth={2.5} fill="url(#diskonFill)" dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff', fill: '#6366f1' }} />
              </ComposedChart>
            </ResponsiveContainer>
            <div className="mt-2 flex items-center justify-center gap-5 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded bg-indigo-500" /> Diskon (kiri)</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> Order terjual (kanan)</span>
            </div>
          </div>
        )}
      </div>

      {/* ── Per campaign ── */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Per campaign</h3>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                {['Campaign', 'Kode dipakai', 'Order', 'Terjual', 'Batal', 'Total diskon', 'Omzet', 'Porsi diskon'].map((h, i) => (
                  <th key={h} className={cn('whitespace-nowrap px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground', i >= 1 ? 'text-right' : 'text-left')}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.byCampaign.map((c) => (
                <tr key={c.id} className="cursor-pointer border-b last:border-0 hover:bg-muted/30" onClick={() => setCampaignId(c.id)} title="Klik untuk menyaring campaign ini">
                  <td className="px-3 py-2.5 font-semibold">{c.name}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{angka(c.vouchersUsed)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{angka(c.orders)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{angka(c.paidOrders)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{angka(c.cancelledOrders)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{rupiah(c.discount)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{rupiah(c.revenue)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{persen(c.discount, total?.discount ?? 0)}</td>
                </tr>
              ))}
              {!memuat && !data?.byCampaign.length && (
                <tr><td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">Belum ada pemakaian voucher di rentang ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Per kode voucher ── */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="text-sm font-semibold">Per kode voucher</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Cari kode / nama / campaign" value={cari} onChange={(e) => setCari(e.target.value)} className="w-64 pl-8" />
            </div>
            <Select value={urutan} onValueChange={(v) => setUrutan(v as Urutan)}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="paidOrders">Urut: terjual terbanyak</SelectItem>
                <SelectItem value="orders">Urut: order terbanyak</SelectItem>
                <SelectItem value="discount">Urut: diskon terbesar</SelectItem>
                <SelectItem value="revenue">Urut: omzet terbesar</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                {['Kode', 'Campaign', 'Status', 'Order', 'Terjual', 'Batal', 'Pembeli', 'Diskon', 'Omzet'].map((h, i) => (
                  <th key={h} className={cn('whitespace-nowrap px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground', i >= 3 ? 'text-right' : 'text-left')}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {vouchers.map((v) => {
                const kedaluwarsa = new Date(v.expiresAt) < new Date();
                return (
                  <tr key={v.id} className="border-b last:border-0">
                    <td className="px-3 py-2.5">
                      <div className="font-mono font-semibold">{v.code}</div>
                      <div className="max-w-[190px] truncate text-xs text-muted-foreground">{nilaiVoucher(v)} · {v.name}</div>
                    </td>
                    <td className="max-w-[170px] px-3 py-2.5">
                      <div className="truncate" title={v.campaignName}>{v.campaignName}</div>
                      <div className="text-xs text-muted-foreground">Terakhir dipakai {tanggal(v.lastUsedAt)}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium',
                        !v.isActive ? 'bg-gray-100 text-gray-600' : kedaluwarsa ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>
                        {!v.isActive ? 'Nonaktif' : kedaluwarsa ? 'Kedaluwarsa' : 'Aktif'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{angka(v.orders)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{angka(v.paidOrders)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{angka(v.cancelledOrders)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{angka(v.buyers)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{rupiah(v.discount)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{rupiah(v.revenue)}</td>
                  </tr>
                );
              })}
              {!memuat && vouchers.length === 0 && (
                <tr><td colSpan={9} className="px-3 py-10 text-center text-muted-foreground">Tidak ada voucher yang cocok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function TooltipHarian({ active, payload, label }: {
  active?: boolean;
  payload?: { dataKey: string; value: number }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  const diskon = payload.find((p) => p.dataKey === 'discount')?.value ?? 0;
  const order = payload.find((p) => p.dataKey === 'paidOrders')?.value ?? 0;
  return (
    <div className="rounded-lg border border-gray-200 bg-white/95 px-3 py-2.5 text-xs shadow-lg backdrop-blur">
      <p className="mb-1.5 font-semibold text-gray-900">{label}</p>
      <div className="flex items-center justify-between gap-6">
        <span className="flex items-center gap-1.5 text-gray-500"><span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" /> Diskon</span>
        <span className="font-semibold tabular-nums text-gray-900">{rupiah(diskon)}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-6">
        <span className="flex items-center gap-1.5 text-gray-500"><span className="h-2.5 w-2.5 rounded-sm bg-slate-300" /> Order terjual</span>
        <span className="font-semibold tabular-nums text-gray-900">{order}</span>
      </div>
    </div>
  );
}

function KartuAngka({
  ikon, judul, nilai, catatan,
}: {
  ikon: React.ReactNode;
  judul: string;
  nilai: number | string;
  catatan: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        {ikon} {judul}
      </div>
      <div className="mt-1.5 text-2xl font-bold tabular-nums">{nilai}</div>
      <div className="text-xs text-muted-foreground">{catatan}</div>
    </div>
  );
}
