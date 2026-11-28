export const DEFAULT_REQUIREMENTS = {
  bedrooms: 3,
  bathrooms: 2,
  balconies: 1,
  storages: 0,
  usePlot: false,
  plotWidth: 30,
  plotDepth: 40,
  plotUnit: 'ft',
  quality: 'standard',
}

// the counted rooms in the brief, with the generator's limits
export const ROOM_FIELDS = [
  { key: 'bedrooms', type: 'bedroom', label: 'Bedrooms', hint: 'The largest becomes the master', min: 1, max: 5 },
  { key: 'bathrooms', type: 'bathroom', label: 'Bathrooms', hint: 'One always stays a common bath', min: 1, max: 5 },
  { key: 'balconies', type: 'balcony', label: 'Balconies', hint: 'Always on an outside wall', min: 0, max: 3 },
  { key: 'storages', type: 'storage', label: 'Store rooms', hint: 'Off the hall or a bedroom', min: 0, max: 2 },
]

// rooms every plan has
export const FIXED_ROOMS = [
  { type: 'living', label: 'Living / dining hall', hint: 'Entered from the road side' },
  { type: 'kitchen', label: 'Kitchen', hint: 'Opens onto the dining area' },
]

export const PLOT_PRESETS = [
  [20, 30],
  [30, 40],
  [30, 50],
  [40, 60],
]

export const QUALITIES = [
  { key: 'basic', label: 'Basic', text: 'Ceramic tiles, standard fittings, distemper' },
  { key: 'standard', label: 'Standard', text: 'Vitrified tiles, branded fittings, emulsion' },
  { key: 'premium', label: 'Premium', text: 'Granite or wood floors, false ceilings' },
]

export function maxBathrooms(bedrooms) {
  return Math.min(bedrooms + 1, 5)
}

// form state -> request body for the API (plot always in metres)
export function toRequest(form, variant = 0) {
  const request = {
    bedrooms: form.bedrooms,
    bathrooms: form.bathrooms,
    balconies: form.balconies,
    storages: form.storages,
    quality: form.quality,
    variant,
  }
  if (form.usePlot) {
    const factor = form.plotUnit === 'ft' ? 0.3048 : 1
    request.plotWidth = Number(form.plotWidth) * factor
    request.plotDepth = Number(form.plotDepth) * factor
  }
  return request
}

export function describeRequirements(form) {
  const parts = [`${form.bedrooms} BHK`]
  if (form.usePlot) {
    parts.push(`on a ${form.plotWidth}×${form.plotDepth} ${form.plotUnit} plot`)
  }
  return parts.join(' ')
}

// what gets stored with a saved plan
export function savedRequirements(form, variant) {
  return {
    bedrooms: form.bedrooms,
    bathrooms: form.bathrooms,
    balconies: form.balconies,
    storages: form.storages,
    quality: form.quality,
    variant,
    ...(form.usePlot ? { plotWidth: Number(form.plotWidth), plotDepth: Number(form.plotDepth), plotUnit: form.plotUnit } : {}),
  }
}
