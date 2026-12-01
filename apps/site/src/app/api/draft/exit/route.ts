import { NextResponse } from "next/server";
import { draftMode } from "next/headers";

/** Leave preview and see the live site again. */
export async function GET(request: Request) {
  (await draftMode()).disable();
  return NextResponse.redirect(new URL("/", request.url));
}
