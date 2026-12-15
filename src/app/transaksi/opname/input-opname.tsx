'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter } from 'next/navigation'

interface Product {
  id: string
  name: string
}

// Tanggal sehari sebelum `iso` (YYYY-MM-DD) — untuk label "EOD tanggal ..."
function prevDay(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

// ✅ Single product row — sub-component for clean local state management
function ProductRow({
  product,
  system,
  physical,
  reason,
  onSetPhysical,
  onSetReason,
}: {
  product: Product
  system: number
  physical: number | null
  reason: string
  onSetPhysical: (productId: string, value: number | null) => void
  onSetReason: (productId: string, value: string) => void
}) {
  const diff = physical === null ? null : physical - system
  const isMismatch = diff !== null && diff !== 0

  return (
    <div className={`glass-card rounded-xl p-3 ${isMismatch ? 'border-amber-300/60' : ''}`}>
      <div className="flex items-start justify-between mb-2">
        <p className="text-xs font-bold text-pink-950 flex-1 pr-2 leading-tight">{product.name}</p>
        {isMismatch && (
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
            diff! > 0 ? 'bg-rose-100/80 text-rose-700' : 'bg-amber-100/80 text-amber-700'
          }`}>
            {diff! > 0 ? `+${diff}` : diff} selisih
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 items-center">
        <div>
          <p className="text-[9px] font-bold uppercase text-pink-900/60">System</p>
          <p className="text-sm font-bold text-pink-950 font-mono">{system}</p>
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase text-pink-900/60 mb-0.5">Fisik</p>
          <input
            type="number"
            inputMode="numeric"
            value={physical ?? ''}
            onChange={(e) => {
              const val = e.target.value
              if (val === '') {
                onSetPhysical(product.id, null)
              } else {
                const n = parseInt(val)
                if (!isNaN(n) && n >= 0) onSetPhysical(product.id, n)
              }
            }}
            placeholder="..."
            className="custom-input w-full rounded-lg py-1 px-2 text-sm font-bold font-mono text-pink-950"
            min="0"
          />
        </div>
      </div>
      {/* === Alasan selisih (required when mismatch) === */}
      {isMismatch && (
        <input
          type="text"
          value={reason}
          onChange={(e) => onSetReason(product.id, e.target.value)}
          placeholder="📝 Alasan selisih (wajib)..."
          className="custom-input w-full rounded-lg py-1.5 px-2 text-xs mt-2 border border-amber-300/60"
        />
      )}
    </div>
  )
}

export default function InputOpname({
  products,
  defaultDate,
}: {
  products: Product[]
  defaultDate: string
}) {
  const [date, setDate] = useState(defaultDate)
  const [opnameType, setOpnameType] = useState<'bulanan' | 'event'>('bulanan')
  const [physicalCounts, setPhysicalCounts] = useState<Record<string, number | null>>({})
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [search, setSearch] = useState('')
  const [systemStock, setSystemStock] = useState<Record<string, number>>({})
  const [loadingStock, setLoadingStock] = useState(true)
  const [stockError, setStockError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const router = useRouter()

  // Stok sistem dihitung PER TANGGAL OPNAME (= stok akhir hari sebelum tanggal itu)
  useEffect(() => {
    if (!date) return
    let cancelled = false
    setLoadingStock(true)
    setStockError(null)
    fetch(`/api/opname/system-stock?date=${date}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Gagal memuat stok sistem')
        return j
      })
      .then((j) => {
        if (cancelled) return
        setSystemStock(j.stock || {})
        // baseline berubah → hitungan fisik sebelumnya tidak valid lagi
        setPhysicalCounts({})
        setReasons({})
      })
      .catch((e) => {
        if (cancelled) return
        setSystemStock({})
        setStockError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoadingStock(false)
      })
    return () => {
      cancelled = true
    }
  }, [date])

  const sysOf = (productId: string) => systemStock[productId] ?? 0
  const ready = !loadingStock && !stockError

  // Filtered products based on search
  const filteredProducts = useMemo(() => {
    if (!search) return products
    return products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
  }, [products, search])

  // Stats
  const filledCount = Object.values(physicalCounts).filter((v) => v !== null).length
  const mismatchCount = products.filter((p) => {
    const phys = physicalCounts[p.id]
    return phys !== null && phys !== undefined && phys !== sysOf(p.id)
  }).length
  const matchCount = filledCount - mismatchCount

  // Count products with mismatch but no reason (for validation)
  const missingReasonCount = products.filter((p) => {
    const phys = physicalCounts[p.id]
    return phys !== null && phys !== undefined && phys !== sysOf(p.id) && !reasons[p.id]?.trim()
  }).length

  function setPhysical(productId: string, value: number | null) {
    setPhysicalCounts((prev) => ({ ...prev, [productId]: value }))
  }

  function setReason(productId: string, value: string) {
    setReasons((prev) => ({ ...prev, [productId]: value }))
  }

  function fillAllWithSystem() {
    const all: Record<string, number | null> = {}
    products.forEach((p) => { all[p.id] = Math.max(0, sysOf(p.id)) })
    setPhysicalCounts(all)
    setReasons({}) // clear all reasons since no mismatch
  }

  function clearAll() {
    setPhysicalCounts({})
    setReasons({})
  }

  async function handleSave() {
    if (!ready) {
      setError('Stok sistem belum termuat. Tunggu sebentar atau ganti tanggal lalu coba lagi.')
      return
    }
    if (filledCount === 0) {
      setError('Belum ada produk yang dihitung fisiknya')
      return
    }
    // === Validation: mismatch products MUST have reason ===
    if (missingReasonCount > 0) {
      setError(`Ada ${missingReasonCount} produk dengan selisih tapi belum diisi alasan. Wajib isi alasan dulu.`)
      return
    }
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const items = products
        .filter((p) => physicalCounts[p.id] !== null && physicalCounts[p.id] !== undefined)
        .map((p) => ({
          product_id: p.id,
          physical_count: physicalCounts[p.id] as number,
          reason: reasons[p.id]?.trim() || null,
        }))

      const response = await fetch('/api/opname', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opname_date: date,
          opname_type: opnameType,
          items,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal menyimpan opname')

      // Build success message based on API response
      const opnameCount = result.opname_count || filledCount
      const adjustmentCount = result.adjustment_count || 0
      let msg = `Opname tersimpan! ${opnameCount} produk dihitung`
      if (adjustmentCount > 0) {
        msg += `, ${adjustmentCount} adjustment dibuat`
      }
      if (result.warning) {
        msg += ` ⚠ ${result.warning}`
      }
      setSuccess(msg)

      // Wait 1.5s so user sees the success message, then redirect to history
      setTimeout(() => {
        router.push('/transaksi/opname?tab=history')
        router.refresh()
      }, 1500)
    } catch (err: any) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      {/* === Top: Date + Type === */}
      <div className="glass-card rounded-xl p-3 space-y-3">
        <div>
          <label className="block text-[10px] font-bold uppercase text-pink-900/70 mb-1">Tanggal Opname</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="custom-input w-full rounded-lg py-2 px-3 text-sm font-semibold"
          />
          <p className="text-[10px] text-pink-900/60 mt-1">
            {loadingStock
              ? '⏳ Memuat stok sistem...'
              : stockError
              ? `⚠ ${stockError}`
              : `Stok System = stok akhir hari (EOD) ${prevDay(date)}, belum termasuk transaksi tanggal ${date}.`}
          </p>
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-pink-900/70 mb-1">Tipe Opname</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setOpnameType('bulanan')}
              className={`py-2 rounded-lg text-[11px] font-bold uppercase transition ${
                opnameType === 'bulanan'
                  ? 'bg-gradient-to-r from-pink-400 to-rose-400 text-white'
                  : 'glass-mini text-pink-950/70'
              }`}
            >
              📅 Bulanan
            </button>
            <button
              onClick={() => setOpnameType('event')}
              className={`py-2 rounded-lg text-[11px] font-bold uppercase transition ${
                opnameType === 'event'
                  ? 'bg-gradient-to-r from-pink-400 to-rose-400 text-white'
                  : 'glass-mini text-pink-950/70'
              }`}
            >
              🎉 Event
            </button>
          </div>
        </div>
      </div>

      {/* === Progress + Actions === */}
      <div className="glass-mini rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase text-pink-900/60">Progress</p>
            <p className="text-sm font-bold text-pink-950">
              {filledCount}/{products.length} produk
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-bold uppercase text-pink-900/60">Status</p>
            <p className={`text-sm font-bold ${mismatchCount > 0 ? 'text-amber-600' : 'text-emerald-500'}`}>
              {mismatchCount > 0 ? `${mismatchCount} selisih` : filledCount > 0 ? '✓ Semua match' : 'Belum mulai'}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={fillAllWithSystem}
            disabled={!ready}
            className="py-2 rounded-lg text-[10px] font-bold bg-white/60 text-pink-950 border border-pink-200/60 disabled:opacity-40"
          >
            ⚡ Isi Semua = System
          </button>
          <button
            onClick={clearAll}
            disabled={filledCount === 0}
            className="py-2 rounded-lg text-[10px] font-bold bg-white/60 text-pink-950 border border-pink-200/60 disabled:opacity-40"
          >
            🗑 Reset Semua
          </button>
        </div>
      </div>

      {/* === Search === */}
      <div className="glass-card rounded-xl p-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 Cari produk..."
          className="custom-input w-full rounded-lg py-2 px-3 text-sm"
        />
      </div>

      {/* === Product list === */}
      {filteredProducts.length === 0 ? (
        <div className="glass-card rounded-2xl p-6 text-center">
          <p className="text-xs text-pink-900/50">Produk tidak ditemukan</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredProducts.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              system={sysOf(product.id)}
              physical={physicalCounts[product.id] ?? null}
              reason={reasons[product.id] ?? ''}
              onSetPhysical={setPhysical}
              onSetReason={setReason}
            />
          ))}
        </div>
      )}

      {/* === Error banner === */}
      {error && (
        <div className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl py-2 px-3">
          ❌ {error}
        </div>
      )}

      {/* === Success banner === */}
      {success && (
        <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl py-2.5 px-3 animate-pulse">
          ✅ {success}
          <p className="text-[10px] font-normal text-emerald-600 mt-0.5">Mengalihkan ke History...</p>
        </div>
      )}

      {/* === Sticky Simpan button === */}
      <div className="h-24" aria-hidden />

      <div className="fixed bottom-24 left-0 right-0 z-30 px-4 pb-2 pointer-events-none">
        <div className="max-w-md mx-auto pointer-events-auto">
          <div className="glass-card rounded-2xl p-3 shadow-2xl shadow-pink-500/20 backdrop-blur-xl">
            <div className="flex items-center justify-between mb-2">
              <div>
                <p className="text-[10px] font-bold uppercase text-pink-900/70">Progress</p>
                <p className="text-xs font-bold text-pink-950">
                  {filledCount}/{products.length} diisi · {mismatchCount} selisih
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase text-pink-900/70">Status</p>
                <p className={`text-xs font-bold ${mismatchCount > 0 ? (missingReasonCount > 0 ? 'text-rose-500' : 'text-amber-500') : 'text-emerald-400'}`}>
                  {mismatchCount > 0
                    ? missingReasonCount > 0
                      ? `⚠ ${missingReasonCount} butuh alasan`
                      : '⚠ Ada Selisih'
                    : filledCount > 0 ? '✓ Match' : 'Kosong'}
                </p>
              </div>
            </div>
            <button
              onClick={handleSave}
              disabled={!ready || filledCount === 0 || saving || !!success}
              className="w-full bg-gradient-to-r from-pink-400 to-rose-400 hover:from-pink-500 hover:to-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-xl text-sm transition shadow-lg shadow-pink-500/30"
            >
              {saving
                ? '⏳ Menyimpan...'
                : success
                ? '✅ Tersimpan!'
                : `💾 Simpan Opname (${filledCount} produk)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
