import { NextResponse } from "next/server";
import { requireStaffAreaApi } from "@/lib/api-auth";
import { getDefaultBranch } from "@/lib/db/queries";
import {
  importStatementFileForBranch,
  importStatementRowsForBranch,
  rememberStatement,
} from "@/lib/bank-feed/csv-import";
import { parseStatementPdf } from "@/lib/bank-feed/pdf-import";
import { aiUnavailableMessage, isAiConfigured } from "@/lib/ai/client";

// Reading a long PDF statement with the AI model can take a while.
export const maxDuration = 120;

function isPdf(file: File): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

export async function POST(request: Request) {
  const { error } = await requireStaffAreaApi("finance");
  if (error) return error;

  const branch = await getDefaultBranch();
  if (!branch) return NextResponse.json({ error: "No branch" }, { status: 400 });

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }

  try {
    if (isPdf(file)) {
      if (!isAiConfigured()) {
        return NextResponse.json(
          { error: `PDF statements are read with AI. ${aiUnavailableMessage()} Download a CSV statement from your online banking instead.` },
          { status: 400 }
        );
      }
      const { rows, statementMoneyIn } = await parseStatementPdf(
        new Uint8Array(await file.arrayBuffer()),
        file.name
      );
      if (rows.length === 0) {
        return NextResponse.json(
          { error: "No transactions were found in that PDF. Check it is a bank statement." },
          { status: 400 }
        );
      }
      const result = await importStatementRowsForBranch(branch.id, rows, { source: "pdf" });
      await rememberStatement(branch.id, { format: "PDF statement", to: result.to, closingBalance: null, via: "upload" });
      return NextResponse.json({ ok: true, source: "pdf", format: "PDF statement", statementMoneyIn, ...result });
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "That file is over 10 MB. Export a shorter date range." }, { status: 400 });
    }
    const result = await importStatementFileForBranch(branch.id, await file.text(), file.name);
    return NextResponse.json({ ok: true, source: "file", ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Import failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
