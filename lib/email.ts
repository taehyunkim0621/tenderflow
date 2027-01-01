// Sends email through SMTP. Server code only: it reads the mail password.
import nodemailer from "nodemailer";

type Email = {
  to: string;
  subject: string;
  text: string;
};

export async function sendEmail({ to, subject, text }: Email) {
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

  if (!allowed.includes("*") && !allowed.includes(to.toLowerCase())) {
    throw new Error(`${to} is not in EMAIL_ALLOWED_TO.`);
  }

  const port = Number(SMTP_PORT ?? 465);
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465, // encrypted from the start on 465
    auth: isLocal ? undefined : { user: SMTP_USER, pass: SMTP_PASSWORD },
  });

  await transport.sendMail({
    from: { name: "TenderFlow", address: SMTP_USER || "tenderflow@localhost" },
    to,
    subject,
    text,
  });
}
