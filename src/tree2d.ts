import { LIGHT_COLORS, type Silhouette, type TreeParams } from "./params";
import { mulberry32, type Rng } from "./rng";

type RGB = [number, number, number];

interface Tier {
  t: number;
  b: number;
  r: number;
  droop: number;
  /** 裙边的缺口深度（0 = 光滑弧线） */
  lob: number;
  lobes: number;
  /** 顶部圆角高度（单位与树高一致，0 = 尖顶） */
  cap: number;
  /** 裙边形状指数：2 = 半圆，>2 = 方鼓（云团感），<2 = 下垂尖 */
  pow: number;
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

interface Family {
  tierH: number;
  droopK: number;
  droopMax: number;
  lob: number;
  lobes: number;
  cap: number;
  /** 裙边形状指数，见 Tier.pow */
  pow: number;
  /** 边缘粒子向白色偏移的程度（积雪感） */
  white: number;
  /** 雪边宽度（相对于层宽） */
  snowBand: number;
  /** 整体向白色偏移（霜白叶色） */
  tint: number;
  halfW: [number, number];
}

const FAMILIES: Record<Silhouette, Family> = {
  tiered: { tierH: 1.9, droopK: 0.24, droopMax: 0.45, lob: 0, lobes: 0, cap: 0, pow: 2, white: 0, snowBand: 0.05, tint: 0, halfW: [0.3, 0.52] },
  // 蓬松云杉：层多、裙边方鼓带大缺口，像一朵朵云团堆上去
  fluffy: { tierH: 1.25, droopK: 0.8, droopMax: 0.85, lob: 0.26, lobes: 6, cap: 0.1, pow: 2.6, white: 0.18, snowBand: 0.09, tint: 0, halfW: [0.36, 0.5] },
  // 雪压青松：裙边拉长成下垂的尖枝，边缘一圈白
  droop: { tierH: 1.35, droopK: 0.9, droopMax: 0.95, lob: 0.18, lobes: 7, cap: 0, pow: 1.35, white: 0.62, snowBand: 0.08, tint: 0, halfW: [0.36, 0.5] },
  // 银白杉：细高、层密，整棵带霜
  fir: { tierH: 1.45, droopK: 0.3, droopMax: 0.4, lob: 0.07, lobes: 5, cap: 0, pow: 2, white: 0.5, snowBand: 0.07, tint: 0.24, halfW: [0.2, 0.28] },
  // 圆冠灌木：矮胖、大圆顶
  bush: { tierH: 1.25, droopK: 0.5, droopMax: 0.6, lob: 0.1, lobes: 9, cap: 0.34, pow: 2.1, white: 0, snowBand: 0.05, tint: 0, halfW: [0.5, 0.62] },
};

const ORNAMENT_STYLE = { balls: 0, candy: 1, icicle: 2, mix: 3 } as const;
const SCENE = { night: 0, aurora: 1, cabin: 2, city: 3, lake: 4, moon: 5 } as const;
const WHITE: RGB = [255, 255, 255];
const CANDY_RED = "#d7263d";
const ICICLE = "#bfe9ff";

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

/** 圆角矩形路径。不用 ctx.roundRect，旧版 iOS 的内嵌浏览器没有它。 */
function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.lineTo(x + w - rr, y);
  c.arc(x + w - rr, y + rr, rr, -Math.PI / 2, 0);
  c.lineTo(x + w, y + h - rr);
  c.arc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2);
  c.lineTo(x + rr, y + h);
  c.arc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI);
  c.lineTo(x, y + rr);
  c.arc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5);
  c.closePath();
}

function halfWidth(g: Tier, y: number): number {
  const u = (y - g.t) / (g.b - g.t);
  let half = g.r * u;
  if (g.cap > 0 && y < g.t + g.cap) {
    const k = (g.t + g.cap - y) / g.cap;
    half *= Math.sqrt(Math.max(0, 1 - k * k));
  }
  return half;
}

/** 裙边在角度 theta 处允许的半径（相对于层宽，1 = 光滑椭圆） */
function skirtLimit(g: Tier, theta: number): number {
  return 1 + g.lob * Math.cos(g.lobes * theta);
}

/** 点 (xx, q)（已按层宽归一）在裙边内的充裕程度：0 = 正好在边上，正 = 在内，负 = 在外 */
function skirtRoom(g: Tier, xx: number, q: number): number {
  const lim = skirtLimit(g, Math.atan2(q, xx));
  return (Math.pow(Math.abs(xx), g.pow) + Math.pow(q, g.pow)) ** (1 / g.pow) - lim;
}

function inTier(g: Tier, x: number, y: number): boolean {
  if (y < g.t || Math.abs(x) > halfWidth(g, y)) return false;
  if (y <= g.b) return true;
  return skirtRoom(g, x / g.r, (y - g.b) / g.droop) <= 0;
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
  private horizon = 0;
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
      p.seed, p.theme.id, p.family, p.tiers, p.height, p.widthScale, p.lightMode, p.lightColor,
      p.lightStyle, p.lightDensity.toFixed(4), p.topper, p.snow.toFixed(4), p.foliage.join(), p.scene, p.ornament,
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
    const { w, h, S, cx, topY, baseY, horizon } = this;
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
    const lake = this.params.scene === SCENE.lake;
    for (const b of this.bulbs) {
      const start = 0.5 + 0.45 * (1 - b.y);
      const rv = smooth(start, start + 0.12, g);
      if (rv <= 0) continue;
      const a = rv * this.brightness(mode, b, time);
      if (a < 0.02) continue;
      const size = this.scale() * 0.4 * b.size * (0.8 + 0.25 * a);
      const spr = this.sprite(`g:${b.color}`);
      const px = cx + b.x * S;
      const py = topY + b.y * S;
      ctx.globalAlpha = a * 0.66;
      ctx.drawImage(spr, px - size / 2, py - size / 2, size, size);
      if (lake) {
        const ry = 2 * horizon - py;
        if (ry < h) {
          ctx.globalAlpha = a * 0.2;
          ctx.drawImage(spr, px - size / 2, ry - size * 0.3, size, size * 0.6);
        }
      }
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
    const kind = p.topper;
    const col = kind === "bell" ? "#f5c451" : kind === "bow" ? "#e0303c" : kind === "moon" ? "#f6f1dc" : p.theme.star;
    const pulse = 1 + 0.03 * Math.sin(time * 2.4);
    const R = this.S * (kind === "bell" ? 0.07 : 0.06) * rv * pulse;
    const x = this.cx;
    const y = this.topY - R * (kind === "bow" ? 0.5 : kind === "bell" ? 0.22 : 0.55);

    ctx.globalCompositeOperation = "lighter";
    const gs = R * 7;
    ctx.globalAlpha = 0.5 * rv;
    ctx.drawImage(this.sprite(`g:${col}`), x - gs / 2, y - gs / 2, gs, gs);
    if (kind === "star" || kind === "snowflake") {
      const fs = R * 11;
      ctx.globalAlpha = 0.55 * rv;
      ctx.drawImage(this.sprite(`f:${col}`), x - fs / 2, y - fs / 2, fs, fs);
    }

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = rv;
    if (kind === "star") this.paintStar(ctx, x, y, R, col);
    else if (kind === "snowflake") this.paintSnowflake(ctx, x, y, R);
    else if (kind === "bow") this.paintBow(ctx, x, y, R, col);
    else if (kind === "bell") this.paintBell(ctx, x, y, R);
    else {
      const ms = R * 2.4;
      ctx.drawImage(this.sprite(`m:${col}`), x - ms / 2, y - ms / 2, ms, ms);
    }
  }

  private paintStar(ctx: CanvasRenderingContext2D, x: number, y: number, R: number, col: string): void {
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
  }

  private paintSnowflake(ctx: CanvasRenderingContext2D, x: number, y: number, R: number): void {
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

  private paintBow(ctx: CanvasRenderingContext2D, x: number, y: number, R: number, col: string): void {
    const base = hex(col);
    const dark = css(base, 0.62);
    const loop = (dir: number, fill: string): void => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + dir * R * 1.35, y - R * 1.2, x + dir * R * 1.85, y + R * 0.9, x + dir * R * 0.15, y + R * 0.4);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = Math.max(1, R * 0.07);
      ctx.strokeStyle = dark;
      ctx.stroke();
    };
    // 两条飘带
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + dir * R * 0.12, y + R * 0.25);
      ctx.lineTo(x + dir * R * 0.75, y + R * 1.45);
      ctx.lineTo(x + dir * R * 0.18, y + R * 1.25);
      ctx.lineTo(x - dir * R * 0.02, y + R * 0.5);
      ctx.closePath();
      ctx.fillStyle = dark;
      ctx.fill();
    }
    loop(-1, css(base, 0.92));
    loop(1, css(base, 1.1));
    // 中间的结
    const kg = ctx.createLinearGradient(x, y - R * 0.4, x, y + R * 0.4);
    kg.addColorStop(0, "#ffffff");
    kg.addColorStop(0.4, col);
    kg.addColorStop(1, dark);
    roundRect(ctx, x - R * 0.28, y - R * 0.4, R * 0.56, R * 0.8, R * 0.14);
    ctx.fillStyle = kg;
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = Math.max(1, R * 0.06);
    ctx.stroke();
  }

  private paintBell(ctx: CanvasRenderingContext2D, x: number, y: number, R: number): void {
    const body = ctx.createLinearGradient(x - R, 0, x + R, 0);
    body.addColorStop(0, "#b9882a");
    body.addColorStop(0.35, "#ffe9a3");
    body.addColorStop(0.6, "#f5c451");
    body.addColorStop(1, "#a9761f");
    ctx.beginPath();
    ctx.moveTo(x - R * 0.95, y + R * 0.75);
    ctx.bezierCurveTo(x - R * 0.5, y + R * 0.5, x - R * 0.52, y - R * 0.55, x - R * 0.3, y - R * 0.7);
    ctx.quadraticCurveTo(x, y - R * 0.95, x + R * 0.3, y - R * 0.7);
    ctx.bezierCurveTo(x + R * 0.52, y - R * 0.55, x + R * 0.5, y + R * 0.5, x + R * 0.95, y + R * 0.75);
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = "rgba(90,60,10,0.55)";
    ctx.lineWidth = Math.max(1, R * 0.06);
    ctx.stroke();
    // 挂环
    ctx.beginPath();
    ctx.arc(x, y - R * 0.92, R * 0.17, 0, Math.PI * 2);
    ctx.stroke();
    // 铃口
    roundRect(ctx, x - R * 1.02, y + R * 0.7, R * 2.04, R * 0.3, R * 0.15);
    ctx.fillStyle = "#d9a63a";
    ctx.fill();
    ctx.stroke();
    // 铃舌
    ctx.beginPath();
    ctx.arc(x, y + R * 1.12, R * 0.23, 0, Math.PI * 2);
    ctx.fillStyle = "#b9882a";
    ctx.fill();
    ctx.stroke();
    // 高光
    ctx.beginPath();
    ctx.ellipse(x - R * 0.45, y - R * 0.1, R * 0.11, R * 0.36, 0.25, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fill();
  }

  private sprite(key: string): HTMLCanvasElement {
    const cached = this.sprites.get(key);
    if (cached) return cached;
    const kind = key.charAt(0);
    const col = hex(key.slice(2));
    const size = kind === "f" ? 256 : 128;
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    const c = cv.getContext("2d") as CanvasRenderingContext2D;
    const m = size / 2;
    if (kind === "m") {
      // 月牙：先画满月，再用另一圆挖掉一块（在独立小画布上做，不影响主画面）
      c.fillStyle = key.slice(2);
      c.beginPath();
      c.arc(m, m, m * 0.86, 0, Math.PI * 2);
      c.fill();
      c.globalCompositeOperation = "destination-out";
      c.beginPath();
      c.arc(m + m * 0.42, m - m * 0.14, m * 0.76, 0, Math.PI * 2);
      c.fill();
      this.sprites.set(key, cv);
      return cv;
    }
    const grad = c.createRadialGradient(m, m, 0, m, m, m);
    if (kind === "g") {
      grad.addColorStop(0, rgba(mix(col, WHITE, 0.5), 1));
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
    const fam = FAMILIES[p.family] ?? FAMILIES.tiered;

    this.cx = w * (layout.cx ?? 0.5);
    this.halfW = clamp(0.36 * p.widthScale * (3.75 / p.height), fam.halfW[0], fam.halfW[1]);
    this.S = Math.min((layout.heightPx ?? h * layout.height) / 1.09, (w * layout.maxW) / (2 * this.halfW));
    this.topY = layout.topPx ?? h * layout.top;
    this.baseY = this.topY + this.S;
    this.horizon = this.baseY + this.S * 0.035;
    this.glow = hex(p.theme.glow);
    this.sparkColor = css(hex(p.foliage[2]), 1.7);

    const step = 1 / (n - 1 + fam.tierH);
    this.tiers = [];
    for (let i = 0; i < n; i++) {
      const t = i * step;
      const b = t + step * fam.tierH;
      const r = this.halfW * Math.pow(b, 0.92);
      let droop = Math.max(0.004, Math.min(step * fam.tierH * fam.droopK, r * fam.droopMax));
      // 最底一层下垂封顶：枝条不能把树干和地面埋掉
      if (i === n - 1) droop = Math.min(droop, 0.05);
      this.tiers.push({
        t,
        b,
        r,
        droop,
        lob: fam.lob,
        lobes: fam.lobes,
        cap: i === 0 ? fam.cap : 0,
        pow: fam.pow,
      });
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
    const starCount = p.scene === SCENE.moon ? 60 : 110;
    for (let i = 0; i < starCount; i++) {
      this.sky.push({
        x: rng.range(0, w),
        y: rng.range(0, this.horizon * 0.8),
        r: rng.range(0.6, 1.6),
        a: rng.range(0.25, 0.95),
        ph: rng.range(0, Math.PI * 2),
      });
    }
  }

  private bakeBackground(rng: Rng): void {
    const p = this.params as TreeParams;
    const { w, h, dpr, S, cx, halfW, horizon } = this;
    this.bg.width = Math.round(w * dpr);
    this.bg.height = Math.round(h * dpr);
    const c = this.bg.getContext("2d") as CanvasRenderingContext2D;
    c.scale(dpr, dpr);
    const hy = horizon;

    const top = hex(p.theme.skyTop);
    const bottom = hex(p.theme.skyBottom);
    const horizonCol = mix(bottom, WHITE, 0.12);

    const sky = c.createLinearGradient(0, 0, 0, hy);
    sky.addColorStop(0, rgba(top, 1));
    sky.addColorStop(0.55, rgba(mix(top, bottom, 0.75), 1));
    sky.addColorStop(0.88, rgba(horizonCol, 1));
    sky.addColorStop(1, rgba(mix(horizonCol, WHITE, 0.25), 1));
    c.fillStyle = sky;
    c.fillRect(0, 0, w, hy + 1);

    if (p.scene === SCENE.aurora) this.bakeAurora(c);
    if (p.scene === SCENE.moon) this.bakeMoon(c, rng);

    if (p.scene === SCENE.lake) {
      const water = c.createLinearGradient(0, hy, 0, h);
      water.addColorStop(0, rgba(mix(horizonCol, WHITE, 0.2), 1));
      water.addColorStop(0.3, rgba(mix(bottom, WHITE, 0.06), 1));
      water.addColorStop(1, rgba(mix(bottom, [0, 0, 0], 0.35), 1));
      c.fillStyle = water;
      c.fillRect(0, hy, w, h - hy);
    } else {
      const ground = c.createLinearGradient(0, hy, 0, h);
      ground.addColorStop(0, rgba(mix(horizonCol, WHITE, 0.3), 1));
      ground.addColorStop(0.35, rgba(horizonCol, 1));
      ground.addColorStop(1, rgba(mix(bottom, WHITE, 0.07), 1));
      c.fillStyle = ground;
      c.fillRect(0, hy, w, h - hy);
    }

    if (p.scene === SCENE.cabin) this.bakeCabin(c, rng);
    if (p.scene === SCENE.city) this.bakeCity(c, rng);

    const fir = mix(bottom, [0, 0, 0], 0.5);
    const firCount = p.scene === SCENE.city ? 6 : 16;
    for (let i = 0; i < firCount; i++) {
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
    // 三条挂下来的光帘：绿主帘最低最亮，蓝紫帘在其上方，粉色帘最高最淡
    const bands = [
      { col: hex("#3ef0b0"), y: 0.105, len: 0.17, amp: 0.03, ph: 0, alpha: 0.16 },
      { col: hex("#6a7dff"), y: 0.165, len: 0.2, amp: 0.04, ph: 2.1, alpha: 0.13 },
      { col: hex("#ff6ec7"), y: 0.035, len: 0.09, amp: 0.018, ph: 4.2, alpha: 0.09 },
    ];
    const topAt = (b: (typeof bands)[number], f: number): number =>
      h * b.y + Math.sin(f * 4.2 + b.ph) * h * b.amp + Math.sin(f * 9.1 + b.ph * 1.7) * h * b.amp * 0.35;
    const N = 48;
    c.globalCompositeOperation = "lighter";
    // 底色：很淡的一条条光带
    for (const b of bands) {
      c.beginPath();
      for (let i = 0; i <= N; i++) c.lineTo((i / N) * w, topAt(b, i / N));
      for (let i = N; i >= 0; i--) {
        const f = i / N;
        const s = Math.sin(f * 6.5 + b.ph * 2.3);
        c.lineTo(f * w, topAt(b, f) + h * b.len * (0.55 + 0.45 * s * s));
      }
      c.closePath();
      const g = c.createLinearGradient(0, h * (b.y - b.amp), 0, h * (b.y + b.len + b.amp));
      g.addColorStop(0, rgba(b.col, 0));
      g.addColorStop(0.12, rgba(b.col, b.alpha));
      g.addColorStop(1, rgba(b.col, 0));
      c.fillStyle = g;
      c.fill();
    }
    // 幕丝：一根根竖向的细光柱，上亮下暗，长短不一。
    // 粗细跟着「间距」走而不是跟着屏宽走，否则宽屏上叠成一堵过曝的光墙。
    const rng = mulberry32(0x0a120);
    for (const b of bands) {
      const count = Math.max(18, Math.round(w / 8));
      const gap = w / count;
      for (let i = 0; i < count; i++) {
        const f = (i + rng.next()) / count;
        const len = h * b.len * rng.range(0.45, 1.15);
        const thick = gap * rng.range(0.6, 1.5);
        const x = f * w;
        const y = topAt(b, f) + len * 0.42;
        const rad = Math.max(thick, len * 0.75);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, rad);
        g.addColorStop(0, rgba(b.col, b.alpha * rng.range(1.6, 3.2)));
        g.addColorStop(1, rgba(b.col, 0));
        c.save();
        c.translate(x, y);
        c.scale(thick / rad, (len * 0.75) / rad);
        c.fillStyle = g;
        c.fillRect(-rad, -rad, rad * 2, rad * 2);
        c.restore();
      }
    }
    c.globalCompositeOperation = "source-over";
  }

  private bakeMoon(c: CanvasRenderingContext2D, rng: Rng): void {
    const { w, h } = this;
    const R = Math.min(w, h) * 0.045;
    const x = (rng.next() < 0.5 ? 0.17 : 0.83) * w;
    const y = h * 0.14;
    const glow = c.createRadialGradient(x, y, R * 0.6, x, y, R * 5.5);
    glow.addColorStop(0, "rgba(255,246,214,0.34)");
    glow.addColorStop(0.4, "rgba(255,240,200,0.1)");
    glow.addColorStop(1, "rgba(255,240,200,0)");
    c.fillStyle = glow;
    c.fillRect(x - R * 6, y - R * 6, R * 12, R * 12);
    const disc = c.createRadialGradient(x - R * 0.3, y - R * 0.3, R * 0.1, x, y, R);
    disc.addColorStop(0, "#fffdf2");
    disc.addColorStop(1, "#e9dfb9");
    c.fillStyle = disc;
    c.beginPath();
    c.arc(x, y, R, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(120,110,70,0.13)";
    for (const [dx, dy, rr] of [[-0.3, 0.15, 0.22], [0.25, -0.25, 0.16], [0.3, 0.35, 0.12], [-0.05, -0.45, 0.09]]) {
      c.beginPath();
      c.arc(x + dx * R, y + dy * R, rr * R, 0, Math.PI * 2);
      c.fill();
    }
  }

  private bakeCabin(c: CanvasRenderingContext2D, rng: Rng): void {
    const p = this.params as TreeParams;
    const { w, S, cx, halfW, horizon } = this;
    const bottom = hex(p.theme.skyBottom);
    let side = rng.next() < 0.5 ? -1 : 1;
    const hw = S * 0.23;
    const hh = S * 0.13;
    const wall = css(mix(bottom, [0, 0, 0], 0.62), 1);
    const y0 = horizon + 1;
    // 小屋贴在树旁：先按随机一侧算位置，放不下就换到更空的一侧，最后夹在画面内（被树挡到一部分没关系，树在前面）
    const reach = S * halfW + hw * 0.62 + S * 0.05;
    const roomL = cx - reach - w * 0.05;
    const roomR = w * 0.95 - (cx + reach);
    if (side < 0 && roomL < 0) side = 1;
    if (side > 0 && roomR < 0) side = -1;
    const x = clamp(cx + side * reach, w * 0.045 + hw * 0.62, w * 0.955 - hw * 0.62);
    c.fillStyle = wall;
    c.fillRect(x - hw / 2, y0 - hh, hw, hh);
    // 烟囱
    c.fillRect(x + hw * 0.22, y0 - hh - hh * 0.62, hw * 0.11, hh * 0.5);
    // 屋顶与积雪
    c.beginPath();
    c.moveTo(x - hw * 0.62, y0 - hh);
    c.lineTo(x, y0 - hh - hh * 0.72);
    c.lineTo(x + hw * 0.62, y0 - hh);
    c.closePath();
    c.fillStyle = css(mix(bottom, [0, 0, 0], 0.45), 1);
    c.fill();
    c.lineJoin = "round";
    c.lineCap = "round";
    c.strokeStyle = "rgba(255,255,255,0.82)";
    c.lineWidth = S * 0.014;
    c.beginPath();
    c.moveTo(x - hw * 0.62, y0 - hh - S * 0.004);
    c.lineTo(x, y0 - hh - hh * 0.72 - S * 0.004);
    c.lineTo(x + hw * 0.62, y0 - hh - S * 0.004);
    c.stroke();
    // 窗
    const ws = hh * 0.34;
    for (const wx of [x - hw * 0.3, x + hw * 0.08]) {
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = 0.55;
      const gs = ws * 3.2;
      c.drawImage(this.sprite("g:#ffd98a"), wx - gs / 2 + ws / 2, y0 - hh * 0.62 - gs / 2 + ws / 2, gs, gs);
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
      c.fillStyle = "#ffd98a";
      c.fillRect(wx, y0 - hh * 0.62, ws, ws);
      c.strokeStyle = "rgba(40,26,10,0.8)";
      c.lineWidth = Math.max(1, S * 0.004);
      c.beginPath();
      c.moveTo(wx + ws / 2, y0 - hh * 0.62);
      c.lineTo(wx + ws / 2, y0 - hh * 0.62 + ws);
      c.moveTo(wx, y0 - hh * 0.62 + ws / 2);
      c.lineTo(wx + ws, y0 - hh * 0.62 + ws / 2);
      c.stroke();
    }
    // 门
    c.fillStyle = "rgba(20,12,4,0.85)";
    c.fillRect(x - hw * 0.07, y0 - hh * 0.52, hw * 0.14, hh * 0.52);
    // 炊烟
    c.fillStyle = "rgba(220,228,240,0.2)";
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      c.beginPath();
      c.arc(x + hw * 0.275 + Math.sin(t * 4) * hw * 0.08, y0 - hh - hh * 1.12 - t * hh * 0.9, hw * 0.04 + t * hw * 0.06, 0, Math.PI * 2);
      c.fill();
    }
  }

  private bakeCity(c: CanvasRenderingContext2D, rng: Rng): void {
    const p = this.params as TreeParams;
    const { w, h, horizon } = this;
    const bottom = hex(p.theme.skyBottom);
    const base = css(mix(bottom, [0, 0, 0], 0.42), 1);
    let x = -w * 0.02;
    while (x < w) {
      const bw = w * rng.range(0.028, 0.07);
      const bh = h * rng.range(0.04, 0.13);
      c.fillStyle = base;
      c.fillRect(x, horizon - bh, bw, bh + 1);
      const cell = Math.max(3, h * 0.006);
      for (let wy = horizon - bh + cell * 1.5; wy < horizon - cell * 2; wy += cell * 2.2) {
        for (let wx = x + cell * 1.2; wx < x + bw - cell * 1.5; wx += cell * 2.2) {
          if (rng.next() > 0.36) continue;
          c.fillStyle = rng.next() < 0.6 ? "rgba(255,217,138,0.85)" : "rgba(191,233,255,0.75)";
          c.fillRect(wx, wy, cell, cell * 1.2);
        }
      }
      x += bw + w * rng.range(0.004, 0.014);
    }
  }

  private bakeBody(rng: Rng): void {
    const p = this.params as TreeParams;
    const { w, h, dpr, S, cx, topY } = this;
    const fam = FAMILIES[p.family] ?? FAMILIES.tiered;
    this.body.width = Math.round(w * dpr);
    this.body.height = Math.round(h * dpr);
    const c = this.body.getContext("2d") as CanvasRenderingContext2D;
    c.scale(dpr, dpr);

    const fol = p.foliage.map(hex);
    const n = this.tiers.length;
    const su = S < 220 ? 0.016 : 0.008;
    const spots: { x: number; y: number }[] = [];
    let count = 0;

    this.tiers.forEach((g, i) => {
      const base = mix(mix(fol[2], fol[0], n === 1 ? 0 : i / (n - 1)), WHITE, fam.tint);
      const area = g.r * (g.b + g.droop * 1.2 - g.t);
      const target = Math.round((area / (su * su)) * 0.95);
      for (let k = 0; k < target; k++) {
        const x = rng.range(-g.r * 1.3, g.r * 1.3);
        const y = rng.range(g.t, g.b + g.droop * 1.25);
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
        const side = halfWidth(g, y) - Math.abs(x);
        let bottom = side;
        if (y > g.b) bottom = skirtRoom(g, x / g.r, (y - g.b) / g.droop) * g.r;
        const edge = Math.min(side, bottom);
        let k1 = 1.14 - 0.2 * u;
        let snow = 0;
        if (edge < g.r * fam.snowBand) {
          snow = fam.white;
          // 雪边本身已偏白，提亮幅度收着点，免得大面积发白过曝
          k1 *= snow > 0 ? 1.16 : 1.38;
          snow = fam.white;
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
        c.fillStyle = css(mix(base, WHITE, snow), k1);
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
      const s = spots[rng.int(0, Math.max(0, spots.length - 1))];
      this.sparks.push({ x: s.x, y: s.y, ph: rng.range(0, Math.PI * 2), size: rng.range(0.6, 1.2) });
    }

    this.bakeOrnaments(c, rng);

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

    if (p.scene === SCENE.lake) this.bakeReflection(c);
  }

  private bakeOrnaments(c: CanvasRenderingContext2D, rng: Rng): void {
    const p = this.params as TreeParams;
    const { S, cx, topY } = this;
    const orn = p.theme.ornaments.map(hex);
    let style = p.ornament;
    if (style === ORNAMENT_STYLE.mix) style = rng.int(0, 2);
    const placed: { x: number; y: number }[] = [];
    const ornTarget = Math.round(12 + this.tiers.length * 3);
    for (let tries = 0; tries < 4000 && placed.length < ornTarget; tries++) {
      const y = rng.range(0.1, 1);
      const wAt = this.widthAt(y);
      const x = rng.range(-wAt, wAt);
      if (!this.inside(x, y)) continue;
      if (placed.some((q) => Math.hypot(q.x - x, q.y - y) < 0.075)) continue;
      placed.push({ x, y });
      const pick = rng.int(0, orn.length - 1);
      const col = orn[pick];
      const colHex = p.theme.ornaments[pick];
      const r = S * 0.014 * rng.range(0.85, 1.2);
      const px = cx + x * S;
      const py = topY + y * S;
      const draw = p.ornament === ORNAMENT_STYLE.mix ? rng.int(0, 2) : style;
      if (draw === ORNAMENT_STYLE.candy) this.paintCandy(c, px, py, r, rng.range(-0.8, 0.8));
      else if (draw === ORNAMENT_STYLE.icicle) this.paintIcicle(c, px, py, r);
      else this.paintBall(c, px, py, r, col, colHex);
    }
  }

  private paintBall(c: CanvasRenderingContext2D, px: number, py: number, r: number, col: RGB, colHex: string): void {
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

  private paintCandy(c: CanvasRenderingContext2D, px: number, py: number, r: number, rot: number): void {
    const L = r * 4.4;
    const th = r * 1.1;
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = 0.22;
    const gs = r * 5;
    c.drawImage(this.sprite(`g:${CANDY_RED}`), px - gs / 2, py - gs / 2, gs, gs);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.save();
    c.translate(px, py);
    c.rotate(rot);
    roundRect(c, -L / 2, -th / 2, L, th, th / 2);
    c.fillStyle = "#fff6f0";
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = CANDY_RED;
    for (let sx = -L / 2 - th; sx < L / 2 + th; sx += th * 1.15) {
      c.beginPath();
      c.moveTo(sx, th / 2 + 1);
      c.lineTo(sx + th * 0.55, th / 2 + 1);
      c.lineTo(sx + th * 1.25, -th / 2 - 1);
      c.lineTo(sx + th * 0.7, -th / 2 - 1);
      c.closePath();
      c.fill();
    }
    c.fillStyle = "rgba(255,255,255,0.4)";
    c.fillRect(-L / 2, -th / 2, L, th * 0.28);
    c.restore();
    roundRect(c, -L / 2, -th / 2, L, th, th / 2);
    c.strokeStyle = "rgba(60,10,16,0.35)";
    c.lineWidth = Math.max(0.6, r * 0.12);
    c.stroke();
    c.restore();
  }

  private paintIcicle(c: CanvasRenderingContext2D, px: number, py: number, r: number): void {
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = 0.3;
    const gs = r * 3.4;
    c.drawImage(this.sprite(`g:${ICICLE}`), px - gs / 2, py - gs / 2, gs, gs);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    const grad = c.createLinearGradient(0, py - r * 1.4, 0, py + r * 1.9);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.45, ICICLE);
    grad.addColorStop(1, "rgba(191,233,255,0.2)");
    c.beginPath();
    c.moveTo(px - r * 0.42, py - r * 1.4);
    c.lineTo(px + r * 0.42, py - r * 1.4);
    c.lineTo(px + r * 0.3, py + r * 0.2);
    c.lineTo(px, py + r * 1.9);
    c.lineTo(px - r * 0.3, py + r * 0.2);
    c.closePath();
    c.fillStyle = grad;
    c.fill();
    c.strokeStyle = "rgba(255,255,255,0.6)";
    c.lineWidth = Math.max(0.6, r * 0.14);
    c.beginPath();
    c.moveTo(px - r * 0.24, py - r * 1.15);
    c.lineTo(px - r * 0.14, py + r * 0.3);
    c.stroke();
  }

  /** 湖面倒影：把已画好的树身上下翻转后淡贴到水面区域，再撒几道波光 */
  private bakeReflection(c: CanvasRenderingContext2D): void {
    const { w, h, horizon } = this;
    const copy = document.createElement("canvas");
    copy.width = this.body.width;
    copy.height = this.body.height;
    (copy.getContext("2d") as CanvasRenderingContext2D).drawImage(this.body, 0, 0);
    c.save();
    c.translate(0, horizon * 2);
    c.scale(1, -1);
    c.globalAlpha = 0.3;
    c.drawImage(copy, 0, 0, w, h);
    c.restore();
    c.globalCompositeOperation = "lighter";
    c.fillStyle = "rgba(220,236,255,1)";
    for (let i = 0; i < 22; i++) {
      const yy = horizon + (0.012 + Math.pow((i * 0.618) % 1, 1.6) * 0.3) * h;
      if (yy > h) break;
      const ww = this.S * (0.08 + ((i * 37) % 10) * 0.03);
      const x = this.cx + (((i * 53) % 17) / 17 - 0.5) * this.S * 1.4;
      c.globalAlpha = 0.05 + ((i * 29) % 7) * 0.02;
      c.fillRect(x - ww / 2, yy, ww, 1.3);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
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
