'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw, Loader2, Gift, Gamepad2, CheckCircle2, Coins, Search, Download, Save, PackageCheck, CalendarDays,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  pickYourBoxService, type PybAllocationDay, type PybDay, type PybRewardKey, type PybOverview, type PybPlay, type PybPrize, type UpdatePybPrizePayload,
} from '@/services/pick-your-box.service';

const SEMUA = '__semua__';
const HASIL: Record<string, string> = { won: 'Menang', none: 'NOT THIS TIME' };

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
const waktu = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('id-ID', {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
      })
    : '-';
const tanggal = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** ISO (UTC) -> nilai input datetime-local dalam WIB. */
const keInputWib = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  return d.toISOString().slice(0, 16);
};
/** Nilai input datetime-local (dianggap WIB) -> ISO UTC. */
const dariInputWib = (v: string) => (v ? new Date(`${v}:00+07:00`).toISOString() : null);
/** Tanggal WIB (YYYY-MM-DD) dari waktu epoch ms. */
const hariWib = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);

/** Hari-hari campaign (WIB) + hari lain yang sudah punya kuota / permainan. */
function daftarHari(ov: PybOverview | null): PybDay[] {
  if (!ov) return [];
  const ada = new Map(ov.days.map((d) => [d.date, d]));
  const c = ov.campaign;
  if (c?.startsAt && c.endsAt) {
    const akhir = hariWib(new Date(c.endsAt).getTime() - 1);
    let d = hariWib(new Date(c.startsAt).getTime());
    for (let i = 0; d <= akhir && i < 120; i++) {
      if (!ada.has(d)) ada.set(d, { date: d, quota: null, won: 0, none: 0, left: null });
      const n = new Date(`${d}T00:00:00Z`);
      n.setUTCDate(n.getUTCDate() + 1);
      d = n.toISOString().slice(0, 10);
    }
  }
  return [...ada.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function unduhCsv(baris: PybPlay[]) {
  const kolom: [string, (c: PybPlay) => string | number | null][] = [
    ['Waktu (WIB)', (c) => waktu(c.createdAt)],
    ['Hasil', (c) => HASIL[c.outcome] ?? c.outcome],
    ['Hadiah', (c) => (c.outcome === 'won' ? c.label : '')],
    ['Flash Point', (c) => c.pointValue ?? ''],
    ['Box', (c) => c.boxIndex + 1],
    ['Nama', (c) => c.user?.name ?? ''],
    ['Email', (c) => c.user?.email ?? ''],
    ['WhatsApp', (c) => c.user?.phone ?? ''],
    ['Order', (c) => c.order?.orderNumber ?? ''],
    ['Status order', (c) => c.order?.status ?? ''],
    ['Diserahkan', (c) => (c.fulfilledAt ? waktu(c.fulfilledAt) : '')],
    ['Catatan', (c) => c.adminNote],
  ];
  const sel = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const isi = [kolom.map(([h]) => sel(h)).join(','), ...baris.map((c) => kolom.map(([, f]) => sel(f(c))).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + isi], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `pick-your-box-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Hadiah barang (bukan Flash Point, bukan zonk) — perlu diserahkan manual. */
const perluDiserahkan = (c: PybPlay) => c.outcome === 'won' && !c.pointValue;

export default function PickYourBoxPage() {
  const [ov, setOv] = useState<PybOverview | null>(null);
  const [main, setMain] = useState<PybPlay[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState<string | null>(null);
  const [mulai, setMulai] = useState('');
  const [selesai, setSelesai] = useState('');
  const [cari, setCari] = useState('');
  const [hasil, setHasil] = useState(SEMUA);

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      const [o, p] = await Promise.all([pickYourBoxService.overview(), pickYourBoxService.plays()]);
      setOv(o);
      setMain(p);
      setMulai(keInputWib(o.campaign?.startsAt ?? null));
      setSelesai(keInputWib(o.campaign?.endsAt ?? null));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    muat();
  }, [muat]);

  const hari = useMemo(() => daftarHari(ov), [ov]);
  const hariIni = hari.find((d) => d.date === ov?.today);
  const alokasiHariIni = ov?.allocation.find((d) => d.date === ov.today);

  const ringkas = useMemo(() => {
    const prizes = ov?.prizes ?? [];
    const nyata = prizes.filter((p) => p.rewardKey !== 'NONE');
    const sisa = nyata.filter((p) => p.isActive).reduce((s, p) => s + p.stock, 0);
    const fpKeluar = main.reduce((s, c) => s + (c.pointValue ?? 0), 0);
    const menang = main.filter((c) => c.outcome === 'won').length;
    const barangBelum = main.filter((c) => perluDiserahkan(c) && !c.fulfilledAt).length;
    // Sama dengan undian di server: forceNextWin dulu, selebihnya bobot (hadiah yang bisa menang + NONE).
    const ikut = prizes.filter((p) => p.winnable && p.weight > 0);
    const totalBobot = ikut.reduce((s, p) => s + p.weight, 0);
    const paksa = nyata.find((p) => p.forceNextWin && p.winnable);
    const peluang = (p: PybPrize) => {
      if (paksa) return p.id === paksa.id ? 100 : 0;
      return p.winnable && p.weight > 0 && totalBobot ? (p.weight / totalBobot) * 100 : 0;
    };
    const adaNyata = nyata.some((p) => p.winnable);
    return { sisa, fpKeluar, menang, barangBelum, peluang, adaNyata };
  }, [ov, main]);

  const baris = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return main.filter((c) =>
      (hasil === SEMUA || (hasil === 'belum' ? perluDiserahkan(c) && !c.fulfilledAt : c.outcome === hasil)) &&
      (!q || [c.label, c.order?.orderNumber ?? '', c.user?.name ?? '', c.user?.email ?? '', c.user?.phone ?? '']
        .some((s) => s.toLowerCase().includes(q))),
    );
  }, [main, cari, hasil]);

  async function jalankan(kunci: string, kerja: () => Promise<void>, pesan?: string) {
    setMenyimpan(kunci);
    try {
      await kerja();
      if (pesan) toast.success(pesan);
      await muat();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMenyimpan(null);
    }
  }

  function simpanHadiah(id: string, payload: UpdatePybPrizePayload) {
    const angka = [payload.stock, payload.weight].filter((v) => v !== undefined);
    if (angka.some((n) => !Number.isInteger(n) || (n as number) < 0)) {
      toast.error('Bobot & stok harus bilangan bulat ≥ 0');
      return;
    }
    void jalankan(id, () => pickYourBoxService.updatePrize(id, payload), 'Pengaturan hadiah tersimpan');
  }

  function simpanCampaign(patch: { isActive?: boolean; startsAt?: string | null; endsAt?: string | null }) {
    void jalankan('campaign', () => pickYourBoxService.updateCampaign(patch), 'Pengaturan campaign disimpan');
  }

  function simpanAlokasi(date: string, ubah: [PybRewardKey, number][]) {
    if (ubah.some(([, n]) => !Number.isInteger(n) || n < 0)) {
      toast.error('Alokasi harus bilangan bulat ≥ 0');
      return;
    }
    void jalankan(`alokasi-${date}`, async () => {
      for (const [k, n] of ubah) await pickYourBoxService.setAllocation(date, k, n);
    }, `Alokasi ${tanggal(date)} disimpan`);
  }

  function tandaiDiserahkan(c: PybPlay) {
    const batal = !!c.fulfilledAt;
    if (!window.confirm(batal
      ? `Batalkan tanda "sudah diserahkan" untuk ${c.label}?`
      : `Tandai hadiah ${c.label} untuk ${c.user?.name || c.user?.email || 'pembeli'} sudah diserahkan?`)) return;
    void jalankan(c.id, () => pickYourBoxService.toggleFulfilled(c.id));
  }

  const cmp = ov?.campaign;
  const fase = cmp?.phase === 'open' ? 'Buka' : cmp?.phase === 'ended' ? 'Selesai' : 'Belum buka';

  return (
    <div className="space-y-6 p-6">
      {/* ── Kepala ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">PICK YOUR BOX! · FLASH DAY!</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            sneakersflash.com/pick-your-box. Pembeli wajib login; 1 order website yang lunas di dalam periode = 1 kesempatan
            main (tanpa minimum belanja). Hadiah diundi di server. Flash Point langsung masuk saldo; SF Socks otomatis
            dicatat sebagai BONUS di order yang dipakai main; FREE SNEAKERS dihubungi tim via WhatsApp.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => unduhCsv(baris)} disabled={!baris.length}>
            <Download className="mr-2 h-4 w-4" /> Export CSV
          </Button>
          <Button variant="outline" onClick={muat} disabled={memuat}>
            <RefreshCw className={cn('mr-2 h-4 w-4', memuat && 'animate-spin')} /> Muat Ulang
          </Button>
        </div>
      </div>

      {/* ── Ringkasan ── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KartuAngka ikon={<Gamepad2 className="h-4 w-4" />} judul="Sudah main" nilai={(ov?.plays ?? 0).toLocaleString('id-ID')}
          catatan={`${(ov?.pendingChances ?? 0).toLocaleString('id-ID')} kesempatan belum dipakai`} />
        <KartuAngka ikon={<CheckCircle2 className="h-4 w-4" />} judul="Menang hadiah" nilai={ringkas.menang.toLocaleString('id-ID')}
          catatan={`${ringkas.barangBelum} hadiah barang belum diserahkan`} />
        <KartuAngka ikon={<Gift className="h-4 w-4" />} judul="Sisa stok hadiah" nilai={ringkas.sisa.toLocaleString('id-ID')}
          catatan={alokasiHariIni ? `Hari ini tersedia ${jumlah(alokasiHariIni.available) - jumlah(alokasiHariIni.issued)} hadiah (termasuk carry over)` : hariIni?.left != null ? `Kuota hari ini sisa ${hariIni.left} dari ${hariIni.quota}` : 'Hari ini tanpa batas kuota'} />
        <KartuAngka ikon={<Coins className="h-4 w-4" />} judul="Flash Point keluar" nilai={rupiah(ringkas.fpKeluar)}
          catatan="Total dari semua pemenang Flash Point" />
      </div>

      {/* ── Campaign ── */}
      <section className="rounded-xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Status campaign</h2>
            <p className="text-xs text-muted-foreground">
              {cmp?.phase === 'open'
                ? 'Sedang BUKA — pembeli dengan order lunas di periode ini bisa main.'
                : cmp?.phase === 'ended'
                  ? 'SELESAI — halaman menampilkan "Game telah berakhir".'
                  : 'BELUM BUKA — nonaktif atau sebelum jam mulai; tombol main tidak muncul.'}
              {' '}Hanya order yang lunas di antara jam mulai &amp; berakhir yang dihitung.
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium',
              cmp?.phase === 'open' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600')}>
              {fase}
            </span>
            <span>Aktif</span>
            <Switch checked={!!cmp?.isActive} disabled={!cmp || menyimpan === 'campaign'} onCheckedChange={(v) => simpanCampaign({ isActive: v })} />
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-muted-foreground">
            Mulai (WIB)
            <Input type="datetime-local" value={mulai} onChange={(e) => setMulai(e.target.value)} className="mt-1 w-56" />
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            Berakhir (WIB) — mis. 21 Des 00:00 = hari terakhir 20 Des
            <Input type="datetime-local" value={selesai} onChange={(e) => setSelesai(e.target.value)} className="mt-1 w-56" />
          </label>
          <Button variant="outline" disabled={!cmp || menyimpan === 'campaign'}
            onClick={() => simpanCampaign({ startsAt: dariInputWib(mulai), endsAt: dariInputWib(selesai) })}>
            <Save className="mr-2 h-4 w-4" /> Simpan jadwal
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Tanggal di halaman (hero, S&amp;K, info strip) otomatis ikut jadwal ini (maks. ±1 menit).</p>
      </section>

      {/* ── Alokasi hadiah harian ── */}
      <section className="rounded-xl border bg-card p-4">
        <div className="mb-3">
          <h2 className="flex items-center gap-2 font-semibold"><CalendarDays className="h-4 w-4" /> Alokasi hadiah harian (carry over)</h2>
          <p className="max-w-3xl text-xs text-muted-foreground">
            Angka di kotak = kuota baru hari itu per jenis hadiah. Yang bisa keluar = kuota baru + sisa hari sebelumnya
            (carry over); kuota hari depan tidak bisa dipakai duluan. Tidak ada zonk: setiap main pasti dapat hadiah
            selama masih ada sisa. Kalau semua habis, pembeli melihat &quot;Hadiah hari ini sudah habis&quot; dan
            kesempatannya tetap tersimpan untuk besok. Di bawah kotak: <b>keluar / tersedia</b> hari itu.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                {['Tanggal', ...(ov?.allocationKeys ?? []).map((k) => labelHadiah(ov, k)), 'Total', ''].map((h, i) => (
                  <th key={i} className="whitespace-nowrap px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(ov?.allocation ?? []).map((d) => (
                <BarisAlokasi key={d.date} hari={d} kunci={ov?.allocationKeys ?? []} hariIni={d.date === ov?.today}
                  menyimpan={menyimpan === `alokasi-${d.date}`} onSimpan={(ubah) => simpanAlokasi(d.date, ubah)} />
              ))}
              {!!ov?.allocation.length && (
                <tr className="border-t bg-muted/30 font-semibold">
                  <td className="px-3 py-2">TOTAL</td>
                  {ov.allocationKeys.map((k) => {
                    const rencana = ov.allocation.reduce((n, d) => n + (d.planned[k] ?? 0), 0);
                    const keluar = ov.allocation.reduce((n, d) => n + (d.issued[k] ?? 0), 0);
                    return <td key={k} className="px-3 py-2 tabular-nums">{rencana}<div className="text-xs font-normal text-muted-foreground">keluar {keluar}</div></td>;
                  })}
                  <td className="px-3 py-2 tabular-nums">{ov.allocation.reduce((n, d) => n + jumlah(d.planned), 0)}</td>
                  <td />
                </tr>
              )}
              {!ov?.allocation.length && (
                <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">Belum ada alokasi harian.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Pengaturan hadiah ── */}
      <section className="space-y-3">
        <div>
          <h2 className="font-semibold">Pengaturan hadiah</h2>
          <p className="max-w-3xl text-xs text-muted-foreground">
            &quot;Menangkan berikutnya&quot; menang di atas segalanya (selama jenis itu masih ada sisa alokasi hari ini).
            Selebihnya diundi dari sisa alokasi hari ini: peluang tiap jenis = sisa alokasinya × bobot (bobot 1 = murni
            ikut sisa). Stok membatasi total yang keluar. NOT THIS TIME (zonk) tidak dipakai selama alokasi harian aktif.
          </p>
          {ov && !ringkas.adaNyata && (
            <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              Belum ada hadiah yang bisa dimenangkan (stok 0 / di luar jadwal / nonaktif). Pembeli yang punya kesempatan
              melihat &quot;Hadiah hari ini sudah habis&quot; dan kesempatannya tidak terpakai.
            </p>
          )}
        </div>
        {(ov?.prizes ?? []).map((p) => (
          <BarisHadiah
            key={p.id}
            hadiah={p}
            peluang={ringkas.peluang(p)}
            menyimpan={menyimpan === p.id}
            onSimpan={(payload) => simpanHadiah(p.id, payload)}
          />
        ))}
      </section>

      {/* ── Riwayat main ── */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Cari hadiah, order, nama, email, WA" value={cari} onChange={(e) => setCari(e.target.value)} className="w-80 pl-8" />
          </div>
          <Select value={hasil} onValueChange={setHasil}>
            <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={SEMUA}>Semua hasil</SelectItem>
              <SelectItem value="won">Menang</SelectItem>
              <SelectItem value="none">NOT THIS TIME</SelectItem>
              <SelectItem value="belum">Barang belum diserahkan</SelectItem>
            </SelectContent>
          </Select>
          <span className="pb-2 text-xs text-muted-foreground">{baris.length} dari {main.length} permainan</span>
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                {['Waktu', 'Pembeli', 'Order', 'Hasil', ''].map((h, i) => (
                  <th key={i} className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {baris.map((c) => (
                <tr key={c.id} className="border-b align-top last:border-0">
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">
                    {waktu(c.createdAt)}
                    <div>Box {String(c.boxIndex + 1).padStart(2, '0')}</div>
                  </td>
                  <td className="px-3 py-2.5 text-xs">
                    {c.user ? (
                      <>
                        <div className="font-semibold">{c.user.name || '-'}</div>
                        <div className="text-muted-foreground">{c.user.email}</div>
                        {c.user.phone && (
                          <a className="hover:underline" href={`https://wa.me/${c.user.phone.replace(/^0/, '62').replace(/\D/g, '')}`} target="_blank" rel="noreferrer">{c.user.phone}</a>
                        )}
                      </>
                    ) : <span className="text-muted-foreground">-</span>}
                  </td>
                  <td className="px-3 py-2.5 text-xs">
                    {c.order ? (
                      <>
                        <div className="font-mono font-semibold">#{c.order.orderNumber}</div>
                        <div className="text-muted-foreground">{c.order.status}</div>
                      </>
                    ) : '-'}
                  </td>
                  <td className="px-3 py-2.5">
                    {c.outcome === 'won' ? (
                      <span className="font-medium">{c.label}</span>
                    ) : (
                      <span className="text-muted-foreground">NOT THIS TIME</span>
                    )}
                    {c.pointValue ? <div className="text-xs text-emerald-700">Masuk saldo Flash Point</div> : null}
                    {perluDiserahkan(c) && (
                      <div className={cn('text-xs', c.fulfilledAt ? 'text-emerald-700' : 'text-amber-700')}>
                        {c.fulfilledAt
                          ? `Diserahkan ${waktu(c.fulfilledAt)}`
                          : c.rewardKey === 'SF_SOCKS'
                            ? 'Ikut paket order ini (catatan BONUS)'
                            : 'Hubungi pemenang via WhatsApp'}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {perluDiserahkan(c) && (
                      <Button size="sm" variant="outline" disabled={menyimpan === c.id} onClick={() => tandaiDiserahkan(c)}>
                        <PackageCheck className="mr-1.5 h-4 w-4" /> {c.fulfilledAt ? 'Batalkan' : 'Tandai diserahkan'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {!memuat && baris.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">
                    {main.length ? 'Tidak ada permainan yang cocok dengan filter.' : 'Belum ada yang main.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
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

const jumlah = (r: Record<string, number>) => Object.values(r).reduce((n, v) => n + v, 0);
const labelHadiah = (ov: PybOverview | null, k: string) =>
  ov?.prizes.find((p) => p.rewardKey === k)?.label?.replace('FLASH POINT', 'FP') ?? k;

function BarisAlokasi({
  hari, kunci, hariIni, menyimpan, onSimpan,
}: {
  hari: PybAllocationDay;
  kunci: PybRewardKey[];
  hariIni: boolean;
  menyimpan: boolean;
  onSimpan: (ubah: [PybRewardKey, number][]) => void;
}) {
  const asal = useMemo(() => Object.fromEntries(kunci.map((k) => [k, String(hari.planned[k] ?? 0)])), [hari, kunci]);
  const [nilai, setNilai] = useState<Record<string, string>>(asal);
  useEffect(() => setNilai(asal), [asal]);
  const ubah = kunci.filter((k) => nilai[k]?.trim() !== asal[k]);
  return (
    <tr className={cn('border-b last:border-0', hariIni && 'bg-amber-50/60')}>
      <td className="whitespace-nowrap px-3 py-2">
        {tanggal(hari.date)} {hariIni && <Badge variant="secondary" className="ml-1">Hari ini</Badge>}
      </td>
      {kunci.map((k) => (
        <td key={k} className="px-3 py-2">
          <Input type="number" min={0} value={nilai[k] ?? ''} onChange={(e) => setNilai((v) => ({ ...v, [k]: e.target.value }))} className="h-8 w-20" />
          <div className={cn('mt-1 text-xs tabular-nums text-muted-foreground',
            hariIni && hari.available[k] - hari.issued[k] === 0 && 'font-semibold text-red-700')}>
            {hari.issued[k] ?? 0} / {hari.available[k] ?? 0}
          </div>
        </td>
      ))}
      <td className="px-3 py-2 tabular-nums">
        {jumlah(hari.planned)}
        <div className="text-xs text-muted-foreground">{jumlah(hari.issued)} / {jumlah(hari.available)}</div>
      </td>
      <td className="px-3 py-2 text-right">
        <Button size="sm" variant="outline" disabled={!ubah.length || menyimpan}
          onClick={() => onSimpan(ubah.map((k) => [k, Number(nilai[k])]))}>
          {menyimpan && <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />} Simpan
        </Button>
      </td>
    </tr>
  );
}

/**
 * Satu kartu hadiah — pola BarisHadiah Master Spin. Isian dikirim saat Simpan;
 * sakelar langsung dikirim. NONE (NOT THIS TIME) cuma punya bobot & aktif.
 */
function BarisHadiah({
  hadiah, peluang, menyimpan, onSimpan,
}: {
  hadiah: PybPrize;
  peluang: number;
  menyimpan: boolean;
  onSimpan: (payload: UpdatePybPrizePayload) => void;
}) {
  const zonk = hadiah.rewardKey === 'NONE';
  const [bobot, setBobot] = useState(String(hadiah.weight));
  const [stok, setStok] = useState(String(hadiah.stock));
  const [dari, setDari] = useState(keInputWib(hadiah.winnableFrom));
  const [sampai, setSampai] = useState(keInputWib(hadiah.winnableUntil));

  useEffect(() => {
    setBobot(String(hadiah.weight));
    setStok(String(hadiah.stock));
    setDari(keInputWib(hadiah.winnableFrom));
    setSampai(keInputWib(hadiah.winnableUntil));
  }, [hadiah]);

  const jenis = zonk ? 'Zonk' : hadiah.outcome === 'flash-point' ? 'Flash Point' : 'Barang';

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{jenis}</Badge>
            {zonk ? (
              <Badge variant="secondary" className="bg-slate-100 text-slate-600">{hadiah.winnable ? 'Ikut undian' : 'Tidak ikut'}</Badge>
            ) : (
              <Badge variant="secondary" className={hadiah.winnable ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}>
                {hadiah.winnable ? 'Bisa dimenangkan' : !hadiah.isActive ? 'Nonaktif' : hadiah.stock <= 0 ? 'Habis' : 'Di luar jadwal'}
              </Badge>
            )}
          </div>
          <div className="mt-1 font-medium">{hadiah.label}</div>
          <div className="text-xs text-muted-foreground">
            Peluang {peluang.toFixed(1)}% &middot; {zonk ? 'sudah keluar' : 'sudah dimenangkan'} {hadiah.awarded}x
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Sakelar label="Aktif" nilai={hadiah.isActive} onUbah={(v) => onSimpan({ isActive: v })} />
          {!zonk && <Sakelar label="Menangkan berikutnya" nilai={hadiah.forceNextWin} onUbah={(v) => onSimpan({ forceNextWin: v })} />}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Isian label="Bobot undian" nilai={bobot} onUbah={setBobot} tipe="number" />
        {!zonk && (
          <>
            <Isian label="Sisa stok" nilai={stok} onUbah={setStok} tipe="number" />
            <Isian label="Bisa menang dari (WIB)" nilai={dari} onUbah={setDari} tipe="datetime-local" />
            <Isian label="Sampai (WIB)" nilai={sampai} onUbah={setSampai} tipe="datetime-local" />
          </>
        )}
        <div className="flex items-end">
          <Button
            size="sm"
            disabled={menyimpan}
            onClick={() =>
              onSimpan(
                zonk
                  ? { weight: Number(bobot) }
                  : {
                      weight: Number(bobot),
                      stock: Number(stok),
                      winnableFrom: dariInputWib(dari),
                      winnableUntil: dariInputWib(sampai),
                    },
              )
            }
          >
            {menyimpan && <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />}
            Simpan
          </Button>
        </div>
      </div>

      {hadiah.forceNextWin && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Permainan berikutnya dipastikan mendapat hadiah ini (selama masih ada stok, kuota hari ini &amp; di dalam
          jadwal). Sakelarnya mati sendiri begitu terpakai.
        </p>
      )}
    </div>
  );
}

function Sakelar({ label, nilai, onUbah }: { label: string; nilai: boolean; onUbah: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs font-medium">
      <Switch checked={nilai} onCheckedChange={onUbah} />
      {label}
    </label>
  );
}

function Isian({ label, nilai, onUbah, tipe }: { label: string; nilai: string; onUbah: (v: string) => void; tipe: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      <Input type={tipe} value={nilai} onChange={(e) => onUbah(e.target.value)} />
    </label>
  );
}
