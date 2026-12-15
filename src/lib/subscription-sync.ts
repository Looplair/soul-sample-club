import { createAdminClient } from "@/lib/supabase/admin";
import { stripe, planOf } from "@/lib/stripe";
import { syncUserToKlaviyo } from "@/lib/klaviyo";
import { selectAll } from "@/lib/supabase/select-all";

// Checks every live subscription against Stripe and fixes any that drifted (a missed webhook, a race).
// One copy, used by the nightly cron (/api/cron/sync-subscriptions) and the admin "Run Sync" button
// (/api/admin/sync-all-subscriptions).
// Stripe is asked in bulk: every live subscription comes back in a few 100-per-page lists, and only members
// missing from those (ended or cancelled in Stripe) are looked up one by one, with a retry if Stripe says
// slow down. One lookup per member hit Stripe's rate limit (136 of 385 failed, 15 Dec 2026).
const CONCURRENCY = 8; // database/Klaviyo updates at a time (Stripe isn't hit here)
const LIVE = ["active", "trialing", "past_due", "unpaid"] as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function retrieveWithRetry(id: string): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await stripe.subscriptions.retrieve(id);
    } catch (e: any) {
      const limited = e?.statusCode === 429 || e?.type === "StripeRateLimitError";
      if (!limited || attempt >= 4) throw e;
      await sleep(800 * 2 ** attempt);
    }
  }
}

export interface SyncDetail {
  email?: string;
  subscription_id: string;
  old_period_end?: string;
  new_period_end?: string;
  old_status?: string;
  new_status?: string;
  success: boolean;
  error?: string;
}

export interface SyncResults {
  total: number;
  synced: number;
  unchanged: number;
  failed: number;
  errors: string[];
  details: SyncDetail[]; // only the ones that changed or failed
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function syncLiveSubscriptions(tag = "[SYNC]"): Promise<{ message: string; results: SyncResults }> {
  const adminSupabase = createAdminClient();

  // Every row (a plain select stops at 1,000). Manual grants and comps aren't Stripe subscriptions.
  const subscriptions = (
    await selectAll<any>((from, to) =>
      (adminSupabase.from("subscriptions") as any)
        .select("*, profiles!inner(email, full_name)")
        .in("status", ["active", "trialing"])
        .order("id")
        .range(from, to)
    )
  ).filter((sub) => String(sub.stripe_subscription_id || "").startsWith("sub_"));

  const results: SyncResults = { total: subscriptions.length, synced: 0, unchanged: 0, failed: 0, errors: [], details: [] };
  if (!subscriptions.length) return { message: "No subscriptions to sync", results };

  // Stripe's view of every live subscription, in bulk
  const fromStripe = new Map<string, any>();
  for (const status of LIVE) {
    for await (const sub of stripe.subscriptions.list({ status, limit: 100 })) fromStripe.set(sub.id, sub);
  }
  // Ours that Stripe no longer lists as live: look those up one at a time (usually a handful)
  for (const sub of subscriptions) {
    if (fromStripe.has(sub.stripe_subscription_id)) continue;
    try {
      fromStripe.set(sub.stripe_subscription_id, await retrieveWithRetry(sub.stripe_subscription_id));
    } catch (e) {
      fromStripe.set(sub.stripe_subscription_id, { __error: e instanceof Error ? e.message : "Stripe lookup failed" });
    }
  }

  const syncOne = async (sub: any) => {
    try {
      const s: any = fromStripe.get(sub.stripe_subscription_id);
      if (!s || s.__error) throw new Error(s?.__error || "Not found in Stripe");
      // newer Stripe API versions keep the period on the item
      const start = s.current_period_start ?? s.items?.data?.[0]?.current_period_start;
      const end = s.current_period_end ?? s.items?.data?.[0]?.current_period_end;
      const newEnd = end ? new Date(end * 1000).toISOString() : sub.current_period_end;

      const needsUpdate =
        s.status !== sub.status ||
        (newEnd && new Date(newEnd).getTime() !== new Date(sub.current_period_end).getTime()) ||
        s.cancel_at_period_end !== sub.cancel_at_period_end;
      if (!needsUpdate) {
        results.unchanged++;
        return;
      }

      const { error: updateError } = await (adminSupabase.from("subscriptions") as any)
        .update({
          status: s.status,
          ...(start ? { current_period_start: new Date(start * 1000).toISOString() } : {}),
          ...(end ? { current_period_end: newEnd } : {}),
          cancel_at_period_end: s.cancel_at_period_end,
          plan: planOf(s),
          updated_at: new Date().toISOString(),
        })
        .eq("stripe_subscription_id", sub.stripe_subscription_id);
      if (updateError) throw new Error(`Database update failed: ${updateError.message}`);

      // Klaviyo only needs to hear about status changes
      if (s.status !== sub.status && sub.profiles?.email) {
        const ended = ["canceled", "unpaid", "incomplete_expired"].includes(s.status);
        await syncUserToKlaviyo({
          email: sub.profiles.email,
          fullName: sub.profiles.full_name,
          subscriptionType: ended ? "canceled" : s.status === "trialing" ? "stripe_trialing" : "stripe_active",
        });
      }

      results.synced++;
      results.details.push({
        email: sub.profiles?.email,
        subscription_id: sub.stripe_subscription_id,
        old_period_end: sub.current_period_end,
        new_period_end: newEnd,
        old_status: sub.status,
        new_status: s.status,
        success: true,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unknown error";
      console.error(`${tag} Failed to sync ${sub.stripe_subscription_id}:`, error);
      results.failed++;
      results.errors.push(`${sub.stripe_subscription_id}: ${msg}`);
      results.details.push({ email: sub.profiles?.email, subscription_id: sub.stripe_subscription_id, success: false, error: msg });
    }
  };

  for (let i = 0; i < subscriptions.length; i += CONCURRENCY) {
    await Promise.all(subscriptions.slice(i, i + CONCURRENCY).map(syncOne));
  }
  console.log(`${tag} Sync complete:`, { ...results, details: undefined });
  return {
    message: `Checked ${results.total} subscriptions: ${results.synced} updated, ${results.unchanged} already right, ${results.failed} failed`,
    results,
  };
}
