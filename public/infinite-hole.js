/**
 * Infinite Hole — Vanilla JS / Three.js port
 * Background animation for QuickSnap
 */

import * as THREE from 'three';

const SHIFT0 = 3;
const LOOK_AT = new THREE.Vector3(0, 0, 1);
const NEAR = 1;
const FAR = 1000;
const SPEED_REFERENCE = 50;
const MAX_DT = 0.05;
const MAX_DPR = 2;
const MAX_COLORS = 8;

const DEFAULT_CAMERA = { cameraHeight: 6, perspective: 60 };
const DEFAULT_HOLE = { layers: 2, depth: 100, falloff: 2 };
const DEFAULT_WAVE = { wave: 100, ripple: 100 };
const DEFAULT_INTERACTION = { hoverSpeed: 160, clickPulse: 160, transition: { type: 'spring', duration: 0.6 } };

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function parseColor(input, fallback) {
  if (!input) return fallback;
  const s = input.trim();
  if (s[0] === '#') {
    const hex = s.slice(1);
    const short = hex.length === 3 || hex.length === 4;
    const long = hex.length === 6 || hex.length === 8;
    if (!short && !long) return fallback;
    const grab = (i) => short
      ? parseInt(hex[i] + hex[i], 16)
      : parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    const r = grab(0), g = grab(1), b = grab(2);
    if ([r, g, b].some(Number.isNaN)) return fallback;
    return new THREE.Color(r / 255, g / 255, b / 255);
  }
  const rgb = s.match(/rgba?\(([^)]+)\)/i);
  if (rgb) {
    const parts = rgb[1].split(',').map(Number);
    if (parts.length >= 3 && !parts.some(Number.isNaN)) {
      return new THREE.Color(parts[0] / 255, parts[1] / 255, parts[2] / 255);
    }
  }
  return fallback;
}

const vertexShader = \
  varying vec2 vUv;
  varying float vLayer;
  void main() {
    vUv = uv;
    vLayer = instanceLayer;
    vec3 pos = position;
    pos.x += sin(vLayer * 3.14159 * 2.0 + time * 0.5) * 0.02;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
\;

const fragmentShader = \
  uniform float time;
  uniform float speed;
  uniform float spin;
  uniform float distance;
  uniform float thickness;
  uniform float falloff;
  uniform float wave;
  uniform float ripple;
  uniform float layers;
  uniform vec2 mouse;
  uniform float clickPulse;
  uniform vec3 colorA;
  uniform vec3 colorB;
  uniform vec3 bgColor;
  varying vec2 vUv;
  varying float vLayer;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }

  float fbm(vec2 p, int octaves) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 6; i++) {
      if (i >= octaves) break;
      value += amplitude * noise(p);
      p *= 2.0;
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    float layerNorm = vLayer / max(layers - 1.0, 1.0);
    float layerDepth = layerNorm * distance;

    vec2 uv = vUv * 2.0 - 1.0;
    float r = length(uv);
    float a = atan(uv.y, uv.x);

    float spinFactor = spin * 0.01;
    a += time * spinFactor * (1.0 - layerNorm * 0.5);

    float waveFreq = wave * 0.01;
    float waveOffset = sin(r * waveFreq * 10.0 - time * speed * 0.1 + layerNorm * 3.14159 * 2.0) * thickness * 0.5;

    float rippleFreq = ripple * 0.01;
    float rippleOffset = sin(r * rippleFreq * 20.0 - time * speed * 0.05) * thickness * 0.3;

    float mouseInfluence = 0.0;
    if (mouse.x != 0.0 || mouse.y != 0.0) {
      vec2 mouseUv = mouse * 2.0 - 1.0;
      float mdist = length(uv - mouseUv);
      mouseInfluence = smoothstep(0.8, 0.0, mdist) * thickness * 0.8;
    }

    float pulse = clickPulse * smoothstep(1.0, 0.0, r) * (1.0 - layerNorm * 0.5);

    float holeEdge = r - (0.15 + layerDepth * 0.005 + waveOffset + rippleOffset + mouseInfluence + pulse);
    float edgeFade = smoothstep(-thickness * 0.05, thickness * 0.05, holeEdge);

    float depthFade = pow(1.0 - layerNorm, falloff);
    float alpha = (1.0 - edgeFade) * depthFade * (0.3 + 0.7 * (1.0 - layerNorm));

    vec3 color = mix(colorA, colorB, layerNorm + sin(time * 0.5 + layerNorm * 6.28) * 0.1);

    vec3 finalColor = mix(bgColor, color, alpha);
    gl_FragColor = vec4(finalColor, alpha);
  }
\;

export function createInfiniteHole(canvas, options = {}) {
  const {
    background = '#050507',
    color = '#7c3aed',
    colors,
    colorSpread = 0.5,
    columns = 40,
    rows = 40,
    thickness = 0.8,
    speed = 1,
    spin = 0,
    distance = 100,
    camera = {},
    hole = {},
    waveGroup = {},
    interaction = {},
  } = options;

  const cameraConfig = { ...DEFAULT_CAMERA, ...camera };
  const holeConfig = { ...DEFAULT_HOLE, ...hole };
  const waveConfig = { ...DEFAULT_WAVE, ...waveGroup };
  const interactionConfig = { ...DEFAULT_INTERACTION, ...interaction };

  const bgColor = parseColor(background, new THREE.Color(0.02, 0.02, 0.04));
  const mainColor = parseColor(color, new THREE.Color(0.49, 0.36, 0.92));
  
  let colorA = mainColor.clone();
  let colorB = mainColor.clone().offsetHSL(0.15, 0, 0.2);
  
  if (colors && colors.length >= 2) {
    colorA = parseColor(colors[0], mainColor);
    colorB = parseColor(colors[1], mainColor);
  } else if (colors && colors.length === 1) {
    colorA = parseColor(colors[0], mainColor);
    colorB = colorA.clone().offsetHSL(0.15, 0, 0.2);
  }

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(bgColor, 1);

  const scene = new THREE.Scene();

  const aspect = window.innerWidth / window.innerHeight;
  const fov = cameraConfig.perspective;
  const camera = new THREE.PerspectiveCamera(fov, aspect, NEAR, FAR);
  camera.position.set(0, cameraConfig.cameraHeight, 0);
  camera.lookAt(LOOK_AT.x, LOOK_AT.y, LOOK_AT.z);

  const layers = clamp(holeConfig.layers, 1, 20);
  const depth = holeConfig.depth;
  const falloff = holeConfig.falloff;

  const geometry = new THREE.PlaneGeometry(2, 2, columns - 1, rows - 1);
  const instancedGeometry = new THREE.InstancedBufferGeometry().copy(geometry);
  instancedGeometry.instanceCount = layers;

  const layerArray = new Float32Array(layers);
  for (let i = 0; i < layers; i++) layerArray[i] = i;
  instancedGeometry.setAttribute('instanceLayer', new THREE.InstancedBufferAttribute(layerArray, 1));

  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 },
      speed: { value: speed / SPEED_REFERENCE },
      spin: { value: spin },
      distance: { value: depth },
      thickness: { value: thickness },
      falloff: { value: falloff },
      wave: { value: waveConfig.wave },
      ripple: { value: waveConfig.ripple },
      layers: { value: layers },
      mouse: { value: new THREE.Vector2(0, 0) },
      clickPulse: { value: 0 },
      colorA: { value: colorA },
      colorB: { value: colorB },
      bgColor: { value: bgColor },
    },
  });

  const mesh = new THREE.Mesh(instancedGeometry, material);
  mesh.rotation.x = -Math.PI / 2;
  scene.add(mesh);

  const mouse = new THREE.Vector2(0, 0);
  let targetMouse = new THREE.Vector2(0, 0);
  let clickPulse = 0;
  let clickPulseTarget = 0;

  function onPointerMove(event) {
    targetMouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    targetMouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
  }

  function onClick() {
    clickPulseTarget = 1;
  }

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('click', onClick);

  let lastTime = performance.now();
  let animationId = null;

  function animate(currentTime) {
    const dt = Math.min((currentTime - lastTime) / 1000, MAX_DT);
    lastTime = currentTime;

    material.uniforms.time.value += dt * speed;

    mouse.lerp(targetMouse, clamp(interactionConfig.hoverSpeed * dt * 0.01, 0, 1));
    material.uniforms.mouse.value.copy(mouse);

    clickPulse += (clickPulseTarget - clickPulse) * clamp(interactionConfig.clickPulse * dt * 0.01, 0, 1);
    material.uniforms.clickPulse.value = clickPulse;
    if (clickPulseTarget > 0) clickPulseTarget *= 0.95;
    if (clickPulse < 0.01) clickPulseTarget = 0;

    renderer.render(scene, camera);
    animationId = requestAnimationFrame(animate);
  }

  function onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR));
  }

  window.addEventListener('resize', onResize);

  animationId = requestAnimationFrame(animate);

  return {
    destroy() {
      cancelAnimationFrame(animationId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('click', onClick);
      window.removeEventListener('resize', onResize);
      geometry.dispose();
      instancedGeometry.dispose();
      material.dispose();
      renderer.dispose();
    },
    setSpeed(v) { material.uniforms.speed.value = v / SPEED_REFERENCE; },
    setSpin(v) { material.uniforms.spin.value = v; },
    setColors(a, b) {
      material.uniforms.colorA.value.set(a);
      material.uniforms.colorB.value.set(b);
    },
  };
}

if (typeof window !== 'undefined') {
  window.createInfiniteHole = createInfiniteHole;
}

export default createInfiniteHole;
