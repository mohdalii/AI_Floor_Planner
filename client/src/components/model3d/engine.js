import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { buildModel, disposeGroup, disposeSurfaces } from './build'
import { disposeMaterials, materials } from './models'
import { disposeTextures } from './textures'

// The 3D viewer: a renderer with soft sun shadows, image-based light and
// ambient occlusion, orbit controls and camera presets. It draws only when
// something changes - the model is still, so the shadows are worked out
// once per model and per sun position.

const SKY = 0xe3e9ee
const DEG = Math.PI / 180

// camera directions: azimuth from the front (the road), and polar angle from straight up
const VIEWS = {
  aerial: { azimuth: -36, polar: 50, zoom: 0.8 },
  front: { azimuth: -14, polar: 73, zoom: 1.32, house: true },
  top: { azimuth: 0, polar: 0.5, zoom: 0.9 },
  corner: { azimuth: 138, polar: 52, zoom: 0.82 },
}

// sun positions: azimuth from the front, elevation, colour, strength
const SUNS = {
  morning: { azimuth: -50, elevation: 34, color: 0xffe2bd, intensity: 3.4, sky: 0xdfe8f3, ground: 0xb5a78c, glow: 0 },
  noon: { azimuth: -22, elevation: 62, color: 0xfff6ea, intensity: 3.6, sky: 0xe3ecf7, ground: 0xb3a892, glow: 0 },
  evening: { azimuth: 60, elevation: 16, color: 0xffb877, intensity: 2.8, sky: 0xe9d7c5, ground: 0x9f8669, glow: 0.55 },
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

function skyTexture() {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 256
  const g = c.getContext('2d')
  const grad = g.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, '#a8bfd6')
  grad.addColorStop(0.5, '#dbe4ec')
  grad.addColorStop(1, '#eceeec')
  g.fillStyle = grad
  g.fillRect(0, 0, 4, 256)
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function createEngine(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.domElement.className = 'model-canvas'
  container.appendChild(renderer.domElement)

  const labelRenderer = new CSS2DRenderer()
  labelRenderer.domElement.className = 'model-labels'
  container.appendChild(labelRenderer.domElement)

  const scene = new THREE.Scene()
  const sky = skyTexture()
  scene.background = sky
  scene.fog = new THREE.Fog(SKY, 45, 165)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = environment
  scene.environmentIntensity = 0.38

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 600)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.maxPolarAngle = 86 * DEG
  controls.minDistance = 2.5
  controls.maxDistance = 160
  controls.screenSpacePanning = true

  const hemi = new THREE.HemisphereLight(0xdfe8f3, 0xb5a78c, 0.5)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xffe2bd, 3.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.035
  scene.add(sun)
  scene.add(sun.target)

  const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType })
  const composer = new EffectComposer(renderer, target)
  composer.addPass(new RenderPass(scene, camera))
  const ao = new GTAOPass(scene, camera, 1, 1)
  ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16 })
  ao.blendIntensity = 0.85
  composer.addPass(ao)
  composer.addPass(new OutputPass())

  const state = { model: null, labels: [], bounds: null, sun: 'morning', showLabels: true, low: false, dirty: true, tween: null, frame: 0 }

  const render = () => {
    composer.render()
    labelRenderer.render(scene, camera)
  }

  const resize = () => {
    const width = Math.max(container.clientWidth, 1)
    const height = Math.max(container.clientHeight, 1)
    renderer.setSize(width, height)
    composer.setSize(width, height)
    ao.setSize(width, height)
    labelRenderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    state.dirty = true
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()

  controls.addEventListener('change', () => {
    state.dirty = true
  })

  const loop = (time) => {
    state.frame = requestAnimationFrame(loop)
    if (state.tween) {
      const { from, to, start, duration } = state.tween
      const t = Math.min((time - start) / duration, 1)
      const k = ease(t)
      camera.position.lerpVectors(from.position, to.position, k)
      controls.target.lerpVectors(from.target, to.target, k)
      if (t >= 1) state.tween = null
      state.dirty = true
    }
    if (controls.update()) state.dirty = true
    if (state.dirty) {
      // room names only from above: seen from low down they crowd together
      const low = controls.getPolarAngle() > 62 * DEG
      if (low !== state.low) {
        state.low = low
        labelRenderer.domElement.classList.toggle('is-hidden', low)
      }
      state.dirty = false
      render()
    }
  }
  state.frame = requestAnimationFrame(loop)

  function placeSun() {
    if (!state.bounds) return
    const preset = SUNS[state.sun] || SUNS.morning
    const { center, radius } = state.bounds
    const r = radius + 30
    const az = preset.azimuth * DEG
    const el = preset.elevation * DEG
    sun.position.set(center.x + Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, center.z + Math.cos(az) * Math.cos(el) * r)
    sun.target.position.set(center.x, 0, center.z)
    sun.color.setHex(preset.color)
    sun.intensity = preset.intensity
    hemi.color.setHex(preset.sky)
    hemi.groundColor.setHex(preset.ground)
    // lit windows at dusk
    materials().pane.emissiveIntensity = preset.glow
    const extent = radius + 6
    Object.assign(sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: 1, far: r * 2 + extent })
    sun.shadow.camera.updateProjectionMatrix()
    renderer.shadowMap.needsUpdate = true
    state.dirty = true
  }

  function viewPose(name) {
    const view = VIEWS[name] || VIEWS.aerial
    const { center, radius } = view.house && state.bounds.house ? state.bounds.house : state.bounds
    // fit the width when the view is narrow
    const fit = camera.aspect < 1.2 ? 1.2 / camera.aspect : 1
    const distance = (radius / Math.sin((camera.fov * DEG) / 2)) * view.zoom * fit
    const az = view.azimuth * DEG
    const polar = view.polar * DEG
    const aim = center.clone()
    const position = new THREE.Vector3(
      aim.x + Math.sin(polar) * Math.sin(az) * distance,
      aim.y + Math.cos(polar) * distance,
      aim.z + Math.sin(polar) * Math.cos(az) * distance,
    )
    return { position, target: aim }
  }

  function setView(name, animate = true) {
    if (!state.bounds) return
    const to = viewPose(name)
    if (!animate) {
      camera.position.copy(to.position)
      controls.target.copy(to.target)
      controls.update()
      state.dirty = true
      return
    }
    state.tween = {
      from: { position: camera.position.clone(), target: controls.target.clone() },
      to,
      start: performance.now(),
      duration: 900,
    }
  }

  function clearModel() {
    if (!state.model) return
    for (const label of state.labels) label.element.remove()
    scene.remove(state.model)
    disposeGroup(state.model)
    state.model = null
    state.labels = []
  }

  function setModel(plan, options) {
    const first = !state.model
    clearModel()
    const { group, labels, bounds } = buildModel(plan, options)
    for (const label of labels) {
      const div = document.createElement('div')
      div.className = 'model-label'
      const name = document.createElement('span')
      name.className = 'model-label__name'
      name.textContent = label.text
      div.appendChild(name)
      if (label.sub) {
        const sub = document.createElement('span')
        sub.className = 'model-label__size'
        sub.textContent = label.sub
        div.appendChild(sub)
      }
      const object = new CSS2DObject(div)
      object.position.copy(label.position)
      object.visible = state.showLabels
      group.add(object)
      state.labels.push(object)
    }
    scene.add(group)
    state.model = group
    state.bounds = bounds
    placeSun()
    if (first) setView('aerial', false)
    state.dirty = true
  }

  return {
    setModel,
    setView,
    setSun(name) {
      state.sun = name
      placeSun()
    },
    setLabels(on) {
      state.showLabels = on
      for (const label of state.labels) label.visible = on
      state.dirty = true
    },
    // the current view as a PNG
    snapshot() {
      render()
      return new Promise((resolve) => renderer.domElement.toBlob(resolve, 'image/png'))
    },
    // the model as a binary glTF, for Blender, SketchUp and other 3D tools
    exportGLB() {
      return new Promise((resolve, reject) => {
        const labels = state.labels
        for (const label of labels) label.visible = false
        new GLTFExporter().parse(
          state.model,
          (result) => {
            for (const label of labels) label.visible = state.showLabels
            resolve(new Blob([result], { type: 'model/gltf-binary' }))
          },
          (error) => {
            for (const label of labels) label.visible = state.showLabels
            reject(error)
          },
          { binary: true, onlyVisible: true },
        )
      })
    },
    dispose() {
      cancelAnimationFrame(state.frame)
      observer.disconnect()
      clearModel()
      controls.dispose()
      composer.dispose?.()
      ao.dispose?.()
      target.dispose()
      environment.dispose()
      pmrem.dispose()
      sky.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      labelRenderer.domElement.remove()
      disposeSurfaces()
      disposeMaterials()
      disposeTextures()
    },
  }
}

export function webglAvailable() {
  try {
    const c = document.createElement('canvas')
    return Boolean(window.WebGL2RenderingContext && c.getContext('webgl2'))
  } catch {
    return false
  }
}
