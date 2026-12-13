import QRCode from "qrcode";
import { buildParams, newPayload, type Overrides } from "../src/params";
import { ParticleTree, type TreeLayout } from "../src/tree2d";

interface Spec {
  w: number;
  h: number;
  seed: number;
  o: Overrides;
  layout: TreeLayout;
}

const LINK = "https://huoyalong.github.io/christmas-tree/";

const SPECS: Record<string, Spec> = {
  xhs: { w: 1080, h: 1440, seed: 20261225, o: { theme: 4, lc: 2, lm: 0, sh: 1 }, layout: { top: 0.4375, height: 0.34, maxW: 0.9, cx: 0.5 } },
  story: { w: 1080, h: 1920, seed: 88, o: { theme: 0, lc: 2, lm: 0, sh: 2 }, layout: { top: 0.4375, height: 0.4, maxW: 0.88, cx: 0.5 } },
  square: { w: 1080, h: 1080, seed: 1024, o: { theme: 1, lc: 0, lm: 0, sh: 2 }, layout: { top: 0.13, height: 0.66, maxW: 0.6, cx: 0.75 } },
  cover: { w: 1080, h: 460, seed: 314, o: { theme: 2, lc: 1, lm: 0, sh: 2 }, layout: { top: 0.1, height: 0.88, maxW: 0.34, cx: 0.78 } },
  trio: { w: 1080, h: 1350, seed: 1, o: {}, layout: { top: 0, height: 1, maxW: 1 } },
};

const TRIO = [
  { name: "经典红绿", seed: 2026, o: { theme: 0, lc: 2, lm: 0, sh: 1 } },
  { name: "鎏金", seed: 1225, o: { theme: 1, lc: 0, lm: 0, sh: 2 } },
  { name: "极光", seed: 520, o: { theme: 4, lc: 2, lm: 0, sh: 0 } },
];

const page = document.getElementById("page") as HTMLElement;
const variant = new URLSearchParams(location.search).get("v") ?? "xhs";
const spec = SPECS[variant] ?? SPECS.xhs;

const TREE = (seed: number, o: Overrides): string => JSON.stringify({ seed, o });

function build(): void {
  document.body.dataset.v = variant;
  if (variant === "trio") {
    page.innerHTML = `
      <div class="copy">
        <div class="kicker">没有两棵一样的树</div>
        <h1>每次打开<br />都是<em>独一无二</em>的一棵</h1>
        <div class="sub">树形、配色、灯效全部随机 · 不合心意就换一棵</div>
      </div>
      <div class="trio">${TRIO.map((t) => `<div class="cell"><canvas data-tree="${escapeAttr(TREE(t.seed, t.o))}"></canvas><div class="name">${t.name}</div></div>`).join("")}</div>
      <div class="qr"><div class="box"><canvas data-qr></canvas></div><div class="tip"><b>扫码 · 种一棵圣诞树</b>写上祝福，发给在意的人</div></div>`;
  } else if (variant === "cover") {
    page.innerHTML = `
      <canvas class="bg" data-tree="${escapeAttr(TREE(spec.seed, spec.o))}"></canvas>
      <div class="vignette"></div>
      <div class="cover-copy">
        <div class="kicker">圣诞 · 2026</div>
        <h1>为在意的人，<br /><em>种一棵圣诞树</em></h1>
        <div class="url">${LINK}</div>
      </div>`;
  } else {
    page.innerHTML = `
      <canvas class="bg" data-tree="${escapeAttr(TREE(spec.seed, spec.o))}"></canvas>
      <div class="vignette"></div>
      <div class="copy">
        <div class="kicker">圣诞 · 2026</div>
        <h1>为在意的人<br /><em>种一棵</em>圣诞树</h1>
        <div class="sub">每一棵都独一无二<br />写上祝福，发给 TA</div>
      </div>
      <div class="tag">免费 · 无广告 · 手机打开就能种</div>
      <div class="qr"><div class="box"><canvas data-qr></canvas></div><div class="tip"><b>扫码 · 种一棵圣诞树</b>收到树的人，也可以再种一棵</div></div>`;
  }
}

function escapeAttr(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

async function render(): Promise<void> {
  const heroLayout = spec.layout;
  const trioLayout: TreeLayout = { top: 0.05, height: 0.9, maxW: 0.84 };
  for (const cv of Array.from(document.querySelectorAll<HTMLCanvasElement>("canvas[data-tree]"))) {
    const data = JSON.parse(cv.dataset.tree as string) as { seed: number; o: Overrides };
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    const tree = new ParticleTree(cv, variant === "trio" ? trioLayout : heroLayout);
    tree.resize(w, h, 1);
    tree.setParams(buildParams({ ...newPayload(data.seed), o: data.o }));
    tree.render(0.9, 1);
  }
  const qr = document.querySelector<HTMLCanvasElement>("canvas[data-qr]");
  if (qr) {
    const box = qr.parentElement as HTMLElement;
    const size = Math.round(box.clientWidth - 24);
    await QRCode.toCanvas(qr, LINK, { width: size, margin: 0, errorCorrectionLevel: "M", color: { dark: "#0f1a30", light: "#ffffff" } });
  }
  (window as unknown as { __ready: boolean }).__ready = true;
}

build();
void render();
