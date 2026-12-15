import { NextRequest, NextResponse } from 'next/server'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'

const SPREADSHEET_ID = '1PHX1EfY-Gs3Te7E9IPK79mwC9QQ2Rn3aRm0AFmylaeo'
const SHEETS: Record<string, string> = {
  sell_in: 'INPUT SELL IN',
  sell_out: 'INPUT SELL OUT',
}

function validBridgeToken(supplied: string, expected: string) {
  const a = Buffer.from(supplied)
  const b = Buffer.from(expected)
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b)
}

function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await request.json()
    const action = String(body.action || '')
    const importType = String(body.import_type || '')
    if (!['sell_in', 'sell_out'].includes(importType)) {
      return NextResponse.json({ error: 'Tipe import tidak valid' }, { status: 400 })
    }

    if (action === 'preview') {
      const transactionDate = String(body.transaction_date || '').trim()
      if (!isValidIsoDate(transactionDate)) {
        return NextResponse.json({ error: 'Tanggal transaksi tidak valid. Pastikan tanggal dipilih dengan format YYYY-MM-DD.' }, { status: 400 })
      }

      const bridgeUrl = process.env.NPURE_SHEET_BRIDGE_URL
      const bridgeToken = process.env.NPURE_SHEET_BRIDGE_TOKEN
      if (!bridgeUrl || !bridgeToken) {
        return NextResponse.json({ error: 'Koneksi Google Sheet belum dikonfigurasi. Hubungi administrator.' }, { status: 503 })
      }

      const bridgeResponse = await fetch(bridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'read', import_type: importType, transaction_date: transactionDate, token: bridgeToken }),
        cache: 'no-store',
      })
      const bridgeData = await bridgeResponse.json().catch(() => null)
      if (!bridgeResponse.ok || !bridgeData?.success) {
        throw new Error(bridgeData?.error || 'Gagal membaca Google Sheet')
      }

      const items = bridgeData.items
      if (!Array.isArray(items) || items.length === 0) {
        return NextResponse.json({ error: `Tidak ada data untuk tanggal ${transactionDate} di tab ${SHEETS[importType]}.` }, { status: 404 })
      }
      if (items.length > 1000) {
        return NextResponse.json({ error: 'Jumlah baris melebihi batas import (1.000).' }, { status: 400 })
      }

      const sourceHash = createHash('sha256').update(JSON.stringify(items)).digest('hex')
      const { data, error } = await supabase.rpc('preview_sheet_import', {
        p_spreadsheet_id: SPREADSHEET_ID,
        p_source_sheet: SHEETS[importType],
        p_import_type: importType,
        p_transaction_date: transactionDate,
        p_source_hash: sourceHash,
        p_items: items,
      })
      if (error) throw error
      return NextResponse.json({ success: true, result: data, source_sheet: SHEETS[importType], transaction_date: transactionDate })
    }

    if (action === 'commit') {
      const batchId = String(body.batch_id || '')
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(batchId)) {
        return NextResponse.json({ error: 'Batch ID tidak valid' }, { status: 400 })
      }
      const { data, error } = await supabase.rpc('commit_sheet_import', { p_batch_id: batchId })
      if (error) throw error
      return NextResponse.json({ success: true, result: data })
    }

    return NextResponse.json({ error: 'Action tidak dikenal' }, { status: 400 })
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Import gagal'
    console.error('[sheet-import] failed', error)
    return NextResponse.json({ error: detail }, { status: 400 })
  }
}
