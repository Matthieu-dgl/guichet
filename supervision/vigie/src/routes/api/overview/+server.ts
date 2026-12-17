import { json } from '@sveltejs/kit';
import {
	lokiInstant,
	lokiMetricRange,
	promInstant,
	promRange,
	type Matrix,
	type Sample
} from '#lib/server/clients.ts';
import type {
	NodeStatus,
	Overview,
	PodStatus,
	Point,
	RangeKey,
	Series,
	ServiceStatus
} from '#lib/types.ts';
import type { RequestHandler } from './$types';

const RANGES: Record<RangeKey, { seconds: number; step: number }> = {
	'15m': { seconds: 15 * 60, step: 15 },
	'1h': { seconds: 3600, step: 30 },
	'6h': { seconds: 6 * 3600, step: 180 },
	'24h': { seconds: 24 * 3600, step: 720 }
};

/** Lignes de logs considérées comme des erreurs */
const ERROR_FILTER = '|~ `(?i)\\b(error|exception|fatal|panic)\\b`';
const ALL_LOGS = '{namespace=~".+"}';
/** Requêtes HTTP applicatives (hors sondes et collecte Actuator) */
const HTTP = 'job="kubernetes-pods", uri!~"/actuator.*"';

export const GET: RequestHandler = async ({ url }) => {
	const range = (url.searchParams.get('range') ?? '1h') as RangeKey;
	const { seconds, step } = RANGES[range] ?? RANGES['1h'];
	const end = Math.floor(Date.now() / 1000);
	const start = end - seconds;
	// Fenêtre des rate() des graphiques : au moins 2 min, et au moins 2 pas
	const win = `${Math.max(120, step * 2)}s`;

	const errors: string[] = [];
	const safe = <T>(label: string, promise: Promise<T>, fallback: T): Promise<T> =>
		promise.catch((err: unknown) => {
			errors.push(`${label} : ${err instanceof Error ? err.message : String(err)}`);
			return fallback;
		});
	const inst = (label: string, q: string) => safe(label, promInstant(q), [] as Sample[]);
	const rng = (label: string, q: string) => safe(label, promRange(q, start, end, step), [] as Matrix[]);

	const cpuQuery = '100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[2m])))';

	const [
		unameInfo,
		nodeCpu,
		nodeMem,
		nodeMemTotal,
		nodeDisk,
		nodeLoad,
		nodeUptime,
		nodeReady,
		cpuHistory,
		podPhase,
		podReady,
		podRestarts,
		podCpu,
		podMem,
		podInfo,
		restarts1h,
		targets,
		svcUp,
		svcRps,
		svcErrors,
		svcLatency,
		svcHeapUsed,
		svcHeapMax,
		rpsHistory,
		memByNamespace,
		logsRate,
		errorsRate,
		logsHistory,
		errorsHistory
	] = await Promise.all([
		inst('nœuds', 'node_uname_info'),
		inst('CPU des nœuds', cpuQuery),
		inst('mémoire des nœuds', '100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)'),
		inst('mémoire totale', 'node_memory_MemTotal_bytes'),
		inst(
			'disques',
			'100 * (1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"})'
		),
		inst('charge', 'node_load1'),
		inst('uptime', 'time() - node_boot_time_seconds'),
		inst('état des nœuds', 'kube_node_status_condition{condition="Ready", status="true"}'),
		rng('historique CPU', cpuQuery),
		inst('phase des pods', 'kube_pod_status_phase == 1'),
		inst('pods prêts', 'kube_pod_status_ready{condition="true"}'),
		inst('redémarrages', 'sum by (namespace, pod) (kube_pod_container_status_restarts_total)'),
		inst('CPU des pods', 'sum by (namespace, pod) (rate(container_cpu_usage_seconds_total{container!=""}[2m]))'),
		inst('mémoire des pods', 'sum by (namespace, pod) (container_memory_working_set_bytes{container!=""})'),
		inst('placement des pods', 'kube_pod_info'),
		inst('redémarrages 1 h', 'sum(increase(kube_pod_container_status_restarts_total[1h]))'),
		inst('cibles', 'up'),
		inst('services', 'max by (app) (up{job="kubernetes-pods"})'),
		inst('trafic', `sum by (app) (rate(http_server_requests_seconds_count{${HTTP}}[2m]))`),
		inst('erreurs HTTP', `sum by (app) (rate(http_server_requests_seconds_count{${HTTP}, status=~"5.."}[2m]))`),
		inst(
			'latence',
			`1000 * sum by (app) (rate(http_server_requests_seconds_sum{${HTTP}}[5m])) / sum by (app) (rate(http_server_requests_seconds_count{${HTTP}}[5m]))`
		),
		inst('heap', 'sum by (app) (jvm_memory_used_bytes{job="kubernetes-pods", area="heap"})'),
		inst('heap max', 'sum by (app) (jvm_memory_max_bytes{job="kubernetes-pods", area="heap"} > 0)'),
		rng('historique trafic', `sum by (app) (rate(http_server_requests_seconds_count{${HTTP}}[${win}]))`),
		rng('mémoire par namespace', 'sum by (namespace) (container_memory_working_set_bytes{container!=""})'),
		safe('débit de logs', lokiInstant(`sum(rate(${ALL_LOGS}[5m])) * 60`), [] as Sample[]),
		safe('erreurs dans les logs', lokiInstant(`sum(rate(${ALL_LOGS} ${ERROR_FILTER} [5m])) * 60`), [] as Sample[]),
		safe(
			'historique des logs',
			lokiMetricRange(`sum by (namespace) (rate(${ALL_LOGS}[${win}])) * 60`, start, end, step),
			[] as Matrix[]
		),
		safe(
			'historique des erreurs',
			lokiMetricRange(`sum by (app) (rate(${ALL_LOGS} ${ERROR_FILTER} [${win}])) * 60`, start, end, step),
			[] as Matrix[]
		)
	]);

	// --- Nœuds : node-exporter (instance ip:9100) rapproché du nom Kubernetes ---
	const byInstance = (samples: Sample[]) => new Map(samples.map((s) => [s.metric.instance, s.value]));
	const cpu = byInstance(nodeCpu);
	const mem = byInstance(nodeMem);
	const memTotal = byInstance(nodeMemTotal);
	const disk = byInstance(nodeDisk);
	const load = byInstance(nodeLoad);
	const uptime = byInstance(nodeUptime);
	const ready = new Map(nodeReady.map((s) => [s.metric.node, s.value === 1]));
	const cpuSeries = new Map(cpuHistory.map((m) => [m.metric.instance, m.points]));

	const nodes: NodeStatus[] = unameInfo
		.map(({ metric }) => {
			const instance = metric.instance;
			const name = metric.nodename ?? instance;
			return {
				name,
				ip: instance.split(':')[0],
				ready: ready.get(name) ?? false,
				cpu: cpu.get(instance) ?? null,
				memory: mem.get(instance) ?? null,
				memoryTotal: memTotal.get(instance) ?? null,
				disk: disk.get(instance) ?? null,
				load1: load.get(instance) ?? null,
				uptime: uptime.get(instance) ?? null,
				cpuHistory: cpuSeries.get(instance) ?? []
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));
	const nodeName = new Map(nodes.map((n) => [`${n.ip}:9100`, n.name]));

	// --- Pods : kube-state-metrics + cAdvisor, clé namespace/pod ---
	const key = (m: Record<string, string>) => `${m.namespace}/${m.pod}`;
	const keyed = (samples: Sample[]) => new Map(samples.map((s) => [key(s.metric), s.value]));
	const readyByPod = keyed(podReady);
	const restartsByPod = keyed(podRestarts);
	const cpuByPod = keyed(podCpu);
	const memByPod = keyed(podMem);
	const nodeByPod = new Map(podInfo.map((s) => [key(s.metric), s.metric.node ?? '']));

	const pods: PodStatus[] = podPhase
		.map(({ metric }) => {
			const k = key(metric);
			return {
				namespace: metric.namespace,
				name: metric.pod,
				node: nodeByPod.get(k) ?? '',
				phase: metric.phase,
				ready: readyByPod.get(k) === 1,
				restarts: restartsByPod.get(k) ?? 0,
				cpu: cpuByPod.get(k) ?? null,
				memory: memByPod.get(k) ?? null
			};
		})
		.sort((a, b) => a.namespace.localeCompare(b.namespace) || a.name.localeCompare(b.name));

	// --- Services applicatifs (pods annotés prometheus.io/scrape) ---
	const byApp = (samples: Sample[]) => new Map(samples.map((s) => [s.metric.app, s.value]));
	const rps = byApp(svcRps);
	const errs = byApp(svcErrors);
	const latency = byApp(svcLatency);
	const heapUsed = byApp(svcHeapUsed);
	const heapMax = byApp(svcHeapMax);
	const rpsSeries = new Map(rpsHistory.map((m) => [m.metric.app, m.points]));

	const services: ServiceStatus[] = svcUp
		.filter((s) => s.metric.app)
		.map(({ metric, value }) => {
			const app = metric.app;
			const up = value === 1;
			// Pas de série = aucune requête applicative reçue : 0 req/s si le service répond
			const r = rps.get(app) ?? (up ? 0 : null);
			const e = errs.get(app) ?? 0;
			const lat = latency.get(app);
			return {
				name: app,
				up,
				rps: r,
				errorRate: r && r > 0 ? (100 * e) / r : null,
				// Sans trafic, la latence moyenne (0/0) n'a pas de sens
				latencyMs: r && r > 0 && lat !== undefined && Number.isFinite(lat) ? lat : null,
				heapUsed: heapUsed.get(app) ?? null,
				heapMax: heapMax.get(app) ?? null,
				rpsHistory: rpsSeries.get(app) ?? []
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));

	const series = (matrix: Matrix[], label: string, rename?: Map<string, string>): Series[] =>
		matrix
			.map((m) => {
				const raw = m.metric[label] ?? '(aucun)';
				return { name: rename?.get(raw) ?? raw, points: m.points };
			})
			.sort((a, b) => a.name.localeCompare(b.name));

	/** Loki n'émet pas de point quand aucune ligne n'a été vue : ce sont des comptages, donc 0 */
	const zeroFill = (matrix: Matrix[]): Matrix[] =>
		matrix.map((m) => {
			if (m.points.length === 0) return m;
			const values = new Map(m.points.map(([t, v]) => [Math.round(t), v]));
			let t0 = Math.round(m.points[0][0]);
			while (t0 - step >= start) t0 -= step;
			const points: Point[] = [];
			for (let t = t0; t <= end; t += step) points.push([t, values.get(t) ?? 0]);
			return { metric: m.metric, points };
		});

	const first = (samples: Sample[]) => (samples.length ? samples[0].value : null);
	const running = pods.filter((p) => p.phase === 'Running');

	const overview: Overview = {
		generatedAt: Date.now(),
		range,
		kpis: {
			nodesReady: nodes.filter((n) => n.ready).length,
			nodesTotal: nodes.length,
			podsRunning: running.length,
			podsTotal: pods.length,
			podsNotReady: running.filter((p) => !p.ready).length + pods.filter((p) => p.phase === 'Pending' || p.phase === 'Failed').length,
			restarts1h: Math.round(first(restarts1h) ?? 0),
			targetsUp: targets.filter((t) => t.value === 1).length,
			targetsTotal: targets.length,
			logsPerMinute: first(logsRate),
			errorsPerMinute: first(errorsRate) ?? (logsRate.length ? 0 : null)
		},
		nodes,
		services,
		pods,
		charts: {
			cpuByNode: series(cpuHistory, 'instance', nodeName),
			memoryByNamespace: series(memByNamespace, 'namespace'),
			requestsByService: series(rpsHistory, 'app'),
			logsByNamespace: series(zeroFill(logsHistory), 'namespace'),
			errorsByApp: series(zeroFill(errorsHistory), 'app')
		},
		errors
	};

	return json(overview, { headers: { 'cache-control': 'no-store' } });
};
