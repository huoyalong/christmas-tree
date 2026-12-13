import * as THREE from "three";
import { LIGHT_COLORS, type TreeParams } from "./params";
import { mulberry32, type Rng } from "./rng";

export interface TreeBuild {
  group: THREE.Group;
  tiers: THREE.Mesh[];
  trunk: THREE.Mesh;
  ornaments: THREE.InstancedMesh;
  ornamentTotal: number;
  topper: THREE.Group;
  lights: THREE.Points;
  lightMat: THREE.ShaderMaterial;
}

interface Tier {
  base: number;
  h: number;
  r: number;
  grad: number;
}

let glowTex: THREE.Texture | null = null;
function getGlowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const size = 128;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.5)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  glowTex = new THREE.CanvasTexture(cv);
  return glowTex;
}

let flareTex: THREE.Texture | null = null;
function getFlareTexture(): THREE.Texture {
  if (flareTex) return flareTex;
  const s = 256;
  const c = s / 2;
  const cv = document.createElement("canvas");
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const core = ctx.createRadialGradient(c, c, 0, c, c, s * 0.2);
    core.addColorStop(0, "rgba(255,255,255,0.95)");
    core.addColorStop(0.4, "rgba(255,255,255,0.35)");
    core.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, s, s);
    const ray = (squared: boolean): void => {
      ctx.save();
      ctx.translate(c, c);
      if (squared) ctx.scale(1, 0.07);
      else ctx.scale(0.07, 1);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.5);
      g.addColorStop(0, "rgba(255,255,255,0.95)");
      g.addColorStop(0.25, "rgba(255,255,255,0.5)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(-c, -c, s, s);
      ctx.restore();
    };
    ray(true);
    ray(false);
  }
  flareTex = new THREE.CanvasTexture(cv);
  return flareTex;
}

/** 枝叶层：带下垂枝梢的锥面，逐面独立明暗，并按灯泡位置烤入辉光。 */
function makeTierGeometry(
  t: Tier,
  segs: number,
  rng: Rng,
  low: THREE.Color,
  high: THREE.Color,
  spots: { x: number; y: number; z: number; c: THREE.Color }[],
  glowStrength: number
): THREE.BufferGeometry {
  const lobes = Math.max(6, Math.round(segs / 2));
  const rings = 3;
  const droop = Math.min(t.h * 0.14, t.r * 0.16);
  const rows: number[][] = [];
  for (let j = 1; j <= rings; j++) {
    const k = j / rings;
    const row: number[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const tip = 0.5 - 0.5 * Math.cos(a * lobes);
      const noise = 1 + rng.range(-0.075, 0.075) * k;
      const rr = t.r * k * noise * (1 + 0.05 * tip * k);
      const yy = t.h * (1 - k) - droop * tip * k * k * rng.range(0.8, 1.2);
      row.push(Math.cos(a) * rr, yy, Math.sin(a) * rr);
    }
    rows.push(row);
  }
  const apex = [0, t.h, 0];

  const pos: number[] = [];
  const col: number[] = [];
  const glo: number[] = [];
  const base = new THREE.Color();
  const shade = new THREE.Color();
  const glow = new THREE.Color();
  const tri = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): void => {
    base.copy(low).lerp(high, t.grad * 0.6);
    const lift = 0.92 + rng.next() * 0.2;
    shade.copy(base).multiplyScalar(lift);
    glow.setRGB(0, 0, 0);
    const mx = (ax + bx + cx) / 3;
    const my = (ay + by + cy) / 3 + t.base;
    const mz = (az + bz + cz) / 3;
    for (const s of spots) {
      const dx = s.x - mx;
      const dy = s.y - my;
      const dz = s.z - mz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 0.42) continue;
      const w = glowStrength * Math.exp(-d2 / 0.035);
      glow.r += s.c.r * w;
      glow.g += s.c.g * w;
      glow.b += s.c.b * w;
    }
    // 灯光照亮的是树叶本身，必须乘以树叶颜色，否则暖光会把绿叶染成土黄
    glow.r *= Math.min(shade.r * 2.2, 0.5) + 0.05;
    glow.g *= Math.min(shade.g * 2.2, 0.5) + 0.05;
    glow.b *= Math.min(shade.b * 2.2, 0.5) + 0.05;
    for (const [x, y, z] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
      pos.push(x, y, z);
      col.push(shade.r, shade.g, shade.b);
      glo.push(glow.r, glow.g, glow.b);
    }
  };

  const r0 = rows[0];
  for (let i = 0; i < segs; i++) {
    const n = (i + 1) % segs;
    tri(apex[0], apex[1], apex[2], r0[n * 3], r0[n * 3 + 1], r0[n * 3 + 2], r0[i * 3], r0[i * 3 + 1], r0[i * 3 + 2]);
  }
  for (let j = 0; j < rings - 1; j++) {
    const a = rows[j];
    const b = rows[j + 1];
    for (let i = 0; i < segs; i++) {
      const n = (i + 1) % segs;
      tri(a[i * 3], a[i * 3 + 1], a[i * 3 + 2], b[i * 3], b[i * 3 + 1], b[i * 3 + 2], b[n * 3], b[n * 3 + 1], b[n * 3 + 2]);
      tri(a[i * 3], a[i * 3 + 1], a[i * 3 + 2], b[n * 3], b[n * 3 + 1], b[n * 3 + 2], a[n * 3], a[n * 3 + 1], a[n * 3 + 2]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("aGlow", new THREE.Float32BufferAttribute(glo, 3));
  return geo;
}

function patchFoliage(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aGlow;\nvarying vec3 vGlow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGlow;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;");
  };
}

function shiny(color: string, emissive: number, env: THREE.Texture | null): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    emissive: color,
    emissiveIntensity: emissive,
    metalness: 0.35,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMap: env,
    envMapIntensity: 0.9,
    flatShading: true,
  });
}

function makeStar(color: string, env: THREE.Texture | null): THREE.Mesh {
  const shape = new THREE.Shape();
  const outer = 0.3;
  const inner = 0.13;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const rad = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 });
  geo.center();
  const mesh = new THREE.Mesh(geo, shiny(color, 1.1, env));
  return mesh;
}

function makeSnowflake(color: string, env: THREE.Texture | null): THREE.Group {
  const g = new THREE.Group();
  const mat = shiny(color, 1.2, env);
  const arm = new THREE.BoxGeometry(0.66, 0.04, 0.04);
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(arm, mat);
    m.rotation.z = (i / 3) * Math.PI;
    g.add(m);
  }
  const tip = new THREE.OctahedronGeometry(0.05, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const m = new THREE.Mesh(tip, mat);
    m.position.set(Math.cos(a) * 0.33, Math.sin(a) * 0.33, 0);
    g.add(m);
  }
  g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), mat));
  return g;
}

export function buildTree(p: TreeParams, env: THREE.Texture | null = null): TreeBuild {
  const rng = mulberry32(p.seed ^ 0x51ed270b);
  const place = mulberry32(p.seed ^ 0x9e3779b9);
  const group = new THREE.Group();
  const theme = p.theme;

  const trunkH = 0.2 + p.height * 0.03;
  const foliageH = p.height - trunkH;
  const n = p.tiers;
  const step = foliageH / (n - 1 + 1.7);
  const maxR = 1.15 * p.widthScale * (0.78 + 0.22 * (p.height / 4));
  const profile = rng.range(0.8, 1.25);
  const radii: number[] = [];
  for (let i = 0; i < n; i++) radii.push(maxR * Math.pow(1 - i / n, profile));

  const tiers: Tier[] = [];
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    const v = last ? 0 : Math.min(0.58, radii[i + 1] / radii[i] - 0.04);
    tiers.push({ base: trunkH * 0.5 + i * step, h: last ? step * 1.7 : step / (1 - v), r: radii[i], grad: n === 1 ? 1 : i / (n - 1) });
  }
  const top = tiers[n - 1].base + tiers[n - 1].h;
  const radiusAt = (y: number): number => {
    let r = 0;
    for (const t of tiers) {
      const v = t.r * (1 - (y - t.base) / t.h);
      if (y >= t.base && v > r) r = v;
    }
    return r;
  };

  // 灯泡位置先算，树冠要按它烤辉光
  const palette = LIGHT_COLORS[p.lightColor].colors.map((c) => new THREE.Color(c));
  const spots: { x: number; y: number; z: number; k: number; c: THREE.Color }[] = [];
  if (p.lightStyle === "spiral") {
    const turns = rng.range(4, 6.5) * p.lightDensity * (n / 5 + 0.5);
    const count = Math.round(turns * 44);
    const y0 = tiers[0].base + 0.14;
    const y1 = top - 0.5;
    const phase = rng.range(0, Math.PI * 2);
    for (let k = 0; k < count; k++) {
      const t = count === 1 ? 0 : k / (count - 1);
      const y = y0 + t * (y1 - y0);
      const a = phase + t * turns * Math.PI * 2;
      const r = radiusAt(y) + 0.085;
      spots.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, k: t, c: palette[k % palette.length] });
    }
  } else {
    const perRing = Math.round(26 * p.lightDensity);
    let index = 0;
    const all = tiers.length * perRing * 2;
    for (const t of tiers) {
      for (const frac of [0.26, 0.74]) {
        const y = t.base + frac * step;
        const start = rng.range(0, Math.PI * 2);
        for (let j = 0; j < perRing; j++) {
          const a = start + (j / perRing) * Math.PI * 2;
          const r = radiusAt(y) + 0.085;
          spots.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, k: index / all, c: palette[j % palette.length] });
          index++;
        }
      }
    }
  }

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.17, trunkH, 8),
    new THREE.MeshStandardMaterial({ color: "#5b3a24", roughness: 0.9, flatShading: true })
  );
  trunk.position.y = trunkH / 2;
  group.add(trunk);

  const foliageLow = new THREE.Color(theme.foliage[0]);
  const foliageHigh = new THREE.Color(theme.foliage[theme.foliage.length - 1]);
  const glowStrength = 0.5;
  const foliageMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, flatShading: true, envMap: env, envMapIntensity: 0.12 });
  patchFoliage(foliageMat);
  const segs = p.segments;
  const tierMeshes: THREE.Mesh[] = [];
  for (const t of tiers) {
    const mesh = new THREE.Mesh(makeTierGeometry(t, segs, rng, foliageLow, foliageHigh, spots, glowStrength), foliageMat);
    mesh.position.y = t.base;
    group.add(mesh);
    tierMeshes.push(mesh);
  }

  const weights = tiers.map((t) => t.r * t.r);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const pickTier = (): Tier => {
    let x = place.next() * weightSum;
    for (let i = 0; i < tiers.length; i++) {
      x -= weights[i];
      if (x <= 0) return tiers[i];
    }
    return tiers[0];
  };

  const ornamentTotal = Math.round((20 + n * 5) * (window.innerWidth < 420 ? 0.9 : 1));
  const ornaments = new THREE.InstancedMesh(new THREE.SphereGeometry(0.066, 16, 12), new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.18, metalness: 0.2, clearcoat: 0.7, clearcoatRoughness: 0.08, envMap: env, envMapIntensity: 0.75 }), ornamentTotal);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const ornColors = theme.ornaments.map((c) => new THREE.Color(c).multiplyScalar(0.8));
  for (let i = 0; i < ornamentTotal; i++) {
    const t = pickTier();
    const frac = place.range(0.12, 0.88);
    const y = t.base + frac * Math.min(step, t.h * 0.8);
    const a = place.range(0, Math.PI * 2);
    const r = radiusAt(y) + 0.04;
    dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    dummy.scale.setScalar(place.range(0.85, 1.35));
    dummy.updateMatrix();
    ornaments.setMatrixAt(i, dummy.matrix);
    ornaments.setColorAt(i, color.copy(place.pick(ornColors)));
  }
  ornaments.instanceMatrix.needsUpdate = true;
  if (ornaments.instanceColor) ornaments.instanceColor.needsUpdate = true;
  group.add(ornaments);

  const lightGeo = new THREE.BufferGeometry();
  const pos = new Float32Array(spots.length * 3);
  const col = new Float32Array(spots.length * 3);
  const pha = new Float32Array(spots.length);
  const idx = new Float32Array(spots.length);
  spots.forEach((s, i) => {
    pos.set([s.x, s.y, s.z], i * 3);
    col.set(s.c.toArray(), i * 3);
    pha[i] = place.next();
    idx[i] = s.k;
  });
  lightGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  lightGeo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  lightGeo.setAttribute("aPhase", new THREE.BufferAttribute(pha, 1));
  lightGeo.setAttribute("aIndex", new THREE.BufferAttribute(idx, 1));

  const lightMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 1 },
      uMode: { value: p.lightMode },
      uPix: { value: 1 },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aPhase;
      attribute float aIndex;
      uniform float uTime;
      uniform float uReveal;
      uniform float uPix;
      uniform int uMode;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float b = 1.0;
        if (uMode == 1) {
          b = 0.55 + 0.45 * sin(uTime * 1.7);
        } else if (uMode == 2) {
          b = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(aIndex * 22.0 - uTime * 3.2), 4.0);
        } else if (uMode == 3) {
          b = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * (2.4 + aPhase * 3.0) + aPhase * 50.0), 8.0);
        }
        float r = clamp((uReveal - aIndex) * 9.0 + 0.15, 0.0, 1.0);
        vAlpha = b * r;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uPix * (18.0 + 10.0 * b) * (6.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        float core = 1.0 - smoothstep(0.0, 0.3, d);
        float halo = pow(1.0 - clamp(d, 0.0, 1.0), 2.2);
        vec3 col = mix(vColor, vec3(1.0), core * 0.6) * (core * 1.1 + halo * 0.45);
        gl_FragColor = vec4(col * vAlpha, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lights = new THREE.Points(lightGeo, lightMat);
  group.add(lights);

  const topper = new THREE.Group();
  if (p.topper === "star") topper.add(makeStar(theme.star, env));
  else topper.add(makeSnowflake(theme.star, env));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: new THREE.Color(theme.star), transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(0.7);
  topper.add(halo);
  const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: getFlareTexture(), color: new THREE.Color(theme.star), transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending }));
  flare.scale.setScalar(1.55);
  topper.add(flare);
  topper.position.y = top + 0.26;
  group.add(topper);

  return { group, tiers: tierMeshes, trunk, ornaments, ornamentTotal, topper, lights, lightMat };
}

export function disposeObject(root: THREE.Object3D): void {
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const m of list) {
      if (m instanceof THREE.Material && !seen.has(m)) {
        seen.add(m);
        m.dispose();
      }
    }
  });
}
