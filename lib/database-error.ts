// When a database function says no, what may we show the person?
//
// P0001 is Postgres's code for "an exception raised by our own function". We wrote those
// messages for people to read. Any other error is a fault: its text could reveal how the
// database is built, so it is thrown (and logged on the server) instead of shown.
export function userMessage(
  error: { code?: string; message: string },
  failure: string, // for the log, e.g. "Could not start the upload"
): string {
  if (error.code === "P0001") return error.message;
  throw new Error(`${failure}: ${error.message}`);
}
