import {
  pgTable,
  uuid,
  text,
  timestamp,
  numeric,
  integer,
  boolean,
  jsonb,
  date,
  uniqueIndex,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";


export const agencies = pgTable("agencies", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  platformHost: text("platform_host").notNull(),
  publicSiteUrl: text("public_site_url"),
  websiteEnabled: boolean("website_enabled").notNull().default(true),
  /** Paid add-on: staff can edit the public website from the Website area. Switched on by Let Flow in the database. */
  websiteEditorEnabled: boolean("website_editor_enabled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    name: text("name").notNull(),
    rightmoveBranchId: text("rightmove_branch_id"),
    otmBranchId: text("otm_branch_id"),
    rightmoveSyncEnabled: boolean("rightmove_sync_enabled").notNull().default(false),
    otmSyncEnabled: boolean("otm_sync_enabled").notNull().default(false),
    address: text("address").notNull(),
    phone: text("phone").notNull(),
    settings: jsonb("settings").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_branches_agency").on(table.agencyId)]
);

export const staffProfiles = pgTable(
  "staff_profiles",
  {
    /** Neon Auth user id — same Google account can hold a row per agency. */
    id: text("id").notNull(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    role: text("role").notNull().default("staff"),
    /** Locked areas for this person, e.g. { finance: false }. See lib/staff-access.ts (drizzle/0029). */
    access: jsonb("access").notNull().default({}),
    /** Email and in-app notification choices, see lib/notifications/preferences.ts */
    notificationPrefs: jsonb("notification_prefs").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.agencyId, table.id] }),
    uniqueIndex("staff_profiles_agency_email").on(table.agencyId, table.email),
  ]
);

/** Pending staff access until the person signs in on this agency's host. */
export const staffInvites = pgTable(
  "staff_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    role: text("role").notNull().default("staff"),
    /** Access the person gets when they accept (drizzle/0029). */
    access: jsonb("access").notNull().default({}),
    /** One-time link token emailed to the invitee (drizzle/0027). */
    token: text("token"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("staff_invites_agency_email").on(table.agencyId, table.email)]
);

export const landlords = pgTable(
  "landlords",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    bankDetails: jsonb("bank_details"),
    notes: text("notes"),
    /** Private Rented Sector Database registration number (Renters' Rights Act). */
    prsRegistrationNumber: text("prs_registration_number"),
    /** Shared renewal date for this landlord's register fees (1 year after first property). */
    prsRenewalDate: date("prs_renewal_date"),
    /** let_only | rent_collection | fully_managed (null = fully managed) */
    serviceLevel: text("service_level"),
    /** Management fee % for this landlord; null uses the agency default. */
    feePercent: numeric("fee_percent", { precision: 5, scale: 2 }),
    /** One-off fee charged to the landlord when a new tenancy starts. */
    lettingFee: numeric("letting_fee", { precision: 10, scale: 2 }),
    /** Non-resident landlord scheme: null/"uk", "approved" (HMRC lets gross rent go), "withhold". */
    nrlStatus: text("nrl_status"),
    nrlApprovalRef: text("nrl_approval_ref"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_landlords_branch").on(table.branchId)]
);

export const properties = pgTable(
  "properties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    landlordId: uuid("landlord_id").references(() => landlords.id, { onDelete: "set null" }),
    isVacant: boolean("is_vacant").notNull().default(true),
    boilerModel: text("boiler_model"),
    boilerInstallDate: date("boiler_install_date"),
    metadata: jsonb("metadata").notNull().default({}),
    agentRef: text("agent_ref").notNull(),
    slug: text("slug").notNull(),
    displayAddress: text("display_address").notNull(),
    houseNameNumber: text("house_name_number").notNull().default(""),
    street: text("street").notNull(),
    town: text("town").notNull(),
    postcode: text("postcode").notNull(),
    pricePcm: numeric("price_pcm", { precision: 10, scale: 2 }).notNull(),
    deposit: numeric("deposit", { precision: 10, scale: 2 }).notNull(),
    holdingDeposit: numeric("holding_deposit", { precision: 10, scale: 2 }),
    availableFrom: date("available_from").notNull(),
    bedrooms: integer("bedrooms").notNull(),
    bathrooms: integer("bathrooms").notNull().default(1),
    propertyType: text("property_type").notNull(),
    furnished: text("furnished").notNull().default("unfurnished"),
    status: text("status").notNull().default("draft"),
    description: text("description").notNull(),
    summary: text("summary"),
    features: jsonb("features").notNull().default([]),
    permittedPayments: jsonb("permitted_payments").default([]),
    epcRating: text("epc_rating"),
    virtualTourUrl: text("virtual_tour_url"),
    floorplanUrl: text("floorplan_url"),
    epcUrl: text("epc_url"),
    /** Landlord register property number (P-XXXX-XXXX). */
    prsPropertyNumber: text("prs_property_number"),
    prsRegisteredAt: date("prs_registered_at"),
    /** Register rollout region; null means work it out from the postcode. */
    prsRegion: text("prs_region"),
    portalSync: jsonb("portal_sync").notNull().default({}),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("properties_agency_slug").on(table.agencyId, table.slug),
    uniqueIndex("properties_agency_branch_agent_ref").on(
      table.agencyId,
      table.branchId,
      table.agentRef
    ),
    index("idx_properties_agency_status").on(table.agencyId, table.status),
    index("idx_properties_postcode").on(table.postcode),
  ]
);

export const propertyImages = pgTable(
  "property_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    altText: text("alt_text"),
    sortOrder: integer("sort_order").notNull().default(0),
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_property_images_property").on(table.propertyId)]
);

export const siteContent = pgTable(
  "site_content",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    key: text("key").notNull(),
    title: text("title"),
    body: text("body").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("site_content_agency_key").on(table.agencyId, table.key)]
);

export const enquiries = pgTable("enquiries", {
  id: uuid("id").primaryKey().defaultRandom(),
  agencyId: text("agency_id").notNull().references(() => agencies.slug),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  message: text("message").notNull(),
  source: text("source").notNull().default("website"),
  status: text("status").notNull().default("new"),
  pipelineStage: text("pipeline_stage").notNull().default("new"),
  /** What they're looking for and whether they want new-home emails (lib/lettings/applicant-matching). */
  criteria: jsonb("criteria"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tenantApplications = pgTable("tenant_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  agencyId: text("agency_id").notNull().references(() => agencies.slug),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
  status: text("status").notNull().default("submitted"),
  referencingStatus: text("referencing_status").notNull().default("pending"),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  employmentStatus: text("employment_status").notNull(),
  annualIncome: numeric("annual_income", { precision: 12, scale: 2 }),
  currentAddress: text("current_address").notNull(),
  moveInDate: date("move_in_date"),
  occupants: integer("occupants").notNull().default(1),
  pets: boolean("pets").notNull().default(false),
  petsDetails: text("pets_details"),
  referenceData: jsonb("reference_data").notNull().default({}),
  additionalInfo: text("additional_info"),
  holdingDepositAmount: numeric("holding_deposit_amount", { precision: 10, scale: 2 }),
  holdingDepositPaidAt: date("holding_deposit_paid_at"),
  /** applied | refunded | retained */
  holdingDepositOutcome: text("holding_deposit_outcome"),
  holdingDepositOutcomeAt: date("holding_deposit_outcome_at"),
  holdingDepositNote: text("holding_deposit_note"),
  /** Answers to the agency's own application questions: [{ id, label, answer }] */
  customAnswers: jsonb("custom_answers").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const complaints = pgTable("complaints", {
  id: uuid("id").primaryKey().defaultRandom(),
  agencyId: text("agency_id").notNull().references(() => agencies.slug),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
  tenantName: text("tenant_name").notNull(),
  tenantEmail: text("tenant_email").notNull(),
  subject: text("subject").notNull(),
  description: text("description").notNull(),
  status: text("status").notNull().default("open"),
  priority: text("priority").notNull().default("medium"),
  source: text("source").notNull().default("website"),
  /** "general" or "data_protection" (Data (Use and Access) Act: acknowledge within 30 days). */
  category: text("category").notNull().default("general"),
  slaDueAt: timestamp("sla_due_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const portalSyncLogs = pgTable(
  "portal_sync_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    portal: text("portal").notNull(),
    action: text("action").notNull(),
    status: text("status").notNull(),
    requestPayload: jsonb("request_payload"),
    responsePayload: jsonb("response_payload"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_portal_sync_logs_property").on(table.propertyId)]
);

export const portalSyncJobs = pgTable(
  "portal_sync_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    portal: text("portal").notNull(),
    action: text("action").notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_portal_sync_jobs_pending").on(table.status, table.scheduledAt)]
);

export const cookieConsents = pgTable("cookie_consents", {
  id: uuid("id").primaryKey().defaultRandom(),
  agencyId: text("agency_id").notNull().references(() => agencies.slug),
  consentId: text("consent_id").notNull(),
  preferences: jsonb("preferences").notNull(),
  bannerVersion: text("banner_version").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const renters = pgTable(
  "renters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    landlordId: uuid("landlord_id").references(() => landlords.id, { onDelete: "set null" }),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    employmentInfo: jsonb("employment_info"),
    notes: text("notes"),
    /** Right to Rent: date checked, method, and expiry for time-limited permission (null = no follow-up). */
    rtrCheckedAt: date("rtr_checked_at"),
    rtrMethod: text("rtr_method"),
    rtrExpiresAt: date("rtr_expires_at"),
    /** Home Office share code used for an online check (e.g. W12 345 678). */
    rtrShareCode: text("rtr_share_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_renters_branch").on(table.branchId)]
);

export const tenancies = pgTable(
  "tenancies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    primaryRenterId: uuid("primary_renter_id")
      .notNull()
      .references(() => renters.id, { onDelete: "restrict" }),
    rentAmount: numeric("rent_amount", { precision: 12, scale: 2 }).notNull(),
    rentFrequency: text("rent_frequency").notNull().default("monthly"),
    depositAmount: numeric("deposit_amount", { precision: 12, scale: 2 }),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    status: text("status").notNull().default("active"),
    depositScheme: text("deposit_scheme"),
    depositProtectedAt: date("deposit_protected_at"),
    depositProtectionRef: text("deposit_protection_ref"),
    rentReviewDate: date("rent_review_date"),
    /** End of tenancy deposit split, deductions and any dispute. See lib/tenancy/deposit-return.ts */
    depositReturn: jsonb("deposit_return"),
    /** Agreed arrears repayment plan. See lib/finance/arrears.ts */
    paymentPlan: jsonb("payment_plan"),
    /** Which automatic arrears reminders have gone out for the current arrears. */
    arrearsReminders: jsonb("arrears_reminders"),
    utilityNotices: jsonb("utility_notices"),
    metadata: jsonb("metadata").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_tenancies_branch").on(table.branchId),
    index("idx_tenancies_property").on(table.propertyId),
    index("idx_tenancies_status").on(table.status),
  ]
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    tenancyId: uuid("tenancy_id").references(() => tenancies.id, { onDelete: "cascade" }),
    propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
    landlordId: uuid("landlord_id").references(() => landlords.id, { onDelete: "set null" }),
    workOrderId: uuid("work_order_id"),
    type: text("type").notNull(),
    dueDate: date("due_date").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    status: text("status").notNull().default("due"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_invoices_branch_due").on(table.branchId, table.dueDate),
    index("idx_invoices_tenancy").on(table.tenancyId),
    index("idx_invoices_property").on(table.propertyId),
    index("idx_invoices_landlord").on(table.landlordId),
    uniqueIndex("invoices_work_order")
      .on(table.workOrderId)
      .where(sql`${table.workOrderId} is not null`),
  ]
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    tenancyId: uuid("tenancy_id").references(() => tenancies.id, { onDelete: "set null" }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }).notNull().defaultNow(),
    method: text("method").notNull().default("bank_transfer"),
    externalRef: text("external_ref"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_payments_branch").on(table.branchId),
    uniqueIndex("payments_branch_external_ref").on(table.branchId, table.externalRef),
  ]
);

export const contractors = pgTable(
  "contractors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    trade: text("trade"),
    notes: text("notes"),
    /** Insurance and trade registrations with expiry dates (see lib/maintenance/contractor-checks.ts). */
    accreditations: jsonb("accreditations").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_contractors_branch").on(table.branchId)]
);

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    tenancyId: uuid("tenancy_id").references(() => tenancies.id, { onDelete: "set null" }),
    reportedByType: text("reported_by_type").notNull(),
    reportedById: uuid("reported_by_id"),
    source: text("source").notNull().default("staff"),
    category: text("category"),
    priority: text("priority"),
    status: text("status").notNull().default("new"),
    summary: text("summary").notNull(),
    description: text("description"),
    locationArea: text("location_area"),
    isEmergency: boolean("is_emergency").notNull().default(false),
    hazard: jsonb("hazard"),
    /** Set when the repair is part of a refurb project. */
    refurbProjectId: uuid("refurb_project_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_tickets_branch_status").on(table.branchId, table.status),
    index("idx_tickets_property").on(table.propertyId),
    index("idx_tickets_refurb").on(table.refurbProjectId),
  ]
);

export const ticketMessages = pgTable(
  "ticket_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    senderType: text("sender_type").notNull(),
    senderId: uuid("sender_id"),
    channel: text("channel").notNull().default("portal"),
    body: text("body").notNull(),
    rawPayload: jsonb("raw_payload"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_ticket_messages_ticket").on(table.ticketId)]
);

export const workOrders = pgTable(
  "work_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    contractorId: uuid("contractor_id").references(() => contractors.id, { onDelete: "set null" }),
    /** Staff member responsible for the job (staff_profiles.id). */
    assigneeStaffId: text("assignee_staff_id"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    status: text("status").notNull().default("draft"),
    costEstimate: numeric("cost_estimate", { precision: 12, scale: 2 }),
    /** What the contractor is paid. */
    finalCost: numeric("final_cost", { precision: 12, scale: 2 }),
    /** What the landlord is charged; null means charge the contractor cost. */
    clientCharge: numeric("client_charge", { precision: 12, scale: 2 }),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_work_orders_ticket").on(table.ticketId),
    index("idx_work_orders_assignee").on(table.assigneeStaffId),
  ]
);

export const renterProfiles = pgTable(
  "renter_profiles",
  {
    id: text("id").notNull(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    renterId: uuid("renter_id")
      .notNull()
      .references(() => renters.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.agencyId, table.id] }),
    uniqueIndex("renter_profiles_renter").on(table.renterId),
    index("idx_renter_profiles_branch").on(table.branchId),
  ]
);

export const renterInvites = pgTable(
  "renter_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    renterId: uuid("renter_id")
      .notNull()
      .references(() => renters.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_renter_invites_token").on(table.token)]
);

/** Phase A: tenancy ledger — charges positive, payments negative */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    tenancyId: uuid("tenancy_id")
      .notNull()
      .references(() => tenancies.id, { onDelete: "cascade" }),
    propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
    landlordId: uuid("landlord_id").references(() => landlords.id, { onDelete: "set null" }),
    entryType: text("entry_type").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    memo: text("memo"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_ledger_entries_tenancy").on(table.tenancyId),
    index("idx_ledger_entries_branch").on(table.branchId),
  ]
);

export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_payment_allocations_payment").on(table.paymentId),
    index("idx_payment_allocations_invoice").on(table.invoiceId),
  ]
);

export const paymentExceptions = pgTable(
  "payment_exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    tenancyId: uuid("tenancy_id").references(() => tenancies.id, { onDelete: "set null" }),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    status: text("status").notNull().default("open"),
    note: text("note"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_payment_exceptions_branch_status").on(table.branchId, table.status),
  ]
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    title: text("title").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }),
    status: text("status").notNull().default("open"),
    relatedType: text("related_type"),
    relatedId: uuid("related_id"),
    assigneeStaffId: text("assignee_staff_id"),
    notes: text("notes"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_tasks_branch_status").on(table.branchId, table.status),
    index("idx_tasks_assignee").on(table.assigneeStaffId),
  ]
);

/** In-app notifications for staff (the bell), also the source of instant emails. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    staffId: text("staff_id").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    /** Stops the same event notifying the same person twice. */
    dedupeKey: text("dedupe_key"),
    readAt: timestamp("read_at", { withTimezone: true }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_notifications_staff").on(table.agencyId, table.staffId, table.createdAt),
    uniqueIndex("notifications_dedupe").on(table.agencyId, table.staffId, table.dedupeKey),
  ]
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    kind: text("kind").notNull(),
    url: text("url").notNull(),
    filename: text("filename"),
    servedAt: timestamp("served_at", { withTimezone: true }),
    servedTo: text("served_to"),
    servedChannel: text("served_channel"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_documents_entity").on(table.entityType, table.entityId),
    index("idx_documents_branch").on(table.branchId),
  ]
);

export const complianceItems = pgTable(
  "compliance_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    tenancyId: uuid("tenancy_id").references(() => tenancies.id, { onDelete: "set null" }),
    type: text("type").notNull(),
    status: text("status").notNull().default("missing"),
    issuedAt: date("issued_at"),
    expiresAt: date("expires_at"),
    reference: text("reference"),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_compliance_property").on(table.propertyId),
    index("idx_compliance_branch_status").on(table.branchId, table.status),
  ]
);

/** Phase C: landlord client money ledger — credits positive (due to landlord), debits negative */
export const landlordLedgerEntries = pgTable(
  "landlord_ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    landlordId: uuid("landlord_id")
      .notNull()
      .references(() => landlords.id, { onDelete: "cascade" }),
    propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
    tenancyId: uuid("tenancy_id").references(() => tenancies.id, { onDelete: "set null" }),
    entryType: text("entry_type").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    workOrderId: uuid("work_order_id"),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    statementId: uuid("statement_id"),
    memo: text("memo"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_landlord_ledger_landlord").on(table.landlordId),
    index("idx_landlord_ledger_branch").on(table.branchId),
  ]
);

export const landlordStatements = pgTable(
  "landlord_statements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    landlordId: uuid("landlord_id")
      .notNull()
      .references(() => landlords.id, { onDelete: "cascade" }),
    /** Set on an individual property statement; null on the overall client statement. */
    propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
    /** Overall statement this property statement was generated alongside. */
    parentStatementId: uuid("parent_statement_id"),
    periodFrom: date("period_from").notNull(),
    periodTo: date("period_to").notNull(),
    totals: jsonb("totals").notNull().default({}),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    status: text("status").notNull().default("draft"),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_landlord_statements_landlord").on(table.landlordId),
    index("idx_landlord_statements_parent").on(table.parentStatementId),
  ]
);

export const landlordPayouts = pgTable(
  "landlord_payouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    landlordId: uuid("landlord_id")
      .notNull()
      .references(() => landlords.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }).notNull().defaultNow(),
    method: text("method").notNull().default("bank_transfer"),
    externalRef: text("external_ref"),
    statementIds: jsonb("statement_ids").notNull().default([]),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_landlord_payouts_landlord").on(table.landlordId)]
);

export const viewings = pgTable(
  "viewings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    enquiryId: uuid("enquiry_id").references(() => enquiries.id, { onDelete: "set null" }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    outcome: text("outcome"),
    notes: text("notes"),
    attendeeName: text("attendee_name"),
    attendeeEmail: text("attendee_email"),
    attendeePhone: text("attendee_phone"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    feedback: text("feedback"),
    feedbackSentAt: timestamp("feedback_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_viewings_property").on(table.propertyId)]
);

export const propertyKeys = pgTable(
  "property_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    keyCount: integer("key_count").notNull().default(1),
    holderType: text("holder_type").notNull().default("office"),
    holderName: text("holder_name"),
    outSince: date("out_since"),
    dueBack: date("due_back"),
    notes: text("notes"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_property_keys_property").on(table.propertyId)]
);

/** Who did what, kept even if the property or tenancy is later deleted. */
export const activityLog = pgTable(
  "activity_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id"),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    propertyId: uuid("property_id"),
    tenancyId: uuid("tenancy_id"),
    actorId: text("actor_id"),
    actorName: text("actor_name"),
    action: text("action").notNull(),
    summary: text("summary").notNull(),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_activity_log_property").on(table.propertyId, table.createdAt),
    index("idx_activity_log_tenancy").on(table.tenancyId, table.createdAt),
    index("idx_activity_log_entity").on(table.entityId, table.createdAt),
  ]
);

export const landlordProfiles = pgTable(
  "landlord_profiles",
  {
    id: text("id").notNull(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    landlordId: uuid("landlord_id")
      .notNull()
      .references(() => landlords.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.agencyId, table.id] }),
    uniqueIndex("landlord_profiles_landlord").on(table.landlordId),
    index("idx_landlord_profiles_branch").on(table.branchId),
  ]
);

export const landlordInvites = pgTable(
  "landlord_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    landlordId: uuid("landlord_id")
      .notNull()
      .references(() => landlords.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_landlord_invites_token").on(table.token)]
);

export const inspections = pgTable(
  "inspections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    tenancyId: uuid("tenancy_id").references(() => tenancies.id, { onDelete: "set null" }),
    type: text("type").notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    notes: text("notes"),
    summary: text("summary"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_inspections_property").on(table.propertyId)]
);

export const notices = pgTable(
  "notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    tenancyId: uuid("tenancy_id")
      .notNull()
      .references(() => tenancies.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    servedAt: timestamp("served_at", { withTimezone: true }),
    effectiveAt: date("effective_at"),
    grounds: text("grounds"),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_notices_tenancy").on(table.tenancyId)]
);

export const petRequests = pgTable(
  "pet_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    tenancyId: uuid("tenancy_id")
      .notNull()
      .references(() => tenancies.id, { onDelete: "cascade" }),
    renterId: uuid("renter_id").references(() => renters.id, { onDelete: "set null" }),
    petDescription: text("pet_description").notNull(),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("open"),
    decisionAt: timestamp("decision_at", { withTimezone: true }),
    decisionNotes: text("decision_notes"),
    infoRequestedAt: timestamp("info_requested_at", { withTimezone: true }),
    superiorRequestedAt: timestamp("superior_requested_at", { withTimezone: true }),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_pet_requests_tenancy").on(table.tenancyId),
    index("idx_pet_requests_branch_status").on(table.branchId, table.status),
  ]
);

/** Statement import connections (CSV) and historical bank links */
export const bankConnections = pgTable(
  "bank_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    provider: text("provider").notNull().default("csv"),
    status: text("status").notNull().default("pending"),
    providerUserId: text("provider_user_id"),
    accountId: text("account_id"),
    accountName: text("account_name"),
    accountNumberMask: text("account_number_mask"),
    sortCodeMask: text("sort_code_mask"),
    consentExpiresAt: timestamp("consent_expires_at", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    accessTokenEnc: text("access_token_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_bank_connections_branch").on(table.branchId),
    index("idx_bank_connections_branch_status").on(table.branchId, table.status),
  ]
);

export const bankTransactions = pgTable(
  "bank_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => bankConnections.id, { onDelete: "cascade" }),
    providerTxnId: text("provider_txn_id").notNull(),
    bookedAt: timestamp("booked_at", { withTimezone: true }).notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("GBP"),
    description: text("description"),
    counterparty: text("counterparty"),
    matchStatus: text("match_status").notNull().default("pending"),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    tenancyId: uuid("tenancy_id").references(() => tenancies.id, { onDelete: "set null" }),
    exceptionId: uuid("exception_id").references(() => paymentExceptions.id, {
      onDelete: "set null",
    }),
    /** Outgoing lines: the landlord payout or contractor job this money paid. */
    landlordPayoutId: uuid("landlord_payout_id").references(() => landlordPayouts.id, {
      onDelete: "set null",
    }),
    workOrderId: uuid("work_order_id").references(() => workOrders.id, { onDelete: "set null" }),
    raw: jsonb("raw").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("bank_transactions_branch_provider_txn").on(
      table.branchId,
      table.providerTxnId
    ),
    index("idx_bank_transactions_connection").on(table.connectionId),
    index("idx_bank_transactions_match_status").on(table.branchId, table.matchStatus),
  ]
);

/** Joint tenants (role "tenant", renter_id) and guarantors (role "guarantor", name/email). */
export const tenancyParties = pgTable(
  "tenancy_parties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    tenancyId: uuid("tenancy_id")
      .notNull()
      .references(() => tenancies.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    renterId: uuid("renter_id").references(() => renters.id, { onDelete: "cascade" }),
    guaranteesRenterId: uuid("guarantees_renter_id").references(() => renters.id, {
      onDelete: "set null",
    }),
    fullName: text("full_name"),
    email: text("email"),
    phone: text("phone"),
    address: text("address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_tenancy_parties_tenancy").on(table.tenancyId)]
);

export const tenancyAgreements = pgTable(
  "tenancy_agreements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    tenancyId: uuid("tenancy_id")
      .notNull()
      .references(() => tenancies.id, { onDelete: "cascade" }),
    /** sent | signed | cancelled */
    status: text("status").notNull().default("sent"),
    terms: jsonb("terms").notNull(),
    termsHash: text("terms_hash").notNull(),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    /** The completed PDF (with audit trail), frozen in private storage when the last person signs. */
    signedPdfKey: text("signed_pdf_key"),
    signedPdfSha256: text("signed_pdf_sha256"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_tenancy_agreements_tenancy").on(table.tenancyId)]
);

export const agreementSignatures = pgTable(
  "agreement_signatures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    agreementId: uuid("agreement_id")
      .notNull()
      .references(() => tenancyAgreements.id, { onDelete: "cascade" }),
    /** tenant | guarantor | agent */
    role: text("role").notNull(),
    fullName: text("full_name").notNull(),
    email: text("email"),
    tokenHash: text("token_hash").notNull(),
    signedName: text("signed_name"),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    signedIp: text("signed_ip"),
    signedUserAgent: text("signed_user_agent"),
    /** One-time code emailed to the signer before they can sign. Only the hash is kept. */
    otpHash: text("otp_hash"),
    otpExpiresAt: timestamp("otp_expires_at", { withTimezone: true }),
    otpAttempts: integer("otp_attempts").notNull().default(0),
    otpSentAt: timestamp("otp_sent_at", { withTimezone: true }),
    /** email_code (signer proved they control the email) | link_only (no email on file) */
    verifiedBy: text("verified_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("agreement_signatures_token").on(table.tokenHash),
    index("idx_agreement_signatures_agreement").on(table.agreementId),
  ]
);

/**
 * Files that must never sit at a public URL (ID, Right to Rent evidence, signed
 * agreements). Stored in a private Vercel Blob store when PRIVATE_BLOB_STORE_ID or PRIVATE_BLOB_READ_WRITE_TOKEN
 * is set, otherwise here as base64. See lib/storage/private-files.ts.
 */
export const privateFiles = pgTable("private_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  agencyId: text("agency_id").notNull().references(() => agencies.slug),
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  dataBase64: text("data_base64").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Documents held on a renter's profile: Right to Rent evidence, ID, references and so on. */
export const renterDocuments = pgTable(
  "renter_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    renterId: uuid("renter_id")
      .notNull()
      .references(() => renters.id, { onDelete: "cascade" }),
    /** right_to_rent | id | reference | guarantor | proof_of_address | income | other */
    kind: text("kind").notNull(),
    label: text("label"),
    /** "blob:<pathname>" or "db:<private_files.id>" */
    storageKey: text("storage_key").notNull(),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    uploadedBy: text("uploaded_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_renter_documents_renter").on(table.renterId)]
);

/** Everything that happened to an agreement, for the audit trail on the signed PDF. */
export const agreementEvents = pgTable(
  "agreement_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    agreementId: uuid("agreement_id")
      .notNull()
      .references(() => tenancyAgreements.id, { onDelete: "cascade" }),
    signatureId: uuid("signature_id").references(() => agreementSignatures.id, { onDelete: "set null" }),
    /** created | sent | viewed | code_sent | code_failed | signed | completed | copy_emailed | cancelled */
    event: text("event").notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    detail: jsonb("detail").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_agreement_events_agreement").on(table.agreementId, table.createdAt)]
);

/**
 * Reply addresses for repair emails. Each tenant, contractor or landlord email
 * about a repair carries reply+<agency>.<token>@ so a reply lands back on it.
 */
export const emailReplyTokens = pgTable(
  "email_reply_tokens",
  {
    token: text("token").primaryKey(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    workOrderId: uuid("work_order_id").references(() => workOrders.id, { onDelete: "cascade" }),
    /** tenant | contractor | landlord */
    partyType: text("party_type").notNull(),
    partyId: uuid("party_id"),
    /** The address we wrote to: replies from anywhere else are logged but not acted on. */
    email: text("email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_email_reply_tokens_ticket").on(table.ticketId)]
);

/** Every email Let Flow sends or receives about a property, repair or person. */
export const emailMessages = pgTable(
  "email_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id").references(() => branches.id),
    /** in | out */
    direction: text("direction").notNull(),
    /** sent | failed | received */
    status: text("status").notNull(),
    /** tenant | landlord | contractor | unknown */
    partyType: text("party_type"),
    partyId: uuid("party_id"),
    fromEmail: text("from_email"),
    toEmail: text("to_email").notNull(),
    subject: text("subject").notNull(),
    bodyText: text("body_text"),
    propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
    ticketId: uuid("ticket_id").references(() => tickets.id, { onDelete: "set null" }),
    workOrderId: uuid("work_order_id").references(() => workOrders.id, { onDelete: "set null" }),
    /** Resend's email id, so a webhook retry is not processed twice. */
    providerId: text("provider_id"),
    error: text("error"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_email_messages_property").on(table.propertyId, table.createdAt),
    index("idx_email_messages_ticket").on(table.ticketId, table.createdAt),
    uniqueIndex("email_messages_provider").on(table.agencyId, table.direction, table.providerId),
  ]
);

/**
 * Repeating work for a property: a boiler service every 12 months, a routine
 * inspection every 6 months, or a gas safety check booked before the current
 * certificate runs out. The daily job creates the repair or inspection when due.
 */
export const maintenanceSchedules = pgTable(
  "maintenance_schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    /** "job" creates a repair with a contractor job; "inspection" books a routine inspection. */
    kind: text("kind").notNull().default("job"),
    title: text("title").notNull(),
    category: text("category"),
    everyMonths: integer("every_months").notNull().default(12),
    /** When set, the due date follows this certificate's expiry instead of every_months. */
    complianceType: text("compliance_type"),
    nextDue: date("next_due"),
    leadDays: integer("lead_days").notNull().default(14),
    contractorId: uuid("contractor_id").references(() => contractors.id, { onDelete: "set null" }),
    assigneeStaffId: text("assignee_staff_id"),
    notes: text("notes"),
    active: boolean("active").notNull().default(true),
    /** Due date of the cycle last created, so a cycle is never created twice. */
    lastCycleDue: date("last_cycle_due"),
    lastCreatedAt: timestamp("last_created_at", { withTimezone: true }),
    lastTicketId: uuid("last_ticket_id"),
    lastInspectionId: uuid("last_inspection_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_maintenance_schedules_property").on(table.propertyId)]
);

/** Times staff open for viewings; applicants pick one on the agency website. */
export const viewingSlots = pgTable(
  "viewing_slots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    /** How many separate viewers can book this time (open house = more than 1). */
    capacity: integer("capacity").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_viewing_slots_property").on(table.propertyId, table.startsAt)]
);

/**
 * A bigger piece of work on one home (between tenants, or a planned upgrade):
 * scope, budget, landlord sign-off, and the repairs that carry it out.
 */
export const refurbProjects = pgTable(
  "refurb_projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    scope: text("scope"),
    budget: numeric("budget", { precision: 12, scale: 2 }),
    /** planning, awaiting_landlord, approved, declined, done, cancelled */
    status: text("status").notNull().default("planning"),
    /** Pay the jobs from the landlord's refurb fund for this home, as far as it goes. */
    payFromFund: boolean("pay_from_fund").notNull().default(false),
    targetDate: date("target_date"),
    landlordDecision: jsonb("landlord_decision"),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [index("idx_refurb_projects_property").on(table.propertyId)]
);

/** Public website content edited from the Website area: one draft and one live copy per agency. */
export const websiteContent = pgTable("website_content", {
  agencyId: text("agency_id").primaryKey().references(() => agencies.slug),
  draft: jsonb("draft"),
  published: jsonb("published"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  publishedBy: text("published_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text("updated_by"),
});

/** Every publish, newest kept for restore. */
export const websiteVersions = pgTable(
  "website_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: text("agency_id").notNull().references(() => agencies.slug),
    content: jsonb("content").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
    publishedBy: text("published_by"),
  },
  (table) => [index("idx_website_versions_agency").on(table.agencyId, table.publishedAt)]
);
