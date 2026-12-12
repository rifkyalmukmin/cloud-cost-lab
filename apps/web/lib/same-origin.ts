export type SameOriginCheckResult =
  | { ok: true }
  | { ok: false; status: 403 | 415; detail: string };

function firstHeaderValue(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim();
  return first || null;
}

function expectedOriginForRequest(request: Request): string | null {
  let requestUrl: URL;
  try {
    requestUrl = new URL(request.url);
  } catch {
    return null;
  }

  const forwardedHost = firstHeaderValue(request.headers.get("x-forwarded-host"));
  const host = forwardedHost ?? firstHeaderValue(request.headers.get("host"));
  if (!host) {
    return requestUrl.origin;
  }

  const forwardedProto = firstHeaderValue(request.headers.get("x-forwarded-proto"))?.toLowerCase();
  const proto =
    forwardedProto === "http" || forwardedProto === "https"
      ? forwardedProto
      : requestUrl.protocol.replace(":", "");

  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return null;
  }
}

/**
 * Reject cross-site POST requests to the Next.js approval BFF.
 *
 * Defense in depth:
 * 1. Reject any Sec-Fetch-Site header other than "same-origin".
 * 2. Require an Origin header matching the request's own origin.
 * 3. Require Content-Type: application/json so HTML forms and no-cors
 *    text/plain fetches cannot reach the backend.
 */
export function verifySameOriginJsonPost(request: Request): SameOriginCheckResult {
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin") {
    return { ok: false, status: 403, detail: "Cross-site request rejected" };
  }

  const originHeader = request.headers.get("origin")?.trim();
  if (!originHeader) {
    return { ok: false, status: 403, detail: "Missing request origin" };
  }

  let suppliedOrigin: string;
  try {
    suppliedOrigin = new URL(originHeader).origin;
  } catch {
    return { ok: false, status: 403, detail: "Invalid request origin" };
  }

  const expectedOrigin = expectedOriginForRequest(request);
  if (!expectedOrigin || suppliedOrigin !== expectedOrigin) {
    return { ok: false, status: 403, detail: "Cross-site request rejected" };
  }

  const contentType = request.headers.get("content-type")?.trim().toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) {
    return { ok: false, status: 415, detail: "Content-Type must be application/json" };
  }

  return { ok: true };
}
