const FILE_SIZE_UNITS = ['B', 'KiB', 'MiB', 'GiB'] as const

/** Compact binary size label for attachment review (matches the app's KiB/MiB limits). */
export function formatFileSize(bytes: unknown): string {
  const n = Number(bytes)
  if (!Number.isFinite(n) || n < 0) return ''
  if (n < 1024) return Math.round(n) + ' B'
  let value = n
  let unit = 0
  while (value >= 1024 && unit < FILE_SIZE_UNITS.length - 1) {
    value /= 1024
    unit++
  }
  const rounded = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10
  return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)) + ' ' + FILE_SIZE_UNITS[unit]
}
