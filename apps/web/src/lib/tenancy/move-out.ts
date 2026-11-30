/**
 * Move-out checklist on the tenancy's Move in & out tab. Most steps tick
 * themselves from what's already recorded (inspection, meters, notices, deposit,
 * keys, balance); the rest are ticked by hand and kept in tenancies.metadata.move_out.
 */

export type MoveOutStepKey =
  | "end_date"
  | "checkout_booked"
  | "checkout_done"
  | "meters"
  | "utilities"
  | "forwarding_address"
  | "keys"
  | "balance"
  | "deposit"
  | "relist";

export interface MoveOutStep {
  key: MoveOutStepKey;
  label: string;
  hint: string;
  done: boolean;
  /** True when the step ticks itself from records, so it can't be ticked by hand. */
  automatic: boolean;
  detail?: string | null;
  /** Tab on the tenancy page, or a full path. */
  link?: { href: string; label: string };
}

export interface MoveOutManual {
  started_at?: string;
  steps?: Partial<Record<MoveOutStepKey, { done_at: string; by?: string | null }>>;
}

export function parseMoveOut(metadata: unknown): MoveOutManual {
  const m = metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>).move_out : null;
  return m && typeof m === "object" ? (m as MoveOutManual) : {};
}

export function buildMoveOutChecklist(input: {
  tenancyId: string;
  propertyId: string;
  endDate: string | null;
  ended: boolean;
  manual: MoveOutManual;
  moveOutInspection: { id: string; completed: boolean; meterCount: number } | null;
  utilitiesSent: boolean;
  keysOut: number;
  overdue: number;
  depositAmount: number;
  depositStatus: string | null;
  propertyStatus: string;
}): MoveOutStep[] {
  const manual = (k: MoveOutStepKey) => Boolean(input.manual.steps?.[k]);
  const tab = (t: string) => `/tenancies/${input.tenancyId}?tab=${t}`;
  const steps: MoveOutStep[] = [
    {
      key: "end_date",
      label: "Notice received and end date set",
      hint: "Record the date the tenant is leaving.",
      done: Boolean(input.endDate) || input.ended,
      automatic: true,
      link: { href: tab("agreement"), label: "Agreement & notices" },
    },
    {
      key: "checkout_booked",
      label: "Checkout inspection booked",
      hint: "Book it for the last day so you can compare with the check-in.",
      done: Boolean(input.moveOutInspection),
      automatic: true,
      link: input.moveOutInspection
        ? { href: `/inspections/${input.moveOutInspection.id}`, label: "Open inspection" }
        : { href: `/inspections?new=move_out&tenancy=${input.tenancyId}`, label: "Book checkout" },
    },
    {
      key: "checkout_done",
      label: "Checkout done and compared with check-in",
      hint: "Photos and condition of every room, ready for any deposit dispute.",
      done: Boolean(input.moveOutInspection?.completed),
      automatic: true,
      link: input.moveOutInspection ? { href: `/inspections/${input.moveOutInspection.id}`, label: "Open inspection" } : undefined,
    },
    {
      key: "meters",
      label: "Final meter readings taken",
      hint: "Taken on the checkout inspection.",
      done: (input.moveOutInspection?.meterCount ?? 0) > 0 || manual("meters"),
      automatic: (input.moveOutInspection?.meterCount ?? 0) > 0,
    },
    {
      key: "utilities",
      label: "Council and suppliers told",
      hint: "Send the move-out notice below with the final readings.",
      done: input.utilitiesSent || manual("utilities"),
      automatic: input.utilitiesSent,
    },
    {
      key: "forwarding_address",
      label: "Forwarding address recorded",
      hint: "Needed for the deposit return and any final letters.",
      done: manual("forwarding_address"),
      automatic: false,
      link: { href: tab("people"), label: "People" },
    },
    {
      key: "keys",
      label: "All keys back in the office",
      hint: "Check the keys register on the property.",
      done: input.keysOut === 0 && (input.ended || manual("keys")),
      automatic: false,
      detail: input.keysOut ? `${input.keysOut} set${input.keysOut === 1 ? "" : "s"} still out` : null,
      link: { href: `/properties/${input.propertyId}?tab=viewings`, label: "Keys register" },
    },
    {
      key: "balance",
      label: "Rent account settled",
      hint: "Nothing overdue on the final statement.",
      done: input.overdue <= 0.004,
      automatic: true,
      link: { href: tab("money"), label: "Money" },
    },
  ];
  if (input.depositAmount > 0) {
    steps.push({
      key: "deposit",
      label: "Deposit deductions agreed and paid back",
      hint: "Agree any deductions within 10 days of the end, then the scheme pays out.",
      done: input.depositStatus === "paid",
      automatic: true,
      detail: input.depositStatus && input.depositStatus !== "paid" ? `Currently ${input.depositStatus}` : null,
      link: { href: tab("deposit"), label: "Deposit" },
    });
  }
  steps.push({
    key: "relist",
    label: "Property marketed again (or handed back)",
    hint: "Mark it available on the Listing tab, or tick this if the landlord is taking it back.",
    done: input.propertyStatus === "available" || input.propertyStatus === "let_agreed" || manual("relist"),
    automatic: input.propertyStatus === "available" || input.propertyStatus === "let_agreed",
    link: { href: `/properties/${input.propertyId}?tab=listing`, label: "Listing" },
  });
  // A step ticked by hand stays ticked even if it isn't automatic.
  return steps.map((s) => (!s.done && manual(s.key) ? { ...s, done: true } : s));
}
