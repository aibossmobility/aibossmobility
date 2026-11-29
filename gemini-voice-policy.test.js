"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("public/gemini-voice.js", "utf8");
const storefront = fs.readFileSync("public/community/library-bookstore.html", "utf8");
const offers = [...storefront.matchAll(/aria-label="Buy (.+?) for (\$\d+)"/g)];

assert.equal(offers.length, 4);
for (const [, title, price] of offers) {
  assert(source.includes(title.replaceAll("&amp;", "&") + " " + price));
}
assert(source.includes("/community/library-bookstore#packages"));
assert(source.includes("/purchase-help"));
assert(source.includes("without verified evidence"));
assert(source.includes("no deposits"));
assert(!source.includes("Purchasing is not yet available"));
console.log("PASS: Gemini voice reflects the four live educational packages.");
