import Image from "next/image";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Storefront, type StoreProduct, type StoreShippingMethod } from "@/components/store/storefront";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { isTestPaymentConfigured } from "@/lib/store/server";

export const dynamic = "force-dynamic";

type ProductRow = {
  id: string;
  name: string;
  short_description: string | null;
  price_ngn: number | null;
  promo_price_ngn: number | null;
};

type VariantRow = {
  id: string;
  product_id: string;
  size: string | null;
  colour: string | null;
  sku: string | null;
  price_kobo: number | null;
  stock_quantity: number;
  reserved_quantity: number;
};

type ProductImageRow = {
  product_id: string;
  media_id: string;
  alt_text: string;
  is_primary: boolean;
  display_order: number;
};

type ShippingRow = {
  id: string;
  name: string;
  fee_minor_by_currency: Record<string, unknown>;
  supported_country_codes: string[];
  estimated_delivery: string | null;
};

function getPrice(product: ProductRow, variant: VariantRow) {
  if (product.promo_price_ngn !== null) return product.promo_price_ngn;
  if (variant.price_kobo !== null) return variant.price_kobo / 100;
  return product.price_ngn ?? 0;
}

function getNairaFee(method: ShippingRow) {
  const value = method.fee_minor_by_currency?.NGN;
  const fee = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isSafeInteger(fee) && fee >= 0 && fee % 100 === 0 ? fee / 100 : null;
}

export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<{ payment?: string }>;
}) {
  const params = await searchParams;
  const hasConfig = hasSupabaseEnv();
  let products: StoreProduct[] = [];
  let shippingMethods: StoreShippingMethod[] = [];
  let signedIn = false;
  let catalogError = false;

  if (hasConfig) {
    const supabase = await createClient();
    const [productResult, shippingResult, authResult] = await Promise.all([
      supabase
        .from("products")
        .select("id,name,short_description,price_ngn,promo_price_ngn")
        .eq("active", true)
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("store_shipping_methods")
        .select("id,name,fee_minor_by_currency,supported_country_codes,estimated_delivery")
        .eq("enabled", true)
        .order("display_order", { ascending: true }),
      supabase.auth.getUser(),
    ]);

    if (productResult.error) {
      console.error("Could not load published Store catalogue.", productResult.error.code ?? "unknown");
      catalogError = true;
    }
    if (shippingResult.error) {
      console.error("Could not load Store delivery methods.", shippingResult.error.code ?? "unknown");
    }
    if (authResult.error && authResult.error.name !== "AuthSessionMissingError") {
      console.error("Could not verify Store customer session.", authResult.error.code ?? "unknown");
    }
    signedIn = Boolean(authResult.data.user);

    const productRows = (productResult.data ?? []) as ProductRow[];
    const shippingRows = (shippingResult.data ?? []) as ShippingRow[];
    const productIds = productRows.map(product => product.id);
    if (productIds.length) {
      const [variantResult, imageResult] = await Promise.all([
        supabase
          .from("product_variants")
          .select("id,product_id,size,colour,sku,price_kobo,stock_quantity,reserved_quantity")
          .eq("active", true)
          .in("product_id", productIds)
          .order("display_order", { ascending: true }),
        supabase
          .from("store_product_images")
          .select("product_id,media_id,alt_text,is_primary,display_order")
          .in("product_id", productIds)
          .order("is_primary", { ascending: false })
          .order("display_order", { ascending: true }),
      ]);
      if (variantResult.error) {
        console.error("Could not load available Store variants.", variantResult.error.code ?? "unknown");
        catalogError = true;
      }
      if (imageResult.error) {
        console.error("Could not load published Store images.", imageResult.error.code ?? "unknown");
      }

      const variantRows = (variantResult.data ?? []) as VariantRow[];
      const imageRows = (imageResult.data ?? []) as ProductImageRow[];
      products = productRows.map(product => {
        const image = imageRows.find(item => item.product_id === product.id);
        return {
          id: product.id,
          name: product.name,
          description: product.short_description,
          imageUrl: image ? `/api/media/${image.media_id}` : null,
          imageAlt: image?.alt_text ?? product.name,
          variants: variantRows
            .filter(variant => variant.product_id === product.id)
            .map(variant => ({
              id: variant.id,
              label: [variant.size, variant.colour].filter(Boolean).join(" · ") || "Standard",
              available: Math.max(0, variant.stock_quantity - variant.reserved_quantity),
              unitPriceNgn: getPrice(product, variant),
            })),
        };
      });
    }

    shippingMethods = shippingRows.flatMap(method => {
      const fee = getNairaFee(method);
      return fee === null ? [] : [{
        id: method.id,
        name: method.name,
        feeNgn: fee,
        supportedCountryCodes: method.supported_country_codes,
        estimatedDelivery: method.estimated_delivery,
      }];
    });
  }

  return (
    <>
      <SiteHeader />
      <main>
        <section className="relative isolate overflow-hidden bg-[#101010] px-5 py-16 text-white sm:py-20">
          <Image
            src="/image/club/official-store.jpeg"
            alt=""
            fill
            sizes="100vw"
            className="object-cover opacity-25"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/70 to-black/35" aria-hidden="true" />
          <div className="relative mx-auto max-w-6xl">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-[#ffaaa1]">WEAR THE COLOURS</p>
            <h1 className="mt-4 text-4xl font-extrabold uppercase leading-none tracking-tight sm:text-6xl">Official store</h1>
            <p className="mt-5 max-w-2xl text-sm leading-7 text-neutral-300">
              Browse products published by EFCC Football Club. Prices and availability are checked again by the server at checkout.
            </p>
          </div>
        </section>
        <section className="section">
          {!hasConfig ? (
            <p className="mx-auto max-w-4xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="status">
              The Store catalogue is temporarily unavailable because its public data connection is not configured.
            </p>
          ) : catalogError ? (
            <p className="mx-auto max-w-4xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="alert">
              The Store catalogue could not be loaded. Please try again later.
            </p>
          ) : (
            <Storefront
              products={products}
              shippingMethods={shippingMethods}
              signedIn={signedIn}
              checkoutEnabled={isTestPaymentConfigured()}
              paymentState={params.payment ?? ""}
            />
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
