// There is no login yet, so we pretend one subcontractor is signed in.
// Every page asks THIS function who the user is, so when real authentication
// arrives only this file changes (it will read the signed-in user's session).
//
// It is async because reading a real session is async. Callers already
// `await` it, so they won't need to change.
export async function getCurrentSubcontractorId(): Promise<string> {
  return "org-brightspark"; // Bright Spark Electrical
}
