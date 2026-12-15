import { NextResponse } from "next/server";
import { syncLiveSubscriptions } from "@/lib/subscription-sync";

export const dynamic = "force-dynamic";
// It checks every live subscription against Stripe; give it room to finish
export const maxDuration = 60;

/**
 * Automatic daily sync of all active subscriptions with Stripe
 * This runs as a Vercel Cron Job to catch any webhook failures or race conditions
 *
 * Setup in vercel.json:
 * {
 *   "crons": [{
 *     "path": "/api/cron/sync-subscriptions",
 *     "schedule": "0 2 * * *"
 *   }]
 * }
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export async function GET(request: Request) {
  try {
    // Verify this is coming from Vercel Cron
    const authHeader = request.headers.get("authorization");
    const cronSecret = process.env.CRON_SECRET;

    // In production, require cron secret for security
    if (process.env.NODE_ENV === "production") {
      if (!cronSecret) {
        console.error("CRON_SECRET not configured");
        return NextResponse.json(
          { error: "Cron job not configured" },
          { status: 500 }
        );
      }

      if (authHeader !== `Bearer ${cronSecret}`) {
        console.error("Unauthorized cron request");
        return NextResponse.json(
          { error: "Unauthorized" },
          { status: 401 }
        );
      }
    }

    const { message, results } = await syncLiveSubscriptions("[CRON]");
    return NextResponse.json({ message, results: { ...results, details: undefined }, timestamp: new Date().toISOString() });
  } catch (error) {
    console.error("[CRON] Sync script error:", error);
    return NextResponse.json(
      {
        error: "Sync failed",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
