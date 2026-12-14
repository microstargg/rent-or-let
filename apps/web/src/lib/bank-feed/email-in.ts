import { randomBytes } from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq } from "@/lib/db/agency-scope";
import { branches, staffProfiles } from "@/lib/db/schema";
import { parseBranchSettings } from "@/lib/branch-settings";
import { hasStaffArea } from "@/lib/staff-access";
import { ensureAgency } from "@/lib/db/agency-scope";
import { downloadAttachments, looksSpoofed, type ReceivedEmail } from "@/lib/email/inbound/resend";
import { importStatementFileForBranch, importStatementRowsForBranch, rememberStatement } from "@/lib/bank-feed/csv-import";
import { parseStatementPdf } from "@/lib/bank-feed/pdf-import";
import { isAiConfigured } from "@/lib/ai/client";
import { notify } from "@/lib/db/queries/notifications";
import { sendEmail, isOutboundEmailConfigured } from "@/lib/email/send";
import { formatMoney } from "@/lib/utils";

/**
 * Bank statements by email. Each agency has a private address
 *   bank+<agency>.<token>@<RESEND_INBOUND_DOMAIN>
 * Staff with Finance access forward (or have their bank send) statement files to it,
 * and they are imported exactly as if uploaded at Month end.
 */

export function parseBankInboxAddress(address: string): { agency: string; token: string } | null {
  const m = address.trim().toLowerCase().match(/^(?:.*<)?bank\+([a-z0-9-]+)\.([a-z0-9]{12,40})@/);
  return m ? { agency: m[1]!, token: m[2]! } : null;
}

export function newBankInboxToken(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(randomBytes(20), (b) => alphabet[b % alphabet.length]).join("");
}

export function bankInboxAddress(agencySlug: string, token: string | null | undefined): string | null {
  const domain = process.env.RESEND_INBOUND_DOMAIN?.trim().toLowerCase();
  if (!domain || !token) return null;
  return `bank+${agencySlug}.${token}@${domain}`;
}

const STATEMENT_FILE = /\.(csv|tsv|txt|ofx|qfx|sta|mt940|940|xml)$/i;

async function findBranchByBankToken(token: string) {
  await ensureAgency();
  const rows = await db.select().from(branches).where(agencyEq(branches.agencyId));
  return rows.find((b) => parseBranchSettings(b.settings).bank_inbox_token === token) ?? null;
}

async function finance(email: string) {
  const [person] = await db
    .select()
    .from(staffProfiles)
    .where(and(agencyEq(staffProfiles.agencyId), eq(staffProfiles.email, email.toLowerCase())))
    .limit(1);
  return person && hasStaffArea(person, "finance") ? person : null;
}

export interface BankEmailResult {
  routed: string;
  files?: number;
}

/** Runs inside the agency context (runWithAgencyAsync). */
export async function handleBankStatementEmail(email: ReceivedEmail, token: string): Promise<BankEmailResult> {
  const branch = await findBranchByBankToken(token);
  if (!branch) return { routed: "bank-unknown-token" };

  // Only people with Finance access may put money lines into the books.
  const sender = await finance(email.from);
  if (!sender || looksSpoofed(email)) {
    console.warn(`[bank-inbox] ignored statement email from ${email.from}: not a Finance staff member`);
    return { routed: "bank-sender-refused" };
  }

  const aiOk = isAiConfigured();
  const files = await downloadAttachments(email.id, {
    maxBytes: 10 * 1024 * 1024,
    maxFiles: 5,
    accept: (a) => STATEMENT_FILE.test(a.filename) || (aiOk && /\.pdf$/i.test(a.filename)),
  });

  const lines: string[] = [];
  let newLines = 0;
  let exceptions = 0;
  for (const f of files) {
    try {
      if (/\.pdf$/i.test(f.filename)) {
        const { rows } = await parseStatementPdf(f.bytes, f.filename);
        const r = await importStatementRowsForBranch(branch.id, rows, { source: "pdf" });
        await rememberStatement(branch.id, { format: "PDF statement", to: r.to, closingBalance: null, via: "email" });
        newLines += r.imported;
        exceptions += r.exceptions + r.amountMismatches;
        lines.push(`${f.filename}: ${r.imported} new line(s), ${r.matched} rent matched, ${r.exceptions} to sort out.`);
        continue;
      }
      const text = new TextDecoder("utf-8").decode(f.bytes);
      const r = await importStatementFileForBranch(branch.id, text, f.filename, "email");
      newLines += r.imported;
      exceptions += r.exceptions + r.amountMismatches;
      lines.push(
        `${f.filename} (read as ${r.format}): ${r.imported} new line(s), ${r.duplicates} already imported, ` +
          `${r.matched} rent matched, ${r.exceptions} to sort out` +
          (r.closingBalance != null ? `, closing balance ${formatMoney(r.closingBalance)}.` : ".")
      );
    } catch (err) {
      lines.push(`${f.filename}: not imported. ${err instanceof Error ? err.message : "Couldn't read it."}`);
    }
  }

  if (files.length === 0) {
    lines.push(
      aiOk
        ? "No statement file was attached. Attach a CSV, OFX, MT940, camt.053 or PDF statement."
        : "No statement file was attached. Attach a CSV, OFX, MT940 or camt.053 file (PDFs need AI, which is off during the trial)."
    );
  }

  await notify([sender.id], {
    type: "bank_statement",
    title: files.length
      ? `Bank statement emailed in: ${newLines} new line${newLines === 1 ? "" : "s"}${exceptions ? `, ${exceptions} to sort out` : ""}`
      : "Bank statement email had no file we could read",
    body: lines.join(" ").slice(0, 300),
    href: exceptions ? "/finance/exceptions" : "/finance/month-end",
    dedupeKey: `bank-email:${email.id}`,
  });

  if (isOutboundEmailConfigured()) {
    await sendEmail({
      to: sender.email,
      subject: `Re: ${email.subject || "Bank statement"}`,
      text: [
        "Thanks, here's what happened with the statement you emailed in:",
        "",
        ...lines.map((l) => `- ${l}`),
        "",
        exceptions ? "Some money needs sorting out on the Exceptions page in Let Flow." : "Nothing needs sorting out.",
      ].join("\n"),
    }).catch(() => undefined);
  }

  return { routed: "bank-statement", files: files.length };
}
