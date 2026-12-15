package fr.guichet.reservation.common;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/** Un service dont dépend la réservation (le catalogue) ne répond pas : 503. */
public class UpstreamUnavailableException extends ErrorResponseException {

    public UpstreamUnavailableException(String detail, Throwable cause) {
        super(HttpStatus.SERVICE_UNAVAILABLE,
                ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, detail), cause);
    }
}
