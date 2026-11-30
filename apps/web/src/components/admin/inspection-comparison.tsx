import type { ReportComparison, ConditionChange } from "@/lib/inspections/compare";
import { conditionLabel } from "@/lib/inspections/compare";

function Photos({ urls, label }: { urls: string[]; label: string }) {
  if (!urls.length) return <p className="text-xs text-muted-foreground">No photo</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {urls.slice(0, 4).map((u) => (
        <a key={u} href={u} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u} alt={label} className="h-20 w-20 rounded-md border object-cover" />
        </a>
      ))}
    </div>
  );
}

function ChangeRow({ c, tone }: { c: ConditionChange; tone: "worse" | "better" | "added" }) {
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">
          {c.room}: {c.element}
        </p>
        <p className={tone === "worse" ? "text-sm font-medium text-red-700 dark:text-red-400" : "text-sm text-muted-foreground"}>
          {conditionLabel(c.before)} → {conditionLabel(c.after)}
        </p>
      </div>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Check-in</p>
          {c.beforeNotes && <p className="mb-1 text-sm">{c.beforeNotes}</p>}
          <Photos urls={c.beforePhotos} label={`${c.element} at check-in`} />
        </div>
        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">This visit</p>
          {c.afterNotes && <p className="mb-1 text-sm">{c.afterNotes}</p>}
          <Photos urls={c.afterPhotos} label={`${c.element} now`} />
        </div>
      </div>
    </li>
  );
}

/** Side-by-side changes since the check-in, for deposit deductions. */
export function InspectionComparison({ comparison, checkInDate }: { comparison: ReportComparison; checkInDate: string | null }) {
  const { worse, better, added, meters, unchanged } = comparison;
  return (
    <section className="rounded-xl border bg-card">
      <div className="border-b px-4 py-3">
        <h2 className="font-semibold">Changes since check-in</h2>
        <p className="text-sm text-muted-foreground">
          {checkInDate ? `Compared with the check-in on ${checkInDate}. ` : ""}
          {worse.length} worse, {better.length} better, {unchanged} the same. Save your changes and refresh to update this.
        </p>
      </div>
      {worse.length + added.length > 0 ? (
        <ul className="divide-y">
          {worse.map((c) => (
            <ChangeRow key={`w:${c.room}:${c.element}`} c={c} tone="worse" />
          ))}
          {added.map((c) => (
            <ChangeRow key={`a:${c.room}:${c.element}`} c={c} tone="added" />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">Nothing is in worse condition than at check-in.</p>
      )}
      {meters.length > 0 && (
        <div className="border-t px-4 py-3 text-sm">
          <p className="font-medium">Meters</p>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {meters.map((m) => (
              <li key={m.type} className="capitalize">
                {m.type}: {m.before || "—"} → {m.after || "—"}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
