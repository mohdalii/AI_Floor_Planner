export const SQFT_PER_M2 = 10.7639
export const FT = 0.3048

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const indian = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

export function formatINR(value) {
  return rupees.format(value)
}

// Indian digit grouping without the currency sign: 2380948 -> "23,80,948"
export function formatIndian(value) {
  return indian.format(value)
}

// 21,40,000 -> "₹21.4 lakh"; 1,25,00,000 -> "₹1.25 crore"
export function formatLakh(value) {
  if (value >= 1e7) {
    return `₹${(value / 1e7).toFixed(2)} crore`
  }
  return `₹${(value / 1e5).toFixed(1)} lakh`
}

export function formatArea(m2) {
  return `${m2.toFixed(1)} m²`
}

export function sqft(m2) {
  return Math.round(m2 * SQFT_PER_M2)
}

export function formatSqft(m2) {
  return `${formatIndian(sqft(m2))} sq ft`
}

export function formatMetres(m) {
  return `${m.toFixed(2)} m`
}

export function feetInches(m) {
  const total = Math.round(m / 0.0254)
  return `${Math.floor(total / 12)}'-${total % 12}"`
}

export function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

// drawing-sheet style date: 28.11.2026
export function formatSheetDate(value) {
  const date = new Date(value)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`
}

// layout options are numbered like drawing revisions: 0 -> A, 25 -> Z, 26 -> AA
export function revLetter(variant = 0) {
  let n = Math.max(0, Math.floor(variant))
  let out = ''
  do {
    out = String.fromCharCode(65 + (n % 26)) + out
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return out
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadJSON(data, filename) {
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename)
}

export function slug(text) {
  return String(text || 'floor-plan').trim().replace(/[^\w.-]+/g, '-').replace(/-+/g, '-')
}
