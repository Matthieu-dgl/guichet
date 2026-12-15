-- Jeu de données de démonstration du catalogue Guichet.
-- Les artistes et spectacles sont fictifs (ou des classiques du domaine public).
-- Ne s'exécute que si le catalogue est vide : sans effet sur une base déjà remplie.
-- Les dates sont relatives au jour du chargement (J+n à 20h, heure de Paris).

create or replace function pg_temp.seed_performance(p_slug text, p_venue text, p_days integer,
                                                    p_labels text[], p_prices integer[],
                                                    p_hour integer default 20)
    returns void
    language plpgsql
as
$$
declare
    v_id uuid := gen_random_uuid();
begin
    insert into performance (id, event_id, venue_id, starts_at, status, created_at, updated_at)
    select v_id,
           e.id,
           v.id,
           (date_trunc('day', now() at time zone 'Europe/Paris') + make_interval(days => p_days, hours => p_hour))
               at time zone 'Europe/Paris',
           'SCHEDULED',
           now(),
           now()
    from event e
             join venue v on v.name = p_venue
    where e.slug = p_slug;

    if not found then
        raise exception 'demo data: événement % ou lieu % introuvable', p_slug, p_venue;
    end if;

    insert into price_tier (performance_id, sort_order, label, price_cents)
    select v_id, i - 1, p_labels[i], p_prices[i]
    from generate_subscripts(p_labels, 1) as i;
end
$$;

do
$$
begin
    if exists (select 1 from event) then
        return;
    end if;

    insert into venue (id, name, address, postal_code, city, capacity, created_at, updated_at)
    values (gen_random_uuid(), 'Accor Arena', '8 Boulevard de Bercy', '75012', 'Paris', 20300, now(), now()),
           (gen_random_uuid(), 'Zénith Paris – La Villette', '211 Avenue Jean Jaurès', '75019', 'Paris', 6293, now(), now()),
           (gen_random_uuid(), 'L''Olympia', '28 Boulevard des Capucines', '75009', 'Paris', 1996, now(), now()),
           (gen_random_uuid(), 'Comédie-Française – Salle Richelieu', 'Place Colette', '75001', 'Paris', 862, now(), now()),
           (gen_random_uuid(), 'Théâtre des Célestins', '4 Rue Charles Dullin', '69002', 'Lyon', 1000, now(), now()),
           (gen_random_uuid(), 'Halle Tony Garnier', '20 Place Docteurs Charles et Christophe Mérieux', '69007', 'Lyon', 17000, now(), now()),
           (gen_random_uuid(), 'Le Dôme', '48 Avenue de Saint-Just', '13004', 'Marseille', 8500, now(), now()),
           (gen_random_uuid(), 'Grand-Théâtre de Bordeaux', 'Place de la Comédie', '33000', 'Bordeaux', 1114, now(), now()),
           (gen_random_uuid(), 'Zénith de Lille', '1 Boulevard des Cités Unies', '59777', 'Lille', 7000, now(), now());

    insert into event (id, slug, title, subtitle, description, category, status, duration_minutes, min_age,
                       image_url, featured, created_at, updated_at)
    values (gen_random_uuid(), 'nova-lune-orbites', 'Nova Lune', 'Tournée Orbites',
            'Nova Lune revient sur scène avec Orbites, un show pop-électro pensé comme un voyage spatial : nappes de synthés, voix aériennes et une scénographie lumineuse à 360°.',
            'CONCERT', 'PUBLISHED', 120, null, null, true, now(), now()),
           (gen_random_uuid(), 'les-echos-du-vent', 'Les Échos du Vent', 'Folk acoustique',
            'Trois voix, deux guitares et un violoncelle. Les Échos du Vent signent un concert intimiste où les harmonies folk rencontrent la chanson française.',
            'CONCERT', 'PUBLISHED', 100, null, null, false, now(), now()),
           (gen_random_uuid(), 'kaleido-live', 'Kaleido', 'Live audiovisuel immersif',
            'Le duo Kaleido fusionne techno mélodique et art numérique : chaque morceau est accompagné de visuels génératifs projetés en temps réel sur des écrans géants.',
            'CONCERT', 'PUBLISHED', 110, 12, null, false, now(), now()),
           (gen_random_uuid(), 'quartet-minuit', 'Quartet Minuit', 'Jazz & standards revisités',
            'Le Quartet Minuit revisite les grands standards du jazz avec une énergie contemporaine. Une soirée feutrée entre swing, ballades et improvisations.',
            'CONCERT', 'PUBLISHED', 90, null, null, false, now(), now()),
           (gen_random_uuid(), 'cyrano-de-bergerac', 'Cyrano de Bergerac', 'Edmond Rostand — nouvelle mise en scène',
            'Panache, verve et amour impossible : la pièce culte d''Edmond Rostand dans une mise en scène nouvelle, portée par une troupe de quinze comédiens.',
            'THEATRE', 'PUBLISHED', 165, 10, null, true, now(), now()),
           (gen_random_uuid(), 'le-misanthrope', 'Le Misanthrope', 'Molière',
            'Alceste ne supporte plus l''hypocrisie de ses contemporains. La comédie de Molière, d''une modernité troublante, dans un décor épuré.',
            'THEATRE', 'PUBLISHED', 130, null, null, false, now(), now()),
           (gen_random_uuid(), 'le-malade-imaginaire', 'Le Malade imaginaire', 'Molière',
            'Argan se croit malade et veut marier sa fille à un médecin. La dernière comédie de Molière, entre farce et satire, pour toute la famille.',
            'THEATRE', 'PUBLISHED', 120, 8, null, false, now(), now()),
           (gen_random_uuid(), 'ines-brahimi-presque-adulte', 'Inès Brahimi', 'Presque adulte',
            'Après un premier spectacle à guichets fermés, Inès Brahimi raconte ses débuts ratés dans la vie d''adulte : colocation, impôts et premiers rendez-vous.',
            'COMEDY', 'PUBLISHED', 85, 12, null, true, now(), now()),
           (gen_random_uuid(), 'les-improvisibles', 'Les Improvisibles', 'Match d''improvisation',
            'Deux équipes, un arbitre et vos suggestions : chaque soir un spectacle unique, entièrement improvisé.',
            'COMEDY', 'PUBLISHED', 90, null, null, false, now(), now()),
           (gen_random_uuid(), 'la-traviata', 'La Traviata', 'Giuseppe Verdi',
            'L''opéra le plus joué au monde : la passion tragique de Violetta et Alfredo, avec orchestre et chœur, surtitré en français.',
            'OPERA', 'PUBLISHED', 170, null, null, false, now(), now()),
           (gen_random_uuid(), 'le-lac-des-cygnes', 'Le Lac des cygnes', 'Ballet en quatre actes — Tchaïkovski',
            'Quarante danseurs sur scène pour le plus célèbre des ballets classiques, sur la partition de Tchaïkovski interprétée par un orchestre live.',
            'DANCE', 'PUBLISHED', 140, null, null, true, now(), now()),
           (gen_random_uuid(), 'lumieres-d-hiver', 'Lumières d''Hiver', 'Festival électro & pop — 2 jours',
            'Deux jours, deux scènes et vingt artistes de la nouvelle scène électro et pop, au cœur d''une halle transformée en forêt de lumière.',
            'FESTIVAL', 'PUBLISHED', 600, null, null, false, now(), now()),
           -- Brouillon : non visible dans le catalogue public
           (gen_random_uuid(), 'projet-ondes', 'Projet Ondes', 'Création en cours',
            'Spectacle en préparation, non encore annoncé.',
            'CONCERT', 'DRAFT', 90, null, null, false, now(), now()),
           -- Publié mais déjà passé : n'apparaît plus dans les listes
           (gen_random_uuid(), 'retrospective-sonore', 'Rétrospective Sonore', 'Dernière date',
            'Le concert d''adieu, déjà joué.',
            'CONCERT', 'PUBLISHED', 120, null, null, false, now(), now());

    perform pg_temp.seed_performance('nova-lune-orbites', 'Accor Arena', 21,
                                     array ['Fosse', 'Catégorie 1', 'Catégorie 2'], array [5900, 7900, 4900]);
    perform pg_temp.seed_performance('nova-lune-orbites', 'Halle Tony Garnier', 28,
                                     array ['Fosse', 'Catégorie 1', 'Catégorie 2'], array [5500, 7500, 4500]);
    perform pg_temp.seed_performance('nova-lune-orbites', 'Le Dôme', 35,
                                     array ['Fosse', 'Catégorie 1'], array [5500, 6900]);

    perform pg_temp.seed_performance('les-echos-du-vent', 'L''Olympia', 9,
                                     array ['Placement libre', 'Balcon'], array [3900, 4500]);
    perform pg_temp.seed_performance('les-echos-du-vent', 'L''Olympia', 10,
                                     array ['Placement libre', 'Balcon'], array [3900, 4500]);

    perform pg_temp.seed_performance('kaleido-live', 'Zénith Paris – La Villette', 45,
                                     array ['Fosse', 'Gradins'], array [4200, 5200], 21);
    perform pg_temp.seed_performance('kaleido-live', 'Zénith de Lille', 52,
                                     array ['Fosse', 'Gradins'], array [3900, 4900], 21);

    perform pg_temp.seed_performance('quartet-minuit', 'Grand-Théâtre de Bordeaux', 14,
                                     array ['Orchestre', 'Balcon'], array [3500, 2500]);

    perform pg_temp.seed_performance('cyrano-de-bergerac', 'Comédie-Française – Salle Richelieu', 5,
                                     array ['Orchestre', 'Corbeille', 'Poulailler'], array [6200, 4500, 1800]);
    perform pg_temp.seed_performance('cyrano-de-bergerac', 'Comédie-Française – Salle Richelieu', 6,
                                     array ['Orchestre', 'Corbeille', 'Poulailler'], array [6200, 4500, 1800]);
    perform pg_temp.seed_performance('cyrano-de-bergerac', 'Comédie-Française – Salle Richelieu', 12,
                                     array ['Orchestre', 'Corbeille', 'Poulailler'], array [6200, 4500, 1800]);
    perform pg_temp.seed_performance('cyrano-de-bergerac', 'Comédie-Française – Salle Richelieu', 13,
                                     array ['Orchestre', 'Corbeille', 'Poulailler'], array [6200, 4500, 1800], 15);

    perform pg_temp.seed_performance('le-misanthrope', 'Théâtre des Célestins', 18,
                                     array ['Parterre', 'Balcon'], array [3800, 2400]);
    perform pg_temp.seed_performance('le-misanthrope', 'Théâtre des Célestins', 19,
                                     array ['Parterre', 'Balcon'], array [3800, 2400]);

    perform pg_temp.seed_performance('le-malade-imaginaire', 'Grand-Théâtre de Bordeaux', 40,
                                     array ['Orchestre', 'Balcon', 'Tarif réduit'], array [4200, 2900, 1500]);

    perform pg_temp.seed_performance('ines-brahimi-presque-adulte', 'L''Olympia', 25,
                                     array ['Placement libre'], array [3500]);
    perform pg_temp.seed_performance('ines-brahimi-presque-adulte', 'Le Dôme', 60,
                                     array ['Catégorie 1', 'Catégorie 2'], array [3900, 2900]);

    perform pg_temp.seed_performance('les-improvisibles', 'Théâtre des Célestins', 8,
                                     array ['Plein tarif', 'Tarif réduit'], array [2200, 1500]);

    perform pg_temp.seed_performance('la-traviata', 'Grand-Théâtre de Bordeaux', 30,
                                     array ['Catégorie 1', 'Catégorie 2', 'Catégorie 3'], array [9500, 6500, 3000]);
    perform pg_temp.seed_performance('la-traviata', 'Grand-Théâtre de Bordeaux', 32,
                                     array ['Catégorie 1', 'Catégorie 2', 'Catégorie 3'], array [9500, 6500, 3000], 15);

    perform pg_temp.seed_performance('le-lac-des-cygnes', 'Zénith Paris – La Villette', 70,
                                     array ['Carré Or', 'Catégorie 1', 'Catégorie 2'], array [8900, 6500, 4500]);
    perform pg_temp.seed_performance('le-lac-des-cygnes', 'Halle Tony Garnier', 75,
                                     array ['Carré Or', 'Catégorie 1', 'Catégorie 2'], array [8500, 6200, 4200]);

    perform pg_temp.seed_performance('lumieres-d-hiver', 'Halle Tony Garnier', 90,
                                     array ['Pass 1 jour', 'Pass 2 jours'], array [4900, 8500], 16);
    perform pg_temp.seed_performance('lumieres-d-hiver', 'Halle Tony Garnier', 91,
                                     array ['Pass 1 jour', 'Pass 2 jours'], array [4900, 8500], 16);

    perform pg_temp.seed_performance('projet-ondes', 'L''Olympia', 100,
                                     array ['Placement libre'], array [3000]);
    perform pg_temp.seed_performance('retrospective-sonore', 'Zénith de Lille', -10,
                                     array ['Fosse'], array [4000]);
end
$$;
