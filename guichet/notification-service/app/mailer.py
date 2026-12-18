"""Envoi SMTP (Mailpit en développement et dans le cluster de test)."""

import smtplib
from email.message import EmailMessage
from email.utils import make_msgid

from .config import Settings
from .rendering import RenderedEmail


class MailDeliveryError(Exception):
    """Le serveur SMTP est injoignable ou refuse le message : l'émetteur réessaiera."""


class Mailer:
    def __init__(self, settings: Settings):
        self.settings = settings

    def send(self, to: str, email: RenderedEmail, notification_id: str | None = None) -> str:
        message = EmailMessage()
        message["From"] = self.settings.mail_from
        message["To"] = to
        message["Subject"] = email.subject
        message_id = make_msgid(idstring=notification_id, domain="guichet.local")
        message["Message-ID"] = message_id
        if notification_id:
            message["X-Guichet-Notification-Id"] = notification_id
        message.set_content(email.text)
        message.add_alternative(email.html, subtype="html")
        if email.images:
            html_part = message.get_payload()[1]
            for image in email.images:
                # Dans le corps HTML (src="cid:…") et en pièce jointe, pour l'imprimer ou le montrer
                html_part.add_related(image.data, maintype="image", subtype="png", cid=f"<{image.cid}>",
                                      disposition="inline", filename=image.filename)
            for image in email.images:
                message.add_attachment(image.data, maintype="image", subtype="png", filename=image.filename)

        try:
            with self._connect() as smtp:
                smtp.send_message(message)
        except (OSError, smtplib.SMTPException) as error:
            raise MailDeliveryError(str(error)) from error
        return message_id

    def check(self) -> None:
        """Ouvre puis ferme une session SMTP : sert à la sonde de disponibilité."""
        try:
            with self._connect() as smtp:
                smtp.noop()
        except (OSError, smtplib.SMTPException) as error:
            raise MailDeliveryError(str(error)) from error

    def _connect(self) -> smtplib.SMTP:
        s = self.settings
        smtp = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=s.smtp_timeout_seconds)
        try:
            if s.smtp_starttls:
                smtp.starttls()
            if s.smtp_username:
                smtp.login(s.smtp_username, s.smtp_password or "")
        except Exception:
            smtp.close()
            raise
        return smtp
