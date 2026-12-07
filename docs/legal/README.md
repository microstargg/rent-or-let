# Legal and data protection drafts

**Status: DRAFT. Not legal advice. Have a UK solicitor review every document here before it is
signed, published or relied on.**

Let Flow hosts personal data for letting agencies: applicants, tenants, landlords, contractors
and staff. Under UK GDPR each agency is the **controller** of that data and Let Flow is its
**processor**. UK GDPR Article 28 says a controller may only use a processor under a written
contract with specific terms, so every agency on the platform needs a signed agreement that
includes a data processing agreement before live data goes in.

| Document | Who it is for | Where it goes |
| --- | --- | --- |
| [customer-terms.md](customer-terms.md) | Agencies that subscribe to Let Flow | Signed at onboarding, linked from letflow.app |
| [data-processing-agreement.md](data-processing-agreement.md) | Agencies (controller) and Let Flow (processor) | Schedule to the customer terms, signed together |
| [sub-processors.md](sub-processors.md) | Agencies, to see who Let Flow uses | Annex 3 of the DPA, and a public page on letflow.app |
| [letflow-privacy-notice.md](letflow-privacy-notice.md) | Visitors to letflow.app and agency staff who hold accounts | `/legal/privacy` on letflow.app |
| [retention-schedule.md](retention-schedule.md) | Agencies, and the platform's retention job | Shared with agencies at onboarding |
| [pms-order-form.md](pms-order-form.md) | PMS: the one page that, with the terms and DPA, makes the contract | Fill in, sign with PMS |
| [ropa.md](ropa.md) | Let Flow's record of processing (Article 30), as controller and processor | Kept by Let Flow; ICO can ask for it |
| [breach-procedure.md](breach-procedure.md) | Let Flow's breach runbook, agency notice template and breach log | Kept offline by Let Flow |
| [data-requests-and-complaints.md](data-requests-and-complaints.md) | Agencies and Let Flow: subject access, erasure and data protection complaints | Shared with agencies at onboarding |
| [dpia-template.md](dpia-template.md) | Agencies: DPIA for ID, Right to Rent, referencing, bank data and AI | Agency completes and signs |

Each agency site already has a privacy notice at `/legal/privacy` (apps/site) built from the
agency's own details in `tenants/<slug>/site.ts`. Fill in `site.legal` (company number, ICO
registration number, privacy inbox) for each agency so it appears on the notice.

## Still to do by Let Flow (not code)

- Redo the ICO fee self-assessment for Northfold Tech Limited (the earlier no-fee result was for Ben as a sole trader). Pay the fee if it says so and add the number everywhere.
- Fill in the privacy email (the entity is Northfold Tech Limited, company number 17623115, registered office Jabel House, Timmy's Lane, Darlington, DL2 2AJ), then sign the order form, terms and DPA with PMS.
- Accept the Vercel, Neon and Resend DPAs (and Twilio, Google, Stripe before turning them on).
- Turn on multi-factor sign-in for Vercel, Neon, GitHub, Resend and the domain registrar.
- Ask PMS for their legal name, ICO number and privacy email, and add them to `tenants/pms/site.ts` under `site.legal`.
- Have a solicitor review the customer terms and DPA (liability cap; contracting entity is Northfold Tech Limited).

## Placeholders

Text in `[square brackets]` must be filled in, for example `[ICO registration number]`.
