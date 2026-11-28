import * as THREE from 'three'

// Surface textures drawn on a canvas at run time - wood floors, tiles,
// marble, grass, pavers, asphalt, stone - so the model needs no image files.
// Each texture covers `size` metres of surface; geometry gives it UVs in
// metres divided by that size, so one texture serves every room.

function random(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function canvas(px) {
  const c = document.createElement('canvas')
  c.width = px
  c.height = px
  return [c, c.getContext('2d')]
}

const hsl = (h, s, l, a = 1) => `hsla(${h}, ${s}%, ${l}%, ${a})`

function finish(c, size) {
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  texture.userData.size = size
  return texture
}

// fine speckle over a whole canvas
function speckle(g, px, rnd, count, alpha, dark = true) {
  for (let i = 0; i < count; i += 1) {
    g.fillStyle = dark ? `rgba(0,0,0,${alpha * rnd()})` : `rgba(255,255,255,${alpha * rnd()})`
    g.fillRect(rnd() * px, rnd() * px, 1 + rnd() * 2, 1 + rnd() * 2)
  }
}

// wooden planks: [hue, saturation, lightness] of the timber
function planks({ hue = 30, sat = 42, light = 52, plank = 0.19, size = 2.28, seed = 1 } = {}) {
  const px = 1024
  const [c, g] = canvas(px)
  const rnd = random(seed)
  const scale = px / size
  const rows = Math.round(size / plank)
  const rowPx = px / rows
  for (let r = 0; r < rows; r += 1) {
    let x = -rnd() * 1.2 * scale
    while (x < px) {
      const length = (0.9 + rnd() * 0.9) * scale
      const l = light + (rnd() - 0.5) * 10
      g.fillStyle = hsl(hue + (rnd() - 0.5) * 6, sat + (rnd() - 0.5) * 8, l)
      g.fillRect(x, r * rowPx, length, rowPx)
      // grain
      for (let k = 0; k < 9; k += 1) {
        g.strokeStyle = hsl(hue, sat, l - 8 - rnd() * 8, 0.18 + rnd() * 0.2)
        g.lineWidth = 0.6 + rnd() * 1.2
        g.beginPath()
        const y = r * rowPx + rnd() * rowPx
        g.moveTo(x, y)
        for (let t = 0; t <= 1; t += 0.1) g.lineTo(x + t * length, y + Math.sin(t * 6 + rnd() * 2) * 2.2)
        g.stroke()
      }
      g.fillStyle = 'rgba(40, 24, 10, 0.55)'
      g.fillRect(x, r * rowPx, 1.5, rowPx)
      x += length
    }
    g.fillStyle = 'rgba(40, 24, 10, 0.5)'
    g.fillRect(0, r * rowPx, px, 1.2)
  }
  return finish(c, size)
}

// square tiles with grout; `veins` gives them a marble look
function tiles({ tile = 0.6, count = 4, hue = 38, sat = 18, light = 86, jitter = 3, grout = 'rgba(120,110,100,0.55)', veins = 0, seed = 2 } = {}) {
  const px = 1024
  const [c, g] = canvas(px)
  const rnd = random(seed)
  const step = px / count
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      const l = light + (rnd() - 0.5) * jitter * 2
      g.fillStyle = hsl(hue + (rnd() - 0.5) * 4, sat, l)
      g.fillRect(i * step, j * step, step, step)
      for (let v = 0; v < veins; v += 1) {
        g.strokeStyle = hsl(hue, sat * 0.6, l - 14 - rnd() * 12, 0.12 + rnd() * 0.18)
        g.lineWidth = 0.7 + rnd() * 1.6
        g.beginPath()
        let x = i * step + rnd() * step
        let y = j * step
        g.moveTo(x, y)
        while (y < (j + 1) * step) {
          x += (rnd() - 0.5) * step * 0.25
          y += step * 0.08
          g.lineTo(x, y)
        }
        g.stroke()
      }
    }
  }
  speckle(g, px, rnd, 9000, 0.05)
  g.fillStyle = grout
  for (let k = 0; k <= count; k += 1) {
    g.fillRect(k * step - 1.5, 0, 3, px)
    g.fillRect(0, k * step - 1.5, px, 3)
  }
  return finish(c, tile * count)
}

function grass({ size = 3, seed = 3, hue = 92 } = {}) {
  const px = 1024
  const [c, g] = canvas(px)
  const rnd = random(seed)
  g.fillStyle = hsl(hue, 34, 40)
  g.fillRect(0, 0, px, px)
  for (let i = 0; i < 26000; i += 1) {
    const x = rnd() * px
    const y = rnd() * px
    g.strokeStyle = hsl(hue + (rnd() - 0.5) * 18, 30 + rnd() * 20, 30 + rnd() * 22, 0.55)
    g.lineWidth = 1 + rnd()
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 5)
    g.stroke()
  }
  return finish(c, size)
}

// interlocking paver blocks laid in a stretcher bond
function pavers({ size = 1.6, seed = 4, hue = 30, sat = 6, light = 62 } = {}) {
  const px = 1024
  const [c, g] = canvas(px)
  const rnd = random(seed)
  const unit = px / (size / 0.2) // 200 x 100 mm blocks
  g.fillStyle = 'rgb(90, 86, 80)'
  g.fillRect(0, 0, px, px)
  for (let row = 0; row * unit * 0.5 < px; row += 1) {
    const offset = row % 2 ? unit / 2 : 0
    for (let x = -offset; x < px; x += unit) {
      g.fillStyle = hsl(hue + (rnd() - 0.5) * 8, sat + rnd() * 4, light + (rnd() - 0.5) * 12)
      g.fillRect(x + 1.5, row * unit * 0.5 + 1.5, unit - 3, unit * 0.5 - 3)
    }
  }
  speckle(g, px, rnd, 12000, 0.08)
  return finish(c, size)
}

function asphalt({ size = 4, seed = 5 } = {}) {
  const px = 512
  const [c, g] = canvas(px)
  const rnd = random(seed)
  g.fillStyle = 'rgb(62, 64, 68)'
  g.fillRect(0, 0, px, px)
  speckle(g, px, rnd, 16000, 0.22)
  speckle(g, px, rnd, 6000, 0.12, false)
  return finish(c, size)
}

// large stone slabs (Kota / sandstone) for the sit-out, steps and plinth
function stone({ slab = 0.6, count = 3, hue = 34, sat = 14, light = 66, seed = 6, grout = 'rgba(70,64,58,0.5)' } = {}) {
  const px = 1024
  const [c, g] = canvas(px)
  const rnd = random(seed)
  const step = px / count
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      g.fillStyle = hsl(hue + (rnd() - 0.5) * 10, sat + (rnd() - 0.5) * 6, light + (rnd() - 0.5) * 10)
      g.fillRect(i * step, j * step, step, step)
    }
  }
  speckle(g, px, rnd, 30000, 0.1)
  speckle(g, px, rnd, 8000, 0.08, false)
  g.fillStyle = grout
  for (let k = 0; k <= count; k += 1) {
    g.fillRect(k * step - 1, 0, 2, px)
    g.fillRect(0, k * step - 1, px, 2)
  }
  return finish(c, slab * count)
}

// a rug: a field with a border and a simple motif
function rug(seed = 7) {
  const px = 512
  const [c, g] = canvas(px)
  const rnd = random(seed)
  const palettes = [
    ['#d8cdbb', '#8c3b2e', '#e9e1d2', '#3f5560'],
    ['#c9c2b6', '#2f4f5f', '#efe9df', '#b88a3e'],
  ]
  const [field, border, light, accent] = palettes[seed % palettes.length]
  g.fillStyle = field
  g.fillRect(0, 0, px, px)
  g.strokeStyle = border
  g.lineWidth = 26
  g.strokeRect(22, 22, px - 44, px - 44)
  g.strokeStyle = light
  g.lineWidth = 5
  g.strokeRect(48, 48, px - 96, px - 96)
  g.fillStyle = accent
  for (let i = 0; i < 5; i += 1) {
    for (let j = 0; j < 5; j += 1) {
      const x = 96 + i * 80
      const y = 96 + j * 80
      g.beginPath()
      g.moveTo(x, y - 16)
      g.lineTo(x + 16, y)
      g.lineTo(x, y + 16)
      g.lineTo(x - 16, y)
      g.closePath()
      g.fill()
    }
  }
  speckle(g, px, rnd, 9000, 0.12)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

let cache = null

// every texture the model uses, made once
export function textures() {
  if (cache) return cache
  cache = {
    oak: planks({ hue: 30, sat: 40, light: 54, seed: 11 }),
    walnut: planks({ hue: 24, sat: 38, light: 38, seed: 12 }),
    deck: planks({ hue: 28, sat: 22, light: 46, plank: 0.12, seed: 13 }),
    vitrified: tiles({ tile: 0.6, count: 4, hue: 36, sat: 16, light: 88, veins: 3, jitter: 2, grout: 'rgba(150,140,128,0.5)', seed: 21 }),
    marble: tiles({ tile: 0.8, count: 3, hue: 40, sat: 8, light: 91, veins: 7, jitter: 1.5, grout: 'rgba(160,150,140,0.45)', seed: 22 }),
    kitchen: tiles({ tile: 0.45, count: 5, hue: 30, sat: 8, light: 74, jitter: 3, seed: 23 }),
    terrace: tiles({ tile: 0.3, count: 8, hue: 20, sat: 18, light: 66, jitter: 5, grout: 'rgba(90,80,70,0.5)', seed: 25 }),
    bath: tiles({ tile: 0.3, count: 8, hue: 200, sat: 10, light: 80, jitter: 3, grout: 'rgba(240,240,240,0.9)', seed: 24 }),
    grass: grass({ seed: 31 }),
    pavers: pavers({ seed: 32 }),
    path: pavers({ seed: 33, hue: 24, sat: 22, light: 58 }),
    asphalt: asphalt({ seed: 34 }),
    kota: stone({ seed: 35, hue: 190, sat: 8, light: 58 }),
    sandstone: stone({ seed: 36, hue: 34, sat: 22, light: 70, slab: 0.45 }),
    cladding: stone({ seed: 37, hue: 28, sat: 10, light: 48, slab: 0.3, count: 4 }),
    rugs: [rug(1), rug(2)],
  }
  return cache
}

export function disposeTextures() {
  if (!cache) return
  for (const value of Object.values(cache)) {
    for (const t of Array.isArray(value) ? value : [value]) t.dispose()
  }
  cache = null
}
