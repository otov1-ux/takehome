import { test } from "node:test";
import assert from "node:assert/strict";
import { phantomBrowseLink } from "./links.ts";

test("Phantom browse link follows the documented shape, with both parts URL-encoded", () => {
  assert.equal(
    phantomBrowseLink("https://example-app.vercel.app"),
    "https://phantom.app/ul/browse/https%3A%2F%2Fexample-app.vercel.app%2F?ref=https%3A%2F%2Fexample-app.vercel.app",
  );
  assert.equal(phantomBrowseLink("https://example-app.vercel.app/"), phantomBrowseLink("https://example-app.vercel.app"));
  const link = new URL(phantomBrowseLink("https://a.example"));
  assert.equal(link.origin, "https://phantom.app");
  assert.equal(decodeURIComponent(link.pathname.replace("/ul/browse/", "")), "https://a.example/");
  assert.equal(link.searchParams.get("ref"), "https://a.example");
});
