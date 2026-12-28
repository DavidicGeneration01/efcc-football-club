import {
  authorizeStoreMutation,
  isRecord,
  isStoreOrderId,
} from "@/lib/store/admin-api";
import { jsonResponse } from "@/lib/store/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isStoreOrderId(id)) return jsonResponse({ error: "Order not found." }, 404);
  const auth = await authorizeStoreMutation(request);
  if (auth.response) return auth.response;

  const { data, error } = await auth.authorization.supabase.rpc(
    "store_resolve_order_stock_review",
    { p_order_id: id },
  );
  if (error) {
    console.error("Could not resolve Store stock review.", error.code ?? "unknown");
    return jsonResponse({ error: "Stock review could not be completed." }, 409);
  }
  if (!isRecord(data) || typeof data.outcome !== "string") {
    return jsonResponse({ error: "Stock review returned an invalid result." }, 503);
  }
  if (data.outcome !== "fulfilled") {
    const messages: Record<string, string> = {
      insufficient_stock: "There is not enough available stock to fulfill this order.",
      missing_variant: "An order variant is missing; resolve the inventory record before shipment.",
      review_not_required: "This order no longer requires stock review.",
      unknown_order: "Order not found.",
    };
    return jsonResponse(
      { error: messages[data.outcome] ?? "Stock review could not be completed." },
      409,
    );
  }
  return jsonResponse({ success: true });
}
