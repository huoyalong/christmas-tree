import type { TreeParams } from "./params";
import { ParticleTree, type TreeLayout } from "./tree2d";

export interface StageDeps {
  onGrown?: () => void;
}

const GROW_FAST = 750;
const GROW_FULL = 2200;
const easeOut = (x: number): number => 1 - Math.pow(1 - x, 3);

export class Stage2D {
  private tree: ParticleTree;
  private canvas: HTMLCanvasElement;
  private container: HTMLElement;
  private deps: StageDeps;
  private resizeObs: ResizeObserver;
  private raf = 0;
  private params: TreeParams | null = null;
  private born = performance.now();
  private duration = GROW_FULL;
  private grown = false;

  constructor(container: HTMLElement, deps: StageDeps = {}) {
    this.container = container;
    this.deps = deps;
    this.canvas = document.createElement("canvas");
    container.appendChild(this.canvas);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D not supported");
    this.tree = new ParticleTree(this.canvas);
    this.fit();
    this.resizeObs = new ResizeObserver(() => this.fit());
    this.resizeObs.observe(container);
    this.raf = requestAnimationFrame(this.tick);
  }

  setParams(p: TreeParams, fast: boolean): void {
    this.params = p;
    this.tree.setParams(p);
    this.born = performance.now();
    this.duration = fast ? GROW_FAST : GROW_FULL;
    this.grown = false;
  }

  setLayout(layout: Partial<TreeLayout>): void {
    this.tree.setLayout(layout);
  }

  snapshot(): HTMLCanvasElement {
    const cv = document.createElement("canvas");
    const poster = new ParticleTree(cv, { top: 0.08, height: 0.48, maxW: 0.66 });
    poster.resize(1080, 1440, 1);
    poster.setParams(this.params as TreeParams);
    poster.render(1.2, 1);
    return cv;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.canvas.remove();
  }

  private fit(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.tree.resize(w, h, Math.min(window.devicePixelRatio || 1, 2));
  }

  private tick = (now: number): void => {
    const g = easeOut(Math.min(1, (now - this.born) / this.duration));
    this.tree.render(now / 1000, g);
    if (g >= 1 && !this.grown) {
      this.grown = true;
      this.deps.onGrown?.();
    }
    this.raf = requestAnimationFrame(this.tick);
  };
}
