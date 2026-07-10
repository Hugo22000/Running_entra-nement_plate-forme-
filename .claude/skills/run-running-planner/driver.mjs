// REPL driver for Running Planner (Next.js web app). Drives a headless
// Chromium against the dev server. Run under tmux; pipe commands via
// send-keys, capture output via capture-pane. Mirrors the chromium-cli
// command set (nav/wait-for/screenshot/fill/click/console) since
// chromium-cli itself is not installed in this environment.
import { chromium } from "playwright-core";
import * as readline from "node:readline";
import * as fs from "node:fs";
import * as path from "node:path";

const SHOT_DIR = process.env.SCREENSHOT_DIR || "/tmp/shots";
fs.mkdirSync(SHOT_DIR, { recursive: true });

let browser = null;
let page = null;
const consoleLog = [];

const COMMANDS = {
  async launch() {
    if (browser) return console.log("already launched");
    browser = await chromium.launch({
      executablePath: "/opt/pw-browsers/chromium",
      args: ["--no-sandbox"],
    });
    page = await (await browser.newContext()).newPage();
    page.on("console", (msg) => consoleLog.push({ type: msg.type(), text: msg.text() }));
    page.on("pageerror", (err) => consoleLog.push({ type: "pageerror", text: err.message }));
    console.log("launched");
  },

  async nav(url) {
    if (!page) return console.log("ERROR: launch first");
    await page.goto(url, { waitUntil: "networkidle" });
    console.log("nav →", page.url());
  },

  async "wait-for"(sel) {
    if (!page) return console.log("ERROR: launch first");
    try {
      if (sel.startsWith("text=")) {
        await page.getByText(sel.slice(5), { exact: false }).first().waitFor({ timeout: 15_000 });
      } else {
        await page.waitForSelector(sel, { timeout: 15_000 });
      }
      console.log("found:", sel);
    } catch {
      console.log("TIMEOUT:", sel);
    }
  },

  async fill(args) {
    if (!page) return console.log("ERROR: launch first");
    const sp = args.indexOf(" ");
    const sel = args.slice(0, sp);
    const value = args.slice(sp + 1);
    await page.fill(sel, value);
    console.log("fill", sel, "→", JSON.stringify(value));
  },

  async select(args) {
    if (!page) return console.log("ERROR: launch first");
    const [sel, value] = args.split(/\s+/);
    await page.selectOption(sel, value);
    console.log("select", sel, "→", value);
  },

  async click(sel) {
    if (!page) return console.log("ERROR: launch first");
    await page.click(sel);
    console.log("click", sel);
  },

  async "click-text"(text) {
    if (!page) return console.log("ERROR: launch first");
    await page.getByText(text, { exact: false }).first().click();
    console.log("click-text", JSON.stringify(text));
  },

  async press(key) {
    if (!page) return console.log("ERROR: launch first");
    await page.keyboard.press(key);
    console.log("press", key);
  },

  async screenshot(name) {
    if (!page) return console.log("ERROR: launch first");
    const f = path.join(SHOT_DIR, (name || `ss-${Date.now()}`) + ".png");
    await page.screenshot({ path: f, fullPage: true });
    console.log("screenshot:", f);
  },

  async text(sel) {
    if (!page) return console.log("ERROR: launch first");
    console.log(
      await page.evaluate(
        (s) => (s ? document.querySelector(s) : document.body)?.innerText ?? "(null)",
        sel || null
      )
    );
  },

  async eval(expr) {
    if (!page) return console.log("ERROR: launch first");
    try {
      console.log(JSON.stringify(await page.evaluate(expr)));
    } catch (e) {
      console.log("ERROR:", e.message);
    }
  },

  async url() {
    console.log(page ? page.url() : "(no page)");
  },

  async console(filter) {
    const entries = filter === "--errors"
      ? consoleLog.filter((e) => e.type === "error" || e.type === "pageerror")
      : consoleLog;
    if (entries.length === 0) console.log("(none)");
    for (const e of entries) console.log(`[${e.type}] ${e.text}`);
  },

  // App-specific: download a session's .FIT file via an authenticated
  // page request (not a real browser download) and report byte length +
  // header, so we can confirm the binary is well-formed without a GUI.
  async "fetch-fit"(pathAndArgs) {
    if (!page) return console.log("ERROR: launch first");
    const [href, outName] = pathAndArgs.split(/\s+/);
    const resp = await page.request.get(new URL(href, page.url()).toString());
    const buf = await resp.body();
    const out = path.join(SHOT_DIR, (outName || "session") + ".fit");
    fs.writeFileSync(out, buf);
    console.log(
      "fetch-fit",
      href,
      "→ status",
      resp.status(),
      "content-type",
      resp.headers()["content-type"],
      "bytes",
      buf.length,
      "saved",
      out
    );
  },

  async quit() {
    if (browser) await browser.close().catch(() => {});
    browser = null;
    page = null;
  },
  help() {
    console.log("commands:", Object.keys(COMMANDS).join(", "));
  },
};

const stdin = fs.createReadStream(null, { fd: fs.openSync("/dev/stdin", "r") });
const rl = readline.createInterface({ input: stdin, output: process.stdout, prompt: "driver> " });

// Commands are serialized through this queue. tmux send-keys fires Enter
// keystrokes faster than an `await page.fill(...)` resolves, and
// readline's "line" event is not itself serialized — without this queue,
// consecutive commands race (observed: two `fill` calls landing on
// whichever input the previous one hadn't finished yet, concatenating
// text into the wrong field).
let queue = Promise.resolve();

rl.on("line", (line) => {
  queue = queue.then(() => runLine(line));
});

async function runLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return rl.prompt();
  const sp = trimmed.indexOf(" ");
  const cmd = sp === -1 ? trimmed : trimmed.slice(0, sp);
  const rest = sp === -1 ? "" : trimmed.slice(sp + 1);
  const fn = COMMANDS[cmd];
  if (!fn) {
    console.log("unknown:", cmd, "— try: help");
    return rl.prompt();
  }
  try {
    await fn(rest);
  } catch (e) {
    console.log("ERROR:", e.message);
  }
  if (cmd === "quit") {
    rl.close();
    process.exit(0);
    return;
  }
  rl.prompt();
}
rl.on("close", async () => {
  await COMMANDS.quit();
  process.exit(0);
});

console.log("running-planner driver — \"help\" for commands, \"launch\" to start");
rl.prompt();
