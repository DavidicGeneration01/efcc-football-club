import {
  authorizeStoreMutation,
  isRecord,
  isStoreOrderId,
  readJsonBody,
} from "@/lib/store/admin-api";
import { jsonResponse } from "@/lib/store/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isStoreOrderId(id)) return jsonResponse({ error: "Variant not found." }, 404);
  const auth = await authorizeStoreMutation(request);
  if (auth.response) return auth.response;
  const body = await readJsonBody(request);
  if (
    !isRecord(body) ||
    typeof body.delta !== "number" ||
    !Number.isSafeInteger(body.delta) ||
    body.delta === 0 ||
    Math.abs(body.delta) > 100_000 ||
    typeof body.reason !== "string" ||
    body.reason.trim().length < 3 ||
    body.reason.length > 1000
  ) {
    return jsonResponse({ error: "Enter a valid stock adjustment and reason." }, 400);
  }

  const { data, error } = await auth.authorization.supabase.rpc(
    "store_adjust_variant_stock",
    {
      p_variant_id: id,
      p_delta: body.delta,
      p_reason: body.reason.trim(),
    },
  );
  if (error) {
    console.error("Store inventory adjustment was rejected.", error.code ?? "unknown");
    return jsonResponse(
      { error: "Stock could not be adjusted. Check the reserved quantity and try again." },
      409,
    );
  }
  if (typeof data !== "number") {
    return jsonResponse({ error: "Stock adjustment returned an invalid result." }, 503);
  }
  return jsonResponse({ stockQuantity: data });
}
