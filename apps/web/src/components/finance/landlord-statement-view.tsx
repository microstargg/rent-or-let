import { getTenant } from "@repo/config/server";
import {
  formatStatementIssuedAt,
  formatStatementMoney,
} from "@/lib/finance/statement-format";
import type { LandlordStatementPdfInput } from "@/lib/pdf/landlord-statement";
import { cn } from "@/lib/utils";

function AmountRow({
  label,
  value,
  bold,
  indent,
  abs,
}: {
  label: string;
  value: number | undefined;
  bold?: boolean;
  indent?: boolean;
  abs?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-6 py-1",
        bold && "font-semibold",
        indent && "pl-4 text-sm text-neutral-700"
      )}
    >
      <span>{label}</span>
      <span className="tabular-nums">{formatStatementMoney(value, { abs })}</span>
    </div>
  );
}

export function LandlordStatementView({
  landlordName,
  periodFrom,
  periodTo,
  totals,
  issuedAt,
  agencyName,
  propertyAddress,
}: LandlordStatementPdfInput) {
  const { site: siteContent, name: tenantName } = getTenant();
  const address = siteContent.contact.address;
  const agency = agencyName ?? address?.line1 ?? tenantName;
  const properties = totals.properties ?? [];
  const contactBits = [
    siteContent.contact.phone ? `Tel ${siteContent.contact.phone}` : null,
    siteContent.contact.email,
  ].filter(Boolean);

  return (
    <article className="mx-auto max-w-2xl bg-white px-6 py-8 text-neutral-900 shadow-sm ring-1 ring-black/10 print:max-w-none print:px-0 print:py-0 print:shadow-none print:ring-0 sm:px-10 sm:py-10">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-neutral-500">
          {propertyAddress ? "Property statement" : "Landlord statement"}
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{agency}</h1>
        {address ? (
          <p className="mt-1 text-sm text-neutral-600">
            {address.line2}, {address.city} {address.postcode}
          </p>
        ) : null}
        {contactBits.length > 0 ? (
          <p className="text-sm text-neutral-600">{contactBits.join(" · ")}</p>
        ) : null}
      </header>

      <hr className="my-6 border-neutral-300" />

      <p className="text-lg font-semibold">{landlordName || "—"}</p>
      {propertyAddress ? <p className="font-medium">{propertyAddress}</p> : null}
      <p className="mt-1 text-sm text-neutral-700">
        Period {periodFrom} to {periodTo}
      </p>
      <p className="text-sm text-neutral-700">Issued {formatStatementIssuedAt(issuedAt)}</p>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
          {propertyAddress ? "Property summary" : "Portfolio summary"}
        </h2>
        <div className="mt-3 space-y-0.5">
          <AmountRow label="Rent received" value={totals.rent} />
          <AmountRow label="Management fees" value={totals.fees} />
          <AmountRow label="Maintenance / costs" value={totals.costs} />
          <AmountRow label="Adjustments" value={totals.adjustments} />
          {totals.fund ? <AmountRow label="Refurb fund (held for you)" value={totals.fund} /> : null}
          {totals.advance ? <AmountRow label="Work paid up front by the agency" value={totals.advance} /> : null}
          {totals.repaid ? <AmountRow label="Repaid to the agency from rent" value={totals.repaid} /> : null}
          <hr className="my-2 border-neutral-300" />
          <AmountRow label="Net due to landlord" value={totals.net} bold />
        </div>
      </section>

      {properties.map((property) => (
        <section key={property.id ?? property.address} className="mt-8">
          <h2 className="text-base font-semibold">{property.address || "Property"}</h2>
          <div className="mt-3 space-y-0.5">
            <AmountRow label="Rent received" value={property.rent} />
            <AmountRow label="Management fee" value={property.fees} />
            {property.works.length > 0 && (
              <>
                <p className="pt-2 text-sm font-semibold">Works</p>
                {property.works.map((work, index) => (
                  <AmountRow
                    key={`${work.dated}-${work.summary}-${index}`}
                    label={`${work.dated}  ${work.summary}`}
                    value={work.amount}
                    indent
                    abs
                  />
                ))}
              </>
            )}
            {property.fund ? <AmountRow label="Refurb fund (held for you)" value={property.fund} /> : null}
            {property.advance ? <AmountRow label="Work paid up front by the agency" value={property.advance} /> : null}
            {property.repaid ? <AmountRow label="Repaid to the agency from rent" value={property.repaid} /> : null}
            {property.adjustments ? (
              <AmountRow label="Adjustments" value={property.adjustments} />
            ) : null}
            <hr className="my-2 border-neutral-300" />
            <AmountRow label="Property net" value={property.net} bold />
          </div>
        </section>
      ))}

      {!properties.length && totals.works?.length ? (
        <section className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Works</h2>
          <div className="mt-3 space-y-0.5">
            {totals.works.map((work, index) => (
              <AmountRow
                key={`${work.dated}-${work.summary}-${index}`}
                label={[work.dated, work.address, work.summary].filter(Boolean).join("  ")}
                value={work.amount}
                abs
              />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-8">
        <hr className="mb-3 border-neutral-300" />
        <AmountRow label="Total net due to landlord" value={totals.net} bold />
        {totals.heldForTenants && totals.heldForTenants > 0 ? (
          <div className="mt-4">
            <AmountRow label="Rent paid in advance, held for tenants" value={totals.heldForTenants} />
            <p className="mt-1 text-xs text-neutral-500">
              Not included above. It is passed to you when the rent it covers falls due.
            </p>
          </div>
        ) : null}
        {totals.owedToAgency && totals.owedToAgency > 0 ? (
          <div className="mt-4">
            <AmountRow label="Still owed to the agency for work paid up front" value={totals.owedToAgency} />
            <p className="mt-1 text-xs text-neutral-500">Repaid from your rent as agreed. No interest or fees are charged.</p>
          </div>
        ) : null}
        <p className="mt-6 text-xs leading-relaxed text-neutral-500">
          This statement is generated from the landlord ledger for the dates above. Positive net is
          owed to the landlord; negative means the landlord owes the agency.
        </p>
      </section>
    </article>
  );
}
