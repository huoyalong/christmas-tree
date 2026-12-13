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
    // 原极光组合被嫌丑，换成冰蓝 + 月夜，干净清透
    name: "03-buddy",
    s: 888888,
    o: { theme: 2, sc: 5, sh: 3, lc: 1, tp: 0, ot: 2 },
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
  {
    name: "06-bff",
    s: 111213,
    o: { theme: 5, fv: 5, sc: 5, sh: 6, lc: 3, tp: 2, ot: 0 },
    n: "我的宝贝闺蜜",
    m: "新的一年也要美美地夯爆了！你的快乐我承包一半，这棵树承包另一半",
    f: "你的电子闺蜜",
  },
  {
    name: "07-introvert",
    s: 141516,
    o: { theme: 2, sc: 0, sh: 5, lc: 1, tp: 0, ot: 2 },
    n: "i 人好朋友",
    m: "谢谢你替我已读乱回。这棵树替我说话：圣诞快乐，明年继续缩着！",
    f: "树后的 e 人",
  },
  {
    name: "08-cat",
    s: 20261225,
    o: { theme: 0, sc: 0, sh: 1, lc: 2, tp: 0, ot: 3 },
    n: "猫主子",
    m: "罐头已备好，猫粮管够。这棵树归你抓，但彩球不许薅！",
    f: "铲屎官一号",
  },
  {
    name: "09-classmate",
    s: 888666,
    o: { theme: 1, sc: 2, sh: 4, lc: 0, tp: 3, ot: 1 },
    n: "老同学",
    m: "一年没见，你在他乡还好吗？这棵树替我陪你过圣诞！",
    f: "想你的上铺",
  },
  {
    name: "10-kid",
    s: 666999,
    o: { theme: 5, sc: 0, sh: 3, lc: 2, tp: 1, ot: 0 },
    n: "熊孩子",
    m: "圣诞老人说你今年表现一般，但树先给你，明年继续争取！",
    f: "假装圣诞老人",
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
