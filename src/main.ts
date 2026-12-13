import "./style.css";
import { buildParams, newPayload, resolveFromUrl, resolveRemote, shareUrl, type Mode, type Overrides } from "./params";
import { randomSeed } from "./rng";
import { Stage2D } from "./stage2d";
import { makePoster } from "./poster";
import { UI } from "./ui";

const stage = document.getElementById("stage") as HTMLDivElement;

const resolved = resolveFromUrl(new URL(window.location.href));
let payload = resolved.payload;
let mode = resolved.mode;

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
    if (portrait) scene.setLayout({ top: 0.085, height: 0.47, maxW: 0.9, cx: 0.5 });
    else {
      const free = Math.max(320, w - 440);
      scene.setLayout({ top: 0.08, height: 0.82, maxW: (free * 0.9) / w, cx: free / 2 / w });
    }
  } else if (wide) {
    const left = w * 0.07 + 420 + 24;
    const free = Math.max(320, w - left);
    scene.setLayout({ top: 0.13, height: 0.74, maxW: (free * 0.9) / w, cx: (left + free / 2) / w });
  } else if (portrait) {
    scene.setLayout(hasText ? { top: 0.29, height: 0.45, maxW: 0.94, cx: 0.5 } : { top: 0.165, height: 0.56, maxW: 0.94, cx: 0.5 });
  } else {
    scene.setLayout(hasText ? { top: 0.3, height: 0.5, maxW: 0.6, cx: 0.5 } : { top: 0.14, height: 0.7, maxW: 0.6, cx: 0.5 });
  }
}

function rebuild(fast: boolean): void {
  const params = buildParams(payload);
  ui.hideCard();
  scene.setParams(params, fast);
}

function poster(): void {
  const link = shareUrl(payload);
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
      ui.openLinkModal(shareUrl(payload), poster);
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
