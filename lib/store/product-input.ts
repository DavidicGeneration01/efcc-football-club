export const storeProductStatuses = [
  "draft",
  "published",
  "unpublished",
  "archived",
] as const;

export type StoreProductStatus = (typeof storeProductStatuses)[number];

export type StoreProductVariantInput = {
  id: string | null;
  size: string | null;
  colour: string | null;
  sku: string | null;
  priceKobo: number | null;
  active: boolean;
  displayOrder: number;
};

export type StoreProductInput = {
  name: string;
  slug: string;
  description: string | null;
  shortDescription: string | null;
  priceNgn: number | null;
  promoPriceNgn: number | null;
  categoryId: string | null;
  status: StoreProductStatus;
  active: boolean;
  featured: boolean;
  newArrival: boolean;
  variants: StoreProductVariantInput[];
  primaryMediaId: string | null;
  imageAlt: string;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown, maxLength: number): string | null | undefined {
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  if (normalized.length > maxLength) return undefined;
  return normalized || null;
}

function optionalInteger(
  value: unknown,
  minimum: number,
  maximum: number,
): number | null | undefined {
  if (value === null || value === "") return null;
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    return undefined;
  }
  return value;
}

function optionalUuid(value: unknown): string | null | undefined {
  if (value === null || value === "") return null;
  return typeof value === "string" && uuidPattern.test(value) ? value : undefined;
}

function isStoreProductStatus(value: string): value is StoreProductStatus {
  return storeProductStatuses.some(status => status === value);
}

function readVariant(value: unknown): StoreProductVariantInput | null {
  if (!isRecord(value) || typeof value.active !== "boolean") return null;
  const id = optionalUuid(value.id);
  const size = optionalText(value.size, 80);
  const colour = optionalText(value.colour, 80);
  const sku = optionalText(value.sku, 100);
  const priceKobo = optionalInteger(value.priceKobo, 1, Number.MAX_SAFE_INTEGER);
  const displayOrder = optionalInteger(value.displayOrder, 0, 99_999);

  if (
    id === undefined ||
    size === undefined ||
    colour === undefined ||
    sku === undefined ||
    priceKobo === undefined ||
    displayOrder === null ||
    displayOrder === undefined
  ) {
    return null;
  }

  return {
    id,
    size,
    colour,
    sku,
    priceKobo,
    active: value.active,
    displayOrder,
  };
}

export function parseStoreProductInput(value: unknown): StoreProductInput | null {
  if (!isRecord(value) || !Array.isArray(value.variants) || value.variants.length > 50) {
    return null;
  }

  const name = optionalText(value.name, 120);
  const slug = optionalText(value.slug, 160);
  const description = optionalText(value.description, 5000);
  const shortDescription = optionalText(value.shortDescription, 320);
  const priceNgn = optionalInteger(value.priceNgn, 0, 2_147_483_647);
  const promoPriceNgn = optionalInteger(value.promoPriceNgn, 0, 2_147_483_647);
  const categoryId = optionalUuid(value.categoryId);
  const primaryMediaId = optionalUuid(value.primaryMediaId);
  const imageAlt = optionalText(value.imageAlt, 255);
  const variants: StoreProductVariantInput[] = [];
  for (const variantInput of value.variants) {
    const variant = readVariant(variantInput);
    if (!variant) return null;
    variants.push(variant);
  }

  if (
    !name ||
    !slug ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
    description === undefined ||
    shortDescription === undefined ||
    priceNgn === undefined ||
    promoPriceNgn === undefined ||
    categoryId === undefined ||
    primaryMediaId === undefined ||
    imageAlt === undefined ||
    typeof value.status !== "string" ||
    !isStoreProductStatus(value.status) ||
    typeof value.active !== "boolean" ||
    typeof value.featured !== "boolean" ||
    typeof value.newArrival !== "boolean"
  ) {
    return null;
  }

  if (
    promoPriceNgn !== null &&
    (priceNgn === null || promoPriceNgn >= priceNgn)
  ) {
    return null;
  }

  return {
    name,
    slug,
    description,
    shortDescription,
    priceNgn,
    promoPriceNgn,
    categoryId,
    status: value.status,
    active: value.active,
    featured: value.featured,
    newArrival: value.newArrival,
    variants,
    primaryMediaId,
    imageAlt: imageAlt ?? "",
  };
}
