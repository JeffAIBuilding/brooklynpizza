# Brooklyn Pizza PH

Customer-facing website for Brooklyn Pizza PH in Iloilo.

## Run locally

```bash
pnpm install
pnpm --filter @workspace/brooklyn-pizza-ph run dev
```

## Build

```bash
pnpm install --frozen-lockfile
pnpm --filter @workspace/brooklyn-pizza-ph run build
```

The static site output is written to `artifacts/brooklyn-pizza-ph/dist/public`.

For a Cloudflare Pages build from this repository, use the repository root as
the root directory, the build command above, and
`artifacts/brooklyn-pizza-ph/dist/public` as the build output directory.

## Franchise inquiry email delivery

Franchise inquiries use Resend. They do not use Cloudflare Email Service.

- **Replit preview:** the API server uses the connected Resend integration through
  `@replit/connectors-sdk`; credentials remain server-side.
- **Live Cloudflare Worker:** the Worker calls Resend directly. Add
  `RESEND_API_KEY` as an encrypted **Secret** on the `brooklynpizza` Worker in
  Cloudflare, under **Settings → Variables and Secrets**. The Resend connection
  in Replit does not transfer credentials to Cloudflare.
- Verify `brooklynpizza.ph` under **Domains** in the Resend dashboard. Add the
  DNS records Resend supplies, then wait for verification. Sender verification
  is separate from hosting the website on the domain.
- The sender is configured by `RESEND_FROM` in `wrangler.jsonc`. Use only a sender
  on a verified domain. Recipients are fixed server-side; the applicant's email
  is used as Reply-To, never as the sender.
- Never put API keys in Git, `wrangler.jsonc`, browser code, or chat.
- Publish the updated Worker after configuring its secret. A static-only Pages
  upload will not run the form's API handler.

The form shows its thank-you message only after Resend accepts the email and
returns a message ID. A failure leaves the entered details in place and provides
the shop phone number. Resend acceptance does not itself prove inbox delivery;
check the message's delivery status in Resend when verifying the live setup.

## Business details

The address, phone number, and reported hours currently shown on the site are
based on publicly available listings. Confirm these details and replace them if
they have changed. Menu prices and ingredient descriptions are intentionally
not guessed; customers are directed to call for current information.
