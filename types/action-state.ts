// What a form's Server Action hands back to the form.
// error = a message to show the user, or null when everything worked.
export type ActionState = {
  error: string | null;
};
