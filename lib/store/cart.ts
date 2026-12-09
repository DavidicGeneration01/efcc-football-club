export const STORE_CART_STORAGE_KEY = "efcc-store-cart-v1";
export const STORE_CART_UPDATED_EVENT = "efcc:store-cart-updated";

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
