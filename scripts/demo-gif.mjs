// Records docs/assets/demo.gif from the REAL app (fixtures mode, same demo data as
// `pnpm screenshots`, which must have run once): home → recording → "For you" → ask a question →
// tasks → add to Google Calendar with confirmation. Frames are captured with Chrome and encoded
// with the ffmpeg inside the worker image (no local ffmpeg needed).
//   pnpm screenshots && node scripts/demo-gif.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const env = Object.fromEntries(
  readFileSync(`${root}.env`, "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
if (env.AI_PROVIDERS !== "fixtures") throw new Error("Set AI_PROVIDERS=fixtures in .env first");
const BASE = process.env.BASE_URL ?? `http://localhost:${env.WEB_PORT ?? 3100}`;
const CHROME =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const LANG = process.env.DEMO_LANG ?? "es";
const OUT = `${root}docs/assets/${LANG === "en" ? "demo-en" : "demo"}.gif`;
const { encode } = await import(
  createRequire(`${root}apps/web/package.json`).resolve("next-auth/jwt")
);
const compose = (...args) =>
  execFileSync("docker", ["compose", ...args], { cwd: root, encoding: "utf8" });
const sql = (q) =>
  compose("exec", "-T", "db", "psql", "-U", "ont", "-d", "opennotetaker", "-tAc", q).trim();

const userId = sql("select id from users where email = 'demo@example.com'");
const recordingId = sql(
  `select id from recordings where user_id = '${userId}' and status = 'done' order by created_at limit 1`,
);
if (!userId || !recordingId) throw new Error("Run `pnpm screenshots` first (it seeds the demo)");
const token = await encode({
  secret: env.AUTH_SECRET,
  salt: "authjs.session-token",
  token: { name: "Roberto Gabriel", email: "demo@example.com", sub: "demo", userId },
});
// Google Calendar connected for the confirm step (fixtures: a simulated calendar, nothing real).
sql(`insert into integrations(user_id, provider, encrypted_tokens, status, scopes)
  values ('${userId}', 'google', 'demo', 'active', '{https://www.googleapis.com/auth/calendar.app.created}')
  on conflict (user_id, provider) do update set scopes = excluded.scopes, status = 'active'`);
sql(`update user_settings set locale = '${LANG}' where user_id = '${userId}'`);
// Start the "Ask" tab from an empty conversation (the demo user's chat about this recording only).
sql(`delete from chats where user_id = '${userId}' and recording_id = '${recordingId}'`);

const frames = path.join(root, ".demo-frames");
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames);
let n = 0;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  const page = await browser.newPage();
  await browser.setCookie({
    name: "authjs.session-token",
    value: token,
    domain: new URL(BASE).hostname,
    path: "/",
  });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  await page.setViewport({ width: 1280, height: 760, deviceScaleFactor: 1 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  /** Captures `seconds` of the screen at 8 fps (holds and transitions alike). */
  const film = async (seconds) => {
    for (let i = 0; i < Math.round(seconds * 8); i++) {
      await page.screenshot({ path: path.join(frames, `${String(n++).padStart(4, "0")}.png`) });
      await sleep(60);
    }
  };
  const click = async (xpath) => {
    const [el] = await page.$$(`xpath/${xpath}`);
    if (!el) throw new Error(`Not found: ${xpath}`);
    await el.click();
  };
  const t =
    LANG === "en"
      ? {
          forYou: "For you",
          tasks: "Tasks",
          ask: "Ask",
          add: "Add to Google Calendar",
          q: "What did I promise Laura?",
        }
      : {
          forYou: "Para ti",
          tasks: "Tareas",
          ask: "Preguntar",
          add: "Añadir a Google Calendar",
          q: "¿Qué le prometí a Laura?",
        };

  await page.goto(`${BASE}/`, { waitUntil: "networkidle0" });
  await film(1.6);
  await page.goto(`${BASE}/recordings/${recordingId}`, { waitUntil: "networkidle0" });
  await film(1.8);
  await page.evaluate(() => window.scrollBy({ top: 520, behavior: "smooth" }));
  await film(1.6);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await sleep(500);
  await click(`/.//button[@role="tab"][contains(., "${t.forYou}")]`);
  await film(2);
  await click(`/.//button[@role="tab"][contains(., "${t.ask}")]`);
  await sleep(400);
  await page.type("textarea", t.q, { delay: 35 });
  await film(0.6);
  await page.keyboard.press("Enter");
  await film(3.2);
  await page.goto(`${BASE}/tasks`, { waitUntil: "networkidle0" });
  await film(1.2);
  await click('/.//button[@aria-label][.//*[name()="svg"]][contains(@aria-label, "alendar")]');
  await film(0.8);
  await click(`/.//*[@role="menuitem"][contains(., "${t.add}")]`);
  await film(2.2);
} finally {
  await browser.close();
  sql(`delete from integrations where user_id = '${userId}' and provider = 'google'`);
  sql(`update user_settings set locale = null where user_id = '${userId}'`);
}

// Encode with the worker image's ffmpeg: two-pass palette for a crisp, small GIF.
const image = compose("config", "--images")
  .split(/\r?\n/)
  .find((l) => l.includes("opennotetaker-worker"));
execFileSync(
  "docker",
  [
    "run",
    "--rm",
    "--entrypoint",
    "ffmpeg",
    "-v",
    `${frames}:/f`,
    image,
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "8",
    "-i",
    "/f/%04d.png",
    "-vf",
    "scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle",
    "-loop",
    "0",
    "/f/demo.gif",
  ],
  { stdio: "inherit" },
);
execFileSync("cp", [path.join(frames, "demo.gif"), OUT]);
rmSync(frames, { recursive: true, force: true });
console.log(`✓ ${path.relative(root, OUT)} (${n} frames)`);
