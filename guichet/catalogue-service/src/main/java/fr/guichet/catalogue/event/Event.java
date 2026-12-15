package fr.guichet.catalogue.event;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;

import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/** Un spectacle du catalogue (concert, pièce...), joué lors d'une ou plusieurs séances. */
@Entity
@Table(name = "event")
public class Event {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, unique = true, length = 160)
    private String slug;

    @Column(nullable = false, length = 150)
    private String title;

    @Column(length = 200)
    private String subtitle;

    @Column(nullable = false, columnDefinition = "text")
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private EventCategory category;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private EventStatus status;

    @Column(name = "duration_minutes")
    private Integer durationMinutes;

    @Column(name = "min_age")
    private Integer minAge;

    @Column(name = "image_url", length = 500)
    private String imageUrl;

    @Column(nullable = false)
    private boolean featured;

    @OneToMany(mappedBy = "event", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("startsAt ASC")
    private List<Performance> performances = new ArrayList<>();

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Event() {
    }

    public Event(String slug) {
        this.slug = slug;
        this.status = EventStatus.DRAFT;
    }

    public void update(String title, String subtitle, String description, EventCategory category,
            EventStatus status, Integer durationMinutes, Integer minAge, String imageUrl, boolean featured) {
        this.title = title;
        this.subtitle = subtitle;
        this.description = description;
        this.category = category;
        this.status = status;
        this.durationMinutes = durationMinutes;
        this.minAge = minAge;
        this.imageUrl = imageUrl;
        this.featured = featured;
    }

    public Performance addPerformance(Performance performance) {
        performances.add(performance);
        return performance;
    }

    public void removePerformance(Performance performance) {
        performances.remove(performance);
    }

    /** Séances à venir et non annulées, de la plus proche à la plus lointaine. */
    public List<Performance> upcomingPerformances(Instant now) {
        return performances.stream()
                .filter(p -> !p.getStartsAt().isBefore(now))
                .filter(p -> p.getStatus() != PerformanceStatus.CANCELLED)
                .sorted(java.util.Comparator.comparing(Performance::getStartsAt))
                .toList();
    }

    public UUID getId() {
        return id;
    }

    public String getSlug() {
        return slug;
    }

    public String getTitle() {
        return title;
    }

    public String getSubtitle() {
        return subtitle;
    }

    public String getDescription() {
        return description;
    }

    public EventCategory getCategory() {
        return category;
    }

    public EventStatus getStatus() {
        return status;
    }

    public Integer getDurationMinutes() {
        return durationMinutes;
    }

    public Integer getMinAge() {
        return minAge;
    }

    public String getImageUrl() {
        return imageUrl;
    }

    public boolean isFeatured() {
        return featured;
    }

    public List<Performance> getPerformances() {
        return performances;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
