// 统计上报与短链。全部「发完不管」：失败静默，任何情况下不影响种树主流程。
// 只有构建时配置了 VITE_API_BASE（正式服）才启用；GitHub Pages 预览版不上报。
import { API_BASE } from "./params";

type EventName = "open" | "plant";

const enabled = (): boolean => API_BASE !== "";

// 同一次浏览里，同一棵树的同一事件只报一次（刷新页面会重新计）
const reported = new Set<string>();

/** 给每棵树算一个 16 位十六进制的身份：由链接里的 d 参数散列得到，短链和长链结果一致 */
function treeId(d: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < d.length; i++) {
    const c = d.charCodeAt(i);
    h1 = (Math.imul(h1, 31) ^ c) >>> 0;
    h2 = (Math.imul(h2, 131) + c) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

/** 上报一次事件：open = 打开页面（m 区分「收到树」和「来种树」），plant = 送出了一棵树 */
export function report(event: EventName, d: string, mode: "view" | "edit"): void {
  if (!enabled()) return;
  const key = `${event}:${mode}:${d}`;
  if (reported.has(key)) return;
  reported.add(key);
  try {
    const body = JSON.stringify({ e: event, m: mode, id: treeId(d) });
    const url = `${API_BASE}/collect`;
    if (typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
    } else {
      void fetch(url, { method: "POST", body, keepalive: true }).catch(() => undefined);
    }
  } catch {
    // 忽略：统计失败不影响使用
  }
}

/** 把长链接换成短链；拿不到就返回 null，调用方继续用长链接 */
export async function shorten(d: string): Promise<string | null> {
  if (!enabled()) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${API_BASE}/shorten`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ d }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { url?: unknown };
    return typeof body.url === "string" && /^https?:\/\//.test(body.url) ? body.url : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
