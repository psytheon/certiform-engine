# certiform

**QR-gated attendance forms and verifiable PDF certificates for in-person events.**

Participants scan a QR code shown on the projector, fill in a short form, and immediately get a
personal participation certificate (PDF, by download and e-mail) with its own verification code.
The QR code rotates every 30 seconds, so only people in the room can sign in; a photo of the code
shared in a group chat stops working almost at once.

![Sample certificate](docs/images/certificate.png)

> 🇹🇷 **Türkçe özet:** certiform, yüz yüze etkinlikler için QR ile katılım formu ve doğrulanabilir
> PDF katılım sertifikası sistemidir. Projeksiyondaki QR 30 saniyede bir değişir, bu yüzden formu
> sadece salondakiler doldurabilir. Katılımcı formu gönderince sertifikasını hemen indirir ve
> e-postayla da alır; sertifikadaki QR/kod ile herkes belgenin gerçek olduğunu doğrulayabilir.
> Etkinlik günü için Windows'ta çift tıklamalı bir kontrol paneli ve Türkçe bir operatör el kitabı
> (`docs/RUNBOOK.md`) vardır.

## Features

- **Rotating QR gate** – HMAC-signed tokens per 30-second slot; scanning opens a short signed session
  for the form. Optional spoken event code and Cloudflare Turnstile as extra layers.
- **Projector screen** – full-screen QR page that turns itself on at the form's opening time and off
  at closing time. Each event has its own projector key, kept out of the address bar.
- **Config-driven forms** – events are TypeScript files validated with Zod: sections, conditional
  sections (`showIf`), text / e-mail / select / multi-select / rating / consent fields.
- **PDF certificates** – rendered with `pdf-lib` from JSON templates (designer artwork or the built-in
  vector design), with automatic text fitting, Turkish casing and dative suffixes (`Ayşe’ye`), an
  optional speaker column and a verification QR code.
- **Verification** – every certificate has a code; `/v/<code>` shows who received it for which event.
- **E-mail** – certificate sent via Gmail SMTP; failed sends can be retried from the CLI.
- **Membership sign-up** – optional club-membership section, stored once per person.
- **Event-day operations** – CLI scripts and a double-click Windows control panel: health check, live
  counter, extend or close the form, emergency switches, CSV/Excel export, re-send e-mails, fix a name.
- **Privacy by design** – Postgres with row-level security and no public access; only the server
  holds the service key. IP addresses are stored only as salted hashes. KVKK/GDPR consent page included.

Used in production by a university student community for its event series.

## Tech stack

Next.js 16 (App Router, Cache Components) · TypeScript · Supabase (Postgres) · pdf-lib ·
Nodemailer · Zod · Tailwind CSS · Vitest · deployed on Vercel.

## Quick start

Requirements: Node.js 20+, a free [Supabase](https://supabase.com) project, a Gmail account with an
[app password](https://support.google.com/accounts/answer/185833).

```bash
git clone https://github.com/psytheon/certiform-engine.git && cd certiform-engine
npm install

# 1. Database: run supabase/migrations/*.sql in order in the Supabase SQL editor
# 2. Secrets: prints fresh random values for .env.local
node scripts/gen-secrets.mjs
cp .env.example .env.local   # then fill in Supabase, Gmail and the generated secrets

# 3. Run with the always-open demo event
CERTIFORM_DEMO=1 npm run dev                  # PowerShell: $env:CERTIFORM_DEMO=1; npm run dev
npm run ops:present -- --event demo           # opens the projector screen with the QR
```

Scan the QR with your phone (same network, or deploy first) and fill in the form.

```bash
npm test             # unit + route tests
npm run typecheck
npx tsx scripts/render-sample.ts default   # renders out/sample.pdf
```

## Make it yours

| What | Where |
| --- | --- |
| Organisation name, page titles, PDF file name | `src/site.config.ts` |
| Your events | copy `events/example.ts`, then list it in `events/site.ts` |
| Certificate design | `templates/<id>/` – see [`templates/README.md`](templates/README.md) |
| Event-day procedures | [`docs/RUNBOOK.md`](docs/RUNBOOK.md) (Turkish) |

An event file sets the title, speaker, place, the form's opening and closing times, the QR settings,
the form fields and what happens after submission (certificate, e-mail, membership).

## How the QR gate works

1. The projector page asks the server for the current token: `slot.HMAC(QR_SECRET, event, slot)`,
   where `slot = floor(now / 30s)`.
2. The QR encodes `/e/<event>/enter?t=<token>`. The server accepts the current and previous slot,
   then sets a signed, short-lived session cookie for that event and redirects to the form.
3. The form submission is only accepted with a valid session cookie, inside the event's time window,
   and once per e-mail address per event.

## License

[MIT](LICENSE)
