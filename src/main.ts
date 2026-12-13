import "./style.css";
import { buildParams, encodePayload, newPayload, resolveFromUrl, resolveRemote, shareUrl, type Mode, type Overrides } from "./params";
import { randomSeed } from "./rng";
import { report, shorten } from "./stats";
import { Stage2D } from "./stage2d";
import { makePoster } from "./poster";
import { UI } from "./ui";

const stage = document.getElementById("stage") as HTMLDivElement;

const resolved = resolveFromUrl(new URL(window.location.href));
let payload = resolved.payload;
let mode = resolved.mode;
/** 地址栏里的 d 参数（链接自带的树身份），统计时用来区分「哪棵树」 */
const dParam = new URL(window.location.href).searchParams.get("d") ?? "";

let scene: Stage2D;
let ui: UI;

function applyMode(next: Mode): void {
  mode = next;
  ui.setMode(mode);
  ui.syncSelection(payload);
  frameMode();
}

/** 2D 取景：按模式与屏幕形状决定树的位置和可用空间，避开文字、按钮和编辑面板。 */
function frameMode(): void {
  const w = window.innerWidth;
  const portrait = w / window.innerHeight < 0.9;
  const wide = w >= 1000;
  const hasText = !!(payload.n || payload.m);
  if (mode === "edit") {
    // 面板行数多、高度随屏幕变化，按实测高度给树留空间
    const panelH = ui.panelHeight();
    if (portrait) {
      const free = Math.max(150, window.innerHeight - panelH - 24 - 30) / window.innerHeight;
      // 树顶装饰（星星 / 月牙）要高出树尖约 0.16 倍树高，按比例给上方留白
      scene.setLayout({ top: Math.max(24 / window.innerHeight, free * 0.157), height: free, maxW: 0.9, cx: 0.5 });
    } else {
      const side = window.innerHeight < 520 ? 340 : 440;
      const free = Math.max(320, w - side);
      scene.setLayout({ top: 0.14, height: 0.78, maxW: (free * 0.9) / w, cx: free / 2 / w });
    }
  } else if (wide) {
    const left = w * 0.07 + 420 + 24;
    const free = Math.max(320, w - left);
    scene.setLayout({ top: 0.13, height: 0.74, maxW: (free * 0.9) / w, cx: (left + free / 2) / w });
  } else if (portrait) {
    scene.setLayout(hasText ? { top: 0.325, height: 0.42, maxW: 0.94, cx: 0.5 } : { top: 0.165, height: 0.56, maxW: 0.94, cx: 0.5 });
  } else {
    scene.setLayout(hasText ? { top: 0.3, height: 0.5, maxW: 0.6, cx: 0.5 } : { top: 0.14, height: 0.7, maxW: 0.6, cx: 0.5 });
  }
}

function rebuild(fast: boolean): void {
  const params = buildParams(payload);
  ui.hideCard();
  scene.setParams(params, fast);
}

function poster(link: string): void {
  const params = buildParams(payload);
  const image = scene.snapshot();
  makePoster({ image, payload, link, theme: params.theme })
    .then((url) => ui.showPoster(url))
    .catch(() => {
      UI.toast("海报生成失败，请重试");
      ui.closeModal();
    });
}

function init(): void {
  try {
    scene = new Stage2D(stage, { onGrown: () => ui.showCard(payload) });
  } catch {
    document.getElementById("fallback")?.classList.remove("hidden");
    return;
  }

  ui = new UI(payload, {
    override: (key: keyof Overrides, value: number) => {
      const o: Overrides = { ...(payload.o ?? {}) };
      if (o[key] === value) delete o[key];
      else o[key] = value;
      if (Object.keys(o).length) payload.o = o;
      else delete payload.o;
      ui.syncSelection(payload);
      rebuild(true);
    },
    reroll: () => {
      payload.s = randomSeed();
      rebuild(true);
    },
    field: (key, value) => {
      payload[key] = value;
    },
    send: () => {
      if (!(payload.m ?? "").trim()) {
        UI.toast("先写一句祝福吧");
        ui.focusMessage();
        return;
      }
      // 先展示长链接，随后异步换成短链；统计上报失败不影响任何功能
      const d = encodePayload(payload);
      report("plant", d, "edit");
      ui.openLinkModal(shareUrl(payload), { poster, shorten: () => shorten(d) });
    },
    plantNew: () => {
      payload = newPayload(randomSeed());
      window.history.replaceState(null, "", window.location.pathname);
      ui.setPayload(payload);
      applyMode("edit");
      rebuild(true);
    },
  });

  applyMode(mode);
  rebuild(mode === "edit");
  report("open", dParam, mode === "view" ? "view" : "edit");
  window.addEventListener("resize", frameMode);
  document.querySelectorAll<HTMLElement>(".tab").forEach((tab) => {
    tab.addEventListener("click", () => requestAnimationFrame(frameMode));
  });

  void resolveRemote(new URL(window.location.href)).then((remote) => {
    if (!remote) return;
    payload = remote.payload;
    ui.setPayload(payload);
    applyMode(remote.mode);
    rebuild(remote.mode === "edit");
  });
}

init();
