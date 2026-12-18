/**
 * Objectifs de niveau de service (SLO) et engagements (SLA), en pourcentage.
 *
 * - SLI : ce qui est mesuré (part de requêtes sans 5xx, part de requêtes assez rapides…)
 * - SLO : objectif interne sur la fenêtre glissante ; 100 % − SLO = budget d'erreur
 * - SLA : engagement « contractuel », plus bas que le SLO pour garder une marge
 */

/** Fenêtre glissante des SLO : limitée par la rétention de Prometheus (7 jours) */
export const SLO_WINDOW_DAYS = 7;

export interface Target {
	objective: number;
	sla: number;
}

export interface ServiceTargets {
	/** Requêtes HTTP sans erreur serveur (5xx) */
	availability: Target;
	/** Requêtes servies en moins de thresholdMs */
	latency: Target & { thresholdMs: number };
	/** Service joignable par Prometheus (up == 1), minute par minute */
	uptime: Target;
}

export const DEFAULT_SERVICE: ServiceTargets = {
	availability: { objective: 99.5, sla: 99 },
	latency: { objective: 99, sla: 95, thresholdMs: 500 },
	uptime: { objective: 99.5, sla: 99 }
};

/** Surcharges par service (label `app` des pods) */
export const SERVICES: Record<string, Partial<ServiceTargets>> = {
	// Lectures simples : on attend des réponses rapides
	catalogue: { latency: { objective: 99, sla: 95, thresholdMs: 300 } },
	// Chemin critique de l'achat ; Stripe ajoute sa propre latence
	payment: {
		availability: { objective: 99.9, sla: 99.5 },
		latency: { objective: 99, sla: 95, thresholdMs: 1000 }
	}
};

export const PLATFORM = {
	/** Nœuds Kubernetes à l'état Ready, minute par minute */
	nodes: { objective: 99.5, sla: 99 } satisfies Target,
	/** Requêtes à l'API Kubernetes sans 5xx (hors WATCH) */
	apiserver: { objective: 99.9, sla: 99.5 } satisfies Target
};

/**
 * Seuils de burn rate (vitesse de consommation du budget, 1 = budget épuisé pile en fin de fenêtre),
 * d'après les alertes multi-fenêtres du SRE workbook de Google.
 */
export const BURN = {
	/** Alerte immédiate : sur 1 h (confirmée sur 5 min) */
	page: 14.4,
	/** À traiter : sur 6 h */
	ticket: 6
};

/** Budget restant (%) sous lequel un SLO tenu est signalé « à risque » */
export const AT_RISK_BUDGET = 25;

export function targetsFor(app: string): ServiceTargets {
	return { ...DEFAULT_SERVICE, ...(SERVICES[app] ?? {}) };
}

/** Seuils de latence configurés (ms), tous services confondus */
export function latencyThresholds(): number[] {
	const all = [DEFAULT_SERVICE, ...Object.values(SERVICES)].map((s) => s.latency?.thresholdMs);
	return [...new Set(all.filter((ms): ms is number => typeof ms === 'number'))];
}
