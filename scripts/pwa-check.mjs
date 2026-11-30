// PWA check on phones, tablets and desktop, against the REAL app (fixtures providers).
//   1. .env with AI_PROVIDERS=fixtures   2. docker compose up -d --build   3. pnpm screenshots (seeds
//   the demo user + recording)   4. pnpm pwa:check
// For every device it emulates the installed app (display-mode: standalone, navigator.standalone,
// the device's screen size) and, on iPhones, the iOS cold-start bug: a layout viewport 62pt
// shorter than the screen. Then it visits every page/tab and checks:
//   - no horizontal overflow, no page errors, no console errors, no failed same-origin requests;
//   - the phone menu and its backdrop reach the physical bottom edge (--app-h);
//   - installed-app gestures: edge swipe opens the menu, swipe left closes it;
//   - the bottom player sits on the physical bottom edge (--ios-gap);
//   - dialogs fit on screen and their buttons are reachable.
// Exit code 1 on any failure; screenshots of failures go to $PWA_CHECK_OUT (default /tmp).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const env = Object.fromEntries(
  readFileSync(`${root}.env`, "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const BASE = process.env.BASE_URL ?? `http://localhost:${env.WEB_PORT ?? 3100}`;
const OUT = process.env.PWA_CHECK_OUT ?? "/tmp/opennotetaker-pwa-check";
mkdirSync(OUT, { recursive: true });
const CHROME =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const { encode } = await import(
  createRequire(`${root}apps/web/package.json`).resolve("next-auth/jwt")
);
const sql = (q) =>
  execFileSync(
    "docker",
    ["compose", "exec", "-T", "db", "psql", "-U", "ont", "-d", "opennotetaker", "-tAc", q],
    {
      cwd: root,
    },
  )
    .toString()
    .trim();

const userId = sql("select id from users where email = 'demo@example.com'");
const recordingId = sql(
  `select id from recordings where user_id = '${userId}' and status = 'done' order by created_at limit 1`,
);
if (!userId || !recordingId) throw new Error("No demo recording: run `pnpm screenshots` first");
const token = await encode({
  secret: env.AUTH_SECRET,
  salt: "authjs.session-token",
  token: { name: "Roberto Gabriel", email: "demo@example.com", sub: "demo", userId },
});

const IOS_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
// iosGap: simulate the cold-start bug (viewport shorter than the screen by this much).
const DEVICES = [
  { name: "iphone-se", w: 375, h: 667, ua: IOS_UA, iosGap: 0 },
  { name: "iphone-13-mini", w: 375, h: 812, ua: IOS_UA, iosGap: 62 },
  { name: "iphone-16-pro", w: 402, h: 874, ua: IOS_UA, iosGap: 62 },
  { name: "iphone-16-pro-max", w: 440, h: 956, ua: IOS_UA, iosGap: 62, dark: true },
  { name: "pixel-8", w: 412, h: 915, ua: ANDROID_UA, iosGap: 0, dark: true },
  { name: "galaxy-s23", w: 360, h: 780, ua: ANDROID_UA, iosGap: 0 },
  { name: "galaxy-fold", w: 344, h: 882, ua: ANDROID_UA, iosGap: 0 },
  { name: "ipad", w: 820, h: 1180, ua: IOS_UA, iosGap: 0, tablet: true },
  { name: "desktop", w: 1440, h: 900, desktop: true },
];

const PAGES = [
  "/",
  "/tasks",
  "/chat",
  "/search",
  "/usage",
  ...["profile", "connections", "alerts", "sharing", "api"].map((t) => `/settings?tab=${t}`),
  ...[
    "Resumen",
    "Informe",
    "Para ti",
    "Tareas",
    "Preguntar",
    "Infografía",
    "Transcripción",
    "Analíticas",
  ].map((tab) => ({ path: `/recordings/${recordingId}`, tab })),
];

const failures = [];
const fail = async (page, device, where, what) => {
  const file = `${OUT}/${device.name}-${where.replace(/[^a-z0-9]+/gi, "_")}.png`;
  await page.screenshot({ path: file }).catch(() => {});
  failures.push(`${device.name} ${where}: ${what} (${file})`);
};

const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new" });
let checks = 0;

for (const device of DEVICES) {
  for (const scheme of device.dark ? ["light", "dark"] : ["light"]) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`console: ${m.text()}`);
    });
    page.on("response", (r) => {
      if (r.url().startsWith(BASE) && r.status() >= 400)
        errors.push(`HTTP ${r.status()} ${r.url()}`);
    });
    if (device.ua) await page.setUserAgent(device.ua);
    const viewportH = device.h - (device.iosGap ?? 0);
    await page.setViewport({
      width: device.w,
      height: viewportH,
      deviceScaleFactor: device.desktop ? 1 : 2,
      isMobile: !device.desktop,
      hasTouch: !device.desktop,
    });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    if (!device.desktop) {
      // Installed app: standalone display mode + the device's physical screen.
      await page.evaluateOnNewDocument(
        (w, h) => {
          Object.defineProperty(screen, "width", { get: () => w });
          Object.defineProperty(screen, "height", { get: () => h });
          Object.defineProperty(navigator, "standalone", { get: () => true });
          const original = window.matchMedia.bind(window);
          window.matchMedia = (q) =>
            /display-mode:\s*standalone/.test(q)
              ? {
                  matches: true,
                  media: q,
                  onchange: null,
                  addEventListener() {},
                  removeEventListener() {},
                  addListener() {},
                  removeListener() {},
                  dispatchEvent: () => false,
                }
              : original(q);
        },
        device.w,
        device.h,
      );
    }
    await page.setCookie({
      name: "authjs.session-token",
      value: token,
      domain: new URL(BASE).hostname,
      path: "/",
    });

    for (const entry of PAGES) {
      const { path, tab } = typeof entry === "string" ? { path: entry } : entry;
      const where = `${scheme} ${path}${tab ? ` [${tab}]` : ""}`;
      errors.length = 0;
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle0" });
      if (tab) {
        await page.evaluate((t) => {
          [...document.querySelectorAll('[role="tab"]')]
            .find((e) => e.textContent.trim().startsWith(t))
            ?.click();
        }, tab);
      }
      await new Promise((r) => setTimeout(r, 500));
      checks++;
      // On phones, content wider than the device grows the layout viewport (the page zooms
      // out) instead of scrolling, so compare against the device width, not innerWidth.
      const overflow = await page.evaluate(
        (w) => Math.max(document.documentElement.scrollWidth, window.innerWidth) - w,
        device.w,
      );
      if (overflow > 0) await fail(page, device, where, `horizontal overflow ${overflow}px`);
      // The bottom player (recording page, phones): on the physical bottom edge.
      if (path.startsWith("/recordings/") && !device.desktop && !device.tablet) {
        const bottom = await page.evaluate(() => {
          const el = [...document.querySelectorAll("div")].find(
            (d) => getComputedStyle(d).position === "fixed" && d.querySelector('[role="slider"]'),
          );
          return el ? Math.round(el.getBoundingClientRect().bottom) : null;
        });
        if (bottom !== null && Math.abs(bottom - device.h) > 1)
          await fail(page, device, where, `player bottom at ${bottom}, screen is ${device.h}`);
      }
      if (errors.length) await fail(page, device, where, errors.slice(0, 3).join(" | "));
    }

    // Phone menu: the sheet and its backdrop must reach the physical bottom edge.
    if (!device.desktop && !device.tablet) {
      await page.goto(`${BASE}/`, { waitUntil: "networkidle0" });
      await page.evaluate(() =>
        [...document.querySelectorAll("button")]
          .find(
            (b) =>
              /^(Menú|Menu)$/i.test(b.getAttribute("aria-label") ?? "") &&
              b.getBoundingClientRect().width > 0,
          )
          ?.click(),
      );
      await new Promise((r) => setTimeout(r, 700));
      checks++;
      const m = await page.evaluate(() => {
        const sheet = document.querySelector('[data-mobile="true"][data-slot="sidebar"]');
        const backdrop = document.querySelector('[data-slot="sheet-overlay"]');
        return {
          sheet: sheet ? Math.round(sheet.getBoundingClientRect().bottom) : null,
          backdrop: backdrop ? Math.round(backdrop.getBoundingClientRect().bottom) : null,
        };
      });
      if (m.sheet === null) await fail(page, device, `${scheme} menu`, "phone menu did not open");
      else if (m.sheet < device.h - 1 || (m.backdrop ?? 0) < device.h - 1)
        await fail(
          page,
          device,
          `${scheme} menu`,
          `menu ends at ${m.sheet}/${m.backdrop}, screen is ${device.h}`,
        );
    }

    // App gestures (installed app): swipe in from the left edge opens the menu, swipe left closes it.
    if (!device.desktop && !device.tablet) {
      await page.goto(`${BASE}/`, { waitUntil: "networkidle0" });
      const menuOpen = () =>
        page.evaluate(() => {
          const el = document.querySelector('[data-mobile="true"][data-slot="sidebar"]');
          return !!el && el.getBoundingClientRect().right > 10;
        });
      const swipe = async (x0, x1) => {
        const y = Math.round(device.h / 2);
        await page.touchscreen.touchStart(x0, y);
        for (let i = 1; i <= 6; i++) await page.touchscreen.touchMove(x0 + ((x1 - x0) * i) / 6, y);
        await page.touchscreen.touchEnd();
        await new Promise((r) => setTimeout(r, 700));
      };
      checks++;
      await swipe(4, 180);
      if (!(await menuOpen()))
        await fail(page, device, `${scheme} gesture`, "edge swipe did not open the menu");
      else {
        await swipe(200, 20);
        if (await menuOpen())
          await fail(page, device, `${scheme} gesture`, "swipe left did not close the menu");
      }
    }

    // Share dialog: fits, starts on screen, its buttons are reachable.
    await page.goto(`${BASE}/recordings/${recordingId}`, { waitUntil: "networkidle0" });
    await page.evaluate(() =>
      [...document.querySelectorAll("button")]
        .find((b) => b.textContent.trim() === "Compartir" || b.querySelector(".lucide-share-2"))
        ?.click(),
    );
    await new Promise((r) => setTimeout(r, 1500));
    checks++;
    const d = await page.evaluate(() => {
      const el = document.querySelector('[data-slot="dialog-content"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const done = [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Hecho");
      const dr = done?.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, doneBottom: dr?.bottom };
    });
    const vh = await page.evaluate(() => window.innerHeight);
    if (!d) await fail(page, device, `${scheme} share dialog`, "did not open");
    else if (d.top < 0 || d.bottom > vh + 1 || d.left < 0 || d.right > device.w + 1)
      await fail(page, device, `${scheme} share dialog`, `off screen ${JSON.stringify(d)}`);
    else if (!d.doneBottom || d.doneBottom > vh + 1)
      await fail(page, device, `${scheme} share dialog`, "Done button not reachable");

    await ctx.close();
  }
}
await browser.close();

console.log(`${checks} checks on ${DEVICES.length} devices`);
if (failures.length) {
  console.log(`✗ ${failures.length} failures:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("✓ PWA check passed");
