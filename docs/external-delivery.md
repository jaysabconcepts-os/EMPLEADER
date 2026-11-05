> Current decision: in-app inbox only. External channels, setup notices and
> member email preferences are hidden from the active UI. The composer uses only
> the existing inbox RPC and never calls the external delivery API. The material
> below describes deferred code, not activation instructions for this release.
> Do not apply 040 or configure providers for the inbox-only change.

# Email delivery — simplified first release

Implemented locally, not deployed. The current choice is **email first**;
WhatsApp adapters remain dormant and are not offered by the active composer or
server dispatch endpoint. SMS is not offered.

## Leader and member flow

- Member inbox is selected automatically. Leaders can also select Email when the
  server is configured. The technical inbox/permission notice has been removed.
- Email updates use members’ saved email addresses automatically. Community
  registration explains that community updates may be emailed. No separate
  recipient opt-in form or confirmation step is required for email updates.
- Invalid addresses and explicit email opt-outs are skipped. Leaders can record
  a request to stop under Members → Platform access → Email preferences. Opt-outs
  are checked again immediately before a queued job is claimed.
- Inbox permissions remain enforced by the existing backend. Email delivery is
  independent of whether a recipient has portal access.
- Delivery history shows pending, submitted to provider, failed, skipped, or
  unknown attempts. Submission does not prove receipt. No real external messages
  have been sent by the agent.

## Required activation steps

1. Verify an owned sending domain in Resend and choose a permitted From address.
   A Vercel subdomain alone is not an owned email-sending domain.
2. Configure these private variables in Vercel Production (never put them in a
   `VITE_` variable or share their values in chat):
   - `RESEND_API_KEY`
   - `RESEND_FROM`
   - `SUPABASE_SERVICE_ROLE_KEY`
   Existing `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` remain required.
3. Apply the current `supabase/review/040_external_delivery.sql` once, then run
   `041_external_delivery_audit.sql`. Do not rerun older migrations. Live inspection
   confirmed that 040 is not installed and the agent connection is read-only.
4. Deploy the coordinated frontend and `/api/delivery` Vercel function. Its SPA
   rewrite excludes `/api/`. The ordinary Vite server does not run that function.
5. Send to a designated test member and confirm real receipt before bulk use.

## Queue and provider boundaries

The endpoint verifies the caller’s session and community authority before creating
an elevated service client. Recipient addresses are resolved by checked SQL;
arbitrary browser-supplied addresses are ignored. RLS protects the raw queue.
Resend requests use per-job idempotency keys. Interrupted attempts are recorded as
unknown and are never automatically resent. Reconcile with the provider before
sending replacements. Stale processing jobs can be reconciled via the delivery
panel. Jobs are processed in five-recipient batches while the page is open, up to
100 per send; use Continue sending emails to resume remaining jobs.

This is outbound email delivery. Email replies, bounce/receipt webhooks, a public
unsubscribe endpoint, and autonomous scheduled sending are not connected. Member
opt-out requests can be recorded by leaders. Existing inbox replies remain intact.

## Deferred WhatsApp

Meta WhatsApp Cloud API support remains in isolated adapters and migration code,
but the HTTP endpoint processes email only. Future activation needs a WhatsApp
Business account, approved template and verified recipient permission. It is not
required for this email release and no WhatsApp credentials are requested now.

## Validation

68 automated tests, lint and production build pass. Tests use synthetic in-memory
PostgreSQL records and mocked provider calls; they cover automatic saved-address
email selection, opt-out withdrawal before sending, scoped authorization, queue
claiming, request payloads, provider acceptance, ambiguous failures and secret-safe
errors. Real provider receipt, live concurrency and browser interaction remain
untested. Production remains unchanged.

Official Resend references:
- https://resend.com/docs/api-reference/emails/send-email
- https://resend.com/docs/dashboard/emails/idempotency-keys
