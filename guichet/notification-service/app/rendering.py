"""Gabarits des e-mails (Jinja2) et mise en forme française : prix, dates à l'heure de Paris."""

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape

from .models import NotificationRequest

PARIS = ZoneInfo("Europe/Paris")
DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
          "novembre", "décembre"]
CURRENCY_SYMBOLS = {"EUR": "€", "USD": "$", "GBP": "£", "CHF": "CHF"}

SUBJECTS = {
    "RESERVATION_CONFIRMED": "Réservation confirmée — {title} ({reference})",
    "RESERVATION_CANCELLED": "Réservation annulée — {title} ({reference})",
    "RESERVATION_EXPIRED": "Réservation expirée — {title} ({reference})",
}
TEMPLATES = {
    "RESERVATION_CONFIRMED": "reservation_confirmed",
    "RESERVATION_CANCELLED": "reservation_cancelled",
    "RESERVATION_EXPIRED": "reservation_expired",
}


def format_price(cents: int, currency: str = "EUR") -> str:
    """5900 -> "59 €", 5950 -> "59,50 €" (espace insécable avant le symbole)."""
    euros, rest = divmod(cents, 100)
    whole = f"{euros:,}".replace(",", " ")
    amount = whole if rest == 0 else f"{whole},{rest:02d}"
    return f"{amount} {CURRENCY_SYMBOLS.get(currency, currency)}"


def format_date(moment: datetime) -> str:
    """"Jeudi 24 décembre 2026 à 20h00", à l'heure de Paris."""
    local = moment.astimezone(PARIS)
    day = DAYS[local.weekday()].capitalize()
    return f"{day} {local.day} {MONTHS[local.month - 1]} {local.year} à {local.hour}h{local.minute:02d}"


@dataclass(frozen=True)
class RenderedEmail:
    subject: str
    text: str
    html: str


class Renderer:
    def __init__(self, front_base_url: str, templates: Path | None = None):
        self.front_base_url = front_base_url.rstrip("/")
        self.env = Environment(
            loader=FileSystemLoader(templates or Path(__file__).parent / "templates"),
            autoescape=select_autoescape(["html"]),
            undefined=StrictUndefined,
            trim_blocks=True,
            lstrip_blocks=True,
        )
        self.env.filters["price"] = format_price
        self.env.filters["date"] = format_date

    def render(self, request: NotificationRequest) -> RenderedEmail:
        reservation = request.reservation
        context = {
            "r": reservation,
            "reservation_url": f"{self.front_base_url}/reservations/{reservation.reference}",
            "event_url": f"{self.front_base_url}/evenements/{reservation.event_slug}",
            "programme_url": f"{self.front_base_url}/#programmation",
        }
        name = TEMPLATES[request.type]
        subject = SUBJECTS[request.type].format(title=reservation.event_title, reference=reservation.reference)
        return RenderedEmail(
            subject=subject,
            text=self.env.get_template(f"{name}.txt").render(context),
            html=self.env.get_template(f"{name}.html").render(context),
        )
