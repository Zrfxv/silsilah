import nodemailer from "nodemailer";

type Mail = { to: string; subject: string; text: string; html: string };

function from(): string {
  return process.env.MAIL_FROM ?? "Silsilah <no-reply@silsilah.local>";
}

async function sendSmtp(mail: Mail) {
  const user = process.env.SMTP_USER;
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "localhost",
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: false,
    auth: user ? { user, pass: process.env.SMTP_PASS ?? "" } : undefined,
  });
  await transport.sendMail({ from: from(), ...mail });
}

async function sendResend(mail: Mail) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY belum diatur");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: from(), ...mail }),
  });
  if (!res.ok) throw new Error(`Resend gagal: ${res.status}`);
}

export async function sendMail(mail: Mail) {
  if (process.env.MAIL_PROVIDER === "resend") return sendResend(mail);
  return sendSmtp(mail);
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export async function sendPasswordSetupMail(to: string, name: string, token: string) {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const link = `${base}/atur-password/${token}`;
  await sendMail({
    to,
    subject: "Atur kata sandi akun Silsilah Anda",
    text: `Halo ${name},\n\nAkun Silsilah Anda telah dibuat. Atur kata sandi melalui tautan berikut (berlaku 48 jam, sekali pakai):\n${link}\n`,
    html: `<p>Halo ${escapeHtml(name)},</p><p>Akun Silsilah Anda telah dibuat. Atur kata sandi melalui tautan berikut (berlaku 48 jam, sekali pakai):</p><p><a href="${link}">${link}</a></p>`,
  });
}
