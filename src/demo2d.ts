import {
  LIGHT_COLORS, LIGHT_MODES, THEMES, buildParams, decodePayload, newPayload, type Overrides, type Payload,
} from "./params";
import { randomSeed } from "./rng";
import { ParticleTree } from "./tree2d";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>("c");
const tree = new ParticleTree(canvas);

const url = new URL(window.location.href);
const code = url.searchParams.get("d");
const seedParam = Number(url.searchParams.get("s"));
const resolved: Payload | null = code ? decodePayload(code) : null;
let payload: Payload = resolved ?? newPayload(seedParam > 0 ? seedParam : randomSeed());

let born = performance.now();
let duration = 1300;

function apply(animate = true, ms = 1300): void {
  tree.setParams(buildParams(payload));
  const hasText = !!(payload.n || payload.m);
  const wide = window.innerWidth >= 720;
  tree.setLayout(hasText ? (wide ? { top: 0.225, height: 0.45 } : { top: 0.25, height: 0.475 }) : { top: wide ? 0.15 : 0.165 });
  if (animate) {
    born = performance.now();
    duration = ms;
  }
  syncChips();
  syncWish();
}

function syncMeta(): void {
  const s = tree.stats();
  $("meta").textContent = `叶片粒子 ${s.leaves} · 灯 ${s.bulbs} · 雪花 ${s.flakes} · 纯 Canvas 2D，不依赖 WebGL`;
}

function syncWish(): void {
  const box = $("wish");
  const n = payload?.n ?? "";
  const m = payload?.m ?? "";
  const f = payload?.f ?? "";
  box.innerHTML = "";
  if (!m && !n) return;
  if (n) {
    const to = document.createElement("div");
    to.className = "to";
    to.textContent = `${n}：`;
    box.appendChild(to);
  }
  if (m) {
    const msg = document.createElement("div");
    msg.className = "msg";
    msg.textContent = m;
    box.appendChild(msg);
  }
  if (f) {
    const from = document.createElement("div");
    from.className = "from";
    from.textContent = `—— ${f}`;
    box.appendChild(from);
  }
}

function chip(label: string, on: boolean, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `chip${on ? " on" : ""}`;
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

function toggle(key: keyof Overrides, index: number): void {
  const o: Overrides = { ...(payload?.o ?? {}) };
  if (o[key] === index) delete o[key];
  else o[key] = index;
  payload = { ...(payload as Payload), o: Object.keys(o).length ? o : undefined };
  apply(true, 700);
}

function syncChips(): void {
  const o = payload?.o ?? {};
  const themes = $("themes");
  themes.innerHTML = "";
  THEMES.forEach((t, i) => themes.appendChild(chip(t.name, o.theme === i, () => toggle("theme", i))));
  const lights = $("lights");
  lights.innerHTML = "";
  LIGHT_COLORS.forEach((c, i) => lights.appendChild(chip(c.name, o.lc === i, () => toggle("lc", i))));
  const sep = document.createElement("span");
  sep.className = "sep";
  lights.appendChild(sep);
  LIGHT_MODES.forEach((m, i) => lights.appendChild(chip(m.name, o.lm === i, () => toggle("lm", i))));
}

function renderThumbs(): void {
  const row = $("thumbs");
  row.innerHTML = "";
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const wide = window.innerWidth >= 720;
  const tw = wide ? 56 : Math.min(76, Math.floor((Math.min(window.innerWidth, 784) - 24 - 40) / 6));
  const th = Math.round(tw * 1.26);
  for (let i = 0; i < 6; i++) {
    const pl = newPayload(randomSeed());
    const cv = document.createElement("canvas");
    cv.className = "thumb";
    cv.style.width = `${tw}px`;
    cv.style.height = `${th}px`;
    const mini = new ParticleTree(cv, { top: 0.12, height: 0.76, maxW: 0.86 });
    mini.resize(tw, th, dpr);
    mini.setParams(buildParams(pl));
    mini.render(0.8, 1);
    cv.addEventListener("click", () => {
      payload = pl;
      apply(true, 1300);
    });
    row.appendChild(cv);
  }
}

function fit(): void {
  tree.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2));
}

$("reroll").addEventListener("click", () => {
  const keep = payload?.o;
  payload = { ...newPayload(randomSeed()), o: keep };
  renderThumbs();
  apply(true, 1300);
});
window.addEventListener("resize", () => {
  fit();
  apply(false);
  metaShown = true;
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) born = performance.now() - duration;
});

fit();
renderThumbs();
apply(false);

const easeOut = (x: number): number => 1 - Math.pow(1 - x, 3);
let metaShown = false;

function frame(now: number): void {
  tree.render(now / 1000, easeOut(Math.min(1, (now - born) / duration)));
  if (!metaShown && now - born > 200) {
    metaShown = true;
    syncMeta();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
