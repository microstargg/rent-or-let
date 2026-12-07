# Data protection impact assessment (DPIA): letting agency on Let Flow

**DRAFT template. Not legal advice.** The agency is the controller and owns this DPIA. Let Flow
has filled in everything it can about the platform; the agency checks it, completes the
**[agency]** parts and signs it. The ICO expects a DPIA when processing is likely to be high
risk. Checking identity and immigration status, holding ID document copies and screening tenants
are on the ICO's list of examples. Based on the ICO's DPIA template.

Agency: **[agency name]** · Completed by: **[name, role]** · Date: **[date]** · Review: yearly,
or when a feature below is switched on.

## 1. What the processing is

The agency uses Let Flow to market property, take enquiries and applications, run Right to Rent
and referencing checks, manage tenancies, rent, deposits, repairs, inspections and compliance,
and pay landlords. This DPIA covers the higher-risk parts:

| Processing | Why higher risk | On for this agency? |
| --- | --- | --- |
| Right to Rent checks and copies of ID documents (passports, visas, share codes) | Immigration status data; identity fraud risk if leaked | Yes |
| Tenant referencing and affordability (income, employment, references, guarantors) | Decides whether someone gets a home | Yes |
| Bank transactions (CSV import or open banking feed) and landlord bank details | Financial data, fraud risk | CSV: yes. Open banking: off |
| AI reading of certificates, invoices and bank statement PDFs | Content sent to a US AI provider | Off (trial). [agency to review before switching on] |
| SMS and email reminders about rent arrears | Could reach the wrong person; sensitive content | Email: [agency]. SMS: off |

## 2. Necessity and proportionality

- **Lawful basis:** Right to Rent checks are a legal obligation (Immigration Act 2014).
  Referencing is a step taken at the applicant's request before a contract. Tenancy management
  is the contract. Arrears reminders are the contract and legitimate interests.
- **Data minimisation:** only the documents the Home Office checklist needs are stored. Online
  share-code checks are preferred over document copies where possible. **[agency]** confirms
  staff don't upload extra documents "just in case".
- **Retention:** Right to Rent evidence until 1 year after the tenancy ends. Unsuccessful
  applicants' data for 6 months. See retention-schedule.md. Let Flow's weekly job can enforce
  this: **[agency to agree to turn deletion on]**.
- **Transparency:** the privacy notice on the agency website and portal explains all of the
  above.
- **Rights:** staff can export or erase one person's data from Let Flow. See
  data-requests-and-complaints.md.
- **Processors:** Let Flow under a signed DPA; its sub-processors are listed in
  sub-processors.md.

## 3. Risks and measures

| Risk to people | Likelihood before | Measures in place | Remaining risk |
| --- | --- | --- | --- |
| ID or Right to Rent document leaked or seen by the wrong person | Possible, severe | Private storage in London, never a public link; staff-only access checked on every request; only admins invite staff; invites expire; files are never sent to AI | Low |
| Staff account taken over | Possible, significant | Invite-only staff; session revoked on password reset; **[agency: strong unique passwords; remove leavers the same day]** | Medium until staff MFA exists |
| Wrong decision about an applicant | Possible, significant | No automated decisions: staff decide. AI is never used for referencing | Low |
| Bank or payment data misused | Remote, severe | Agency admin only; secrets server-side; open banking off | Low |
| Arrears message sent to the wrong person or seen by others | Possible, minimal to significant | Contact details checked on the tenancy; neutral wording that doesn't mention the debt amount in SMS **[agency to check templates]** | Low |
| Data kept too long | Probable, minimal | Retention schedule and weekly job | Low once deletion is turned on |
| Data sent outside the UK | Probable (support and logs), minimal | Databases and files in London; US providers under the UK Extension to the DPF | Low |
| AI provider uses data for training | Remote, significant | Off; paid API terms only when on; ID never sent | Low |

## 4. Outcome

- [ ] Residual risks accepted by **[name, role]** on **[date]**
- [ ] No high residual risk, so no ICO prior consultation is needed
- [ ] Actions: **[e.g. turn on retention deletion; staff password policy; review SMS wording]**

Let Flow will update section 3 when platform measures change (for example, staff MFA), and tell
the agency.
