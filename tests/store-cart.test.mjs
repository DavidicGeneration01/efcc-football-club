import test from "node:test";
import assert from "node:assert/strict";
import { countStoreCartItems } from "../lib/store/cart.ts";

test("cart badge counts only valid positive integer quantities", () => {
  assert.equal(countStoreCartItems([
    { quantity: 2 },
    { quantity: 1 },
    { quantity: 0 },
    { quantity: -3 },
    { quantity: 1.5 },
    { quantity: "4" },
    null,
  ]), 3);
});

test("cart badge safely returns zero for invalid cart data", () => {
  assert.equal(countStoreCartItems(null), 0);
  assert.equal(countStoreCartItems({ items: [{ quantity: 2 }] }), 0);
});
