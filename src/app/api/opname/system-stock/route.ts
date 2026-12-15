import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// GET /api/opname/system-stock?date=YYYY-MM-DD
// Mengembalikan stok sistem semua produk aktif per AWAL hari `date` (= EOD date-1).
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const date = request.nextUrl.searchParams.get('date')
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: 'Parameter date (YYYY-MM-DD) wajib diisi' }, { status: 400 })
    }

    const { data, error } = await supabase.rpc('get_stock_before_date', { p_date: date })
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const stock: Record<string, number> = {}
    for (const row of (data || []) as { product_id: string; system_stock: number }[]) {
      stock[row.product_id] = row.system_stock
    }
    return NextResponse.json({ date, stock })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
