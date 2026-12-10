import test from "node:test";
import assert from "node:assert/strict";
import {
  formatFunctionFetchError,
  formatFunctionHttpError,
  getFunctionErrorMessage,
} from "../lib/youtube/function-error.ts";

test("replaces browser transport details with a safe service-unavailable message", async () => {
  const error = {
    name: "FunctionsFetchError",
    context: new TypeError("Failed to fetch"),
  };
  const message = await getFunctionErrorMessage(error);

  assert.equal(message, "The YouTube management service is temporarily unavailable. Please try again.");
  assert.equal(message.includes("Failed to fetch"), false);
  assert.equal(formatFunctionFetchError(error), message);
});

test("uses a safe administrator-session message for authorization failures", () => {
  assert.equal(formatFunctionHttpError(401), "Your administrator session could not be verified. Sign in again and retry.");
});

test("preserves application validation details for invalid links", async () => {
  const response = new Response(JSON.stringify({ error: "Enter a valid YouTube video URL." }), {
    status: 400,
    headers: { "content-type": "application/json" },
  });
  assert.equal(await getFunctionErrorMessage({ name: "FunctionsHttpError", context: response }), "Enter a valid YouTube video URL.");
});

test("preserves a channel-connection detail for conflict responses", async () => {
  const response = new Response(JSON.stringify({
    error: "The official EFCC YouTube channel is not connected.",
  }), {
    status: 409,
    headers: { "content-type": "application/json" },
  });
  assert.equal(
    await getFunctionErrorMessage({ name: "FunctionsHttpError", context: response }),
    "The official EFCC YouTube channel is not connected.",
  );
});

test("does not render internal server response details", async () => {
  const response = new Response(JSON.stringify({ error: "database password and stack trace" }), {
    status: 500,
    headers: { "content-type": "application/json" },
  });
  assert.equal(
    await getFunctionErrorMessage({ name: "FunctionsHttpError", context: response }),
    "The YouTube management service encountered an error. Please try again.",
  );
});

test("maps missing functions to a helpful service-unavailable message", () => {
  assert.equal(
    formatFunctionHttpError(404),
    "The YouTube management service is temporarily unavailable. Please try again.",
  );
});

test("uses a generic message for non-HTTP function errors", async () => {
  assert.equal(await getFunctionErrorMessage({
    name: "FunctionsHttpError",
  }), "The YouTube request could not be completed. Please try again.");
});
