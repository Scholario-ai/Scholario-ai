import logging
import os
import smtplib
from email.message import EmailMessage
from html import escape
from urllib.parse import quote

import httpx

logger = logging.getLogger("scholario.email")

FROM_ADDRESS = os.getenv("SMTP_FROM", "Scholarrio <no-reply@scholarrio.com>")
RESEND_ENDPOINT = "https://api.resend.com/emails"


def _public_base_url() -> str:
    configured = (
        os.getenv("FRONTEND_BASE_URL", "")
        or os.getenv("PUBLIC_BASE_URL", "")
        or "https://scholarrio.com"
    ).strip().rstrip("/")
    return configured or "https://scholarrio.com"


def _email_logo_url() -> str:
    configured = os.getenv("EMAIL_LOGO_URL", "").strip()
    if not configured:
        return f"{_public_base_url()}/images/logo/logo.png"
    if "://" in configured:
        return configured
    if configured.startswith("/"):
        return f"{_public_base_url()}{configured}"
    return f"{_public_base_url()}/{configured}"


def _support_email() -> str:
    return os.getenv("CONTACT_INBOX", "support@scholarrio.com")


def _resend_configured() -> bool:
    return bool(os.getenv("RESEND_API_KEY", "").strip())


def _smtp_configured() -> bool:
    return bool(os.getenv("SMTP_HOST"))


def _send_via_resend(
    to: str,
    subject: str,
    body: str,
    reply_to: str | None = None,
    html: str | None = None,
) -> bool:
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    if not api_key:
        logger.warning("Resend selected but RESEND_API_KEY is missing")
        return False
    payload = {"from": FROM_ADDRESS, "to": [to], "subject": subject, "text": body}
    if html:
        payload["html"] = html
    if reply_to:
        payload["reply_to"] = reply_to
    try:
        response = httpx.post(
            RESEND_ENDPOINT,
            headers={"Authorization": f"Bearer {api_key}"},
            json=payload,
            timeout=15,
        )
        if response.status_code >= 400:
            logger.error(
                "Resend rejected email to %s: %s %s",
                to,
                response.status_code,
                response.text[:300],
            )
            return False
        return True
    except Exception:
        logger.exception("Failed to send email to %s via Resend", to)
        return False


def _send(
    to: str,
    subject: str,
    body: str,
    reply_to: str | None = None,
    html: str | None = None,
) -> bool:
    provider = os.getenv("EMAIL_PROVIDER", "auto").strip().lower()
    if provider == "resend" or (provider == "auto" and _resend_configured()):
        return _send_via_resend(to, subject, body, reply_to, html)
    if provider not in {"auto", "smtp"}:
        logger.warning("Unknown EMAIL_PROVIDER=%s; falling back to SMTP", provider)
    if not _smtp_configured():
        if os.getenv("APP_ENV", "development") == "production":
            logger.warning("Email not sent to %s: SMTP is not configured", to)
        else:
            logger.info("[email stub] To: %s | Subject: %s\n%s", to, subject, body)
        return False

    message = EmailMessage()
    message["From"] = FROM_ADDRESS
    message["To"] = to
    message["Subject"] = subject
    if reply_to:
        message["Reply-To"] = reply_to
    message.set_content(body)
    if html:
        message.add_alternative(html, subtype="html")

    host = os.getenv("SMTP_HOST", "")
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER", "")
    password = os.getenv("SMTP_PASSWORD", "")
    use_ssl = os.getenv("SMTP_SSL", "false").lower() == "true"

    try:
        if use_ssl:
            with smtplib.SMTP_SSL(host, port, timeout=15) as smtp:
                if user:
                    smtp.login(user, password)
                smtp.send_message(message)
        else:
            with smtplib.SMTP(host, port, timeout=15) as smtp:
                smtp.starttls()
                if user:
                    smtp.login(user, password)
                smtp.send_message(message)
        return True
    except Exception:  # noqa: BLE001 - never let email delivery break a request
        logger.exception("Failed to send email to %s", to)
        return False


def _password_reset_email_html(to: str, link: str) -> str:
    logo_url = escape(_email_logo_url(), quote=True)
    reset_url = escape(link, quote=True)
    recipient = escape(to, quote=True)
    support_email = escape(_support_email(), quote=True)
    return f"""<!doctype html>
<html lang="en">
  <body style="margin:0; padding:0; background:#f3f1e8; color:#173330;">
    <div style="display:none; max-height:0; overflow:hidden; opacity:0;">We received a request to reset your Scholarrio password. This link expires in 30 minutes.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%; background:#f3f1e8;">
      <tr>
        <td align="center" style="padding:32px 12px;">
          <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%; max-width:600px; border-collapse:separate; border:1px solid #e1e8e1; border-radius:18px; background:#fffdf8; overflow:hidden;">
            <tr>
              <td style="padding:28px 34px 24px; background:#103a36; background:linear-gradient(135deg, #103a36 0%, #0b2a27 100%);">
                <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%; border-collapse:collapse;">
                  <tr>
                    <td style="width:64px; vertical-align:middle; padding-right:14px;">
                      <img src="{logo_url}" alt="Scholarrio" width="58" height="39" style="display:block; width:58px; max-width:58px; height:auto; border:0; outline:none; text-decoration:none;" />
                    </td>
                    <td style="vertical-align:middle;">
                      <div style="color:#f6f2e6; font-family:Georgia, 'Times New Roman', serif; font-size:23px; line-height:1.1;">Scholarrio</div>
                      <div style="margin-top:4px; color:rgba(238, 242, 232, .68); font-family:Arial, sans-serif; font-size:11px;">Find scholarships you can actually get</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:34px 34px 10px; font-family:Arial, sans-serif;">
                <div style="margin-bottom:12px; color:#8a6a2f; font-size:10px; font-weight:700; letter-spacing:2px; text-transform:uppercase;">Password reset</div>
                <h1 style="margin:0 0 12px; color:#152a27; font-family:Georgia, 'Times New Roman', serif; font-size:28px; font-weight:400; line-height:1.2;">Let&rsquo;s get you back in</h1>
                <p style="margin:0; color:#52625e; font-size:14px; line-height:1.65;">We received a request to reset the password for <strong style="color:#152a27;">{recipient}</strong>. Use the button below to choose a new one.</p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:18px 34px 8px; font-family:Arial, sans-serif;">
                <a href="{reset_url}" style="display:inline-block; padding:14px 28px; border-radius:10px; background:#103a36; color:#ffffff; font-family:Arial, sans-serif; font-size:14px; font-weight:700; text-decoration:none;">Reset my password</a>
              </td>
            </tr>
            <tr>
              <td style="padding:10px 34px 0; font-family:Arial, sans-serif;">
                <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%; border-collapse:separate; border:1px solid #d8e5d9; border-radius:12px; background:#f4f8f3;">
                  <tr>
                    <td style="padding:14px 16px; color:#52625e; font-size:12px; line-height:1.65;">
                      <strong style="color:#152a27;">This link expires in 30 minutes</strong> and can be used once. If it expires, request a new reset email.
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 34px 8px; font-family:Arial, sans-serif;">
                <p style="margin:0; color:#52625e; font-size:12.5px; line-height:1.7;">For your security, Scholarrio will never ask you to share your password by email. If you did not request this reset, you can safely ignore this message. Your password will not change.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 34px 30px; border-top:1px solid #eceee7; background:#fbfaf5; font-family:Arial, sans-serif;">
                <p style="margin:0; color:#7d8a84; font-size:11.5px; line-height:1.6;">Need help? Write to <a href="mailto:{support_email}" style="color:#1b5e5a; text-decoration:none;">{support_email}</a>.</p>
                <p style="margin:6px 0 0; color:#9aa59f; font-size:10.5px; line-height:1.5;">This message was sent to {recipient} because a password reset was requested for your Scholarrio account.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""


def send_password_reset(to: str, link: str) -> bool:
    support = _support_email()
    body = (
        "We received a request to reset your Scholarrio password.\n\n"
        f"Reset it here (valid for 30 minutes, one use): {link}\n\n"
        "For your security, Scholarrio will never ask you to share your password by email.\n"
        "If you did not request this, you can ignore this email. Your password will not change.\n\n"
        f"Need help? Contact {support}.\n"
    )
    return _send(
        to,
        "Reset your Scholarrio password",
        body,
        html=_password_reset_email_html(to, link),
    )


def send_verification(to: str, link: str) -> bool:
    body = (
        "Welcome to Scholarrio.\n\n"
        f"Confirm your email address to finish setting up your account: {link}\n\n"
        "If you did not create this account, you can ignore this email.\n"
    )
    return _send(to, "Confirm your Scholarrio email", body)


def _otp_email_html(to: str, otp: str) -> str:
    logo_url = escape(_email_logo_url(), quote=True)
    verify_link = f"{_public_base_url()}/verify-email?email={quote(to, safe='')}"
    verify_url = escape(verify_link, quote=True)
    safe_otp = escape(otp, quote=True)
    support_email = escape(_support_email(), quote=True)
    return f"""<!doctype html>
<html lang="en">
  <body style="margin:0; padding:0; background:#f3f1e8; color:#173330;">
    <div style="display:none; max-height:0; overflow:hidden; opacity:0;">Your Scholarrio verification code is {safe_otp}. It expires in 10 minutes.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%; background:#f3f1e8;">
      <tr>
        <td align="center" style="padding:32px 12px;">
          <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%; max-width:600px; border-collapse:separate; border:1px solid #e1e8e1; border-radius:18px; background:#fffdf8; overflow:hidden;">
            <tr>
              <td style="padding:28px 34px 24px; background:#103a36; background:linear-gradient(135deg, #103a36 0%, #0b2a27 100%);">
                <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%; border-collapse:collapse;">
                  <tr>
                    <td style="width:64px; vertical-align:middle; padding-right:14px;">
                      <img src="{logo_url}" alt="Scholarrio" width="58" height="39" style="display:block; width:58px; max-width:58px; height:auto; border:0; outline:none; text-decoration:none;" />
                    </td>
                    <td style="vertical-align:middle;">
                      <div style="color:#f6f2e6; font-family:Georgia, 'Times New Roman', serif; font-size:23px; line-height:1.1;">Scholarrio</div>
                      <div style="margin-top:4px; color:rgba(238, 242, 232, .68); font-family:Arial, sans-serif; font-size:11px;">Find scholarships you can actually get</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:34px 34px 10px; font-family:Arial, sans-serif;">
                <div style="margin-bottom:12px; color:#8a6a2f; font-size:10px; font-weight:700; letter-spacing:2px; text-transform:uppercase;">Email verification</div>
                <h1 style="margin:0 0 12px; color:#152a27; font-family:Georgia, 'Times New Roman', serif; font-size:28px; font-weight:400; line-height:1.2;">Confirm it&rsquo;s you</h1>
                <p style="margin:0; color:#52625e; font-size:14px; line-height:1.65;">Welcome to Scholarrio. Enter this one-time code on the verification page to secure your account.</p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:14px 34px 8px;">
                <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%; max-width:360px; border-collapse:separate; border:1px dashed #c7d5cb; border-radius:14px; background:#f4f8f3;">
                  <tr>
                    <td align="center" style="padding:20px 12px;">
                      <div style="color:#6f8079; font-family:Arial, sans-serif; font-size:10px; font-weight:700; letter-spacing:2px; text-transform:uppercase;">Your verification code</div>
                      <div style="margin-top:10px; color:#103a36; font-family:Arial, sans-serif; font-size:34px; font-weight:700; letter-spacing:8px; line-height:1.2;">{safe_otp}</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:16px 34px 8px; font-family:Arial, sans-serif;">
                <p style="margin:0 0 16px; color:#52625e; font-size:12.5px; line-height:1.6;">This code expires in <strong style="color:#152a27;">10 minutes</strong>. Do not share it with anyone.</p>
                <a href="{verify_url}" style="display:inline-block; padding:12px 22px; border-radius:9px; background:#103a36; color:#ffffff; font-family:Arial, sans-serif; font-size:13px; font-weight:700; text-decoration:none;">Open verification page</a>
              </td>
            </tr>
            <tr>
              <td style="padding:26px 34px 30px; border-top:1px solid #eceee7; background:#fbfaf5; font-family:Arial, sans-serif;">
                <p style="margin:0; color:#7d8a84; font-size:11.5px; line-height:1.6;">If you did not create this account, you can ignore this email. Need help? Write to <a href="mailto:{support_email}" style="color:#1b5e5a; text-decoration:none;">{support_email}</a>.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>"""


def send_verification_otp(to: str, otp: str) -> bool:
    body = (
        "Welcome to Scholarrio!\n\n"
        "Your email verification code is:\n\n"
        f"{otp}\n\n"
        "This code expires in 10 minutes.\n"
        "Do not share this code with anyone.\n\n"
        "If you did not create this account, you can ignore this email.\n"
    )
    return _send(to, "Verify your Scholarrio account", body, html=_otp_email_html(to, otp))


def send_contact_message(name: str, email: str, topic: str, message: str) -> bool:
    inbox = _support_email()
    body = (
        "New message from the Scholarrio contact form.\n\n"
        f"Name: {name}\n"
        f"Email: {email}\n"
        f"Topic: {topic}\n\n"
        f"{message}\n"
    )
    return _send(inbox, f"[Contact] {topic} - {name}", body, reply_to=email)
