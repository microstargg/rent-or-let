import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";

export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ error: "Revalidate is not configured" }, { status: 501 });
  }
  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { paths?: string[]; tags?: string[] };
  const paths = body.paths?.length ? body.paths : ["/properties", "/"];
  for (const path of paths) {
    revalidatePath(path);
  }
  // Website content published from the platform ("site:<slug>").
  const tags = (body.tags ?? []).filter((t) => typeof t === "string" && /^[a-z0-9:-]{1,80}$/.test(t));
  for (const tag of tags) {
    revalidateTag(tag);
  }
  return NextResponse.json({ revalidated: paths, tags });
}
