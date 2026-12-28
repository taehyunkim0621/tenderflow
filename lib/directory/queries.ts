import { pickAllowed, firstValue, type RawParams } from "@/lib/search-params";
import { createClient } from "@/lib/supabase/server";
import { AUSTRALIAN_STATES, type AustralianState } from "@/types/project";
import { TRADES, type Trade } from "@/types/trade-package";

export const PAGE_SIZE = 20; // the same number as in search_subcontractors

export type DirectoryFilters = {
  trade?: Trade;
  state?: AustralianState;
  q?: string; // part of a company name
  page: number;
};

export type ListedSubcontractor = {
  organisationId: string;
  name: string;
  trades: Trade[];
  states: AustralianState[];
  description?: string;
  email?: string;
  phone?: string;
};

// URL values are text anyone can type, so check them before use.
export function parseDirectoryFilters(params: RawParams): DirectoryFilters {
  const page = Number(firstValue(params.page));
  return {
    trade: pickAllowed(TRADES, firstValue(params.trade)),
    state: pickAllowed(AUSTRALIAN_STATES, firstValue(params.state)),
    q: firstValue(params.q)?.trim().slice(0, 200) || undefined,
    page: Number.isInteger(page) && page > 0 && page <= 10_000 ? page : 1,
  };
}

type Row = {
  organisation_id: string;
  name: string;
  trades: Trade[];
  states: AustralianState[];
  description: string | null;
  email: string | null;
  phone: string | null;
  total: number;
};

// Head contractors only: the database function refuses anyone else.
export async function searchSubcontractors(filters: DirectoryFilters) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_subcontractors", {
    p_trade: filters.trade ?? null,
    p_state: filters.state ?? null,
    p_name: filters.q ?? null,
    p_page: filters.page,
  });
  if (error) throw new Error(`Could not search the directory: ${error.message}`);

  const rows = (data ?? []) as Row[]; // "as": tell TypeScript the shape the function returns
  const companies: ListedSubcontractor[] = rows.map((row) => ({
    organisationId: row.organisation_id,
    name: row.name,
    trades: row.trades,
    states: row.states,
    description: row.description ?? undefined,
    email: row.email ?? undefined,
    phone: row.phone ?? undefined,
  }));
  return { companies, total: rows[0]?.total ?? 0 };
}
