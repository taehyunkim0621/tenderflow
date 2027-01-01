// Sends one test email to your own TenderFlow Gmail address.
//   node --env-file=.env.local scripts/send-test-email.mjs
import { sendEmail } from "../lib/email.ts";

const to = process.env.SMTP_USER;

await sendEmail({
  to: to ?? "",
  subject: "TenderFlow test email",
  text: "If you can read this, TenderFlow can send email.",
});
console.log(`Sent to ${to}`);
