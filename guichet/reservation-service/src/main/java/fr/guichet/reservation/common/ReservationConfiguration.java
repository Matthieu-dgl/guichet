package fr.guichet.reservation.common;

import java.time.Clock;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class ReservationConfiguration {

    /** Horloge injectable : "maintenant" peut être figé dans les tests. */
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    OpenAPI reservationOpenApi() {
        return new OpenAPI().info(new Info()
                .title("Guichet — API Réservation")
                .version("v1")
                .description("Réservations de places pour les séances du catalogue Guichet."));
    }
}
