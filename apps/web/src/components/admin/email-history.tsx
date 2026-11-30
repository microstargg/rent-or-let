import Link from "next/link";
import { formatDateTime, humanize } from "@/lib/utils";

export interface EmailHistoryRow {
  id: string;
  direction: string;
  status: string;
  partyType: string | null;
  fromEmail: string | null;
  toEmail: string;
  subject: string;
  bodyText: string | null;
  ticketId: string | null;
  createdAt: Date;
}

/** Emails sent and received, newest first. Bodies fold open so the list stays short. */
export function EmailHistory({ emails, empty }: { emails: EmailHistoryRow[]; empty?: string }) {
  if (!emails.length) {
    return <p className="text-sm text-muted-foreground">{empty ?? "No emails yet."}</p>;
  }
  return (
    <ul className="divide-y rounded-xl border">
      {emails.map((e) => {
        const incoming = e.direction === "in";
        return (
          <li key={e.id} className="p-3 text-sm">
            <details>
              <summary className="cursor-pointer list-none">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span
                    className={
                      incoming
                        ? "rounded bg-sky-100 px-1.5 py-0.5 font-medium text-sky-900"
                        : "rounded bg-muted px-1.5 py-0.5 font-medium text-foreground"
                    }
                  >
                    {incoming ? "Received" : "Sent"}
                  </span>
                  {e.partyType && e.partyType !== "unknown" && <span>{humanize(e.partyType)}</span>}
                  <span className="min-w-0 truncate">{incoming ? `From ${e.fromEmail ?? "unknown"}` : `To ${e.toEmail}`}</span>
                  <span>· {formatDateTime(e.createdAt)}</span>
                  {e.status === "failed" && <span className="font-medium text-destructive">Not sent</span>}
                </div>
                <p className="mt-1 font-medium">{e.subject}</p>
              </summary>
              {e.bodyText && (
                <p className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/30 p-3 text-sm">
                  {e.bodyText}
                </p>
              )}
              {e.ticketId && (
                <Link href={`/tickets/${e.ticketId}`} className="mt-2 inline-block text-sm text-primary hover:underline">
                  Open the repair
                </Link>
              )}
            </details>
          </li>
        );
      })}
    </ul>
  );
}
