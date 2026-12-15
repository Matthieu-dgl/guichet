package fr.guichet.reservation.common;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.ErrorResponseException;

/** Demande bien formée mais refusée par une règle métier (tarif inconnu, trop de places) : 400. */
public class InvalidRequestException extends ErrorResponseException {

    public InvalidRequestException(String detail) {
        super(HttpStatus.BAD_REQUEST, ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, detail), null);
    }
}
