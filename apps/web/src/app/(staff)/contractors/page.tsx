import { requireStaffPage } from "@/lib/auth/server";
import { getDefaultBranch, listContractors } from "@/lib/db/queries";
import { ContractorForm } from "@/components/admin/contractor-form";
import { ContractorDeleteButton } from "@/components/admin/contractor-delete-button";
import { AdminEntityDialog } from "@/components/admin/admin-entity-dialog";
import { CopyTextButton } from "@/components/admin/copy-text-button";
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminSection,
  AdminTable,
} from "@/components/admin/admin-page";
import { formatDay, humanize } from "@/lib/utils";
import { contractorChecks, parseAccreditations, type CheckLine } from "@/lib/maintenance/contractor-checks";

const CHECK_STYLE: Record<CheckLine["state"], string> = {
  ok: "text-emerald-700",
  expiring: "text-amber-700",
  expired: "text-red-700",
  missing: "text-muted-foreground",
};

function checkText(l: CheckLine): string {
  const short = l.key === "insurance" ? "Insurance" : l.key === "gas_safe" ? "Gas Safe" : l.label.replace(" registration", "");
  if (l.state === "missing") return `${short}: not on file`;
  if (!l.expiresAt) return `${short}: on file`;
  return `${short}: ${l.state === "expired" ? "expired" : "to"} ${formatDay(l.expiresAt)}`;
}

export default async function AdminContractorsPage() {
  await requireStaffPage();
  const branch = await getDefaultBranch();
  const rows = branch ? await listContractors(branch.id) : [];

  return (
    <div>
      <AdminPageHeader
        title="Contractors"
        description="Trades you assign maintenance jobs to, with their insurance and registrations."
        actions={
          <AdminEntityDialog
            triggerLabel="Add contractor"
            title="Add contractor"
            description="Create a contractor you can assign jobs to."
          >
            <ContractorForm />
          </AdminEntityDialog>
        }
      />

      <AdminSection title="Contractors">
        {rows.length ? (
          <AdminTable headers={["Name", "Trade", "Email", "Phone", "Checks", "Actions"]}>
            {rows.map((contractor) => (
              <tr key={contractor.id}>
                <td className="px-4 py-3 font-medium">{contractor.name}</td>
                <td className="px-4 py-3">{contractor.trade ? humanize(contractor.trade) : "—"}</td>
                <td className="px-4 py-3">
                  {contractor.email ? (
                    <CopyTextButton value={contractor.email} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {contractor.phone ? (
                    <CopyTextButton value={contractor.phone} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs">
                  <ul className="space-y-0.5">
                    {contractorChecks(contractor).map((l) => (
                      <li key={l.key} className={CHECK_STYLE[l.state]}>
                        {checkText(l)}
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <AdminEntityDialog
                      triggerLabel="Edit"
                      title="Edit contractor"
                      triggerVariant="ghost"
                      triggerSize="sm"
                    >
                      <ContractorForm
                        initial={{
                          id: contractor.id,
                          name: contractor.name,
                          trade: contractor.trade,
                          email: contractor.email,
                          phone: contractor.phone,
                          notes: contractor.notes,
                          accreditations: parseAccreditations(contractor.accreditations),
                        }}
                      />
                    </AdminEntityDialog>
                    <ContractorDeleteButton id={contractor.id} name={contractor.name} />
                  </div>
                </td>
              </tr>
            ))}
          </AdminTable>
        ) : (
          <AdminEmptyState
            title="No contractors yet"
            description="Add your plumbers, electricians and other trades so you can assign jobs to them."
          />
        )}
      </AdminSection>
    </div>
  );
}
