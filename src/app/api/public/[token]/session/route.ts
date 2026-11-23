import { NextResponse, type NextRequest } from "next/server";
import { dbError, publicContext } from "@/lib/public-api";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const ctx = await publicContext(req, params, { name: "session", max: 120, windowMs: 60_000 });
  if ("error" in ctx) return ctx.error;
  const { data, error } = await ctx.supabase.rpc("customer_get_session", { p_qr_token: ctx.token });
  if (error) return dbError(error);
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
