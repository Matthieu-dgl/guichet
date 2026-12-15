"""API du service notification.

POST /api/v1/notifications : rend l'e-mail correspondant au type et l'envoie au client.
Erreurs au format Problem Details (application/problem+json), comme les services Java.
"""

import logging
from typing import Annotated

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .config import Settings
from .mailer import MailDeliveryError, Mailer
from .models import NotificationRequest, NotificationResponse
from .rendering import Renderer

log = logging.getLogger("notification")

app = FastAPI(
    title="Guichet — API Notification",
    version="v1",
    description="E-mails envoyés aux clients de la billetterie Guichet (confirmation, annulation, expiration).",
)

_settings = Settings.from_env()


def get_mailer() -> Mailer:
    return Mailer(_settings)


def get_renderer() -> Renderer:
    return Renderer(_settings.front_base_url)


def problem(status: int, title: str, detail: str, **extra) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        media_type="application/problem+json",
        content={"type": "about:blank", "title": title, "status": status, "detail": detail, **extra},
    )


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
    errors: dict[str, str] = {}
    for item in error.errors():
        field = ".".join(str(part) for part in item["loc"] if part != "body")
        errors.setdefault(field or "body", item["msg"])
    return problem(400, "Bad Request", "La requête contient des champs invalides.", errors=errors)


@app.exception_handler(MailDeliveryError)
async def delivery_error(_: Request, error: MailDeliveryError) -> JSONResponse:
    log.warning("E-mail non envoyé : %s", error)
    return problem(503, "Service Unavailable", "Le serveur d'e-mails ne répond pas : réessayez plus tard.")


@app.post("/api/v1/notifications", status_code=202, response_model=NotificationResponse,
          summary="Envoie l'e-mail correspondant à un événement de réservation")
def send_notification(
    request: NotificationRequest,
    mailer: Annotated[Mailer, Depends(get_mailer)],
    renderer: Annotated[Renderer, Depends(get_renderer)],
) -> NotificationResponse:
    email = renderer.render(request)
    message_id = mailer.send(request.to, email, request.id)
    log.info("E-mail %s envoyé pour %s (%s)", request.type, request.reservation.reference, message_id)
    return NotificationResponse(id=request.id, status="sent", message_id=message_id)


@app.get("/health/liveness", summary="Sonde de vie")
def liveness() -> dict[str, str]:
    return {"status": "UP"}


@app.get("/health/readiness", summary="Sonde de disponibilité : le serveur SMTP répond-il ?")
def readiness(mailer: Annotated[Mailer, Depends(get_mailer)]):
    try:
        mailer.check()
    except MailDeliveryError as error:
        return problem(503, "Service Unavailable", f"SMTP injoignable : {error}")
    return {"status": "UP"}
