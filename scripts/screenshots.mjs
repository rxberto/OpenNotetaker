// Regenerates the README images in docs/assets/.
//   pnpm build && pnpm screenshots
// Real screenshots: starts the built web app with throwaway secrets and a minted session cookie
// (no Google login, no database writes). Concepts: renders docs/assets/concepts/*.html.
// Needs Google Chrome (override with CHROME_PATH).
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const webRequire = createRequire(`${root}apps/web/package.json`);
const { encode } = await import(webRequire.resolve("next-auth/jwt"));

const CHROME =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 3990;
const BASE = `http://localhost:${PORT}`;
const secret = randomBytes(32).toString("base64");
const COOKIE = "authjs.session-token";

const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
  cwd: `${root}apps/web`,
  stdio: "ignore",
  env: {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: "postgres://unused:unused@localhost:1/unused",
    APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    AUTH_SECRET: secret,
    GOOGLE_CLIENT_ID: "screenshots",
    GOOGLE_CLIENT_SECRET: "screenshots",
    ALLOWED_EMAILS: "demo@example.com",
  },
});

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("web server did not start (did you run `pnpm build`?)");
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  await waitForServer();
  const token = await encode({
    secret,
    salt: COOKIE,
    token: { name: "Roberto Gabriel", email: "demo@example.com", sub: "demo" },
  });
  const page = await browser.newPage();
  const shot = async (url, path, width, height, scale = 2) => {
    await page.setViewport({ width, height, deviceScaleFactor: scale });
    await page.goto(url, { waitUntil: "networkidle0" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${root}docs/assets/${path}` });
    console.log(`✓ docs/assets/${path}`);
  };

  await shot(`${BASE}/login`, "screenshots/login.png", 1280, 800);
  await browser.setCookie({ name: COOKIE, value: token, domain: "localhost", path: "/" });
  await shot(`${BASE}/`, "screenshots/home.png", 1440, 900);
  await shot(`${BASE}/`, "screenshots/home-mobile.png", 390, 844, 3);

  for (const name of ["recording", "chat"]) {
    await shot(
      `file://${root}docs/assets/concepts/${name}.html`,
      `concepts/${name}.png`,
      1440,
      900,
    );
  }
  // The banner embeds concepts/recording.png, so it goes last.
  await shot(`file://${root}docs/assets/concepts/hero.html`, "hero.png", 1280, 640);
  await shot(`file://${root}docs/assets/concepts/hero.html?lang=es`, "hero-es.png", 1280, 640);
} finally {
  await browser.close();
  server.kill();
}
