import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const supabase: SupabaseClient | null = url && key && !url.includes('YOUR_PROJECT')
  ? createClient(url, key)
  : null
export const startDate = import.meta.env.VITE_START_DATE || '2026-01-01'

export type Note = { id: string; text: string; author: string; created_at: string }
export type Mood = { id: string; mood: string; author: string; created_at: string }
export type Memory = { id: string; text: string; author: string; created_at: string }
