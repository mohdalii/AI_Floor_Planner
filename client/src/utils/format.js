export const SQFT_PER_M2 = 10.7639
export const FT = 0.3048

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

export function formatINR(value) {
  return rupees.format(value)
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

export function formatSqft(m2) {
  return `${Math.round(m2 * SQFT_PER_M2).toLocaleString('en-IN')} sq ft`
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

export function slug(text) {
  return String(text || 'floor-plan').trim().replace(/[^\w.-]+/g, '-').replace(/-+/g, '-')
}

export const ROOM_FILL = {
  living: '#eef5e9',
  bedroom: '#e8f1f8',
  kitchen: '#fdf3dc',
  bathroom: '#eceff1',
  balcony: '#fcebdd',
  storage: '#f1ebf6',
  passage: '#f4f4f2',
}

export const ROOM_COLOR = {
  living: '#7fb069',
  bedroom: '#6fa8dc',
  kitchen: '#f2b134',
  bathroom: '#9aa5b1',
  balcony: '#ee9b5f',
  storage: '#b39ddb',
  passage: '#cfcfca',
  front_door: '#334155',
}
