# Vercel Deployment — Personal Mode

## Project settings
- Root Directory: `.` (same folder as `package.json`).
- Framework Preset: Next.js.
- Node.js: `22.x`.
- Install Command: `npm install --no-audit --no-fund`.
- Build Command: `npm run build`.
- Output Directory: leave Next.js default; do not override it with `public`, `out` or a static directory.

## Environment variables
No API key, access code, account/auth or database environment variable is required for personal mode.

Optional non-secret model selectors:
- `GROQ_MODEL` — defaults to `openai/gpt-oss-20b`.
- `OPENROUTER_IMAGE_MODEL` — defaults to `google/gemini-nano-banana-3`.
- `OPENROUTER_VISION_MODEL` — defaults to `google/gemini-3.6-flash`.

Enter actual provider API keys in the app's Settings panel in the browser you use. Do not add provider keys to Vercel environment variables: the personal API routes intentionally do not fall back to server-side billable credentials. Do not use `NEXT_PUBLIC_*` for secrets.

## Deploy steps
1. Generate a real `package-lock.json` using `npm install` on a machine with registry access and commit it.
2. Push the repository to GitHub.
3. Import it into Vercel; set Root Directory `.` and Node `22.x`.
4. Keep the Next.js framework output default.
5. Deploy Preview.
6. Open `/api/health`; it should return model/configuration metadata only and no secret values.
7. Open Settings in your personal browser, enter and verify your Groq key, then save it.
8. Test generation, review, project import/export and a short WebM.
9. Configure optional provider keys only when using image, video or Foley tools.

## Personal-use security model
There is no account or shared access code. Each browser sends the key it entered to the matching same-origin route. Server routes do not persist it and do not use environment-secret fallbacks. A public visitor can open the app, but without their own browser key they cannot use a billable provider through the routes. Keep the browser profile trusted; `localStorage` is readable by same-origin JavaScript and browser-profile users.

## Troubleshooting
- If build fails, read the first actual error in Vercel Build Logs, not only `Command exited with 1`.
- If generation fails, check `/api/health`, the browser's Groq key, selected model and provider quota. Never paste a real key into logs or support messages.
- If export has fewer frames than expected, inspect decoded frame timestamps and actual recording cadence; `captureStream(24)` is a request, not a guarantee.
- If media generation fails, verify the matching optional key and provider account quota. Do not assume Groq key also authorizes OpenRouter, Runway or ElevenLabs.
