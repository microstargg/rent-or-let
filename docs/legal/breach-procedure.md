# Personal data breach procedure

**DRAFT. Not legal advice.** Let Flow's own runbook. A breach is any security incident that
leads to personal data being lost, destroyed, changed, disclosed or accessed without permission.
It includes mistakes, such as an email sent to the wrong landlord, and losing access, such as an
outage that deletes data.

Keep this somewhere you can reach if the platform is down: print it or save it offline.

## The clock

| When | What | Who |
| --- | --- | --- |
| Hour 0 | You become aware of a possible breach. Start the log entry now | Let Flow |
| Within 48 hours | Tell each affected agency what is known, even if not everything is known yet (DPA clause 3.7) | Let Flow |
| Within 72 hours of the **agency** knowing | The agency reports to the ICO if the breach is likely to put people at risk | Agency (Let Flow helps) |
| Without undue delay | The agency tells affected people if the risk to them is high | Agency (Let Flow helps) |
| Within 72 hours | If the breach is of Let Flow's own data (demo leads, customer staff accounts, billing), Let Flow reports to the ICO itself | Let Flow |

## Steps

1. **Contain.** Stop it getting worse: revoke the leaked key or token (Vercel environment
   variables, Neon role password, Resend or Twilio key), block the account, take the page down,
   or recall the email. Rotate secrets you are unsure about.
2. **Preserve evidence.** Save Vercel runtime logs, Neon logs, the email and screenshots before
   they expire. Vercel keeps runtime logs for a short time, so do this first.
3. **Assess.** Which agencies? Which people (tenants, landlords, applicants, staff)? What data
   (ID documents and bank details count as high risk)? How many records? Was it encrypted? Is
   it still exposed?
4. **Tell the agencies** using the template below, by email to their data protection contact
   on the order form, and by phone if ID or bank data is involved.
5. **Fix the cause** and check the fix (a PR with a test where possible).
6. **Log it** in the breach log, even if it turns out not to be reportable.
7. **Review** within two weeks: what would have stopped it, and what changes.

## Message to an agency (template)

> Subject: Data security incident affecting [agency] on Let Flow
>
> On [date/time] we found [what happened, in one or two sentences]. It affected [what data] for
> about [number] [tenants/landlords/applicants]. It [is / is not] still happening. We have
> [what we did to contain it].
>
> As the controller, you may need to report this to the ICO within 72 hours of today. We think
> the risk to the people affected is [low / medium / high] because [reason]. Here is what we know
> so far for your report: [nature, categories and approximate numbers of people and records,
> likely consequences, measures taken]. We will update you by [time].
>
> Contact: [name, phone, email]

## Breach log

Keep this table in this file, or in a private sheet with the same columns. The ICO can ask to see
it.

| # | Date found | What happened | Agencies | People and records affected | Data types | Risk | Agency told (date/time) | ICO told (by whom, date) | People told | Cause and fix | Closed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | | | |

The ICO's breach reporting page: https://ico.org.uk/for-organisations/report-a-breach/
