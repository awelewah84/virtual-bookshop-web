import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useToast } from '../hooks/useToast'
import { exportStockReconciliationCsv, getStockReconciliationReport, type StockReconciliationRow } from '../lib/api'

type Show = 'differences' | 'never' | 'all'

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '-'
    : date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function badgeClass(row: StockReconciliationRow): string {
  if (row.neverArrived) return 'result-badge never'
  if (row.difference > 0) return 'result-badge over'
  return 'result-badge'
}

/** Reports > Stock check: what the stock check corrected, and which books never arrived. */
export function StockCheckReportPanel() {
  const toast = useToast()
  const [show, setShow] = useState<Show>('differences')
  const [isExporting, setIsExporting] = useState(false)
  const query = useQuery({ queryKey: ['stock-reconciliation'], queryFn: getStockReconciliationReport })
  const report = query.data
  const rows = report?.rows ?? []
  const differences = rows.filter((row) => row.neverArrived || row.difference !== 0)
  const never = rows.filter((row) => row.neverArrived)
  const visible = show === 'never' ? never : show === 'differences' ? differences : rows

  async function handleExport(): Promise<void> {
    try {
      setIsExporting(true)
      const blob = await exportStockReconciliationCsv()
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'stock-reconciliation.csv'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      toast.success('Stock check CSV downloaded.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Export failed')
    } finally {
      setIsExporting(false)
    }
  }

  const chips: { key: Show; label: string; count: number }[] = [
    { key: 'differences', label: 'With a difference', count: differences.length },
    { key: 'never', label: 'Never arrived', count: never.length },
    { key: 'all', label: 'All checks', count: rows.length },
  ]

  return (
    <>
      <p className="panel-note">
        Each stock correction from Stock &gt; Stock check: what the system showed, what it was corrected to, and books that
        never arrived. "On orders" counts copies of that book on open or paid orders at the time, which may need following up.
      </p>

      <div className="reconciliation-actions">
        <button type="button" onClick={handleExport} disabled={isExporting || rows.length === 0}>
          {isExporting ? 'Exporting...' : 'Export CSV'}
        </button>
      </div>

      {query.isError && <div className="error-banner">{query.error.message}</div>}

      <div className="report-stat-grid">
        <article className="report-stat-card tone-warn">
          <span className="report-stat-label">Never arrived</span>
          <strong>{report?.totals.neverArrived ?? 0}</strong>
        </article>
        <article className="report-stat-card">
          <span className="report-stat-label">Short / over</span>
          <strong>
            {report?.totals.short ?? 0} / {report?.totals.over ?? 0}
          </strong>
        </article>
        <article className="report-stat-card">
          <span className="report-stat-label">Copies removed</span>
          <strong>{report?.totals.copiesRemoved ?? 0}</strong>
        </article>
        <article className="report-stat-card tone-info">
          <span className="report-stat-label">Never arrived, on orders</span>
          <strong>{report?.totals.copiesOnOrdersNeverArrived ?? 0}</strong>
        </article>
      </div>

      <div className="filter-chips" role="group" aria-label="Show stock checks">
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            className={`filter-chip ${show === chip.key ? 'active' : ''}`}
            aria-pressed={show === chip.key}
            onClick={() => setShow(chip.key)}
          >
            {chip.label} <span className="chip-count">{chip.count}</span>
          </button>
        ))}
      </div>

      <div className="table-wrap">
        <table className="stock-check-report">
          <thead>
            <tr>
              <th>Book</th>
              <th>Result</th>
              <th className="num">In system</th>
              <th className="num">Corrected to</th>
              <th className="num">Difference</th>
              <th className="num">On orders</th>
              <th>Checked</th>
            </tr>
          </thead>
          <tbody>
            {query.isLoading && (
              <tr>
                <td colSpan={7}>Loading...</td>
              </tr>
            )}
            {query.isSuccess && visible.length === 0 && (
              <tr>
                <td colSpan={7}>
                  {rows.length === 0 ? 'No stock check corrections recorded yet.' : 'Nothing here.'}
                </td>
              </tr>
            )}
            {visible.map((row) => (
              <tr key={row.id}>
                <td>
                  <strong>{row.title}</strong>
                  {row.author && <small>{row.author}</small>}
                </td>
                <td>
                  <span className={badgeClass(row)}>{row.result}</span>
                </td>
                <td className="num">{row.systemStock}</td>
                <td className="num">{row.correctStock}</td>
                <td className={`num ${row.difference < 0 ? 'diff-down' : row.difference > 0 ? 'diff-up' : ''}`}>
                  {row.difference > 0 ? '+' : ''}
                  {row.difference}
                </td>
                <td className="num">{row.copiesOnOrders}</td>
                <td>
                  {formatDate(row.createdAt)}
                  {row.reconciledBy && <small>{row.reconciledBy}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
