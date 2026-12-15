'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type ImportRow = {
  source_row_number: number
  source_product_name: string
  quantity: number
  status: 'mapped' | 'excluded' | 'error'
  matched_by?: string | null
  error_message?: string | null
}
type Preview = {
  batch_id: string
  status: string
  total_rows: number
  mapped_rows: number
  excluded_rows: number
  error_rows: number
  rows?: ImportRow[]
}

export default function SheetImportButton({ importType, date }: { importType: 'sell_in' | 'sell_out'; date: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const isSellIn = importType === 'sell_in'
  const sheetName = isSellIn ? 'INPUT SELL IN' : 'INPUT SELL OUT'

  async function requestImport(payload: Record<string, unknown>) {
    const response = await fetch('/api/sheet-import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ import_type: importType, ...payload }),
    })
    const result = await response.json()
    if (!response.ok || !result.success) throw new Error(result.error || 'Import gagal')
    return result.result
  }

  async function handlePreview() {
    setLoading(true); setError(null); setMessage(null); setPreview(null)
    try {
      const result = await requestImport({ action: 'preview', transaction_date: date })
      setPreview(result)
      if (result.status === 'completed') setMessage('Data untuk tanggal ini sudah pernah di-import. Tidak ada transaksi duplikat yang dibuat.')
      if (result.status === 'reconciliation_required') setError('Data di Google Sheet berubah setelah import sebelumnya. Perlu rekonsiliasi sebelum bisa di-import ulang.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat preview')
    } finally { setLoading(false) }
  }

  async function handleCommit() {
    if (!preview?.batch_id || preview.error_rows > 0 || preview.status !== 'validated') return
    setLoading(true); setError(null)
    try {
      const result = await requestImport({ action: 'commit', batch_id: preview.batch_id })
      setMessage(`Import ${isSellIn ? 'Sell In' : 'Sell Out'} berhasil. ${result.imported_rows ?? preview.mapped_rows} baris diproses.${result.total_qty != null ? ` Total ${result.total_qty} pcs.` : ''}`)
      setPreview(null); setOpen(false); router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan import')
    } finally { setLoading(false) }
  }

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setPreview(null); setError(null); setMessage(null) }}
        className="w-full rounded-xl border border-emerald-400/25 px-4 py-3 text-sm font-bold text-emerald-200 transition hover:border-emerald-300/40 hover:text-emerald-100 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        style={{ background: 'rgba(6, 78, 59, 0.22)', boxShadow: '0 0 12px rgba(16, 185, 129, 0.10)' }}>
        ↓ Import dari Google Sheets
      </button>

      {message && !open && <div role="status" className="glass-mini rounded-xl border border-emerald-400/20 px-3 py-2 text-xs font-semibold text-emerald-200">{message}</div>}

      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/75 p-3 backdrop-blur-md sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget && !loading) setOpen(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="sheet-import-title"
            className="glass-card flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-emerald-400/20 shadow-2xl shadow-black/40 sm:max-h-[min(78dvh,620px)]"
            style={{ background: 'rgba(8, 28, 25, 0.96)', boxShadow: '0 0 28px rgba(16, 185, 129, 0.08), 0 24px 70px rgba(0,0,0,.45)' }}>
            <header className="shrink-0 border-b border-emerald-400/15 px-4 pb-3 pt-4 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="mb-1 text-[9px] font-extrabold uppercase tracking-[0.18em] text-emerald-300/70">Google Sheets Import</p>
                  <h3 id="sheet-import-title" className="text-base font-black leading-tight text-emerald-100 sm:text-lg">Import {isSellIn ? 'Sell In' : 'Sell Out'}</h3>
                  <p className="mt-1 break-words text-[11px] font-medium text-emerald-100/60">{sheetName} · {date || 'Tanggal belum dipilih'}</p>
                </div>
                <button type="button" aria-label="Tutup modal" disabled={loading} onClick={() => setOpen(false)}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-emerald-300/20 bg-emerald-950/40 text-lg font-bold text-emerald-100 transition hover:bg-emerald-900/60 disabled:opacity-50">×</button>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5">
              <div className="rounded-xl border border-emerald-400/15 bg-emerald-950/35 p-3 text-[11px] leading-relaxed text-emerald-100/80">
                Hanya tanggal, nama produk, dan quantity yang dibaca. Harga serta diskon tetap mengikuti konfigurasi NPURE SO.
              </div>
              {!preview && <button type="button" disabled={loading || !date} onClick={handlePreview}
                className="mt-3 w-full rounded-xl border border-emerald-300/25 px-4 py-3 text-sm font-bold text-emerald-100 transition hover:bg-emerald-900/50 disabled:opacity-50"
                style={{ background: 'rgba(6, 78, 59, 0.38)' }}>
                {loading ? 'Membaca Google Sheets…' : 'Buat Preview'}
              </button>}

              {preview && <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Summary label="Jumlah SKU" value={new Set((preview.rows ?? []).map(row => row.source_product_name.trim().toLocaleLowerCase().replace(/\s+/g, ' ')).filter(Boolean)).size} />
                  <Summary label="Total Quantity" value={(preview.rows ?? []).reduce((total, row) => total + (Number.isFinite(Number(row.quantity)) ? Number(row.quantity) : 0), 0)} />
                </div>
                {preview.rows && preview.rows.length > 0 && <div className="overflow-hidden rounded-xl border border-emerald-400/15">
                  <div className="max-h-[30dvh] overflow-auto">
                    <table className="w-full min-w-[290px] text-left text-[11px]">
                      <thead className="sticky top-0 z-10 bg-emerald-950 text-emerald-100">
                        <tr><th className="p-2.5 font-bold">Produk dari Sheet</th><th className="p-2.5 text-right font-bold">Qty</th><th className="p-2.5 font-bold">Status</th></tr>
                      </thead>
                      <tbody className="bg-slate-950/40 text-emerald-50/90">
                        {preview.rows.map(row => <tr key={row.source_row_number} className="border-t border-emerald-400/10">
                          <td className="max-w-[175px] break-words p-2.5">
                            <div className="font-semibold">{row.source_product_name}</div>
                            {row.error_message && <div className="mt-1 text-[10px] text-rose-300">{row.error_message}</div>}
                          </td>
                          <td className="p-2.5 text-right font-bold tabular-nums">{row.quantity}</td>
                          <td className="p-2.5"><span className={row.status === 'mapped' ? 'font-bold text-emerald-300' : row.status === 'excluded' ? 'font-bold text-amber-300' : 'font-bold text-rose-300'}>{row.status === 'mapped' ? 'Cocok' : row.status === 'excluded' ? 'Skip' : 'Error'}</span></td>
                        </tr>)}
                      </tbody>
                    </table>
                  </div>
                </div>}
                {preview.status === 'validated' && preview.error_rows === 0 && <button type="button" disabled={loading} onClick={handleCommit}
                  className="w-full rounded-xl border border-emerald-300/25 px-4 py-3 text-sm font-bold text-emerald-100 transition hover:bg-emerald-900/60 disabled:opacity-50"
                  style={{ background: 'rgba(6, 78, 59, 0.48)' }}>{loading ? 'Menyimpan…' : 'Konfirmasi & Import'}</button>}
                {preview.error_rows > 0 && <p className="rounded-xl border border-rose-400/20 bg-rose-950/40 p-3 text-[11px] font-semibold leading-relaxed text-rose-200">Perbaiki nama produk atau data yang error sebelum import. Belum ada transaksi yang dibuat.</p>}
                {preview.status === 'completed' && <p className="rounded-xl border border-emerald-400/20 bg-emerald-950/40 p-3 text-[11px] text-emerald-200">Batch sudah pernah di-import. Tidak ada transaksi baru yang dibuat.</p>}
              </div>}
              {error && <p role="alert" className="mt-3 break-words rounded-xl border border-rose-400/20 bg-rose-950/40 p-3 text-[11px] font-semibold leading-relaxed text-rose-200">{error}</p>}
              {message && <p role="status" className="mt-3 rounded-xl border border-emerald-400/20 bg-emerald-950/40 p-3 text-[11px] text-emerald-200">{message}</p>}
            </div>

            <footer className="shrink-0 border-t border-emerald-400/15 px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-5">
              <button type="button" disabled={loading} onClick={() => setOpen(false)}
                className="w-full rounded-xl border border-emerald-300/20 bg-emerald-950/30 px-4 py-2.5 text-xs font-bold text-emerald-100 transition hover:bg-emerald-900/50 disabled:opacity-50">Tutup</button>
            </footer>
          </section>
        </div>
      )}
    </>
  )
}

function Summary({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl border border-emerald-400/15 bg-emerald-950/35 p-2.5">
    <div className="text-[9px] font-semibold leading-tight text-emerald-100/60">{label}</div>
    <div className="mt-1 text-lg font-black text-emerald-100 tabular-nums">{value}</div>
  </div>
}
