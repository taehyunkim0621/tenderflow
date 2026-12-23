// A person at a head contractor that subcontractors can contact. Not a login.
export type Contact = {
  id: string;
  name: string;
  jobTitle?: string;
  email: string;
  phone?: string;
};
