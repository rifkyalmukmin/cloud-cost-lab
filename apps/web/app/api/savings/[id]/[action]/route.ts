import { NextResponse } from "next/server";
import { verifySameOriginJsonPost } from "@/lib/same-origin";

const ACTIONS = new Set(["approve", "reject", "implement", "verify"]);
const RECOMMENDATION_ID = /^[A-Za-z0-9_-]{1,64}$/;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; action: string }> },
) {
  const originCheck = verifySameOriginJsonPost(request);
  if (!originCheck.ok) {
    return NextResponse.json({ detail: originCheck.detail }, { status: originCheck.status });
  }

  const { id, action } = await context.params;
  if (!ACTIONS.has(action)) {
    return NextResponse.json({ detail: "Unknown action" }, { status: 404 });
  }
  if (!RECOMMENDATION_ID.test(id)) {
    return NextResponse.json({ detail: "Invalid recommendation id" }, { status: 400 });
  }

  const token = process.env.API_TOKEN?.trim();
  if (!token) {
    return NextResponse.json({ detail: "API principal is not configured" }, { status: 401 });
  }

  const payload = await request.json().catch(() => null);
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ detail: "Invalid JSON payload" }, { status: 400 });
  }

  const apiBase =
    process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

  let response: Response;
  try {
    response = await fetch(`${apiBase}/api/savings/${encodeURIComponent(id)}/${action}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ detail: "Upstream API unreachable" }, { status: 502 });
  }

  const text = await response.text();
  return new NextResponse(text || "{}", {
    status: response.status,
    headers: { "Content-Type": "application/json" },
  });
}
