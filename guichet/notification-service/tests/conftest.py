import socket
from email import message_from_bytes, policy
from email.message import EmailMessage

import pytest
from aiosmtpd.controller import Controller
from fastapi.testclient import TestClient

from app.config import Settings
from app.mailer import Mailer
from app.main import app, get_mailer, get_renderer
from app.rendering import Renderer


class Inbox:
    """Serveur SMTP de test : garde les messages reçus."""

    def __init__(self):
        self.messages: list[EmailMessage] = []

    async def handle_DATA(self, server, session, envelope):  # noqa: N802 (API aiosmtpd)
        self.messages.append(message_from_bytes(envelope.content, policy=policy.default))
        return "250 OK"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture
def inbox():
    handler = Inbox()
    controller = Controller(handler, hostname="127.0.0.1", port=free_port())
    controller.start()
    yield handler.messages, controller.port
    controller.stop()


@pytest.fixture
def client(inbox):
    _, port = inbox
    settings = Settings(smtp_host="127.0.0.1", smtp_port=port, front_base_url="http://guichet.test")
    app.dependency_overrides[get_mailer] = lambda: Mailer(settings)
    app.dependency_overrides[get_renderer] = lambda: Renderer(settings.front_base_url)
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def offline_client():
    settings = Settings(smtp_host="127.0.0.1", smtp_port=free_port(), smtp_timeout_seconds=1)
    app.dependency_overrides[get_mailer] = lambda: Mailer(settings)
    yield TestClient(app)
    app.dependency_overrides.clear()
