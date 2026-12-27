import { redirect } from "next/navigation";
import { getCurrentOrganisation, homePathFor } from "@/lib/current-organisation";

// GET /home -> the signed-in user's first page. proxy.ts sends people here when they are
// already logged in, because it does not know which kind of company they belong to.
export async function GET() {
  const organisation = await getCurrentOrganisation();
  redirect(homePathFor(organisation.type));
}
