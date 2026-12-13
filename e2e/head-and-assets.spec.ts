import fs from "node:fs";
import path from "node:path";
import type { APIResponse } from "@playwright/test";
import { DEMO_URL, addressInput, checkButton, expect, failedRequest, scan, summaryCard, test } from "./fixtures";
import { M, USDC, W } from "./scenarios.mjs";

/** The product's name, read from the app's own source so the suite follows a rename. */
const APP_NAME = /APP_NAME\s*=\s*"([^"]+)"/.exec(fs.readFileSync(path.resolve(process.cwd(), "src", "lib", "brand.ts"), "utf8"))?.[1] ?? "Sellable";
const TITLE = `${APP_NAME}: how much of your Solana wallet could you actually sell?`;
const DESCRIPTION =
  "Check a Solana wallet before you sell: its value on paper next to an estimate of what the market could really pay today, with a plain reason for each token. Nothing to connect, nothing to sign.";

// The headers set for every path in next.config.ts.
const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};
/** The content security policy of a production build, directive by directive. */
const CSP: Record<string, string> = {
  "default-src": "'self'",
  "script-src": "'self' 'unsafe-inline'", // no 'unsafe-eval' outside development
  "style-src": "'self' 'unsafe-inline'",
  "img-src": "'self' data: https:", // token icons come from many hosts, over https only
  "font-src": "'self'",
  "connect-src": "'self'", // the browser may only call our own API
  "object-src": "'none'",
  "base-uri": "'self'",
  "form-action": "'self'",
  "frame-ancestors": "'none'",
  "upgrade-insecure-requests": "",
};

const parseCsp = (value: string) => Object.fromEntries(value.split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.split(" ")[0], d.split(" ").slice(1).join(" ")]));

function expectSecurityHeaders(res: APIResponse, where: string) {
  const headers = res.headers();
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(headers[name], `${name} on ${where}`).toBe(value);
  expect(parseCsp(headers["content-security-policy"] ?? ""), `content-security-policy on ${where}`).toEqual(CSP);
  expect(headers["x-powered-by"], `x-powered-by on ${where}`).toBeUndefined();
}

/** Width and height from a PNG's IHDR chunk; throws if the bytes are not a PNG. */
function pngSize(body: Buffer): { width: number; height: number } {
  expect(body.subarray(0, 8).toString("hex"), "PNG signature").toBe("89504e470d0a1a0a");
  expect(body.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return { width: body.readUInt32BE(16), height: body.readUInt32BE(20) };
}

test.describe("document head", () => {
  test("title, description, language, viewport and theme colour", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(TITLE);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      DESCRIPTION,
    );
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", "width=device-width, initial-scale=1");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0b0d10");
    await expect(page.locator("meta[charset], meta[charSet]")).toHaveCount(1);
    await expect(page.getByText(APP_NAME, { exact: true }).first()).toBeVisible(); // the wordmark above the heading
  });

  test("Open Graph and Twitter card tags", async ({ page }) => {
    await page.goto("/");
    const og = (property: string) => page.locator(`meta[property="og:${property}"]`);
    const tw = (name: string) => page.locator(`meta[name="twitter:${name}"]`);
    await expect(og("title")).toHaveAttribute("content", TITLE);
    await expect(og("description")).toHaveAttribute("content", DESCRIPTION);
    await expect(og("type")).toHaveAttribute("content", "website");
    await expect(og("image")).toHaveAttribute("content", /^https?:\/\/[^/]+\/opengraph-image(\?.*)?$/);
    await expect(og("image:type")).toHaveAttribute("content", "image/png");
    await expect(og("image:width")).toHaveAttribute("content", "1200");
    await expect(og("image:height")).toHaveAttribute("content", "630");
    await expect(og("image:alt")).toHaveAttribute("content", TITLE);
    await expect(tw("card")).toHaveAttribute("content", "summary_large_image");
    await expect(tw("title")).toHaveAttribute("content", TITLE);
    await expect(tw("description")).toHaveAttribute("content", DESCRIPTION);
    await expect(tw("image")).toHaveAttribute("content", /\/opengraph-image(\?.*)?$/);
  });

  // A link preview is fetched by another service, so the image address must be the deployment's public one.
  test("a deployment that knows its public address puts it in the preview image tags", async ({ request }) => {
    const html = await (await request.get(`${DEMO_URL}/`)).text(); // this server is told it lives at https://sellable.example
    expect(html).toMatch(/<meta property="og:image" content="https:\/\/sellable\.example\/opengraph-image\?[0-9a-f]+"\/>/);
    expect(html).toMatch(/<meta name="twitter:image" content="https:\/\/sellable\.example\/opengraph-image\?[0-9a-f]+"\/>/);
    expect(html).not.toContain("localhost:3000");
  });

  test("the head is the same on a share link (the address is not put into the title or tags)", async ({ page, request }) => {
    await page.goto(`/?a=${W.solOnly}`);
    await expect(page).toHaveTitle(TITLE);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", TITLE);
    const head = (await (await request.get(`/?a=${W.solOnly}`)).text()).split("</head>")[0];
    expect(head).not.toContain(W.solOnly);
  });

  test("the page itself is never kept by a browser or a CDN; a share link may be kept by nobody either", async ({ request }) => {
    for (const url of ["/", `/?a=${W.solOnly}`]) {
      const cache = (await request.get(url)).headers()["cache-control"] ?? "";
      expect(cache, url).toContain("no-store");
      expect(cache, url).not.toContain("public");
    }
  });
});

test.describe("image assets", () => {
  test("/opengraph-image is a 1200 x 630 PNG, and the tag in the head points at it", async ({ page, request }) => {
    const res = await request.get("/opengraph-image");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/png");
    expect(pngSize(await res.body())).toEqual({ width: 1200, height: 630 });
    expectSecurityHeaders(res, "/opengraph-image");

    await page.goto("/");
    const content = await page.locator('meta[property="og:image"]').getAttribute("content");
    const url = new URL(content!);
    const linked = await request.get(url.pathname + url.search);
    expect(linked.status()).toBe(200);
    expect(pngSize(await linked.body())).toEqual({ width: 1200, height: 630 });
  });

  test("/icon is a 64 x 64 PNG, and the page links to it", async ({ page, request }) => {
    const res = await request.get("/icon");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/png");
    expect(pngSize(await res.body())).toEqual({ width: 64, height: 64 });

    await page.goto("/");
    const link = page.locator('link[rel="icon"]');
    await expect(link).toHaveAttribute("href", /^\/icon(\?.*)?$/);
    await expect(link).toHaveAttribute("type", "image/png");
    const href = await link.getAttribute("href");
    expect((await request.get(href!)).status()).toBe(200);
  });
});

test.describe("not-found page", () => {
  // Round 1, QA N8: it was Next's stock page, white in a light-mode browser and with no way back.
  test("an unknown path answers 404 with a page in the app's own look and a way back", async ({ page, consoleAllow }) => {
    consoleAllow.push(failedRequest(404));
    const res = await page.goto("/no-such-page");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page doesn't exist.");
    await expect(page).toHaveTitle(`Page not found | ${APP_NAME}`);
    await expect(page.getByText("The link may be mistyped or out of date.")).toBeVisible();
    await expect(page.getByText(APP_NAME, { exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    // Dark, like the app, whatever the browser's own colour scheme.
    await page.emulateMedia({ colorScheme: "light" });
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(11, 13, 16)");
    const back = page.getByRole("link", { name: "Check a wallet" });
    await expect(back).toHaveAttribute("href", "/");
    await back.click();
    await expect(addressInput(page)).toBeVisible();
    await expect(checkButton(page)).toHaveText("Check wallet");
  });

  test("a deep unknown path and one with a query are handled the same way", async ({ request }) => {
    for (const url of ["/a/b/c", "/no-such-page?a=" + W.solOnly, "/index.html", "/.env", "/api-docs"]) {
      const res = await request.get(url);
      expect(res.status(), url).toBe(404);
      expect(await res.text(), url).toContain("This page doesn't exist.");
    }
  });

  test("unknown API paths answer 404", async ({ request }) => {
    expect((await request.get("/api/nope")).status()).toBe(404);
    expect((await request.get("/api")).status()).toBe(404);
    expect((await request.get("/api/scan/extra")).status()).toBe(404);
  });
});

test.describe("security headers from next.config.ts", () => {
  test("on the page", async ({ request }) => {
    const res = await request.get("/");
    expect(res.status()).toBe(200);
    expectSecurityHeaders(res, "/");
  });

  test("on a share link", async ({ request }) => {
    expectSecurityHeaders(await request.get(`/?a=${W.solOnly}`), "/?a=…");
  });

  test("on all three API routes, for good and bad requests", async ({ request }) => {
    expectSecurityHeaders(await request.get(`/api/scan?address=${W.solOnly}`), "/api/scan 200");
    expectSecurityHeaders(await request.get("/api/scan?address=bad"), "/api/scan 400");
    expectSecurityHeaders(await request.get(`/api/quote?mint=${USDC}&amount=1`), "/api/quote 200");
    expectSecurityHeaders(await request.get("/api/quote"), "/api/quote 400");
    expectSecurityHeaders(await request.get(`/api/token?mint=${M.spread}`), "/api/token 200");
    expectSecurityHeaders(await request.get("/api/token"), "/api/token 400");
    expectSecurityHeaders(await request.fetch("/api/scan", { method: "POST" }), "/api/scan 405");
    expectSecurityHeaders(await request.get("/api/scan", { headers: { "sec-fetch-site": "cross-site" } }), "/api/scan 403");
  });

  test("on the not-found page and on a script file", async ({ page, request }) => {
    expectSecurityHeaders(await request.get("/no-such-page"), "404");
    await page.goto("/");
    const script = await page.locator("script[src]").first().getAttribute("src");
    expectSecurityHeaders(await request.get(script!), "a script chunk");
  });

  test("the page cannot be framed by another site", async ({ request }) => {
    const headers = (await request.get("/")).headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  });

  // The fixture fails any test whose page logs a console error, and a blocked script, style, image or request is
  // one. This walks the screens that load the most kinds of things.
  test("the policy does not block anything the app itself needs", async ({ page }) => {
    const blocked: string[] = [];
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) => {
        (window as unknown as { __csp: string[] }).__csp = [...((window as unknown as { __csp?: string[] }).__csp ?? []), `${e.violatedDirective} ${e.blockedURI}`];
      });
    });
    await scan(page, W.happy); // token icons from another host, over https
    await expect(summaryCard(page).locator("xpath=..").locator("img").first()).toBeVisible();
    await page.goto(`/?a=${W.solOnly}`);
    await expect(summaryCard(page)).toBeVisible();
    blocked.push(...(await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? [])));
    expect(blocked).toEqual([]);
  });

  test("the policy stops a page script from calling another site or loading a plug-in", async ({ page, consoleAllow }) => {
    consoleAllow.push(/Content Security Policy/); // the two refusals this test provokes
    await page.goto("/");
    const result = await page.evaluate(async () => {
      const seen: string[] = [];
      document.addEventListener("securitypolicyviolation", (e) => seen.push(e.violatedDirective));
      let fetchBlocked = false;
      try {
        await fetch("https://example.invalid/steal?x=1");
      } catch {
        fetchBlocked = true;
      }
      const object = document.createElement("object");
      object.data = "data:text/html,<p>x</p>";
      document.body.appendChild(object);
      await new Promise((r) => setTimeout(r, 200));
      return { fetchBlocked, seen };
    });
    expect(result.fetchBlocked).toBe(true);
    expect(result.seen).toContain("connect-src");
    expect(result.seen).toContain("object-src");
  });
});
