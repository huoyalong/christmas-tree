import QRCode from "qrcode";
import type { Payload, Theme } from "./params";

export interface PosterInput {
  image: HTMLCanvasElement;
  payload: Payload;
  link: string;
  theme: Theme;
}

const W = 1080;
const H = 1440;
const PAD = 72;
const ACCENT = "#f5c451";
const TEXT = "#f4f7fb";
const MUTED = "#b7c3d6";

const FONT = `-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): { lines: string[]; overflow: boolean } {
  const lines: string[] = [];
  let line = "";
  for (const ch of text) {
    if (ch === "\n") {
      lines.push(line);
      line = "";
      continue;
    }
    if (line && ctx.measureText(line + ch).width > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[kept.length - 1];
    while (last && ctx.measureText(last + "…").width > maxWidth) last = last.slice(0, -1);
    kept[kept.length - 1] = `${last}…`;
    return { lines: kept, overflow: true };
  }
  return { lines, overflow: false };
}

export async function makePoster(input: PosterInput): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d unavailable");

  ctx.fillStyle = input.theme.skyTop;
  ctx.fillRect(0, 0, W, H);
  const img = input.image;
  const scale = Math.max(W / img.width, H / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);

  const scrim = ctx.createLinearGradient(0, H * 0.58, 0, H * 0.8);
  scrim.addColorStop(0, "rgba(0,0,0,0)");
  scrim.addColorStop(1, "rgba(6,12,26,0.9)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, H * 0.58, W, H * 0.22);
  ctx.fillStyle = "rgba(6,12,26,0.9)";
  ctx.fillRect(0, H * 0.8, W, H * 0.2);

  const { payload: p } = input;
  const from = p.f ?? "";
  const to = p.n ?? "";
  const msg = p.m ?? "";

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 14;

  ctx.fillStyle = TEXT;
  ctx.font = `600 44px ${FONT}`;
  ctx.fillText("种一棵圣诞树", PAD, 110);
  ctx.fillStyle = MUTED;
  ctx.font = `400 26px ${FONT}`;
  ctx.fillText("为在意的人", PAD, 154);

  ctx.fillStyle = ACCENT;
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(from ? `这是 ${from} 为你种的圣诞树` : "有人为你种了一棵圣诞树", PAD, 1150);

  const text = [to ? `${to}：` : "", msg].join("");
  const textWidth = W - PAD * 2 - 230;
  let size = 44;
  ctx.font = `400 ${size}px ${FONT}`;
  if (ctx.measureText(text).width > textWidth * 2) size = 38;
  ctx.font = `400 ${size}px ${FONT}`;
  const { lines } = wrap(ctx, text, textWidth, 3);
  const lineHeight = size * 1.42;
  const top = 1196;
  ctx.fillStyle = TEXT;
  lines.forEach((l, i) => ctx.fillText(l, PAD, top + i * lineHeight));
  const signY = top + lines.length * lineHeight + 16;
  if (from) {
    ctx.fillStyle = MUTED;
    ctx.font = `400 32px ${FONT}`;
    ctx.fillText(`—— ${from}`, PAD, signY);
  }

  const qrSize = 190;
  const padQ = 22;
  const qrX = W - PAD - qrSize - padQ;
  const qrY = 1150 - padQ;
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  const boxW = qrSize + padQ * 2;
  const boxH = qrSize + padQ * 2 + 52;
  const x = qrX;
  const y = qrY;
  const r = 20;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + boxW - r, y);
  ctx.quadraticCurveTo(x + boxW, y, x + boxW, y + r);
  ctx.lineTo(x + boxW, y + boxH - r);
  ctx.quadraticCurveTo(x + boxW, y + boxH, x + boxW - r, y + boxH);
  ctx.lineTo(x + r, y + boxH);
  ctx.quadraticCurveTo(x, y + boxH, x, y + boxH - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, input.link, { width: qrSize, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f1a30", light: "#ffffff" } });
  ctx.drawImage(qrCanvas, qrX + padQ, qrY + padQ);
  ctx.fillStyle = "#0f1a30";
  ctx.font = `500 24px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText("长按识别 · 收下这棵树", qrX + boxW / 2, qrY + boxH - 18);

  ctx.textAlign = "left";

  return canvas.toDataURL("image/jpeg", 0.92);
}
