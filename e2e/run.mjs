#!/usr/bin/env node
// `npm run e2e`: build the app, start the mock upstream and four production servers
// (keyless; paid key; free Demo key; a key Coingecko refuses), run the tests, stop everything.
//
//   node e2e/run.mjs [--no-build] [playwright args...]   run the suite (args go to `playwright test`)
//   node e2e/run.mjs [--no-build] --serve                just keep the servers up until Ctrl-C
//
// Ports: mock 3209, app 3210, paid-key app 3211, Demo-key app 3212, refused-key app 3213
// (override with E2E_MOCK_PORT / E2E_PORT / E2E_KEYED_PORT / E2E_DEMO_PORT / E2E_REFUSED_PORT).
// Servers are stopped by the process ids started here, never by name, so another Next.js server on
// the same machine is left alone.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "e2e", ".results");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const playwrightCli = path.join(root, "node_modules", "@playwright", "test", "cli.js");

const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 3209);
const APP_PORT = Number(process.env.E2E_PORT ?? 3210);
const KEYED_PORT = Number(process.env.E2E_KEYED_PORT ?? 3211);
const DEMO_PORT = Number(process.env.E2E_DEMO_PORT ?? 3212);
const REFUSED_PORT = Number(process.env.E2E_REFUSED_PORT ?? 3213);
const HOST = "127.0.0.1";
const MOCK_URL = `http://${HOST}:${MOCK_PORT}`;
const APP_URL = `http://${HOST}:${APP_PORT}`;
const KEYED_URL = `http://${HOST}:${KEYED_PORT}`;
const DEMO_URL = `http://${HOST}:${DEMO_PORT}`;
const REFUSED_URL = `http://${HOST}:${REFUSED_PORT}`;

const args = process.argv.slice(2);
const take = (/** @type {string} */ flag) => {
  const i = args.indexOf(flag);
  if (i === -1) return false;
  args.splice(i, 1);
  return true;
};
const skipBuild = take("--no-build") || process.env.E2E_SKIP_BUILD === "1";
const serveOnly = take("--serve");

/** @type {{ name: string, child: import("node:child_process").ChildProcess, port: number }[]} */
const servers = [];
let stopping = false;

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** @param {number} port */
function portInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: HOST });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

/**
 * @param {string} name
 * @param {number} port
 * @param {string[]} argv
 * @param {Record<string, string>} env
 */
function start(name, port, argv, env) {
  const logFile = fs.openSync(path.join(outDir, `${name}.log`), "w");
  // detached: the server gets its own process group, so the whole group can be stopped by id.
  const child = spawn(process.execPath, argv, { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", logFile, logFile], detached: true });
  servers.push({ name, child, port });
  child.on("exit", (code, signal) => {
    if (!stopping) console.error(`[e2e] ${name} exited early (code ${code}, signal ${signal}). See e2e/.results/${name}.log`);
  });
  return child;
}

/**
 * @param {string} name
 * @param {string} url
 * @param {import("node:child_process").ChildProcess} child
 */
async function waitFor(name, url, child) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`${name} stopped before it was ready`);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(150);
  }
  throw new Error(`${name} did not answer at ${url} within 60 s`);
}

/** @param {number} pid @param {NodeJS.Signals} signal */
function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal); // the process group started above
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // already gone
    }
  }
}

async function stopAll() {
  if (stopping) return;
  stopping = true;
  for (const s of servers) if (s.child.pid && s.child.exitCode === null) signalGroup(s.child.pid, "SIGTERM");
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && servers.some((s) => s.child.exitCode === null && s.child.signalCode === null)) await sleep(100);
  for (const s of servers) if (s.child.pid && s.child.exitCode === null && s.child.signalCode === null) signalGroup(s.child.pid, "SIGKILL");
  await sleep(200);
  for (const s of servers) if (await portInUse(s.port)) console.error(`[e2e] warning: port ${s.port} (${s.name}) is still in use after teardown`);
}

/**
 * @param {string[]} argv
 * @param {Record<string, string>} env
 * @returns {Promise<number>}
 */
function run(argv, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, argv, { cwd: root, env: { ...process.env, ...env }, stdio: "inherit" });
    child.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });

  const ports = /** @type {[string, number][]} */ ([["mock", MOCK_PORT], ["app", APP_PORT], ["app-keyed", KEYED_PORT], ["app-demo", DEMO_PORT], ["app-refused", REFUSED_PORT]]);
  for (const [name, port] of ports) {
    if (await portInUse(port)) throw new Error(`port ${port} (${name}) is already in use. Stop what is using it or set the matching E2E_*_PORT variable.`);
  }

  if (!skipBuild) {
    console.log("[e2e] building…");
    const built = spawnSync(process.execPath, [nextBin, "build"], { cwd: root, stdio: "inherit", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } });
    if (built.status !== 0) throw new Error("next build failed");
  }

  // Every upstream points at the mock (the app honours these overrides only off Vercel, so VERCEL is cleared), and the
  // public Solana fallback is off: nothing can reach the internet. Keys are set to empty strings on purpose: an empty
  // value in the environment wins over a .env.local file.
  const upstream = {
    VERCEL: "",
    VERCEL_PROJECT_PRODUCTION_URL: "",
    SOLANA_RPC_URL: `${MOCK_URL}/rpc`,
    SOLANA_RPC_PUBLIC_FALLBACK: "off",
    COINGECKO_BASE_URL: `${MOCK_URL}/cg`,
    COINGECKO_KEYLESS_BASE_URL: `${MOCK_URL}/cg`,
    COINGECKO_API_KEY: "",
    COINGECKO_DEMO_API_KEY: "",
    JUPITER_BASE_URL: `${MOCK_URL}/jup`,
    JUPITER_API_KEY: "",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  const serve = (/** @type {string} */ name, /** @type {number} */ port, /** @type {Record<string, string>} */ extra) =>
    start(name, port, [nextBin, "start", "-p", String(port), "-H", HOST], { ...upstream, ...extra });

  console.log("[e2e] starting mock upstream and four app servers…");
  const mock = start("mock", MOCK_PORT, [path.join("e2e", "mock-upstream.mjs"), "--port", String(MOCK_PORT)], {});
  const app = serve("app", APP_PORT, {});
  const keyed = serve("app-keyed", KEYED_PORT, { COINGECKO_API_KEY: "test-key" });
  // The Demo-key server also pretends to know its public address, as a Vercel deployment does.
  const demo = serve("app-demo", DEMO_PORT, { COINGECKO_DEMO_API_KEY: "demo-key", VERCEL_PROJECT_PRODUCTION_URL: "sellable.example" });
  const refused = serve("app-refused", REFUSED_PORT, { COINGECKO_API_KEY: "refused-key" });
  await Promise.all([
    waitFor("mock", `${MOCK_URL}/__health`, mock),
    waitFor("app", `${APP_URL}/icon`, app),
    waitFor("app-keyed", `${KEYED_URL}/icon`, keyed),
    waitFor("app-demo", `${DEMO_URL}/icon`, demo),
    waitFor("app-refused", `${REFUSED_URL}/icon`, refused),
  ]);
  console.log(`[e2e] ready: mock ${MOCK_URL}; app ${APP_URL} (keyless), ${KEYED_URL} (paid key), ${DEMO_URL} (Demo key), ${REFUSED_URL} (refused key)`);

  const env = { E2E_BASE_URL: APP_URL, E2E_KEYED_URL: KEYED_URL, E2E_DEMO_URL: DEMO_URL, E2E_REFUSED_URL: REFUSED_URL, E2E_MOCK_URL: MOCK_URL };
  if (serveOnly) {
    console.log("[e2e] serving until Ctrl-C");
    await new Promise(() => {});
  }
  return run([playwrightCli, "test", ...args], env);
}

for (const sig of /** @type {NodeJS.Signals[]} */ (["SIGINT", "SIGTERM", "SIGHUP"])) {
  process.on(sig, () => {
    void stopAll().then(() => process.exit(130));
  });
}

main()
  .then(async (code) => {
    await stopAll();
    process.exit(code);
  })
  .catch(async (e) => {
    console.error(`[e2e] ${e instanceof Error ? e.message : String(e)}`);
    await stopAll();
    process.exit(1);
  });
