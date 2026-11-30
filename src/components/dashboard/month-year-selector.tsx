'use client'

import { useRouter } from 'next/navigation'

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

export default function MonthYearSelector({
  currentYear,
  selectedMonth,
  selectedYear,
}: {
  currentYear: number
  selectedMonth: number
  selectedYear: number
}) {
  const router = useRouter()

  // 3 years dynamic: currentYear-2, currentYear-1, currentYear
  // When current year advances (e.g. 2027), dropdown shows 2025, 2026, 2027
  const years = [currentYear - 2, currentYear - 1, currentYear]

  function handleChange(type: 'month' | 'year', value: string) {
    const newMonth = type === 'month' ? value : String(selectedMonth)
    const newYear = type === 'year' ? value : String(selectedYear)
    router.push(`/dashboard?month=${newMonth}&year=${newYear}`)
  }

  return (
    <div className="flex gap-2 justify-center">
      <select
        value={String(selectedMonth)}
        onChange={(e) => handleChange('month', e.target.value)}
        className="custom-input rounded-xl py-1.5 px-3 text-xs font-bold text-pink-950 cursor-pointer"
        aria-label="Pilih bulan"
      >
        {MONTHS.map((m, i) => (
          <option key={i} value={String(i + 1)}>{m}</option>
        ))}
      </select>
      <select
        value={String(selectedYear)}
        onChange={(e) => handleChange('year', e.target.value)}
        className="custom-input rounded-xl py-1.5 px-3 text-xs font-bold text-pink-950 cursor-pointer"
        aria-label="Pilih tahun"
      >
        {years.map((y) => (
          <option key={y} value={String(y)}>{y}</option>
        ))}
      </select>
    </div>
  )
}
