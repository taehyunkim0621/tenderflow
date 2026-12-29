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

export type PastProject = {
  id: string;
  name: string;
  client: string;
  location: string;
  value?: number;
  yearCompleted?: number;
  description: string;
  updatedAt: string;
};

export type Branding = {
  colour?: string; // missing = the template's own colour
  logo?: { fileName: string; url?: string }; // url is a short-lived link to the private file
};

// Row level security returns only the caller's own company's rows.
export async function getCompanyDetails(organisationId: string) {
  const supabase = await createClient();
  const [profile, people, projects, logo] = await Promise.all([
    supabase.from("company_profiles").select("*").eq("organisation_id", organisationId).maybeSingle(),
    supabase.from("key_people").select("*").eq("organisation_id", organisationId).order("name"),
    // Newest work first; projects with no year go last.
    supabase.from("past_projects").select("*").eq("organisation_id", organisationId)
      .order("year_completed", { ascending: false, nullsFirst: false })
      .order("name"),
    supabase.from("company_logos").select("storage_path, file_name").eq("organisation_id", organisationId).maybeSingle(),
  ]);
  const failed = profile.error ?? people.error ?? projects.error ?? logo.error;
  if (failed) throw new Error(`Could not load your company details: ${failed.message}`);

  const row = profile.data;
  const branding: Branding = { colour: row?.brand_colour ?? undefined };
  if (logo.data) {
    const link = await supabase.storage.from("company-logos").createSignedUrl(logo.data.storage_path, 60 * 60);
    if (link.error) throw new Error(`Could not link your logo: ${link.error.message}`);
    branding.logo = { fileName: logo.data.file_name, url: link.data.signedUrl };
  }
  return {
    branding,
    projects: projects.data!.map((project): PastProject => ({
      id: project.id,
      name: project.name,
      client: project.client ?? "",
      location: project.location ?? "",
      value: project.value ?? undefined,
      yearCompleted: project.year_completed ?? undefined,
      description: project.description ?? "",
      updatedAt: project.updated_at,
    })),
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
