package fr.guichet.catalogue.venue;

import java.util.List;
import java.util.UUID;

import fr.guichet.catalogue.common.ConflictException;
import fr.guichet.catalogue.common.NotFoundException;
import fr.guichet.catalogue.event.PerformanceRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class VenueService {

    private final VenueRepository venues;
    private final PerformanceRepository performances;

    VenueService(VenueRepository venues, PerformanceRepository performances) {
        this.venues = venues;
        this.performances = performances;
    }

    public List<VenueResponse> findAll() {
        return venues.findAllByOrderByCityAscNameAsc().stream().map(VenueResponse::from).toList();
    }

    public VenueResponse findById(UUID id) {
        return VenueResponse.from(getVenue(id));
    }

    public Venue getVenue(UUID id) {
        return venues.findById(id).orElseThrow(() -> new NotFoundException("Lieu introuvable : " + id));
    }

    @Transactional
    public VenueResponse create(VenueRequest request) {
        if (venues.existsByNameIgnoreCase(request.name())) {
            throw new ConflictException("Un lieu porte déjà le nom « " + request.name() + " ».");
        }
        Venue venue = new Venue(request.name(), request.address(), request.postalCode(), request.city(),
                request.capacity());
        return VenueResponse.from(venues.save(venue));
    }

    @Transactional
    public VenueResponse update(UUID id, VenueRequest request) {
        Venue venue = getVenue(id);
        if (venues.existsByNameIgnoreCaseAndIdNot(request.name(), id)) {
            throw new ConflictException("Un lieu porte déjà le nom « " + request.name() + " ».");
        }
        venue.update(request.name(), request.address(), request.postalCode(), request.city(), request.capacity());
        return VenueResponse.from(venue);
    }

    @Transactional
    public void delete(UUID id) {
        Venue venue = getVenue(id);
        if (performances.existsByVenueId(id)) {
            throw new ConflictException("Ce lieu accueille des séances : supprimez-les d'abord.");
        }
        venues.delete(venue);
    }
}
