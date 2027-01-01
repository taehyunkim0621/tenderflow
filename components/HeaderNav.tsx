import { AuthNav } from "@/components/AuthNav";
import { MobileMenu } from "@/components/MobileMenu";
import { NavLinks } from "@/components/NavLinks";
import { findCurrentOrganisation } from "@/lib/current-organisation";
import { getUnreadCount } from "@/lib/notifications/queries";

// Signed-out visitors have only two links, which fit on any screen. Everyone else gets the
// longer list, folded into a menu on phones.
export async function HeaderNav() {
  const organisation = await findCurrentOrganisation();
  if (typeof organisation === "string") return <AuthNav />;

  return (
    <MobileMenu unread={await getUnreadCount()}>
      <NavLinks />
      <AuthNav />
    </MobileMenu>
  );
}
