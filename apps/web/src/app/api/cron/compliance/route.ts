import { NextResponse } from "next/server";
import { verifyCronAuth } from "@/lib/api-auth";
import { getDefaultBranch, refreshComplianceStatuses } from "@/lib/db/queries";
import { runDailyNotifications } from "@/lib/notifications/digest";
import { sendArrearsReminders } from "@/lib/finance/arrears-reminders";
import { applyDueCreditsForBranch } from "@/lib/db/queries/tenant-credit";
import { sendViewingReminders } from "@/lib/lettings/viewing-messages";
import { sendLandlordComplianceReminders } from "@/lib/compliance/landlord-reminders";
import { runDueSchedules } from "@/lib/maintenance/schedules";
import { sendReviewRequests } from "@/lib/marketing/review-requests";
import { sendNewHomeAlerts } from "@/lib/lettings/applicant-matching";
import {
  getAgencyBySlug,
  listAgencySlugs,
  runWithAgencyAsync,
} from "@repo/config/server";

/**
 * Daily at 07:00 UTC: use tenant credit against rent falling due today (so tenants who
 * paid ahead are never chased), refresh certificate statuses, then in-app notifications
 * and each staff member's morning email (see lib/notifications/digest.ts), then
 * tenant arrears reminders when the agency has them switched on, then
 * day-before reminders for viewings, then landlord compliance emails when the
 * agency has them switched on. Planned maintenance (lib/maintenance/schedules.ts)
 * runs before the morning email so new jobs are in it; review requests run last.
 */
export async function GET(request: Request) {
  if (!verifyCronAuth(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const agencies = [];
  for (const slug of listAgencySlugs()) {
    const agency = getAgencyBySlug(slug);
    if (!agency.runtime.databaseUrl) continue;
    try {
      const result = await runWithAgencyAsync(agency, async () => {
        const branch = await getDefaultBranch();
        if (!branch) return { error: "No branch" as const };
        let creditApplied: unknown = null;
        try {
          creditApplied = await applyDueCreditsForBranch(branch.id);
        } catch (err) {
          console.error(`[cron/compliance] ${slug} tenant credit failed`, err);
          creditApplied = { error: err instanceof Error ? err.message : String(err) };
        }
        const refreshed = await refreshComplianceStatuses(branch.id);
        let plannedWork: unknown = null;
        try {
          plannedWork = await runDueSchedules(branch.id);
        } catch (err) {
          console.error(`[cron/compliance] ${slug} planned maintenance failed`, err);
          plannedWork = { error: err instanceof Error ? err.message : String(err) };
        }
        const notifications = await runDailyNotifications(branch.id, refreshed.changed);
        let arrearsReminders: unknown = null;
        try {
          arrearsReminders = await sendArrearsReminders(branch.id);
        } catch (err) {
          console.error(`[cron/compliance] ${slug} arrears reminders failed`, err);
          arrearsReminders = { error: err instanceof Error ? err.message : String(err) };
        }
        let viewingReminders: unknown = null;
        try {
          viewingReminders = await sendViewingReminders(branch.id);
        } catch (err) {
          console.error(`[cron/compliance] ${slug} viewing reminders failed`, err);
          viewingReminders = { error: err instanceof Error ? err.message : String(err) };
        }
        let landlordReminders: unknown = null;
        try {
          landlordReminders = await sendLandlordComplianceReminders(branch.id);
        } catch (err) {
          console.error(`[cron/compliance] ${slug} landlord compliance reminders failed`, err);
          landlordReminders = { error: err instanceof Error ? err.message : String(err) };
        }
        let reviewRequests: unknown = null;
        try {
          reviewRequests = await sendReviewRequests(branch.id);
        } catch (err) {
          console.error(`[cron/compliance] ${slug} review requests failed`, err);
          reviewRequests = { error: err instanceof Error ? err.message : String(err) };
        }
        let homeAlerts: unknown = null;
        try {
          homeAlerts = await sendNewHomeAlerts(branch.id);
        } catch (err) {
          console.error(`[cron/compliance] ${slug} new-home alerts failed`, err);
          homeAlerts = { error: err instanceof Error ? err.message : String(err) };
        }
        return {
          creditApplied,
          plannedWork,
          reviewRequests,
          homeAlerts,
          arrearsReminders,
          landlordReminders,
          viewingReminders,
          updated: refreshed.updated,
          tasksCreated: refreshed.tasksCreated,
          ...notifications,
        };
      });
      agencies.push({ slug, ...result });
    } catch (err) {
      console.error(`[cron/compliance] ${slug} failed`, err);
      agencies.push({ slug, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return NextResponse.json({ ok: true, agencies });
}
