import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { timingSafeEqual } from 'node:crypto'

export const runtime = 'nodejs'

const ACTORS: Record<string, string> = {
  'growspheredigpro@gmail.com': '4b948f44-b9c8-4a5a-abca-f85394ef6cee',
  'elsakristya19@gmail.com': '8895c92e-e37c-4180-885b-29cb5f379f74',
}

function authorized(request: NextRequest) {
  const expected = process.env.NPURE_SHEET_IMPORT_TOKEN || ''
  const supplied = request.headers.get('x-npure-import-token') || ''
  if (!expected || !supplied) return false
  const a = Buffer.from(expected)
  const b = Buffer.from(supplied)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized integration' }, { status: 401 })
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    return NextResponse.json({ error: 'Server integration is not configured' }, { status: 500 })
  }

  try {
    const body = await request.json()
    const actorEmail = String(body.actor_email || '').trim().toLowerCase()
    const actorId = ACTORS[actorEmail]
    if (!actorId) {
      return NextResponse.json({ error: 'Akun tidak diizinkan untuk import' }, { status: 403 })
    }

    const supabase = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const { data: actor, error: actorError } = await supabase
      .from('profiles')
      .select('id,email,role')
      .eq('id', actorId)
      .eq('email', actorEmail)
      .eq('role', 'admin')
      .maybeSingle()

    if (actorError || !actor) {
      return NextResponse.json({ error: 'Akun tidak lagi memiliki akses import' }, { status: 403 })
    }

    if (body.action === 'preview') {
      const { spreadsheet_id, source_sheet, import_type, transaction_date, source_hash, items } = body
      const allowedSheets: Record<string, string> = {
        sell_in: 'INPUT SELL IN',
        sell_out: 'INPUT SELL OUT',
      }
      if (allowedSheets[import_type] !== source_sheet) {
        return NextResponse.json({ error: 'Source sheet dan tipe import tidak cocok' }, { status: 400 })
      }
      if (spreadsheet_id !== '1PHX1EfY-Gs3Te7E9IPK79mwC9QQ2Rn3aRm0AFmylaeo') {
        return NextResponse.json({ error: 'Spreadsheet tidak dikenal' }, { status: 400 })
      }
      const { data, error } = await supabase.rpc('preview_sheet_import_gas', {
        p_actor_id: actorId,
        p_spreadsheet_id: spreadsheet_id,
        p_source_sheet: source_sheet,
        p_import_type: import_type,
        p_transaction_date: transaction_date,
        p_source_hash: source_hash,
        p_items: items,
      })
      if (error) throw error
      return NextResponse.json({ success: true, actor_email: actorEmail, result: data })
    }

    if (body.action === 'commit') {
      const batchId = String(body.batch_id || '')
      const { data, error } = await supabase.rpc('commit_sheet_import_gas', {
        p_actor_id: actorId,
        p_batch_id: batchId,
      })
      if (error) throw error
      return NextResponse.json({ success: true, actor_email: actorEmail, result: data })
    }

    return NextResponse.json({ error: 'Action tidak dikenal' }, { status: 400 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Import gagal'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
