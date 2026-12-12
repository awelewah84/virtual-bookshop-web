import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useToast } from '../hooks/useToast'
import { exportSalesArchiveCsv, listSalesArchives } from '../lib/api'
import { formatCurrency } from '../lib/currency'

export function SalesArchivesPanel() {
  const toast = useToast()
  const archivesQuery = useQuery({ queryKey: ['sales-archives'], queryFn: listSalesArchives })
  const [downloadingId, setDownloadingId] = useState('')
  const archives = archivesQuery.data ?? []

  async function download(archiveId: string): Promise<void> {
    try {
      setDownloadingId(archiveId)
      const { blob, filename } = await exportSalesArchiveCsv(archiveId)
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Download failed')
    } finally {
      setDownloadingId('')
    }
  }

  return (
    <>
      <p className="panel-note">
        Each time the previous report is cleared, a dated copy is kept here. The CSV holds the orders, payments and stock
        figures as they stood.
      </p>

      {archivesQuery.isError && <div className="error-banner">{archivesQuery.error.message}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Archive</th>
              <th>Saved</th>
              <th>Orders</th>
              <th>Books sold</th>
              <th>Gross sales</th>
              <th>Net cash</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {archives.length === 0 && !archivesQuery.isFetching && (
              <tr>
                <td colSpan={7}>No archives yet.</td>
              </tr>
            )}

            {archives.map((archive) => {
              const id = String(archive.id ?? '')
              const savedAt = archive.archivedAt
                ? new Date(archive.archivedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
                : '-'

              return (
                <tr key={id}>
                  <td>
                    <strong>{String(archive.label ?? '-')}</strong>
                    <small>by {String(archive.archivedBy ?? '-')}</small>
                  </td>
                  <td>{savedAt}</td>
                  <td>
                    {archive.paidOrdersCount ?? 0} paid
                    <small>{archive.ordersCount ?? 0} in total</small>
                  </td>
                  <td>{archive.itemsCount ?? 0}</td>
                  <td>{formatCurrency(archive.grossSales ?? 0)}</td>
                  <td>{formatCurrency(archive.netCash ?? 0)}</td>
                  <td>
                    <button type="button" className="ghost" onClick={() => download(id)} disabled={downloadingId === id}>
                      {downloadingId === id ? 'Preparing...' : 'Download CSV'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
