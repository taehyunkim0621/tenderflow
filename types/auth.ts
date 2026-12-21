// What a login/signup form gets back from its Server Action.
// We return what the visitor typed (never the password) so the fields
// are not wiped when there is an error.
export type AuthFormState = {
  error: string | null;
  email: string;
  companyName: string;
};
