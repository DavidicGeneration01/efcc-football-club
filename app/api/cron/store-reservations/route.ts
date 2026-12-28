import { timingSafeEqual } from "node:crypto";
import {
  StoreConfigurationError,
  createStoreServiceClient,
  jsonResponse,
  readStoreErrorCode,
} from "@/lib/store/server";

export const runtime = "nodejs";

function validCronRequest(request: Request, secret: string) {
  const authorization = request.headers.get("authorization");
  const prefix = "Bearer ";
  if (!authorization?.startsWith(prefix)) return false;
  const supplied = Buffer.from(authorization.slice(prefix.length));
  const expected = Buffer.from(secret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function GET(request: Request) {
  const secret = process.env.STORE_EXPIRY_CRON_SECRET;
  if (!secret || secret.length < 32) {
    console.error("Store reservation expiry cron secret is not configured.");
    return jsonResponse({ error: "Reservation expiry is not configured." }, 503);
  }
  if (!validCronRequest(request, secret)) {
    return jsonResponse({ error: "Unauthorized." }, 401);
  }

  try {
    const serviceClient = createStoreServiceClient();
    const { data, error } = await serviceClient.rpc("paystack_release_expired_reservations");
    if (error) {
      console.error("Could not release expired Store reservations.", error.code ?? "unknown");
      return jsonResponse({ error: "Reservation expiry failed." }, 503);
    }
    if (typeof data !== "number" || !Number.isSafeInteger(data) || data < 0) {
      console.error("Reservation expiry returned an invalid count.");
      return jsonResponse({ error: "Reservation expiry returned an invalid result." }, 503);
    }
    return jsonResponse({ releasedOrders: data });
  } catch (error) {
    if (error instanceof StoreConfigurationError) {
      console.error("Store reservation expiry configuration is incomplete.");
    } else {
      console.error("Unexpected Store reservation expiry failure.", readStoreErrorCode(error));
    }
    return jsonResponse({ error: "Reservation expiry is temporarily unavailable." }, 503);
  }
}
