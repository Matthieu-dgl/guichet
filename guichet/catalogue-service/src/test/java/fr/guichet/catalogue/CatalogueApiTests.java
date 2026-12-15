package fr.guichet.catalogue;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Tests de bout en bout de l'API sur PostgreSQL (Testcontainers) et le jeu de démonstration.
 * Chaque test est annulé à la fin (@Transactional) : les données de démo restent intactes.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class CatalogueApiTests {

    @Autowired
    MockMvcTester mvc;

    @Test
    void listsPublishedUpcomingEventsByNextDate() {
        assertThat(mvc.get().uri("/api/v1/events?size=50")).hasStatusOk().bodyJson()
                .extractingPath("$.items[*].slug").asArray().containsExactly(
                        "cyrano-de-bergerac", "les-improvisibles", "les-echos-du-vent", "quartet-minuit",
                        "le-misanthrope", "nova-lune-orbites", "ines-brahimi-presque-adulte", "la-traviata",
                        "le-malade-imaginaire", "kaleido-live", "le-lac-des-cygnes", "lumieres-d-hiver");
    }

    @Test
    void paginates() {
        var json = assertThat(mvc.get().uri("/api/v1/events?size=5&page=1")).hasStatusOk().bodyJson();
        json.extractingPath("$.totalItems").asNumber().isEqualTo(12);
        json.extractingPath("$.totalPages").asNumber().isEqualTo(3);
        json.extractingPath("$.items[0].slug").asString().isEqualTo("nova-lune-orbites");
    }

    @Test
    void summaryExposesNextPerformanceAndLowestPrice() {
        var json = assertThat(mvc.get().uri("/api/v1/events?q=nova")).hasStatusOk().bodyJson();
        json.extractingPath("$.items[0].nextPerformance.venueName").asString().isEqualTo("Accor Arena");
        json.extractingPath("$.items[0].upcomingPerformances").asNumber().isEqualTo(3);
        json.extractingPath("$.items[0].minPriceCents").asNumber().isEqualTo(4500);
        json.extractingPath("$.items[0].cities").asArray().containsExactly("Paris", "Lyon", "Marseille");
        json.extractingPath("$.items[0].categoryLabel").asString().isEqualTo("Concert");
    }

    @Test
    void filtersFeaturedEvents() {
        assertThat(mvc.get().uri("/api/v1/events?featured=true")).hasStatusOk().bodyJson()
                .extractingPath("$.items[*].slug").asArray().containsExactly(
                        "cyrano-de-bergerac", "nova-lune-orbites", "ines-brahimi-presque-adulte", "le-lac-des-cygnes");
    }

    @Test
    void filtersByCategory() {
        assertThat(mvc.get().uri("/api/v1/events?category=THEATRE")).hasStatusOk().bodyJson()
                .extractingPath("$.items[*].slug").asArray()
                .containsExactly("cyrano-de-bergerac", "le-misanthrope", "le-malade-imaginaire");
    }

    @Test
    void filtersByCityIgnoringCaseAndShowsTheNextDateInThatCity() {
        var json = assertThat(mvc.get().uri("/api/v1/events?city=LYON")).hasStatusOk().bodyJson();
        json.extractingPath("$.items[*].slug").asArray().containsExactly(
                "les-improvisibles", "le-misanthrope", "nova-lune-orbites", "le-lac-des-cygnes", "lumieres-d-hiver");
        json.extractingPath("$.items[*].nextPerformance.city").asArray().containsOnly("Lyon");
    }

    @Test
    void searchIgnoresAccents() {
        assertThat(mvc.get().uri("/api/v1/events?q=lumieres")).hasStatusOk().bodyJson()
                .extractingPath("$.items[*].slug").asArray().containsExactly("lumieres-d-hiver");
        assertThat(mvc.get().uri("/api/v1/events?q=ÉCHOS")).hasStatusOk().bodyJson()
                .extractingPath("$.items[*].slug").asArray().containsExactly("les-echos-du-vent");
    }

    @Test
    void returnsEventDetailsWithUpcomingPerformances() {
        var json = assertThat(mvc.get().uri("/api/v1/events/cyrano-de-bergerac")).hasStatusOk().bodyJson();
        json.extractingPath("$.title").asString().isEqualTo("Cyrano de Bergerac");
        json.extractingPath("$.performances").asArray().hasSize(4);
        json.extractingPath("$.performances[0].venue.city").asString().isEqualTo("Paris");
        json.extractingPath("$.performances[0].priceTiers[*].label").asArray()
                .containsExactly("Orchestre", "Corbeille", "Poulailler");
        json.extractingPath("$.minPriceCents").asNumber().isEqualTo(1800);
    }

    @Test
    void hidesDraftsAndAnswersProblemDetails() {
        assertThat(mvc.get().uri("/api/v1/events/projet-ondes"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON)
                .bodyJson().extractingPath("$.detail").asString().contains("projet-ondes");
    }

    @Test
    void returnsASinglePerformanceWithItsEventAndVenueCapacity() throws Exception {
        String details = mvc.get().uri("/api/v1/events/cyrano-de-bergerac").exchange().getResponse()
                .getContentAsString();
        String performanceId = JsonPath.read(details, "$.performances[0].id");

        var json = assertThat(mvc.get().uri("/api/v1/performances/{id}", performanceId)).hasStatusOk().bodyJson();
        json.extractingPath("$.event.slug").asString().isEqualTo("cyrano-de-bergerac");
        json.extractingPath("$.event.status").asString().isEqualTo("PUBLISHED");
        json.extractingPath("$.venue.capacity").asNumber().isEqualTo(862);
        json.extractingPath("$.priceTiers[*].label").asArray()
                .containsExactly("Orchestre", "Corbeille", "Poulailler");
        json.extractingPath("$.currency").asString().isEqualTo("EUR");
    }

    @Test
    void hidesPerformancesOfDraftsAndUnknownIds() {
        assertThat(mvc.get().uri("/api/v1/performances/{id}", java.util.UUID.randomUUID()))
                .hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void countsUpcomingEventsPerCategory() {
        var json = assertThat(mvc.get().uri("/api/v1/categories")).hasStatusOk().bodyJson();
        json.extractingPath("$[*].code").asArray()
                .containsExactly("CONCERT", "THEATRE", "COMEDY", "OPERA", "DANCE", "FESTIVAL");
        json.extractingPath("$[*].upcomingEvents").asArray().containsExactly(4, 3, 2, 1, 1, 1);
    }

    @Test
    void listsCitiesWithUpcomingPerformances() {
        assertThat(mvc.get().uri("/api/v1/cities")).hasStatusOk().bodyJson()
                .extractingPath("$").asArray().containsExactly("Bordeaux", "Lille", "Lyon", "Marseille", "Paris");
    }

    @Test
    void createsAnEventWithAUniqueSlugThenAddsAPerformance() throws Exception {
        MvcTestResult created = mvc.post().uri("/api/v1/events")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"title": "Les Échos du Vent", "subtitle": "Date supplémentaire",
                         "description": "Nouvelle date.", "category": "CONCERT", "status": "PUBLISHED",
                         "durationMinutes": 100}
                        """)
                .exchange();
        assertThat(created).hasStatus(HttpStatus.CREATED);
        assertThat(created.getResponse().getHeader("Location")).isEqualTo("/api/v1/events/les-echos-du-vent-2");
        String eventId = JsonPath.read(created.getResponse().getContentAsString(), "$.id");

        String venues = mvc.get().uri("/api/v1/venues").exchange().getResponse().getContentAsString();
        String olympiaId = JsonPath.<java.util.List<String>>read(venues, "$[?(@.name == \"L'Olympia\")].id").getFirst();

        assertThat(mvc.post().uri("/api/v1/events/{id}/performances", eventId)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"venueId": "%s", "startsAt": "2099-06-21T19:00:00Z",
                         "priceTiers": [{"label": "Placement libre", "priceCents": 3900}]}
                        """.formatted(olympiaId)))
                .hasStatus(HttpStatus.CREATED)
                .bodyJson().extractingPath("$.venue.name").asString().isEqualTo("L'Olympia");

        var details = assertThat(mvc.get().uri("/api/v1/events/les-echos-du-vent-2")).hasStatusOk().bodyJson();
        details.extractingPath("$.performances").asArray().hasSize(1);
        details.extractingPath("$.minPriceCents").asNumber().isEqualTo(3900);
    }

    @Test
    void rejectsInvalidEventsWithFieldErrors() {
        var json = assertThat(mvc.post().uri("/api/v1/events")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"title": " ", "description": "x", "category": "CONCERT", "imageUrl": "pas-une-url"}
                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson();
        json.extractingPath("$.errors.title").isNotNull();
        json.extractingPath("$.errors.imageUrl").asString().isEqualTo("doit être une URL http(s)");
    }

    @Test
    void rejectsOutOfRangePaging() {
        assertThat(mvc.get().uri("/api/v1/events?size=500")).hasStatus(HttpStatus.BAD_REQUEST);
    }

    @Test
    void refusesToDeleteAVenueThatHostsPerformances() throws Exception {
        String venues = mvc.get().uri("/api/v1/venues").exchange().getResponse().getContentAsString();
        String arenaId = JsonPath.<java.util.List<String>>read(venues, "$[?(@.name == 'Accor Arena')].id").getFirst();

        assertThat(mvc.delete().uri("/api/v1/venues/{id}", arenaId)).hasStatus(HttpStatus.CONFLICT);
    }

    @Test
    void exposesHealthProbesAndOpenApi() {
        assertThat(mvc.get().uri("/actuator/health/readiness")).hasStatusOk();
        assertThat(mvc.get().uri("/v3/api-docs")).hasStatusOk().bodyJson()
                .extractingPath("$.info.title").asString().isEqualTo("Guichet — API Catalogue");
    }
}
