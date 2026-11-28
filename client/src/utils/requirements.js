export const DEFAULT_REQUIREMENTS = {
  bedrooms: 3,
  bathrooms: 2,
  halls: 1,
  balconies: 1,
  storages: 0,
  separateDining: false,
  sitout: false,
  parking: 0,
  usePlot: true,
  plotWidth: 30,
  plotDepth: 40,
  plotUnit: 'ft',
  plinth: '', // empty: sized from the rooms; in sq ft or m2, following the plot unit
  quality: 'standard',
}

export const SQFT_PER_M2 = 10.7639

// the counted rooms in the brief, with the generator's limits; hint() gets
// the whole form
export const ROOM_FIELDS = [
  { key: 'bedrooms', type: 'bedroom', label: 'Bedrooms', hint: () => 'The largest becomes the master', min: 1, max: 5 },
  { key: 'bathrooms', type: 'bathroom', label: 'Bathrooms', hint: () => 'One always stays a common bath', min: 1, max: 5 },
  {
    key: 'halls',
    type: 'living',
    label: 'Halls',
    hint: (form) => (form.halls > 1 ? 'Living room and a family hall' : 'Living room, entered from the road side'),
    min: 1,
    max: 2,
  },
  { key: 'balconies', type: 'balcony', label: 'Balconies', hint: () => 'Always on an outside wall', min: 0, max: 3 },
  {
    key: 'storages',
    type: 'storage',
    label: 'Store rooms',
    hint: (form) => (form.storages === 2 ? 'Off the hall, a passage or a bedroom' : 'A single store opens off the kitchen'),
    min: 0,
    max: 2,
  },
  {
    key: 'parking',
    type: 'parking',
    label: 'Car parking',
    hint: (form) => (form.parking ? `Open, off the road, ${form.parking === 1 ? 'one car' : 'two cars'}` : 'None'),
    min: 0,
    max: 2,
  },
]

// rooms that are in or out, with the two choices
export const OPTION_FIELDS = [
  {
    key: 'separateDining',
    type: 'dining',
    label: 'Dining',
    hint: (form) => (form.separateDining ? 'Own room between the hall and the kitchen' : 'Part of the living room'),
    choices: [
      [false, 'In the hall'],
      [true, 'Separate'],
    ],
  },
  {
    key: 'sitout',
    type: 'sitout',
    label: 'Sit-out',
    hint: (form) => (form.sitout ? 'Covered, at the entrance to the hall' : 'Entrance straight into the hall'),
    choices: [
      [false, 'None'],
      [true, 'At entry'],
    ],
  },
]

// rooms every plan has
export const FIXED_ROOMS = [{ type: 'kitchen', label: 'Kitchen', hint: 'Opens onto the dining area' }]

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

// every space the plan will have: kitchen, halls, rooms and the options
export function countSpaces(form) {
  return (
    1 + form.halls + form.bedrooms + form.bathrooms + form.balconies + form.storages
    + (form.separateDining ? 1 : 0) + (form.sitout ? 1 : 0) + (form.parking ? 1 : 0)
  )
}

// the plot's area in the plot's unit (sq ft or m2)
export function plotArea(form) {
  return Number(form.plotWidth) * Number(form.plotDepth)
}

// the plinth asked for, in m2, or null for "size it from the rooms"
export function plinthM2(form) {
  const value = Number(form.plinth)
  if (!form.usePlot || !value || value <= 0) return null
  return form.plotUnit === 'ft' ? value / SQFT_PER_M2 : value
}

// form state -> request body for the API (plot always in metres)
export function toRequest(form, variant = 0) {
  const request = {
    bedrooms: form.bedrooms,
    bathrooms: form.bathrooms,
    halls: form.halls ?? 1,
    balconies: form.balconies,
    storages: form.storages,
    separateDining: Boolean(form.separateDining),
    sitout: Boolean(form.sitout),
    parking: form.parking ?? 0,
    quality: form.quality,
    variant,
  }
  if (form.usePlot) {
    const factor = form.plotUnit === 'ft' ? 0.3048 : 1
    request.plotWidth = Number(form.plotWidth) * factor
    request.plotDepth = Number(form.plotDepth) * factor
    const plinth = plinthM2(form)
    if (plinth) request.plinthArea = plinth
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
    halls: form.halls ?? 1,
    balconies: form.balconies,
    storages: form.storages,
    separateDining: Boolean(form.separateDining),
    sitout: Boolean(form.sitout),
    parking: form.parking ?? 0,
    quality: form.quality,
    variant,
    ...(form.usePlot ? { plotWidth: Number(form.plotWidth), plotDepth: Number(form.plotDepth), plotUnit: form.plotUnit } : {}),
    ...(plinthM2(form) ? { plinthArea: plinthM2(form) } : {}),
  }
}
