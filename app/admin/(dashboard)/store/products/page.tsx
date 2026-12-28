import Link from "next/link";
import {
  StoreProductManager,
  type StoreProductAdminView,
  type StoreProductCategory,
  type StoreProductMedia,
} from "@/components/store/store-product-manager";
import { requireStoreRole } from "@/lib/auth/require-store-role";
import { createClient } from "@/lib/supabase/server";
import type { StoreProductStatus } from "@/lib/store/product-input";

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  short_description: string | null;
  price_ngn: number | null;
  promo_price_ngn: number | null;
  category_id: string | null;
  status: StoreProductStatus | null;
  active: boolean;
  featured: boolean;
  new_arrival: boolean;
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
  active: boolean;
  display_order: number;
};
type ImageRow = {
  product_id: string;
  media_id: string;
  alt_text: string;
  is_primary: boolean;
};
export default async function AdminStoreProductsPage() {
  await requireStoreRole();
  const supabase = await createClient();
  const [
    { data: productData, error: productError },
    { data: categoryData, error: categoryError },
    { data: mediaData, error: mediaError },
  ] = await Promise.all([
    supabase
      .from("products")
      .select("id,name,slug,description,short_description,price_ngn,promo_price_ngn,category_id,status,active,featured,new_arrival")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("store_categories")
      .select("id,name")
      .eq("active", true)
      .order("display_order", { ascending: true }),
    supabase
      .from("media_items")
      .select("id,title")
      .eq("usage_scope", "library")
      .eq("media_type", "image")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (productError || categoryError || mediaError) {
    const error = productError ?? categoryError ?? mediaError;
    console.error("Could not load Store product management data.", error?.code ?? "unknown");
    return (
      <section>
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Store catalogue</p>
        <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight">Products</h1>
        <p className="mt-5 border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="alert">
          Product management data could not be loaded. Verify the Store migrations and staff policies.
        </p>
      </section>
    );
  }

  const products = (productData ?? []) as ProductRow[];
  const productIds = products.map(product => product.id);
  let variantRows: VariantRow[] = [];
  let imageRows: ImageRow[] = [];
  if (productIds.length) {
    const [variants, images] = await Promise.all([
      supabase
        .from("product_variants")
        .select("id,product_id,size,colour,sku,price_kobo,stock_quantity,reserved_quantity,active,display_order")
        .in("product_id", productIds)
        .order("display_order", { ascending: true }),
      supabase
        .from("store_product_images")
        .select("product_id,media_id,alt_text,is_primary")
        .in("product_id", productIds)
        .order("is_primary", { ascending: false }),
    ]);
    const error = variants.error ?? images.error;
    if (error) {
      console.error("Could not load Store product variants or images.", error.code ?? "unknown");
      return (
        <section>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Store catalogue</p>
          <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight">Products</h1>
          <p className="mt-5 border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="alert">
            Product variants and images could not be loaded. Verify the Store schema before editing products.
          </p>
        </section>
      );
    }
    variantRows = (variants.data ?? []) as VariantRow[];
    imageRows = (images.data ?? []) as ImageRow[];
  }

  const productViews: StoreProductAdminView[] = products.map(product => {
    const productImages = imageRows.filter(image => image.product_id === product.id);
    const primaryImage = productImages.find(image => image.is_primary) ?? productImages[0];
    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      description: product.description,
      shortDescription: product.short_description,
      priceNgn: product.price_ngn,
      promoPriceNgn: product.promo_price_ngn,
      categoryId: product.category_id,
      status: product.status,
      active: product.active,
      featured: product.featured,
      newArrival: product.new_arrival,
      primaryMediaId: primaryImage?.media_id ?? null,
      imageAlt: primaryImage?.alt_text ?? product.name,
      variants: variantRows
        .filter(variant => variant.product_id === product.id)
        .map(variant => ({
          id: variant.id,
          size: variant.size,
          colour: variant.colour,
          sku: variant.sku,
          priceKobo: variant.price_kobo,
          stockQuantity: variant.stock_quantity,
          reservedQuantity: variant.reserved_quantity,
          active: variant.active,
          displayOrder: variant.display_order,
        })),
    };
  });

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#da291c]">Store catalogue</p>
          <h1 className="mt-2 text-3xl font-extrabold uppercase tracking-tight">Products</h1>
          <p className="mt-2 text-sm text-neutral-600">
            New products start as drafts. Publishing checks the price, active SKU variants, and product image.
          </p>
        </div>
        <Link
          href="/admin/store"
          className="border border-neutral-300 px-4 py-2 text-xs font-bold uppercase tracking-wider hover:border-[#da291c] hover:text-[#da291c]"
        >
          Orders and stock
        </Link>
      </div>
      <div className="mt-7">
        <StoreProductManager
          products={productViews}
          categories={(categoryData ?? []) as StoreProductCategory[]}
          media={(mediaData ?? []) as StoreProductMedia[]}
        />
      </div>
    </section>
  );
}
