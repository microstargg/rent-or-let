# Data Processing Agreement

**DRAFT for solicitor review. Not legal advice.**

This Data Processing Agreement ("DPA") forms part of the Let Flow Customer Terms (the
"Agreement") between:

- **[Agency legal name]**, company number [number], of [address] (the "Customer"); and
- **Northfold Tech Limited**, trading as Let Flow, a company registered in England and Wales with company number 17623115, of Jabel House, Timmy's Lane, Darlington, DL2 2AJ ("Let Flow").

It applies whenever Let Flow processes Customer Personal Data in providing the Services.

## 1. Definitions

1.1 **Data Protection Laws** means the UK GDPR, the Data Protection Act 2018, the Privacy and
Electronic Communications Regulations 2003 and any law that replaces or supplements them, as
amended (including by the Data (Use and Access) Act 2025).

1.2 **Controller**, **Processor**, **Data Subject**, **Personal Data**, **Personal Data Breach**,
**Processing** and **Supervisory Authority** have the meanings given in the UK GDPR.

1.3 **Customer Personal Data** means Personal Data that the Customer, its staff, landlords,
applicants, tenants or contractors enter into, upload to or generate in the Services, including
data submitted through the Customer's agency website.

1.4 **Sub-processor** means a third party Let Flow engages to process Customer Personal Data.

1.5 **Services** means the Let Flow platform, agency websites, tenant and landlord portals and
related support described in the Agreement.

## 2. Roles

2.1 The Customer is the Controller and Let Flow is the Processor of Customer Personal Data.

2.2 The Customer is responsible for having a lawful basis for the Processing, giving privacy
information to Data Subjects, the accuracy of the data it enters, and its own compliance with
Data Protection Laws, including paying the ICO data protection fee.

2.3 Let Flow is a Controller only of the account and billing data it needs to run its
relationship with the Customer, which its own privacy notice covers.

## 3. Let Flow's obligations

Let Flow will:

3.1 process Customer Personal Data only on the Customer's documented instructions, which are the
Agreement, this DPA and the Customer's use of the Services' features, unless UK law requires
otherwise, in which case Let Flow will tell the Customer first unless the law forbids it;

3.2 tell the Customer promptly if it believes an instruction breaks Data Protection Laws;

3.3 make sure everyone authorised to process Customer Personal Data is bound by confidentiality;

3.4 apply the technical and organisational measures in Annex 2;

3.5 assist the Customer, taking into account the nature of the Processing, in responding to Data
Subject requests (access, rectification, erasure, restriction, portability and objection), and
pass to the Customer without undue delay any request it receives directly;

3.6 assist the Customer with security, breach notification, data protection impact assessments
and prior consultation with the ICO, so far as they relate to the Services;

3.7 notify the Customer without undue delay, and in any event within **48 hours**, after becoming
aware of a Personal Data Breach affecting Customer Personal Data, with the information the
Customer reasonably needs to meet its own obligation to report to the ICO within 72 hours;

3.8 make available the information reasonably needed to show compliance with Article 28 UK GDPR
and allow audits under clause 7; and

3.9 not sell Customer Personal Data, and not use it to train AI models or for its own purposes,
except to provide, secure and support the Services and to produce aggregated statistics that do
not identify any person or the Customer.

## 4. Sub-processors

4.1 The Customer gives general authorisation for Let Flow to use the Sub-processors listed in
Annex 3.

4.2 Let Flow will give the Customer at least **30 days'** notice by email before adding or
replacing a Sub-processor. The Customer may object on reasonable data protection grounds within
that period. If the parties cannot resolve the objection, the Customer may end the affected
Services and receive a pro-rata refund of prepaid fees.

4.3 Let Flow will put a written contract in place with each Sub-processor imposing data
protection obligations no less protective than this DPA, and remains liable to the Customer for
each Sub-processor's performance.

## 5. International transfers

5.1 Let Flow will not transfer Customer Personal Data outside the UK unless the transfer is to a
country covered by UK adequacy regulations, or is protected by an appropriate safeguard under
Article 46 UK GDPR, such as the ICO's International Data Transfer Agreement or Addendum, or the
UK Extension to the EU-US Data Privacy Framework where the recipient is certified.

5.2 Annex 3 shows where each Sub-processor processes data and which safeguard applies.

## 6. Return and deletion

6.1 During the Agreement the Customer can export its data using the Services' export tools or
by asking Let Flow for an export in a common machine-readable format.

6.2 Within **30 days** after the Agreement ends, Let Flow will, at the Customer's choice, return
Customer Personal Data and then delete it, or delete it. Copies in backups will be deleted on
the normal backup cycle, within **[35] days**, and kept secure until then. Let Flow may keep
data where UK law requires it, and will protect it under this DPA for as long as it does.

## 7. Audits

7.1 Let Flow will answer the Customer's reasonable written security questionnaires and provide
summaries of relevant Sub-processor certifications (such as SOC 2 or ISO 27001 reports).

7.2 Where that information is not enough to show compliance, or the ICO requires it, the
Customer may carry out an audit on at least 30 days' notice, no more than once a year, during
business hours, at its own cost, and subject to confidentiality.

## 8. Liability

Each party's liability under this DPA is subject to the limits in the Agreement, except that
nothing limits liability that cannot be limited by law. *[Solicitor to confirm whether data
protection liability should have a separate, higher cap.]*

## 9. Order of precedence

If this DPA conflicts with the Agreement, this DPA wins in relation to Customer Personal Data.

---

## Annex 1: Details of processing

| Item | Details |
| --- | --- |
| Subject matter | Providing property management software, agency websites and portals |
| Duration | The term of the Agreement plus the return and deletion period in clause 6 |
| Nature and purpose | Hosting, storing, organising, displaying, transmitting, backing up and deleting data so the Customer can market properties, handle enquiries and applications, manage tenancies, rent, deposits, maintenance, inspections, compliance, complaints and landlord accounts |
| Data subjects | Enquirers and applicants; tenants and occupants; guarantors and referees; landlords; contractors; the Customer's staff; complainants |
| Categories of data | Identity and contact details; addresses; employment and income; application and referencing information; tenancy, rent, deposit and payment records; bank transaction data; landlord bank details; maintenance messages, photos and inspection reports; property compliance certificates; complaints; login and usage records |
| Special category data | Not intended. Data about health or disability may appear in free text (for example a repair request about an adaptation). The Customer should only enter it where needed |
| Criminal offence data | Not intended to be processed |

## Annex 2: Technical and organisational measures

Checked against the code and hosting settings on 3 December 2026. Items marked **[Ben to
confirm]** must be done or checked before signing, because a signed promise that isn't true is
itself a breach.

**Where data lives**

- Databases on Neon in AWS London (`eu-west-2`). Application servers run in Vercel's London region (`lhr1`).
- ID, Right to Rent, renter, certificate, inspection and repair files are kept in a private store
  in London. Staff and portal users reach them only through signed-in requests that check access;
  they never have a public link. Only property marketing photos are public.
- Data is encrypted in transit (HTTPS with HSTS) and at rest by Neon and Vercel.

**Who can see what**

- Each agency's data is kept apart by agency in the database, and can be given its own database.
- Staff, landlord, tenant and contractor access is role based. Every office page and staff API
  checks the role on the server.
- Staff join only through an invite link that matches their email address and expires after 7 days.
  Only agency admins can invite admins or change settings, bank feeds, payouts and exports.
- Passwords are handled by Neon Auth. Resetting a password signs out all other sessions.
- Production access is limited to named Let Flow personnel. Vercel, Neon, GitHub, Resend and the
  domain registrar accounts are protected by multi-factor authentication **[Ben to confirm]**.

**Protecting the service**

- Rate limits on public forms (enquiries, viewings, applications, complaints) and the public API.
  Sign-in attempts are limited by Neon Auth.
- Security headers, including a Content Security Policy, X-Frame-Options, X-Content-Type-Options
  and Permissions-Policy.
- Uploaded images are checked by file content, not just by name.
- Secrets are held in server-side environment variables, never sent to the browser.
- Dependencies are updated and checked for known vulnerabilities (`npm audit`) at each release.
  The last full security review was on 1 December 2026.

**Resilience**

- Neon keeps point-in-time restore history for **[6 hours on the current plan; confirm, or
  upgrade for a longer window]**. Deleted data leaves backups when that window passes.
- The demo system is separate from live agency data.

**Retention and deletion**

- A weekly job applies the retention schedule. It deletes only for agencies that have agreed to
  it in writing, and otherwise reports what it would delete.
- Staff can export, anonymise or erase one person's data to answer data subject requests.

**If something goes wrong**

- A written breach procedure (`breach-procedure.md`), with notice to the Customer within 48 hours
  and a breach log.
- AI features are off unless switched on. When on, they use paid API terms only, and ID and Right
  to Rent documents are never sent to AI.

## Annex 3: Sub-processors

See [sub-processors.md](sub-processors.md), which forms part of this Annex.
