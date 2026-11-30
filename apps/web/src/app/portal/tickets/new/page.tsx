"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { createPortalTicket, recordFaultSelfFixed } from "@/app/portal/actions";
import { FAULT_PROBLEMS, type FaultProblem } from "@/lib/portal/fault-guide";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Step = "pick" | "tips" | "fixed" | "form";

export default function NewPortalTicketPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("pick");
  const [problem, setProblem] = useState<FaultProblem | null>(null);
  const [triedTips, setTriedTips] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function choose(p: FaultProblem) {
    setProblem(p);
    setTriedTips(false);
    setStep(p.tips.length || p.emergency ? "tips" : "form");
  }

  async function handleFixed() {
    if (!problem) return;
    setStep("fixed");
    await recordFaultSelfFixed(problem.key).catch(() => null);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      await createPortalTicket({
        summary: fd.get("summary") as string,
        description: (fd.get("description") as string) || undefined,
        location_area: (fd.get("location_area") as string) || null,
        problem: problem?.key ?? null,
        tried_tips: triedTips,
        urgent: fd.get("urgent") === "on",
      });
      router.push("/portal/tickets");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your report");
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold">Report a repair</h1>

      {step === "pick" && (
        <>
          <p className="mt-2 text-muted-foreground">What&apos;s the problem? We&apos;ll show you a few quick checks first.</p>
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            {FAULT_PROBLEMS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => choose(p)}
                className="flex items-center gap-2 rounded-lg border bg-card px-4 py-3 text-left font-medium hover:border-primary hover:bg-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                {p.emergency && <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />}
                {p.label}
              </button>
            ))}
          </div>
        </>
      )}

      {step === "tips" && problem && (
        <div className="mt-6 space-y-5">
          <p className="text-lg font-semibold">{problem.label}</p>
          {problem.emergency && (
            <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:bg-red-950/30 dark:text-red-100">
              <p className="font-semibold">Safety first</p>
              <p className="mt-1">{problem.emergency.message}</p>
              {problem.emergency.phone && (
                <p className="mt-2 text-base font-semibold">
                  Call <a href={`tel:${problem.emergency.phone.replaceAll(" ", "")}`} className="underline">{problem.emergency.phone}</a>
                </p>
              )}
            </div>
          )}
          {problem.tips.length > 0 && (
            <div>
              <p className="font-medium">Try these first</p>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
                {problem.tips.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ol>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {problem.tips.length > 0 && (
              <Button type="button" variant="outline" onClick={handleFixed}>
                That fixed it
              </Button>
            )}
            <Button
              type="button"
              onClick={() => {
                setTriedTips(problem.tips.length > 0);
                setStep("form");
              }}
            >
              {problem.tips.length ? "Still not working, report it" : "Report it"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStep("pick")}>
              Back
            </Button>
          </div>
        </div>
      )}

      {step === "fixed" && (
        <div className="mt-6 rounded-lg border bg-card p-6">
          <CheckCircle2 className="h-6 w-6 text-emerald-600" aria-hidden />
          <p className="mt-2 font-semibold">Great, glad that sorted it.</p>
          <p className="mt-1 text-sm text-muted-foreground">If the problem comes back, you can report it at any time.</p>
          <div className="mt-4 flex gap-2">
            <Button asChild variant="outline">
              <Link href="/portal">Back to dashboard</Link>
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStep("pick")}>
              Report something else
            </Button>
          </div>
        </div>
      )}

      {step === "form" && (
        <form onSubmit={handleSubmit} className="mt-6 max-w-lg space-y-4">
          <div>
            <Label htmlFor="summary">What&apos;s wrong?</Label>
            <Input id="summary" name="summary" required defaultValue={problem?.summary ?? ""} />
          </div>
          <div>
            <Label htmlFor="description">More detail</Label>
            <Textarea
              id="description"
              name="description"
              rows={4}
              placeholder="When did it start? What have you tried? Is it getting worse?"
            />
          </div>
          <div>
            <Label htmlFor="location_area">Where in the property? (e.g. kitchen, bathroom)</Label>
            <Input id="location_area" name="location_area" />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="urgent"
              id="urgent"
              defaultChecked={Boolean(problem?.emergency)}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              This is urgent (no heating in cold weather, a serious leak, or the home isn&apos;t secure)
            </span>
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={loading}>
              {loading ? "Sending…" : "Send report"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStep("pick")}>
              Back
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
