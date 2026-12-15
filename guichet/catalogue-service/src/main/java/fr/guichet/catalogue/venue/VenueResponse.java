package fr.guichet.catalogue.venue;

import java.util.UUID;

public record VenueResponse(UUID id, String name, String address, String postalCode, String city, int capacity) {

    public static VenueResponse from(Venue venue) {
        return new VenueResponse(venue.getId(), venue.getName(), venue.getAddress(), venue.getPostalCode(),
                venue.getCity(), venue.getCapacity());
    }
}
