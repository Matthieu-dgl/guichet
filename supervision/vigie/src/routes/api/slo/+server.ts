import { json } from '@sveltejs/kit';
import { promInstant, promRange, type Matrix, type Sample } from '#lib/server/clients.ts';
import {
	AT_RISK_BUDGET,
	BURN,
	PLATFORM,
	SLO_WINDOW_DAYS,
	latencyThresholds,
	targetsFor,
	type Target
} from '#lib/slo.ts';
import type { Point, Slo, SloKind, SloReport, SloWindow } from '#lib/types.ts';
import type { RequestHandler } from './$types';

/**
 * SLO calculés sur une fenêtre glissante, à partir de séries horaires (bons événements, total) :
 * les SLI sur 1 h, 6 h, 24 h et 7 j, l'historique et le burndown en découlent. Les requêtes sur
 * 7 jours sont coûteuses : le résultat est gardé en cache une minute.
 */

const STEP = 3600;
const WINDOW = SLO_WINDOW_DAYS * 86400;
const HOURS = WINDOW / STEP;
const CACHE_MS = 20_000;

const HTTP = 'job="kubernetes-pods", uri!~"/actuator.*"';
const COUNT = 'http_server_requests_seconds_count';
const SUM = 'http_server_requests_seconds_sum';
const BUCKET = 'http_server_requests_seconds_bucket';
const UP = '(max by (app) (up{job="kubernetes-pods"}))';
/**
 * 1 si le Deployment du service a au moins un réplica disponible, 0 sinon : kube-state-metrics publie
 * la série même à 0 réplica, donc un arrêt (volontaire ou non) compte comme des minutes ratées.
 */
const AVAILABLE =
	'(max by (app) (label_replace(kube_deployment_status_replicas_available, "app", "$1", "deployment", "(.+)")) > bool 0)';
const NODE_READY = '(max by (node) (kube_node_status_condition{condition="Ready", status="true"}))';
const API = 'verb!~"WATCH|CONNECT"';

/** Label `le` d'un seuil en secondes, quelle que soit son écriture (0.5, 0.50, 1, 1.0) */
function leMatcher(seconds: number) {
	const s = String(seconds);
	return s.includes('.') ? `le=~"${s.replace('.', '\\\\.')}0*"` : `le=~"${s}(\\\\.0+)?"`;
}

const rate5 = (metric: string, extra = '') => `sum by (app) (rate(${metric}{${HTTP}${extra}}[5m]))`;
/** Services ayant reçu du trafic sur les 5 dernières minutes */
const TRAFFIC = `(${rate5(COUNT)} > 0)`;
/** 1 si la latence moyenne sur 5 min est sous le seuil, 0 sinon ; absent sans trafic */
const fastSlice = (s: number) =>
	`((${rate5(SUM)} / ${rate5(COUNT)} <= bool ${s}) and on (app) ${TRAFFIC})`;

type Hourly = Map<number, number>;

let cache: { at: number; report: Promise<SloReport> } | null = null;

export const GET: RequestHandler = async () => {
	if (!cache || Date.now() - cache.at > CACHE_MS) {
		const report = compute();
		cache = { at: Date.now(), report };
		report.catch(() => (cache = null));
	}
	return json(await cache.report, { headers: { 'cache-control': 'no-store' } });
};

async function compute(): Promise<SloReport> {
	const end = Math.floor(Date.now() / 1000);
	const start = end - (HOURS - 1) * STEP;
	const times = Array.from({ length: HOURS }, (_, i) => start + i * STEP);

	const errors: string[] = [];
	const safe = <T>(label: string, promise: Promise<T>, fallback: T): Promise<T> =>
		promise.catch((err: unknown) => {
			errors.push(`${label} : ${err instanceof Error ? err.message : String(err)}`);
			return fallback;
		});
	const rng = (label: string, q: string) =>
		safe(label, promRange(q, start, end, STEP), [] as Matrix[]);
	const inst = (label: string, q: string) => safe(label, promInstant(q), [] as Sample[]);

	const thresholds = latencyThresholds();
	const seconds = (ms: number) => ms / 1000;

	const [
		reqTotal,
		reqBad,
		reqTotal5,
		reqBad5,
		withBuckets,
		upGood,
		upTotal,
		availGood,
		availTotal,
		nodesGood,
		nodesTotal,
		apiTotal,
		apiBad,
		apiTotal5,
		apiBad5,
		bucketGood,
		bucketGood5,
		sliceGood,
		sliceTotal
	] = await Promise.all([
		rng('SLO requêtes', `sum by (app) (increase(${COUNT}{${HTTP}}[1h]))`),
		rng('SLO erreurs 5xx', `sum by (app) (increase(${COUNT}{${HTTP}, status=~"5.."}[1h]))`),
		inst('SLO requêtes 5 min', `sum by (app) (increase(${COUNT}{${HTTP}}[5m]))`),
		inst('SLO erreurs 5 min', `sum by (app) (increase(${COUNT}{${HTTP}, status=~"5.."}[5m]))`),
		inst('histogrammes de latence', `count by (app) (${BUCKET}{${HTTP}})`),
		rng('SLO joignabilité', `sum_over_time(${UP}[1h:1m])`),
		rng('SLO joignabilité (total)', `count_over_time(${UP}[1h:1m])`),
		rng('SLO réplicas disponibles', `sum_over_time(${AVAILABLE}[1h:1m])`),
		rng('SLO réplicas disponibles (total)', `count_over_time(${AVAILABLE}[1h:1m])`),
		rng('SLO nœuds', `sum(sum_over_time(${NODE_READY}[1h:1m]))`),
		rng('SLO nœuds (total)', `sum(count_over_time(${NODE_READY}[1h:1m]))`),
		rng('SLO API Kubernetes', `sum(increase(apiserver_request_total{${API}}[1h]))`),
		rng('SLO API Kubernetes 5xx', `sum(increase(apiserver_request_total{${API}, code=~"5.."}[1h]))`),
		inst('SLO API Kubernetes 5 min', `sum(increase(apiserver_request_total{${API}}[5m]))`),
		inst('SLO API Kubernetes 5xx 5 min', `sum(increase(apiserver_request_total{${API}, code=~"5.."}[5m]))`),
		Promise.all(
			thresholds.map((ms) =>
				rng(
					`SLO latence ${ms} ms`,
					`sum by (app) (increase(${BUCKET}{${HTTP}, ${leMatcher(seconds(ms))}}[1h]))`
				)
			)
		),
		Promise.all(
			thresholds.map((ms) =>
				inst(
					`SLO latence ${ms} ms (5 min)`,
					`sum by (app) (increase(${BUCKET}{${HTTP}, ${leMatcher(seconds(ms))}}[5m]))`
				)
			)
		),
		Promise.all(
			thresholds.map((ms) =>
				rng(`SLO latence moyenne ${ms} ms`, `sum_over_time(${fastSlice(seconds(ms))}[1h:5m])`)
			)
		),
		rng('SLO latence (tranches)', `count_over_time(${TRAFFIC}[1h:5m])`)
	]);

	// --- Mise en forme : séries horaires et valeurs instantanées, par app ---
	const hourly = (matrix: Matrix[], label = 'app') =>
		new Map<string, Hourly>(
			matrix.map((m) => [
				m.metric[label] ?? '',
				new Map(m.points.map(([t, v]) => [Math.round(t), v]))
			])
		);
	const instant = (samples: Sample[], label = 'app') =>
		new Map(samples.map((s) => [s.metric[label] ?? '', s.value]));
	const byThreshold = <T>(list: T[]) => new Map(thresholds.map((ms, i) => [ms, list[i]]));

	const total = hourly(reqTotal);
	const bad = hourly(reqBad);
	const total5 = instant(reqTotal5);
	const bad5 = instant(reqBad5);
	const buckets = new Set(withBuckets.map((s) => s.metric.app));
	const up = hourly(upGood);
	const upAll = hourly(upTotal);
	const avail = hourly(availGood);
	const availAll = hourly(availTotal);
	const bucketH = byThreshold(bucketGood.map((m) => hourly(m)));
	const bucket5 = byThreshold(bucketGood5.map((s) => instant(s)));
	const sliceH = byThreshold(sliceGood.map((m) => hourly(m)));
	const slices = hourly(sliceTotal);

	/** Bons événements = total − mauvais, heure par heure */
	const minus = (all?: Hourly, failed?: Hourly): Hourly | undefined =>
		all && new Map([...all].map(([t, v]) => [t, v - (failed?.get(t) ?? 0)]));

	interface Def {
		scope: string;
		kind: SloKind;
		title: string;
		sliLabel: string;
		unit: string;
		target: Target;
		good?: Hourly;
		total?: Hourly;
		/** Fenêtre de 5 min, pour confirmer une alerte rapide (requêtes uniquement) */
		five?: { good: number; total: number } | null;
	}

	const build = (def: Def): Slo => {
		const { objective, sla } = def.target;
		const present = times.map((t) => def.total?.has(t) ?? false);
		const tot = times.map((t) => Math.max(0, def.total?.get(t) ?? 0));
		// increase() extrapole : on borne les bons événements au total de l'heure
		const good = times.map((t, i) => Math.min(tot[i], Math.max(0, def.good?.get(t) ?? 0)));
		const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
		const sliOver = (hours: number) => {
			const n = sum(tot.slice(-hours));
			return n > 0 ? (100 * sum(good.slice(-hours))) / n : null;
		};
		const burn = (sli: number | null) => (sli === null ? null : (100 - sli) / (100 - objective));

		const windows: SloWindow[] = [];
		if (def.five !== undefined) {
			const f = def.five;
			const sli = f && f.total > 0 ? Math.min(100, (100 * Math.max(0, f.good)) / f.total) : null;
			windows.push({ key: '5 min', sli, burnRate: burn(sli) });
		}
		for (const [key, hours] of [
			['1 h', 1],
			['6 h', 6],
			['24 h', 24],
			[`${SLO_WINDOW_DAYS} j`, HOURS]
		] as const) {
			const sli = sliOver(hours);
			windows.push({ key, sli, burnRate: burn(sli) });
		}
		const w = (key: string) => windows.find((x) => x.key === key)?.burnRate ?? null;

		const totalSum = sum(tot);
		const goodSum = sum(good);
		const sli = totalSum > 0 ? (100 * goodSum) / totalSum : null;
		const allowed = totalSum * (1 - objective / 100);
		const spent = totalSum - goodSum;
		const remaining = sli === null ? null : allowed > 0 ? 100 * (1 - spent / allowed) : 100;
		const burnDay = w('24 h');
		const exhaustion =
			remaining === null
				? null
				: remaining <= 0
					? 0
					: burnDay && burnDay > 0
						? ((remaining / 100) * WINDOW) / burnDay
						: null;

		const b5 = w('5 min');
		const b1 = w('1 h');
		const b6 = w('6 h');
		const alert =
			b1 !== null && b1 >= BURN.page && (def.five === undefined || b5 === null || b5 >= BURN.page)
				? 'page'
				: b6 !== null && b6 >= BURN.ticket
					? 'ticket'
					: null;
		const state =
			sli === null
				? 'nodata'
				: sli < sla
					? 'sla'
					: sli < objective
						? 'slo'
						: alert || (remaining ?? 100) < AT_RISK_BUDGET
							? 'risk'
							: 'ok';

		const history: Point[] = [];
		const burndown: Point[] = [];
		let cumulated = 0;
		times.forEach((t, i) => {
			if (!present[i]) return;
			if (tot[i] > 0) history.push([t, (100 * good[i]) / tot[i]]);
			cumulated += tot[i] - good[i];
			if (allowed > 0) burndown.push([t, 100 * (1 - cumulated / allowed)]);
		});

		return {
			id: `${def.scope}/${def.kind}`,
			scope: def.scope,
			kind: def.kind,
			title: def.title,
			sliLabel: def.sliLabel,
			unit: def.unit,
			objective,
			sla,
			sli,
			good: totalSum > 0 ? goodSum : null,
			total: totalSum > 0 ? totalSum : null,
			budgetAllowed: sli === null ? null : allowed,
			budgetSpent: sli === null ? null : spent,
			budgetRemaining: remaining,
			exhaustion,
			windows,
			alert,
			state,
			coverage: present.filter(Boolean).length / HOURS,
			history,
			burndown
		};
	};

	// --- Services applicatifs (pods collectés par le job kubernetes-pods) ---
	const apps = [...new Set([...upAll.keys(), ...total.keys()])].filter(Boolean).sort();
	const slos: Slo[] = [];

	for (const app of apps) {
		const t = targetsFor(app);
		const ms = t.latency.thresholdMs;
		const appTotal5 = total5.get(app);
		const five = (good: number | undefined) =>
			appTotal5 === undefined ? null : { good: good ?? 0, total: appTotal5 };

		slos.push(
			build({
				scope: app,
				kind: 'availability',
				title: 'Disponibilité',
				sliLabel: 'Requêtes HTTP sans erreur serveur (5xx)',
				unit: 'requêtes',
				target: t.availability,
				good: minus(total.get(app), bad.get(app)),
				total: total.get(app),
				five: five(appTotal5 === undefined ? undefined : appTotal5 - (bad5.get(app) ?? 0))
			})
		);

		slos.push(
			buckets.has(app)
				? build({
						scope: app,
						kind: 'latency',
						title: 'Latence',
						sliLabel: `Requêtes servies en moins de ${ms} ms`,
						unit: 'requêtes',
						target: t.latency,
						good: bucketH.get(ms)?.get(app),
						total: total.get(app),
						five: five(bucket5.get(ms)?.get(app))
					})
				: build({
						scope: app,
						kind: 'latency',
						title: 'Latence',
						sliLabel: `Tranches de 5 min où la latence moyenne reste sous ${ms} ms`,
						unit: 'tranches de 5 min',
						target: t.latency,
						good: sliceH.get(ms)?.get(app),
						total: slices.get(app)
					})
		);

		// Réplicas disponibles (arrêts compris) ; à défaut de Deployment, la collecte Prometheus
		const byDeployment = availAll.has(app);
		slos.push(
			build({
				scope: app,
				kind: 'uptime',
				title: 'Joignabilité',
				sliLabel: byDeployment
					? 'Minutes avec au moins un réplica disponible (arrêts compris)'
					: 'Minutes où au moins une instance répond à Prometheus',
				unit: 'minutes',
				target: t.uptime,
				good: byDeployment ? avail.get(app) : up.get(app),
				total: byDeployment ? availAll.get(app) : upAll.get(app)
			})
		);
	}

	// --- Plateforme ---
	slos.push(
		build({
			scope: 'plateforme',
			kind: 'nodes',
			title: 'Nœuds prêts',
			sliLabel: 'Minutes où chaque nœud Kubernetes est Ready',
			unit: 'minutes-nœud',
			target: PLATFORM.nodes,
			good: hourly(nodesGood).get(''),
			total: hourly(nodesTotal).get('')
		})
	);
	const api5 = apiTotal5.length ? apiTotal5[0].value : undefined;
	const apiAll = hourly(apiTotal).get('');
	slos.push(
		build({
			scope: 'plateforme',
			kind: 'apiserver',
			title: 'API Kubernetes',
			sliLabel: 'Requêtes à l’API Kubernetes sans 5xx (hors WATCH)',
			unit: 'requêtes',
			target: PLATFORM.apiserver,
			good: minus(apiAll, hourly(apiBad).get('')),
			total: apiAll,
			five: api5 === undefined ? null : { good: api5 - (apiBad5[0]?.value ?? 0), total: api5 }
		})
	);

	return {
		generatedAt: Date.now(),
		windowDays: SLO_WINDOW_DAYS,
		thresholds: { page: BURN.page, ticket: BURN.ticket },
		slos,
		errors
	};
}
