/** Parses what a steward types into a money box ("12", "12.5", "£12.50") into pence. */
export function parseMoneyToPence(raw: string): number | null {
  const cleaned = raw.replace(/[£,\s]/g, '')

  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null
  }

  return Math.round(Number(cleaned) * 100)
}

export function toPence(value: unknown): number {
  const amount = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0
}

export function fromPence(pence: number): number {
  return Number((pence / 100).toFixed(2))
}
