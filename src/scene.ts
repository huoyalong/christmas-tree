import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildTree, disposeObject, type TreeBuild } from "./tree";
import { type TreeParams } from "./params";
import { mulberry32 } from "./rng";

export interface SceneDeps {
  onGrown?: () => void;
}

const SKY_VERT = `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SKY_FRAG = `
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  varying vec3 vPos;
  void main() {
    float h = normalize(vPos).y;
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.26, h));
    col = mix(col, uTop, smoothstep(0.1, 0.7, h));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const AURORA_VERT = `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.y += sin(uv.x * 5.0 + uTime * 0.3) * 1.3 + sin(uv.x * 11.0 - uTime * 0.2) * 0.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const AURORA_FRAG = `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
    float x = vUv.x;
    float edge = 0.3 + 0.07 * sin(x * 9.0 + uTime * 0.3) + 0.04 * sin(x * 21.0 - uTime * 0.17);
    float y = clamp((vUv.y - edge) / (1.0 - edge), 0.0, 1.0);
    float body = smoothstep(0.0, 0.08, y) * pow(1.0 - y, 1.6);
    float band = 0.2 + 0.8 * pow(0.5 + 0.5 * sin(x * 61.0 + uTime * 0.25 + sin(x * 9.0 + uTime * 0.1) * 2.0), 2.5);
    float band2 = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(x * 14.0 + uTime * 0.2 + sin(x * 3.0 + uTime * 0.1) * 1.5), 2.0);
    float fadeX = smoothstep(0.0, 0.2, x) * smoothstep(1.0, 0.8, x);
    vec3 col = mix(uColorA, uColorB, x + 0.2 * sin(uTime * 0.2));
    gl_FragColor = vec4(col * body * band * band2 * fadeX * uAlpha, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

let softDot: THREE.Texture | null = null;
function getSoftDot(): THREE.Texture {
  if (softDot) return softDot;
  const s = 64;
  const cv = document.createElement("canvas");
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.5, "rgba(255,255,255,0.85)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  softDot = new THREE.CanvasTexture(cv);
  return softDot;
}

const easeOutBack = (x: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const easeOutCubic = (x: number): number => 1 - Math.pow(1 - x, 3);
const between = (g: number, a: number, b: number): number => Math.min(1, Math.max(0, (g - a) / (b - a)));

export class TreeScene {
  readonly lowEnd: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer | null = null;
  private container: HTMLElement;
  private deps: SceneDeps;
  private resizeObs: ResizeObserver;
  private env: THREE.Texture | null = null;

  private skyMat: THREE.ShaderMaterial;
  private groundMat: THREE.MeshStandardMaterial;
  private props = new THREE.Group();
  private aurora = new THREE.Group();
  private auroraMats: THREE.ShaderMaterial[] = [];
  private glowLight: THREE.PointLight;
  private snow: THREE.Points | null = null;
  private snowBase: Float32Array = new Float32Array(0);
  private snowSpeed: Float32Array = new Float32Array(0);
  private snowPhase: Float32Array = new Float32Array(0);
  private treeHolder = new THREE.Group();
  private build: TreeBuild | null = null;
  private topperY = 0;

  private params: TreeParams | null = null;
  private growStart = 0;
  private growMs = 2000;
  private grown = true;
  private time = 0;
  private last = 0;
  private raf = 0;
  private zoom = 1;
  private zoomWide = 1;
  private lateral = 0;
  private shift = 0;

  constructor(container: HTMLElement, deps: SceneDeps = {}) {
    this.container = container;
    this.deps = deps;
    const nav = navigator as Navigator & { deviceMemory?: number };
    this.lowEnd = (nav.hardwareConcurrency || 4) <= 4 || (nav.deviceMemory || 8) <= 3;
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.lowEnd, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.lowEnd ? 1.5 : 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    if (!this.lowEnd) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    const el = this.renderer.domElement;
    el.style.display = "block";
    el.style.width = "100%";
    el.style.height = "100%";
    el.style.touchAction = "none";
    container.appendChild(el);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.controls = new OrbitControls(this.camera, el);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 22;
    this.controls.minPolarAngle = 0.5;
    this.controls.maxPolarAngle = 1.5;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.7;

    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color("#04081a") },
        uMid: { value: new THREE.Color("#0c1838") },
        uHorizon: { value: new THREE.Color("#142a58") },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 24, 12), this.skyMat));

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.scene.add(new THREE.HemisphereLight(new THREE.Color("#7f9fd8"), new THREE.Color("#0a1020"), 0.6));
    const moon = new THREE.DirectionalLight(new THREE.Color("#fff0d8"), 1.35);
    moon.position.set(4, 9, 6);
    moon.castShadow = true;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.left = -6;
    moon.shadow.camera.right = 6;
    moon.shadow.camera.top = 8;
    moon.shadow.camera.bottom = -2;
    moon.shadow.camera.near = 1;
    moon.shadow.camera.far = 30;
    moon.shadow.bias = -0.0005;
    this.scene.add(moon);
    const rim = new THREE.DirectionalLight(new THREE.Color("#6fa8ff"), 1.0);
    rim.position.set(-5, 6, -8);
    this.scene.add(rim);
    this.glowLight = new THREE.PointLight(new THREE.Color("#ffd27a"), 2, 7, 2);
    this.glowLight.position.set(0, 1.6, 2.2);
    this.scene.add(this.glowLight);

    this.groundMat = new THREE.MeshStandardMaterial({ color: "#22335a", roughness: 0.95 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.scene.add(this.buildStars());
    this.buildAurora();
    this.scene.add(this.aurora);
    this.scene.add(this.props);
    this.scene.add(this.treeHolder);

    if (!this.lowEnd) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.5, 1.0));
      this.composer.addPass(new OutputPass());
    }

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private applySize(w: number, h: number, dpr: number): void {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
  }

  private renderFrame(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private buildStars(): THREE.Points {
    const rng = mulberry32(20261225);
    const count = this.lowEnd ? 350 : 700;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const y = rng.range(0.06, 1);
      const rad = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * rad * 60, y * 60, Math.sin(a) * rad * 60], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: new THREE.Color("#ffffff"), size: 0.16, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false, fog: false })
    );
  }

  private buildAurora(): void {
    const geo = new THREE.PlaneGeometry(130, 16, 160, 1);
    const defs = [
      { a: "#38f5a8", b: "#7b6cff", y: 8, z: 40, alpha: 0.3 },
      { a: "#ff6ec7", b: "#3ef0d0", y: 11, z: 46, alpha: 0.14 },
    ];
    for (const d of defs) {
      for (let k = 0; k < 3; k++) {
        const rot = (k / 3) * Math.PI * 2;
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uAlpha: { value: d.alpha },
            uColorA: { value: new THREE.Color(d.a) },
            uColorB: { value: new THREE.Color(d.b) },
          },
          vertexShader: AURORA_VERT,
          fragmentShader: AURORA_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.y = rot;
        mesh.position.set(-Math.sin(rot) * d.z, d.y, -Math.cos(rot) * d.z);
        this.auroraMats.push(mat);
        this.aurora.add(mesh);
      }
    }
  }

  setParams(p: TreeParams, fast: boolean): void {
    this.params = p;
    const t = p.theme;
    const horizon = new THREE.Color(t.skyBottom);
    const mid = horizon.clone().lerp(new THREE.Color(t.skyTop), 0.6);
    (this.skyMat.uniforms.uTop.value as THREE.Color).set(t.skyTop);
    (this.skyMat.uniforms.uMid.value as THREE.Color).copy(mid);
    (this.skyMat.uniforms.uHorizon.value as THREE.Color).copy(horizon);
    this.scene.fog = new THREE.Fog(horizon.clone(), 13, 42);
    this.groundMat.color.copy(horizon).lerp(new THREE.Color(t.ground), 0.09);
    this.glowLight.color.set(t.glow);
    this.glowLight.position.set(0, p.height * 0.5, p.widthScale * 2.4);
    this.glowLight.intensity = 2.2 * p.height * p.height / 16;
    this.aurora.visible = t.aurora;

    disposeObject(this.props);
    this.props.clear();
    this.buildProps(p);

    if (this.build) {
      this.treeHolder.remove(this.build.group);
      disposeObject(this.build.group);
    }
    this.build = buildTree(p, this.env);
    this.topperY = this.build.topper.position.y;
    this.treeHolder.add(this.build.group);
    this.build.lightMat.uniforms.uPix.value = this.renderer.getPixelRatio();

    this.buildSnow(p.snow);
    this.frame();
    this.growMs = fast ? 1500 : 2400;
    this.growStart = performance.now();
    this.grown = false;
    this.applyGrowth(0);
  }

  private buildProps(p: TreeParams): void {
    const rng = mulberry32(p.seed ^ 0x7f4a7c15);
    const theme = p.theme;
    const snowMat = new THREE.MeshStandardMaterial({ color: new THREE.Color("#c9d8ee"), roughness: 0.95 });
    const firMat = new THREE.MeshStandardMaterial({ color: new THREE.Color("#123a46"), roughness: 0.9, flatShading: true });
    const firs = 7;
    for (let i = 0; i < firs; i++) {
      const a = (i / firs) * Math.PI * 2 + rng.range(-0.35, 0.35);
      const dist = rng.range(4.6, 8.5);
      const s = rng.range(0.55, 1.25);
      const fir = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5 * s * (1 - k * 0.26), 0.9 * s, 7), firMat);
        cone.position.y = (0.5 + k * 0.42) * s;
        fir.add(cone);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3 * s * (1 - k * 0.26), 0.36 * s, 7), snowMat);
        cap.position.y = (0.8 + k * 0.42) * s;
        fir.add(cap);
      }
      fir.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      fir.rotation.y = rng.range(0, 3);
      this.props.add(fir);
    }
    const gifts = rng.int(3, 5);
    const maxR = 1.15 * p.widthScale * (0.78 + 0.22 * (p.height / 4));
    for (let i = 0; i < gifts; i++) {
      const a = rng.range(0, Math.PI * 2);
      const dist = rng.next() < 0.5 ? rng.range(0.8, 0.98) : rng.range(1.25, 1.6);
      const s = rng.range(0.26, 0.42);
      const box = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(s, s * 0.8, s),
        new THREE.MeshStandardMaterial({ color: rng.pick(theme.gift), roughness: 0.6 })
      );
      body.position.y = s * 0.4;
      const ribbon = new THREE.Mesh(
        new THREE.BoxGeometry(s * 1.02, s * 0.82, s * 0.16),
        new THREE.MeshStandardMaterial({ color: theme.star, roughness: 0.4, metalness: 0.3 })
      );
      ribbon.position.y = s * 0.4;
      const ribbon2 = ribbon.clone();
      ribbon2.rotation.y = Math.PI / 2;
      body.castShadow = true;
      box.add(body, ribbon, ribbon2);
      box.position.set(Math.cos(a) * dist * maxR, 0, Math.sin(a) * dist * maxR);
      box.rotation.y = rng.range(0, Math.PI);
      this.props.add(box);
    }
  }

  private buildSnow(amount: number): void {
    if (this.snow) {
      this.scene.remove(this.snow);
      this.snow.geometry.dispose();
      (this.snow.material as THREE.Material).dispose();
      this.snow = null;
    }
    const count = Math.round((this.lowEnd ? 320 : 700) * Math.min(1.3, Math.max(0.15, amount)));
    const rng = mulberry32(1234567);
    const pos = new Float32Array(count * 3);
    this.snowBase = new Float32Array(count * 2);
    this.snowSpeed = new Float32Array(count);
    this.snowPhase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const rad = Math.sqrt(rng.next()) * 6.5;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      pos.set([x, rng.range(0, 16), z], i * 3);
      this.snowBase.set([x, z], i * 2);
      this.snowSpeed[i] = rng.range(0.5, 1.3);
      this.snowPhase[i] = rng.range(0, Math.PI * 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.snow = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: new THREE.Color("#ffffff"), size: 0.055, map: getSoftDot(), alphaTest: 0.02, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false })
    );
    this.scene.add(this.snow);
  }

  setShift(fraction: number, zoom = 1, lateral = 0, zoomWide = zoom): void {
    this.shift = fraction;
    this.lateral = lateral;
    this.zoom = zoom;
    this.zoomWide = zoomWide;
    this.frame();
  }

  private applyShift(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    if (Math.abs(this.shift) < 0.001 && Math.abs(this.lateral) < 0.001) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, this.lateral * w, this.shift * h, w, h);
  }

  private fitDistance(aspect: number, zoom: number): number {
    if (!this.params) return 8;
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    const h = this.params.height + 0.6;
    const r = this.params.widthScale * 1.3;
    return Math.max((zoom * this.zoom) * h * 0.62 / half, (zoom * this.zoomWide) * (r * 2) / (2 * half * aspect));
  }

  private frame(): void {
    if (!this.params) return;
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const aspect = w / h;
    this.camera.aspect = aspect;
    const dist = this.fitDistance(aspect, 1);
    const target = new THREE.Vector3(0, this.params.height * 0.47, 0);
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.14, 1);
    dir.normalize();
    this.camera.position.copy(target).addScaledVector(dir, dist);
    this.controls.target.copy(target);
    this.controls.update();
    this.applyShift();
  }

  private resize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.applySize(w, h, this.renderer.getPixelRatio());
    this.frame();
  }

  private applyGrowth(g: number): void {
    const b = this.build;
    if (!b) return;
    const n = b.tiers.length;
    const tg = between(g, 0, 0.14);
    b.trunk.scale.set(0.3 + 0.7 * easeOutCubic(tg), easeOutBack(tg), 0.3 + 0.7 * easeOutCubic(tg));
    b.tiers.forEach((tier, i) => {
      const start = 0.08 + (i / Math.max(1, n - 1)) * 0.42;
      const t = between(g, start, start + 0.26);
      tier.scale.set(0.25 + 0.75 * easeOutCubic(t), Math.max(0.001, easeOutBack(t)), 0.25 + 0.75 * easeOutCubic(t));
    });
    b.ornaments.count = Math.round(b.ornamentTotal * easeOutCubic(between(g, 0.42, 0.66)));
    b.lightMat.uniforms.uReveal.value = between(g, 0.56, 0.86);
    b.topper.scale.setScalar(Math.max(0.001, easeOutBack(between(g, 0.84, 0.95))));
  }

  private tick = (now: number): void => {
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.time += dt;
    if (this.build) {
      if (!this.grown) {
        const g = Math.min(1, (now - this.growStart) / this.growMs);
        this.applyGrowth(g);
        if (g >= 1) {
          this.grown = true;
          this.deps.onGrown?.();
        }
      }
      this.build.lightMat.uniforms.uTime.value = this.time;
      this.build.topper.quaternion.copy(this.camera.quaternion);
      this.build.topper.position.y = this.topperY + Math.sin(this.time * 1.4) * 0.025;
    }
    if (this.snow) {
      const pos = this.snow.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - this.snowSpeed[i] * dt;
        if (y < 0) y += 16;
        pos.setXYZ(i, this.snowBase[i * 2] + Math.sin(this.time * 0.6 + this.snowPhase[i]) * 0.5, y, this.snowBase[i * 2 + 1]);
      }
      pos.needsUpdate = true;
    }
    for (const m of this.auroraMats) m.uniforms.uTime.value = this.time;
    this.controls.update();
    this.renderFrame();
    this.raf = requestAnimationFrame(this.tick);
  };

  snapshot(aspect: number, shift: number): HTMLCanvasElement {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const dpr = this.renderer.getPixelRatio();
    const long = 1440;
    const sw = Math.round(long * aspect);
    const sh = long;
    this.camera.aspect = aspect;
    this.camera.clearViewOffset();
    const dist = this.fitDistance(aspect, 0.92);
    const target = this.controls.target.clone();
    this.camera.position.set(0, target.y + dist * 0.14, dist);
    this.controls.update();
    this.camera.updateMatrixWorld();
    if (this.build) {
      this.build.topper.quaternion.copy(this.camera.quaternion);
      this.build.topper.position.y = this.topperY;
    }
    this.applySize(sw, sh, 1);
    this.camera.setViewOffset(sw, sh, 0, shift * sh, sw, sh);
    this.applyGrowth(1);
    this.renderFrame();
    const copy = document.createElement("canvas");
    copy.width = sw;
    copy.height = sh;
    copy.getContext("2d")?.drawImage(this.renderer.domElement, 0, 0);
    this.camera.clearViewOffset();
    this.applySize(w, h, dpr);
    this.camera.aspect = w / h;
    this.frame();
    return copy;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.controls.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
