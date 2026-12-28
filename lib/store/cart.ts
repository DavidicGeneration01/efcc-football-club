export const STORE_CART_STORAGE_KEY = "efcc-store-cart-v1";
export const STORE_CART_UPDATED_EVENT = "efcc:store-cart-updated";
export const STORE_CART_UNAVAILABLE_SNAPSHOT = "__efcc_store_cart_unavailable__";

export type StoreCartLine = {
  variantId: string;
  quantity: number;
};

const variantIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseStoreCart(value: unknown): StoreCartLine[] {
  if (!Array.isArray(value)) return [];
  const quantities = new Map<string, number>();
  for (const item of value) {
    if (
      !item ||
      typeof item !== "object" ||
      !("variantId" in item) ||
      !("quantity" in item) ||
      typeof item.variantId !== "string" ||
      !variantIdPattern.test(item.variantId) ||
      typeof item.quantity !== "number" ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 10
    ) {
      continue;
    }
    quantities.set(item.variantId, Math.min(10, (quantities.get(item.variantId) ?? 0) + item.quantity));
  }
  return [...quantities].map(([variantId, quantity]) => ({ variantId, quantity }));
}

export function countStoreCartItems(value: unknown): number {
  if (!Array.isArray(value)) return 0;
  return value.reduce((total, item) => {
    if (!item || typeof item !== "object" || !("quantity" in item)) return total;
    const quantity = item.quantity;
    return typeof quantity === "number" && Number.isSafeInteger(quantity) && quantity > 0
      ? total + quantity
      : total;
  }, 0);
}

export function notifyStoreCartUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(STORE_CART_UPDATED_EVENT));
  }
}

export function getStoreCartSnapshot() {
  try {
    return window.localStorage.getItem(STORE_CART_STORAGE_KEY) ?? "[]";
  } catch {
    return STORE_CART_UNAVAILABLE_SNAPSHOT;
  }
}

export function getServerStoreCartSnapshot() {
  return "[]";
}

export function subscribeToStoreCartUpdates(onChange: () => void) {
  window.addEventListener(STORE_CART_UPDATED_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(STORE_CART_UPDATED_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function readStoreCartSnapshot(snapshot: string) {
  if (snapshot === STORE_CART_UNAVAILABLE_SNAPSHOT) {
    return { lines: [] as StoreCartLine[], warning: true };
  }
  try {
    return { lines: parseStoreCart(JSON.parse(snapshot)), warning: false };
  } catch {
    return { lines: [] as StoreCartLine[], warning: true };
  }
}

export function updateStoreCart(
  update: (current: StoreCartLine[]) => StoreCartLine[],
) {
  let current: StoreCartLine[];
  try {
    const snapshot = window.localStorage.getItem(STORE_CART_STORAGE_KEY);
    current = snapshot === null ? [] : parseStoreCart(JSON.parse(snapshot));
  } catch {
    return false;
  }

  try {
    window.localStorage.setItem(STORE_CART_STORAGE_KEY, JSON.stringify(update(current)));
    notifyStoreCartUpdated();
    return true;
  } catch {
    return false;
  }
}
