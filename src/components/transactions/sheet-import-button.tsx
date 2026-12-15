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

  const sheetName = importType === 'sell_in' ? 'INPUT SELL IN' : 'INPUT SELL OUT'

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
      setMessage(`Import ${importType === 'sell_in' ? 'Sell In' : 'Sell Out'} berhasil. ${result.imported_rows ?? preview.mapped_rows} baris diproses.${result.total_qty != null ? ` Total ${result.total_qty} pcs.` : ''}`)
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
        className="w-full rounded-xl border border-pink-200 bg-white/70 px-4 py-2.5 text-sm font-bold text-pink-950 shadow-sm hover:bg-white transition"
      >
        ⬇ Import dari Google Sheets
      </button>

      {message && !open && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">{message}</div>
      )}

      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-3 sm:items-center">
          <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-pink-950">Import {importType === 'sell_in' ? 'Sell In' : 'Sell Out'}</h3>
                <p className="text-[11px] text-pink-800/60">Sumber: {sheetName} · {date}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-2 py-1 text-lg text-pink-900">✕</button>
            </div>

            <div className="rounded-xl bg-pink-50 p-3 text-xs text-pink-900">
              Data yang dibaca hanya tanggal, nama produk, dan quantity. Harga serta diskon tetap mengikuti konfigurasi NPURE SO.
            </div>

            {!preview && (
              <button type="button" disabled={loading || !date} onClick={handlePreview} className="mt-3 w-full rounded-xl bg-pink-500 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
                {loading ? 'Membaca Google Sheets…' : 'Buat Preview'}
              </button>
            )}

            {preview && (
              <div className="mt-3 space-y-3">
                {typeof preview.total_rows === 'number' && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Summary label="Baris sumber" value={preview.total_rows} />
                  <Summary label="Cocok" value={preview.mapped_rows} />
                  <Summary label="Dikecualikan" value={preview.excluded_rows} />
                  <Summary label="Error" value={preview.error_rows} />
                </div>}
                {preview.rows && preview.rows.length > 0 && (
                  <div className="max-h-64 overflow-auto rounded-xl border border-pink-100">
                    <table className="w-full text-left text-[11px]">
                      <thead className="sticky top-0 bg-pink-50 text-pink-900">
                        <tr><th className="p-2">Produk dari Sheet</th><th className="p-2 text-right">Qty</th><th className="p-2">Status</th></tr>
                      </thead>
                      <tbody>
                        {preview.rows.map((row) => (
                          <tr key={row.source_row_number} className="border-t border-pink-100">
                            <td className="p-2">
                              <div className="font-semibold text-pink-950">{row.source_product_name}</div>
                              {row.error_message && <div className="mt-0.5 text-rose-600">{row.error_message}</div>}
                            </td>
                            <td className="p-2 text-right tabular-nums">{row.quantity}</td>
                            <td className="p-2">
                              <span className={row.status === 'mapped' ? 'text-emerald-700' : row.status === 'excluded' ? 'text-amber-700' : 'text-rose-700'}>
                                {row.status === 'mapped' ? 'Cocok' : row.status === 'excluded' ? 'Skip' : 'Error'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {preview.status === 'validated' && preview.error_rows === 0 && (
                  <button type="button" disabled={loading} onClick={handleCommit} className="w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
                    {loading ? 'Menyimpan…' : 'Konfirmasi & Import'}
                  </button>
                )}
                {preview.error_rows > 0 && <p className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">Perbaiki nama produk atau data yang error sebelum import. Belum ada transaksi yang dibuat.</p>}
                {preview.status === 'completed' && <p className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">Batch sudah pernah di-import. Tidak ada transaksi baru yang dibuat.</p>}
              </div>
            )}

            {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">{error}</p>}
            {message && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">{message}</p>}
            <button type="button" onClick={() => setOpen(false)} className="mt-3 w-full rounded-xl border border-pink-200 px-4 py-2.5 text-sm font-bold text-pink-900">Tutup</button>
          </div>
        </div>
      )}
    </>
  )
}

function Summary({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl bg-pink-50 p-2"><div className="text-[10px] text-pink-800/60">{label}</div><div className="text-lg font-black text-pink-950 tabular-nums">{value}</div></div>
}
