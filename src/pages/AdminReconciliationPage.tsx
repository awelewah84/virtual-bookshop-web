import { Fragment, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  exportSalesSummaryCsv,
  exportStockSalesOverviewCsv,
  getCashSummary,
  getSalesSummary,
  getStockSalesOverview,
  listStaffUsers,
} from '../lib/api'
import { ClearReportDialog } from '../components/ClearReportDialog'
import { SalesArchivesPanel } from '../components/SalesArchivesPanel'
import { StockCheckReportPanel } from '../components/StockCheckReportPanel'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { formatCurrency } from '../lib/currency'
import type { Reservation, SalesSummaryByStaffRow, SalesSummaryRow } from '../types/api'

type ReportTab = 'sales' | 'stock-overview' | 'stock-check' | 'archives'

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function isoDateFromOffset(daysOffset: number): string {
  const date = new Date()
  date.setDate(date.getDate() + daysOffset)
  return date.toISOString().slice(0, 10)
}

function monthStartIsoDate(): string {
  const date = new Date()
  date.setDate(1)
  return date.toISOString().slice(0, 10)
}

function toSafeNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  return 0
}

function mergeReservations(existing: Reservation[] | undefined, incoming: Reservation[] | undefined): Reservation[] {
  const byReservationNo = new Map<string, Reservation>()

  for (const reservation of existing ?? []) {
    const reservationNo = String(reservation.reservationNo ?? '').trim()
    if (!reservationNo) {
      continue
    }

    byReservationNo.set(reservationNo, reservation)
  }

  for (const reservation of incoming ?? []) {
    const reservationNo = String(reservation.reservationNo ?? '').trim()
    if (!reservationNo) {
      continue
    }

    byReservationNo.set(reservationNo, reservation)
  }

  return [...byReservationNo.values()].sort((left, right) =>
    String(left.reservationNo ?? '').localeCompare(String(right.reservationNo ?? '')),
  )
}

function formatDateTime(value: string | undefined): string {
  if (!value) {
    return '-'
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function mergeSalesSummaryRows(
  groupedRows: SalesSummaryRow[][],
  from: string | undefined,
  to: string | undefined,
  selectedStaffIds: string[],
): SalesSummaryRow[] {
  let totalOrders = 0
  let totalItems = 0
  let totalGross = 0
  const byDay = new Map<
    string,
    {
      ordersCount: number
      itemsCount: number
      grossSales: number
      reservationNos: Set<string>
      reservations: Reservation[]
      byStaff: Map<string, SalesSummaryByStaffRow>
    }
  >()

  for (const rows of groupedRows) {
    for (const row of rows) {
      const section = String(row.section ?? '').toUpperCase()

      if (section === 'TOTAL') {
        totalOrders += toSafeNumber(row.ordersCount)
        totalItems += toSafeNumber(row.itemsCount)
        totalGross += toSafeNumber(row.grossSales)
        continue
      }

      if (section !== 'DAY') {
        continue
      }

      const date = String(row.date ?? '')
      if (!date) {
        continue
      }

      const current = byDay.get(date) ?? {
        ordersCount: 0,
        itemsCount: 0,
        grossSales: 0,
        reservationNos: new Set<string>(),
        reservations: [],
        byStaff: new Map<string, SalesSummaryByStaffRow>(),
      }
      current.ordersCount += toSafeNumber(row.ordersCount)
      current.itemsCount += toSafeNumber(row.itemsCount)
      current.grossSales += toSafeNumber(row.grossSales)

      for (const reservationNo of Array.isArray(row.reservationNos) ? row.reservationNos : []) {
        current.reservationNos.add(String(reservationNo))
      }

      current.reservations = mergeReservations(current.reservations, Array.isArray(row.reservations) ? row.reservations : [])

      const byStaffRows = Array.isArray(row.byStaff) ? row.byStaff : []
      for (const byStaffRow of byStaffRows) {
        const staffId = String(byStaffRow.staffId ?? '').trim()
        if (!staffId) {
          continue
        }

        const existing = current.byStaff.get(staffId)
        const mergedReservationNos = new Set<string>(
          (existing?.reservationNos ?? []).map((value) => String(value)),
        )

        for (const reservationNo of Array.isArray(byStaffRow.reservationNos) ? byStaffRow.reservationNos : []) {
          mergedReservationNos.add(String(reservationNo))
        }

        current.byStaff.set(staffId, {
          staffId,
          displayName: byStaffRow.displayName,
          firstName: byStaffRow.firstName,
          lastName: byStaffRow.lastName,
          ordersCount: toSafeNumber(existing?.ordersCount) + toSafeNumber(byStaffRow.ordersCount),
          itemsCount: toSafeNumber(existing?.itemsCount) + toSafeNumber(byStaffRow.itemsCount),
          grossSales: Number((toSafeNumber(existing?.grossSales) + toSafeNumber(byStaffRow.grossSales)).toFixed(2)),
          reservationNos: [...mergedReservationNos],
          reservations: mergeReservations(
            Array.isArray(existing?.reservations) ? existing.reservations : [],
            Array.isArray(byStaffRow.reservations) ? byStaffRow.reservations : [],
          ),
        })
      }

      byDay.set(date, current)
    }
  }

  const totalRow: SalesSummaryRow = {
    section: 'TOTAL',
    date: '',
    ordersCount: totalOrders,
    itemsCount: totalItems,
    grossSales: Number(totalGross.toFixed(2)),
    from: from ?? '',
    to: to ?? '',
    paymentReceivedBy: selectedStaffIds.join('|'),
  }

  const dayRows = [...byDay.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, values]): SalesSummaryRow => ({
      section: 'DAY',
      date,
      ordersCount: values.ordersCount,
      itemsCount: values.itemsCount,
      grossSales: Number(values.grossSales.toFixed(2)),
      from: '',
      to: '',
      paymentReceivedBy: selectedStaffIds.join('|'),
      reservationNos: [...values.reservationNos],
      reservations: values.reservations,
      byStaff: [...values.byStaff.values()],
    }))

  return [totalRow, ...dayRows]
}

export function AdminReconciliationPage() {
  const toast = useToast()
  const [activeTab, setActiveTab] = useState<ReportTab>('sales')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState(todayIsoDate())
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([])
  const [isExporting, setIsExporting] = useState(false)
  const [isExportingStockOverview, setIsExportingStockOverview] = useState(false)
  const [expandedDays, setExpandedDays] = useState<string[]>([])
  const [isClearOpen, setIsClearOpen] = useState(false)
  const { canAdmin } = useAuth()

  const staffUsersQuery = useQuery({ queryKey: ['staff-users'], queryFn: listStaffUsers })

  const normalizedSelectedStaffIds = useMemo(
    () => [...new Set(selectedStaffIds.map((value) => value.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [selectedStaffIds],
  )

  const staffLabelById = useMemo(() => {
    const map = new Map<string, string>()

    for (const user of staffUsersQuery.data ?? []) {
      const staffId = String(user.staffId ?? '').trim()
      if (!staffId) {
        continue
      }

      const firstName = typeof user.firstName === 'string' ? user.firstName.trim() : ''
      const lastName = typeof user.lastName === 'string' ? user.lastName.trim() : ''
      const joinedName = `${firstName} ${lastName}`.trim()

      const displayCandidate =
        joinedName ||
        (typeof user.name === 'string'
          ? user.name
          : typeof user.displayName === 'string'
            ? user.displayName
            : typeof user.fullName === 'string'
              ? user.fullName
              : '')

      const name = displayCandidate.trim()
      map.set(staffId, name && name.toLowerCase() !== staffId.toLowerCase() ? `${name} (${staffId})` : staffId)
    }

    return map
  }, [staffUsersQuery.data])

  const formatStaffLabel = (staffValue: string): string => {
    const trimmed = staffValue.trim()
    if (!trimmed) {
      return '-'
    }

    const ids = trimmed.split('|').map((value) => value.trim()).filter(Boolean)
    if (ids.length === 0) {
      return '-'
    }

    return ids.map((id) => staffLabelById.get(id) ?? id).join(', ')
  }

  const formatByStaffRowName = (row: SalesSummaryByStaffRow): string => {
    const staffId = String(row.staffId ?? '').trim()
    const displayName = String(row.displayName ?? '').trim()
    const firstName = String(row.firstName ?? '').trim()
    const lastName = String(row.lastName ?? '').trim()
    const joined = `${firstName} ${lastName}`.trim()

    if (!staffId) {
      return displayName || joined || '-'
    }

    if (displayName) {
      return `${displayName} (${staffId})`
    }

    if (joined) {
      return `${joined} (${staffId})`
    }

    return staffLabelById.get(staffId) ?? staffId
  }

  const selectedStaffLabel =
    normalizedSelectedStaffIds.length > 0
      ? normalizedSelectedStaffIds.map((id) => staffLabelById.get(id) ?? id).join(', ')
      : 'All staff'

  const renderReservationDetails = (reservations: Reservation[] | undefined, emptyMessage: string) => {
    const rows = Array.isArray(reservations) ? reservations : []

    if (rows.length === 0) {
      return <p>{emptyMessage}</p>
    }

    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Reservation No</th>
              <th>Customer</th>
              <th>Email</th>
              <th>Items</th>
              <th>Total</th>
              <th>Completed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((reservation, reservationIndex) => {
              const reservationNo = String(reservation.reservationNo ?? `reservation-${reservationIndex + 1}`)
              const itemTitles = (Array.isArray(reservation.items) ? reservation.items : [])
                .map((item) => {
                  const title = String(item.title ?? '').trim()
                  const quantity = typeof item.quantity === 'number' ? item.quantity : 1
                  return title && quantity > 1 ? `${quantity} × ${title}` : title
                })
                .filter(Boolean)

              return (
                <tr key={reservationNo}>
                  <td>{reservationNo}</td>
                  <td>{String(reservation.customerName ?? '-')}</td>
                  <td>{String(reservation.customerEmail ?? '-')}</td>
                  <td>{itemTitles.length > 0 ? itemTitles.join(', ') : '-'}</td>
                  <td>{formatCurrency(reservation.totalCost)}</td>
                  <td>{formatDateTime(typeof reservation.completedAt === 'string' ? reservation.completedAt : undefined)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  const filters = useMemo(
    () => ({
      from: from || undefined,
      to: to || undefined,
      paymentReceivedBy: normalizedSelectedStaffIds.length === 1 ? normalizedSelectedStaffIds[0] : undefined,
    }),
    [from, normalizedSelectedStaffIds, to],
  )

  const summaryQuery = useQuery({
    queryKey: ['sales-summary', filters.from ?? '', filters.to ?? '', normalizedSelectedStaffIds.join('|')],
    queryFn: async () => {
      if (normalizedSelectedStaffIds.length <= 1) {
        return getSalesSummary(filters)
      }

      const groupedRows = await Promise.all(
        normalizedSelectedStaffIds.map((staffId) =>
          getSalesSummary({
            from: filters.from,
            to: filters.to,
            paymentReceivedBy: staffId,
          }),
        ),
      )

      return mergeSalesSummaryRows(groupedRows, filters.from, filters.to, normalizedSelectedStaffIds)
    },
  })

  // Cash actually taken (deposits included). With several staff ticked it shows everyone, broken down per person.
  const cashQuery = useQuery({
    queryKey: ['cash-summary', filters.from ?? '', filters.to ?? '', filters.paymentReceivedBy ?? ''],
    queryFn: () => getCashSummary(filters),
  })

  const stockOverviewQuery = useQuery({
    queryKey: ['stock-sales-overview'],
    queryFn: getStockSalesOverview,
  })

  type StockOverviewSortKey = 'title' | 'author' | 'category' | 'totalStock' | 'stockSold' | 'stockHeld' | 'stockLeft'
  const [stockSort, setStockSort] = useState<{ key: StockOverviewSortKey; dir: 'asc' | 'desc' }>({ key: 'title', dir: 'asc' })

  function handleStockSort(key: StockOverviewSortKey) {
    setStockSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    )
  }

  const sortedStockBooks = useMemo(() => {
    const books = stockOverviewQuery.data?.books ?? []
    const { key, dir } = stockSort
    return [...books].sort((a, b) => {
      const aVal = key === 'title' || key === 'author' || key === 'category'
        ? String(a[key] ?? '').toLowerCase()
        : toSafeNumber(a[key])
      const bVal = key === 'title' || key === 'author' || key === 'category'
        ? String(b[key] ?? '').toLowerCase()
        : toSafeNumber(b[key])
      if (aVal < bVal) return dir === 'asc' ? -1 : 1
      if (aVal > bVal) return dir === 'asc' ? 1 : -1
      return 0
    })
  }, [stockOverviewQuery.data?.books, stockSort])

  async function handleExport(): Promise<void> {
    try {
      setIsExporting(true)
      const blob = await exportSalesSummaryCsv(filters)
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      const nameFrom = filters.from ?? 'all'
      const nameTo = filters.to ?? 'all'
      const staffSuffix = normalizedSelectedStaffIds.length === 0 ? 'all-staff' : normalizedSelectedStaffIds.join('+')
      link.href = url
      link.download = `sales-summary-${nameFrom}-to-${nameTo}-${staffSuffix}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      toast.success('CSV export downloaded.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Export failed')
    } finally {
      setIsExporting(false)
    }
  }

  async function handleStockOverviewExport(): Promise<void> {
    try {
      setIsExportingStockOverview(true)
      const blob = await exportStockSalesOverviewCsv()
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'stock-sales-overview.csv'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      toast.success('Stock overview CSV export downloaded.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Stock overview export failed')
    } finally {
      setIsExportingStockOverview(false)
    }
  }

  return (
    <section className="panel">
      <h2>Admin Reconciliation</h2>
      <p className="panel-note">Review finance and stock reports from one place.</p>

      <div className="report-tabs" role="tablist" aria-label="Reports">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'sales'}
          className={`report-tab${activeTab === 'sales' ? ' active' : ''}`}
          onClick={() => setActiveTab('sales')}
        >
          Sales Summary
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'stock-overview'}
          className={`report-tab${activeTab === 'stock-overview' ? ' active' : ''}`}
          onClick={() => setActiveTab('stock-overview')}
        >
          Stock Sales Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'stock-check'}
          className={`report-tab${activeTab === 'stock-check' ? ' active' : ''}`}
          onClick={() => setActiveTab('stock-check')}
        >
          Stock Check
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'archives'}
          className={`report-tab${activeTab === 'archives' ? ' active' : ''}`}
          onClick={() => setActiveTab('archives')}
        >
          Archives
        </button>
        {canAdmin && (
          <button type="button" className="ghost danger report-clear-btn" onClick={() => setIsClearOpen(true)}>
            Clear previous report
          </button>
        )}
      </div>

      {isClearOpen && <ClearReportDialog onClose={() => setIsClearOpen(false)} />}
      {activeTab === 'archives' && <SalesArchivesPanel />}
      {activeTab === 'stock-check' && <StockCheckReportPanel />}

      {activeTab === 'sales' && (
        <>
          <div className="reconciliation-presets">
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const today = todayIsoDate()
                setFrom(today)
                setTo(today)
              }}
            >
              Today
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setFrom(isoDateFromOffset(-6))
                setTo(todayIsoDate())
              }}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setFrom(monthStartIsoDate())
                setTo(todayIsoDate())
              }}
            >
              This Month
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setFrom('')
                setTo(todayIsoDate())
              }}
            >
              Clear From
            </button>
          </div>

          <div className="reconciliation-filters">
            <label className="field">
              <span>From</span>
              <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
              <small>{'\u00a0'}</small>
            </label>

            <label className="field">
              <span>To</span>
              <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
              <small>{'\u00a0'}</small>
            </label>

            <button type="button" onClick={handleExport} disabled={isExporting || summaryQuery.isFetching}>
              {isExporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>

          <details className="staff-filter">
            <summary>
              <span className="staff-filter-title">Filter by staff</span>
              <span className="staff-filter-current">{selectedStaffLabel}</span>
            </summary>

            <div className="staff-filter-body">
              <div className="staff-filter-note">
                <p className="panel-note">Tick one or more staff to see only the payments they took.</p>
                {normalizedSelectedStaffIds.length > 0 && (
                  <button type="button" className="link-button" onClick={() => setSelectedStaffIds([])}>
                    Show all staff
                  </button>
                )}
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Select</th>
                      <th>Name</th>
                      <th>Staff ID</th>
                      <th>Status</th>
                      <th>Last Login</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(staffUsersQuery.data ?? []).length === 0 && (
                      <tr>
                        <td colSpan={5}>No staff users found.</td>
                      </tr>
                    )}

                    {(staffUsersQuery.data ?? []).map((user, index) => {
                      const staffId = String(user.staffId ?? `staff-${index + 1}`)
                      const firstName = String(user.firstName ?? '').trim()
                      const lastName = String(user.lastName ?? '').trim()
                      const displayName = `${firstName} ${lastName}`.trim() || '-'
                      const isActive = user.isActive !== false
                      const checked = normalizedSelectedStaffIds.includes(staffId)
                      const lastLogin = user.lastLogin ? new Date(String(user.lastLogin)).toLocaleString() : '-'

                      return (
                        <tr key={staffId}>
                          <td>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setSelectedStaffIds((prev) => {
                                  if (prev.includes(staffId)) {
                                    return prev.filter((value) => value !== staffId)
                                  }

                                  return [...prev, staffId]
                                })
                              }}
                              aria-label={`Select ${staffId}`}
                            />
                          </td>
                          <td>{displayName}</td>
                          <td>{staffId}</td>
                          <td>{isActive ? 'Active' : 'Inactive'}</td>
                          <td>{lastLogin}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </details>

          {staffUsersQuery.isError && <div className="error-banner">Unable to load staff list: {staffUsersQuery.error.message}</div>}

          {summaryQuery.isError && <div className="error-banner">{summaryQuery.error.message}</div>}

          <h3>Cash taken</h3>
          <p className="panel-note">
            Money received in this date range, including deposits on orders that are not completed yet. Gross Sales below only
            counts fully paid orders.
          </p>

          {cashQuery.isError && <div className="error-banner">{cashQuery.error.message}</div>}

          <div className="report-stat-grid">
            <article className="report-stat-card">
              <span className="report-stat-label">Cash received</span>
              <strong>{formatCurrency(toSafeNumber(cashQuery.data?.cashReceived))}</strong>
            </article>
            <article className="report-stat-card">
              <span className="report-stat-label">Refunds given</span>
              <strong>{formatCurrency(toSafeNumber(cashQuery.data?.refundsGiven))}</strong>
            </article>
            <article className="report-stat-card tone-good">
              <span className="report-stat-label">Net cash</span>
              <strong>{formatCurrency(toSafeNumber(cashQuery.data?.netCash))}</strong>
            </article>
            <article className="report-stat-card">
              <span className="report-stat-label">Deposits held now</span>
              <strong>{formatCurrency(toSafeNumber(cashQuery.data?.depositsHeld))}</strong>
            </article>
            <article className="report-stat-card tone-warn">
              <span className="report-stat-label">Balances to collect</span>
              <strong>{formatCurrency(toSafeNumber(cashQuery.data?.balancesToCollect))}</strong>
            </article>
            <article className="report-stat-card tone-info">
              <span className="report-stat-label">Owed to members</span>
              <strong>{formatCurrency(toSafeNumber(cashQuery.data?.owedToCustomers))}</strong>
            </article>
          </div>

          {(cashQuery.data?.byStaff ?? []).length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Received by</th>
                    <th>Cash received</th>
                    <th>Refunds given</th>
                    <th>Net cash</th>
                  </tr>
                </thead>
                <tbody>
                  {(cashQuery.data?.byStaff ?? []).map((row) => (
                    <tr key={String(row.staffId)}>
                      <td>{String(row.displayName ?? row.staffId ?? '-')}</td>
                      <td>{formatCurrency(toSafeNumber(row.cashReceived))}</td>
                      <td>{formatCurrency(toSafeNumber(row.refundsGiven))}</td>
                      <td>{formatCurrency(toSafeNumber(row.netCash))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3>Completed sales</h3>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Staff Name</th>
                  <th>Date</th>
                  <th>Orders</th>
                  <th>Items</th>
                  <th>Gross Sales</th>
                  <th>From</th>
                  <th>To</th>
                </tr>
              </thead>
              <tbody>
                {(summaryQuery.data ?? []).length === 0 && !summaryQuery.isFetching && (
                  <tr>
                    <td colSpan={8}>No summary rows for this filter window.</td>
                  </tr>
                )}

                {(summaryQuery.data ?? []).map((row, index) => {
                  const section = String(row.section ?? '-').toUpperCase()
                  const date = String(row.date ?? '-')
                  const isDayRow = section === 'DAY'
                  const dayKey = `${date}-${index}`
                  const isExpanded = expandedDays.includes(dayKey)
                  const ordersCount = typeof row.ordersCount === 'number' ? row.ordersCount : '-'
                  const itemsCount = typeof row.itemsCount === 'number' ? row.itemsCount : '-'
                  const grossSales = typeof row.grossSales === 'number' ? row.grossSales : undefined
                  const rangeFrom = String(row.from ?? filters.from ?? '-')
                  const rangeTo = String(row.to ?? filters.to ?? '-')
                  const staffRaw =
                    typeof row.paymentReceivedBy === 'string' && row.paymentReceivedBy.trim().length > 0
                      ? row.paymentReceivedBy
                      : normalizedSelectedStaffIds.length > 0
                        ? normalizedSelectedStaffIds.join('|')
                        : ''

                  return (
                    <Fragment key={`${section}-${date}-${index}`}>
                      <tr>
                        <td>
                          <span className={section === 'TOTAL' ? 'status-badge status-completed' : 'status-badge'}>{section}</span>
                        </td>
                        <td>{formatStaffLabel(staffRaw)}</td>
                        <td>
                          {date}
                          {isDayRow && (
                            <button
                              type="button"
                              className="ghost"
                              onClick={() => {
                                setExpandedDays((prev) =>
                                  prev.includes(dayKey) ? prev.filter((value) => value !== dayKey) : [...prev, dayKey],
                                )
                              }}
                            >
                              {isExpanded ? 'Hide details' : 'View details'}
                            </button>
                          )}
                        </td>
                        <td>{ordersCount}</td>
                        <td>{itemsCount}</td>
                        <td>{formatCurrency(grossSales)}</td>
                        <td>{rangeFrom}</td>
                        <td>{rangeTo}</td>
                      </tr>

                      {isDayRow && isExpanded && (
                        <tr>
                          <td colSpan={8}>
                            <div className="reconciliation-drilldown">
                              <div className="table-wrap">
                                <table>
                                  <thead>
                                    <tr>
                                      <th>Staff</th>
                                      <th>Orders</th>
                                      <th>Items</th>
                                      <th>Gross Sales</th>
                                      <th>Reservations</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(Array.isArray(row.byStaff) ? row.byStaff : []).length === 0 && (
                                      <tr>
                                        <td colSpan={5}>No by-staff details for this day.</td>
                                      </tr>
                                    )}

                                    {(Array.isArray(row.byStaff) ? row.byStaff : []).map((entry, entryIndex) => (
                                      <tr key={`${dayKey}-staff-${entryIndex}`}>
                                        <td>{formatByStaffRowName(entry)}</td>
                                        <td>{toSafeNumber(entry.ordersCount)}</td>
                                        <td>{toSafeNumber(entry.itemsCount)}</td>
                                        <td>{formatCurrency(entry.grossSales)}</td>
                                        <td>{renderReservationDetails(entry.reservations, 'No reservations')}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {activeTab === 'stock-overview' && (
        <>
          <p className="panel-note">Track book stock against completed sales across the current catalog.</p>

          <div className="reconciliation-actions">
            <button
              type="button"
              onClick={handleStockOverviewExport}
              disabled={isExportingStockOverview || stockOverviewQuery.isFetching}
            >
              {isExportingStockOverview ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>

          {stockOverviewQuery.isError && <div className="error-banner">{stockOverviewQuery.error.message}</div>}

          <div className="report-stat-grid">
            <article className="report-stat-card">
              <span className="report-stat-label">Books</span>
              <strong>{toSafeNumber(stockOverviewQuery.data?.totals.booksCount)}</strong>
            </article>
            <article className="report-stat-card">
              <span className="report-stat-label">Total Stock</span>
              <strong>{toSafeNumber(stockOverviewQuery.data?.totals.totalStock)}</strong>
            </article>
            <article className="report-stat-card">
              <span className="report-stat-label">Sold</span>
              <strong>{toSafeNumber(stockOverviewQuery.data?.totals.stockSold)}</strong>
            </article>
            <article className="report-stat-card">
              <span className="report-stat-label">Held on orders</span>
              <strong>{toSafeNumber(stockOverviewQuery.data?.totals.stockHeld)}</strong>
            </article>
            <article className="report-stat-card">
              <span className="report-stat-label">Left</span>
              <strong>{toSafeNumber(stockOverviewQuery.data?.totals.stockLeft)}</strong>
            </article>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {(['title', 'author', 'category', 'totalStock', 'stockSold', 'stockHeld', 'stockLeft'] as const).map((col) => {
                    const labels: Record<typeof col, string> = {
                      title: 'Title',
                      author: 'Author',
                      category: 'Category',
                      totalStock: 'Total Stock',
                      stockSold: 'Sold',
                      stockHeld: 'Held',
                      stockLeft: 'Left',
                    }
                    const isActive = stockSort.key === col
                    return (
                      <th
                        key={col}
                        className={`sortable-th${isActive ? ' sort-active' : ''}`}
                        onClick={() => handleStockSort(col)}
                        aria-sort={isActive ? (stockSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                      >
                        {labels[col]}
                        <span className="sort-indicator" aria-hidden="true">
                          {isActive ? (stockSort.dir === 'asc' ? ' ↑' : ' ↓') : ' ↕'}
                        </span>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {sortedStockBooks.length === 0 && !stockOverviewQuery.isFetching && (
                  <tr>
                    <td colSpan={7}>No stock overview rows available.</td>
                  </tr>
                )}

                {sortedStockBooks.map((book, index) => {
                  const bookKey = String(book.bookId ?? `stock-overview-${index + 1}`)

                  return (
                    <tr key={bookKey}>
                      <td>{String(book.title ?? '-')}</td>
                      <td>{String(book.author ?? '-')}</td>
                      <td>{String(book.category ?? '-')}</td>
                      <td>{toSafeNumber(book.totalStock)}</td>
                      <td>{toSafeNumber(book.stockSold)}</td>
                      <td>{toSafeNumber(book.stockHeld)}</td>
                      <td>{toSafeNumber(book.stockLeft)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
