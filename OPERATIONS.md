# MUET Ride deployment and verification

The Vite frontend runs on Vercel. Supabase owns Auth, PostgreSQL, Realtime and the email functions. Use Node 24, run `npm ci`, then `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. Check `npm audit` when updating the lockfile. The scoped npm overrides select patched versions of glob and minimatch for build tooling. Exercise the service worker build and ESLint before changing those overrides. For local frontend work, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in a gitignored environment file and run `npm run dev`.

## Release order

1. Apply the OTP, ride transition and record protection migrations in timestamp order. Check for multiple accepted rides assigned to a single driver before applying the unique index. Match applied versions to the target project's migration history. This repository also contains older migrations created outside the CLI. Do not replay historical migrations against a populated project.
2. Deploy both `verify-otp` and `send-otp-email` with their shared modules. They use server-only Supabase credentials and the existing `GMAIL_USER` and `GMAIL_PASS` secrets. Gmail expects an app password. An optional `OTP_HMAC_SECRET` overrides the server-side signing key. Rotate it on both functions together. Rotation invalidates outstanding codes.
3. Publish the Vite build. Installed versions update through the service worker. If troubleshooting, open the site in a fresh browser session to isolate cached builds.

A code is valid for ten minutes for one normalized student address and one action. A new delivery replaces the previous code. Three incorrect attempts invalidate it. There is a 60-second resend interval and a two-send budget per ten-minute window. The account change runs after single-use consumption, so a failed Auth change requires a new code. Account deletion also requires the signed-in account's access token. Self-service deletion checks at send and verification time for driver mode, open requests and shared ride history. It refuses deletion when any of these are present because the hosted database cascades driver profile deletion to passenger rides. Resolve shared history through support. Reset requests intentionally return a neutral response for unknown addresses.

## Long-idle OTP recovery

OTP state is stored in PostgreSQL, not in an Edge Function's temporary memory. On every new code request, the database removes challenges whose last send was over 24 hours ago before reserving a fresh one. This resets expired codes, attempt counts, and resend limits on the first request after a long idle period; no OTP warm-up job or manual database cleanup is required. The deployed functions respond on demand, but delivery still depends on valid `GMAIL_USER` and `GMAIL_PASS` secrets and a working Gmail app password. Keep the sender account and credentials active, and verify delivery to a controlled MUET mailbox before relying on signups after a long pause.

## Checks

The offline Node suite runs the SQL migrations with a local Auth stub and simulated mail and account operations. It skips the two historical hosted scheduler migrations. It never uses a real project or sends email. The production functions log the failure stage without recipient addresses, codes, passwords or SMTP responses.

For a delivery check, use a dedicated MUET student mailbox you control. Request signup, check the Outlook inbox and spam folder, enter the six digits in the app, and sign in. Check password reset and the resend cooldown on that same test account. Never post the code or password in logs or tickets. Use two separate test accounts for passenger and driver checks. Confirm that an accepted fare matches the winning bid, a second driver cannot take that ride and the driver can complete it. Keep destructive deletion tests in a disposable environment.

## Mobile map and scrolling

Run `npx playwright install chromium` and `npm run test:mobile` to check the production build with a simulated session and map services. To use an installed Chromium executable, set `CHROMIUM_PATH`. The test covers native scrolling, the panel handle, street tile failures and recovery, route selection, and returning from chat.

The interactive map requests visible street tiles from OpenStreetMap. A georeferenced campus overview ships with the app. Its source and regeneration instructions are in [the map data notes](public/maps/README.md).
