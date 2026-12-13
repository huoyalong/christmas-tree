// 热梗宣传图截图脚本：真实等待生长动画 + 祝福卡出现后再截
// 用法：node promo/meme-shots.mjs [desktop]
//   默认手机 390×844 @3x；加 desktop 参数出 1440×900 @2x 宽屏版（文字在左、树在右）
import { chromium } from "playwright-core";

const DESKTOP = process.argv[2] === "desktop";
const BASE = "http://127.0.0.1:5186/dist/index.html";
const PREFIX = DESKTOP ? "meme-dt-" : "meme-";

const VARIANTS = [
  {
    name: "01-boss",
    s: 20251225,
    o: { theme: 0, sc: 3, sh: 2, lc: 1, tp: 0, ot: 0 },
    n: "老板",
    m: "您画的饼，我种成了树——今年业绩夯爆了！",
    f: "工位显眼包",
  },
  {
    name: "02-self",
    s: 666888,
    o: { theme: 1, sc: 5, sh: 4, lc: 0, tp: 4, ot: 1 },
    n: "亲爱的老己",
    m: "今年螺丝拧得很紧，这棵树替你松口气。爱你老己！",
    f: "去年的我",
  },
  {
    name: "03-buddy",
    s: 888888,
    o: { theme: 4, sc: 1, sh: 3, lc: 1, tp: 0, ot: 2 },
    n: "摸鱼搭子",
    m: "养龙虾千日，用龙虾一时。今年的鱼全在树上了，明年接着养！",
    f: "隔壁工位",
  },
  {
    name: "04-love",
    s: 520520,
    o: { theme: 3, sc: 4, sh: 6, lc: 3, tp: 2, ot: 0 },
    n: "公主大人",
    m: "公主请收树！别人的雪是天下的，你的树是我种的。",
    f: "圣诞老人本老人",
  },
  {
    name: "05-mom",
    s: 20260101,
    o: { theme: 5, sc: 2, sh: 1, lc: 0, tp: 4, ot: 0 },
    n: "老妈",
    m: "您的DNA是见空地就想种菜，我的是种树。这棵您收好！",
    f: "您养的娃",
  },
];

const b64url = (bytes) => Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (p) => b64url(Buffer.from(JSON.stringify(p), "utf8"));

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--mute-audio"],
});
const page = await browser.newPage(
  DESKTOP
    ? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }
    : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 },
);

for (const v of VARIANTS) {
  const d = enc({ v: 1, s: v.s, o: v.o, n: v.n, m: v.m, f: v.f });
  await page.goto(`${BASE}?d=${d}`, { waitUntil: "load" });
  // 生长动画 2.2s + 祝福卡淡入，留足余量；顺带让灯效闪烁几轮
  await page.waitForTimeout(6500);
  await page.screenshot({ path: `shots/${PREFIX}${v.name}.png` });
  console.log(`${PREFIX}${v.name}.png done`);
}

await browser.close();
console.log("all done");
