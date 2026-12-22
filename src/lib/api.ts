import type {
  Book,
  CashSummary,
  QuickSaleInput,
  RecordPaymentInput,
  SalesArchive,
  SalesClearPreview,
  StoreCoverMatch,
  StoreCoverResult,
  UpdateStaffUserInput,
  CreateStaffUserInput,
  CreateBookInput,
  CreateReservationInput,
  CreateRestockRequestInput,
  Reservation,
  ReservationStatus,
  UpdateReservationAdminInput,
  ResetStaffPasswordInput,
  RestockRequest,
  StaffLoginInput,
  StaffLoginResponse,
  SalesSummaryFilters,
  SalesSummaryDailyRow,
  SalesSummaryByStaffRow,
  SalesSummaryRow,
  SalesSummaryResponse,
  SalesSummaryStaffAggregateRow,
  StockSalesOverviewBook,
  StockSalesOverviewResponse,
  StockSalesOverviewTotals,
  StaffUser,
  UpdateBookInput,
  UpdateStockInput,
} from '../types/api'
import { readErrorMessage, requestJson, resolveList } from './http'
import { API_BASE_URL } from './env'
import { getAccessToken } from '../auth/authStorage'

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
      return parsed
    }

    const stripped = value.replace(/[^0-9.-]/g, '')
    const parsedFromCurrency = Number(stripped)
    if (Number.isFinite(parsedFromCurrency)) {
      return parsedFromCurrency
    }

    return undefined
  }

  return undefined
}

function normalizeBook(raw: Book): Book {
  const price = toNumber(raw.price ?? raw.unitPrice)
  const stock = toNumber(raw.stock)
  const thumbnailUrl = typeof raw.thumbnailUrl === 'string' ? raw.thumbnailUrl : undefined

  return {
    ...raw,
    price,
    stock,
    thumbnailUrl,
  }
}

function appendIfPresent(formData: FormData, key: string, value: unknown): void {
  if (value === undefined || value === null || value === '') {
    return
  }

  formData.append(key, String(value))
}

export async function loginStaff(payload: StaffLoginInput): Promise<StaffLoginResponse> {
  return requestJson<StaffLoginResponse>('/api/staff/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function getMyStaffProfile(): Promise<StaffUser> {
  return requestJson<StaffUser>('/api/staff/me')
}

export async function updateStaffUser(staffId: string, payload: UpdateStaffUserInput): Promise<unknown> {
  return requestJson(`/api/staff/admin/users/${encodeURIComponent(staffId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export async function listStaffUsers(): Promise<StaffUser[]> {
  const data = await requestJson<unknown>('/api/staff/admin/users')
  return resolveList<StaffUser>(data)
}

export async function createStaffUser(payload: CreateStaffUserInput): Promise<unknown> {
  return requestJson('/api/staff/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function resetStaffUserPassword(staffId: string, payload: ResetStaffPasswordInput): Promise<unknown> {
  return requestJson(`/api/staff/admin/users/${staffId}/password`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export async function deactivateStaffUser(staffId: string): Promise<unknown> {
  return requestJson(`/api/staff/admin/users/${staffId}/deactivate`, {
    method: 'PATCH',
  })
}

export async function activateStaffUser(staffId: string): Promise<unknown> {
  return requestJson(`/api/staff/admin/users/${staffId}/activate`, {
    method: 'PATCH',
  })
}

export async function getHealth(): Promise<unknown> {
  return requestJson<unknown>('/health')
}

export async function listCatalog(): Promise<Book[]> {
  const data = await requestJson<unknown>('/api/catalog')
  return resolveList<Book>(data).map((book) => normalizeBook(book))
}

export async function createBook(payload: CreateBookInput): Promise<unknown> {
  if (payload.thumbnail) {
    const body = new FormData()
    appendIfPresent(body, 'title', payload.title)
    appendIfPresent(body, 'author', payload.author)
    appendIfPresent(body, 'price', payload.price)
    appendIfPresent(body, 'stock', payload.stock)
    body.append('thumbnail', payload.thumbnail)

    return requestJson('/api/catalog', {
      method: 'POST',
      body,
    })
  }

  return requestJson('/api/catalog', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updateBook(bookId: string, payload: UpdateBookInput): Promise<unknown> {
  const body = new FormData()
  appendIfPresent(body, 'title', payload.title)
  appendIfPresent(body, 'author', payload.author)
  if (payload.category !== undefined) {
    body.append('category', payload.category)
  }
  appendIfPresent(body, 'price', payload.price)
  appendIfPresent(body, 'stock', payload.stock)

  if (payload.thumbnail) {
    body.append('thumbnail', payload.thumbnail)
  }

  return requestJson(`/api/catalog/${bookId}`, {
    method: 'PUT',
    body,
  })
}

/**
 * Sets a book's cover from the main online store. With a product link that cover is used. With nothing (the book's
 * title) or other words the store is searched: an exact title match is applied, otherwise the choices come back.
 */
export async function fetchStoreCover(
  bookId: string,
  options: { storeUrl?: string; query?: string } = {},
): Promise<StoreCoverResult> {
  const result = await requestJson<{
    applied?: boolean
    query?: string
    match?: StoreCoverMatch
    matches?: StoreCoverMatch[]
    data?: { storeUrl?: string | null }
  }>(`/api/catalog/${encodeURIComponent(bookId)}/store-cover`, {
    method: 'POST',
    body: JSON.stringify({ storeUrl: options.storeUrl || undefined, query: options.query || undefined }),
  })

  return {
    applied: result.applied === true,
    storeUrl: result.data?.storeUrl ?? null,
    match: result.match,
    query: result.query ?? '',
    matches: Array.isArray(result.matches) ? result.matches : [],
  }
}

export async function updateBookStock(bookId: string, payload: UpdateStockInput): Promise<unknown> {
  return requestJson(`/api/catalog/${bookId}/stock`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

/** Admin and Super only: deletes a book added by mistake. Refused while any order has it. */
export async function deleteBook(bookId: string): Promise<unknown> {
  return requestJson(`/api/catalog/${encodeURIComponent(bookId)}`, { method: 'DELETE' })
}

/** Admin only: marks whether a book's stock count matches what physically arrived. */
export async function setBookStockReconciled(bookId: string, reconciled: boolean): Promise<unknown> {
  return requestJson(`/api/catalog/${bookId}/reconciled`, {
    method: 'PATCH',
    body: JSON.stringify({ reconciled }),
  })
}

export interface StockCorrection {
  bookId: string
  /** True when none of it arrived: stock goes to 0. */
  neverArrived: boolean
  correctStock?: number
}

export interface StockCorrectionResult {
  booksCorrected: number
  neverArrived: number
  copiesRemoved: number
  copiesAdded: number
  books: {
    id: string
    title: string
    systemStock: number
    correctStock: number
    difference: number
    neverArrived: boolean
    copiesOnOrders: number
    openOrders: number
  }[]
}

/** Admin only: corrects the stock of unticked books, and records each change for the stock check report. */
export async function correctUnreconciledStock(corrections: StockCorrection[]): Promise<StockCorrectionResult> {
  const result = await requestJson<{ data: StockCorrectionResult }>('/api/catalog/unreconciled/correct', {
    method: 'POST',
    body: JSON.stringify({ corrections }),
  })
  return result.data
}

export interface StockReconciliationRow {
  id: string
  title: string
  author: string
  systemStock: number
  correctStock: number
  difference: number
  neverArrived: boolean
  result: string
  copiesOnOrders: number
  reconciledBy: string | null
  createdAt: string
}

export interface StockReconciliationReport {
  totals: {
    corrections: number
    neverArrived: number
    short: number
    over: number
    copiesRemoved: number
    copiesAdded: number
    copiesOnOrdersNeverArrived: number
  }
  rows: StockReconciliationRow[]
}

export async function getStockReconciliationReport(): Promise<StockReconciliationReport> {
  return requestJson<StockReconciliationReport>('/api/reports/stock-reconciliation')
}

export async function exportStockReconciliationCsv(): Promise<Blob> {
  const token = getAccessToken()
  const response = await fetch(`${API_BASE_URL}/api/reports/stock-reconciliation.csv`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  })
  if (!response.ok) {
    throw new Error((await response.text()) || `Request failed with status ${response.status}`)
  }
  return response.blob()
}

export async function listReservations(): Promise<Reservation[]> {
  const data = await requestJson<unknown>('/api/reservations')
  return resolveList<Reservation>(data)
}

export async function listReservationsByStatus(status: ReservationStatus): Promise<Reservation[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  const data = await requestJson<unknown>(`/api/reservations${query}`)
  return resolveList<Reservation>(data)
}

export async function createReservation(payload: CreateReservationInput): Promise<unknown> {
  return requestJson('/api/reservations', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function updateReservationAdmin(reservationNo: string, payload: UpdateReservationAdminInput): Promise<unknown> {
  return requestJson(`/api/reservations/${encodeURIComponent(reservationNo)}/admin`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export async function completeReservation(reservationNo: string): Promise<unknown> {
  return requestJson(`/api/reservations/${encodeURIComponent(reservationNo)}/complete`, {
    method: 'POST',
  })
}

/** Admin and Super only. Removes an order recorded by mistake; a copy is kept under Reports > Archives. */
export async function deleteReservation(
  reservationNo: string,
  payload: { reason: string; returnToStock: boolean },
): Promise<{ reservationNo: string; archiveId: string; copiesReturnedToStock: number; amountRemoved: number }> {
  const result = await requestJson<{
    data: { reservationNo: string; archiveId: string; copiesReturnedToStock: number; amountRemoved: number }
  }>(`/api/reservations/${encodeURIComponent(reservationNo)}/delete`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return result.data
}

export async function cancelReservation(reservationNo: string): Promise<unknown> {
  return requestJson(`/api/reservations/${encodeURIComponent(reservationNo)}/cancel`, {
    method: 'POST',
  })
}

/** Admin and Super only: puts a cancelled or expired order back to open, taking its copies from stock again. */
export async function reopenReservation(reservationNo: string): Promise<unknown> {
  return requestJson(`/api/reservations/${encodeURIComponent(reservationNo)}/reopen`, {
    method: 'POST',
  })
}

type ReservationEnvelope = { message?: string; data?: Reservation }

/** Deposit or balance payment (positive amount) or refund (negative amount). */
export async function recordReservationPayment(reservationNo: string, payload: RecordPaymentInput): Promise<Reservation> {
  const result = await requestJson<ReservationEnvelope>(`/api/reservations/${encodeURIComponent(reservationNo)}/payments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return result.data ?? {}
}

/** Admin only, within 48 hours of a paid sale: records cash handed over whose change was not given back. */
export async function recordChangeOwed(
  reservationNo: string,
  payload: { cashReceived: number; note?: string },
): Promise<Reservation> {
  const result = await requestJson<ReservationEnvelope>(`/api/reservations/${encodeURIComponent(reservationNo)}/change-owed`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return result.data ?? {}
}

/** Desk sale: creates the order and records what was paid in one call. */
export async function createQuickSale(payload: QuickSaleInput): Promise<Reservation> {
  const result = await requestJson<ReservationEnvelope>('/api/reservations/quick-sale', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return result.data ?? {}
}

export async function getCashSummary(filters?: SalesSummaryFilters): Promise<CashSummary> {
  const data = await requestJson<SalesSummaryResponse>(`/api/reports/sales-summary${makeQueryString(filters)}`)
  return data.cash ?? {}
}

export async function listRestockRequests(): Promise<RestockRequest[]> {
  const data = await requestJson<unknown>('/api/restock-requests')
  return resolveList<RestockRequest>(data)
}

export async function createRestockRequest(payload: CreateRestockRequestInput): Promise<unknown> {
  return requestJson('/api/restock-requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export interface CatalogImportResult {
  message?: string
  imported?: number
  updated?: number
  removed?: number
  totalTitles?: number
  totalCopies?: number
}

/** `replace` makes the catalogue match the file exactly: titles not in the file are removed. */
export async function importCatalogFromExcel(
  file: File,
  options: { sheetName?: string; replace?: boolean } = {},
): Promise<CatalogImportResult> {
  const body = new FormData()
  body.append('file', file)

  if (options.sheetName && options.sheetName.trim().length > 0) {
    body.append('sheetName', options.sheetName.trim())
  }

  if (options.replace) {
    body.append('replace', 'true')
  }

  return requestJson<CatalogImportResult>('/api/catalog/import/excel', {
    method: 'POST',
    body,
  })
}

export async function getSalesClearPreview(): Promise<SalesClearPreview> {
  const data = await requestJson<Partial<SalesClearPreview>>('/api/reports/clear-preview')

  return {
    ordersCount: data.ordersCount ?? 0,
    paidOrdersCount: data.paidOrdersCount ?? 0,
    openOrdersCount: data.openOrdersCount ?? 0,
    depositsHeld: data.depositsHeld ?? 0,
    paymentsCount: data.paymentsCount ?? 0,
    restockRequestsCount: data.restockRequestsCount ?? 0,
    stockChecksCount: data.stockChecksCount ?? 0,
  }
}

/** Saves a dated copy of all orders, payments and stock figures, then clears them. */
export async function archiveAndClearSales(label: string): Promise<SalesArchive> {
  const result = await requestJson<{ data?: SalesArchive }>('/api/reports/archive-and-clear', {
    method: 'POST',
    body: JSON.stringify({ confirm: true, label: label.trim() || undefined }),
  })
  return result.data ?? {}
}

export async function listSalesArchives(): Promise<SalesArchive[]> {
  const data = await requestJson<unknown>('/api/reports/archives')
  return resolveList<SalesArchive>(data)
}

export async function exportSalesArchiveCsv(archiveId: string): Promise<{ blob: Blob; filename: string }> {
  const token = getAccessToken()
  const response = await fetch(`${API_BASE_URL}/api/reports/archives/${encodeURIComponent(archiveId)}.csv`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })

  if (!response.ok) {
    throw new Error(readErrorMessage(await response.text()) || `Request failed with status ${response.status}`)
  }

  return { blob: await response.blob(), filename: `sales-archive-${archiveId}.csv` }
}

function makeQueryString(filters?: SalesSummaryFilters): string {
  const params = new URLSearchParams()

  if (filters?.from) {
    params.set('from', filters.from)
  }

  if (filters?.to) {
    params.set('to', filters.to)
  }

  if (filters?.paymentReceivedBy) {
    params.set('paymentReceivedBy', filters.paymentReceivedBy)
  }

  const text = params.toString()
  return text.length > 0 ? `?${text}` : ''
}

function normalizeReservationNos(values: unknown): string[] {
  return Array.isArray(values) ? values.map((value) => String(value)) : []
}

function normalizeReservations(values: unknown): Reservation[] {
  return Array.isArray(values) ? values : []
}

function mergeSummaryReservations(existing: Reservation[], incoming: Reservation[]): Reservation[] {
  const byReservationNo = new Map<string, Reservation>()

  for (const reservation of existing) {
    const reservationNo = String(reservation.reservationNo ?? '').trim()
    if (!reservationNo) {
      continue
    }

    byReservationNo.set(reservationNo, reservation)
  }

  for (const reservation of incoming) {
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

function normalizeSummaryByStaffEntry(entry: SalesSummaryByStaffRow): SalesSummaryByStaffRow {
  return {
    ...entry,
    reservationNos: normalizeReservationNos(entry.reservationNos),
    reservations: normalizeReservations(entry.reservations),
  }
}

function normalizeSummaryDayRow(day: SalesSummaryDailyRow): SalesSummaryDailyRow {
  return {
    ...day,
    reservationNos: normalizeReservationNos(day.reservationNos),
    reservations: normalizeReservations(day.reservations),
    byStaff: Array.isArray(day.byStaff) ? day.byStaff.map(normalizeSummaryByStaffEntry) : [],
  }
}

function flattenByStaffSales(rows: SalesSummaryStaffAggregateRow[]): SalesSummaryDailyRow[] {
  const byDate = new Map<string, SalesSummaryDailyRow>()

  for (const row of rows) {
    const staffId = String(row.staffId ?? '').trim()
    const dailySales = Array.isArray(row.sales) ? row.sales : []

    for (const sale of dailySales) {
      const normalizedSale = normalizeSummaryDayRow(sale)
      const date = String(normalizedSale.date ?? '')

      if (!date) {
        continue
      }

      const current = byDate.get(date) ?? {
        date,
        ordersCount: 0,
        itemsCount: 0,
        grossSales: 0,
        reservationNos: [],
        reservations: [],
        byStaff: [],
      }

      const mergedReservationNos = new Set<string>([
        ...normalizeReservationNos(current.reservationNos),
        ...normalizeReservationNos(normalizedSale.reservationNos),
      ])

      const currentByStaff = Array.isArray(current.byStaff) ? current.byStaff : []
      const existingByStaff = currentByStaff.find((entry) => String(entry.staffId ?? '').trim() === staffId)
      const mergedStaffReservationNos = new Set<string>([
        ...normalizeReservationNos(existingByStaff?.reservationNos),
        ...normalizeReservationNos(normalizedSale.reservationNos),
      ])

      const mergedByStaffRow: SalesSummaryByStaffRow = {
        staffId: row.staffId,
        displayName: row.displayName,
        firstName: row.firstName,
        lastName: row.lastName,
        ordersCount: (toNumber(existingByStaff?.ordersCount) ?? 0) + (toNumber(normalizedSale.ordersCount) ?? 0),
        itemsCount: (toNumber(existingByStaff?.itemsCount) ?? 0) + (toNumber(normalizedSale.itemsCount) ?? 0),
        grossSales: Number(
          ((toNumber(existingByStaff?.grossSales) ?? 0) + (toNumber(normalizedSale.grossSales) ?? 0)).toFixed(2),
        ),
        reservationNos: [...mergedStaffReservationNos],
        reservations: mergeSummaryReservations(
          normalizeReservations(existingByStaff?.reservations),
          normalizeReservations(normalizedSale.reservations),
        ),
      }

      byDate.set(date, {
        ...current,
        date,
        ordersCount: (toNumber(current.ordersCount) ?? 0) + (toNumber(normalizedSale.ordersCount) ?? 0),
        itemsCount: (toNumber(current.itemsCount) ?? 0) + (toNumber(normalizedSale.itemsCount) ?? 0),
        grossSales: Number(((toNumber(current.grossSales) ?? 0) + (toNumber(normalizedSale.grossSales) ?? 0)).toFixed(2)),
        reservationNos: [...mergedReservationNos],
        reservations: mergeSummaryReservations(
          normalizeReservations(current.reservations),
          normalizeReservations(normalizedSale.reservations),
        ),
        byStaff: [
          ...currentByStaff.filter((entry) => String(entry.staffId ?? '').trim() !== staffId),
          mergedByStaffRow,
        ].sort((left, right) => String(left.staffId ?? '').localeCompare(String(right.staffId ?? ''))),
      })
    }
  }

  return [...byDate.values()].sort((left, right) => String(left.date ?? '').localeCompare(String(right.date ?? '')))
}

export async function getSalesSummary(filters?: SalesSummaryFilters): Promise<SalesSummaryRow[]> {
  const data = await requestJson<SalesSummaryResponse>(`/api/reports/sales-summary${makeQueryString(filters)}`)

  const totalsRow: SalesSummaryRow = {
    section: 'TOTAL',
    date: '',
    ordersCount: typeof data.totals?.ordersCount === 'number' ? data.totals.ordersCount : 0,
    itemsCount: typeof data.totals?.itemsCount === 'number' ? data.totals.itemsCount : 0,
    grossSales: typeof data.totals?.grossSales === 'number' ? data.totals.grossSales : 0,
    from: data.filters?.from ?? filters?.from ?? '',
    to: data.filters?.to ?? filters?.to ?? '',
    paymentReceivedBy: data.filters?.paymentReceivedBy ?? filters?.paymentReceivedBy ?? '',
  }

  const normalizedDayRows =
    Array.isArray(data.byDay) && data.byDay.length > 0
      ? data.byDay.map(normalizeSummaryDayRow)
      : flattenByStaffSales(Array.isArray(data.byStaff) ? data.byStaff : [])

  const dayRows = normalizedDayRows.map((day: SalesSummaryDailyRow) => ({
    section: 'DAY',
    date: String(day.date ?? ''),
    ordersCount: typeof day.ordersCount === 'number' ? day.ordersCount : 0,
    itemsCount: typeof day.itemsCount === 'number' ? day.itemsCount : 0,
    grossSales: typeof day.grossSales === 'number' ? day.grossSales : 0,
    from: '',
    to: '',
    paymentReceivedBy: data.filters?.paymentReceivedBy ?? filters?.paymentReceivedBy ?? '',
    reservationNos: Array.isArray(day.reservationNos) ? day.reservationNos.map((value) => String(value)) : [],
    reservations: Array.isArray(day.reservations) ? day.reservations : [],
    byStaff: Array.isArray(day.byStaff)
      ? day.byStaff.map((entry) => ({
          ...entry,
          reservationNos: Array.isArray(entry.reservationNos) ? entry.reservationNos.map((value) => String(value)) : [],
          reservations: Array.isArray(entry.reservations) ? entry.reservations : [],
        }))
      : [],
  }))

  return [totalsRow, ...dayRows]
}

export async function exportSalesSummaryCsv(filters?: SalesSummaryFilters): Promise<Blob> {
  const token = getAccessToken()
  const response = await fetch(`${API_BASE_URL}/api/reports/sales-summary.csv${makeQueryString(filters)}`, {
    method: 'GET',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })

  if (!response.ok) {
    const body = await response.text()
    throw new Error(body || `Request failed with status ${response.status}`)
  }

  return response.blob()
}

export async function exportStockSalesOverviewCsv(): Promise<Blob> {
  const token = getAccessToken()
  const response = await fetch(`${API_BASE_URL}/api/reports/stock-sales-overview.csv`, {
    method: 'GET',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  })

  if (!response.ok) {
    const body = await response.text()
    throw new Error(body || `Request failed with status ${response.status}`)
  }

  return response.blob()
}

export interface StockSalesOverview {
  totals: StockSalesOverviewTotals
  books: StockSalesOverviewBook[]
}

export async function getStockSalesOverview(): Promise<StockSalesOverview> {
  const data = await requestJson<StockSalesOverviewResponse>('/api/reports/stock-sales-overview')

  return {
    totals: {
      booksCount: typeof data.totals?.booksCount === 'number' ? data.totals.booksCount : 0,
      totalStock: typeof data.totals?.totalStock === 'number' ? data.totals.totalStock : 0,
      stockSold: typeof data.totals?.stockSold === 'number' ? data.totals.stockSold : 0,
      stockHeld: typeof data.totals?.stockHeld === 'number' ? data.totals.stockHeld : 0,
      stockLeft: typeof data.totals?.stockLeft === 'number' ? data.totals.stockLeft : 0,
    },
    books: Array.isArray(data.books)
      ? data.books.map((book) => ({
          ...book,
          totalStock: typeof book.totalStock === 'number' ? book.totalStock : 0,
          stockSold: typeof book.stockSold === 'number' ? book.stockSold : 0,
          stockHeld: typeof book.stockHeld === 'number' ? book.stockHeld : 0,
          stockLeft: typeof book.stockLeft === 'number' ? book.stockLeft : 0,
        }))
      : [],
  }
}
