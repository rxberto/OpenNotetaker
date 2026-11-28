// Generates the PWA icons in apps/web/public/icons from the brand mark (pnpm icons).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const CHROME =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const bars =
  '<g stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M14 29v6M23 21v22M32 13v38M41 24v16M50 29v6"/></g>';
const svgs = {
  // Regular icon: rounded square.
  icon: readFileSync(`${root}apps/web/src/app/icon.svg`, "utf8"),
  // Maskable/Apple: full-bleed background, mark inside the safe zone.
  full: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 88 88"><rect x="-12" y="-12" width="88" height="88" fill="#0b0b0b"/>${bars}</svg>`,
  // Android badge: white mark on transparent.
  badge: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${bars}</svg>`,
};
const targets = [
  ["icon-192.png", "icon", 192],
  ["icon-512.png", "icon", 512],
  ["maskable-512.png", "full", 512],
  ["apple-touch-icon.png", "full", 180],
  ["badge-96.png", "badge", 96],
];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
for (const [file, kind, size] of targets) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svgs[kind].replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.screenshot({ path: `${root}apps/web/public/icons/${file}`, omitBackground: true });
  console.log(`✓ icons/${file}`);
}
await browser.close();
