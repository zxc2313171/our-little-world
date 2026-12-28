# Our Little World — mobile

Native Expo / React Native application for Android and iOS. The existing Vite website at the repository root remains untouched.

## Current implementation

- Dark couple dashboard with mood selector, shared-note UI, room pairing and a small pet interaction.
- Local persistence on the device.
- Supabase anonymous authentication, room membership via the existing `join_room` RPC, shared notes and realtime note updates when Supabase environment variables are configured.
- EAS profiles for Android APK preview and iOS builds.

## Configure Supabase

1. In Supabase Authentication settings, enable **Anonymous Sign-Ins**.
2. Run the repository's `supabase/schema.sql` once in the Supabase SQL Editor.
3. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the cloud workspace environment (or EAS environment). Use the publishable/anon client key only. Never use a service-role or secret key in a mobile app.
4. Restart Expo after setting variables.

Without those settings the app runs in local demo mode. Local notes are not shared across devices.

## Run in Codespaces

```bash
cd mobile
npm install
npx expo start
```

Open the QR code using Expo Go for basic UI preview. Native development-client features and home-screen widgets require a development build.

## Cloud builds

```bash
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build --platform android --profile preview
```

Android preview profile produces an APK. iOS builds and installation require Apple signing and an eligible Apple Developer account.

## Important platform limits

This is an initial mobile MVP, not a finished Widgetable replacement. Native home-screen widgets, push notifications, shared photo storage, location/battery opt-in, music status, and full cross-device pet/memory sync still need native modules and backend work. Android and iOS throttle background widget refresh; second-by-second refresh cannot be promised. Location and battery sharing must remain explicitly opt-in.
