import assert from "node:assert/strict";
import test from "node:test";
import { parseStoreProductInput } from "../lib/store/product-input.ts";

const validProduct = {
  name: "EFCC Training Top",
  slug: "efcc-training-top",
  description: "Training top description",
  shortDescription: "Training top",
  priceNgn: 25000,
  promoPriceNgn: null,
  categoryId: null,
  status: "draft",
  active: false,
  featured: false,
  newArrival: false,
  variants: [{
    id: null,
    size: "M",
    colour: "Red",
    sku: "EFCC-TRAINING-M",
    priceKobo: null,
    active: true,
    displayOrder: 0,
  }],
  primaryMediaId: null,
  imageAlt: "EFCC training top",
};

test("product input accepts an unpublished draft and keeps stock out of the save shape", () => {
  const parsed = parseStoreProductInput({
    ...validProduct,
    variants: [{
      ...validProduct.variants[0],
      stockQuantity: 500,
      reservedQuantity: 400,
    }],
  });

  assert.ok(parsed);
  assert.equal(parsed.status, "draft");
  assert.equal("stockQuantity" in parsed.variants[0], false);
});

test("product input rejects invalid slugs, prices, variants, and media identifiers", () => {
  assert.equal(parseStoreProductInput({ ...validProduct, slug: "Upper Case" }), null);
  assert.equal(
    parseStoreProductInput({ ...validProduct, promoPriceNgn: 25000 }),
    null,
  );
  assert.equal(
    parseStoreProductInput({
      ...validProduct,
      variants: [{ ...validProduct.variants[0], priceKobo: 0 }],
    }),
    null,
  );
  assert.equal(
    parseStoreProductInput({ ...validProduct, primaryMediaId: "not-a-uuid" }),
    null,
  );
});
