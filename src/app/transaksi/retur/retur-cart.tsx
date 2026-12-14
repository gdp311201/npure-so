'use client'

import { useState, useRef } from 'react'
import { formatRupiah } from '@/lib/utils/format'

interface Product {
  id: string
  name: string
  current_price: number | bigint
  current_stock: number
}

interface CartItem {
  product_id: string
  name: string
  price: number
  qty: number
  current_stock: number
}

// CartItemRow — local state for qty input (prevents keyboard closing)
function CartItemRow({ item, onUpdateQty, onSetQty, onRemove }: {
  item: CartItem
  onUpdateQty: (id: string, delta: number) => void
  onSetQty: (id: string, qty: number) => void
  onRemove: (id: string) => void
}) {
  const [inputValue, setInputValue] = useState(String(item.qty))
  const prevQtyRef = useRef(item.qty)

  if (prevQtyRef.current !== item.qty) {
    prevQtyRef.current = item.qty
    setInputValue(String(item.qty))
  }

  const overStock = item.qty > item.current_stock

  return (
    <div className={`glass-card rounded-xl p-3 ${overStock ? 'border-rose-300/70' : ''}`}>
      <div className="flex items-start justify-between mb-2">
        <p className="text-xs font-bold text-pink-950 flex-1 pr-2">{item.name}</p>
        <button onClick={() => onRemove(item.product_id)} className="text-rose-500 text-sm hover:text-rose-700">🗑</button>
      </div>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button onClick={() => onUpdateQty(item.product_id, -1)} className="w-6 h-6 rounded-lg bg-white/60 text-pink-950 font-bold text-sm flex items-center justify-center hover:bg-white">−</button>
          <input
            type="number"
            inputMode="numeric"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value)
              const val = parseInt(e.target.value)
              if (!isNaN(val) && val > 0) onSetQty(item.product_id, val)
            }}
            className="w-14 text-center text-sm font-bold text-pink-950 bg-white/60 rounded-lg py-0.5 border border-pink-200/60"
            min="1"
          />
          <button onClick={() => onUpdateQty(item.product_id, 1)} className="w-6 h-6 rounded-lg bg-white/60 text-pink-950 font-bold text-sm flex items-center justify-center hover:bg-white">+</button>
        </div>
        <div className="text-right">
          <p className="text-[10px] text-pink-700/60">Stok: {item.current_stock} · {formatRupiah(item.price)}</p>
          <p className={`text-sm font-bold ${overStock ? 'text-rose-600' : 'text-pink-950'}`}>−{formatRupiah(item.price * item.qty)}</p>
        </div>
      </div>
      {overStock && (
        <p className="text-[10px] font-bold text-rose-600 mt-1.5">⚠️ Qty melebihi stok saat ini ({item.current_stock}) — stok akan jadi negatif</p>
      )}
    </div>
  )
}

export default function ReturCart({
  products,
  defaultDate,
}: {
  products: Product[]
  defaultDate: string
}) {
  const [date, setDate] = useState(defaultDate)
  const [cart, setCart] = useState<CartItem[]>([])
  const [note, setNote] = useState('')
  const [showPicker, setShowPicker] = useState(false)
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase())
  )

  function addToCart(product: Product) {
    setSuccess(null)
    const price = Number(product.current_price)
    const stock = Number(product.current_stock)
    setCart((prev) => {
      const existing = prev.find((item) => item.product_id === product.id)
      if (existing) {
        return prev.map((item) =>
          item.product_id === product.id ? { ...item, qty: item.qty + 1 } : item
        )
      }
      return [...prev, { product_id: product.id, name: product.name, price, qty: 1, current_stock: stock }]
    })
  }

  function updateQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => (item.product_id === productId ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    )
  }

  function setQtyDirect(productId: string, qty: number) {
    if (isNaN(qty) || qty <= 0) return
    setCart((prev) => prev.map((item) => (item.product_id === productId ? { ...item, qty } : item)))
  }

  function removeItem(productId: string) {
    setCart((prev) => prev.filter((item) => item.product_id !== productId))
  }

  function closePicker() { setShowPicker(false); setSearch('') }

  const totalQty = cart.reduce((sum, item) => sum + item.qty, 0)
  const totalValue = cart.reduce((sum, item) => sum + item.price * item.qty, 0)
  const overStockCount = cart.filter((item) => item.qty > item.current_stock).length

  async function handleSave() {
    if (cart.length === 0) { setError('Keranjang masih kosong'); return }
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const savedItems = cart.length
      const savedQty = totalQty

      // === Build CLEAN payload: explicit integers, strip current_stock ===
      // (prevents any BigInt/serialization leak; guarantees qty is a positive int)
      const payload = {
        transaction_date: date,
        items: cart.map((item) => ({
          product_id: String(item.product_id),
          name: String(item.name),
          price: Number(item.price) || 0,
          qty: Math.max(1, parseInt(String(item.qty), 10) || 1),
        })),
        note: note ? String(note) : null,
      }

      console.log('[retur-cart] sending payload:', JSON.stringify(payload))

      const response = await fetch('/api/retur', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Gagal menyimpan')

      setCart([])
      setNote('')
      setSuccess(`Retur tersimpan! ${savedItems} item · ${savedQty} pcs`)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="glass-mini rounded-xl p-3">
        <label className="block text-[10px] font-bold uppercase text-pink-900/70 mb-1">Tanggal Retur</label>
        <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setSuccess(null) }} className="custom-input w-full rounded-lg py-2 px-3 text-sm font-semibold" />
      </div>

      {success && (
        <div className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl py-2.5 px-3">
          ✅ {success}
          <p className="text-[10px] font-normal text-amber-600 mt-0.5">Keranjang dikosongkan. Tambah produk untuk input retur baru.</p>
        </div>
      )}

      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-bold text-pink-950 flex items-center gap-1">📤 Keranjang Retur</h2>
        <span className="text-[10px] text-pink-700/60 font-semibold">{cart.length} item{cart.length !== 1 ? 's' : ''} · {totalQty} pcs</span>
      </div>

      {products.length === 0 && (
        <div className="glass-card rounded-2xl p-4 text-center">
          <p className="text-xs text-rose-700 font-bold">⚠️ Tidak ada produk tersedia</p>
        </div>
      )}

      {cart.length === 0 && !showPicker ? (
        <div className="glass-card rounded-2xl p-6 text-center">
          <div className="text-3xl mb-2 opacity-50">📤</div>
          <p className="text-xs font-bold text-pink-900/70">Keranjang kosong</p>
          <p className="text-[10px] text-pink-900/50 mt-1">Klik "Tambah Produk" untuk mulai</p>
        </div>
      ) : cart.length > 0 ? (
        <div className="space-y-2">
          {cart.map((item) => (
            <CartItemRow
              key={item.product_id}
              item={item}
              onUpdateQty={updateQty}
              onSetQty={setQtyDirect}
              onRemove={removeItem}
            />
          ))}
        </div>
      ) : null}

      {products.length > 0 && (
        <button
          onClick={() => showPicker ? closePicker() : setShowPicker(true)}
          className={`w-full rounded-xl py-2.5 px-4 text-sm font-bold transition ${showPicker ? 'bg-white/60 text-pink-950 border border-pink-200/60' : 'glass-mini text-pink-950 border border-pink-200/60 hover:bg-white/60'}`}
        >
          {showPicker ? '✕ Tutup Pencarian' : '+ Tambah Produk'}
        </button>
      )}

      {showPicker && (
        <div className="space-y-2">
          <div className="glass-card rounded-xl p-3">
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="🔍 Cari produk..." autoFocus className="custom-input w-full rounded-xl py-2 px-3 text-sm" />
          </div>
          <div className="max-h-[35vh] overflow-y-auto space-y-1">
            {filteredProducts.length === 0 ? (
              <p className="text-xs text-pink-900/50 text-center py-4">Produk tidak ditemukan</p>
            ) : (
              filteredProducts.map((product) => (
                <button key={product.id} onClick={() => { addToCart(product); closePicker() }} className="w-full glass-mini rounded-xl p-3 flex items-center justify-between hover:bg-white/60 transition text-left">
                  <div className="flex-1 min-w-0 pr-2">
                    <p className="text-xs font-bold text-pink-950 truncate">{product.name}</p>
                    <p className="text-[10px] text-pink-700/60">{formatRupiah(Number(product.current_price))} · Stock: {product.current_stock}</p>
                  </div>
                  <div className="text-pink-400 font-bold text-lg">+</div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {cart.length > 0 && !showPicker && (
        <div className="glass-mini rounded-xl p-3">
          <label className="block text-[10px] font-bold uppercase text-pink-900/70 mb-1">Alasan Retur (opsional)</label>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: Retur ke supplier NPURE / expired / rusak" className="custom-input w-full rounded-lg py-2 px-3 text-sm" />
        </div>
      )}

      {cart.length > 0 && !showPicker && (
        <div className="glass-card rounded-2xl p-4 space-y-1.5">
          <div className="flex justify-between text-xs text-pink-800/70"><span>Total Qty</span><span className="font-mono font-semibold">{totalQty} pcs</span></div>
          <div className="flex justify-between text-xs text-pink-800/70"><span>Total Nilai (HET)</span><span className="font-mono font-semibold">{formatRupiah(totalValue)}</span></div>
          {overStockCount > 0 && (
            <p className="text-[10px] font-bold text-rose-600 pt-1">⚠️ {overStockCount} item qty melebihi stok — stok akan jadi negatif</p>
          )}
          <div className="border-t border-pink-200/50 pt-1.5 flex justify-between items-center"><span className="text-sm font-bold text-pink-950">TOTAL RETUR</span><span className="text-lg font-black text-amber-600 font-mono">{totalQty} pcs</span></div>
        </div>
      )}

      {error && <div className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl py-2 px-3">❌ {error}</div>}

      {!showPicker && (
        <button onClick={handleSave} disabled={cart.length === 0 || saving} className="w-full bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-xl text-sm transition shadow-sm">
          {saving ? '⏳ Menyimpan...' : `💾 Simpan Retur (${totalQty} pcs)`}
        </button>
      )}
    </div>
  )
}
