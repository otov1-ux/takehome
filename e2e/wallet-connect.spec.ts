import type { Page } from "@playwright/test";
import { DEMO_URL, addressInput, check, checkButton, errorAlert, expect, hasHorizontalScroll, headlineNumber, overflowingElements, results, skeleton, summaryCard, test } from "./fixtures";
import { W } from "./scenarios.mjs";
import { injectWallets, unregisterWallet, walletHandle } from "./wallets";

const NO_WALLET_NEEDED = "New here? Tap an example. To check your own, paste your wallet's address (the wallet's, not a token's): in a wallet app it is under Receive. Nothing to connect, nothing to sign. The examples are real public wallets, chosen because they show the gap clearly.";
const NO_ADDRESS = "That wallet didn't share a Solana address.";
const NOT_CONNECTED = "The wallet didn't connect. Nothing was changed.";
const ETH = "0x52908400098527886E0F7030069857D2E4169EE7";

function countScans(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/scan")) urls.push(r.url());
  });
  return urls;
}

test.describe("wallet connect (Wallet Standard)", () => {
  test("no wallet installed: no connect button, and the page says none is needed", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Connect / })).toHaveCount(0);
    await expect(page.getByText(NO_WALLET_NEEDED)).toBeVisible();
  });

  test("a wallet on the page gets a Connect button; clicking it checks that wallet's address", async ({ page, baseURL }) => {
    const scans = countScans(page);
    await injectWallets(page, [{ name: "Phantasm", accounts: [{ address: W.walletA }] }]);
    await page.goto("/");

    const connect = page.getByRole("button", { name: "Connect Phantasm" });
    await expect(connect).toBeVisible();
    await expect(page.getByText(NO_WALLET_NEEDED)).toBeVisible(); // still true, and still said
    expect(scans).toEqual([]); // nothing happens until the user asks

    await connect.click();
    // 4 SOL at $150
    await expect(summaryCard(page)).toContainText("Wallet Wa11…AAAA");
    await expect(headlineNumber(page, "Paper value")).toHaveText("$600");
    await expect(addressInput(page)).toHaveValue(W.walletA);
    expect(scans).toEqual([`${baseURL}/api/scan?address=${W.walletA}`]);
    expect(page.url()).toBe(`${baseURL}/?a=${W.walletA}`);
  });

  test("connecting only ever asks for the address: no signing, no disconnect, no silent connect on load", async ({ page }) => {
    await injectWallets(page, [{ name: "Phantasm", accounts: [{ address: W.walletA }] }]);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Connect Phantasm" })).toBeVisible();
    expect((await walletHandle(page, "Phantasm")).calls).toEqual([]); // no call before the click

    await page.getByRole("button", { name: "Connect Phantasm" }).click();
    await expect(summaryCard(page)).toBeVisible();
    // Use the result a little: none of it may touch the wallet again.
    await page.getByRole("button", { name: "Copy link to this check" }).click();
    await page.reload();
    await expect(summaryCard(page)).toBeVisible();
    const handle = await walletHandle(page, "Phantasm");
    expect(handle.calls).toEqual([]); // after a reload the share link is checked without asking the wallet anything
  });

  test("one press, one interactive connect request", async ({ page }) => {
    await injectWallets(page, [{ name: "Phantasm", accounts: [{ address: W.walletA }] }]);
    await page.goto("/");
    await page.getByRole("button", { name: "Connect Phantasm" }).click();
    await expect(summaryCard(page)).toBeVisible();
    const handle = await walletHandle(page, "Phantasm");
    expect(handle.calls).toEqual(["standard:connect"]);
    expect(handle.connectInputs).toEqual([null]); // an interactive connect, not { silent: true }
  });

  test("a wallet that announces itself after the page has loaded still gets a button", async ({ page }) => {
    await injectWallets(page, [{ name: "LateWallet", accounts: [{ address: W.walletB }], registerAfterLoadMs: 600 }]);
    await page.goto("/");
    const connect = page.getByRole("button", { name: "Connect LateWallet" });
    await expect(connect).toBeVisible();
    await connect.click();
    // 6 SOL at $150
    await expect(summaryCard(page)).toContainText("Wallet Wa11…BBBB");
    await expect(headlineNumber(page, "Paper value")).toHaveText("$900");
  });

  test("a wallet that rejects: a clear message, nothing checked", async ({ page, baseURL }) => {
    const scans = countScans(page);
    await injectWallets(page, [{ name: "Refuser", mode: "reject", accounts: [{ address: W.walletA }] }]);
    await page.goto("/");
    await page.getByRole("button", { name: "Connect Refuser" }).click();
    await expect(errorAlert(page)).toHaveText(NOT_CONNECTED);
    await expect(results(page)).toHaveCount(0);
    await expect(addressInput(page)).toHaveValue("");
    expect(scans).toEqual([]);
    expect(page.url()).toBe(`${baseURL}/`);
  });

  test("rejecting after a successful check does not lose the page", async ({ page }) => {
    await injectWallets(page, [
      { name: "Good", accounts: [{ address: W.walletA }] },
      { name: "Refuser", mode: "reject" },
    ]);
    await page.goto("/");
    await page.getByRole("button", { name: "Connect Good" }).click();
    await expect(summaryCard(page)).toContainText("Wallet Wa11…AAAA");
    await page.getByRole("button", { name: "Connect Refuser" }).click();
    await expect(errorAlert(page)).toHaveText(NOT_CONNECTED);
    // The form is still usable.
    await page.getByRole("button", { name: "Connect Good" }).click();
    await expect(summaryCard(page)).toContainText("Wallet Wa11…AAAA");
    await expect(errorAlert(page)).toHaveCount(0);
  });

  // Round 1: a wallet that connected but handed back no account left the page exactly as it was.
  test("a wallet that returns no accounts: the page says so and checks nothing", async ({ page }) => {
    const scans = countScans(page);
    await injectWallets(page, [{ name: "EmptyHanded", accounts: [] }]);
    await page.goto("/");
    await page.getByRole("button", { name: "Connect EmptyHanded" }).click();
    await expect(errorAlert(page)).toHaveText(NO_ADDRESS);
    expect((await walletHandle(page, "EmptyHanded")).calls).toEqual(["standard:connect"]);
    await expect(page.getByRole("button", { name: "Connect EmptyHanded" })).toHaveAttribute("aria-disabled", "false");
    await expect(results(page)).toHaveCount(0);
    expect(scans).toEqual([]);
  });

  test("a wallet that shares only an address of another chain: the page says so and checks nothing", async ({ page }) => {
    const scans = countScans(page);
    await injectWallets(page, [{ name: "WrongChain", chains: ["solana:mainnet", "eip155:1"], accounts: [{ address: ETH, chains: ["eip155:1"] }] }]);
    await page.goto("/");
    await page.getByRole("button", { name: "Connect WrongChain" }).click();
    await expect(errorAlert(page)).toHaveText(NO_ADDRESS);
    expect(scans).toEqual([]);
  });

  test("two wallets with the same name: two buttons, each checking its own address", async ({ page }) => {
    await injectWallets(page, [
      { name: "Twin", id: "twin-a", accounts: [{ address: W.walletA }] },
      { name: "Twin", id: "twin-b", accounts: [{ address: W.walletB }] },
    ]);
    await page.goto("/");
    const buttons = page.getByRole("button", { name: "Connect Twin" });
    await expect(buttons).toHaveCount(2);

    await buttons.nth(1).click();
    await expect(summaryCard(page)).toContainText("Wallet Wa11…BBBB");
    expect((await walletHandle(page, "twin-b")).calls).toEqual(["standard:connect"]);
    expect((await walletHandle(page, "twin-a")).calls).toEqual([]);

    await buttons.nth(0).click();
    await expect(summaryCard(page)).toContainText("Wallet Wa11…AAAA");
    expect((await walletHandle(page, "twin-a")).calls).toEqual(["standard:connect"]);
  });

  test("two wallets with the same name: when one unregisters, exactly one button is left", async ({ page }) => {
    await injectWallets(page, [
      { name: "Twin", id: "twin-a", accounts: [{ address: W.walletA }] },
      { name: "Twin", id: "twin-b", accounts: [{ address: W.walletB }] },
    ]);
    await page.goto("/");
    const buttons = page.getByRole("button", { name: "Connect Twin" });
    await expect(buttons).toHaveCount(2);
    await unregisterWallet(page, "twin-a");
    await expect(buttons).toHaveCount(1);
    await buttons.first().click();
    await expect(summaryCard(page)).toContainText("Wallet Wa11…BBBB");
  });

  test("wallets for other chains, or without a connect feature, get no button", async ({ page }) => {
    await injectWallets(page, [
      { name: "EthOnly", chains: ["eip155:1"], accounts: [{ address: ETH }] },
      { name: "NoConnect", withoutConnect: true },
      { name: "SolanaOne", accounts: [{ address: W.walletA }] },
    ]);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Connect SolanaOne" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Connect EthOnly" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Connect NoConnect" })).toHaveCount(0);
  });

  // Round 1: the first account was used whatever its chain.
  test("a multi-chain wallet: the Solana account is used even when it is not listed first", async ({ page }) => {
    await injectWallets(page, [
      {
        name: "ManyChains",
        chains: ["eip155:1", "solana:mainnet"],
        accounts: [
          { address: ETH, chains: ["eip155:1"] },
          { address: W.walletB, chains: ["solana:mainnet"] },
        ],
      },
    ]);
    await page.goto("/");
    await page.getByRole("button", { name: "Connect ManyChains" }).click();
    await expect(summaryCard(page)).toContainText("Wallet Wa11…BBBB");
    await expect(addressInput(page)).toHaveValue(W.walletB);
  });

  test("a wallet whose connect never settles leaves the page usable", async ({ page }) => {
    await injectWallets(page, [{ name: "Sleeper", mode: "hang" }]);
    await page.goto("/");
    await page.getByRole("button", { name: "Connect Sleeper" }).click();
    await expect(checkButton(page)).toHaveText("Check wallet"); // waiting for a wallet is not "Checking…"
    await expect(skeleton(page)).toHaveCount(0);
    await check(page, W.solOnly);
    await expect(summaryCard(page)).toContainText("Wallet So1o…So1o");
  });

  test("a Connect press while a check runs is ignored: the wallet is not even asked", async ({ page }) => {
    const scans = countScans(page);
    await injectWallets(page, [{ name: "Phantasm", accounts: [{ address: W.walletA }] }]);
    await page.goto("/");
    await check(page, W.slowRpc);
    const connect = page.getByRole("button", { name: "Connect Phantasm" });
    await expect(connect).toHaveAttribute("aria-disabled", "true");
    await connect.click({ force: true });
    await expect(summaryCard(page)).toContainText("Wallet S1ow…S1ow");
    expect((await walletHandle(page, "Phantasm")).calls).toEqual([]);
    expect(scans).toHaveLength(1);
    await expect(connect).toHaveAttribute("aria-disabled", "false");
  });

  test("a wallet name is shown as text, never as markup", async ({ page }) => {
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs += 1;
      void d.dismiss();
    });
    await injectWallets(page, [{ name: '<img src=x onerror="alert(1)">', accounts: [{ address: W.walletA }] }]);
    await page.goto("/");
    await expect(page.getByRole("button", { name: 'Connect <img src=x onerror="alert(1)">' })).toBeVisible();
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(dialogs).toBe(0);
  });

  test("three wallets and a long wallet name fit a 320 px screen", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await injectWallets(page, [
      { name: "Phantasm", accounts: [{ address: W.walletA }] },
      { name: "Solflair", accounts: [{ address: W.walletB }] },
      { name: "A Wallet With A Rather Long Name (Ledger, account 2)", accounts: [{ address: W.walletA }] },
    ]);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /^Connect / })).toHaveCount(3);
    expect(await hasHorizontalScroll(page)).toBe(false);
    expect(await overflowingElements(page)).toEqual([]);
  });
});

// On a phone there is no wallet extension. A deployment that knows its public address offers a link that opens
// the page inside Phantom's own browser, where Connect works.
test.describe("the 'Open in Phantom' link", () => {
  const link = (page: Page) => page.getByRole("link", { name: "Have Phantom? Open this page in it" });
  // Phantom's documented form: https://phantom.app/ul/browse/<url>?ref=<ref>, both parts URL-encoded.
  const HREF = "https://phantom.app/ul/browse/https%3A%2F%2Fsellable.example%2F?ref=https%3A%2F%2Fsellable.example";

  test.describe("on a touch screen", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("shown when no wallet is on the page, at least 40 px tall, pointing at the deployment's own address", async ({ page }) => {
      await page.goto(`${DEMO_URL}/`); // this server is told it lives at https://sellable.example
      await expect(link(page)).toBeVisible();
      await expect(link(page)).toHaveAttribute("href", HREF);
      expect((await link(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
      // It leaves the page the visitor is on alone: no new tab, nothing checked.
      await expect(link(page)).not.toHaveAttribute("target", "_blank");
    });

    test("not shown once a wallet is on the page: its Connect button is there instead", async ({ page }) => {
      await injectWallets(page, [{ name: "Phantasm", accounts: [{ address: W.walletA }] }]);
      await page.goto(`${DEMO_URL}/`);
      await expect(page.getByRole("button", { name: "Connect Phantasm" })).toBeVisible();
      await expect(link(page)).toHaveCount(0);
    });

    test("not shown by a server that does not know its public address", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("button", { name: /^Example:/ }).first()).toBeVisible();
      await expect(link(page)).toHaveCount(0);
    });
  });

  test("not shown on a screen used with a mouse", async ({ page }) => {
    await page.goto(`${DEMO_URL}/`);
    await expect(page.getByRole("button", { name: /^Example:/ }).first()).toBeVisible();
    await expect(page.locator("a", { hasText: "Have Phantom? Open this page in it" })).toBeHidden();
  });
});
