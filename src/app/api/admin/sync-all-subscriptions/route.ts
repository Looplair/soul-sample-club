import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { syncLiveSubscriptions } from "@/lib/subscription-sync";

export const dynamic = "force-dynamic";
// ~400 members against Stripe: give it the same room as the nightly sync
export const maxDuration = 60;

/** Admin "Run Sync" (Fix Subscription Data): the same check the nightly cron runs, on demand. */
export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
    if (!(profile as { is_admin: boolean } | null)?.is_admin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    return NextResponse.json(await syncLiveSubscriptions("[ADMIN SYNC]"));
  } catch (error) {
    console.error("[ADMIN SYNC] error:", error);
    return NextResponse.json({ error: "Sync failed", message: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
