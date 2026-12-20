"use client";

import Link from "next/link";
import { ShoppingBag, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import {
  countStoreCartItems,
  STORE_CART_STORAGE_KEY,
  STORE_CART_UPDATED_EVENT,
} from "@/lib/store/cart";

export function StoreHeaderActions() {
  const [cartCount, setCartCount] = useState(0);

  useEffect(() => {
    function updateCount() {
      try {
        const stored = localStorage.getItem(STORE_CART_STORAGE_KEY);
        setCartCount(stored ? countStoreCartItems(JSON.parse(stored)) : 0);
      } catch (error) {
        console.warn("Could not read the EFCC shopping bag.", error);
        setCartCount(0);
      }
    }

    updateCount();
    window.addEventListener("storage", updateCount);
    window.addEventListener(STORE_CART_UPDATED_EVENT, updateCount);
    return () => {
      window.removeEventListener("storage", updateCount);
      window.removeEventListener(STORE_CART_UPDATED_EVENT, updateCount);
    };
  }, []);

  return (
    <div className="customer-header-actions">
      <Link href="/account/login" className="header-signin" aria-label="Sign in or create an account">
        <UserRound size={18} strokeWidth={2.2} aria-hidden />
      </Link>
      <Link href="/shop" className="header-bag" aria-label={`Official Store${cartCount ? `, shopping bag with ${cartCount} ${cartCount === 1 ? "item" : "items"}` : ", sign in or register to shop"}`}>
        <ShoppingBag size={19} strokeWidth={2} aria-hidden />
        <span className="header-cart-count" aria-hidden>{cartCount}</span>
      </Link>
    </div>
  );
}
