package fr.guichet.payment.gateway;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** guichet.stripe.* : la clé secrète vient de l'environnement (STRIPE_SECRET_KEY), jamais du dépôt. */
@ConfigurationProperties("guichet.stripe")
public record StripeProperties(String secretKey) {

    public boolean configured() {
        return secretKey != null && !secretKey.isBlank();
    }
}
