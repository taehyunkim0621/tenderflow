import { createClient } from "@/lib/supabase/server";
import type { Addendum } from "@/types/addendum";

type AddendumRow = {
  id: string;
  number: number | null;
  title: string;
  description: string;
  issued_at: string | null;
  updated_at: string;
  addendum_packages: { trade_package_id: string }[];
};

// One tender's addenda: the issued ones, newest first, and the draft if the caller may see
// it. Row level security returns a draft ONLY to the company that owns the tender.
export async function getAddenda(
  tenderId: string,
): Promise<{ issued: Addendum[]; draft?: Addendum }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("addenda")
    .select(
      "id, number, title, description, issued_at, updated_at, addendum_packages ( trade_package_id )",
    )
    .eq("tender_id", tenderId)
    .order("number", { ascending: false })
    .overrideTypes<AddendumRow[], { merge: false }>();
  if (error) throw new Error(`Could not load addenda: ${error.message}`);

  const all: Addendum[] = data.map((row) => ({
    id: row.id,
    number: row.number ?? undefined,
    title: row.title,
    description: row.description,
    packageIds: row.addendum_packages.map((link) => link.trade_package_id),
    issuedAt: row.issued_at ?? undefined,
    updatedAt: row.updated_at,
  }));
  return {
    issued: all.filter((addendum) => addendum.issuedAt),
    draft: all.find((addendum) => !addendum.issuedAt),
  };
}

// The addenda affecting a package: those naming it, and those for the whole tender.
export function addendaForPackage(addenda: Addendum[], packageId: string) {
  return addenda.filter((a) => a.packageIds.length === 0 || a.packageIds.includes(packageId));
}

// Those of them issued after a quote was submitted (or last confirmed), so the price may
// not allow for them.
export function addendaAfterQuote(
  addenda: Addendum[],
  packageId: string,
  quote?: { submittedAt?: string; confirmedAt?: string },
) {
  const since = quote?.confirmedAt ?? quote?.submittedAt;
  if (!since) return [];
  return addendaForPackage(addenda, packageId).filter(
    (a) => Date.parse(a.issuedAt!) > Date.parse(since),
  );
}
