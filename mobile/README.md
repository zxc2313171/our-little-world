# Our Little World — native app

This folder is the native Expo / React Native application. The existing Vite website at the repository root is intentionally kept intact while the mobile app is built.

## Cloud development from Android

Open this repository in GitHub Codespaces on the `native-expo` branch. The dev container automatically creates the Expo TypeScript app in this folder and installs the initial dependencies.

## Planned architecture

- Expo + React Native + TypeScript
- Supabase Auth, Postgres, Row Level Security and Realtime
- EAS cloud builds for Android and iOS
- Native home-screen widgets (Android Glance / iOS WidgetKit) with OS-controlled refresh
- Push notifications for important updates

Widgets cannot be guaranteed to refresh every second: Android and iOS throttle background work to protect battery. The app will show the last update time and refresh when the OS permits or when the app is opened.

## Secrets

Never commit Supabase secret/service-role keys. Use only a public client key in the app's secure build configuration. Do not paste credentials into chat.
