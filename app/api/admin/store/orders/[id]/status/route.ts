import {
  authorizeStoreMutation,
  isRecord,
  isStoreOrderId,
  readJsonBody,
} from "@/lib/store/admin-api";
import { jsonResponse } from "@/lib/store/server";

const transitions = new Set(["processing", "shipped", "completed", "cancelled"]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isStoreOrderId(id)) return jsonResponse({ error: "Order not found." }, 404);
  const auth = await authorizeStoreMutation(request);
  if (auth.response) return auth.response;
  const body = await readJsonBody(request);
  if (!isRecord(body) || typeof body.status !== "string" || !transitions.has(body.status)) {
    return jsonResponse({ error: "The requested order transition is invalid." }, 400);
  }

  const { data, error } = await auth.authorization.supabase.rpc(
    "store_transition_order_status",
    { p_order_id: id, p_to_status: body.status },
  );
  if (error) {
    console.error("Store order transition was rejected.", error.code ?? "unknown");
    return jsonResponse(
      { error: "The order cannot make that transition in its current payment or delivery state." },
      error.code === "42501" ? 403 : 409,
    );
  }
  if (!data) {
    console.error("Store order transition returned no order.");
    return jsonResponse({ error: "Order status could not be updated." }, 503);
  }
  return jsonResponse({ success: true });
}
