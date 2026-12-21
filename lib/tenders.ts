import { organisations } from "@/lib/mock/organisations";
import { projects } from "@/lib/mock/projects";
import { tenders } from "@/lib/mock/tenders";
import { tradePackages } from "@/lib/mock/trade-packages";
import type { Organisation } from "@/types/organisation";
import type { Project } from "@/types/project";
import type { Tender } from "@/types/tender";
import type { TradePackage } from "@/types/trade-package";

// A Tender plus the records it points to, ready for a page to display.
// "&" means "all of Tender's fields AND these extra ones".
export type TenderWithDetails = Tender & {
  project: Project;
  headContractor: Organisation;
  tradePackages: TradePackage[];
};

// What the noticeboard shows: tenders that are open for quotes.
// Drafts, closed, awarded and cancelled tenders are left out on purpose.
export async function getNoticeboardTenders(): Promise<TenderWithDetails[]> {
  return tenders
    .filter((tender) => tender.status === "OPEN")
    .map((tender) => {
      const project = projects.find((p) => p.id === tender.projectId);
      const headContractor = organisations.find(
        (o) => o.id === tender.headContractorId,
      );

      // A missing record means the mock data is broken, so fail loudly.
      if (!project || !headContractor) {
        throw new Error(`Tender ${tender.id} points at a missing project or organisation`);
      }

      return {
        ...tender,
        project,
        headContractor,
        tradePackages: tradePackages.filter((pkg) => pkg.tenderId === tender.id),
      };
    });
}
