const nodemailer = require('nodemailer');
const config = require('../config/config');

const resendKey = () => process.env.RESEND_API_KEY;
const smtpConfigured = () => Boolean(config.email.user && config.email.pass);
const isConfigured = () => Boolean(resendKey()) || smtpConfigured();

let transporter = null;
const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.email.host,
      port: config.email.port,
      secure: config.email.port === 465,
      auth: { user: config.email.user, pass: config.email.pass },
    });
  }
  return transporter;
};

// Without a provider: fail loudly in production, log to the console in development.
const assertConfiguredOrStub = (logLine) => {
  if (isConfigured()) return false;
  if (config.env === 'production') throw new Error('Email delivery is not configured (RESEND_API_KEY or SMTP_USER / SMTP_PASS)');
  console.info(`[Email stub] ${logLine}`);
  return true;
};

const sendViaResend = async ({ to, subject, html }) => {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `Panchalii <${config.email.from}>`, to: [to], subject, html }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`Resend ${res.status}: ${body.message || res.statusText}`);
  }
};

const layout = (heading, bodyHtml) => `<!doctype html><html><body style="margin:0;background:#F5F0E8;padding:32px 16px;font-family:Helvetica,Arial,sans-serif;color:#192619">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #E6DCC8">
<tr><td style="background:#192619;padding:24px;text-align:center;color:#C9A96E;font-family:Georgia,serif;font-size:22px;letter-spacing:6px">PANCHALII</td></tr>
<tr><td style="padding:32px 28px"><h1 style="margin:0 0 16px;font-family:Georgia,serif;font-weight:normal;font-size:24px">${heading}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:16px 28px 28px;font-size:12px;color:#7A7A6A">Panchalii — handcrafted sarees. If you didn't request this, you can ignore this email.</td></tr>
</table></body></html>`;

const send = async ({ to, subject, html }) => {
  if (assertConfiguredOrStub(`to=${to} subject="${subject}"`)) return;
  if (resendKey()) return sendViaResend({ to, subject, html });
  await getTransporter().sendMail({ from: `"Panchalii" <${config.email.from}>`, to, subject, html });
};

const sendOtp = async (email, otp) => {
  if (assertConfiguredOrStub(`OTP ${otp} for ${email}`)) return;
  await send({
    to: email,
    subject: `${otp} is your Panchalii verification code`,
    html: layout('Your verification code', `<p style="font-size:15px;line-height:1.6">Enter this code to continue:</p>
<p style="font-size:32px;letter-spacing:8px;font-weight:bold;color:#192619;margin:16px 0">${otp}</p>
<p style="font-size:13px;color:#7A7A6A">It expires in 10 minutes.</p>`),
  });
};

const sendOrderConfirmation = async (email, order) => {
  const total = Number(order.total).toLocaleString('en-IN');
  const link = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/account/orders/${order._id}`;
  await send({
    to: email,
    subject: `Order confirmed — ${order.orderNumber}`,
    html: layout('Thank you for your order', `<p style="font-size:15px;line-height:1.6">Your order <strong>${order.orderNumber}</strong> for <strong>₹${total}</strong> is confirmed. We'll let you know when it ships.</p>
<p style="margin:24px 0"><a href="${link}" style="background:#C9A96E;color:#192619;text-decoration:none;padding:12px 22px;font-size:13px;letter-spacing:2px">TRACK YOUR ORDER</a></p>`),
  });
};

const sendPasswordReset = async (email, resetToken) => {
  const link = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/auth/reset-password?token=${resetToken}`;
  if (assertConfiguredOrStub(`Password reset link for ${email}: ${link}`)) return;
  await send({
    to: email,
    subject: 'Reset your Panchalii password',
    html: layout('Reset your password', `<p style="font-size:15px;line-height:1.6">Click the button below to choose a new password. The link expires in 15 minutes.</p>
<p style="margin:24px 0"><a href="${link}" style="background:#C9A96E;color:#192619;text-decoration:none;padding:12px 22px;font-size:13px;letter-spacing:2px">RESET PASSWORD</a></p>`),
  });
};

module.exports = { send, sendOtp, sendOrderConfirmation, sendPasswordReset, isConfigured };
