package fr.guichet.payment.common;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/** Le prestataire de paiement (Stripe) ne répond pas ou n'est pas configuré : 503. */
public class ProviderUnavailableException extends ErrorResponseException {

    public ProviderUnavailableException(String detail, Throwable cause) {
        super(HttpStatus.SERVICE_UNAVAILABLE,
                ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, detail), cause);
    }
}
