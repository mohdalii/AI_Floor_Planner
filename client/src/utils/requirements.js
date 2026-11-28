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
