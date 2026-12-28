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
  if (!isStoreOrderId(id)) return jsonResponse({ error: "Order not found." }, 404);
  const auth = await authorizeStoreMutation(request);
  if (auth.response) return auth.response;
  const body = await readJsonBody(request);
  if (
    !isRecord(body) ||
    typeof body.accepted !== "boolean" ||
    typeof body.notes !== "string" ||
    body.notes.trim().length < 3 ||
    body.notes.length > 1000
  ) {
    return jsonResponse({ error: "Record the inspection decision and notes." }, 400);
  }

  const { data, error } = await auth.authorization.supabase.rpc(
    "store_record_order_return_inspection",
    {
      p_order_id: id,
      p_accepted: body.accepted,
      p_notes: body.notes.trim(),
    },
  );
  if (error) {
    console.error("Could not record Store return inspection.", error.code ?? "unknown");
    return jsonResponse({ error: "Return inspection could not be recorded." }, 409);
  }
  if (!isRecord(data) || typeof data.outcome !== "string") {
    return jsonResponse({ error: "Return inspection returned an invalid result." }, 503);
  }
  if (
    data.outcome !== "return_accepted_restocked" &&
    data.outcome !== "return_rejected" &&
    data.outcome !== "return_already_recorded"
  ) {
    return jsonResponse(
      { error: "This order is not eligible for the requested return inspection." },
      409,
    );
  }
  return jsonResponse({ success: true, outcome: data.outcome });
}
