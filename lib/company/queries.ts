import { createClient } from "@/lib/supabase/server";
import type { AustralianState } from "@/types/project";
import type { Trade } from "@/types/trade-package";

export type SubcontractorProfile = {
  trades: Trade[];
  states: AustralianState[];
  description?: string;
  email?: string;
  phone?: string;
  listed: boolean; // shown in the head contractors' directory
  updatedAt: string;
};

// The signed-in company's own profile, or undefined if it has never been saved.
export async function getProfile(organisationId: string): Promise<SubcontractorProfile | undefined> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subcontractor_profiles")
    .select("trades, states, description, email, phone, listed, updated_at")
    .eq("organisation_id", organisationId)
    .maybeSingle();
  if (error) throw new Error(`Could not load your company profile: ${error.message}`);
  if (!data) return undefined;

  return {
    // An array of a database enum can arrive as "{A,B}" text or as a list: accept both.
    trades: toList<Trade>(data.trades),
    states: toList<AustralianState>(data.states),
    description: data.description ?? undefined,
    email: data.email ?? undefined,
    phone: data.phone ?? undefined,
    listed: data.listed,
    updatedAt: data.updated_at,
  };
}

function toList<T extends string>(value: T[] | string): T[] {
  return Array.isArray(value) ? value : (value.slice(1, -1).split(",").filter(Boolean) as T[]);
}
