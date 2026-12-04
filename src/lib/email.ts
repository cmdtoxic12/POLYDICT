import { Resend } from "resend";

type EmailInput = { to: string; subject: string; text: string; html?: string; replyTo?: string };

export function renderActionEmail(input: { heading: string; name: string; message: string; button: string; url: string; note: string }) {
  const safeUrl = new URL(input.url);
  if (safeUrl.protocol !== "https:" && safeUrl.protocol !== "http:") throw new Error("Email action URL must use HTTP or HTTPS.");
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
  const url = escapeHtml(safeUrl.toString());
  const heading = escapeHtml(input.heading);
  const name = escapeHtml(input.name || "there");
  const message = escapeHtml(input.message);
  const button = escapeHtml(input.button);
  const note = escapeHtml(input.note);
  return `<!doctype html><html lang="en"><body style="margin:0;background:#f4f7f5;font-family:Arial,Helvetica,sans-serif;color:#202923"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #e4ebe6;border-radius:16px"><tr><td style="padding:32px"><p style="margin:0 0 18px;color:#087a55;font-size:13px;font-weight:bold;letter-spacing:2px">POLYDICT</p><h1 style="margin:0 0 16px;font-size:24px;line-height:1.3">${heading}</h1><p style="margin:0 0 20px;font-size:16px;line-height:1.6">Hello ${name}, ${message}</p><p style="margin:0 0 22px"><a href="${url}" style="display:inline-block;padding:14px 22px;border-radius:10px;background:#087a55;color:#fff;text-decoration:none;font-weight:bold">${button}</a></p><p style="margin:0 0 8px;color:#59645d;font-size:13px;line-height:1.5">If the button doesn’t open, copy and paste this link into your browser:</p><p style="margin:0 0 20px;overflow-wrap:anywhere;font-size:13px;line-height:1.5"><a href="${url}" style="color:#087a55">${url}</a></p><p style="margin:0;color:#758078;font-size:12px;line-height:1.5">${note}</p></td></tr></table></td></tr></table></body></html>`;
}

export async function sendProjectEmail(input: EmailInput) {
  if (!process.env.RESEND_API_KEY) return { sent: false as const, reason: "not_configured" };
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: process.env.EMAIL_FROM || "PolyDict <onboarding@resend.dev>",
      to: input.to,
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
      ...(input.replyTo ? { replyTo: input.replyTo } : {}),
    });
    if (error) {
      console.error("Resend delivery failed:", error);
      return { sent: false as const, reason: "delivery_failed" };
    }
    return { sent: true as const, id: data?.id };
  } catch (error) {
    console.error("Resend request failed:", error);
    return { sent: false as const, reason: "delivery_failed" };
  }
}
