// Sends email through SMTP. Server code only: it reads the mail password.
import nodemailer from "nodemailer";

type Email = {
  to: string;
  subject: string;
  text: string;
};

// Opens one connection to the mail server, for sending one or many emails.
// Call close() when finished.
export function openMailer() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, EMAIL_ALLOWED_TO } =
    process.env;

  // The local test inbox on this computer needs no login; every real mail server does.
  const isLocal = SMTP_HOST === "127.0.0.1";

  if (!SMTP_HOST || (!isLocal && (!SMTP_USER || !SMTP_PASSWORD))) {
    throw new Error("Email is not set up: fill in the SMTP values.");
  }

  // A safety net while testing, so a made-up account cannot mail a stranger.
  const allowed = (EMAIL_ALLOWED_TO ?? "")
    .split(",")
    .map((address) => address.trim().toLowerCase());

  const port = Number(SMTP_PORT ?? 465);
  const transport = nodemailer.createTransport({
    pool: true, // keep the connection open between emails, and log in only once
    maxConnections: 1,
    host: SMTP_HOST,
    port,
    secure: port === 465, // encrypted from the start on 465
    auth: isLocal ? undefined : { user: SMTP_USER, pass: SMTP_PASSWORD },
  });

  return {
    async send({ to, subject, text }: Email) {
      if (!allowed.includes("*") && !allowed.includes(to.toLowerCase())) {
        throw new Error(`${to} is not in EMAIL_ALLOWED_TO.`);
      }
      await transport.sendMail({
        from: { name: "TenderFlow", address: SMTP_USER || "tenderflow@localhost" },
        to,
        subject,
        text,
      });
    },
    close() {
      transport.close();
    },
  };
}

// For a single email.
export async function sendEmail(email: Email) {
  const mailer = openMailer();
  try {
    await mailer.send(email);
  } finally {
    mailer.close(); // "finally" runs whether sending worked or not
  }
}
