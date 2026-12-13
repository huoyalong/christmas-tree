// 开发自检用：把各类参数组合排成网格，一次截图看全所有种类。
// 用法：npm run gallery:build，再 node promo/serve.mjs，打开 http://127.0.0.1:5180/gallery.html?s=shape
import { FOLIAGES, LIGHT_COLORS, ORNAMENTS, SCENES, SHAPES, THEMES, TOPPERS, buildParams, newPayload, type Overrides } from "../src/params";
import { ParticleTree } from "../src/tree2d";

type Cell = { name: string; seed: number; o: Overrides };

const BASE: Overrides = { theme: 0, lc: 0, lm: 0, sc: 0, sh: 1, fv: 0, tp: 0, ot: 0 };
const pick = (o: Partial<Overrides>): Overrides => ({ ...BASE, ...o });

const SECTIONS: Record<string, { title: string; cells: Cell[] }> = {
  theme: {
    title: "主题",
    cells: THEMES.map((t, i) => ({ name: t.name, seed: 23, o: pick({ theme: i }) })),
  },
  shape: {
    title: "树形",
    cells: SHAPES.map((s, i) => ({ name: s.name, seed: 7 + i * 13, o: pick({ sh: i }) })),
  },
  foliage: {
    title: "叶色",
    cells: FOLIAGES.map((f, i) => ({ name: f.name, seed: 99, o: pick({ fv: i }) })),
  },
  scene: {
    title: "场景",
    cells: SCENES.map((s, i) => ({ name: s.name, seed: 41, o: pick({ sc: i, sh: 2 }) })),
  },
  topper: {
    title: "树顶",
    cells: TOPPERS.map((t, i) => ({ name: t.name, seed: 5, o: pick({ tp: i, sh: 3 }) })),
  },
  ornament: {
    title: "挂饰",
    cells: ORNAMENTS.map((s, i) => ({ name: s.name, seed: 12, o: pick({ ot: i, sh: 4 }) })),
  },
  random: {
    title: "随机（无锁定）",
    cells: Array.from({ length: 20 }, (_, i) => ({ name: `#${i}`, seed: 1000 + i * 97, o: {} })),
  },
};

const summary = [`${THEMES.length} 主题 × ${FOLIAGES.length} 叶色 × ${SCENES.length} 场景 × ${SHAPES.length} 树形 × ${LIGHT_COLORS.length} 灯色 × ${TOPPERS.length} 树顶 × ${ORNAMENTS.length} 挂饰`];

const section = SECTIONS[new URLSearchParams(location.search).get("s") ?? "shape"] ?? SECTIONS.shape;
document.title = `gallery: ${section.title}`;
document.getElementById("head")!.textContent = `${section.title} — ${summary[0]}`;
// ?big=1：每格放大到 660×820，用来看树顶、挂饰这类细节
if (new URLSearchParams(location.search).has("big")) {
  document.body.classList.add("big");
}
document.getElementById("grid")!.innerHTML = section.cells
  .map((c) => `<figure><canvas data-c="${escapeAttr(JSON.stringify(c))}"></canvas><figcaption>${c.name}</figcaption></figure>`)
  .join("");

function escapeAttr(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

for (const cv of Array.from(document.querySelectorAll<HTMLCanvasElement>("canvas[data-c]"))) {
  const cell = JSON.parse(cv.dataset.c as string) as Cell;
  const tree = new ParticleTree(cv, { top: 0.1, height: 0.86, maxW: 0.92 });
  tree.resize(cv.clientWidth, cv.clientHeight, 1);
  tree.setParams(buildParams({ ...newPayload(cell.seed), o: cell.o }));
  tree.render(0.9, 1);
}
(window as unknown as { __ready: boolean }).__ready = true;
