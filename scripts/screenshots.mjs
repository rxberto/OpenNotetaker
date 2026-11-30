// Regenerates the README images in docs/assets/ from the REAL app.
//   1. .env with AI_PROVIDERS=fixtures   2. docker compose up -d --build   3. pnpm screenshots
// Seeds a demo user, uploads a synthetic 52-minute audio (the fixtures providers return the
// bundled sample meeting), waits for the pipeline and captures light/dark/mobile views.
// Concept images (screens that don't exist yet) are rendered from docs/assets/concepts/*.html.
// Needs Google Chrome (override with CHROME_PATH).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
if (env.AI_PROVIDERS !== "fixtures") throw new Error("Set AI_PROVIDERS=fixtures in .env first");
const BASE = process.env.BASE_URL ?? `http://localhost:${env.WEB_PORT ?? 3100}`;
const CHROME =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const COOKIE = "authjs.session-token";
const { encode } = await import(
  createRequire(`${root}apps/web/package.json`).resolve("next-auth/jwt")
);

const compose = (...args) =>
  execFileSync("docker", ["compose", ...args], { cwd: root, maxBuffer: 256 * 1024 * 1024 });
const sql = (q) =>
  compose("exec", "-T", "db", "psql", "-U", "ont", "-d", "opennotetaker", "-tAc", q)
    .toString()
    .trim();

// The worker applies migrations on boot; wait for the schema before seeding.
for (let i = 0; i < 90; i++) {
  try {
    if (sql("select to_regclass('public.users') is not null") === "t") break;
  } catch {}
  await new Promise((r) => setTimeout(r, 1000));
}

// Demo user + one finished recording (idempotent: reuses the previous run's recording).
const userId = sql(
  "insert into users(email, name) values ('demo@example.com', 'Roberto Gabriel') on conflict (email) do update set name = excluded.name returning id",
).split("\n")[0];
sql(
  `insert into user_settings(user_id, onboarded_at, persona) values ('${userId}', now(), 'sales') on conflict (user_id) do update set onboarded_at = now(), persona = 'sales'`,
);
const token = await encode({
  secret: env.AUTH_SECRET,
  salt: COOKIE,
  token: { name: "Roberto Gabriel", email: "demo@example.com", sub: "demo", userId },
});

let recordingId = sql(
  `select id from recordings where user_id = '${userId}' and status = 'done' limit 1`,
);
if (!recordingId) {
  compose(
    "exec",
    "-T",
    "worker",
    "ffmpeg",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=180:sample_rate=16000",
    "-af",
    "volume=0.02",
    "-t",
    "3128",
    "-ac",
    "1",
    "-b:a",
    "24k",
    "/tmp/opennotetaker/demo.mp3",
  );
  const audio = compose("exec", "-T", "worker", "cat", "/tmp/opennotetaker/demo.mp3");
  const form = new FormData();
  form.append("file", new Blob([audio], { type: "audio/mpeg" }), "demo.mp3");
  form.append("recordedAt", "2026-11-28T09:02:00Z");
  const res = await fetch(`${BASE}/api/recordings`, {
    method: "POST",
    body: form,
    headers: { cookie: `${COOKIE}=${token}` },
  });
  ({ recordingId } = await res.json());
  for (
    let i = 0;
    i < 60 && sql(`select status from recordings where id = '${recordingId}'`) !== "done";
    i++
  ) {
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// Demo spend history for the Gastos dashboard (fixtures providers cost nothing): ~6 months of
// Mistral + Claude usage. Only touches the demo user's ledger in this local database.
sql(`delete from usage_ledger where user_id = '${userId}' and provider in ('mistral','anthropic')`);
sql(`insert into usage_ledger (user_id, recording_id, provider, kind, units, unit, cost_eur, created_at)
  select '${userId}', null, p.provider, p.kind::usage_kind,
    (p.base_units * (0.4 + random() * 1.6))::int, p.unit,
    round((p.base_cost * (0.4 + random() * 1.6) + d.day_noise * 0)::numeric, 4), d.ts
  from (
    select ts, random() as day_noise
    from generate_series(date_trunc('month', now()) - interval '5 months', now() - interval '1 hour', interval '1 day') as ts
  ) as d
  cross join (values
    ('mistral', 'stt', 2700, 'seconds', 0.16),
    ('anthropic', 'llm', 35000, 'tokens', 0.07)
  ) as p(provider, kind, base_units, unit, base_cost)
  where extract(dow from d.ts) between 1 and 5 and d.day_noise < 0.8`);
sql(
  "insert into ai_settings (id, monthly_budget_eur) values (1, 8) on conflict (id) do update set monthly_budget_eur = 8",
);

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  const page = await browser.newPage();
  const shot = async (
    url,
    path,
    { width = 1440, height = 900, scale = 2, scheme = "dark", tab } = {},
  ) => {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width, height, deviceScaleFactor: scale });
    await page.goto(url, { waitUntil: "networkidle0" });
    if (tab) {
      const [button] = await page.$$(`xpath/.//button[@role="tab"][contains(., "${tab}")]`);
      await button?.click();
      await new Promise((r) => setTimeout(r, 300));
    }
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${root}docs/assets/${path}` });
    console.log(`✓ docs/assets/${path}`);
  };

  await shot(`${BASE}/login`, "screenshots/login.png", { width: 1280, height: 800 });
  await browser.setCookie({
    name: COOKIE,
    value: token,
    domain: new URL(BASE).hostname,
    path: "/",
  });
  const rec = `${BASE}/recordings/${recordingId}`;
  await shot(`${BASE}/`, "screenshots/home.png");
  await shot(`${BASE}/`, "screenshots/home-light.png", { scheme: "light" });
  await shot(rec, "screenshots/recording-summary.png", { tab: "Resumen" });
  await shot(rec, "screenshots/recording-tasks.png", { tab: "Tareas" });
  await shot(rec, "screenshots/recording-insights.png", { tab: "Para ti", scheme: "light" });
  await shot(rec, "screenshots/recording-infographic.png", { tab: "Infografía", scheme: "light" });
  await shot(rec, "screenshots/recording-transcript.png", {
    tab: "Transcripción",
    scheme: "light",
  });
  await shot(rec, "screenshots/recording-analytics.png", { tab: "Analíticas" });
  await shot(rec, "screenshots/recording-mobile.png", { width: 390, height: 844, scale: 3 });
  // Chat: select a phrase in the transcript, "Ask about this", send a question.
  sql(`delete from chats where recording_id = '${recordingId}'`);
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  await page.goto(rec, { waitUntil: "networkidle0" });
  const [transcriptTab] = await page.$$(
    'xpath/.//button[@role="tab"][contains(., "Transcripción")]',
  );
  await transcriptTab?.click();
  await new Promise((r) => setTimeout(r, 400));
  await page.evaluate(() => {
    const target = [...document.querySelectorAll("p button")].find((b) =>
      b.textContent?.includes("antes del 15 de enero"),
    );
    const node = target?.firstChild;
    if (!node?.textContent) return;
    const range = document.createRange();
    range.setStart(node, node.textContent.indexOf("la integración"));
    range.setEnd(node, node.textContent.indexOf("enero") + 5);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: `${root}docs/assets/screenshots/ask-about-this.png` });
  console.log("✓ docs/assets/screenshots/ask-about-this.png");
  // Click the visible bubble (a hidden copy can exist in the DOM).
  await page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .find(
        (b) =>
          b.textContent?.includes("Preguntar sobre esto") && b.getBoundingClientRect().width > 0,
      )
      ?.click(),
  );
  await page.type("textarea", "¿Qué implica esto para nosotros?");
  await page.keyboard.press("Enter");
  await new Promise((r) => setTimeout(r, 2500));
  await page.screenshot({ path: `${root}docs/assets/screenshots/recording-chat.png` });
  console.log("✓ docs/assets/screenshots/recording-chat.png");

  // Global chat across recordings + tasks board.
  sql(`delete from chats where user_id = '${userId}' and recording_id is null`);
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  await page.goto(`${BASE}/chat`, { waitUntil: "networkidle0" });
  const [suggestion] = await page.$$('xpath/.//button[contains(., "pendiente esta semana")]');
  await suggestion?.click();
  await new Promise((r) => setTimeout(r, 3000));
  await page.screenshot({ path: `${root}docs/assets/screenshots/chat-global.png` });
  console.log("✓ docs/assets/screenshots/chat-global.png");
  await shot(`${BASE}/tasks`, "screenshots/tasks.png", { height: 900 });
  await shot(`${BASE}/search?q=integracion%20ERP`, "screenshots/search.png", { height: 900 });

  // Chat: empty state (ChatGPT-style) and the scope picker open.
  await shot(`${BASE}/chat`, "screenshots/chat-home.png");
  const [scopeBtn] = await page.$$('xpath/.//button[contains(., "Todas las grabaciones")]');
  await scopeBtn?.click();
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: `${root}docs/assets/screenshots/chat-scope.png` });
  console.log("✓ docs/assets/screenshots/chat-scope.png");

  // Settings → Plaud (not connected yet: the connect card).
  sql(`delete from integrations where user_id = '${userId}'`);
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  await page.goto(`${BASE}/settings?tab=connections`, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 600));
  const card = await page.$("#sources");
  await card?.screenshot({ path: `${root}docs/assets/screenshots/plaud-connect.png` });
  console.log("✓ docs/assets/screenshots/plaud-connect.png");

  // Integrations (fixtures: no Google account involved): Drive with the archive on, Calendar,
  // backups, and the "Add to Google Calendar" confirmation on the tasks board.
  sql(`insert into integrations(user_id, provider, encrypted_tokens, status, last_sync_at, scopes)
    values ('${userId}', 'google', 'demo', 'active', now(),
      '{https://www.googleapis.com/auth/drive.file,https://www.googleapis.com/auth/calendar.app.created}')`);
  sql(
    `update user_settings set archive_to_drive = true, backup_to_drive = true where user_id = '${userId}'`,
  );
  sql(`update recordings set archived_at = now() where user_id = '${userId}' and status = 'done'`);
  await page.goto(`${BASE}/settings?tab=connections`, { waitUntil: "networkidle0" });
  await new Promise((r) => setTimeout(r, 600));
  for (const [sel, file, tab] of [
    ["#drive", "drive-archive.png", "connections"],
    ["#gcal", "google-calendar.png", "connections"],
    ["#backups", "backups.png", "admin"],
  ]) {
    if (tab !== "connections") {
      await page.goto(`${BASE}/settings?tab=${tab}`, { waitUntil: "networkidle0" });
      await new Promise((r) => setTimeout(r, 600));
    }
    await (await page.$(sel))?.screenshot({ path: `${root}docs/assets/screenshots/${file}` });
    console.log(`✓ docs/assets/screenshots/${file}`);
  }
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2 });
  await page.goto(`${BASE}/tasks`, { waitUntil: "networkidle0" });
  const [calBtn] = await page.$$('button[aria-label="Añadir al calendario"]');
  await calBtn?.click();
  await new Promise((r) => setTimeout(r, 300));
  const [calItem] = await page.$$(
    'xpath/.//*[@role="menuitem"][contains(., "Añadir a Google Calendar")]',
  );
  await calItem?.click();
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot({ path: `${root}docs/assets/screenshots/calendar-confirm.png` });
  console.log("✓ docs/assets/screenshots/calendar-confirm.png");
  // Back to the disconnected demo state (same cleanup the Plaud shot above does).
  sql(`delete from integrations where user_id = '${userId}'`);
  sql(
    `update user_settings set archive_to_drive = false, backup_to_drive = false where user_id = '${userId}'`,
  );

  await shot(`${BASE}/usage`, "screenshots/usage.png", { height: 1100 });
  await shot(`${BASE}/usage`, "screenshots/usage-light.png", { height: 1100, scheme: "light" });
  await shot(`${BASE}/`, "screenshots/home-mobile.png", {
    width: 390,
    height: 844,
    scale: 3,
    scheme: "light",
  });

  await shot(`file://${root}docs/assets/concepts/chat.html`, "concepts/chat.png");
  // The banners embed screenshots/recording-summary.png, so they go last.
  await shot(`file://${root}docs/assets/concepts/hero.html`, "hero.png", {
    width: 1280,
    height: 640,
  });
  await shot(`file://${root}docs/assets/concepts/hero.html?lang=es`, "hero-es.png", {
    width: 1280,
    height: 640,
  });
} finally {
  await browser.close();
  // The demo spend exists only for the captures: remove it so the local dashboard never shows
  // made-up Mistral/Claude spend afterwards (it was easy to mistake for real usage).
  sql(
    `delete from usage_ledger where user_id = '${userId}' and recording_id is null and provider in ('mistral','anthropic')`,
  );
}
