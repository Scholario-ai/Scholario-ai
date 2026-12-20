from unittest.mock import patch

from app.services import email


def test_send_password_reset_without_smtp(monkeypatch) -> None:
    monkeypatch.delenv("EMAIL_PROVIDER", raising=False)
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.delenv("SMTP_HOST", raising=False)
    assert email.send_password_reset("student@example.com", "https://example.com/reset?token=abc") is False


def test_send_verification_uses_ssl_when_configured(monkeypatch) -> None:
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_SSL", "true")
    monkeypatch.delenv("SMTP_USER", raising=False)

    with patch.object(email.smtplib, "SMTP_SSL") as smtp_class:
        assert email.send_verification("student@example.com", "https://example.com/verify") is True

    smtp_class.assert_called_once_with("smtp.example.com", 587, timeout=15)
    smtp_class.return_value.__enter__.return_value.login.assert_not_called()


def test_send_contact_message_uses_tls_and_reply_to(monkeypatch) -> None:
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_PORT", "2525")
    monkeypatch.setenv("SMTP_USER", "mailer")
    monkeypatch.setenv("SMTP_PASSWORD", "secret")
    monkeypatch.setenv("SMTP_SSL", "false")

    with patch.object(email.smtplib, "SMTP") as smtp_class:
        assert email.send_contact_message("Aisha", "aisha@example.com", "Billing", "Help please") is True

    smtp = smtp_class.return_value.__enter__.return_value
    smtp.starttls.assert_called_once_with()
    smtp.login.assert_called_once_with("mailer", "secret")
    message = smtp.send_message.call_args.args[0]
    assert message["Reply-To"] == "aisha@example.com"
    assert "Help please" in message.get_content()


def test_smtp_failure_does_not_break_caller(monkeypatch) -> None:
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_SSL", "false")

    with patch.object(email.smtplib, "SMTP") as smtp_class:
        smtp_class.return_value.__enter__.side_effect = OSError("offline")
        assert email.send_password_reset("student@example.com", "https://example.com/reset") is False


def test_send_verification_otp_uses_resend(monkeypatch) -> None:
    monkeypatch.setenv("EMAIL_PROVIDER", "resend")
    monkeypatch.setenv("RESEND_API_KEY", "re_test_key")
    monkeypatch.setenv("SMTP_FROM", "Scholarrio <no-reply@example.com>")
    monkeypatch.setenv("FRONTEND_BASE_URL", "https://scholarrio.com")
    monkeypatch.delenv("EMAIL_LOGO_URL", raising=False)

    with patch.object(email.httpx, "post") as post:
        post.return_value.status_code = 200
        assert email.send_verification_otp("student@example.com", "123456") is True

    post.assert_called_once()
    assert post.call_args.args[0] == email.RESEND_ENDPOINT
    assert post.call_args.kwargs["headers"]["Authorization"] == "Bearer re_test_key"
    payload = post.call_args.kwargs["json"]
    assert payload["to"] == ["student@example.com"]
    assert "123456" in payload["text"]
    assert "123456" in payload["html"]
    assert "https://scholarrio.com/images/logo/logo.png" in payload["html"]


def test_send_verification_otp_smtp_includes_html_logo(monkeypatch) -> None:
    monkeypatch.setenv("EMAIL_PROVIDER", "smtp")
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_SSL", "false")
    monkeypatch.setenv("FRONTEND_BASE_URL", "https://scholarrio.com")
    monkeypatch.delenv("EMAIL_LOGO_URL", raising=False)

    with patch.object(email.smtplib, "SMTP") as smtp_class:
        assert email.send_verification_otp("student@example.com", "654321") is True

    message = smtp_class.return_value.__enter__.return_value.send_message.call_args.args[0]
    assert message.is_multipart()
    plain_part, html_part = message.get_payload()
    assert plain_part.get_content_type() == "text/plain"
    assert "654321" in plain_part.get_content()
    assert html_part.get_content_type() == "text/html"
    assert "https://scholarrio.com/images/logo/logo.png" in html_part.get_content()


def test_send_password_reset_uses_resend_html(monkeypatch) -> None:
    monkeypatch.setenv("EMAIL_PROVIDER", "resend")
    monkeypatch.setenv("RESEND_API_KEY", "re_test_key")
    monkeypatch.setenv("SMTP_FROM", "Scholarrio <no-reply@example.com>")
    monkeypatch.setenv("FRONTEND_BASE_URL", "https://scholarrio.com")
    monkeypatch.setenv("CONTACT_INBOX", "support@scholarrio.com")
    monkeypatch.delenv("EMAIL_LOGO_URL", raising=False)
    reset_link = "https://scholarrio.com/reset-password?token=abc123"

    with patch.object(email.httpx, "post") as post:
        post.return_value.status_code = 200
        assert email.send_password_reset("student@example.com", reset_link) is True

    post.assert_called_once()
    payload = post.call_args.kwargs["json"]
    assert payload["subject"] == "Reset your Scholarrio password"
    assert reset_link in payload["text"]
    assert "30 minutes" in payload["text"]
    assert f'href="{reset_link}"' in payload["html"]
    assert "student@example.com" in payload["html"]
    assert "Reset my password" in payload["html"]
    assert "never ask you to share your password" in payload["html"]
    assert "mailto:support@scholarrio.com" in payload["html"]
    assert "https://scholarrio.com/images/logo/logo.png" in payload["html"]


def test_send_password_reset_smtp_includes_html(monkeypatch) -> None:
    monkeypatch.setenv("EMAIL_PROVIDER", "smtp")
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_SSL", "false")
    monkeypatch.delenv("SMTP_USER", raising=False)
    monkeypatch.delenv("SMTP_PASSWORD", raising=False)
    monkeypatch.setenv("FRONTEND_BASE_URL", "https://scholarrio.com")
    monkeypatch.delenv("EMAIL_LOGO_URL", raising=False)
    reset_link = "https://scholarrio.com/reset-password?token=abc123"

    with patch.object(email.smtplib, "SMTP") as smtp_class:
        assert email.send_password_reset("student@example.com", reset_link) is True

    message = smtp_class.return_value.__enter__.return_value.send_message.call_args.args[0]
    assert message.is_multipart()
    plain_part, html_part = message.get_payload()
    assert plain_part.get_content_type() == "text/plain"
    assert reset_link in plain_part.get_content()
    assert html_part.get_content_type() == "text/html"
    html = html_part.get_content()
    assert f'href="{reset_link}"' in html
    assert "Reset my password" in html
    assert "This link expires in 30 minutes" in html
    assert "https://scholarrio.com/images/logo/logo.png" in html


def test_resend_failure_does_not_break_caller(monkeypatch) -> None:
    monkeypatch.setenv("EMAIL_PROVIDER", "resend")
    monkeypatch.setenv("RESEND_API_KEY", "re_test_key")

    with patch.object(email.httpx, "post") as post:
        post.return_value.status_code = 401
        post.return_value.text = "unauthorized"
        assert email.send_password_reset("student@example.com", "https://example.com/reset") is False
