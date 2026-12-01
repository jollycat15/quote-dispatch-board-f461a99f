// formatPhone('+14155550134') -> '(415) 555-0134' (North American numbers only; others come back unchanged); formatDate('2026-10-07T15:00:00Z') -> 'Oct 7, 2026'; with
// { relative: true } -> 'Today', 'Yesterday', 'in 3 days', '2 days ago' (older/further than a week: the date).
// Anything they cannot parse comes back unchanged, so a value is never lost. Never show raw E.164 or ISO in the UI.
export function formatPhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '')
  // North American numbers only: +1 / 11 digits with a leading 1, or 10 digits starting 2-9. Anything else comes back unchanged.
  const national = digits.length === 11 && digits[0] === '1' ? digits.slice(1) : digits
  if (national.length !== 10 || !/[2-9]/.test(national[0]) || (digits.length === 10 && !/[2-9]/.test(digits[0]))) return raw == null ? '' : String(raw)
  return '(' + national.slice(0, 3) + ') ' + national.slice(3, 6) + '-' + national.slice(6)
}

export function formatDate(value, { relative = false } = {}) {
  const isIso = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)
  const bare = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) // a bare date is a LOCAL day, not UTC midnight
  const date = value instanceof Date ? value : bare ? new Date(+bare[1], +bare[2] - 1, +bare[3]) : isIso || typeof value === 'number' ? new Date(value) : null
  if (!date || Number.isNaN(date.getTime())) return value == null ? '' : String(value)
  const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - new Date(new Date().setHours(0, 0, 0, 0))) / 86400000)
  if (relative && Math.abs(days) <= 7) {
    if (days === 0) return 'Today'
    if (days === 1) return 'Tomorrow'
    if (days === -1) return 'Yesterday'
    return days > 0 ? 'in ' + days + ' days' : -days + ' days ago'
  }
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
