from datetime import datetime, timezone

from app.rendering import format_date, format_price


def message(type_="RESERVATION_CONFIRMED", **reservation):
    data = {
        "reference": "K7QM-3XPA",
        "firstName": "Ada",
        "lastName": "Lovelace",
        "eventTitle": "Nova Lune",
        "eventSlug": "nova-lune-orbites",
        "startsAt": "2026-12-24T19:00:00Z",
        "venueName": "Accor Arena",
        "venueAddress": "8 Boulevard de Bercy, 75012 Paris",
        "lines": [
            {"label": "Fosse", "quantity": 2, "unitPriceCents": 4500, "subtotalCents": 9000},
            {"label": "Carré or", "quantity": 1, "unitPriceCents": 8950, "subtotalCents": 8950},
        ],
        "seats": 3,
        "totalCents": 17950,
        "currency": "EUR",
        "paid": True,
        "refunded": False,
    } | reservation
    return {"id": "3f1c2b8e-1111-4c1d-9a0e-000000000001", "type": type_, "to": "ada@example.org",
            "reservation": data}


def test_sends_the_confirmation_email_in_text_and_html(client, inbox):
    messages, _ = inbox
    response = client.post("/api/v1/notifications", json=message())

    assert response.status_code == 202
    assert response.json()["status"] == "sent"
    assert len(messages) == 1
    email = messages[0]
    assert email["To"] == "ada@example.org"
    assert email["Subject"] == "Réservation confirmée — Nova Lune (K7QM-3XPA)"
    assert email["X-Guichet-Notification-Id"] == "3f1c2b8e-1111-4c1d-9a0e-000000000001"
    text = email.get_body(("plain",)).get_content()
    html = email.get_body(("html",)).get_content()
    assert "Bonjour Ada" in text
    assert "Jeudi 24 décembre 2026 à 20h00" in text  # 19h UTC = 20h à Paris
    assert "2 × Fosse (45 €) : 90 €" in text
    assert "179,50 €" in text
    assert "http://guichet.test/reservations/K7QM-3XPA" in html
    assert "Votre paiement est bien reçu" in html


def test_cancellation_mentions_the_refund_only_when_there_is_one(client, inbox):
    messages, _ = inbox
    client.post("/api/v1/notifications", json=message("RESERVATION_CANCELLED", refunded=True))
    client.post("/api/v1/notifications", json=message("RESERVATION_CANCELLED", paid=False))

    refunded, unpaid = (m.get_body(("plain",)).get_content() for m in messages)
    assert "Remboursement : 179,50 €" in refunded
    assert "Aucun paiement n'avait été encaissé" in unpaid


def test_expiry_email_says_nothing_was_charged(client, inbox):
    messages, _ = inbox
    client.post("/api/v1/notifications", json=message("RESERVATION_EXPIRED", paid=False))

    assert messages[0]["Subject"] == "Réservation expirée — Nova Lune (K7QM-3XPA)"
    assert "Aucun montant n'a été débité" in messages[0].get_body(("plain",)).get_content()


def test_escapes_html_in_customer_data(client, inbox):
    messages, _ = inbox
    client.post("/api/v1/notifications", json=message(firstName="<script>alert(1)</script>"))

    html = messages[0].get_body(("html",)).get_content()
    assert "<script>" not in html
    assert "&lt;script&gt;" in html


def test_rejects_invalid_messages_as_problem_details(client):
    response = client.post("/api/v1/notifications", json=message("UNKNOWN") | {"to": "pas-un-email"})

    assert response.status_code == 400
    assert response.headers["content-type"] == "application/problem+json"
    assert set(response.json()["errors"]) >= {"type", "to"}


def test_answers_503_when_the_smtp_server_is_down_so_the_sender_retries(offline_client):
    response = offline_client.post("/api/v1/notifications", json=message())

    assert response.status_code == 503
    assert response.json()["detail"].startswith("Le serveur d'e-mails ne répond pas")
    assert offline_client.get("/health/readiness").status_code == 503
    assert offline_client.get("/health/liveness").status_code == 200


def test_readiness_is_up_when_smtp_answers(client):
    assert client.get("/health/readiness").json() == {"status": "UP"}


def test_formats_prices_and_dates_in_french():
    assert format_price(5900) == "59 €"
    assert format_price(5950) == "59,50 €"
    assert format_price(123456) == "1 234,56 €"
    assert format_date(datetime(2026, 7, 14, 19, 30, tzinfo=timezone.utc)) == "Mardi 14 juillet 2026 à 21h30"


def test_confirmation_carries_the_ticket_qr_code_inline_and_as_attachment(client, inbox):
    messages, _ = inbox
    client.post("/api/v1/notifications", json=message())

    email = messages[0]
    html = email.get_body(("html",)).get_content()
    assert 'src="cid:billet@guichet.local"' in html
    inline = [p for p in email.walk() if p["Content-ID"] == "<billet@guichet.local>"]
    assert len(inline) == 1 and inline[0].get_content_type() == "image/png"
    assert inline[0].get_content_disposition() == "inline"
    attachments = [p for p in email.iter_attachments() if p.get_filename() == "billet-K7QM-3XPA.png"]
    assert len(attachments) == 1
    assert attachments[0].get_content().startswith(b"\x89PNG")
    assert "billet-K7QM-3XPA.png" in email.get_body(("plain",)).get_content()


def test_only_the_confirmation_has_a_ticket(client, inbox):
    messages, _ = inbox
    client.post("/api/v1/notifications", json=message("RESERVATION_CANCELLED"))

    assert not any(p.get_content_type() == "image/png" for p in messages[0].walk())
