"""Configuration lue dans l'environnement (12-factor) : rien n'est écrit en dur pour la production."""

import os
from dataclasses import dataclass


def _bool(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_starttls: bool = False
    smtp_timeout_seconds: float = 10.0
    mail_from: str = "Guichet <billetterie@guichet.local>"
    # Adresse publique du site, pour les liens dans les e-mails
    front_base_url: str = "http://localhost:3000"

    @classmethod
    def from_env(cls) -> "Settings":
        env = os.environ
        return cls(
            smtp_host=env.get("SMTP_HOST", cls.smtp_host),
            smtp_port=int(env.get("SMTP_PORT", cls.smtp_port)),
            smtp_username=env.get("SMTP_USERNAME") or None,
            smtp_password=env.get("SMTP_PASSWORD") or None,
            smtp_starttls=_bool(env.get("SMTP_STARTTLS")),
            smtp_timeout_seconds=float(env.get("SMTP_TIMEOUT_SECONDS", cls.smtp_timeout_seconds)),
            mail_from=env.get("MAIL_FROM", cls.mail_from),
            front_base_url=env.get("FRONT_BASE_URL", cls.front_base_url).rstrip("/"),
        )
