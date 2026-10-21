'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw, Medal, CheckCircle2, BadgePercent, Clock, Search, Download, ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { jrfService, type JrfClaim, type JrfClaimStatus } from '@/services/jrf.service';

const SEMUA = '__semua__';
const KATEGORI = ['5K', '10K', 'HM', 'FM'] as const;

const STATUS: Record<JrfClaimStatus, { label: string; kelas: string }> = {
  ISSUED: { label: 'Belum dipakai', kelas: 'bg-blue-50 text-blue-700' },
  USED: { label: 'Dipakai', kelas: 'bg-emerald-50 text-emerald-700' },
  EXPIRED: { label: 'Kedaluwarsa', kelas: 'bg-amber-50 text-amber-700' },
  REJECTED: { label: 'Dinonaktifkan', kelas: 'bg-gray-100 text-gray-600' },
};

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;
const waktu = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta',
  });

function unduhCsv(baris: JrfClaim[]) {
  const kolom: [string, (c: JrfClaim) => string | number | null][] = [
    ['Waktu klaim (WIB)', (c) => waktu(c.claimedAt)],
    ['Nama', (c) => c.nama],
    ['BIB', (c) => c.bib],
    ['Kategori', (c) => c.category],
    ['WhatsApp', (c) => c.phone],
    ['Email', (c) => c.email],
    ['Kode', (c) => c.code],
    ['Nominal', (c) => c.nominal],
    ['Status', (c) => STATUS[c.status].label],
    ['No. order', (c) => c.orderNumber],
    ['Status order', (c) => c.orderStatus],
    ['Potongan terpakai', (c) => c.discountUsed],
    ['Screenshot', (c) => c.screenshotUrl],
  ];
  const sel = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const isi = [kolom.map(([h]) => sel(h)).join(','), ...baris.map((c) => kolom.map(([, f]) => sel(f(c))).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + isi], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `klaim-jrf-2026-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function JrfClaimsPage() {
  const [data, setData] = useState<JrfClaim[]>([]);
  const [memuat, setMemuat] = useState(true);
  const [cari, setCari] = useState('');
  const [kategori, setKategori] = useState(SEMUA);
  const [status, setStatus] = useState(SEMUA);
  const [mengubah, setMengubah] = useState<string | null>(null);

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      setData(await jrfService.claims());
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
    const per = Object.fromEntries(KATEGORI.map((k) => [k, { klaim: 0, dipakai: 0 }])) as Record<string, { klaim: number; dipakai: number }>;
    let dipakai = 0, potongan = 0, terbuka = 0, nilaiTerbuka = 0;
    for (const c of data) {
      if (per[c.category]) per[c.category].klaim++;
      if (c.status === 'USED') {
        dipakai++;
        potongan += c.discountUsed ?? 0;
        if (per[c.category]) per[c.category].dipakai++;
      }
      if (c.status === 'ISSUED') {
        terbuka++;
        nilaiTerbuka += c.nominal;
      }
    }
    return { per, dipakai, potongan, terbuka, nilaiTerbuka };
  }, [data]);

  const baris = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return data.filter((c) =>
      (kategori === SEMUA || c.category === kategori) &&
      (status === SEMUA || c.status === status) &&
      (!q || [c.nama, c.bib, c.code, c.email, c.phone, c.orderNumber ?? ''].some((s) => s.toLowerCase().includes(q))),
    );
  }, [data, cari, kategori, status]);

  async function ubahAktif(c: JrfClaim) {
    const nonaktifkan = c.status !== 'REJECTED';
    const pesan = nonaktifkan
      ? `Nonaktifkan kode ${c.code} (BIB ${c.bib})? Kode tidak bisa dipakai di checkout sampai diaktifkan lagi.`
      : `Aktifkan lagi kode ${c.code} (BIB ${c.bib})?`;
    if (!window.confirm(pesan)) return;
    setMengubah(c.id);
    try {
      await jrfService.setVoucherActive(c.voucherId, !nonaktifkan);
      toast.success(nonaktifkan ? 'Kode dinonaktifkan' : 'Kode diaktifkan lagi');
      await muat();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setMengubah(null);
    }
  }

  return (
    <div className="space-y-6 p-6">
      {/* ── Kepala ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Klaim Voucher JRF 2026</h1>
          <p className="text-sm text-muted-foreground">
            Klaim dari sneakersflash.com/jrf2026 (22-29 Okt 2026). Kode langsung terbit; cek
            screenshot di sini dan nonaktifkan kode kalau bukti kepesertaannya tidak sesuai.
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
        <KartuAngka ikon={<Medal className="h-4 w-4" />} judul="Total klaim" nilai={data.length.toLocaleString('id-ID')}
          catatan={KATEGORI.map((k) => `${k} ${ringkas.per[k].klaim}`).join(' · ')} />
        <KartuAngka ikon={<CheckCircle2 className="h-4 w-4" />} judul="Sudah dipakai belanja" nilai={ringkas.dipakai.toLocaleString('id-ID')}
          catatan={`${data.length ? ((ringkas.dipakai / data.length) * 100).toFixed(1) : '0'}% dari klaim`} />
        <KartuAngka ikon={<BadgePercent className="h-4 w-4" />} judul="Potongan terpakai" nilai={rupiah(ringkas.potongan)}
          catatan="Dari order yang memakai kode JRF" />
        <KartuAngka ikon={<Clock className="h-4 w-4" />} judul="Kode masih terbuka" nilai={ringkas.terbuka.toLocaleString('id-ID')}
          catatan={`Potensi potongan ${rupiah(ringkas.nilaiTerbuka)}`} />
      </div>

      {/* ── Per kategori ── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {KATEGORI.map((k) => (
          <button key={k} type="button" onClick={() => setKategori(kategori === k ? SEMUA : k)}
            className={cn('rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted/30', kategori === k && 'border-indigo-500 ring-1 ring-indigo-500')}>
            <div className="text-xs font-semibold text-muted-foreground">{k}</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-xl font-bold tabular-nums">{ringkas.per[k].klaim}</span>
              <span className="text-xs text-muted-foreground">klaim · {ringkas.per[k].dipakai} dipakai</span>
            </div>
          </button>
        ))}
      </div>

      {/* ── Filter ── */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Cari nama, BIB, kode, email, WA, no. order" value={cari} onChange={(e) => setCari(e.target.value)} className="w-80 pl-8" />
        </div>
        <Select value={kategori} onValueChange={setKategori}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua kategori</SelectItem>
            {KATEGORI.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={SEMUA}>Semua status</SelectItem>
            {(Object.keys(STATUS) as JrfClaimStatus[]).map((s) => <SelectItem key={s} value={s}>{STATUS[s].label}</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="pb-2 text-xs text-muted-foreground">{baris.length} dari {data.length} klaim</span>
      </div>

      {/* ── Tabel ── */}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="border-b bg-muted/40">
            <tr>
              {['Waktu', 'Peserta', 'Kontak', 'Kode', 'Status', 'Order', 'Bukti', ''].map((h, i) => (
                <th key={i} className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {baris.map((c) => (
              <tr key={c.id} className="border-b align-top last:border-0">
                <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">{waktu(c.claimedAt)}</td>
                <td className="px-3 py-2.5">
                  <div className="font-semibold">{c.nama}</div>
                  <div className="text-xs text-muted-foreground">BIB <span className="font-mono">{c.bib}</span> · {c.category}</div>
                </td>
                <td className="px-3 py-2.5 text-xs">
                  <a className="block hover:underline" href={`https://wa.me/${c.phone.replace(/^0/, '62').replace(/\D/g, '')}`} target="_blank" rel="noreferrer">{c.phone}</a>
                  <span className="text-muted-foreground">{c.email}</span>
                </td>
                <td className="px-3 py-2.5">
                  <div className="font-mono font-semibold">{c.code}</div>
                  <div className="text-xs text-muted-foreground">{rupiah(c.nominal)} · s.d. {waktu(c.expiredAt)}</div>
                </td>
                <td className="px-3 py-2.5">
                  <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUS[c.status].kelas)}>{STATUS[c.status].label}</span>
                </td>
                <td className="px-3 py-2.5 text-xs">
                  {c.orderNumber ? (
                    <>
                      <div className="font-mono">{c.orderNumber}</div>
                      <div className="text-muted-foreground">{c.orderStatus} · potong {rupiah(c.discountUsed ?? 0)}</div>
                    </>
                  ) : <span className="text-muted-foreground">-</span>}
                </td>
                <td className="px-3 py-2.5">
                  <a href={c.screenshotUrl} target="_blank" rel="noreferrer" className="group block w-14">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${c.screenshotUrl}?tr=w-112`} alt={`Screenshot BIB ${c.bib}`} className="h-20 w-14 rounded border object-cover object-top group-hover:opacity-80" loading="lazy" />
                    <span className="mt-0.5 flex items-center gap-0.5 text-[11px] text-muted-foreground"><ExternalLink className="h-3 w-3" /> buka</span>
                  </a>
                </td>
                <td className="px-3 py-2.5 text-right">
                  {c.status !== 'USED' && (
                    <Button size="sm" variant="outline" disabled={mengubah === c.id} onClick={() => ubahAktif(c)}
                      className={cn(c.status !== 'REJECTED' && 'text-red-600 hover:text-red-700')}>
                      {c.status === 'REJECTED' ? 'Aktifkan' : 'Nonaktifkan'}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {!memuat && baris.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">
                  {data.length ? 'Tidak ada klaim yang cocok dengan filter.' : 'Belum ada klaim. Klaim dibuka 22 Oktober 2026 00.00 WIB.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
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
