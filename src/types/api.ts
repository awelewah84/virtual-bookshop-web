export type ApiRecord = Record<string, unknown>

export type ReservationStatus = 'ACTIVE' | 'CANCELLED' | 'EXPIRED' | 'PAID'

export interface Book extends ApiRecord {
  bookId?: string
  id?: string
  title?: string
  author?: string
  unitPrice?: number | string
  price?: number
  stock?: number
  thumbnailUrl?: string
  storeUrl?: string | null
  /** Set once the book has a cover image. */
  thumbnailUpdatedAt?: string | null
  /** False when an Admin has marked the stock count as not matching what physically arrived. */
  stockReconciled?: boolean
}

export interface ReservationItem {
  id?: string
  reservationId?: string
  bookId: string
  title?: string
  /** Copies of this title on the order. */
  quantity?: number
  unitPrice?: number
  /** unitPrice x quantity. */
  lineTotal?: number
}

export interface OrderLineInput {
  bookId: string
  quantity: number
}

export type PaymentState = 'UNPAID' | 'DEPOSIT_PAID' | 'SETTLED' | 'OWED_TO_CUSTOMER'

export interface ReservationPayment {
  id?: string
  /** Negative for a refund. */
  amount?: number
  receivedBy?: string
  note?: string | null
  createdAt?: string
}

export interface Reservation extends ApiRecord {
  /** Net money received so far. */
  amountPaid?: number
  /** Positive: member still owes this. Negative: the bookshop owes the member. */
  balanceDue?: number
  paymentState?: PaymentState
  payments?: ReservationPayment[]
  id?: string
  reservationNo?: string
  customerName?: string
  customerEmail?: string
  expiresAt?: string
  completedAt?: string
  status?: ReservationStatus
  createdAt?: string
  items?: ReservationItem[]
  totalCost?: number
  paymentReceivedBy?: string
}

export interface RestockRequest extends ApiRecord {
  id?: string
  customerName?: string
  customerEmail?: string | null
  bookTitle?: string
  author?: string | null
  bookId?: string | null
  status?: string
  createdAt?: string
  notifiedAt?: string | null
}

export interface CreateBookInput {
  title: string
  author: string
  price: number
  stock: number
  thumbnail?: File | null
}

export interface UpdateBookInput {
  title?: string
  author?: string
  /** Blank clears it. */
  category?: string
  price?: number
  stock?: number
  thumbnail?: File | null
}

export interface CreateReservationInput {
  customerName: string
  customerEmail?: string
  bookIds: string[]
  reservationHours?: number
}

export interface QuickSaleInput {
  customerName?: string
  customerEmail?: string
  items: OrderLineInput[]
  amountPaid: number
  note?: string
}

export interface RecordPaymentInput {
  /** Negative to record a refund. */
  amount: number
  note?: string
}

export interface CashSummaryStaffRow {
  staffId?: string
  displayName?: string
  cashReceived?: number
  refundsGiven?: number
  netCash?: number
}

export interface CashSummary {
  cashReceived?: number
  refundsGiven?: number
  netCash?: number
  byStaff?: CashSummaryStaffRow[]
  depositsHeld?: number
  balancesToCollect?: number
  owedToCustomers?: number
}

export interface UpdateReservationAdminInput {
  customerName?: string
  customerEmail?: string
  bookIds?: string[]
  items?: OrderLineInput[]
  reservationHours?: number
}

export interface CreateRestockRequestInput {
  customerName: string
  customerEmail?: string
  bookTitle: string
  author?: string
  bookId?: string
}

export interface UpdateStockInput {
  stock: number
}

export interface StaffLoginInput {
  staffId: string
  password?: string
  pin?: string
}

export interface StaffLoginResponse extends ApiRecord {
  accessToken: string
  tokenType?: string
  expiresInSeconds?: number
  message?: string
  staff?: StaffUser
}

export type StaffRole = 'SUPER' | 'ADMIN' | 'STAFF'

export interface StaffUser extends ApiRecord {
  id?: string
  staffId?: string
  firstName?: string
  lastName?: string
  email?: string | null
  role?: StaffRole
  isActive?: boolean
  lastLogin?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface CreateStaffUserInput {
  firstName: string
  lastName?: string
  staffId: string
  password?: string
  pin?: string
  email?: string
  role?: StaffRole
}

export interface UpdateStaffUserInput {
  firstName?: string
  lastName?: string
  email?: string
  role?: StaffRole
}

export interface ResetStaffPasswordInput {
  password?: string
  pin?: string
}

export interface SalesSummaryFilters {
  from?: string
  to?: string
  paymentReceivedBy?: string
}

export interface SalesSummaryRow extends ApiRecord {
  section?: string
  date?: string
  ordersCount?: number
  itemsCount?: number
  grossSales?: number
  from?: string
  to?: string
  paymentReceivedBy?: string
}

export interface SalesSummaryTotals extends ApiRecord {
  ordersCount?: number
  itemsCount?: number
  grossSales?: number
}

export interface SalesSummaryDailyRow extends ApiRecord {
  date?: string
  ordersCount?: number
  itemsCount?: number
  grossSales?: number
  reservationNos?: string[]
  reservations?: Reservation[]
  byStaff?: SalesSummaryByStaffRow[]
}

export interface SalesSummaryByStaffRow extends ApiRecord {
  staffId?: string
  displayName?: string
  firstName?: string
  lastName?: string
  ordersCount?: number
  itemsCount?: number
  grossSales?: number
  reservationNos?: string[]
  reservations?: Reservation[]
}

export interface SalesSummaryStaffAggregateRow extends SalesSummaryByStaffRow {
  sales?: SalesSummaryDailyRow[]
}

export interface SalesSummaryResponse extends ApiRecord {
  filters?: {
    from?: string | null
    to?: string | null
    paymentReceivedBy?: string | null
  }
  totals?: SalesSummaryTotals
  cash?: CashSummary
  byDay?: SalesSummaryDailyRow[]
  byStaff?: SalesSummaryStaffAggregateRow[]
}

export interface StockSalesOverviewTotals extends ApiRecord {
  booksCount?: number
  totalStock?: number
  stockSold?: number
  /** On open orders (reserved or deposit paid): off the shelf, not yet sold. */
  stockHeld?: number
  stockLeft?: number
}

export interface StockSalesOverviewBook extends ApiRecord {
  bookId?: string
  title?: string
  author?: string
  category?: string
  totalStock?: number
  stockSold?: number
  /** On open orders (reserved or deposit paid): off the shelf, not yet sold. */
  stockHeld?: number
  stockLeft?: number
}

export interface StockSalesOverviewResponse extends ApiRecord {
  totals?: StockSalesOverviewTotals
  books?: StockSalesOverviewBook[]
}

export interface SalesArchive {
  id?: string
  label?: string
  archivedAt?: string
  archivedBy?: string
  ordersCount?: number
  paidOrdersCount?: number
  itemsCount?: number
  grossSales?: number
  netCash?: number
  openOrdersClosed?: number
}

export interface SalesClearPreview {
  ordersCount: number
  paidOrdersCount: number
  openOrdersCount: number
  depositsHeld: number
  paymentsCount: number
  restockRequestsCount: number
  stockChecksCount: number
}

export interface StoreCoverMatch {
  title: string
  storeUrl: string
  imageUrl: string
  previewUrl: string
  kind: 'book' | 'audio'
  exact: boolean
}

export interface StoreCoverResult {
  applied: boolean
  /** The book's saved store link, when a cover was applied. */
  storeUrl?: string | null
  match?: StoreCoverMatch
  query: string
  matches: StoreCoverMatch[]
}
