package fr.guichet.reservation.notification;

import java.time.Clock;
import java.time.Instant;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Vide la file d'envoi vers le service notification, par lots, avec nouvel essai en cas d'échec. */
@Component
public class OutboxRelay {

    private static final Logger log = LoggerFactory.getLogger(OutboxRelay.class);
    private static final int BATCH = 20;

    private final OutboxRepository outbox;
    private final NotificationClient client;
    private final TransactionTemplate transaction;
    private final Clock clock;

    OutboxRelay(OutboxRepository outbox, NotificationClient client, PlatformTransactionManager transactionManager,
            Clock clock) {
        this.outbox = outbox;
        this.client = client;
        this.transaction = new TransactionTemplate(transactionManager);
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${guichet.notification.relay-interval:PT10S}")
    public void relay() {
        Integer handled;
        do {
            handled = transaction.execute(_ -> relayBatch());
        } while (handled != null && handled == BATCH);
    }

    private int relayBatch() {
        Instant now = clock.instant();
        List<OutboxMessage> due = outbox.lockDue(now, BATCH);
        for (OutboxMessage message : due) {
            try {
                client.send(message.getPayload());
                message.markSent(now);
            } catch (RuntimeException e) {
                message.markFailed(now, e.getMessage());
                log.warn("E-mail {} à {} non envoyé (essai {}) : {}", message.getType(), message.getRecipient(),
                        message.getAttempts(), e.getMessage());
            }
        }
        return due.size();
    }
}
