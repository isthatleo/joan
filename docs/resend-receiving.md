# Resend receiving for `billing@joanhealth.tech`

The app is wired to receive billing replies through Resend. The remaining setup lives in the Resend Dashboard and DNS because the signing secret and DNS records are account-specific.

## 1. Enable receiving on the verified domain

1. Open Resend → Domains → `joanhealth.tech`.
2. Confirm the domain is verified for sending.
3. Enable **Receiving**.
4. Copy the Resend-provided **MX record** and add it to DNS for `joanhealth.tech`.
5. Wait for Resend to verify the MX record.

Do not remove existing MX records unless you are replacing them with the full Resend-recommended set.

## 2. Create the receiving webhook

1. Open Resend → Webhooks → Add webhook.
2. Endpoint:

   ```text
   https://joanhealth.tech/api/resend/email-received
   ```

3. Subscribe to:

   ```text
   email.received
   ```

4. Copy the webhook signing secret.
5. Add it to Vercel (and any local environment that needs to test webhooks):

   ```bash
   npx vercel env add RESEND_RECEIVING_WEBHOOK_SECRET production --sensitive
   npx vercel env add RESEND_RECEIVING_WEBHOOK_SECRET preview --sensitive
   ```

The route also accepts `RESEND_WEBHOOK_SECRET` as a fallback name.

## 3. Sender identity

All outbound email uses the display name `Joan HealthCare`. Billing email is forced to:

```text
Joan HealthCare <billing@joanhealth.tech>
```

This is enforced in `lib/email/sender.ts` and `lib/email/send-email.ts`; callers cannot override it with a `from` value.

## Security notes

- The webhook signature is verified against the raw request body.
- The handler stores only short metadata hashes and counts, never raw email bodies, subjects, headers, attachments or PHI.
- An inbound email address is never treated as authorization for tenant or platform access.
