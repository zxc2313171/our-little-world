# Our Little World ♡

A shared private space for a small group (up to four members), with live status, a collaborative canvas, co-op pet, music/distance notes, and a shared wishlist.

## Stack
- React + TypeScript + Vite (web/PWA MVP)
- Supabase Auth (anonymous sessions), PostgreSQL + Row Level Security, Realtime
- Vercel deployment from GitHub

## Supabase setup

1. Create/use the Supabase project and set these Vercel environment variables for Production, Preview and Development:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` (the public anon/publishable key only)
2. In Supabase Dashboard open **Authentication → Sign In / Providers** and enable **Anonymous Sign-Ins**.
3. Open **SQL Editor**, run the full script at [supabase/schema.sql](./supabase/schema.sql).
4. Redeploy the Vercel project after changing environment variables.
5. On each device, open the app and enter the same shared room code and a display name. Use a hard-to-guess code; do not use a password or personal identifier as the room code.

The schema uses authenticated room membership and RLS. Members can only read/write data for rooms they joined; each room supports up to four members. Anonymous Auth users are still authenticated Supabase users with a persistent session on that device.

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set the Supabase URL and public anon/publishable key in `.env.local`. Without them the app runs in local demo mode and does not sync between devices.

## Security notes
- Never put a Supabase `service_role` key or secret key in browser code or Vercel `VITE_*` variables.
- The room code is an invite secret. Share it only with people you intend to join.
- Precise location, battery telemetry, and third-party music integrations are not collected by this browser MVP.
- Native Android/iOS home-screen widgets and push notifications require a separate Expo/native implementation.
