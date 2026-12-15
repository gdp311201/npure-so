import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

// POST /api/opname
// Body: { opname_date, opname_type, items: [{ product_id, physical_count, reason? }] }
// system_count & difference dihitung di DATABASE (per tanggal opname), bukan dari klien.
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { opname_date, opname_type, items } = body

    if (!opname_date || !/^\d{4}-\d{2}-\d{2}$/.test(opname_date)) {
      return NextResponse.json({ error: 'Tanggal opname tidak valid' }, { status: 400 })
    }
    if (opname_type !== 'bulanan' && opname_type !== 'event') {
      return NextResponse.json({ error: 'Tipe opname tidak valid' }, { status: 400 })
    }
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Tidak ada produk dihitung' }, { status: 400 })
    }

    const payload = items.map((item: any) => ({
      product_id: item.product_id,
      physical_count: Number(item.physical_count),
      reason: item.reason ? String(item.reason) : null,
    }))

    if (payload.some((p) => !Number.isInteger(p.physical_count) || p.physical_count < 0)) {
      return NextResponse.json(
        { error: 'Jumlah fisik harus bilangan bulat >= 0' },
        { status: 400 }
      )
    }

    const { data, error } = await supabase.rpc('save_opname', {
      p_date: opname_date,
      p_type: opname_type,
      p_items: payload,
    })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({
      success: true,
      opname_count: data?.opname_count ?? payload.length,
      adjustment_count: data?.adjustment_count ?? 0,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
