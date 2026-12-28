#!/usr/bin/env bash
set -euo pipefail

if [ ! -f mobile/package.json ]; then
  npx --yes create-expo-app@latest mobile --template blank-typescript
fi

cd mobile
npm install @supabase/supabase-js expo-secure-store expo-dev-client
printf '\nCloud workspace ready. Open the mobile/ folder in the Explorer.\n'
