import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-auth";
import { globalSearch } from "@/lib/search/global-search";

export async function GET(request: Request) {
  const { error } = await requireAdminApi();
  if (error) return error;
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return NextResponse.json({ hits: await globalSearch(q) });
}
