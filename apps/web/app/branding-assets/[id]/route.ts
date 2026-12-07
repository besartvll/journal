import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(id)) {
    return new NextResponse(null, { status: 404 });
  }

  const apiOrigin = process.env.API_INTERNAL_URL ?? "http://api:3001";

  try {
    const response = await fetch(
      `${apiOrigin}/api/branding/assets/platform/${encodeURIComponent(id)}/public`,
      { cache: "no-store" },
    );

    if (!response.ok) {
      return new NextResponse(null, {
        status: response.status === 404 ? 404 : 502,
      });
    }

    const contentType = response.headers.get("content-type");

    if (contentType !== "image/png" && contentType !== "image/webp") {
      return new NextResponse(null, { status: 502 });
    }

    const image = await response.arrayBuffer();

    return new NextResponse(image, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
