"""Messages reçus du service réservation (JSON en camelCase)."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

NotificationType = Literal["RESERVATION_CONFIRMED", "RESERVATION_CANCELLED", "RESERVATION_EXPIRED"]

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class _CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class Line(_CamelModel):
    label: str = Field(max_length=60)
    quantity: int = Field(gt=0)
    unit_price_cents: int = Field(ge=0)
    subtotal_cents: int = Field(ge=0)


class Reservation(_CamelModel):
    reference: str = Field(max_length=9)
    first_name: str = Field(max_length=80)
    last_name: str = Field(max_length=80)
    event_title: str = Field(max_length=150)
    event_slug: str = Field(max_length=160)
    starts_at: datetime
    venue_name: str = Field(max_length=150)
    venue_address: str = Field(max_length=255)
    lines: list[Line]
    seats: int = Field(gt=0)
    total_cents: int = Field(ge=0)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    paid: bool = False
    refunded: bool = False


class NotificationRequest(_CamelModel):
    # Identifiant du message côté émetteur : repris dans le Message-ID de l'e-mail
    id: str | None = Field(default=None, max_length=64)
    type: NotificationType
    to: Annotated[str, Field(pattern=EMAIL_PATTERN, max_length=254)]
    reservation: Reservation


class NotificationResponse(BaseModel):
    id: str | None
    status: Literal["sent"]
    message_id: str
