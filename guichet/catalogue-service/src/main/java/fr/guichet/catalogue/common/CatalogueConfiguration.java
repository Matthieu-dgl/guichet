package fr.guichet.catalogue.common;

import java.time.Clock;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class CatalogueConfiguration {

    /** Horloge injectable : "maintenant" est figé dans les tests. */
    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    OpenAPI catalogueOpenApi() {
        return new OpenAPI().info(new Info()
                .title("Guichet — API Catalogue")
                .version("v1")
                .description("Événements, lieux, séances et grilles tarifaires de la billetterie Guichet."));
    }
}
