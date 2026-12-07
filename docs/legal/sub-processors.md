# Let Flow sub-processors

**DRAFT. Not legal advice.** This is Annex 3 of the Data Processing Agreement and the public
list for agencies. It was checked against the code (`microstargg/rent-or-let` main, commit
ffb163f) and the hosting settings on 3 December 2026.

Before publishing, accept each provider's DPA (most are click-through in the account settings)
and tick the "DPA accepted" column.

## Active

| Provider | What it does for Let Flow | Personal data involved | Where data is stored | Transfer safeguard | DPA accepted |
| --- | --- | --- | --- | --- | --- |
| Vercel Inc. | Hosts the office system, portals and agency websites; stores files (Vercel Blob); keeps request logs | All Customer Personal Data in transit; uploaded files (ID and Right to Rent documents, certificates, inspection and repair photos, email attachments) | Functions run in London (`lhr1`). The private file store (`letflow-private`) is in London. The public file store holds property photos only: [confirm region]. Request logs and support staff are in the USA | UK Extension to the EU-US Data Privacy Framework (DPF); Vercel DPA | [ ] |
| Neon Inc. (Databricks) | Postgres databases and sign-in (Neon Auth) | All structured Customer Personal Data; login accounts | AWS London (`eu-west-2`) for both live databases | Data at rest stays in the UK. Support access from the USA is covered by Neon's DPA and the DPF | [ ] |
| Resend Inc. | Sends email (invites, notices, statements, reminders) and receives replies to job and ticket emails | Names, email addresses, email content and attachments | [confirm: USA, or the EU region if chosen] | UK Extension to the DPF; Resend DPA | [ ] |

## Used only when switched on

| Provider | What it does | Personal data involved | Where | Safeguard | Status on 3 Dec 2026 |
| --- | --- | --- | --- | --- | --- |
| Twilio Inc. | Sends text messages (arrears reminders, viewing confirmations, access notices, bulk messages) when an agency turns SMS on | Recipient's mobile number, name and message text | USA | UK Extension to the DPF; Twilio DPA | Code ready, not configured in production |
| Google LLC (Gemini API) | AI features: drafts listing descriptions and repair replies, and reads certificates, contractor invoices and PDF bank statements | Property details; repair ticket text; the content of the certificate, invoice or statement (names, addresses, payment details). ID and Right to Rent documents are never sent | USA / global | Google Cloud DPA; UK Extension to the DPF. **Paid API only.** Google's free tier may use prompts to improve its products and is not allowed for UK users | Off everywhere (`AI_FEATURES_ENABLED` is not set). Each agency can also turn document reading off |
| Stripe Payments UK Ltd | Card payments, when an agency takes rent or fees by card | Payer's name, email and amount. Card details go straight to Stripe | UK / USA | Stripe DPA; UK Extension to the DPF | Not configured in production |
| Enable Banking Oy | Open banking feed of the agency's bank account | Bank transactions, including names and payment references | Finland (EU, covered by UK adequacy) | UK adequacy regulations for the EEA | Off everywhere |
| Ministry of Housing EPC register | Looks up energy certificates | Property address only | UK | Public data | Active; receives no personal data beyond the address |

## Not sub-processors

Rightmove and OnTheMarket listing feeds act for the agency under the agency's own contract with
each portal, so they are not on this list.

## Keeping this list current

Any new service that receives Customer Personal Data must be added here, and agencies must get
30 days' notice before it is used (DPA clause 4.2). Turning on Twilio, Google AI, Stripe or
Enable Banking for an agency that hasn't seen this list counts as a change, so send the notice
first.
