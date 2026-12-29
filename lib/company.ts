import { createClient } from "@/lib/supabase/server";

export type CompanyProfile = {
  abn: string;
  acn: string;
  address: string;
  phone: string;
  email: string;
  directors: string;
  signatory: string;
  updatedAt?: string; // missing = never saved. The form sends it back.
};

export type KeyPerson = {
  id: string;
  name: string;
  position: string;
  qualifications: string;
  experience: string;
  updatedAt: string;
};

// Row level security returns only the caller's own company's rows.
export async function getCompanyDetails(organisationId: string) {
  const supabase = await createClient();
  const [profile, people] = await Promise.all([
    supabase.from("company_profiles").select("*").eq("organisation_id", organisationId).maybeSingle(),
    supabase.from("key_people").select("*").eq("organisation_id", organisationId).order("name"),
  ]);
  const failed = profile.error ?? people.error;
  if (failed) throw new Error(`Could not load your company details: ${failed.message}`);

  const row = profile.data;
  return {
    profile: {
      abn: row?.abn ?? "",
      acn: row?.acn ?? "",
      address: row?.address ?? "",
      phone: row?.phone ?? "",
      email: row?.email ?? "",
      directors: row?.directors ?? "",
      signatory: row?.signatory ?? "",
      updatedAt: row?.updated_at ?? undefined,
    } satisfies CompanyProfile,
    people: people.data!.map((person): KeyPerson => ({
      id: person.id,
      name: person.name,
      position: person.position,
      qualifications: person.qualifications ?? "",
      experience: person.experience ?? "",
      updatedAt: person.updated_at,
    })),
  };
}
