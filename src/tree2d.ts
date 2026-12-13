import { LIGHT_COLORS, type TreeParams } from "./params";
import { mulberry32, type Rng } from "./rng";

type RGB = [number, number, number];

interface Tier {
  t: number;
  b: number;
  r: number;
  droop: number;
}

interface Bulb {
  x: number;
  y: number;
  color: string;
  ph: number;
  size: number;
}

interface Spark {
  x: number;
  y: number;
  ph: number;
  size: number;
}

interface Flake {
  x: number;
  y0: number;
  v: number;
  size: number;
  a: number;
  ph: number;
  front: boolean;
}

interface SkyDot {
  x: number;
  y: number;
  r: number;
  a: number;
  ph: number;
}

export interface TreeLayout {
  top: number;
  height: number;
  maxW: number;
  cx?: number;
  topPx?: number;
  heightPx?: number;
}

const DEFAULT_LAYOUT: TreeLayout = { top: 0.165, height: 0.56, maxW: 0.94 };

const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const rgba = (c: RGB, a: number): string => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const css = (c: RGB, k: number): string =>
  `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function inTier(g: Tier, x: number, y: number): boolean {
  const u = (y - g.t) / (g.b - g.t);
  if (u < 0 || Math.abs(x) > g.r * u) return false;
  if (y <= g.b) return true;
  const q = (y - g.b) / g.droop;
  const xx = x / g.r;
  return xx * xx + q * q <= 1;
}

export class ParticleTree {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bg = document.createElement("canvas");
  private body = document.createElement("canvas");
  private sprites = new Map<string, HTMLCanvasElement>();
  private layout: TreeLayout;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private params: TreeParams | null = null;
  private key = "";
  private dirty = true;

  private tiers: Tier[] = [];
  private bulbs: Bulb[] = [];
  private sparks: Spark[] = [];
  private flakes: Flake[] = [];
  private sky: SkyDot[] = [];
  private halfW = 0.36;
  private S = 1;
  private cx = 0;
  private topY = 0;
  private baseY = 0;
  private glow: RGB = [255, 210, 122];
  private sparkColor = "#ffffff";
  private leafCount = 0;

  constructor(canvas: HTMLCanvasElement, layout: Partial<TreeLayout> = {}) {
    this.canvas = canvas;
    this.layout = { ...DEFAULT_LAYOUT, ...layout };
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D not supported");
    this.ctx = ctx;
  }

  setLayout(layout: Partial<TreeLayout>): void {
    this.layout = { ...this.layout, ...layout };
    this.dirty = true;
  }

  stats(): { leaves: number; bulbs: number; flakes: number } {
    return { leaves: this.leafCount, bulbs: this.bulbs.length, flakes: this.flakes.length };
  }

  setParams(p: TreeParams): void {
    this.params = p;
    const key = [
      p.seed, p.theme.id, p.tiers, p.height, p.widthScale, p.lightMode, p.lightColor,
      p.lightStyle, p.lightDensity.toFixed(4), p.topper, p.snow.toFixed(4),
    ].join("|");
    if (key !== this.key) {
      this.key = key;
      this.dirty = true;
    }
  }

  resize(w: number, h: number, dpr = 1): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.dpr = Math.min(dpr || 1, 2.5);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.dirty = true;
  }

  render(time: number, grow = 1): void {
    if (!this.params) return;
    if (this.dirty) {
      this.rebuild();
      this.dirty = false;
    }
    const ctx = this.ctx;
    const { w, h, S, cx, topY, baseY } = this;
    const g = clamp(grow, 0.0001, 1);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.drawImage(this.bg, 0, 0, w, h);

    ctx.fillStyle = "#ffffff";
    for (const s of this.sky) {
      ctx.globalAlpha = s.a * (0.5 + 0.5 * Math.sin(time * 1.4 + s.ph));
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }

    this.drawSnow(time, false);

    const energy = this.energy(time);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 1;
    const amb = ctx.createRadialGradient(cx, topY + S * 0.5, 0, cx, topY + S * 0.5, S * 0.95);
    amb.addColorStop(0, rgba(this.glow, 0.09 * g * energy));
    amb.addColorStop(1, rgba(this.glow, 0));
    ctx.fillStyle = amb;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, baseY + S * 0.03);
    ctx.scale(1, 0.2);
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, S * 0.72);
    pool.addColorStop(0, rgba(this.glow, 0.2 * g * energy));
    pool.addColorStop(1, rgba(this.glow, 0));
    ctx.fillStyle = pool;
    ctx.fillRect(-S, -S, S * 2, S * 2);
    ctx.restore();

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    if (g >= 0.999) {
      ctx.drawImage(this.body, 0, 0, w, h);
    } else {
      ctx.save();
      ctx.translate(cx, baseY);
      ctx.scale(g, g);
      ctx.drawImage(this.body, -cx, -baseY, w, h);
      ctx.restore();
    }

    ctx.globalCompositeOperation = "lighter";
    const mode = this.params.lightMode;
    for (const b of this.bulbs) {
      const start = 0.5 + 0.45 * (1 - b.y);
      const rv = smooth(start, start + 0.12, g);
      if (rv <= 0) continue;
      const a = rv * this.brightness(mode, b, time);
      if (a < 0.02) continue;
      const size = this.scale() * 0.4 * b.size * (0.8 + 0.25 * a);
      ctx.globalAlpha = a * 0.66;
      ctx.drawImage(this.sprite(`g:${b.color}`), cx + b.x * S - size / 2, topY + b.y * S - size / 2, size, size);
    }

    const spark = this.sprite(`g:${this.sparkColor}`);
    for (const s of this.sparks) {
      const tw = Math.pow(0.5 + 0.5 * Math.sin(time * 1.5 + s.ph), 8);
      if (tw < 0.03) continue;
      const size = this.scale() * 0.2 * s.size;
      ctx.globalAlpha = tw * 0.8 * g;
      ctx.drawImage(spark, cx + s.x * S - size / 2, topY + s.y * S - size / 2, size, size);
    }

    this.drawTopper(time, g);
    this.drawSnow(time, true);

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  private energy(time: number): number {
    switch (this.params?.lightMode) {
      case 1:
        return 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(time * 1.6));
      case 3:
        return 0.72;
      default:
        return 0.9;
    }
  }

  private brightness(mode: number, b: Bulb, t: number): number {
    switch (mode) {
      case 1:
        return 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(t * 1.6 + b.ph * 0.3));
      case 2: {
        const s = 0.5 + 0.5 * Math.sin(b.ph + b.y * 16 - t * 5);
        return 0.26 + 0.74 * s * s * s * s;
      }
      case 3:
        return 0.22 + 0.78 * smooth(-0.1, 0.5, Math.sin(t * (1.8 + b.ph * 0.5) + b.ph * 7));
      default:
        return 0.84 + 0.16 * Math.sin(t * 2.2 + b.ph);
    }
  }

  private drawSnow(time: number, front: boolean): void {
    const ctx = this.ctx;
    const { w, h } = this;
    const spr = this.sprite("s:#ffffff");
    ctx.globalCompositeOperation = "lighter";
    for (const f of this.flakes) {
      if (f.front !== front) continue;
      const y = ((f.y0 + f.v * time) % 1.1) * (h * 1.1) - h * 0.05;
      const x = f.x * w + Math.sin(time * 0.6 + f.ph) * w * 0.012;
      const size = this.scale() * 0.11 * f.size * (front ? 1 : 0.6);
      ctx.globalAlpha = f.a * (front ? 0.7 : 1);
      ctx.drawImage(spr, x - size / 2, y - size / 2, size, size);
    }
  }

  private drawTopper(time: number, g: number): void {
    const rv = smooth(0.82, 1, g);
    if (rv <= 0) return;
    const ctx = this.ctx;
    const p = this.params as TreeParams;
    const col = p.theme.star;
    const R = this.S * 0.058 * rv * (1 + 0.03 * Math.sin(time * 2.4));
    const x = this.cx;
    const y = this.topY - R * 0.55;

    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.5 * rv;
    const gs = R * 7;
    ctx.drawImage(this.sprite(`g:${col}`), x - gs / 2, y - gs / 2, gs, gs);
    ctx.globalAlpha = 0.55 * rv;
    const fs = R * 11;
    ctx.drawImage(this.sprite(`f:${col}`), x - fs / 2, y - fs / 2, fs, fs);

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = rv;
    if (p.topper === "star") {
      const grad = ctx.createRadialGradient(x, y, 0, x, y, R);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.45, col);
      grad.addColorStop(1, col);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? R * 0.44 : R;
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = R * 0.12;
      ctx.strokeStyle = col;
      ctx.stroke();
      ctx.fillStyle = grad;
      ctx.fill();
    } else {
      ctx.strokeStyle = "#ffffff";
      ctx.lineCap = "round";
      ctx.lineWidth = Math.max(1, R * 0.085);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 - Math.PI / 2;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx * R, y + dy * R);
        for (const k of [0.55, 0.8]) {
          const bx = x + dx * R * k;
          const by = y + dy * R * k;
          const len = R * 0.3 * (k < 0.7 ? 1 : 0.6);
          for (const side of [-1, 1]) {
            const ba = a + side * (Math.PI / 3);
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(ba) * len, by + Math.sin(ba) * len);
          }
        }
      }
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, R * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private sprite(key: string): HTMLCanvasElement {
    const cached = this.sprites.get(key);
    if (cached) return cached;
    const kind = key.charAt(0);
    const col = hex(key.slice(2));
    const size = kind === "f" ? 256 : 64;
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    const c = cv.getContext("2d") as CanvasRenderingContext2D;
    const m = size / 2;
    const grad = c.createRadialGradient(m, m, 0, m, m, m);
    if (kind === "g") {
      grad.addColorStop(0, rgba(mix(col, [255, 255, 255], 0.5), 1));
      grad.addColorStop(0.2, rgba(col, 1));
      grad.addColorStop(0.52, rgba(col, 0.42));
      grad.addColorStop(1, rgba(col, 0));
    } else if (kind === "s") {
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.55)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
    } else {
      grad.addColorStop(0, "rgba(255,255,255,0.95)");
      grad.addColorStop(0.08, rgba(col, 0.7));
      grad.addColorStop(0.35, rgba(col, 0.12));
      grad.addColorStop(1, rgba(col, 0));
    }
    c.fillStyle = grad;
    c.fillRect(0, 0, size, size);
    if (kind === "f") {
      const line = (len: number, thick: number, alpha: number, angle: number): void => {
        c.save();
        c.translate(m, m);
        c.rotate(angle);
        const lg = c.createLinearGradient(-len / 2, 0, len / 2, 0);
        lg.addColorStop(0, rgba(col, 0));
        lg.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
        lg.addColorStop(1, rgba(col, 0));
        c.fillStyle = lg;
        c.fillRect(-len / 2, -thick / 2, len, thick);
        c.restore();
      };
      line(size * 0.98, 2.4, 0.95, 0);
      line(size * 0.98, 2.4, 0.95, Math.PI / 2);
      line(size * 0.5, 1.5, 0.5, Math.PI / 4);
      line(size * 0.5, 1.5, 0.5, -Math.PI / 4);
    }
    this.sprites.set(key, cv);
    return cv;
  }

  private scale(): number {
    return Math.pow(this.S, 0.6);
  }

  private inside(x: number, y: number): boolean {
    for (const g of this.tiers) if (inTier(g, x, y)) return true;
    return false;
  }

  private widthAt(y: number): number {
    return this.halfW * Math.pow(Math.max(y, 0.02), 0.92);
  }

  private rebuild(): void {
    const p = this.params;
    if (!p) return;
    const rng = mulberry32((p.seed ^ 0x51ed270b) >>> 0);
    const { w, h, layout } = this;
    const n = p.tiers;

    this.cx = w * (layout.cx ?? 0.5);
    this.halfW = clamp(0.36 * p.widthScale * (3.75 / p.height), 0.3, 0.52);
    this.S = Math.min((layout.heightPx ?? h * layout.height) / 1.09, (w * layout.maxW) / (2 * this.halfW));
    this.topY = layout.topPx ?? h * layout.top;
    this.baseY = this.topY + this.S;
    this.glow = hex(p.theme.glow);
    this.sparkColor = css(hex(p.theme.foliage[2]), 1.7);

    const step = 1 / (n - 1 + 1.9);
    this.tiers = [];
    for (let i = 0; i < n; i++) {
      const t = i * step;
      const b = t + step * 1.9;
      const r = this.halfW * Math.pow(b, 0.92);
      this.tiers.push({ t, b, r, droop: Math.min(step * 1.9 * 0.24, r * 0.45) });
    }

    this.bakeBackground(rng);
    this.bakeBody(rng);
    this.bakeLights(rng);

    this.flakes = [];
    const flakeCount = Math.round(p.snow * 90);
    for (let i = 0; i < flakeCount; i++) {
      const front = rng.next() < 0.45;
      this.flakes.push({
        x: rng.next(),
        y0: rng.next(),
        v: front ? rng.range(0.07, 0.13) : rng.range(0.03, 0.07),
        size: front ? rng.range(0.8, 1.5) : rng.range(0.4, 0.75),
        a: front ? rng.range(0.35, 0.6) : rng.range(0.45, 0.8),
        ph: rng.range(0, Math.PI * 2),
        front,
      });
    }

    this.sky = [];
    const horizon = this.baseY + this.S * 0.035;
    for (let i = 0; i < 110; i++) {
      this.sky.push({
        x: rng.range(0, w),
        y: rng.range(0, horizon * 0.8),
        r: rng.range(0.6, 1.6),
        a: rng.range(0.25, 0.95),
        ph: rng.range(0, Math.PI * 2),
      });
    }
  }

  private bakeBackground(rng: Rng): void {
    const p = this.params as TreeParams;
    const { w, h, dpr, S, cx, baseY, halfW } = this;
    this.bg.width = Math.round(w * dpr);
    this.bg.height = Math.round(h * dpr);
    const c = this.bg.getContext("2d") as CanvasRenderingContext2D;
    c.scale(dpr, dpr);

    const top = hex(p.theme.skyTop);
    const bottom = hex(p.theme.skyBottom);
    const horizon = mix(bottom, [255, 255, 255], 0.12);
    const hy = baseY + S * 0.035;
    const white: RGB = [255, 255, 255];

    const sky = c.createLinearGradient(0, 0, 0, hy);
    sky.addColorStop(0, rgba(top, 1));
    sky.addColorStop(0.55, rgba(mix(top, bottom, 0.75), 1));
    sky.addColorStop(0.88, rgba(horizon, 1));
    sky.addColorStop(1, rgba(mix(horizon, white, 0.25), 1));
    c.fillStyle = sky;
    c.fillRect(0, 0, w, hy + 1);

    if (p.theme.aurora) this.bakeAurora(c);

    const ground = c.createLinearGradient(0, hy, 0, h);
    ground.addColorStop(0, rgba(mix(horizon, white, 0.3), 1));
    ground.addColorStop(0.35, rgba(horizon, 1));
    ground.addColorStop(1, rgba(mix(bottom, white, 0.07), 1));
    c.fillStyle = ground;
    c.fillRect(0, hy, w, h - hy);

    const fir = mix(bottom, [0, 0, 0], 0.5);
    for (let i = 0; i < 16; i++) {
      const x = rng.range(0, w);
      const fh = h * rng.range(0.025, 0.055);
      if (Math.abs(x - cx) < S * halfW * 1.15) continue;
      c.fillStyle = rgba(fir, rng.range(0.7, 1));
      for (let k = 0; k < 3; k++) {
        const kk = k / 3;
        const yy = hy - fh * kk;
        const ww = fh * 0.55 * (1 - kk * 0.5);
        c.beginPath();
        c.moveTo(x, yy - fh * 0.55);
        c.lineTo(x - ww, yy);
        c.lineTo(x + ww, yy);
        c.closePath();
        c.fill();
      }
    }
  }

  private bakeAurora(c: CanvasRenderingContext2D): void {
    const { w, h } = this;
    const cols = [hex("#3ef0b0"), hex("#6a7dff"), hex("#ff6ec7")];
    const rad = Math.min(w, h * 1.5) * 0.07;
    c.globalCompositeOperation = "lighter";
    for (let r = 0; r < 3; r++) {
      const yb = h * (0.035 + r * 0.03);
      const amp = h * 0.035;
      const a = cols[r % 3];
      const b = cols[(r + 1) % 3];
      for (let i = 0; i <= 60; i++) {
        const f = i / 60;
        const x = f * w;
        const y = yb + Math.sin(f * 5 + r * 2) * amp + Math.sin(f * 11 + r) * amp * 0.4;
        const col = mix(a, b, f);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, rad);
        g.addColorStop(0, rgba(col, 0.05));
        g.addColorStop(1, rgba(col, 0));
        c.save();
        c.translate(x, y);
        c.scale(1, 0.32);
        c.fillStyle = g;
        c.fillRect(-rad, -rad, rad * 2, rad * 2);
        c.restore();
      }
    }
    c.globalCompositeOperation = "source-over";
  }

  private bakeBody(rng: Rng): void {
    const p = this.params as TreeParams;
    const { w, h, dpr, S, cx, topY } = this;
    this.body.width = Math.round(w * dpr);
    this.body.height = Math.round(h * dpr);
    const c = this.body.getContext("2d") as CanvasRenderingContext2D;
    c.scale(dpr, dpr);

    const fol = p.theme.foliage.map(hex);
    const n = this.tiers.length;
    const su = S < 220 ? 0.016 : 0.008;
    const spots: { x: number; y: number }[] = [];
    let count = 0;

    this.tiers.forEach((g, i) => {
      const base = mix(fol[2], fol[0], n === 1 ? 0 : i / (n - 1));
      const area = g.r * (g.b + g.droop - g.t);
      const target = Math.round((area / (su * su)) * 0.95);
      for (let k = 0; k < target; k++) {
        const x = rng.range(-g.r, g.r);
        const y = rng.range(g.t, g.b + g.droop);
        if (!inTier(g, x, y)) continue;
        let hidden = false;
        for (let j = 0; j < i; j++) {
          if (inTier(this.tiers[j], x, y)) {
            hidden = true;
            break;
          }
        }
        if (hidden) continue;

        const u = (y - g.t) / (g.b - g.t);
        const side = g.r * u - Math.abs(x);
        const bottom = y > g.b ? (1 - Math.hypot(x / g.r, (y - g.b) / g.droop)) * g.r : side;
        const edge = Math.min(side, bottom);
        let k1 = 1.14 - 0.2 * u;
        if (edge < g.r * 0.05) {
          k1 *= 1.38;
        } else {
          for (let j = 0; j < i; j++) {
            const up = this.tiers[j];
            const q = (y - up.b) / up.droop;
            if (q <= 0) continue;
            const d = (Math.hypot(x / up.r, q) - 1) * up.r;
            if (d < 0.03) {
              k1 *= 0.5;
              break;
            }
          }
        }
        k1 *= rng.range(0.84, 1.12);
        const d = su * S * rng.range(0.6, 1.05) * 0.62;
        c.fillStyle = css(base, k1);
        c.beginPath();
        c.arc(cx + x * S, topY + y * S, d, 0, Math.PI * 2);
        c.fill();
        spots.push({ x, y });
        count++;
      }
    });
    this.leafCount = count;

    this.sparks = [];
    const sparkCount = Math.min(240, spots.length);
    for (let i = 0; i < sparkCount; i++) {
      const s = spots[rng.int(0, spots.length - 1)];
      this.sparks.push({ x: s.x, y: s.y, ph: rng.range(0, Math.PI * 2), size: rng.range(0.6, 1.2) });
    }

    const orn = p.theme.ornaments.map(hex);
    const placed: { x: number; y: number }[] = [];
    const ornTarget = Math.round(12 + n * 3);
    for (let tries = 0; tries < 4000 && placed.length < ornTarget; tries++) {
      const y = rng.range(0.1, 1);
      const wAt = this.widthAt(y);
      const x = rng.range(-wAt, wAt);
      if (!this.inside(x, y)) continue;
      if (placed.some((q) => Math.hypot(q.x - x, q.y - y) < 0.075)) continue;
      placed.push({ x, y });
      const col = orn[rng.int(0, orn.length - 1)];
      const colHex = p.theme.ornaments[rng.int(0, orn.length - 1)];
      const r = S * 0.014 * rng.range(0.85, 1.2);
      const px = cx + x * S;
      const py = topY + y * S;
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = 0.3;
      const gs = r * 4.2;
      c.drawImage(this.sprite(`g:${colHex}`), px - gs / 2, py - gs / 2, gs, gs);
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
      const grad = c.createRadialGradient(px - r * 0.35, py - r * 0.35, r * 0.1, px, py, r);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.3, rgba(col, 1));
      grad.addColorStop(1, css(col, 0.45));
      c.fillStyle = grad;
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fill();
    }

    const last = this.tiers[n - 1];
    const tw = S * 0.03;
    const ty = topY + S * (1 + last.droop * 0.5);
    const th = S * 0.078;
    const tg = c.createLinearGradient(cx - tw, 0, cx + tw, 0);
    tg.addColorStop(0, "#2e1c10");
    tg.addColorStop(0.45, "#6b452a");
    tg.addColorStop(1, "#2e1c10");
    c.fillStyle = tg;
    c.fillRect(cx - tw, ty, tw * 2, th);
  }

  private bakeLights(rng: Rng): void {
    const p = this.params as TreeParams;
    const palette = LIGHT_COLORS[p.lightColor]?.colors ?? ["#ffd27a", "#fff0c2"];
    const base = 280 * p.lightDensity * (0.62 + 0.38 * (this.halfW / 0.36));
    const count = Math.round(p.lightStyle === "spiral" ? base * 0.62 : base);
    this.bulbs = [];
    const push = (x: number, y: number): void => {
      const color = palette.length > 2 ? palette[rng.int(0, palette.length - 1)] : rng.next() < 0.82 ? palette[0] : palette[1] ?? palette[0];
      this.bulbs.push({ x, y, color, ph: rng.range(0, Math.PI * 2), size: rng.range(0.75, 1.2) });
    };

    if (p.lightStyle === "spiral") {
      const turns = 5 + p.tiers * 1.2;
      for (let k = 0; k < count; k++) {
        const f = (k + 0.5) / count;
        const y = Math.pow(f, 0.92);
        const x = this.widthAt(y) * Math.sin(f * turns * Math.PI * 2) * 0.9 + rng.range(-0.012, 0.012);
        const yy = clamp(y + rng.range(-0.012, 0.012), 0, 1.05);
        if (this.inside(x, yy)) push(x, yy);
      }
    } else {
      for (let tries = 0; tries < count * 20 && this.bulbs.length < count; tries++) {
        const y = Math.pow(rng.next(), 0.85);
        const wAt = this.widthAt(y);
        const x = rng.range(-wAt, wAt) * 1.03;
        if (!this.inside(x, y)) continue;
        const edge = Math.abs(x) / wAt;
        if (rng.next() > 0.3 + 0.7 * edge * edge) continue;
        push(x, y);
      }
    }
  }
}
