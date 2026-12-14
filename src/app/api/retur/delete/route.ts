import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// ============================================================
// POST /api/retur/delete
// Body: { ids: [UUID, ...] }
// Hard-deletes retur transactions. Reverts stock (stock INCREASES).
// RLS policy: stock_tx_delete_all_types must include 'retur' (via migration).
// ============================================================

export async function POST(request: NextRequest) {
  try {
       const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { ids } = body

    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json(
        { error: 'ids[] wajib diisi (array UUID stock_transactions)' },
        { status: 400 }
      )
    }

    const { error: deleteError } = await supabase
      .from('stock_transactions')
      .delete()
      .in('id', ids)
      .eq('type', 'retur')

    if (deleteError) {
      console.error('Error deleting retur transactions:', deleteError)
      return NextResponse.json(
        { error: `Gagal hapus retur: ${deleteError.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      deleted_count: ids.length,
      message: `Berhasil hapus ${ids.length} record retur. Stock telah revert (bertambah).`,
    })
  } catch (err: any) {
    console.error('Retur delete API error:', err)
    return NextResponse.json(
      { error: err.message || 'Internal server error' },
      { status: 500 }
    )
  }
}
