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

export default function SheetImportButton({
  importType,
  date,
}: {
  importType: 'sell_in' | 'sell_out'
  date: string
}) {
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
    setLoading(true)
    setError(null)
    setMessage(null)
    setPreview(null)
    try {
      const result = await requestImport({ action: 'preview', transaction_date: date })
      setPreview(result)
      if (result.status === 'completed') setMessage('Data untuk tanggal ini sudah pernah di-import. Tidak ada transaksi duplikat yang dibuat.')
      if (result.status === 'reconciliation_required') setError('Data di Google Sheet berubah setelah import sebelumnya. Perlu rekonsiliasi sebelum bisa di-import ulang.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat preview')
    } finally {
      setLoading(false)
    }
  }

  async function handleCommit() {
    if (!preview?.batch_id || preview.error_rows > 0 || preview.status !== 'validated') return
    setLoading(true)
    setError(null)
    try {
      const result = await requestImport({ action: 'commit', batch_id: preview.batch_id })
      setMessage(`Import ${isSellIn ? 'Sell In' : 'Sell Out'} berhasil. ${result.imported_rows ?? preview.mapped_rows} baris diproses.${result.total_qty != null ? ` Total ${result.total_qty} pcs.` : ''}`)
      setPreview(null)
      setOpen(false)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan import')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); setPreview(null); setError(null); setMessage(null) }}
        className="w-full rounded-xl border border-pink-300/60 bg-gradient-to-r from-pink-400/90 to-rose-400/90 px-4 py-3 text-sm font-extrabold text-white shadow-md shadow-pink-500/15 transition hover:from-pink-500 hover:to-rose-500 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-400 focus-visible:ring-offset-2"
      >
        <span className="mr-2" aria-hidden="true">↓</span>Import dari Google Sheets
      </button>

      {message && !open && (
        <div role="status" className="glass-mini rounded-xl border border-emerald-300/50 px-3 py-2 text-xs font-semibold text-emerald-800">{message}</div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center overflow-hidden bg-slate-950/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget && !loading) setOpen(false) }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-import-title"
            className="glass-card flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-pink-200/60 bg-white shadow-2xl shadow-slate-950/30 sm:max-h-[min(88dvh,760px)] sm:rounded-3xl"
          >
            <header className="shrink-0 border-b border-pink-200/60 bg-gradient-to-r from-pink-50 to-rose-50 px-4 pb-4 pt-5 sm:px-6 sm:pt-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-pink-600">Google Sheets Import</p>
                  <h3 id="sheet-import-title" className="text-lg font-black leading-tight text-pink-950 sm:text-xl">Import {isSellIn ? 'Sell In' : 'Sell Out'}</h3>
                  <p className="mt-1 break-words text-xs font-medium text-pink-900/70">Sumber: {sheetName} · Tanggal: {date || 'Belum dipilih'}</p>
                </div>
                <button type="button" aria-label="Tutup modal" disabled={loading} onClick={() => setOpen(false)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-pink-200 bg-white/80 text-lg font-bold text-pink-900 transition hover:bg-pink-100 disabled:opacity-50">×</button>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
              <div className="rounded-2xl border border-pink-200/70 bg-pink-50/80 p-3 text-xs leading-relaxed text-pink-950 sm:p-4">
                Data yang dibaca hanya tanggal, nama produk, dan quantity. Harga serta diskon tetap mengikuti konfigurasi NPURE SO.
              </div>

              {!preview && (
                <button type="button" disabled={loading || !date} onClick={handlePreview} className="mt-4 w-full rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-4 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-pink-500/20 transition hover:from-pink-600 hover:to-rose-600 disabled:cursor-not-allowed disabled:opacity-50">
                  {loading ? 'Membaca Google Sheets…' : 'Buat Preview'}
                </button>
              )}

              {preview && (
                <div className="mt-4 space-y-4">
                  {typeof preview.total_rows === 'number' && (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <Summary label="Baris sumber" value={preview.total_rows} />
                      <Summary label="Cocok" value={preview.mapped_rows} />
                      <Summary label="Dikecualikan" value={preview.excluded_rows} />
                      <Summary label="Error" value={preview.error_rows} />
                    </div>
                  )}
                  {preview.rows && preview.rows.length > 0 && (
                    <div className="overflow-hidden rounded-2xl border border-pink-200/70">
                      <div className="max-h-[38dvh] overflow-auto">
                        <table className="w-full min-w-[300px] text-left text-xs">
                          <thead className="sticky top-0 z-10 bg-pink-100 text-pink-950">
                            <tr><th className="p-3 font-extrabold">Produk dari Sheet</th><th className="p-3 text-right font-extrabold">Qty</th><th className="p-3 font-extrabold">Status</th></tr>
                          </thead>
                          <tbody className="bg-white/90">
                            {preview.rows.map((row) => (
                              <tr key={row.source_row_number} className="border-t border-pink-100">
                                <td className="max-w-[190px] break-words p-3">
                                  <div className="font-semibold text-pink-950">{row.source_product_name}</div>
                                  {row.error_message && <div className="mt-1 break-words text-[11px] text-rose-700">{row.error_message}</div>}
                                </td>
                                <td className="p-3 text-right font-bold tabular-nums text-pink-950">{row.quantity}</td>
                                <td className="p-3">
                                  <span className={row.status === 'mapped' ? 'font-bold text-emerald-700' : row.status === 'excluded' ? 'font-bold text-amber-700' : 'font-bold text-rose-700'}>
                                    {row.status === 'mapped' ? 'Cocok' : row.status === 'excluded' ? 'Skip' : 'Error'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                  {preview.status === 'validated' && preview.error_rows === 0 && (
                    <button type="button" disabled={loading} onClick={handleCommit} className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-emerald-500/15 transition hover:from-emerald-600 hover:to-teal-600 disabled:opacity-50">
                      {loading ? 'Menyimpan…' : 'Konfirmasi & Import'}
                    </button>
                  )}
                  {preview.error_rows > 0 && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold leading-relaxed text-rose-800">Perbaiki nama produk atau data yang error sebelum import. Belum ada transaksi yang dibuat.</p>}
                  {preview.status === 'completed' && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800">Batch sudah pernah di-import. Tidak ada transaksi baru yang dibuat.</p>}
                </div>
              )}

              {error && <p role="alert" className="mt-4 break-words rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold leading-relaxed text-rose-800">{error}</p>}
              {message && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold leading-relaxed text-emerald-800">{message}</p>}
            </div>

            <footer className="shrink-0 border-t border-pink-200/60 bg-white/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
              <button type="button" disabled={loading} onClick={() => setOpen(false)} className="w-full rounded-xl border border-pink-200 bg-white px-4 py-3 text-sm font-bold text-pink-900 transition hover:bg-pink-50 disabled:opacity-50">Tutup</button>
            </footer>
          </section>
        </div>
      )}
    </>
  )
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-pink-200/70 bg-gradient-to-br from-pink-50 to-rose-50 p-3">
      <div className="text-[10px] font-semibold leading-tight text-pink-800/75">{label}</div>
      <div className="mt-1 text-xl font-black text-pink-950 tabular-nums">{value}</div>
    </div>
  )
}
