package fr.guichet.reservation.notification;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface OutboxRepository extends JpaRepository<OutboxMessage, UUID> {

    /** Messages dus, verrouillés ; "skip locked" : plusieurs instances se partagent la file sans doublon. */
    @Query(value = """
            select * from notification_outbox
            where sent_at is null and next_attempt_at <= :now
            order by created_at
            limit :limit
            for update skip locked
            """, nativeQuery = true)
    List<OutboxMessage> lockDue(Instant now, int limit);

    List<OutboxMessage> findByRecipientOrderByCreatedAt(String recipient);
}
