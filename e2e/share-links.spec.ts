import type { Page } from "@playwright/test";
import { addressInput, check, checkButton, errorAlert, expect, headlineNumber, results, scan, skeleton, statusLine, summaryCard, test } from "./fixtures";
import { W } from "./scenarios.mjs";

function scanRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/scan")) urls.push(r.url());
  });
  return urls;
}

test.describe("share links", () => {
  test("/?a=<valid address> runs the check on arrival, once", async ({ page, baseURL }) => {
    const scans = scanRequests(page);
    await page.goto(`/?a=${W.solOnly}`);
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
    // 2.5 SOL at $150, into a market of $1.5 billion: all of it sellable.
    await expect(headlineNumber(page, "Paper value")).toHaveText("$375");
    await expect(headlineNumber(page, "Sellable now (est.)")).toHaveText("$375");
    await expect(addressInput(page)).toHaveValue(W.solOnly);
    await expect(statusLine(page)).toHaveText("Done. Paper value $375. Sellable now, estimated: $375.");
    await page.waitForTimeout(300);
    expect(scans).toEqual([`${baseURL}/api/scan?address=${W.solOnly}`]);
    expect(page.url()).toBe(`${baseURL}/?a=${W.solOnly}`);
  });

  test("/?a= with spaces around a valid address still runs, and the address bar is tidied", async ({ page, baseURL }) => {
    await page.goto(`/?a=%20%20${W.solOnly}%20`);
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
    await expect(addressInput(page)).toHaveValue(W.solOnly);
    expect(page.url()).toBe(`${baseURL}/?a=${W.solOnly}`);
  });

  for (const [label, query] of [
    ["garbage", "?a=not-an-address"],
    ["an Ethereum address", "?a=0x52908400098527886E0F7030069857D2E4169EE7"],
    ["an empty value", "?a="],
    ["the parameter given twice", `?a=${W.solOnly}&a=${W.empty}`],
    ["another parameter name", `?address=${W.solOnly}`],
  ] as const) {
    test(`/${query.slice(0, 24)}… (${label}) is ignored: no check, no error`, async ({ page }) => {
      const scans = scanRequests(page);
      await page.goto(`/${query}`);
      await expect(checkButton(page)).toHaveText("Check wallet");
      await page.waitForTimeout(500);
      expect(scans).toEqual([]);
      await expect(errorAlert(page)).toHaveCount(0);
      await expect(results(page)).toHaveCount(0);
      await expect(skeleton(page)).toHaveCount(0);
      await expect(statusLine(page)).toHaveText("");
      await expect(addressInput(page)).toHaveValue("");
    });
  }

  test("/?a=<markup> is neither run nor rendered as markup", async ({ page, request }) => {
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs += 1;
      void d.dismiss();
    });
    const payload = `"><script>window.__xss=1</script><img src=x onerror="window.__xss=1">`;
    await page.goto(`/?a=${encodeURIComponent(payload)}`);
    await expect(checkButton(page)).toHaveText("Check wallet");
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(dialogs).toBe(0);

    // The server-rendered HTML carries the value only in escaped form.
    const html = await (await request.get(`/?a=${encodeURIComponent(payload)}`)).text();
    expect(html).not.toContain("<script>window.__xss=1</script>");
    expect(html).not.toContain('<img src=x onerror="window.__xss=1">');
  });

  test('"Copy link to this check" puts /?a=<address> on the clipboard', async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await scan(page, W.solOnly);
    const copy = page.getByRole("button", { name: "Copy link to this check" });
    await copy.click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/?a=${W.solOnly}`);
    // The label goes back after two seconds.
    await expect(copy).toBeVisible({ timeout: 4000 });
  });

  test("the copied link opens the same result", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await scan(page, W.happy);
    await page.getByRole("button", { name: "Copy link to this check" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());

    const other = await context.newPage();
    await other.goto(link);
    await expect(summaryCard(other)).toContainText("Wallet Happ…Path");
    // Hand-checked in happy-path.spec.ts: $42,601.87 on paper, $8,517.28 sellable.
    await expect(headlineNumber(other, "Paper value")).toHaveText("$42,602");
    await expect(headlineNumber(other, "Sellable now (est.)")).toHaveText("$8,517");
    await other.close();
  });

  test("the link is for the wallet on screen, not the one the page was opened with", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`/?a=${W.solOnly}`);
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
    await check(page, W.walletA);
    await expect(summaryCard(page)).toContainText("Wallet Wa11…AAAA");
    await page.getByRole("button", { name: "Copy link to this check" }).click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/?a=${W.walletA}`);
    // The address bar follows the wallet on screen too, so a reload shows the same wallet.
    expect(page.url()).toBe(`${baseURL}/?a=${W.walletA}`);
    await page.reload();
    await expect(summaryCard(page)).toContainText("Wallet Wa11…AAAA");
    await expect(headlineNumber(page, "Paper value")).toHaveText("$600"); // 4 SOL at $150
  });

  test("when the clipboard is not available, the link is shown in a field to copy by hand", async ({ page, baseURL }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("blocked")) }, configurable: true });
    });
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs += 1;
      void d.dismiss();
    });
    await scan(page, W.solOnly);
    await page.getByRole("button", { name: "Copy link to this check" }).click();
    const field = summaryCard(page).getByLabel("Copy this link:");
    await expect(field).toHaveValue(`${baseURL}/?a=${W.solOnly}`);
    await expect(field).toHaveAttribute("readonly", "");
    // It never claims to have copied anything.
    await expect(page.getByRole("button", { name: "Link copied" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy link to this check" })).toBeVisible();
    // Focusing the field selects the whole link, ready for Ctrl-C.
    await field.focus();
    expect(await field.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0))).toBe(`${baseURL}/?a=${W.solOnly}`);
    expect(dialogs).toBe(0);

    // The field belongs to this result: a new check takes it away.
    await check(page, W.walletB);
    await expect(summaryCard(page)).toContainText("Wallet Wa11…BBBB");
    await expect(summaryCard(page).getByLabel("Copy this link:")).toHaveCount(0);
  });

  test("where there is no clipboard at all (an insecure origin, an old browser), the link is still offered", async ({ page, baseURL }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    });
    await scan(page, W.solOnly);
    await page.getByRole("button", { name: "Copy link to this check" }).click();
    await expect(summaryCard(page).getByLabel("Copy this link:")).toHaveValue(`${baseURL}/?a=${W.solOnly}`);
  });

  // Round 1, QA N4. (The plain case is in input.spec.ts; these are the cases around it.)
  test("a check that fails leaves the address bar alone", async ({ page, baseURL, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource: the server responded with a status of 502 /);
    await page.goto("/");
    await check(page, W.rpc500);
    await expect(errorAlert(page)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/`);
  });

  // BUG (NOTE), src/components/Scanner.tsx:120-123: the address bar is only ever set on success. After a result for
  // one wallet, a check of another wallet that fails (or a mistyped address) leaves an error and no result on screen,
  // while the bar still links to the first wallet: a reload brings back a wallet the visitor had moved on from.
  // Fix: in the failure branch of scan() (and where readAddressInput() rejects the text), add
  // `window.history.replaceState(null, "", "/")`.
  test("after a failed check of another wallet, the address bar no longer links to the earlier result", async ({ page, baseURL, consoleAllow }) => {
    consoleAllow.push(/Failed to load resource: the server responded with a status of 502 /);
    await scan(page, W.solOnly);
    expect(page.url()).toBe(`${baseURL}/?a=${W.solOnly}`);
    await check(page, W.rpc500);
    await expect(errorAlert(page)).toBeVisible();
    await expect(results(page)).toHaveCount(0);
    expect(page.url()).not.toBe(`${baseURL}/?a=${W.solOnly}`);
  });
});
