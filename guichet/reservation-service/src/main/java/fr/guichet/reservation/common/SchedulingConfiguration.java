package fr.guichet.reservation.common;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Tâches périodiques (paiements en attente, envoi des e-mails). Coupées dans les tests, qui les appellent eux-mêmes. */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "guichet.scheduling.enabled", havingValue = "true", matchIfMissing = true)
@EnableScheduling
class SchedulingConfiguration {
}
