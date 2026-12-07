import { NextResponse } from "next/server";

function apiBase(): string {
  return (
    process.env.API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:8000"
  ).replace(/\/$/, "");
}

function jsonResponse(text: string, status: number): NextResponse {
  return new NextResponse(text || "{}", {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const response = await fetch(`${apiBase()}/api/budget${url.search}`, { cache: "no-store" });
  return jsonResponse(await response.text(), response.status);
}

export async function PUT(request: Request) {
  const token = process.env.API_TOKEN?.trim();
  if (!token) {
    return NextResponse.json({ detail: "API principal is not configured" }, { status: 401 });
  }

  const payload = await request.json().catch(() => null);
  if (payload === null || typeof payload !== "object") {
    return NextResponse.json({ detail: "Request body must be JSON" }, { status: 400 });
  }

  const response = await fetch(`${apiBase()}/api/budget`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  return jsonResponse(await response.text(), response.status);
}
