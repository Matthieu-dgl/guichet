package fr.guichet.catalogue.event;

/** Grandes familles du catalogue, avec leur libellé affiché. */
public enum EventCategory {

    CONCERT("Concert"),
    THEATRE("Théâtre"),
    COMEDY("Humour"),
    OPERA("Opéra"),
    DANCE("Danse"),
    FESTIVAL("Festival");

    private final String label;

    EventCategory(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
