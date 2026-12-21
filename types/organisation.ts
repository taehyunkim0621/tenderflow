// A union type: the value must be exactly one of these strings.
export type OrganisationType = "HEAD_CONTRACTOR" | "SUBCONTRACTOR";

export type Organisation = {
  id: string;
  name: string;
  type: OrganisationType;
};
