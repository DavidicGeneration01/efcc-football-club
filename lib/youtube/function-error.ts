type FunctionRequestError = {
  name: string;
  context?: unknown;
};

export function formatFunctionFetchError(
  error: FunctionRequestError,
): string | null {
  if (error.name !== "FunctionsFetchError") return null;
  return "The YouTube management service is temporarily unavailable. Please try again.";
}

export async function getFunctionErrorMessage(error: FunctionRequestError): Promise<string> {
  if (error.context instanceof Response) {
    let detail: string | undefined;
    try {
      const body: unknown = await error.context.clone().json();
      if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
        detail = body.error;
      }
    } catch {
      detail = undefined;
    }
    return formatFunctionHttpError(error.context.status, detail);
  }
  return formatFunctionFetchError(error)
    ?? "The YouTube request could not be completed. Please try again.";
}

export function formatFunctionHttpError(status: number, detail?: string): string {
  if (status === 401) return "Your administrator session could not be verified. Sign in again and retry.";
  if (status === 403) return detail || "Your account does not have permission to manage YouTube content.";
  if (status === 404 || status === 502 || status === 503 || status === 504) {
    return "The YouTube management service is temporarily unavailable. Please try again.";
  }
  if (status >= 500) {
    return "The YouTube management service encountered an error. Please try again.";
  }
  if (status === 400) return detail || "Please check the YouTube request and try again.";
  return detail || "The YouTube request could not be completed. Please try again.";
}
