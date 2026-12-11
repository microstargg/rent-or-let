import { neon } from "@neondatabase/serverless";
import { getAgencyOrNull, ISOLATED_AGENCY_SLUGS, type Agency } from "@repo/config/server";

/**
 * Runtime migrations for feature columns and tables, applied per agency database
 * (the demo has its own) the first time a server touches it. Each group has a
 * cheap probe so a warm database costs one round trip.
 *
 * Keep in step with packages/database/drizzle/0016+ files.
 */
interface FeatureMigration {
  name: string;
  /** SELECT that returns one row with `ok` = true when the group is already applied. */
  probe: string;
  statements: readonly string[];
}

const col = (table: string, column: string) =>
  `EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}')`;

export const FEATURE_MIGRATIONS: FeatureMigration[] = [
  {
    // drizzle/0016_tenancy_essentials.sql
    name: "tenancy_essentials",
    probe: `SELECT (to_regclass('public.agreement_signatures') IS NOT NULL AND ${col("landlords", "prs_registration_number")} AND ${col("tenant_applications", "holding_deposit_amount")}) AS ok`,
    statements: [
      `CREATE TABLE IF NOT EXISTS tenancy_parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  tenancy_id uuid NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE,
  role text NOT NULL,
  renter_id uuid REFERENCES renters(id) ON DELETE CASCADE,
  guarantees_renter_id uuid REFERENCES renters(id) ON DELETE SET NULL,
  full_name text,
  email text,
  phone text,
  address text,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_tenancy_parties_tenancy ON tenancy_parties(tenancy_id)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS tenancy_parties_tenant ON tenancy_parties(tenancy_id, renter_id) WHERE role = 'tenant'`,
      `ALTER TABLE renters ADD COLUMN IF NOT EXISTS rtr_checked_at date`,
      `ALTER TABLE renters ADD COLUMN IF NOT EXISTS rtr_method text`,
      `ALTER TABLE renters ADD COLUMN IF NOT EXISTS rtr_expires_at date`,
      `ALTER TABLE tenancies ADD COLUMN IF NOT EXISTS deposit_return jsonb`,
      `ALTER TABLE landlords ADD COLUMN IF NOT EXISTS prs_registration_number text`,
      `ALTER TABLE tenant_applications ADD COLUMN IF NOT EXISTS holding_deposit_amount numeric(10, 2)`,
      `ALTER TABLE tenant_applications ADD COLUMN IF NOT EXISTS holding_deposit_paid_at date`,
      `ALTER TABLE tenant_applications ADD COLUMN IF NOT EXISTS holding_deposit_outcome text`,
      `ALTER TABLE tenant_applications ADD COLUMN IF NOT EXISTS holding_deposit_outcome_at date`,
      `ALTER TABLE tenant_applications ADD COLUMN IF NOT EXISTS holding_deposit_note text`,
      `CREATE TABLE IF NOT EXISTS tenancy_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  tenancy_id uuid NOT NULL REFERENCES tenancies(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'sent',
  terms jsonb NOT NULL,
  terms_hash text NOT NULL,
  document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_tenancy_agreements_tenancy ON tenancy_agreements(tenancy_id)`,
      `CREATE TABLE IF NOT EXISTS agreement_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  agreement_id uuid NOT NULL REFERENCES tenancy_agreements(id) ON DELETE CASCADE,
  role text NOT NULL,
  full_name text NOT NULL,
  email text,
  token_hash text NOT NULL,
  signed_name text,
  signed_at timestamptz,
  signed_ip text,
  signed_user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS agreement_signatures_token ON agreement_signatures(token_hash)`,
      `CREATE INDEX IF NOT EXISTS idx_agreement_signatures_agreement ON agreement_signatures(agreement_id)`,
    ],
  },
  {
    // drizzle/0017_money_tools.sql
    name: "money_tools",
    probe: `SELECT (${col("landlords", "nrl_status")} AND ${col("tenancies", "arrears_reminders")}) AS ok`,
    statements: [
      `ALTER TABLE landlords ADD COLUMN IF NOT EXISTS service_level text`,
      `ALTER TABLE landlords ADD COLUMN IF NOT EXISTS fee_percent numeric(5, 2)`,
      `ALTER TABLE landlords ADD COLUMN IF NOT EXISTS letting_fee numeric(10, 2)`,
      `ALTER TABLE landlords ADD COLUMN IF NOT EXISTS nrl_status text`,
      `ALTER TABLE landlords ADD COLUMN IF NOT EXISTS nrl_approval_ref text`,
      `ALTER TABLE tenancies ADD COLUMN IF NOT EXISTS payment_plan jsonb`,
      `ALTER TABLE tenancies ADD COLUMN IF NOT EXISTS arrears_reminders jsonb`,
    ],
  },
  {
    // drizzle/0018_operations.sql
    name: "operations",
    probe: `SELECT (to_regclass('public.activity_log') IS NOT NULL AND to_regclass('public.property_keys') IS NOT NULL AND ${col("viewings", "reminder_sent_at")} AND ${col("tickets", "hazard")} AND ${col("tenancies", "utility_notices")}) AS ok`,
    statements: [
      `CREATE TABLE IF NOT EXISTS activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid,
  entity_type text NOT NULL,
  entity_id uuid,
  property_id uuid,
  tenancy_id uuid,
  actor_id text,
  actor_name text,
  action text NOT NULL,
  summary text NOT NULL,
  meta jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_activity_log_property ON activity_log(property_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_activity_log_tenancy ON activity_log(tenancy_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_activity_log_entity ON activity_log(entity_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS property_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  label text NOT NULL,
  key_count integer NOT NULL DEFAULT 1,
  holder_type text NOT NULL DEFAULT 'office',
  holder_name text,
  out_since date,
  due_back date,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_property_keys_property ON property_keys(property_id)`,
      `ALTER TABLE viewings ADD COLUMN IF NOT EXISTS attendee_name text`,
      `ALTER TABLE viewings ADD COLUMN IF NOT EXISTS attendee_email text`,
      `ALTER TABLE viewings ADD COLUMN IF NOT EXISTS attendee_phone text`,
      `ALTER TABLE viewings ADD COLUMN IF NOT EXISTS confirmed_at timestamptz`,
      `ALTER TABLE viewings ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz`,
      `ALTER TABLE viewings ADD COLUMN IF NOT EXISTS feedback text`,
      `ALTER TABLE viewings ADD COLUMN IF NOT EXISTS feedback_sent_at timestamptz`,
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS hazard jsonb`,
      `ALTER TABLE tenancies ADD COLUMN IF NOT EXISTS utility_notices jsonb`,
    ],
  },
  {
    // drizzle/0019_landlord_register.sql
    name: "landlord_register",
    probe: `SELECT (${col("properties", "prs_property_number")} AND ${col("landlords", "prs_renewal_date")}) AS ok`,
    statements: [
      `ALTER TABLE properties ADD COLUMN IF NOT EXISTS prs_property_number text`,
      `ALTER TABLE properties ADD COLUMN IF NOT EXISTS prs_registered_at date`,
      `ALTER TABLE properties ADD COLUMN IF NOT EXISTS prs_region text`,
      `ALTER TABLE landlords ADD COLUMN IF NOT EXISTS prs_renewal_date date`,
    ],
  },
  {
    // drizzle/0020_renter_documents.sql
    name: "renter_documents",
    probe: `SELECT (to_regclass('public.renter_documents') IS NOT NULL AND to_regclass('public.private_files') IS NOT NULL AND ${col("renters", "rtr_share_code")}) AS ok`,
    statements: [
      `ALTER TABLE renters ADD COLUMN IF NOT EXISTS rtr_share_code text`,
      `CREATE TABLE IF NOT EXISTS private_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  content_type text NOT NULL,
  size_bytes integer NOT NULL,
  data_base64 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE TABLE IF NOT EXISTS renter_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  renter_id uuid NOT NULL REFERENCES renters(id) ON DELETE CASCADE,
  kind text NOT NULL,
  label text,
  storage_key text NOT NULL,
  filename text NOT NULL,
  content_type text NOT NULL,
  size_bytes integer NOT NULL,
  sha256 text NOT NULL,
  uploaded_by text,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_renter_documents_renter ON renter_documents(renter_id)`,
    ],
  },
  {
    // drizzle/0021_signing_audit.sql
    name: "signing_audit",
    probe: `SELECT (to_regclass('public.agreement_events') IS NOT NULL AND ${col("agreement_signatures", "verified_by")} AND ${col("tenancy_agreements", "signed_pdf_sha256")}) AS ok`,
    statements: [
      `ALTER TABLE agreement_signatures ADD COLUMN IF NOT EXISTS otp_hash text`,
      `ALTER TABLE agreement_signatures ADD COLUMN IF NOT EXISTS otp_expires_at timestamptz`,
      `ALTER TABLE agreement_signatures ADD COLUMN IF NOT EXISTS otp_attempts integer NOT NULL DEFAULT 0`,
      `ALTER TABLE agreement_signatures ADD COLUMN IF NOT EXISTS otp_sent_at timestamptz`,
      `ALTER TABLE agreement_signatures ADD COLUMN IF NOT EXISTS verified_by text`,
      `ALTER TABLE tenancy_agreements ADD COLUMN IF NOT EXISTS signed_pdf_key text`,
      `ALTER TABLE tenancy_agreements ADD COLUMN IF NOT EXISTS signed_pdf_sha256 text`,
      `CREATE TABLE IF NOT EXISTS agreement_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  agreement_id uuid NOT NULL REFERENCES tenancy_agreements(id) ON DELETE CASCADE,
  signature_id uuid REFERENCES agreement_signatures(id) ON DELETE SET NULL,
  event text NOT NULL,
  ip text,
  user_agent text,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_agreement_events_agreement ON agreement_events(agreement_id, created_at)`,
    ],
  },
  {
    // drizzle/0022_email_threads.sql
    name: "email_threads",
    probe: `SELECT (to_regclass('public.email_reply_tokens') IS NOT NULL AND to_regclass('public.email_messages') IS NOT NULL AND to_regclass('public.email_messages_provider') IS NOT NULL) AS ok`,
    statements: [
      `CREATE TABLE IF NOT EXISTS email_reply_tokens (
  token text PRIMARY KEY,
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  work_order_id uuid REFERENCES work_orders(id) ON DELETE CASCADE,
  party_type text NOT NULL,
  party_id uuid,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_email_reply_tokens_ticket ON email_reply_tokens(ticket_id)`,
      `CREATE TABLE IF NOT EXISTS email_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid REFERENCES branches(id),
  direction text NOT NULL,
  status text NOT NULL,
  party_type text,
  party_id uuid,
  from_email text,
  to_email text NOT NULL,
  subject text NOT NULL,
  body_text text,
  property_id uuid REFERENCES properties(id) ON DELETE SET NULL,
  ticket_id uuid REFERENCES tickets(id) ON DELETE SET NULL,
  work_order_id uuid REFERENCES work_orders(id) ON DELETE SET NULL,
  provider_id text,
  error text,
  meta jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_email_messages_property ON email_messages(property_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_email_messages_ticket ON email_messages(ticket_id, created_at)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS email_messages_provider ON email_messages(agency_id, direction, provider_id)`,
    ],
  },
  {
    // drizzle/0023_maintenance_schedules.sql
    name: "maintenance_schedules",
    probe: `SELECT (to_regclass('public.maintenance_schedules') IS NOT NULL AND ${col("contractors", "accreditations")}) AS ok`,
    statements: [
      `ALTER TABLE contractors ADD COLUMN IF NOT EXISTS accreditations jsonb NOT NULL DEFAULT '{}'`,
      `CREATE TABLE IF NOT EXISTS maintenance_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'job',
  title text NOT NULL,
  category text,
  every_months integer NOT NULL DEFAULT 12,
  compliance_type text,
  next_due date,
  lead_days integer NOT NULL DEFAULT 14,
  contractor_id uuid REFERENCES contractors(id) ON DELETE SET NULL,
  assignee_staff_id text,
  notes text,
  active boolean NOT NULL DEFAULT true,
  last_cycle_due date,
  last_created_at timestamptz,
  last_ticket_id uuid,
  last_inspection_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_maintenance_schedules_property ON maintenance_schedules(property_id)`,
    ],
  },
  {
    // drizzle/0024_applicants_viewing_slots.sql
    name: "applicants_viewing_slots",
    probe: `SELECT (to_regclass('public.viewing_slots') IS NOT NULL AND ${col("enquiries", "criteria")}) AS ok`,
    statements: [
      `ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS criteria jsonb`,
      `CREATE TABLE IF NOT EXISTS viewing_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  capacity integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
)`,
      `CREATE INDEX IF NOT EXISTS idx_viewing_slots_property ON viewing_slots(property_id, starts_at)`,
    ],
  },
  {
    // drizzle/0025_refurb_projects.sql
    name: "refurb_projects",
    probe: `SELECT (to_regclass('public.refurb_projects') IS NOT NULL AND ${col("tickets", "refurb_project_id")}) AS ok`,
    statements: [
      `CREATE TABLE IF NOT EXISTS refurb_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  branch_id uuid NOT NULL REFERENCES branches(id),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  title text NOT NULL,
  scope text,
  budget numeric(12, 2),
  status text NOT NULL DEFAULT 'planning',
  pay_from_fund boolean NOT NULL DEFAULT false,
  target_date date,
  landlord_decision jsonb,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
)`,
      `CREATE INDEX IF NOT EXISTS idx_refurb_projects_property ON refurb_projects(property_id)`,
      `ALTER TABLE tickets ADD COLUMN IF NOT EXISTS refurb_project_id uuid`,
      `CREATE INDEX IF NOT EXISTS idx_tickets_refurb ON tickets(refurb_project_id)`,
    ],
  },
  {
    // drizzle/0026_website_editor.sql
    name: "website_editor",
    probe: `SELECT (to_regclass('public.website_versions') IS NOT NULL AND ${col("agencies", "website_editor_enabled")} AND ${col("tenant_applications", "custom_answers")}) AS ok`,
    statements: [
      `ALTER TABLE agencies ADD COLUMN IF NOT EXISTS website_editor_enabled boolean NOT NULL DEFAULT false`,
      `CREATE TABLE IF NOT EXISTS website_content (
  agency_id text PRIMARY KEY REFERENCES agencies(slug),
  draft jsonb,
  published jsonb,
  published_at timestamptz,
  published_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
)`,
      `CREATE TABLE IF NOT EXISTS website_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL REFERENCES agencies(slug),
  content jsonb NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by text
)`,
      `CREATE INDEX IF NOT EXISTS idx_website_versions_agency ON website_versions(agency_id, published_at)`,
      `ALTER TABLE tenant_applications ADD COLUMN IF NOT EXISTS custom_answers jsonb NOT NULL DEFAULT '[]'::jsonb`,
    ],
  },
  {
    // drizzle/0027_security_hardening.sql
    name: "security_hardening",
    probe: `SELECT (to_regclass('public.rate_limits') IS NOT NULL AND (to_regclass('public.staff_invites') IS NULL OR ${col("staff_invites", "token")})) AS ok`,
    statements: [
      `ALTER TABLE IF EXISTS staff_invites ADD COLUMN IF NOT EXISTS token text`,
      `ALTER TABLE IF EXISTS staff_invites ADD COLUMN IF NOT EXISTS expires_at timestamptz`,
      `CREATE UNIQUE INDEX IF NOT EXISTS staff_invites_token ON staff_invites(token)`,
      `DELETE FROM staff_invites WHERE token IS NULL`,
      `CREATE TABLE IF NOT EXISTS rate_limits (
  key text PRIMARY KEY,
  hits integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now()
)`,
    ],
  },
  {
    // drizzle/0028_data_protection.sql
    name: "data_protection",
    probe: `SELECT ${col("complaints", "category")} AS ok`,
    statements: [`ALTER TABLE complaints ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general'`],
  },
  {
    // drizzle/0029_staff_access.sql
    name: "staff_access",
    probe: `SELECT (${col("staff_profiles", "access")} AND (to_regclass('public.staff_invites') IS NULL OR ${col("staff_invites", "access")})) AS ok`,
    statements: [
      `ALTER TABLE staff_profiles ADD COLUMN IF NOT EXISTS access jsonb NOT NULL DEFAULT '{}'::jsonb`,
      `ALTER TABLE IF EXISTS staff_invites ADD COLUMN IF NOT EXISTS access jsonb NOT NULL DEFAULT '{}'::jsonb`,
    ],
  },
];

const pendingByUrl = new Map<string, Promise<void>>();

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function applyFeatureMigrations(url: string): Promise<void> {
  const sql = neon(url);
  // Probe every group at once: one round trip of wait instead of one per group.
  const applied = await Promise.all(
    FEATURE_MIGRATIONS.map(async (group) => {
      try {
        const rows = (await sql(group.probe)) as { ok: boolean }[];
        return rows[0]?.ok === true;
      } catch {
        return false; // Fall through and run the statements.
      }
    })
  );
  for (const [i, group] of FEATURE_MIGRATIONS.entries()) {
    if (applied[i]) continue;
    for (const statement of group.statements) {
      try {
        await sql(statement);
      } catch (err) {
        const msg = messageOf(err);
        if (/already exists|duplicate/i.test(msg)) continue;
        throw new Error(`${group.name} schema: ${msg}`);
      }
    }
  }
}

export async function ensureFeatureSchemaForUrl(url: string): Promise<void> {
  let pending = pendingByUrl.get(url);
  if (!pending) {
    pending = applyFeatureMigrations(url).catch((err) => {
      pendingByUrl.delete(url);
      throw err;
    });
    pendingByUrl.set(url, pending);
  }
  await pending;
}

export async function ensureFeatureSchema(forAgency?: Agency): Promise<void> {
  const agency = forAgency ?? getAgencyOrNull();
  const url = agency
    ? agency.runtime.databaseUrl ||
      (ISOLATED_AGENCY_SLUGS.has(agency.slug) ? undefined : process.env.DATABASE_URL)
    : process.env.DATABASE_URL;
  if (!url) return;
  await ensureFeatureSchemaForUrl(url);
}
