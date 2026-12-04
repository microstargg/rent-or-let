import { NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "crypto";
import { requireAdminApi, requireAgencyAdminApi } from "@/lib/api-auth";
import {
  getDefaultBranch,
  getBranchWithSettings,
  updateBranchSettings,
  createRenterInvite,
  getRenterById,
  backfillPaymentRefsForBranch,
} from "@/lib/db/queries";
import { getAppUrl } from "@/lib/app-url";
import { getStripe, isStripeConfigured } from "@/lib/stripe/client";
import { parseJsonBody } from "@/lib/api-validation";

export async function GET() {
  const { error } = await requireAdminApi();
  if (error) return error;

  const branch = await getDefaultBranch();
  if (!branch) {
    return NextResponse.json({ error: "No branch configured" }, { status: 400 });
  }

  const full = await getBranchWithSettings(branch.id);
  const inboundDomain = process.env.RESEND_INBOUND_DOMAIN ?? "";
  const token = full?.settings.maintenance_inbox_token;

  return NextResponse.json({
    branch: full,
    maintenance_inbox: token && inboundDomain ? `maintenance+${token}@${inboundDomain}` : null,
    stripe_configured: isStripeConfigured(),
  });
}

const patchSchema = z.object({
  maintenance_inbox_token: z.string().optional(),
  alert_email: z.string().email().optional().nullable(),
  compliance_alerts: z.enum(["admins", "everyone"]).optional(),
  stripe_onboarding_complete: z.boolean().optional(),
  client_account_name: z.string().max(120).optional().nullable(),
  client_account_sort_code: z.string().max(20).optional().nullable(),
  client_account_number: z.string().max(20).optional().nullable(),
  redress_scheme: z.enum(["tpo", "prs"]).optional().nullable(),
  redress_member_number: z.string().max(40).optional().nullable(),
  require_prs_number: z.boolean().optional(),
  management_fee_percent: z.number().min(0).max(50).optional(),
  vat_registered: z.boolean().optional(),
  vat_rate: z.number().min(0).max(50).optional(),
  late_fee_rules: z
    .object({
      enabled: z.boolean(),
      base_rate: z.number().min(0).max(25).nullable(),
      margin: z.number().min(0).max(3),
    })
    .optional(),
  arrears_reminders: z.object({ enabled: z.boolean(), sms: z.boolean() }).optional(),
  landlord_compliance_emails: z.boolean().optional(),
  ai_document_reading: z.boolean().optional(),
  setup_guide_dismissed: z.boolean().optional(),
  inspection_phrases: z.array(z.string().trim().min(1).max(60)).max(60).optional(),
  review_requests: z
    .object({
      enabled: z.boolean(),
      url: z.string().url().max(500).or(z.literal("")),
      after_repair: z.boolean(),
      after_move_in: z.boolean(),
    })
    .optional(),
});

export async function PATCH(request: Request) {
  const { error } = await requireAgencyAdminApi("change agency settings");
  if (error) return error;

  const branch = await getDefaultBranch();
  if (!branch) {
    return NextResponse.json({ error: "No branch configured" }, { status: 400 });
  }

  const parsed = await parseJsonBody(request, patchSchema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;
  const current = await getBranchWithSettings(branch.id);
  const settings = {
    ...(current?.settings ?? {}),
    ...(body.maintenance_inbox_token !== undefined && {
      maintenance_inbox_token: body.maintenance_inbox_token || undefined,
    }),
    ...(body.alert_email !== undefined && { alert_email: body.alert_email ?? undefined }),
    ...(body.compliance_alerts !== undefined && { compliance_alerts: body.compliance_alerts }),
    ...(body.stripe_onboarding_complete !== undefined && {
      stripe_onboarding_complete: body.stripe_onboarding_complete,
    }),
    ...(body.client_account_name !== undefined && {
      client_account_name: body.client_account_name || undefined,
    }),
    ...(body.client_account_sort_code !== undefined && {
      client_account_sort_code: body.client_account_sort_code || undefined,
    }),
    ...(body.client_account_number !== undefined && {
      client_account_number: body.client_account_number || undefined,
    }),
    ...(body.redress_scheme !== undefined && { redress_scheme: body.redress_scheme || undefined }),
    ...(body.redress_member_number !== undefined && {
      redress_member_number: body.redress_member_number || undefined,
    }),
    ...(body.require_prs_number !== undefined && { require_prs_number: body.require_prs_number }),
    ...(body.management_fee_percent !== undefined && { management_fee_percent: body.management_fee_percent }),
    ...(body.vat_registered !== undefined && { vat_registered: body.vat_registered }),
    ...(body.vat_rate !== undefined && { vat_rate: body.vat_rate }),
    ...(body.late_fee_rules !== undefined && { late_fee_rules: body.late_fee_rules }),
    ...(body.arrears_reminders !== undefined && { arrears_reminders: body.arrears_reminders }),
    ...(body.landlord_compliance_emails !== undefined && {
      landlord_compliance_emails: body.landlord_compliance_emails,
    }),
    ...(body.ai_document_reading !== undefined && { ai_document_reading: body.ai_document_reading }),
    ...(body.setup_guide_dismissed !== undefined && { setup_guide_dismissed: body.setup_guide_dismissed }),
    ...(body.inspection_phrases !== undefined && {
      inspection_phrases: body.inspection_phrases.length ? [...new Set(body.inspection_phrases)] : undefined,
    }),
    ...(body.review_requests !== undefined && {
      review_requests: { ...body.review_requests, enabled: body.review_requests.enabled && Boolean(body.review_requests.url) },
    }),
  };

  if (!settings.maintenance_inbox_token) {
    settings.maintenance_inbox_token = randomUUID();
  }

  const merged = await updateBranchSettings(branch.id, settings);
  return NextResponse.json({ settings: merged });
}

const inviteSchema = z.object({
  renter_id: z.string().uuid(),
  email: z.string().email(),
});

export async function POST(request: Request) {
  const { error } = await requireAdminApi();
  if (error) return error;

  const branch = await getDefaultBranch();
  if (!branch) {
    return NextResponse.json({ error: "No branch configured" }, { status: 400 });
  }

  const url = new URL(request.url);
  const action = url.searchParams.get("action");

  if (action === "stripe_connect") {
    const admin = await requireAgencyAdminApi("set up online payments");
    if (admin.error) return admin.error;
    if (!isStripeConfigured()) {
      return NextResponse.json({ error: "Stripe not configured" }, { status: 400 });
    }
    const stripe = getStripe();
    const appUrl = getAppUrl();
    const account = await stripe.accounts.create({ type: "express", country: "GB" });
    const link = await stripe.accountLinks.create({
      account: account.id,
      refresh_url: `${appUrl}/settings?stripe=refresh`,
      return_url: `${appUrl}/settings?stripe=return`,
      type: "account_onboarding",
    });
    await updateBranchSettings(branch.id, { stripe_account_id: account.id });
    return NextResponse.json({ url: link.url });
  }

  if (action === "backfill_payment_refs") {
    const updated = await backfillPaymentRefsForBranch(branch.id);
    return NextResponse.json({ ok: true, updated });
  }

  if (action === "renter_invite") {
    const parsed = await parseJsonBody(request, inviteSchema);
    if (parsed.error) return parsed.error;
    const body = parsed.data;
    const renter = await getRenterById(body.renter_id);
    if (!renter) {
      return NextResponse.json({ error: "Renter not found" }, { status: 404 });
    }
    const token = randomUUID();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    await createRenterInvite({
      branchId: branch.id,
      renterId: body.renter_id,
      email: body.email,
      token,
      expiresAt,
    });
    const inviteUrl = `${getAppUrl()}/accept-invite?token=${token}`;
    return NextResponse.json({ invite_url: inviteUrl });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
