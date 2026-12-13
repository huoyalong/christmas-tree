// - 核心页面不依赖本服务：前端所有上报都是「发完不管」，失败静默
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const here = path.dirname(fileURLToPath(import.meta.url));

// ---------- 配置 ----------
const CONFIG_PATH = process.env.CT_CONFIG ?? "/opt/christmas-tree/config.json";
const DATA_DIR = process.env.CT_DATA ?? "/opt/christmas-tree/data";

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
const HOST = config.host ?? "127.0.0.1";
const PORT = Number(config.port ?? 8787);
/** 对外地址（不带结尾斜杠），短链与跳转都用它拼 */
const BASE = String(config.publicBase ?? "").replace(/\/+$/, "");
const PAGE = `${BASE}/christmas-tree/`;
const ADMIN_HASH = createHash("sha256").update(String(config.adminKey ?? "")).digest("hex");
const RETAIN_DAYS = Number(config.retainDays ?? 50);
/** 明细（含 IP）保留天数，到期自动删除 */
const RETAIN_MS = RETAIN_DAYS * 86400000;
/** 短链到此时间后失效，统一跳到首页（重新种一棵） */
const LINK_UNTIL = Date.parse(String(config.linkExpire ?? "2027-02-01T00:00:00+08:00"));
/** 短链表的上限，防止被刷爆 */
const LINK_CAP = Number(config.linkCap ?? 50000);

// ---------- 数据 ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, "stats.db"));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  CREATE TABLE IF NOT EXISTS events (
    id     INTEGER PRIMARY KEY,
    ts     INTEGER NOT NULL,
    event  TEXT NOT NULL,
    mode   TEXT NOT NULL,
    tree   TEXT NOT NULL,
    ip     TEXT NOT NULL,
    client TEXT NOT NULL,
    ua     TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_events_ts ON events (ts);
  CREATE INDEX IF NOT EXISTS idx_events_tree ON events (tree);
  CREATE TABLE IF NOT EXISTS links (
    code    TEXT PRIMARY KEY,
    d       TEXT NOT NULL,
    created INTEGER NOT NULL,
    hits    INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS archive (
    event  TEXT NOT NULL,
    mode   TEXT NOT NULL,
    n      INTEGER NOT NULL,
    PRIMARY KEY (event, mode)
  );
`);

const DAY_SQL = "date(ts / 1000, 'unixepoch', '+8 hours')";
const q = {
  insert: db.prepare("INSERT INTO events (ts, event, mode, tree, ip, client, ua) VALUES (?, ?, ?, ?, ?, ?, ?)"),
  archive: db.prepare("SELECT event, mode, n FROM archive"),
  archivedN: db.prepare("SELECT n FROM archive WHERE event = ? AND mode = ?"),
  purgeArchive: db.prepare(
    `INSERT INTO archive (event, mode, n) SELECT event, mode, COUNT(*) FROM events WHERE ts < ? GROUP BY event, mode
     ON CONFLICT (event, mode) DO UPDATE SET n = n + excluded.n`,
  ),
  purge: db.prepare("DELETE FROM events WHERE ts < ?"),
  totals: db.prepare("SELECT event, mode, COUNT(*) AS n, COUNT(DISTINCT ip) AS people FROM events GROUP BY event, mode"),
  peopleAll: db.prepare("SELECT COUNT(DISTINCT ip) AS people, COUNT(*) AS n FROM events"),
  dailyVisitors: db.prepare(`SELECT ${DAY_SQL} AS day, COUNT(DISTINCT ip) AS people FROM events GROUP BY day ORDER BY day`),
  daily: db.prepare(
    `SELECT ${DAY_SQL} AS day, event, COUNT(*) AS n, COUNT(DISTINCT ip) AS people FROM events GROUP BY day, event ORDER BY day`,
  ),
  clients: db.prepare(
    "SELECT client, COUNT(*) AS n, COUNT(DISTINCT ip) AS people FROM events WHERE event = 'open' GROUP BY client ORDER BY people DESC",
  ),
  topTrees: db.prepare(
    "SELECT tree, COUNT(*) AS opens, COUNT(DISTINCT ip) AS people FROM events WHERE event = 'open' AND mode = 'view' GROUP BY tree ORDER BY opens DESC, people DESC LIMIT 12",
  ),
  recent: db.prepare("SELECT ts, event, mode, tree, ip, client FROM events ORDER BY id DESC LIMIT 300"),
  all: db.prepare("SELECT ts, event, mode, tree, ip, client FROM events ORDER BY id"),
  linkCount: db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(hits), 0) AS hits FROM links"),
  linkGet: db.prepare("SELECT d FROM links WHERE code = ?"),
  linkPut: db.prepare("INSERT INTO links (code, d, created, hits) VALUES (?, ?, ?, 0)"),
  linkHit: db.prepare("UPDATE links SET hits = hits + 1 WHERE code = ?"),
};

// ---------- 工具 ----------
const fmtTime = (ms) =>
  new Date(ms).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function send(res, status, type, body) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}

const json = (res, status, obj) => send(res, status, "application/json; charset=utf-8", JSON.stringify(obj));

function readBody(req, limit = 2048) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("body too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function clientOf(ua) {
  if (/MicroMessenger/i.test(ua)) return "微信";
  if (/QQ\/|Weibo|Quark|UCBrowser|baiduboxapp|AlipayClient/i.test(ua)) return "手机 App";
  if (/Android/i.test(ua)) return "安卓浏览器";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS 浏览器";
  if (/Windows|Macintosh|Mac OS X|Linux|CrOS/i.test(ua)) return "电脑";
  return "其他";
}

// 同一 IP 对同一棵树的「打开」在 30 分钟内只记一次（刷新、来回切换不算）
const OPEN_WINDOW_MS = 30 * 60000;
const seenOpen = new Map();
function firstOpen(ip, tree) {
  const key = `${ip}|${tree}`;
  const now = Date.now();
  const until = seenOpen.get(key);
  if (until && until > now) return false;
  seenOpen.set(key, now + OPEN_WINDOW_MS);
  return true;
}

// 简单限流：每个 IP 在时间窗内最多 N 次（微信用户多在运营商 NAT 后面，额度放宽）
const buckets = new Map();
function allow(ip, name, limit, windowMs) {
  const key = `${name}|${ip}`;
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.reset) {
    b = { n: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.n += 1;
  return b.n <= limit;
}

function keyOk(value) {
  if (!value) return false;
  const hash = createHash("sha256").update(String(value)).digest("hex");
  return hash.length === ADMIN_HASH.length && timingSafeEqual(Buffer.from(hash), Buffer.from(ADMIN_HASH));
}

const D_RE = /^[A-Za-z0-9_-]{8,600}$/;
function validD(d) {
  if (typeof d !== "string" || !D_RE.test(d)) return false;
  try {
    const raw = JSON.parse(Buffer.from(d, "base64url").toString("utf8"));
    return !!raw && typeof raw === "object" && typeof raw.s === "number";
  } catch {
    return false;
  }
}

// 去掉 0 / 1 / I / O 这些容易看混的字符
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
function newCode() {
  const bytes = randomBytes(6);
  let out = "";
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

function record(event, mode, tree, ip, ua) {
  q.insert.run(Date.now(), event, mode, tree, ip, clientOf(ua), String(ua).slice(0, 200));
}

function stats() {
  const totals = {};
  for (const row of q.archive.all()) totals[`${row.event}:${row.mode}`] = { n: row.n, people: 0 };
  for (const row of q.totals.all()) {
    // 次数 = 明细里的 + 已清理归档的；人数只能按还在的明细去重
    const slot = (totals[`${row.event}:${row.mode}`] ??= { n: 0, people: 0 });
    slot.n = row.n + (q.archivedN.get(row.event, row.mode)?.n ?? 0);
    slot.people = row.people;
  }
  const byDay = {};
  for (const v of q.dailyVisitors.all()) {
    byDay[v.day] = { visitors: v.people, plant: { n: 0, people: 0 }, open: { n: 0, people: 0 } };
  }
  for (const r of q.daily.all()) {
    const day = (byDay[r.day] ??= { visitors: 0, plant: { n: 0, people: 0 }, open: { n: 0, people: 0 } });
    day[r.event].n = r.n;
    day[r.event].people = r.people;
  }
  const links = q.linkCount.get();
  const all = q.peopleAll.get();
  return {
    generatedAt: Date.now(),
    note: "人数按 IP 去重，是近似值：同一个 Wi-Fi 或运营商出口会共用一个 IP。",
    retainDays: RETAIN_DAYS,
    all: { n: all.n, people: all.people },
    totals,
    byDay,
    clients: q.clients.all(),
    topTrees: q.topTrees.all(),
    recent: q.recent.all().map((r) => ({ ...r, time: fmtTime(r.ts) })),
    links: { count: links.n, hits: links.hits, expireAt: LINK_UNTIL },
  };
}

function csv() {
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const EVENT = { open: "打开", plant: "种树" };
  const MODE = { view: "收到树", edit: "自己种" };
  const rows = ["时间,IP,事件,来源,树,客户端"];
  for (const r of q.all.all()) {
    rows.push([fmtTime(r.ts), r.ip, EVENT[r.event] ?? r.event, MODE[r.mode] ?? r.mode, r.tree, r.client].map(esc).join(","));
  }
  return `\uFEFF${rows.join("\r\n")}`;
}

function purge() {
  const before = Date.now() - RETAIN_MS;
  // 明细删掉之前先把次数累加进归档表，累计数字不会丢
  q.purgeArchive.run(before);
  const info = q.purge.run(before);
  if (info.changes) console.log(`[purge] removed ${info.changes} events older than ${RETAIN_DAYS} days`);
  const now = Date.now();
  for (const [k, until] of seenOpen) if (until < now) seenOpen.delete(k);
  for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
}

const adminHtml = fs.readFileSync(path.join(here, "admin.html"));

// ---------- 路由 ----------
async function route(req, res) {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  const ip = String(req.headers["x-real-ip"] || req.socket.remoteAddress || "").replace(/^::ffff:/, "");
  const ua = String(req.headers["user-agent"] ?? "");
  const key = url.searchParams.get("key");

  if (req.method === "GET" && p === "/healthz") return send(res, 200, "text/plain; charset=utf-8", "ok");

  // 短链跳转：/t/<code> -> /christmas-tree/?d=<原参数>
  if (req.method === "GET" && /^\/t\/[A-Za-z0-9]{4,12}$/.test(p)) {
    const code = p.slice(3);
    const row = Date.now() < LINK_UNTIL ? q.linkGet.get(code) : undefined;
    const location = row ? `${PAGE}?d=${row.d}` : PAGE;
    if (row) q.linkHit.run(code);
    res.writeHead(302, { Location: location, "Cache-Control": "no-cache" });
    return res.end();
  }

  // 上报：{ e: "open" | "plant", m: "view" | "edit", id: "<16 位十六进制，树的身份>" }
  if (req.method === "POST" && p === "/collect") {
    if (!allow(ip, "collect", 240, 10 * 60000)) return send(res, 429, "text/plain; charset=utf-8", "slow down");
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return send(res, 400, "text/plain; charset=utf-8", "bad request");
    }
    const { e, m, id } = body ?? {};
    if ((e !== "open" && e !== "plant") || (m !== "view" && m !== "edit") || !/^[0-9a-f]{16}$/.test(String(id))) {
      return send(res, 400, "text/plain; charset=utf-8", "bad request");
    }
    if (e !== "open" || firstOpen(ip, String(id))) record(e, m, String(id), ip, ua);
    res.writeHead(204);
    return res.end();
  }

  // 建短链：{ d: "<链接里的 d 参数>" } -> { url }
  if (req.method === "POST" && p === "/shorten") {
    if (!allow(ip, "shorten", 30, 10 * 60000)) return json(res, 429, { error: "slow down" });
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return json(res, 400, { error: "bad request" });
    }
    if (!validD(body?.d)) return json(res, 400, { error: "bad request" });
    if (q.linkCount.get().n >= LINK_CAP) return json(res, 503, { error: "full" });
    const d = String(body.d);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      try {
        q.linkPut.run(code, d, Date.now());
        return json(res, 200, { url: `${BASE}/t/${code}` });
      } catch {
        // 码撞上了，换一个再试
      }
    }
    return json(res, 503, { error: "retry" });
  }

  // 以下只有持有密钥的人能看
  if (!keyOk(key)) return send(res, 404, "text/plain; charset=utf-8", "Not Found");
  if (req.method === "GET" && p === "/admin") return send(res, 200, "text/html; charset=utf-8", adminHtml);
  if (req.method === "GET" && p === "/stats") return json(res, 200, stats());
  if (req.method === "GET" && p === "/export") {
    return send(res, 200, "text/csv; charset=utf-8", csv());
  }
  return send(res, 404, "text/plain; charset=utf-8", "Not Found");
}

purge();
setInterval(purge, 6 * 3600 * 1000).unref();

http
  .createServer((req, res) => {
    route(req, res).catch((err) => {
      console.error("[error]", req.method, req.url, err instanceof Error ? err.message : err);
      if (!res.headersSent) send(res, 500, "text/plain; charset=utf-8", "error");
      else res.end();
    });
  })
  .listen(PORT, HOST, () => {
    console.log(`christmas-tree api listening on http://${HOST}:${PORT} (data: ${DATA_DIR})`);
  });
