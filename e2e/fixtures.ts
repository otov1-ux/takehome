import { createHash } from "node:crypto";
import zlib from "node:zlib";
import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { ICON_HOST } from "./scenarios.mjs";

export { expect };

export const MOCK_URL = process.env.E2E_MOCK_URL ?? "http://127.0.0.1:3209";
/** The same build started with a paid Coingecko key. */
export const KEYED_URL = process.env.E2E_KEYED_URL ?? "http://127.0.0.1:3211";
/** The same build started with a free Demo key, and told its public address is https://sellable.example. */
export const DEMO_URL = process.env.E2E_DEMO_URL ?? "http://127.0.0.1:3212";
/** The same build started with a key that Coingecko refuses. */
export const REFUSED_URL = process.env.E2E_REFUSED_URL ?? "http://127.0.0.1:3213";

/** One request the mock upstream received (see e2e/mock-upstream.mjs). */
export interface Recorded {
  id: number;
  at: number;
  kind: "rpc" | "cg" | "cg-info" | "jup" | "unknown";
  status: number | string;
  method?: string;
  wallet?: string;
  mint?: string;
  mints?: string[];
  addresses?: string[];
  count?: number;
  /** The price request's ?include= value ("top_pools" when the largest markets were asked for). */
  include?: string | null;
  apiKey?: string | null;
  keyKind?: "pro" | "demo" | null;
  amount?: string;
  outputMint?: string;
  behaviour?: string;
}

export interface Mock {
  /** Requests the mock received, oldest first. Filters: kind, wallet, mint, method, since. */
  log(filter?: Record<string, string>): Promise<Recorded[]>;
  /** Id of the newest recorded request; pass it as `since` to look only at what came after. */
  seq(): Promise<number>;
}

interface Fixtures {
  /** A client IP of this test's own, so the per-IP rate limiter never couples two tests. */
  ip: string;
  /** Console errors and warnings fail the test unless a pattern pushed here matches them. */
  consoleAllow: RegExp[];
  mock: Mock;
}

/** Collects console errors, warnings and uncaught exceptions of a page. */
export function watchConsole(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`[${msg.type()}] ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`[pageerror] ${err.message}`));
  return problems;
}

export const unexpected = (problems: string[], allow: RegExp[]) => problems.filter((p) => !allow.some((re) => re.test(p)));

/** Chrome's own log line for a failed fetch. It appears whenever an API call answers with this status. */
export const failedRequest = (status: number) => new RegExp(`^\\[error\\] Failed to load resource: the server responded with a status of ${status} `);

/** A 36 x 36 green PNG: the token icon served for https://icons.test/ok.png. */
function iconPng(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const size = 36;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [110, 231, 183]).flat())]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const ICON = iconPng();

// Different on every run, so re-running against servers that are still up never meets an IP that is already limited.
const RUN_SALT = `${process.pid}-${Date.now()}`;

// The fixture callback is called `provide` rather than Playwright's usual `use`, which the React hooks lint rule mistakes for a hook.
export const test = base.extend<Fixtures>({
  ip: async ({}, provide, testInfo) => {
    const h = createHash("sha1").update(`${RUN_SALT}#${testInfo.titlePath.join(" > ")}#${testInfo.retry}#${testInfo.repeatEachIndex}`).digest();
    await provide(`10.${h[0]}.${h[1]}.${h[2]}`);
  },

  // Applies to pages and to the `request` fixture alike.
  extraHTTPHeaders: async ({ ip }, provide) => {
    await provide({ "x-forwarded-for": ip });
  },

  consoleAllow: async ({}, provide) => {
    await provide([]);
  },

  // Token icons: the app only passes on https URLs with a real host name, so the mock data points at
  // https://icons.test and the browser's requests for it are answered here. ok.png loads; anything else is a 404.
  context: async ({ context }, provide) => {
    await context.route(`${ICON_HOST}/**`, (route) =>
      new URL(route.request().url()).pathname === "/ok.png"
        ? route.fulfill({ status: 200, contentType: "image/png", body: ICON })
        : route.fulfill({ status: 404, contentType: "text/plain", body: "not found" }),
    );
    await provide(context);
  },

  page: async ({ page, consoleAllow }, provide) => {
    const problems = watchConsole(page);
    await provide(page);
    expect(unexpected(problems, consoleAllow), "console errors, warnings or uncaught exceptions").toEqual([]);
  },

  mock: async ({}, provide) => {
    const get = async (path: string) => {
      const res = await fetch(MOCK_URL + path);
      if (!res.ok) throw new Error(`mock ${path} answered ${res.status}`);
      return res.json();
    };
    await provide({
      log: (filter = {}) => get(`/__log?${new URLSearchParams(filter)}`) as Promise<Recorded[]>,
      seq: async () => ((await get("/__seq")) as { seq: number }).seq,
    });
  },
});

// --- page helpers ------------------------------------------------------------------------------

export const NOT_AN_ADDRESS = "That doesn't look like a Solana wallet address. It is 32 to 44 letters and numbers; in a wallet app, copy it from Receive.";
export const EMPTY_ADDRESS = "Paste a Solana wallet address first. In a wallet app, yours is under Receive.";
export const ETHEREUM_ADDRESS = "That looks like an Ethereum address (it starts with 0x). Only Solana wallets can be checked here.";
export const SOL_NAME = "That looks like a .sol name. Paste the wallet address itself: in a wallet app, it is under Receive.";
export const TRANSACTION_ID = "That looks like a transaction ID, not a wallet address. A wallet address is shorter: 32 to 44 letters and numbers.";

export const addressInput = (page: Page) => page.getByLabel("Solana wallet address");
export const checkButton = (page: Page) => page.getByRole("button", { name: /^(Check wallet|Checking…)$/ });
export const errorAlert = (page: Page) => page.getByRole("alert").filter({ hasText: /./ });
/** The grey placeholder blocks shown while a check runs. */
export const skeleton = (page: Page) => page.locator("div.animate-pulse");
/** The line read out by screen readers: empty when idle, "Reading the wallet…" while checking, "Done. …" after. */
export const statusLine = (page: Page) => page.getByRole("status");
/** The whole results block (summary card, rows, notes). */
export const results = (page: Page) => page.locator("section[aria-label='Result']");
/** The card with the two headline numbers. */
export const summaryCard = (page: Page) => results(page).locator("> div").first();
/** The big number under "Paper value" or "Sellable now (est.)". */
export const headlineNumber = (page: Page, label: "Paper value" | "Sellable now (est.)") =>
  summaryCard(page).getByText(label, { exact: true }).locator("xpath=following-sibling::p[1]");
/** The sentence under the bar. */
export const headlineSentence = (page: Page) => summaryCard(page).locator("> p").first();
/** The collapsed group of tokens with no price. */
export const noPriceGroup = (page: Page) => results(page).locator("details").filter({ hasText: "with no price, or worth less than a cent" });
/** The "How is sellable worked out?" note. */
export const methodNote = (page: Page) => results(page).locator("details").filter({ hasText: "worked out" });
/** The small print under the list. */
export const footnote = (page: Page) => results(page).locator("> p").last();

/** Type an address and press the button. */
export async function check(page: Page, address: string) {
  await addressInput(page).fill(address);
  await checkButton(page).click();
}

/** Open the home page, check a wallet and wait for its results. */
export async function scan(page: Page, address: string) {
  await page.goto("/");
  await check(page, address);
  await expect(summaryCard(page)).toBeVisible();
}

/** All token rows, in screen order. */
export const allRows = (page: Page) => page.locator("li").filter({ has: page.locator("> button[aria-expanded]") });
/** The row (list item) of the token with exactly this symbol. */
export const row = (page: Page, symbol: string): Locator => allRows(page).filter({ has: page.getByText(symbol, { exact: true }) });
export const rowToggle = (r: Locator) => r.locator("> button[aria-expanded]");
/** The two amounts on the right of a row: "est. $X" over "of $Y". */
export const rowAmounts = (r: Locator) => rowToggle(r).locator("> span.text-right");
/** The verdict chip of a row (shown from 420 px wide). */
export const rowChip = (r: Locator) => rowToggle(r).locator("> span:last-child");
/** The reasons listed when a row is open. (A row flagged as a honeypot after the check shows the flag instead.) */
export const reasons = (r: Locator) => r.locator("> div > ul:not(.mt-3) > li");
/** The "what you can do" line of an open row, when there is one. */
export const advice = (r: Locator) => r.locator("> div > p.rounded-lg");
/** Holder facts of an open row (from Coingecko's token info), when there are any. */
export const facts = (r: Locator) => r.locator("> div > ul.mt-3");
/** The token's largest market in an open row (from Coingecko's top pool), when there is one: its sentences and its link. */
export const market = (r: Locator) => r.locator("[data-part='market']");
/** The red box at the top of an open row once Coingecko's token info flags the token as a honeypot. */
export const honeypotFlag = (r: Locator) => r.locator("> div > div[aria-live='polite'] > p").first();
/** The "what to do" line that comes with that flag. */
export const honeypotAdvice = (r: Locator) => r.locator("> div > div[aria-live='polite'] > p").nth(1);
/** The sentence a flagged row shows, and the advice under it. */
export const HONEYPOT_FLAG = "Coingecko flags this token as a honeypot: people can buy it but can't sell it. It counts as $0 here and in the wallet total.";
export const HONEYPOT_ADVICE = 'Count it as $0. Be wary of any site or message that offers to sell or "unlock" it for you: that is a common scam.';
/** The first reason of a token whose holding is small next to its market. */
export const SMALL_NEXT_TO_MARKET = "Small next to its market: selling all of it should hardly move the price.";

/** Value of one line of the numbers list in an open row. */
export function detail(r: Locator, term: "Balance" | "Price" | "In trading pools" | "Traded in 24 hours"): Locator {
  return r.locator("dt", { hasText: new RegExp(`^${term}$`) }).locator("xpath=following-sibling::dd[1]");
}
/** The "Estimate: about …" sentence of an open row. */
export const estimate = (r: Locator) => r.locator("p", { hasText: /^Estimate:/ });
export const quoteButton = (r: Locator) => r.getByRole("button", { name: /^(Check a live quote|Asking…)$/ });
/**
 * The text of a live-quote line for this amount: "Live quote: $X via Jupiter, right now." and then how it compares
 * with the estimate for the same amount ("That is $Y more than the estimate." or "About the same as the estimate.").
 */
export const liveQuote = (amount: string) =>
  new RegExp(`^Live quote: ${amount.replace(/[$.,]/g, (c) => `\\${c}`)} via Jupiter, right now\\. (About the same as the estimate|That is \\$[\\d,.]+ (more|less) than the estimate)\\.$`);
/** The line beside the quote button: the live quote or the reason there is none. */
export const quoteLine = (r: Locator) => r.locator("[aria-live='polite'] > span");

/** Open a row and wait for its details. */
export async function openRow(page: Page, symbol: string): Promise<Locator> {
  const r = row(page, symbol);
  await rowToggle(r).click();
  await expect(rowToggle(r)).toHaveAttribute("aria-expanded", "true");
  return r;
}

/** Elements whose box sticks out of the viewport horizontally (ignores visually-hidden ones). */
export async function overflowingElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.position === "absolute" && (cs.clip !== "auto" || cs.clipPath !== "none")) continue; // sr-only
      if (r.right > vw + 0.5 || r.left < -0.5) {
        out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")} [${Math.round(r.left)}..${Math.round(r.right)} of ${vw}] "${(el.textContent ?? "").slice(0, 40)}"`);
      }
    }
    return out;
  });
}

/** True when the page can be scrolled sideways. */
export async function hasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}
