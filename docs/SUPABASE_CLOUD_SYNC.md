# Supabase Cloud Sync Setup

Cloud Sync is optional. Local projects and browser export work without Supabase.

## 1. Create and configure Supabase

1. Create a Supabase project.
2. In Project Settings → API, copy the Project URL and anon/public key.
3. In the SQL Editor, run `supabase/schema.sql` from this repository.
4. In Authentication → Providers, enable Email provider / email-password sign-in.
5. Configure the Site URL and allowed redirect URLs for local development and the deployed app. The app's current proxy flow uses email/password tokens directly and does not require a client-side Supabase SDK redirect callback, but Auth still needs the correct project/site settings.

## 2. Environment variables

Add these server environment variables to `.env.local` and Vercel:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key
```

Do not set `SUPABASE_SERVICE_ROLE_KEY`. The application does not need it. Do not prefix either variable with `NEXT_PUBLIC_`.

## 3. Data model and access control

`supabase/schema.sql` creates `public.stickforge_projects` with:

- UUID project ID.
- `user_id` tied to `auth.uid()`.
- Project name and JSONB payload.
- Updated timestamp.

Row Level Security is enabled. SELECT/INSERT/UPDATE/DELETE policies scope rows to the authenticated user. The server proxies the user access token to Supabase REST; it does not use an elevated service-role credential.

## 4. Session security

The auth proxy stores access and refresh tokens in `HttpOnly`, `SameSite=Strict` cookies; cookies are `Secure` in production. POST routes enforce same-origin checks. Access tokens are refreshed near expiration. Rotated tokens are persisted even when a later project operation fails. Confirmed 400/401 authentication failures clear stale cookies; temporary 429/5xx provider errors retain cookies for retry. The Cloud Sync API bounds request sizes and validates `.stickforge` project payloads before persistence.

## 5. User flow

1. Open the Cloud Sync panel.
2. Sign up with email/password or sign in.
3. If email confirmation is enabled, confirm the email and sign in again.
4. Save the current project as a new cloud copy or update the selected cloud copy.
5. Load or delete projects from the list.

Cloud list results contain metadata; the selected project payload is fetched separately. External audio files imported in Audio Timeline remain session-only and are not included in cloud project payloads in this version.

## 6. Security and verification notes

- Never expose the Supabase service-role key in this application.
- Keep RLS enabled even though API calls pass through the server.
- Test with two separate users and verify that each can only list/load/update/delete their own records.
- The repository includes deterministic config, cookie rotation, refresh-failure classification, same-origin and SQL policy contract tests. Those tests do not replace live Supabase end-to-end testing.
- If the project URL or anon key changes, update Vercel environment variables and redeploy.
