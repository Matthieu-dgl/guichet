import { PLATFORM, targetsFor, type Target } from '#lib/slo.ts';
import type { HistoryGranularity, SloHistory, SloKind } from '#lib/types.ts';

/**
 * Historique SLI simulé (données de test) : Prometheus ne garde que 7 jours, on fabrique donc des
 * mois de mesures plausibles pour les démonstrations. Tout est déterministe (même jour = mêmes
 * valeurs) et des incidents sont placés à quelques jours, semaines et mois d'aujourd'hui.
 */

const DAY = 86_400_000;
const APPS = ['catalogue', 'payment', 'reservation'];
/** Requêtes par jour, en semaine ordinaire */
const TRAFFIC: Record<string, number> = { catalogue: 60_000, reservation: 12_000, payment: 4_000 };
/** Lundi → dimanche : une billetterie vend surtout en fin de semaine */
const WEEKDAY = [0.8, 0.85, 0.95, 1.05, 1.45, 1.6, 1.2];

interface Incident {
	daysAgo: number;
	scope: string;
	kind: SloKind;
	/** Part d'événements ratés ce jour-là (requêtes) ou minutes d'arrêt (joignabilité, nœuds) */
	bad: number;
	label: string;
}

const INCIDENTS: Incident[] = [
	{ daysAgo: 2, scope: 'plateforme', kind: 'nodes', bad: 150, label: 'worker1 arrêté' },
	{ daysAgo: 2, scope: 'catalogue', kind: 'uptime', bad: 38, label: 'worker1 arrêté' },
	{ daysAgo: 2, scope: 'reservation', kind: 'uptime', bad: 36, label: 'worker1 arrêté' },
	{ daysAgo: 9, scope: 'payment', kind: 'availability', bad: 0.012, label: 'incident Stripe' },
	{ daysAgo: 9, scope: 'payment', kind: 'latency', bad: 0.07, label: 'incident Stripe' },
	{ daysAgo: 23, scope: 'reservation', kind: 'latency', bad: 0.09, label: 'index manquant' },
	{ daysAgo: 24, scope: 'reservation', kind: 'latency', bad: 0.05, label: 'index manquant' },
	{ daysAgo: 41, scope: 'catalogue', kind: 'availability', bad: 0.018, label: 'mauvais déploiement' },
	{ daysAgo: 41, scope: 'catalogue', kind: 'uptime', bad: 22, label: 'mauvais déploiement' },
	{ daysAgo: 68, scope: 'reservation', kind: 'uptime', bad: 240, label: 'panne PostgreSQL' },
	{ daysAgo: 67, scope: 'reservation', kind: 'uptime', bad: 75, label: 'panne PostgreSQL (reprise)' },
	{ daysAgo: 67, scope: 'reservation', kind: 'availability', bad: 0.01, label: 'panne PostgreSQL' },
	{ daysAgo: 96, scope: 'payment', kind: 'uptime', bad: 40, label: 'OOMKilled' },
	{ daysAgo: 130, scope: 'plateforme', kind: 'apiserver', bad: 0.004, label: 'etcd lent' },
	{ daysAgo: 150, scope: 'catalogue', kind: 'latency', bad: 0.04, label: 'cache désactivé' }
];

/** Générateur pseudo-aléatoire déterministe (mulberry32 sur un hachage FNV de la graine) */
function random(seed: string) {
	let h = 2166136261;
	for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
	return () => {
		h += 0x6d2b79f5;
		let t = h;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface Def {
	id: string;
	scope: string;
	kind: SloKind;
	title: string;
	unit: string;
	target: Target;
}

function definitions(): Def[] {
	const defs: Def[] = [];
	for (const app of APPS) {
		const t = targetsFor(app);
		defs.push({ id: `${app}/availability`, scope: app, kind: 'availability', title: 'Disponibilité', unit: 'requêtes', target: t.availability });
		defs.push({ id: `${app}/latency`, scope: app, kind: 'latency', title: 'Latence', unit: 'requêtes', target: t.latency });
		defs.push({ id: `${app}/uptime`, scope: app, kind: 'uptime', title: 'Joignabilité', unit: 'minutes', target: t.uptime });
	}
	defs.push({ id: 'plateforme/nodes', scope: 'plateforme', kind: 'nodes', title: 'Nœuds prêts', unit: 'minutes-nœud', target: PLATFORM.nodes });
	defs.push({ id: 'plateforme/apiserver', scope: 'plateforme', kind: 'apiserver', title: 'API Kubernetes', unit: 'requêtes', target: PLATFORM.apiserver });
	return defs;
}

/**
 * Part d'échecs « ordinaire » d'une journée, relative au budget d'erreur : le plus souvent bien en
 * dessous, et de temps en temps (4 % des jours) un petit accroc qui dépasse l'objectif.
 */
function noise(def: Def, rand: () => number): number {
	const budget = (100 - def.target.objective) / 100;
	const hiccup = rand() < 0.04 ? 1 + rand() : 0;
	return budget * (0.05 + 0.55 * rand() ** 2 + hiccup);
}

/** Bons événements et total d'un SLO pour le jour commençant à `day` (minuit UTC) */
function simulateDay(def: Def, day: number, today: number, now: number): { good: number; total: number } {
	const rand = random(`${def.id}|${day / DAY}`);
	const daysAgo = Math.round((today - day) / DAY);
	// Le jour en cours n'est compté que jusqu'à maintenant
	const elapsed = day === today ? Math.max(0.02, (now - day) / DAY) : 1;
	const weekday = WEEKDAY[(new Date(day).getUTCDay() + 6) % 7];
	const incident = INCIDENTS.filter((i) => i.daysAgo === daysAgo && i.scope === def.scope && i.kind === def.kind)
		.reduce((a, i) => a + i.bad, 0);

	switch (def.kind) {
		case 'availability':
		case 'latency': {
			const total = Math.round(TRAFFIC[def.scope] * weekday * (0.85 + 0.3 * rand()) * elapsed);
			return { good: Math.round(total * (1 - Math.min(1, noise(def, rand) + incident))), total };
		}
		case 'apiserver': {
			const total = Math.round(400_000 * (0.9 + 0.2 * rand()) * elapsed);
			return { good: Math.round(total * (1 - Math.min(1, noise(def, rand) + incident))), total };
		}
		case 'uptime': {
			const total = Math.round(1440 * elapsed);
			const blips = rand() < 0.08 ? 1 + Math.floor(rand() * 4) : 0; // redémarrage de pod de temps en temps
			return { good: Math.max(0, total - Math.min(total, blips + incident)), total };
		}
		case 'nodes': {
			const total = Math.round(3 * 1440 * elapsed);
			const blips = rand() < 0.03 ? 1 + Math.floor(rand() * 3) : 0;
			return { good: Math.max(0, total - Math.min(total, blips + incident)), total };
		}
	}
}

const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthFmt = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Périodes affichées : 30 jours, 12 semaines (du lundi) ou 6 mois civils, la dernière en cours */
function periods(granularity: HistoryGranularity, today: number) {
	const list: { label: string; start: number; end: number }[] = [];
	if (granularity === 'day') {
		for (let i = 29; i >= 0; i--) {
			const start = today - i * DAY;
			list.push({ label: dayFmt.format(start), start, end: start + DAY });
		}
	} else if (granularity === 'week') {
		const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
		for (let i = 11; i >= 0; i--) {
			const start = monday - i * 7 * DAY;
			list.push({ label: `sem. du ${weekFmt.format(start)}`, start, end: start + 7 * DAY });
		}
	} else {
		const d = new Date(today);
		for (let i = 5; i >= 0; i--) {
			const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1);
			const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i + 1, 1);
			list.push({ label: monthFmt.format(start), start, end });
		}
	}
	return list;
}

export function simulatedHistory(granularity: HistoryGranularity): SloHistory {
	const now = Date.now();
	const today = Math.floor(now / DAY) * DAY;
	const ranges = periods(granularity, today);

	const slos = definitions().map((def) => {
		const values = ranges.map(({ start, end }) => {
			let good = 0;
			let total = 0;
			for (let day = start; day < Math.min(end, today + DAY); day += DAY) {
				const v = simulateDay(def, day, today, now);
				good += v.good;
				total += v.total;
			}
			const sli = total > 0 ? (100 * good) / total : null;
			return { sli, good, total };
		});
		const good = values.reduce((a, v) => a + v.good, 0);
		const total = values.reduce((a, v) => a + v.total, 0);
		const incidents = INCIDENTS.filter(
			(i) => i.scope === def.scope && i.kind === def.kind && today - i.daysAgo * DAY >= ranges[0].start
		).map((i) => ({ day: today - i.daysAgo * DAY, label: i.label }));
		return {
			id: def.id,
			scope: def.scope,
			kind: def.kind,
			title: def.title,
			unit: def.unit,
			objective: def.target.objective,
			sla: def.target.sla,
			values,
			sli: total > 0 ? (100 * good) / total : null,
			bad: total - good,
			incidents
		};
	});

	return {
		simulated: true,
		granularity,
		generatedAt: now,
		periods: ranges.map(({ label, start, end }) => ({ label, start, end: Math.min(end, now) })),
		slos
	};
}
