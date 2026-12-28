import { parseStoreProductInput } from "@/lib/store/product-input";
import {
  authorizeStoreMutation,
  isStoreOrderId,
  readJsonBody,
} from "@/lib/store/admin-api";
import { jsonResponse } from "@/lib/store/server";

export async function saveAdminStoreProduct(
  request: Request,
  productId: string | null,
) {
  if (productId !== null && !isStoreOrderId(productId)) {
    return jsonResponse({ error: "Product not found." }, 404);
  }

  const auth = await authorizeStoreMutation(request);
  if (auth.response) return auth.response;

  const body = await readJsonBody(request, 20_000);
  const input = parseStoreProductInput(body);
  if (!input) {
    return jsonResponse({ error: "Review the product details and try again." }, 400);
  }

  const { data, error } = await auth.authorization.supabase.rpc(
    "store_admin_save_product",
    {
      p_product_id: productId,
      p_product: {
        name: input.name,
        slug: input.slug,
        description: input.description,
        short_description: input.shortDescription,
        price_ngn: input.priceNgn,
        promo_price_ngn: input.promoPriceNgn,
        category_id: input.categoryId,
        status: input.status,
        active: input.active,
        featured: input.featured,
        new_arrival: input.newArrival,
      },
      p_variants: input.variants.map(variant => ({
        id: variant.id,
        size: variant.size,
        colour: variant.colour,
        sku: variant.sku,
        price_kobo: variant.priceKobo,
        active: variant.active,
        display_order: variant.displayOrder,
      })),
      p_primary_media_id: input.primaryMediaId,
      p_image_alt: input.imageAlt,
    },
  );

  if (error) {
    console.error("Store product save was rejected.", error.code ?? "unknown");
    if (error.code === "42501") {
      return jsonResponse({ error: "Store staff access is required." }, 403);
    }
    if (error.code === "23505") {
      return jsonResponse({ error: "That product slug or variant SKU is already in use." }, 409);
    }
    if (error.code === "22023") {
      return jsonResponse({ error: "The product or variant details are invalid." }, 400);
    }
    if (error.code === "P0002") {
      return jsonResponse({ error: "Product not found." }, 404);
    }
    return jsonResponse(
      { error: "The product could not be saved. Check its publishing requirements and try again." },
      409,
    );
  }

  if (typeof data !== "string") {
    console.error("Store product save returned an invalid result.");
    return jsonResponse({ error: "The product could not be saved." }, 503);
  }

  return jsonResponse({ id: data }, productId === null ? 201 : 200);
}
