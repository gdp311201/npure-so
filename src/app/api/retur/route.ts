import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

// ============================================================
// POST /api/retur
// Body: { transaction_date, items: [{ product_id, qty, price }], note? }
// Inserts stock_transactions with type='retur'.
// Stock impact: retur REDUCES stock (calc applies -qty).
// Requires SQL migration: type 'retur' added to CHECK constraint.
// ============================================================

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { transaction_date, items, note } = body

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Cart kosong' }, { status: 400 })
    }

    if (!transaction_date) {
      return NextResponse.json({ error: 'Tanggal retur wajib diisi' }, { status: 400 })
    }

    // === DEBUG: log raw payload to Vercel runtime logs ===
    console.log('[api/retur] raw items:', JSON.stringify(items))

    // === Build + validate each item ===
    const stockTxData = items.map((item: any, idx: number) => {
      const rawQty = item?.qty
      const qty = parseInt(String(rawQty ?? ''), 10)
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error(
          `Qty tidak valid untuk item #${idx + 1} (${item?.name || item?.product_id}): diterima "${rawQty}" (type: ${typeof rawQty}). Qty harus angka > 0.`
        )
      }
      const unitPrice = item?.price != null ? Number(item.price) : null
      return {
        product_id: item.product_id,
        type: 'retur' as const,
        qty,
        transaction_date,
        unit_price: unitPrice,
        note: note || null,
        created_by: user.id,
      }
    })

    console.log('[api/retur] built insert:', JSON.stringify(stockTxData))

    const { data: inserted, error: txError } = await supabase
      .from('stock_transactions')
      .insert(stockTxData)
      .select('id')

    if (txError) {
      console.error('[api/retur] insert error:', txError.message)
      return NextResponse.json({ error: txError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, count: inserted?.length || 0 })
  } catch (err: any) {
    console.error('[api/retur] caught error:', err.message)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
