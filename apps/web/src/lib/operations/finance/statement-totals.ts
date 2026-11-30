import { ADVANCE, RECOVERY, isFundEntry } from "../../refurb/fund-rules";
import type {
  LandlordStatementPropertyTotals,
  LandlordStatementTotals,
  LandlordStatementWorkLine,
} from "@/lib/pdf/landlord-statement";

export type StatementLedgerLine = {
  propertyId: string | null;
  entryType: string;
  amount: number;
  work?: LandlordStatementWorkLine | null;
};

const UNALLOCATED = "__none__";

/** Agency fees shown together on statements. */
export function isFeeEntry(entryType: string): boolean {
  return entryType === "management_fee" || entryType === "letting_fee";
}

function emptyProperty(
  id: string | null,
  address: string
): LandlordStatementPropertyTotals {
  return {
    id,
    address,
    rent: 0,
    fees: 0,
    costs: 0,
    adjustments: 0,
    fund: 0,
    advance: 0,
    repaid: 0,
    net: 0,
    count: 0,
    works: [],
  };
}

function applyEntry(bucket: LandlordStatementPropertyTotals, entry: StatementLedgerLine) {
  const amt = Number(entry.amount) || 0;
  bucket.net += amt;
  bucket.count = (bucket.count ?? 0) + 1;
  if (entry.entryType === "rent_received") bucket.rent += amt;
  else if (isFeeEntry(entry.entryType)) bucket.fees += amt;
  else if (entry.entryType === "work_order_cost") {
    bucket.costs += amt;
    if (entry.work) bucket.works.push(entry.work);
  } else if (isFundEntry(entry.entryType)) bucket.fund = (bucket.fund ?? 0) + amt;
  else if (entry.entryType === ADVANCE) bucket.advance = (bucket.advance ?? 0) + amt;
  else if (entry.entryType === RECOVERY) bucket.repaid = (bucket.repaid ?? 0) + amt;
  else bucket.adjustments += amt;
}

export function groupLandlordStatementTotals(input: {
  entries: StatementLedgerLine[];
  propertyAddressById: Map<string, string> | Record<string, string>;
}): LandlordStatementTotals {
  const addressOf = (id: string | null) => {
    if (!id) return "Unallocated";
    if (input.propertyAddressById instanceof Map) {
      return input.propertyAddressById.get(id) || "Property";
    }
    return input.propertyAddressById[id] || "Property";
  };

  const byProperty = new Map<string, LandlordStatementPropertyTotals>();
  const totals: LandlordStatementTotals = {
    rent: 0,
    fees: 0,
    costs: 0,
    adjustments: 0,
    fund: 0,
    advance: 0,
    repaid: 0,
    net: 0,
    count: 0,
    works: [],
    properties: [],
  };

  for (const entry of input.entries) {
    const key = entry.propertyId ?? UNALLOCATED;
    const bucket =
      byProperty.get(key) ??
      emptyProperty(entry.propertyId, addressOf(entry.propertyId));
    applyEntry(bucket, entry);
    byProperty.set(key, bucket);

    totals.net = Number(totals.net) + (Number(entry.amount) || 0);
    totals.count = Number(totals.count) + 1;
    if (entry.entryType === "rent_received") totals.rent = Number(totals.rent) + Number(entry.amount);
    else if (isFeeEntry(entry.entryType)) totals.fees = Number(totals.fees) + Number(entry.amount);
    else if (entry.entryType === "work_order_cost") {
      totals.costs = Number(totals.costs) + Number(entry.amount);
      if (entry.work) totals.works = [...(totals.works ?? []), entry.work];
    } else if (isFundEntry(entry.entryType)) totals.fund = Number(totals.fund ?? 0) + Number(entry.amount);
    else if (entry.entryType === ADVANCE) totals.advance = Number(totals.advance ?? 0) + Number(entry.amount);
    else if (entry.entryType === RECOVERY) totals.repaid = Number(totals.repaid ?? 0) + Number(entry.amount);
    else totals.adjustments = Number(totals.adjustments) + Number(entry.amount);
  }

  const properties = [...byProperty.values()].sort((a, b) => {
    if (!a.id && b.id) return 1;
    if (a.id && !b.id) return -1;
    return a.address.localeCompare(b.address);
  });

  totals.properties = properties;
  return totals;
}

export function statementHasPropertyBreakdown(totals: LandlordStatementTotals | null | undefined): boolean {
  return Array.isArray(totals?.properties) && totals.properties.length > 0;
}

/**
 * Totals for one property's individual statement, cut from the overall client statement
 * so both always agree. The unallocated bucket (payouts, unassigned adjustments) has no
 * property statement and stays on the overall one only.
 */
export function propertyStatementTotals(
  property: LandlordStatementPropertyTotals
): LandlordStatementTotals {
  return {
    rent: property.rent,
    fees: property.fees,
    costs: property.costs,
    adjustments: property.adjustments,
    fund: property.fund,
    advance: property.advance,
    repaid: property.repaid,
    net: property.net,
    count: property.count,
    works: property.works,
    properties: [property],
  };
}

/**
 * Properties that get their own statement. A client with a single property in the period
 * gets the overall statement only, since a property statement would just repeat it.
 */
export function propertiesForIndividualStatements(
  totals: LandlordStatementTotals
): (LandlordStatementPropertyTotals & { id: string })[] {
  const real = (totals.properties ?? []).filter(
    (p): p is LandlordStatementPropertyTotals & { id: string } => Boolean(p.id)
  );
  return real.length > 1 ? real : [];
}
