import type { Notification } from "@/lib/notifications/queries";

// The sentence for each kind, used on the Notifications page and in emails.
// "Pick" makes a smaller type out of a bigger one: only the fields the sentence needs.
export type HeadlineFields = Pick<
  Notification,
  "kind" | "headContractorName" | "projectName" | "packageName" | "addendumNumber" | "companyName"
>;

// A "switch" picks the line that matches the value.
export function headline(item: HeadlineFields): string {
  const { headContractorName: builder, projectName: project, packageName } = item;
  switch (item.kind) {
    case "ADDENDUM":
      return `${builder} issued Addendum ${item.addendumNumber} on ${project}`;
    case "QUESTION_ASKED":
      return `You have a new question on ${project}`;
    case "QUESTION_ANSWERED":
      return `${builder} answered a question on ${project}`;
    case "INVITED":
      return `${builder} invited you to quote ${packageName} on ${project}`;
    case "AWARDED":
      return `${builder} awarded you ${packageName} on ${project}`;
    case "PLEASE_ACCEPT":
      return `${builder} offered you ${packageName} on ${project}. Accept or decline`;
    case "NOT_SELECTED":
      return `You were not selected for ${packageName} on ${project}`;
    case "AWARD_WITHDRAWN":
      return `${builder} withdrew your award of ${packageName} on ${project}`;
    case "TENDER_LOST":
      return `${builder}'s tender for ${project} was unsuccessful`;
    case "AWARD_ACCEPTED":
      return `${item.companyName} accepted ${packageName} on ${project}`;
    case "AWARD_DECLINED":
      return `${item.companyName} declined ${packageName} on ${project}`;
  }
}
