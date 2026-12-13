import { mulberry32, randomSeed } from "./rng";

export interface Theme {
  id: string;
  name: string;
  skyTop: string;
  skyBottom: string;
  ground: string;
  foliage: string[];
  ornaments: string[];
  glow: string;
  star: string;
  snow: number;
  aurora: boolean;
  gift: string[];
}

export const THEMES: Theme[] = [
  {
    id: "classic", name: "经典红绿",
    skyTop: "#04081a", skyBottom: "#142a58", ground: "#e6eef8",
    foliage: ["#1a7a46", "#24965a", "#31b070"],
    ornaments: ["#d7263d", "#f2c14e", "#f8f9fa", "#e8e8e8"],
    glow: "#ffd27a", star: "#ffd34d", snow: 0.5, aurora: false,
    gift: ["#c62839", "#2b6cb0", "#e0a11b"],
  },
  {
    id: "gold", name: "鎏金",
    skyTop: "#090402", skyBottom: "#3c2210", ground: "#f1e9dc",
    foliage: ["#135c36", "#1a8247", "#24a65b"],
    ornaments: ["#f5c542", "#e8a020", "#fff1c4", "#b8860b"],
    glow: "#ffc46b", star: "#ffe066", snow: 0.35, aurora: false,
    gift: ["#7a1f2b", "#1f4d8f", "#c9961a"],
  },
  {
    id: "ice", name: "冰蓝",
    skyTop: "#020612", skyBottom: "#10305c", ground: "#eef6ff",
    foliage: ["#1a6a82", "#228ca8", "#2eb0cc"],
    ornaments: ["#ffffff", "#bfe9ff", "#7fd3ff", "#dfe9f5"],
    glow: "#bfe9ff", star: "#dff4ff", snow: 0.9, aurora: false,
    gift: ["#1b5e8a", "#8a1b3a", "#2d7fb8"],
  },
  {
    id: "berry", name: "莓果",
    skyTop: "#0b0318", skyBottom: "#3d1650", ground: "#f6e9f3",
    foliage: ["#2a6e56", "#358a6e", "#43a684"],
    ornaments: ["#ff5d8f", "#c77dff", "#ffd6e0", "#ff9ebb"],
    glow: "#ff9ec4", star: "#ffd6e0", snow: 0.5, aurora: false,
    gift: ["#b8266a", "#5a2d8f", "#e05a8a"],
  },
  {
    id: "aurora", name: "极光",
    skyTop: "#01060d", skyBottom: "#0b2838", ground: "#e4f3f1",
    foliage: ["#11665c", "#189181", "#22b6a4"],
    ornaments: ["#5ef2d0", "#ff6ec7", "#9b8cff", "#e8fff8"],
    glow: "#7dfce0", star: "#aef7e8", snow: 0.6, aurora: true,
    gift: ["#0f6b73", "#8f2d8a", "#1c9a8c"],
  },
  {
    id: "white", name: "雪夜白",
    skyTop: "#050810", skyBottom: "#25324c", ground: "#ffffff",
    foliage: ["#5f827b", "#7ea69d", "#a6cbc3"],
    ornaments: ["#d7263d", "#2b7a4b", "#f2c14e", "#f8f9fa"],
    glow: "#ffd27a", star: "#ffd34d", snow: 1.2, aurora: false,
    gift: ["#b8263a", "#1f5f8f", "#c98f1a"],
  },
  {
    id: "violet", name: "星夜紫",
    skyTop: "#070312", skyBottom: "#2b1a55", ground: "#efe6fa",
    foliage: ["#3a2a6e", "#54409c", "#7c68d4"],
    ornaments: ["#c9b6ff", "#9d8cff", "#f2eaff", "#6a5acd"],
    glow: "#c9b6ff", star: "#e4d9ff", snow: 0.5, aurora: false,
    gift: ["#4a3a8a", "#8a2b6b", "#b09aff"],
  },
  {
    id: "noir", name: "黑金",
    skyTop: "#030303", skyBottom: "#1c180e", ground: "#efe6d8",
    foliage: ["#0e3a22", "#155c33", "#1f8a4a"],
    ornaments: ["#f5c542", "#ffd700", "#c9a227", "#fff3c0"],
    glow: "#ffdf7e", star: "#ffe066", snow: 0.25, aurora: false,
    gift: ["#1c1c1c", "#f5c542", "#8a1b3a"],
  },
  {
    id: "ginger", name: "姜饼屋",
    skyTop: "#1a0c05", skyBottom: "#5a2c14", ground: "#f7ead9",
    foliage: ["#1d6b3f", "#278a4e", "#35a860"],
    ornaments: ["#e8a758", "#c96f2f", "#fff0d6", "#a8452c"],
    glow: "#ffc98a", star: "#ffd88a", snow: 0.3, aurora: false,
    gift: ["#a8452c", "#e8a758", "#3a7a4a"],
  },
  {
    id: "mint", name: "薄荷",
    skyTop: "#03121a", skyBottom: "#14425a", ground: "#eafaf5",
    foliage: ["#1e8a6e", "#2ba98a", "#3ecfa8"],
    ornaments: ["#ffffff", "#a8f0dc", "#7fe0c8", "#d8fff2"],
    glow: "#a8f0dc", star: "#d8fff2", snow: 0.8, aurora: false,
    gift: ["#1e8a6e", "#c96f9a", "#3ecfa8"],
  },
  {
    id: "rose", name: "蔷薇",
    skyTop: "#170410", skyBottom: "#571d3c", ground: "#fbeef2",
    foliage: ["#266048", "#337d5c", "#449c72"],
    ornaments: ["#ff6b9d", "#e0477e", "#ffd0dc", "#ffb3c8"],
    glow: "#ff9ec0", star: "#ffd0dc", snow: 0.45, aurora: false,
    gift: ["#c22a5e", "#8a1b3a", "#ff8fb0"],
  },
  {
    id: "forest", name: "森林晨雾",
    skyTop: "#0a1408", skyBottom: "#2e4d28", ground: "#f0f5ea",
    foliage: ["#1e5e30", "#2a7a3e", "#3c9c52"],
    ornaments: ["#e8c86a", "#c9502e", "#f5f0dc", "#8a5a2b"],
    glow: "#ffe2a0", star: "#ffdf8a", snow: 0.55, aurora: false,
    gift: ["#2a7a3e", "#c9502e", "#e8c86a"],
  },
  {
    id: "galaxy", name: "银河",
    skyTop: "#010309", skyBottom: "#0e1e3e", ground: "#eef2fb",
    foliage: ["#1a4a7a", "#2468a0", "#328ac0"],
    ornaments: ["#ffffff", "#bfe0ff", "#8fb8ff", "#e8f2ff"],
    glow: "#cfe6ff", star: "#ffffff", snow: 1.0, aurora: false,
    gift: ["#1a4a7a", "#8a1b3a", "#c9a227"],
  },
  {
    id: "market", name: "圣诞集市",
    skyTop: "#16080a", skyBottom: "#4a1a20", ground: "#f6ecec",
    foliage: ["#155c33", "#1d7a42", "#269652"],
    ornaments: ["#d7263d", "#f2c14e", "#f8f9fa", "#2b6cb0"],
    glow: "#ffd27a", star: "#ffd34d", snow: 0.5, aurora: false,
    gift: ["#d7263d", "#f2c14e", "#2b6cb0"],
  },
  {
    id: "emerald", name: "极夜翡翠",
    skyTop: "#020806", skyBottom: "#0e3228", ground: "#eef7ef",
    foliage: ["#0e6e3e", "#128a4e", "#18a85e"],
    ornaments: ["#7df2b0", "#c9ffd8", "#ffd27a", "#ffffff"],
    glow: "#8affb8", star: "#c9ffd8", snow: 0.4, aurora: false,
    gift: ["#0e6e3e", "#c9a227", "#128a4e"],
  },
  {
    id: "candy", name: "糖果乐园",
    skyTop: "#1a0620", skyBottom: "#5a2060", ground: "#fdeef8",
    foliage: ["#3aa86e", "#4cc080", "#5ed892"],
    ornaments: ["#ff5da2", "#ffd93d", "#4dc8ff", "#ff8fb3"],
    glow: "#ffb3d9", star: "#ffe08a", snow: 0.35, aurora: false,
    gift: ["#ff5da2", "#ffd93d", "#4dc8ff"],
  },
  {
    id: "ember", name: "暖冬炉火",
    skyTop: "#0d0302", skyBottom: "#4a1410", ground: "#f8e8e2",
    foliage: ["#7a3a14", "#a85520", "#d87828"],
    ornaments: ["#ffd27a", "#ff9a4d", "#fff0d6", "#e8553a"],
    glow: "#ffb36b", star: "#ffc98a", snow: 0.2, aurora: false,
    gift: ["#a83a2a", "#e8a020", "#4a2a8a"],
  },
  {
    id: "morning", name: "圣诞清晨",
    skyTop: "#1a2a3e", skyBottom: "#7a9ab8", ground: "#ffffff",
    foliage: ["#4a8a5e", "#5ca470", "#74c088"],
    ornaments: ["#ffffff", "#f2c14e", "#e88aa0", "#bfe0ff"],
    glow: "#ffe6b0", star: "#ffe9a8", snow: 0.9, aurora: false,
    gift: ["#4a8a5e", "#e88aa0", "#f2c14e"],
  },
];

export const LIGHT_COLORS = [
  { id: "warm", name: "暖光", colors: ["#ffc257", "#fff0c2"] },
  { id: "cool", name: "冷光", colors: ["#bfe9ff", "#ffffff"] },
  { id: "multi", name: "彩色", colors: ["#ff4d4d", "#ffd34d", "#4dff88", "#4dc8ff", "#ff7ad9"] },
  { id: "ruby", name: "莓红", colors: ["#ff5577", "#ff9ab5"] },
];

export const LIGHT_MODES = [
  { id: "steady", name: "常亮" },
  { id: "breathe", name: "呼吸" },
  { id: "chase", name: "跑马" },
  { id: "twinkle", name: "闪烁" },
];

export const SHAPES: Shape[] = [
  { id: "petite", name: "迷你", family: "tiered", tiers: [3, 4], height: [2.6, 2.9], width: 1.26 },
  { id: "classic", name: "层塔", family: "tiered", tiers: [4, 5], height: [3.5, 4.0], width: 1.0 },
  { id: "slim", name: "高挑", family: "tiered", tiers: [5, 7], height: [4.6, 5.1], width: 0.84 },
  { id: "fluffy", name: "蓬松云杉", family: "fluffy", tiers: [5, 7], height: [3.2, 3.8], width: 1.1 },
  { id: "droop", name: "雪压青松", family: "droop", tiers: [4, 6], height: [3.0, 3.6], width: 1.15 },
  { id: "fir", name: "银白杉", family: "fir", tiers: [8, 11], height: [4.2, 4.8], width: 0.8 },
  { id: "bush", name: "圆冠灌木", family: "bush", tiers: [3, 4], height: [2.4, 2.8], width: 1.3 },
];

/** 树的轮廓家族：决定每一层树冠的形状，是最影响「看起来是不是同一种树」的维度 */
export type Silhouette = "tiered" | "fluffy" | "droop" | "fir" | "bush";

export interface Shape {
  id: string;
  name: string;
  family: Silhouette;
  tiers: [number, number];
  height: [number, number];
  width: number;
}

export const FOLIAGES = [
  { id: "jade", name: "翠绿", colors: ["#1f8a4c", "#2fae63", "#62d98e"] },
  { id: "pine", name: "墨绿", colors: ["#0d4a2e", "#166540", "#1f8552"] },
  { id: "teal", name: "蓝绿", colors: ["#146b6b", "#1e9490", "#3cc9bf"] },
  { id: "frost", name: "银霜", colors: ["#6f8f98", "#a3c3cb", "#dceef1"] },
  { id: "violet", name: "紫叶", colors: ["#4a2a7a", "#6a44ad", "#a583e6"] },
  { id: "sakura", name: "粉樱", colors: ["#8a3a5c", "#c9608f", "#f7aacd"] },
  { id: "amber", name: "金叶", colors: ["#7a4a10", "#c4841c", "#f5bf52"] },
];

export const SCENES = [
  { id: "night", name: "夜空" },
  { id: "aurora", name: "极光" },
  { id: "cabin", name: "雪夜小屋" },
  { id: "city", name: "城市夜景" },
  { id: "lake", name: "湖面倒影" },
  { id: "moon", name: "明月" },
];

export const TOPPERS = [
  { id: "star", name: "星星" },
  { id: "snowflake", name: "雪花" },
  { id: "bow", name: "蝴蝶结" },
  { id: "bell", name: "铃铛" },
  { id: "moon", name: "月亮" },
];

export const ORNAMENTS = [
  { id: "balls", name: "彩球" },
  { id: "candy", name: "糖果棒" },
  { id: "icicle", name: "冰凌" },
  { id: "mix", name: "混搭" },
];

export interface Overrides {
  theme?: number;
  lc?: number;
  lm?: number;
  sh?: number;
  fv?: number;
  sc?: number;
  tp?: number;
  ot?: number;
}

export interface Payload {
  v: number;
  s: number;
  o?: Overrides;
  n?: string;
  m?: string;
  f?: string;
}

export type Mode = "edit" | "view";

export interface TreeParams {
  seed: number;
  theme: Theme;
  themeIndex: number;
  shapeIndex: number;
  tiers: number;
  height: number;
  widthScale: number;
  segments: number;
  lightMode: number;
  lightColor: number;
  lightStyle: "spiral" | "rings";
  lightDensity: number;
  topper: "star" | "snowflake" | "bow" | "bell" | "moon";
  snow: number;
  family: Silhouette;
  /** 实际使用的叶色 [暗, 中, 亮]；来自主题默认或用户锁定的叶色 */
  foliage: string[];
  scene: number;
  ornament: number;
}

const LIMIT_CLAMPS: [keyof Overrides, number][] = [
  ["theme", THEMES.length - 1],
  ["lc", LIGHT_COLORS.length - 1],
  ["lm", LIGHT_MODES.length - 1],
  ["sh", SHAPES.length - 1],
  ["fv", FOLIAGES.length - 1],
  ["sc", SCENES.length - 1],
  ["tp", TOPPERS.length - 1],
  ["ot", ORNAMENTS.length - 1],
];

export const LIMITS = { n: 12, m: 50, f: 12 } as const;

export function newPayload(seed: number): Payload {
  return { v: 1, s: seed, n: "", m: "", f: "" };
}

function clampInt(value: unknown, max: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const i = Math.trunc(value);
  return i < 0 || i > max ? undefined : i;
}

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "";
}

export function sanitize(raw: Record<string, unknown>): Payload | null {
  const seed = raw.s;
  if (typeof seed !== "number" || !Number.isFinite(seed)) return null;
  const out: Payload = { v: 1, s: seed >>> 0, n: clip(raw.n, LIMITS.n), m: clip(raw.m, LIMITS.m), f: clip(raw.f, LIMITS.f) };
  const o = raw.o;
  if (o && typeof o === "object") {
    const src = o as Record<string, unknown>;
    const ov: Overrides = {};
    for (const [key, max] of LIMIT_CLAMPS) {
      const v = clampInt(src[key], max);
      if (v !== undefined) ov[key] = v;
    }
    if (Object.keys(ov).length) out.o = ov;
  }
  return out;
}

/** 按权重抽一个下标；pick 是 0–1 的随机数 */
function weighted(pick: number, weights: number[]): number {
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i];
    if (pick < acc) return i;
  }
  return weights.length - 1;
}

export function buildParams(payload: Payload): TreeParams {
  const rng = mulberry32(payload.s);
  const o = payload.o ?? {};
  const themeIndex = o.theme ?? rng.int(0, THEMES.length - 1);
  const shapeIndex = o.sh ?? rng.int(0, SHAPES.length - 1);
  const shape = SHAPES[shapeIndex];
  const tiers = rng.int(shape.tiers[0], shape.tiers[1]);
  const lightMode = o.lm ?? rng.int(0, LIGHT_MODES.length - 1);
  const lightColor = o.lc ?? rng.int(0, LIGHT_COLORS.length - 1);
  const topper = TOPPERS[o.tp ?? rng.int(0, TOPPERS.length - 1)].id as TreeParams["topper"];
  const theme = THEMES[themeIndex];
  // 每个维度的抽取次数固定，保证锁定的项变化时其余项的抽取次数不变
  const fvCoin = rng.next();
  const fvPick = rng.next();
  const scPick = rng.next();
  const foliageIndex = o.fv ?? (fvCoin < 0.5 ? -1 : Math.floor(fvPick * FOLIAGES.length));
  const sceneWeights = theme.aurora
    ? [0.12, 0.56, 0.1, 0.06, 0.08, 0.08]
    : [0.34, 0.16, 0.14, 0.1, 0.13, 0.13];
  const scene = o.sc ?? weighted(scPick, sceneWeights);
  return {
    seed: payload.s,
    theme,
    themeIndex,
    shapeIndex,
    family: shape.family,
    tiers,
    height: rng.range(shape.height[0], shape.height[1]),
    widthScale: shape.width * rng.range(0.94, 1.08),
    segments: rng.pick([16, 20, 24]),
    lightMode,
    lightColor,
    lightStyle: rng.next() < 0.6 ? "spiral" : "rings",
    lightDensity: rng.range(0.8, 1.25),
    topper,
    snow: theme.snow * rng.range(0.7, 1.3),
    foliage: foliageIndex < 0 ? theme.foliage : FOLIAGES[foliageIndex].colors,
    scene,
    ornament: o.ot ?? rng.int(0, ORNAMENTS.length - 1),
  };
}

function bytesToB64url(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBytes(text: string): Uint8Array | null {
  let s = text.replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*$/.test(s)) return null;
  while (s.length % 4) s += "=";
  try {
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export function encodePayload(payload: Payload): string {
  const clean = sanitize(payload as unknown as Record<string, unknown>) ?? newPayload(payload.s);
  return bytesToB64url(new TextEncoder().encode(JSON.stringify(clean)));
}

export function decodePayload(code: string): Payload | null {
  const bytes = b64urlToBytes(code);
  if (!bytes) return null;
  try {
    const raw: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!raw || typeof raw !== "object") return null;
    return sanitize(raw as Record<string, unknown>);
  } catch {
    return null;
  }
}

export interface Resolved {
  payload: Payload;
  mode: Mode;
}

export function shareUrl(payload: Payload): string {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("d", encodePayload(payload));
  return url.toString();
}

export function isSent(payload: Payload): boolean {
  return !!(payload.f || payload.m);
}

export function resolveFromUrl(url: URL): Resolved {
  const code = url.searchParams.get("d");
  if (!code) return { payload: newPayload(randomSeed()), mode: "edit" };
  const payload = decodePayload(code);
  if (!payload) return { payload: newPayload(randomSeed()), mode: "edit" };
  return { payload, mode: isSent(payload) ? "view" : "edit" };
}

export const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? "";

export async function resolveRemote(url: URL): Promise<Resolved | null> {
  const id = url.searchParams.get("id");
  if (!id || !API_BASE) return null;
  try {
    const res = await fetch(`${API_BASE}/api/tree/${encodeURIComponent(id)}`, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const body = (await res.json()) as Record<string, unknown>;
    const payload = sanitize(body);
    if (!payload) return null;
    return { payload, mode: isSent(payload) ? "view" : "edit" };
  } catch {
    return null;
  }
}
