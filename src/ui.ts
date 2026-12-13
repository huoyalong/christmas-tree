import { FOLIAGES, LIGHT_COLORS, LIGHT_MODES, ORNAMENTS, SCENES, SHAPES, THEMES, TOPPERS, type Mode, type Overrides, type Payload } from "./params";

export interface UIHandlers {
  override(key: keyof Overrides, value: number): void;
  reroll(): void;
  send(): void;
  field(key: "n" | "m" | "f", value: string): void;
  plantNew(): void;
}

interface ChipGroup {
  key: keyof Overrides;
  label: string;
  items: { name: string; dot?: string }[];
}

const GROUPS: ChipGroup[] = [
  { key: "theme", label: "主题", items: THEMES.map((t) => ({ name: t.name, dot: t.foliage[2] })) },
  { key: "fv", label: "叶色", items: FOLIAGES.map((f) => ({ name: f.name, dot: f.colors[2] })) },
  { key: "sc", label: "场景", items: SCENES },
  { key: "sh", label: "树形", items: SHAPES },
  { key: "lc", label: "灯色", items: LIGHT_COLORS.map((l) => ({ name: l.name, dot: l.colors[0] })) },
  { key: "lm", label: "灯效", items: LIGHT_MODES },
  { key: "tp", label: "树顶", items: TOPPERS },
  { key: "ot", label: "挂饰", items: ORNAMENTS },
];

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node as T;
};

let toastTimer = 0;

export class UI {
  private mode: Mode = "edit";
  private handlers: UIHandlers;
  private card = el<HTMLElement>("card");
  private editor = el<HTMLElement>("editor");
  private viewActions = el<HTMLElement>("view-actions");
  private modal = el<HTMLElement>("modal");
  private modalBody = el<HTMLElement>("modal-body");
  private fallback = el<HTMLElement>("fallback");

  constructor(payload: Payload, handlers: UIHandlers) {
    this.handlers = handlers;
    this.buildChips();

    const n = el<HTMLInputElement>("in-n");
    const m = el<HTMLInputElement>("in-m");
    const f = el<HTMLInputElement>("in-f");
    n.value = payload.n ?? "";
    m.value = payload.m ?? "";
    f.value = payload.f ?? "";
    n.addEventListener("input", () => handlers.field("n", n.value));
    m.addEventListener("input", () => handlers.field("m", m.value));
    f.addEventListener("input", () => handlers.field("f", f.value));

    el<HTMLButtonElement>("btn-reroll").addEventListener("click", handlers.reroll);
    el<HTMLButtonElement>("btn-send").addEventListener("click", handlers.send);
    el<HTMLButtonElement>("btn-plant").addEventListener("click", handlers.plantNew);
    el<HTMLButtonElement>("btn-close").addEventListener("click", () => this.closeModal());
    this.modal.addEventListener("click", (e) => {
      if (e.target === this.modal) this.closeModal();
    });

    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) => {
      tab.addEventListener("click", () => this.switchTab(tab.dataset.tab ?? "wish"));
    });
  }

  private buildChips(): void {
    const host = el<HTMLElement>("panel-deco");
    for (const g of GROUPS) {
      const row = document.createElement("div");
      // 主题选项多（18 个），换行铺开比横向滚动好找；其余行保持单行滚动
      row.className = g.key === "theme" ? "chip-row wrap" : "chip-row";
      const label = document.createElement("span");
      label.className = "chip-label";
      label.textContent = g.label;
      const chips = document.createElement("div");
      chips.className = "chips";
      g.items.forEach((item, i) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "chip";
        chip.dataset.group = g.key;
        chip.dataset.value = String(i);
        if (item.dot) {
          const dot = document.createElement("i");
          dot.className = "dot";
          dot.style.setProperty("--dot", item.dot);
          chip.appendChild(dot);
        }
        chip.appendChild(document.createTextNode(item.name));
        chip.addEventListener("click", () => this.handlers.override(g.key, i));
        chips.appendChild(chip);
      });
      row.append(label, chips);
      host.appendChild(row);
    }
  }

  switchTab(name: string): void {
    document.querySelectorAll<HTMLButtonElement>(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    el<HTMLElement>("panel-wish").classList.toggle("hidden", name !== "wish");
    el<HTMLElement>("panel-deco").classList.toggle("hidden", name !== "deco");
  }

  setPayload(payload: Payload): void {
    el<HTMLInputElement>("in-n").value = payload.n ?? "";
    el<HTMLInputElement>("in-m").value = payload.m ?? "";
    el<HTMLInputElement>("in-f").value = payload.f ?? "";
    this.syncSelection(payload);
  }

  syncSelection(payload: Payload): void {
    const o = payload.o ?? {};
    document.querySelectorAll<HTMLButtonElement>(".chip").forEach((chip) => {
      const key = chip.dataset.group as keyof Overrides;
      const on = o[key] !== undefined && String(o[key]) === chip.dataset.value;
      chip.classList.toggle("on", on);
      if (on) chip.scrollIntoView({ inline: "nearest", block: "nearest" });
    });
  }

  /** 编辑面板当前实际高度（像素），供取景用。 */
  panelHeight(): number {
    return this.editor.classList.contains("hidden") ? 0 : this.editor.offsetHeight;
  }

  setMode(mode: Mode): void {
    this.mode = mode;
    const edit = mode === "edit";
    this.editor.classList.toggle("hidden", !edit);
    this.viewActions.classList.toggle("hidden", edit);
    if (edit) {
      this.card.classList.remove("show");
      this.closeModal();
    }
  }

  showCard(payload: Payload): void {
    if (this.mode !== "view") return;
    const from = payload.f ?? "";
    const to = payload.n ?? "";
    const msg = payload.m ?? "";
    el<HTMLElement>("card-kicker").textContent = from ? `这是 ${from} 为你种的一棵圣诞树` : "有人为你种了一棵圣诞树";
    el<HTMLElement>("card-msg").textContent = [to ? `${to}：` : "", msg].filter(Boolean).join("\n");
    const sign = el<HTMLElement>("card-sign");
    sign.textContent = from ? `—— ${from}` : "";
    sign.classList.toggle("hidden", !from);
    this.card.classList.add("show");
  }

  hideCard(): void {
    this.card.classList.remove("show");
  }

  focusMessage(): void {
    this.switchTab("wish");
    el<HTMLInputElement>("in-m").focus();
  }

  showFallback(): void {
    this.fallback.classList.remove("hidden");
    this.editor.classList.add("hidden");
    this.viewActions.classList.add("hidden");
  }

  /**
   * 分享面板。先展示长链接；shorten 成功后自动换成短链接（复制和海报都用当前这个）。
   */
  openLinkModal(link: string, deps: { poster: (link: string) => void; shorten: () => Promise<string | null> }): void {
    this.modalBody.replaceChildren();
    let current = link;
    const h = document.createElement("h3");
    h.textContent = "这棵树准备好啦";
    const tip = document.createElement("p");
    tip.className = "tip";
    tip.textContent = "复制链接发给 TA，TA 点开就能看到这棵树和你的祝福。";
    const box = document.createElement("div");
    box.className = "link-box";
    const input = document.createElement("input");
    input.readOnly = true;
    input.value = current;
    input.setAttribute("aria-label", "分享链接");
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "btn primary";
    copy.textContent = "复制链接";
    copy.addEventListener("click", () => void this.copy(current, copy));
    box.append(input, copy);
    const row = document.createElement("div");
    row.className = "row";
    const poster = document.createElement("button");
    poster.type = "button";
    poster.className = "btn ghost";
    poster.textContent = "生成海报图";
    poster.addEventListener("click", () => {
      poster.textContent = "正在生成…";
      poster.disabled = true;
      deps.poster(current);
    });
    row.appendChild(poster);
    this.modalBody.append(h, tip, box, row);
    this.modal.classList.remove("hidden");

    void deps.shorten().then((short) => {
      if (!short || !this.modalBody.contains(input)) return;
      current = short;
      input.value = short;
    });
  }

  showPoster(dataUrl: string): void {
    this.modalBody.replaceChildren();
    const img = document.createElement("img");
    img.className = "poster";
    img.alt = "圣诞祝福海报";
    img.src = dataUrl;
    const tip = document.createElement("p");
    tip.className = "tip";
    tip.style.textAlign = "center";
    tip.textContent = "长按图片保存，再发给 TA（电脑上可右键另存为）";
    this.modalBody.append(img, tip);
  }

  closeModal(): void {
    this.modal.classList.add("hidden");
  }

  private async copy(text: string, button: HTMLButtonElement): Promise<void> {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const input = this.modalBody.querySelector<HTMLInputElement>(".link-box input");
      if (input) {
        input.select();
        try {
          ok = document.execCommand("copy");
        } catch {
          ok = false;
        }
      }
    }
    if (ok) {
      button.textContent = "已复制";
      window.setTimeout(() => {
        button.textContent = "复制链接";
      }, 1600);
    } else {
      const input = this.modalBody.querySelector<HTMLInputElement>(".link-box input");
      if (input) input.select();
      UI.toast("请长按链接手动复制");
    }
  }

  static toast(message: string): void {
    const node = el<HTMLElement>("toast");
    node.textContent = message;
    node.classList.remove("hidden");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => node.classList.add("hidden"), 1800);
  }
}
