'use client'

export default function PrintTransactionsButton({ disabled }: { disabled: boolean }) {
  async function printTransactions() {
    await document.querySelector<HTMLImageElement>('.department-print-header img')?.decode().catch(() => {})
    window.print()
  }

  return (
    <button type="button" disabled={disabled} onClick={printTransactions} className="rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
      Print transactions
    </button>
  )
}
