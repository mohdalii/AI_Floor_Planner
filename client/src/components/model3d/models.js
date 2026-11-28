import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// Furniture and props, modelled from boxes and cylinders. Each builder
// returns a group in its own frame: w along x, d along z with the front of
// the piece facing +z, standing on y = 0, centred on its footprint.

const std = (color, roughness = 0.8, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra })

let mats = null

export function materials() {
  if (mats) return mats
  mats = {
    oak: std(0xb08155, 0.55),
    walnut: std(0x6b4630, 0.5),
    ebony: std(0x3b2a20, 0.45),
    laminate: std(0xf1ede6, 0.45),
    sage: std(0x9aa892, 0.5),
    linen: std(0xf3efe8, 0.95),
    duvet: std(0xcfc6b8, 0.95),
    pillow: std(0xfaf8f4, 0.95),
    fabric: std(0x8e9399, 0.95),
    charcoal: std(0x4b5058, 0.95),
    teal: std(0x2f6b70, 0.9),
    mustard: std(0xc8953c, 0.9),
    rust: std(0xa4553a, 0.9),
    ceramic: std(0xfbfbfa, 0.12),
    quartz: std(0xf2f0ec, 0.25),
    granite: std(0x26272b, 0.22, 0.1),
    steel: std(0xc2c6cc, 0.28, 0.9),
    darkSteel: std(0x55585e, 0.35, 0.8),
    black: std(0x1e1f22, 0.35),
    gloss: std(0x0d0e10, 0.08, 0.2),
    mirror: std(0xdfe6ec, 0.02, 1),
    glass: new THREE.MeshStandardMaterial({
      color: 0xb9d2de, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 1.4,
    }),
    // window glass: lit from inside at dusk
    pane: new THREE.MeshStandardMaterial({
      color: 0x9fbccc, roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.4, depthWrite: false, envMapIntensity: 1.6,
      emissive: 0xffc777, emissiveIntensity: 0,
    }),
    tint: std(0x33424f, 0.05, 0.55, { envMapIntensity: 1.5 }),
    terracotta: std(0xb0623f, 0.85),
    soil: std(0x3e2c20, 1),
    leaf: std(0x4e7d3c, 0.85),
    leafDark: std(0x355e2e, 0.85),
    leafLight: std(0x6f9a48, 0.85),
    trunk: std(0x6a4b35, 0.95),
    rattan: std(0xc09a64, 0.8),
    shade: std(0xf6eddc, 0.9, 0, { emissive: 0xffd9a0, emissiveIntensity: 0.35 }),
    headlight: std(0xffffff, 0.2, 0, { emissive: 0xfff4dc, emissiveIntensity: 0.6 }),
    taillight: std(0x8a1010, 0.3, 0, { emissive: 0x6a0808, emissiveIntensity: 0.6 }),
    books: [0x7a2e2e, 0x2e4a6b, 0xc8a24a, 0x3d6b4f, 0xe6e0d4, 0x5b4a7a].map((c) => std(c, 0.8)),
    paints: ['#eceae6', '#9196a0', '#7d1d22', '#1f3b63'].map(
      (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08 }),
    ),
  }
  return mats
}

export function disposeMaterials() {
  if (!mats) return
  for (const value of Object.values(mats)) {
    for (const m of Array.isArray(value) ? value : [value]) m.dispose()
  }
  mats = null
}

function box(group, w, h, d, material, x = 0, y = 0, z = 0, radius = 0) {
  const r = Math.min(radius, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)
  const geometry = r > 0.002 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y + h / 2, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

function cylinder(group, top, bottom, h, material, x = 0, y = 0, z = 0, segments = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, h, segments), material)
  mesh.position.set(x, y + h / 2, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

function legs(group, w, d, h, size, material, inset = 0.05) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(group, size, h, size, material, sx * (w / 2 - inset), 0, sz * (d / 2 - inset))
    }
  }
}

function chair(group, x, z, turn, m, seatMat = m.fabric) {
  const c = new THREE.Group()
  box(c, 0.44, 0.05, 0.44, seatMat, 0, 0.43, 0, 0.02)
  box(c, 0.44, 0.46, 0.04, m.walnut, 0, 0.48, -0.2, 0.015)
  legs(c, 0.42, 0.42, 0.43, 0.035, m.walnut, 0.02)
  c.position.set(x, 0, z)
  c.rotation.y = turn
  group.add(c)
}

function lamp(group, x, y, z, m) {
  cylinder(group, 0.05, 0.065, 0.26, m.ceramic, x, y, z)
  cylinder(group, 0.09, 0.13, 0.18, m.shade, x, y + 0.24, z)
}

function plantBall(group, x, y, z, r, m) {
  const mats3 = [m.leaf, m.leafDark, m.leafLight]
  for (let k = 0; k < 3; k += 1) {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(r * (1 - k * 0.18), 1), mats3[k])
    mesh.position.set(x + (k - 1) * r * 0.35, y + r * (0.9 + k * 0.45), z + ((k % 2) - 0.5) * r * 0.3)
    mesh.castShadow = true
    group.add(mesh)
  }
}

export const FURNITURE = {
  bed(w, d, { master }, m) {
    const g = new THREE.Group()
    box(g, w, 0.3, d, m.walnut, 0, 0, 0, 0.02)
    box(g, w - 0.08, 0.22, d - 0.14, m.linen, 0, 0.27, 0.05, 0.06)
    box(g, w + 0.14, 1.05, 0.1, master ? m.teal : m.charcoal, 0, 0, -d / 2 + 0.05, 0.035)
    box(g, w - 0.02, 0.07, d * 0.6, m.duvet, 0, 0.46, d / 2 - d * 0.3 - 0.03, 0.03)
    box(g, w, 0.035, 0.34, master ? m.mustard : m.rust, 0, 0.52, d / 2 - 0.38, 0.015)
    const pillows = w >= 1.35 ? [-w / 4, w / 4] : [0]
    for (const x of pillows) box(g, Math.min(0.62, w / pillows.length - 0.12), 0.13, 0.36, m.pillow, x, 0.48, -d / 2 + 0.33, 0.06)
    box(g, 0.42, 0.12, 0.12, master ? m.mustard : m.teal, 0, 0.5, -d / 2 + 0.58, 0.05)
    return g
  },

  bedside(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 0.5, d, m.oak, 0, 0, 0, 0.02)
    box(g, w - 0.06, 0.008, 0.005, m.ebony, 0, 0.3, d / 2)
    lamp(g, 0, 0.5, -0.04, m)
    return g
  },

  wardrobe(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 2.1, d, m.laminate, 0, 0, 0, 0.012)
    const doors = Math.max(2, Math.round(w / 0.5))
    for (let k = 1; k < doors; k += 1) box(g, 0.006, 2.0, 0.006, m.darkSteel, -w / 2 + (k * w) / doors, 0.05, d / 2)
    for (let k = 0; k < doors; k += 2) {
      const x = -w / 2 + ((k + 1) * w) / doors
      box(g, 0.018, 0.4, 0.02, m.steel, x - 0.04, 0.85, d / 2 + 0.01)
      box(g, 0.018, 0.4, 0.02, m.steel, x + 0.04, 0.85, d / 2 + 0.01)
    }
    return g
  },

  dresser(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 0.75, d, m.walnut, 0, 0, 0, 0.02)
    box(g, Math.min(0.7, w - 0.2), 0.85, 0.025, m.mirror, 0, 0.95, -d / 2 + 0.03, 0.01)
    return g
  },

  sofa(w, d, _, m) {
    const g = new THREE.Group()
    legs(g, w, d, 0.08, 0.05, m.ebony, 0.08)
    box(g, w, 0.2, d, m.charcoal, 0, 0.08, 0, 0.04)
    for (const sx of [-1, 1]) box(g, 0.17, 0.42, d, m.fabric, sx * (w / 2 - 0.085), 0.08, 0, 0.06)
    box(g, w - 0.04, 0.5, 0.2, m.fabric, 0, 0.26, -d / 2 + 0.1, 0.06)
    const seats = w >= 2.0 ? 3 : w >= 1.3 ? 2 : 1
    const seatW = (w - 0.34) / seats
    for (let k = 0; k < seats; k += 1) {
      const x = -w / 2 + 0.17 + seatW * (k + 0.5)
      box(g, seatW - 0.02, 0.14, d - 0.26, m.fabric, x, 0.28, 0.07, 0.05)
      const back = box(g, seatW - 0.03, 0.36, 0.15, m.fabric, x, 0.42, -d / 2 + 0.27, 0.07)
      back.rotation.x = -0.12
    }
    if (seats > 1) {
      const a = box(g, 0.4, 0.38, 0.12, m.mustard, -w / 2 + 0.45, 0.44, -d / 2 + 0.38, 0.06)
      a.rotation.z = 0.15
      const b = box(g, 0.4, 0.38, 0.12, m.teal, w / 2 - 0.45, 0.44, -d / 2 + 0.38, 0.06)
      b.rotation.z = -0.15
    }
    return g
  },

  armchair(w, d, _, m) {
    const g = FURNITURE.sofa(w, d, _, m)
    return g
  },

  coffee(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 0.05, d, m.quartz, 0, 0.36, 0, 0.02)
    box(g, w - 0.1, 0.03, d - 0.1, m.walnut, 0, 0.12, 0, 0.01)
    legs(g, w, d, 0.36, 0.03, m.black, 0.05)
    cylinder(g, 0.06, 0.05, 0.16, m.terracotta, w * 0.22, 0.41, 0)
    box(g, 0.24, 0.05, 0.18, m.books[1], -w * 0.2, 0.41, 0.02, 0.005)
    return g
  },

  tv(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w - 0.08, 0.12, d - 0.08, m.black, 0, 0, -0.02)
    box(g, w, 0.34, d, m.walnut, 0, 0.12, 0, 0.015)
    const screen = Math.min(1.45, w - 0.12)
    box(g, 0.3, 0.03, 0.18, m.black, 0, 0.46, -0.04)
    box(g, 0.06, 0.12, 0.04, m.black, 0, 0.49, -0.08)
    box(g, screen, screen * 0.57, 0.04, m.gloss, 0, 0.58, -0.08, 0.008)
    plantBall(g, w / 2 - 0.16, 0.46, 0, 0.1, m)
    return g
  },

  dining(w, d, { seats }, m) {
    const g = new THREE.Group()
    const breadth = Math.max(d - 1.2, 0.7)
    box(g, w, 0.045, breadth, m.walnut, 0, 0.72, 0, 0.012)
    legs(g, w, breadth, 0.72, 0.06, m.ebony, 0.09)
    const perSide = Math.max(1, Math.round(seats / 2))
    for (let k = 0; k < perSide; k += 1) {
      const x = -w / 2 + (w * (k + 0.5)) / perSide
      chair(g, x, -(breadth / 2 + 0.28), 0, m, m.linen)
      chair(g, x, breadth / 2 + 0.28, Math.PI, m, m.linen)
    }
    cylinder(g, 0.16, 0.08, 0.09, m.ceramic, 0, 0.765, 0)
    plantBall(g, 0.25, 0.765, 0, 0.06, m)
    return g
  },

  sideboard(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 0.78, d, m.walnut, 0, 0.08, 0, 0.015)
    legs(g, w, d, 0.08, 0.04, m.black, 0.06)
    box(g, 0.006, 0.7, 0.006, m.ebony, 0, 0.12, d / 2)
    cylinder(g, 0.07, 0.1, 0.3, m.ceramic, -w / 3, 0.86, 0)
    return g
  },

  counter(w, d, { sink, hob }, m) {
    const g = new THREE.Group()
    box(g, w, 0.1, d - 0.08, m.black, 0, 0, -0.03)
    box(g, w, 0.78, d - 0.02, m.sage, 0, 0.1, -0.01, 0.01)
    box(g, w, 0.04, d + 0.02, m.granite, 0, 0.88, 0.01, 0.006)
    const doors = Math.max(1, Math.round(w / 0.6))
    for (let k = 1; k < doors; k += 1) box(g, 0.006, 0.74, 0.006, m.darkSteel, -w / 2 + (k * w) / doors, 0.12, d / 2 - 0.01)
    for (let k = 0; k < doors; k += 1) box(g, 0.22, 0.015, 0.02, m.steel, -w / 2 + (w * (k + 0.5)) / doors, 0.8, d / 2)
    box(g, w, 0.55, 0.012, m.quartz, 0, 0.92, -d / 2 + 0.006)
    if (sink !== null && sink !== undefined) {
      box(g, 0.56, 0.012, 0.42, m.steel, sink, 0.92, 0.02)
      box(g, 0.48, 0.01, 0.34, m.darkSteel, sink, 0.925, 0.02)
      cylinder(g, 0.014, 0.018, 0.3, m.steel, sink, 0.92, -d / 2 + 0.07, 12)
      const spout = box(g, 0.02, 0.02, 0.2, m.steel, sink, 1.2, -d / 2 + 0.16)
      spout.rotation.x = 0.2
    }
    if (hob !== null && hob !== undefined) {
      box(g, 0.6, 0.012, 0.5, m.gloss, hob, 0.92, 0.02, 0.004)
      for (const [x, z] of [[-0.14, -0.1], [0.14, -0.1], [-0.14, 0.13], [0.14, 0.13]]) {
        cylinder(g, 0.07, 0.07, 0.006, m.darkSteel, hob + x, 0.932, z + 0.02, 20)
      }
    }
    return g
  },

  upper(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 0.68, d, m.laminate, 0, 1.48, 0, 0.01)
    const doors = Math.max(1, Math.round(w / 0.5))
    for (let k = 1; k < doors; k += 1) box(g, 0.006, 0.64, 0.006, m.darkSteel, -w / 2 + (k * w) / doors, 1.5, d / 2)
    return g
  },

  fridge(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 1.82, d, m.steel, 0, 0, 0, 0.03)
    box(g, w - 0.02, 0.008, 0.006, m.darkSteel, 0, 1.2, d / 2)
    for (const y of [0.55, 1.35]) box(g, 0.025, 0.4, 0.03, m.darkSteel, -w / 2 + 0.07, y, d / 2 + 0.015)
    return g
  },

  wc(w, d, _, m) {
    const g = new THREE.Group()
    box(g, 0.36, 0.38, 0.48, m.ceramic, 0, 0, 0.06, 0.13)
    box(g, 0.37, 0.03, 0.44, m.ceramic, 0, 0.38, 0.07, 0.12)
    box(g, 0.4, 0.4, 0.16, m.ceramic, 0, 0.38, -d / 2 + 0.09, 0.04)
    cylinder(g, 0.03, 0.03, 0.01, m.steel, 0, 0.78, -d / 2 + 0.09, 16)
    return g
  },

  basin(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 0.56, d, m.walnut, 0, 0.26, 0, 0.015)
    box(g, w, 0.035, d, m.quartz, 0, 0.82, 0, 0.008)
    box(g, 0.44, 0.13, 0.32, m.ceramic, 0, 0.855, 0.03, 0.06)
    cylinder(g, 0.012, 0.016, 0.22, m.steel, 0, 0.855, -d / 2 + 0.06, 12)
    box(g, w - 0.04, 0.72, 0.02, m.mirror, 0, 1.12, -d / 2 + 0.012, 0.01)
    return g
  },

  shelves(w, d, _, m) {
    const g = new THREE.Group()
    for (const sx of [-1, 1]) box(g, 0.03, 2.0, d, m.darkSteel, sx * (w / 2 - 0.015), 0, 0)
    let seed = Math.round(w * 97)
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
    for (const y of [0.08, 0.5, 0.92, 1.34, 1.76]) {
      box(g, w - 0.06, 0.025, d, m.oak, 0, y, 0)
      if (y > 1.7) continue
      for (let x = -w / 2 + 0.12; x < w / 2 - 0.15; x += 0.2 + rnd() * 0.15) {
        const h = 0.12 + rnd() * 0.18
        box(g, 0.14, h, d - 0.12, m.books[Math.floor(rnd() * m.books.length)], x, y + 0.025, 0, 0.01)
      }
    }
    return g
  },

  bookshelf(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 1.9, d, m.oak, 0, 0, 0, 0.01)
    let seed = 17
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
    for (const y of [0.1, 0.55, 1.0, 1.45]) {
      for (let x = -w / 2 + 0.06; x < w / 2 - 0.06; x += 0.035 + rnd() * 0.02) {
        box(g, 0.03, 0.22 + rnd() * 0.12, d - 0.06, m.books[Math.floor(rnd() * m.books.length)], x, y, 0.03)
      }
    }
    return g
  },

  desk(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w, 0.035, d, m.oak, 0, 0.72, 0, 0.008)
    legs(g, w, d, 0.72, 0.03, m.black, 0.04)
    box(g, 0.34, 0.015, 0.24, m.darkSteel, -0.1, 0.755, 0.03)
    const screen = box(g, 0.34, 0.23, 0.01, m.gloss, -0.1, 0.77, -0.09)
    screen.rotation.x = -0.25
    lamp(g, w / 2 - 0.15, 0.755, -0.1, m)
    const c = new THREE.Group()
    box(c, 0.5, 0.08, 0.46, m.charcoal, 0, 0.42, 0, 0.03)
    box(c, 0.46, 0.5, 0.06, m.charcoal, 0, 0.55, -0.22, 0.03)
    cylinder(c, 0.025, 0.025, 0.36, m.darkSteel, 0, 0.06, 0, 12)
    cylinder(c, 0.28, 0.28, 0.04, m.black, 0, 0.02, 0, 5)
    c.position.set(0, 0, d / 2 + 0.32)
    c.rotation.y = Math.PI
    g.add(c)
    return g
  },

  bookcase(w, d, o, m) {
    return FURNITURE.bookshelf(w, d, o, m)
  },

  plant(w, d, _, m) {
    const g = new THREE.Group()
    cylinder(g, 0.16, 0.12, 0.36, m.terracotta, 0, 0, 0)
    cylinder(g, 0.145, 0.145, 0.02, m.soil, 0, 0.33, 0)
    plantBall(g, 0, 0.35, 0, 0.2, m)
    return g
  },

  bistro(w, d, _, m) {
    const g = new THREE.Group()
    cylinder(g, 0.3, 0.3, 0.03, m.oak, 0, 0.7, 0)
    cylinder(g, 0.025, 0.025, 0.7, m.black, 0, 0, 0, 12)
    cylinder(g, 0.2, 0.2, 0.02, m.black, 0, 0, 0)
    chair(g, -0.52, 0, Math.PI / 2, m, m.rattan)
    chair(g, 0.52, 0, -Math.PI / 2, m, m.rattan)
    return g
  },

  swing(w, d, _, m) {
    const g = new THREE.Group()
    box(g, w - 0.06, 0.06, d - 0.08, m.walnut, 0, 0.42, 0.02, 0.01)
    box(g, w - 0.06, 0.45, 0.05, m.walnut, 0, 0.48, -d / 2 + 0.06, 0.01)
    for (const sx of [-1, 1]) box(g, 0.05, 0.62, d - 0.08, m.walnut, sx * (w / 2 - 0.05), 0.0, 0.02)
    box(g, w * 0.4, 0.1, d - 0.2, m.mustard, -w * 0.2, 0.48, 0.04, 0.04)
    box(g, w * 0.4, 0.1, d - 0.2, m.teal, w * 0.2, 0.48, 0.04, 0.04)
    return g
  },

  car(w, d, { variant = 0 }, m) {
    const g = new THREE.Group()
    const paint = m.paints[variant % m.paints.length]
    box(g, 1.76, 0.56, 4.3, paint, 0, 0.22, 0, 0.14)
    box(g, 1.52, 0.46, 2.3, m.tint, 0, 0.74, -0.25, 0.2)
    box(g, 1.46, 0.06, 1.95, paint, 0, 1.16, -0.3, 0.05)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 24), m.black)
        wheel.rotation.z = Math.PI / 2
        wheel.position.set(sx * 0.8, 0.33, sz * 1.38)
        wheel.castShadow = true
        g.add(wheel)
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.23, 16), m.steel)
        hub.rotation.z = Math.PI / 2
        hub.position.copy(wheel.position)
        g.add(hub)
      }
      box(g, 0.32, 0.08, 0.04, m.headlight, sx * 0.56, 0.6, 2.14, 0.02)
      box(g, 0.3, 0.07, 0.04, m.taillight, sx * 0.58, 0.62, -2.14, 0.02)
    }
    box(g, 0.7, 0.12, 0.03, m.black, 0, 0.4, 2.15, 0.02)
    return g
  },
}

// a tree: a trunk and a crown of leafy masses
export function tree(r, m, seed = 1) {
  const g = new THREE.Group()
  let s = seed * 7919
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  cylinder(g, 0.08, 0.13, 1.9, m.trunk, 0, 0, 0, 10)
  const leaves = [m.leaf, m.leafDark, m.leafLight]
  for (let k = 0; k < 5; k += 1) {
    const size = r * (0.55 + rnd() * 0.3)
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), leaves[k % 3])
    const a = rnd() * Math.PI * 2
    const spread = k === 0 ? 0 : r * 0.45
    mesh.position.set(Math.cos(a) * spread, 2.2 + rnd() * r * 0.9, Math.sin(a) * spread)
    mesh.castShadow = true
    mesh.receiveShadow = true
    g.add(mesh)
  }
  return g
}
