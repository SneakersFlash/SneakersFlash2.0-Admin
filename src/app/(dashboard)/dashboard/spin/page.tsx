'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw, Loader2, Disc3, Ticket, CheckCircle2, Coins, Search, Download, Upload, Save, PackageCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  spinService, type SpinCode, type SpinCodeStatus, type SpinOverview, type SpinPrize, type UpdateSpinPrizePayload,
} from '@/services/spin.service';

const SEMUA = '__semua__';

const STATUS: Record<SpinCodeStatus, { label: string; kelas: string }> = {
  AVAILABLE: { label: 'Belum dipakai', kelas: 'bg-gray-100 text-gray-600' },
  RESERVED: { label: 'Diaktifkan, belum spin', kelas: 'bg-amber-50 text-amber-700' },
  USED: { label: 'Sudah spin', kelas: 'bg-emerald-50 text-emerald-700' },
};

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
const waktu = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('id-ID', {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
      })
    : '-';

/** ISO (UTC) -> nilai input datetime-local dalam WIB. */
const keInputWib = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  return d.toISOString().slice(0, 16);
};
/** Nilai input datetime-local (dianggap WIB) -> ISO UTC. */
const dariInputWib = (v: string) => (v ? new Date(`${v}:00+07:00`).toISOString() : null);

function unduhCsv(baris: SpinCode[]) {
  const kolom: [string, (c: SpinCode) => string | number | null][] = [
    ['Kode', (c) => c.code],
    ['Status', (c) => STATUS[c.status].label],
    ['Waktu spin (WIB)', (c) => waktu(c.usedAt)],
    ['Hadiah', (c) => (c.outcome === 'already_won' ? `${c.label} (pajangan, tanpa hadiah)` : c.label)],
    ['Nama', (c) => c.user?.name ?? ''],
    ['Email', (c) => c.user?.email ?? ''],
    ['WhatsApp', (c) => c.user?.phone ?? ''],
    ['Ikut order', (c) => (c.order && c.order.status !== 'cancelled' ? c.order.orderNumber : '')],
    ['Diserahkan', (c) => (c.fulfilledAt ? waktu(c.fulfilledAt) : '')],
    ['Catatan', (c) => c.adminNote],
  ];
  const sel = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const isi = [kolom.map(([h]) => sel(h)).join(','), ...baris.map((c) => kolom.map(([, f]) => sel(f(c))).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + isi], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `spin-one-more-thing-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function MasterSpinPage() {
  const [ov, setOv] = useState<SpinOverview | null>(null);
  const [kode, setKode] = useState<SpinCode[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState<string | null>(null);
  const [mulai, setMulai] = useState('');
  const [selesai, setSelesai] = useState('');
  const [cari, setCari] = useState('');
  const [status, setStatus] = useState(SEMUA);
  const [impor, setImpor] = useState('');

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      const [o, k] = await Promise.all([spinService.overview(), spinService.codes()]);
      setOv(o);
      setKode(k);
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

  const ringkas = useMemo(() => {
    const prizes = ov?.prizes ?? [];
    const sisa = prizes.filter((p) => p.isActive).reduce((s, p) => s + p.stock, 0);
    const fpKeluar = prizes.reduce((s, p) => s + (p.pointValue ?? 0) * p.awarded, 0);
    const fpSisa = prizes.filter((p) => p.isActive).reduce((s, p) => s + (p.pointValue ?? 0) * p.stock, 0);
    const barangBelum = kode.filter((c) => c.status === 'USED' && c.outcome !== 'already_won' && !c.pointValue && !c.fulfilledAt).length;
    // Sama dengan undian di server: hadiah nyata yang masih bisa menang + pajangan.
    const now = Date.now();
    const bisaMenang = (p: SpinPrize) =>
      !p.isGimmick && p.stock > 0 &&
      (!p.winnableFrom || now >= new Date(p.winnableFrom).getTime()) &&
      (!p.winnableUntil || now < new Date(p.winnableUntil).getTime());
    const ikut = (p: SpinPrize) => p.isActive && p.weight > 0 && (p.isGimmick || bisaMenang(p));
    const totalBobot = prizes.filter(ikut).reduce((s, p) => s + p.weight, 0);
    const adaNyata = prizes.some((p) => p.isActive && bisaMenang(p));
    const peluang = (p: SpinPrize) => (ikut(p) && totalBobot ? (p.weight / totalBobot) * 100 : 0);
    return { sisa, fpKeluar, fpSisa, barangBelum, bisaMenang, peluang, adaNyata };
  }, [ov, kode]);

  const baris = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return kode.filter((c) =>
      (status === SEMUA || c.status === status) &&
      (!q || [c.code, c.label ?? '', c.user?.name ?? '', c.user?.email ?? '', c.user?.phone ?? ''].some((s) => s.toLowerCase().includes(q))),
    );
  }, [kode, cari, status]);

  async function simpanHadiah(id: string, payload: UpdateSpinPrizePayload) {
    const angka = [payload.stock, payload.weight].filter((v) => v !== undefined);
    if (angka.some((n) => !Number.isInteger(n) || (n as number) < 0)) {
      toast.error('Bobot & stok harus bilangan bulat ≥ 0');
      return;
    }
    setMenyimpan(id);
    try {
      await spinService.updatePrize(id, payload);
      toast.success('Pengaturan hadiah tersimpan');
      await muat();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMenyimpan(null);
    }
  }

  async function simpanCampaign(patch: { isActive?: boolean; startsAt?: string | null; endsAt?: string | null }) {
    setMenyimpan('campaign');
    try {
      await spinService.updateCampaign(patch);
      toast.success('Pengaturan campaign disimpan');
      await muat();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMenyimpan(null);
    }
  }

  async function imporKode() {
    const list = impor.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!list.length) return;
    setMenyimpan('impor');
    try {
      const r = await spinService.importCodes(list);
      toast.success(`${r.added} kode ditambahkan · ${r.duplicates} sudah ada${r.invalid.length ? ` · ${r.invalid.length} format salah` : ''}`);
      if (r.invalid.length) toast.error(`Format salah: ${r.invalid.slice(0, 10).join(', ')}${r.invalid.length > 10 ? '…' : ''}`);
      setImpor('');
      await muat();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMenyimpan(null);
    }
  }

  async function tandaiDiserahkan(c: SpinCode) {
    const batal = !!c.fulfilledAt;
    if (!window.confirm(batal ? `Batalkan tanda "sudah diserahkan" untuk ${c.code}?` : `Tandai hadiah ${c.label} (${c.code}) sudah diserahkan?`)) return;
    setMenyimpan(c.id);
    try {
      await spinService.toggleFulfilled(c.id);
      await muat();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMenyimpan(null);
    }
  }

  const cmp = ov?.campaign;
  const belumSpin = (ov?.codes.AVAILABLE ?? 0) + (ov?.codes.RESERVED ?? 0);

  return (
    <div className="space-y-6 p-6">
      {/* ── Kepala ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Master Spin · ONE MORE THING</h1>
          <p className="text-sm text-muted-foreground">
            sneakersflash.com/one-more-thing. Pembeli wajib login, satu kode = satu kali spin. Hadiah diundi dari
            sisa stok di bawah; Flash Point langsung masuk saldo; hadiah barang otomatis ikut gratis di checkout berikutnya (catatan BONUS muncul di detail order).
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
        <KartuAngka ikon={<Ticket className="h-4 w-4" />} judul="Kode terdaftar" nilai={(ov?.codes.total ?? 0).toLocaleString('id-ID')}
          catatan={`${ov?.codes.AVAILABLE ?? 0} belum dipakai · ${ov?.codes.RESERVED ?? 0} diaktifkan`} />
        <KartuAngka ikon={<CheckCircle2 className="h-4 w-4" />} judul="Sudah spin" nilai={(ov?.codes.USED ?? 0).toLocaleString('id-ID')}
          catatan={`${ringkas.barangBelum} hadiah barang belum diserahkan`} />
        <KartuAngka ikon={<Disc3 className="h-4 w-4" />} judul="Sisa stok hadiah" nilai={ringkas.sisa.toLocaleString('id-ID')}
          catatan={ringkas.sisa < belumSpin
            ? `⚠ Kurang dari ${belumSpin} kode yang belum spin`
            : 'Cukup untuk semua kode yang belum spin'} />
        <KartuAngka ikon={<Coins className="h-4 w-4" />} judul="Flash Point keluar" nilai={rupiah(ringkas.fpKeluar)}
          catatan={`Sisa potensi ${rupiah(ringkas.fpSisa)}`} />
      </div>

      {/* ── Campaign ── */}
      <section className="rounded-xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Status campaign</h2>
            <p className="text-xs text-muted-foreground">
              {cmp?.open ? 'Sedang BUKA — pembeli bisa aktivasi kode & spin.' : 'TUTUP — aktivasi & spin ditolak.'}
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', cmp?.open ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600')}>
              {cmp?.open ? 'Buka' : 'Tutup'}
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
            Berakhir (WIB), kosong = tanpa batas
            <Input type="datetime-local" value={selesai} onChange={(e) => setSelesai(e.target.value)} className="mt-1 w-56" />
          </label>
          <Button variant="outline" disabled={!cmp || menyimpan === 'campaign'}
            onClick={() => simpanCampaign({ startsAt: dariInputWib(mulai), endsAt: dariInputWib(selesai) })}>
            <Save className="mr-2 h-4 w-4" /> Simpan jadwal
          </Button>
        </div>
      </section>

      {/* ── Pengaturan hadiah (sama seperti Merdeka Game) ── */}
      <section className="space-y-3">
        <div>
          <h2 className="font-semibold">Pengaturan hadiah</h2>
          <p className="text-xs text-muted-foreground">
            Sama seperti Merdeka Game: &quot;Menangkan berikutnya&quot; menang di atas segalanya, selebihnya diundi
            berdasarkan bobot. Stok membatasi total yang keluar. Pajangan = roda berhenti di situ tapi pembeli
            diberi tahu hadiahnya sudah diambil (kodenya terpakai tanpa hadiah). Beda dengan Merdeka: hadiah yang
            stoknya habis / di luar jadwal tidak ikut diundi, supaya kode pembeli tidak hangus percuma.
          </p>
          {ov && !ringkas.adaNyata && (
            <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              Belum ada hadiah yang bisa dimenangkan (stok 0 / di luar jadwal / semua pajangan). Saat ini setiap spin
              ditolak &quot;hadiah habis&quot; dan kode pembeli tidak terpakai.
            </p>
          )}
        </div>
        {(ov?.prizes ?? []).map((p) => (
          <BarisHadiah
            key={p.id}
            hadiah={p}
            peluang={ringkas.peluang(p)}
            bisaMenang={ringkas.bisaMenang(p)}
            menyimpan={menyimpan === p.id}
            onSimpan={(payload) => simpanHadiah(p.id, payload)}
          />
        ))}
      </section>

      {/* ── Kode ── */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Cari kode, hadiah, nama, email, WA" value={cari} onChange={(e) => setCari(e.target.value)} className="w-80 pl-8" />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={SEMUA}>Semua status</SelectItem>
              {(Object.keys(STATUS) as SpinCodeStatus[]).map((s) => <SelectItem key={s} value={s}>{STATUS[s].label}</SelectItem>)}
            </SelectContent>
          </Select>
          <span className="pb-2 text-xs text-muted-foreground">{baris.length} dari {kode.length} kode</span>
        </div>

        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b bg-muted/40">
              <tr>
                {['Kode', 'Status', 'Pembeli', 'Hadiah', 'Waktu spin', ''].map((h, i) => (
                  <th key={i} className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {baris.map((c) => (
                <tr key={c.id} className="border-b align-top last:border-0">
                  <td className="px-3 py-2.5 font-mono font-semibold">{c.code}</td>
                  <td className="px-3 py-2.5">
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUS[c.status].kelas)}>{STATUS[c.status].label}</span>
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
                  <td className="px-3 py-2.5">
                    {c.label ?? <span className="text-muted-foreground">-</span>}
                    {c.outcome === 'already_won' && (
                      <div className="text-xs text-slate-500">Pajangan, tidak dapat hadiah</div>
                    )}
                    {c.status === 'USED' && c.outcome !== 'already_won' && !c.pointValue && (
                      <div className={cn('text-xs', c.fulfilledAt ? 'text-emerald-700' : 'text-amber-700')}>
                        {c.fulfilledAt
                          ? `Diserahkan ${waktu(c.fulfilledAt)}`
                          : c.order && c.order.status !== 'cancelled'
                            ? `Ikut order #${c.order.orderNumber} (${c.order.status})`
                            : 'Menunggu checkout berikutnya'}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">{waktu(c.usedAt)}</td>
                  <td className="px-3 py-2.5 text-right">
                    {c.status === 'USED' && c.outcome !== 'already_won' && !c.pointValue && (
                      <Button size="sm" variant="outline" disabled={menyimpan === c.id} onClick={() => tandaiDiserahkan(c)}>
                        <PackageCheck className="mr-1.5 h-4 w-4" /> {c.fulfilledAt ? 'Batalkan' : 'Tandai diserahkan'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {!memuat && baris.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">
                    {kode.length ? 'Tidak ada kode yang cocok dengan filter.' : 'Belum ada kode terdaftar.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Tambah kode ── */}
      <section className="rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Tambah kode</h2>
        <p className="mb-2 text-xs text-muted-foreground">
          Tempel kode baru (format SFOMT-XXXX), satu per baris. Kode yang sudah terdaftar otomatis dilewati.
        </p>
        <Textarea rows={5} value={impor} onChange={(e) => setImpor(e.target.value)} placeholder={'SFOMT-AB12\nSFOMT-CD34'} className="font-mono" />
        <Button className="mt-2" disabled={!impor.trim() || menyimpan === 'impor'} onClick={imporKode}>
          <Upload className="mr-2 h-4 w-4" /> Tambahkan
        </Button>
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

/**
 * Satu kartu hadiah — disalin dari BarisHadiah Merdeka Game (dashboard/game).
 * Isian angka & tanggal dikirim saat Simpan; sakelar langsung dikirim.
 */
function BarisHadiah({
  hadiah, peluang, bisaMenang, menyimpan, onSimpan,
}: {
  hadiah: SpinPrize;
  peluang: number;
  bisaMenang: boolean;
  menyimpan: boolean;
  onSimpan: (payload: UpdateSpinPrizePayload) => void;
}) {
  const [bobot, setBobot] = useState(String(hadiah.weight));
  const [stok, setStok] = useState(String(hadiah.stock));
  const [dari, setDari] = useState(keInputWib(hadiah.winnableFrom));
  const [sampai, setSampai] = useState(keInputWib(hadiah.winnableUntil));
  const [artikel, setArtikel] = useState((hadiah.redeemSkus ?? []).join(', '));
  const tebus = hadiah.type === 'REDEEM';

  useEffect(() => {
    setBobot(String(hadiah.weight));
    setStok(String(hadiah.stock));
    setDari(keInputWib(hadiah.winnableFrom));
    setSampai(keInputWib(hadiah.winnableUntil));
    setArtikel((hadiah.redeemSkus ?? []).join(', '));
  }, [hadiah]);

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              {hadiah.type === 'FLASH_POINT' ? 'Flash Point' : hadiah.type === 'REDEEM' ? 'Tebus' : hadiah.type === 'GIMMICK' ? 'Gimmick' : 'Barang'}
            </Badge>
            {hadiah.isGimmick ? (
              <Badge variant="secondary" className="bg-slate-100 text-slate-600">Pajangan</Badge>
            ) : (
              <Badge variant="secondary" className={bisaMenang ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}>
                {bisaMenang ? 'Bisa dimenangkan' : hadiah.stock <= 0 ? 'Habis' : 'Di luar jadwal'}
              </Badge>
            )}
          </div>
          <div className="mt-1 font-medium">{hadiah.label}</div>
          <div className="text-xs text-muted-foreground">
            Peluang {peluang.toFixed(1)}% &middot; sudah dimenangkan {hadiah.awarded}x
            {hadiah.missed > 0 && <> &middot; mendarat sbg pajangan {hadiah.missed}x</>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Sakelar label="Aktif" nilai={hadiah.isActive} onUbah={(v) => onSimpan({ isActive: v })} />
          <Sakelar label="Pajangan" nilai={hadiah.isGimmick} onUbah={(v) => onSimpan({ isGimmick: v })} />
          <Sakelar label="Menangkan berikutnya" nilai={hadiah.forceNextWin} onUbah={(v) => onSimpan({ forceNextWin: v })} />
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Isian label="Bobot undian" nilai={bobot} onUbah={setBobot} tipe="number" />
        <Isian label="Sisa stok" nilai={stok} onUbah={setStok} tipe="number" />
        <Isian label="Bisa menang dari (WIB)" nilai={dari} onUbah={setDari} tipe="datetime-local" />
        <Isian label="Sampai (WIB)" nilai={sampai} onUbah={setSampai} tipe="datetime-local" />
        <div className="flex items-end">
          <Button
            size="sm"
            disabled={menyimpan}
            onClick={() =>
              onSimpan({
                weight: Number(bobot),
                stock: Number(stok),
                winnableFrom: dariInputWib(dari),
                winnableUntil: dariInputWib(sampai),
                ...(tebus
                  ? { redeemSkus: artikel.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean) }
                  : {}),
              })
            }
          >
            {menyimpan && <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />}
            Simpan
          </Button>
        </div>
      </div>

      {tebus && (
        <div className="mt-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Artikel yang boleh ditebus (SKU parent, pisahkan koma) &middot; harga tebus{' '}
              {hadiah.redeemPrice ? `Rp${hadiah.redeemPrice.toLocaleString('id-ID')}` : '-'} per pasang
            </span>
            <textarea
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              rows={2}
              placeholder="contoh: MINDBLOWON, 20PCBL"
              value={artikel}
              onChange={(e) => setArtikel(e.target.value)}
            />
          </label>
          {(hadiah.redeemSkus ?? []).length === 0 && (
            <p className="mt-1 text-xs text-red-700">
              Belum ada artikel: pemenang belum bisa menebus apa pun sampai daftar ini diisi lalu Simpan.
            </p>
          )}
        </div>
      )}

      {hadiah.forceNextWin && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Spin berikutnya dipastikan mendapat hadiah ini (selama masih ada stok &amp; di dalam jadwal).
          Sakelarnya mati sendiri begitu terpakai.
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
