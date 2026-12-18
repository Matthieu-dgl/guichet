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
	Endpoint,
	NamespaceSummary,
	NodeStatus,
	Overview,
	PodStatus,
	Point,
	RangeKey,
	ScrapeJob,
	Series,
	ServiceStatus,
	StatusRate,
	Workload
} from '#lib/types.ts';
import type { RequestHandler } from './$types';

const RANGES: Record<RangeKey, { seconds: number; step: number }> = {
	'15m': { seconds: 15 * 60, step: 15 },
	'1h': { seconds: 3600, step: 30 },
	'6h': { seconds: 6 * 3600, step: 180 },
	'24h': { seconds: 24 * 3600, step: 720 }
};

/** Lignes de logs considérées comme des erreurs, des avertissements */
const ERROR_FILTER = '|~ `(?i)\\b(error|exception|fatal|panic)\\b`';
const WARN_FILTER = '|~ `(?i)\\bwarn(ing)?\\b`';
const ALL_LOGS = '{namespace=~".+"}';
/** Requêtes HTTP applicatives (hors sondes et collecte Actuator) */
const HTTP = 'job="kubernetes-pods", uri!~"/actuator.*"';
const COUNT = 'http_server_requests_seconds_count';
const SUM = 'http_server_requests_seconds_sum';
const PODS = 'job="kubernetes-pods"';
/** Interfaces réseau physiques (hors boucle locale, CNI et ponts) */
const NIC = 'device!~"lo|veth.*|cali.*|flannel.*|cni.*|docker.*|br-.*|vxlan.*|tunl.*|kube-ipvs.*"';
/** Disques (les volumes LVM dm-* doubleraient les octets du disque physique) */
const DISK = 'device!~"dm-.*"';
const ROOT = 'mountpoint="/"';
/** Pods actifs, pour ne pas compter les réservations des pods terminés */
const ACTIVE_PODS = '(max by (namespace, pod) (kube_pod_status_phase{phase=~"Pending|Running"}) == 1)';

export const GET: RequestHandler = async ({ url }) => {
	const range = (url.searchParams.get('range') ?? '1h') as RangeKey;
	const { seconds, step } = RANGES[range] ?? RANGES['1h'];
	const end = Math.floor(Date.now() / 1000);
	const start = end - seconds;
	// Fenêtre des rate() des graphiques : au moins 2 min, et au moins 2 pas
	const win = `${Math.max(120, step * 2)}s`;
	const period = `${seconds}s`;

	const errors: string[] = [];
	const safe = <T>(label: string, promise: Promise<T>, fallback: T): Promise<T> =>
		promise.catch((err: unknown) => {
			errors.push(`${label} : ${err instanceof Error ? err.message : String(err)}`);
			return fallback;
		});
	const inst = (label: string, q: string) => safe(label, promInstant(q), [] as Sample[]);
	const rng = (label: string, q: string) => safe(label, promRange(q, start, end, step), [] as Matrix[]);
	const loki = (label: string, q: string) => safe(label, lokiInstant(q), [] as Sample[]);
	const lokiRng = (label: string, q: string) =>
		safe(label, lokiMetricRange(q, start, end, step), [] as Matrix[]);

	const cpuQuery = '100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[2m])))';
	const memQuery = '100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)';
	const byApp = (expr: string) => `sum by (app) (${expr})`;
	const reqRate = (w: string, extra = '') => byApp(`rate(${COUNT}{${HTTP}${extra}}[${w}])`);
	const hasTraffic = (w: string) => `on (app) (${reqRate(w)} > 0)`;

	// Les requêtes partent toutes en parallèle ; chacune peut échouer sans bloquer les autres
	const q = {
		// Nœuds
		unameInfo: inst('nœuds', 'node_uname_info'),
		nodeInfo: inst('informations des nœuds', 'kube_node_info'),
		nodeCpu: inst('CPU des nœuds', cpuQuery),
		nodeCores: inst('cœurs', 'count by (instance) (node_cpu_seconds_total{mode="idle"})'),
		nodeMem: inst('mémoire des nœuds', memQuery),
		nodeMemTotal: inst('mémoire totale', 'node_memory_MemTotal_bytes'),
		nodeDisk: inst(
			'disques',
			`100 * (1 - node_filesystem_avail_bytes{${ROOT}} / node_filesystem_size_bytes{${ROOT}})`
		),
		nodeDiskSize: inst('taille des disques', `node_filesystem_size_bytes{${ROOT}}`),
		nodeDiskFull: inst(
			'tendance des disques',
			`(node_filesystem_avail_bytes{${ROOT}} / (deriv(node_filesystem_avail_bytes{${ROOT}}[6h]) * -1) > 0) < 31536000`
		),
		nodeLoad1: inst('charge', 'node_load1'),
		nodeLoad5: inst('charge 5 min', 'node_load5'),
		nodeUptime: inst('uptime', 'time() - node_boot_time_seconds'),
		nodeRx: inst('réseau entrant', `sum by (instance) (rate(node_network_receive_bytes_total{${NIC}}[2m]))`),
		nodeTx: inst('réseau sortant', `sum by (instance) (rate(node_network_transmit_bytes_total{${NIC}}[2m]))`),
		nodeRead: inst('lectures disque', `sum by (instance) (rate(node_disk_read_bytes_total{${DISK}}[2m]))`),
		nodeWrite: inst('écritures disque', `sum by (instance) (rate(node_disk_written_bytes_total{${DISK}}[2m]))`),
		nodeReady: inst('état des nœuds', 'kube_node_status_condition{condition="Ready", status="true"}'),
		allocatable: inst('allouable des nœuds', 'kube_node_status_allocatable{resource=~"cpu|memory|pods"}'),
		// Pods
		podPhase: inst('phase des pods', 'kube_pod_status_phase == 1'),
		podReady: inst('pods prêts', 'kube_pod_status_ready{condition="true"}'),
		podRestarts: inst('redémarrages', 'sum by (namespace, pod) (kube_pod_container_status_restarts_total)'),
		podCpu: inst('CPU des pods', 'sum by (namespace, pod) (rate(container_cpu_usage_seconds_total{container!=""}[2m]))'),
		podMem: inst('mémoire des pods', 'sum by (namespace, pod) (container_memory_working_set_bytes{container!=""})'),
		podInfo: inst('placement des pods', 'kube_pod_info'),
		podStart: inst('âge des pods', 'time() - kube_pod_start_time'),
		podWaiting: inst('pods en attente', 'kube_pod_container_status_waiting_reason == 1'),
		podTerminated: inst('derniers arrêts', 'kube_pod_container_status_last_terminated_reason == 1'),
		podRequests: inst(
			'réservations',
			'sum by (namespace, pod, resource) (kube_pod_container_resource_requests{resource=~"cpu|memory"})'
		),
		podLimits: inst(
			'limites',
			'sum by (namespace, pod, resource) (kube_pod_container_resource_limits{resource=~"cpu|memory"})'
		),
		podImages: inst('images', 'kube_pod_container_info'),
		restarts1h: inst('redémarrages 1 h', 'sum(increase(kube_pod_container_status_restarts_total[1h]))'),
		activePods: inst('pods actifs', ACTIVE_PODS),
		// Workloads
		deploySpec: inst('déploiements', 'kube_deployment_spec_replicas'),
		deployReady: inst('déploiements disponibles', 'kube_deployment_status_replicas_available'),
		deployUpdated: inst('déploiements à jour', 'kube_deployment_status_replicas_updated'),
		stsSpec: inst('statefulsets', 'kube_statefulset_replicas'),
		stsReady: inst('statefulsets prêts', 'kube_statefulset_status_replicas_ready'),
		stsUpdated: inst('statefulsets à jour', 'kube_statefulset_status_replicas_updated'),
		dsSpec: inst('daemonsets', 'kube_daemonset_status_desired_number_scheduled'),
		dsReady: inst('daemonsets prêts', 'kube_daemonset_status_number_ready'),
		dsUpdated: inst('daemonsets à jour', 'kube_daemonset_status_updated_number_scheduled'),
		// Collecte
		targets: inst('cibles', 'up'),
		scrapeDuration: inst('durée de collecte', '1000 * max by (job) (scrape_duration_seconds)'),
		headSeries: inst('séries Prometheus', 'sum(prometheus_tsdb_head_series)'),
		samples: inst('échantillons Prometheus', 'sum(rate(prometheus_tsdb_head_samples_appended_total[5m]))'),
		storage: inst(
			'stockage Prometheus',
			'sum({__name__=~"prometheus_tsdb_storage_blocks_bytes|prometheus_tsdb_wal_storage_size_bytes"})'
		),
		// Services applicatifs
		svcUp: inst('services', `max by (app) (up{${PODS}})`),
		svcInstances: inst('instances', `count by (app) (up{${PODS}})`),
		svcStatus: inst('trafic par statut', `sum by (app, status) (rate(${COUNT}{${HTTP}}[2m]))`),
		svcLatency: inst(
			'latence',
			`(1000 * ${byApp(`rate(${SUM}{${HTTP}}[5m])`)} / ${reqRate('5m')}) and ${hasTraffic('5m')}`
		),
		svcLatencyMax: inst('latence max', `1000 * max by (app) (http_server_requests_seconds_max{${HTTP}})`),
		svcP95: inst(
			'latence p95',
			`1000 * histogram_quantile(0.95, sum by (app, le) (rate(http_server_requests_seconds_bucket{${HTTP}}[5m]))) >= 0`
		),
		svcHeapUsed: inst('heap', `sum by (app) (jvm_memory_used_bytes{${PODS}, area="heap"})`),
		svcHeapMax: inst('heap max', `sum by (app) (jvm_memory_max_bytes{${PODS}, area="heap"} > 0)`),
		svcThreads: inst('threads JVM', `sum by (app) (jvm_threads_live_threads{${PODS}})`),
		svcGc: inst('pauses GC', `100 * max by (app) (rate(jvm_gc_pause_seconds_sum{${PODS}}[5m]))`),
		svcCpu: inst('CPU des processus', `100 * max by (app) (process_cpu_usage{${PODS}})`),
		svcUptime: inst('uptime des services', `min by (app) (process_uptime_seconds{${PODS}})`),
		svcDbActive: inst('connexions actives', `sum by (app) (hikaricp_connections_active{${PODS}})`),
		svcDbMax: inst('connexions max', `sum by (app) (hikaricp_connections_max{${PODS}})`),
		svcDbPending: inst('connexions en attente', `sum by (app) (hikaricp_connections_pending{${PODS}})`),
		svcLogEvents: inst(
			'événements logback',
			`sum by (app, level) (increase(logback_events_total{${PODS}, level=~"error|warn"}[1h]))`
		),
		globalLatency: inst(
			'latence globale',
			`(1000 * sum(rate(${SUM}{${HTTP}}[5m])) / sum(rate(${COUNT}{${HTTP}}[5m]))) and on () (sum(rate(${COUNT}{${HTTP}}[5m])) > 0)`
		),
		// Endpoints, sur la période affichée
		epCount: inst('endpoints', `sum by (app, method, uri) (increase(${COUNT}{${HTTP}}[${period}]))`),
		epSum: inst('durée des endpoints', `sum by (app, method, uri) (increase(${SUM}{${HTTP}}[${period}]))`),
		epErrors: inst(
			'erreurs des endpoints',
			`sum by (app, method, uri) (increase(${COUNT}{${HTTP}, status=~"5.."}[${period}]))`
		),
		epMax: inst(
			'latence max des endpoints',
			`1000 * max by (app, method, uri) (max_over_time(http_server_requests_seconds_max{${HTTP}}[${period}]))`
		),
		// Historiques
		cpuHistory: rng('historique CPU', cpuQuery),
		memHistory: rng('historique mémoire', memQuery),
		netHistory: rng(
			'historique réseau',
			`sum by (instance) (rate(node_network_receive_bytes_total{${NIC}}[${win}])) + sum by (instance) (rate(node_network_transmit_bytes_total{${NIC}}[${win}]))`
		),
		memByNamespace: rng('mémoire par namespace', 'sum by (namespace) (container_memory_working_set_bytes{container!=""})'),
		cpuByNamespace: rng(
			'CPU par namespace',
			`sum by (namespace) (rate(container_cpu_usage_seconds_total{container!=""}[${win}]))`
		),
		rpsHistory: rng('historique trafic', reqRate(win)),
		statusHistory: rng(
			'historique des statuts',
			`sum by (class) (label_replace(rate(${COUNT}{${HTTP}}[${win}]), "class", "\${1}xx", "status", "([1-5])..")) `
		),
		latencyHistory: rng(
			'historique latence',
			`(1000 * ${byApp(`rate(${SUM}{${HTTP}}[${win}])`)} / ${reqRate(win)}) and ${hasTraffic(win)}`
		),
		errorRateHistory: rng(
			'historique erreurs 5xx',
			`(100 * (${reqRate(win, ', status=~"5.."')} or 0 * ${reqRate(win)}) / ${reqRate(win)}) and ${hasTraffic(win)}`
		),
		// Logs
		logsRate: loki('débit de logs', `sum(rate(${ALL_LOGS}[5m])) * 60`),
		errorsRate: loki('erreurs dans les logs', `sum(rate(${ALL_LOGS} ${ERROR_FILTER} [5m])) * 60`),
		warningsRate: loki('avertissements dans les logs', `sum(rate(${ALL_LOGS} ${WARN_FILTER} [5m])) * 60`),
		logsHistory: lokiRng('historique des logs', `sum by (namespace) (rate(${ALL_LOGS}[${win}])) * 60`),
		errorsHistory: lokiRng(
			'historique des erreurs',
			`sum by (app) (rate(${ALL_LOGS} ${ERROR_FILTER} [${win}])) * 60`
		)
	};
	const r = Object.fromEntries(
		await Promise.all(Object.entries(q).map(async ([k, p]) => [k, await p] as const))
	) as { [K in keyof typeof q]: Awaited<(typeof q)[K]> };

	// --- Pods : kube-state-metrics + cAdvisor, clé namespace/pod ---
	const key = (m: Record<string, string>) => `${m.namespace}/${m.pod}`;
	const keyed = (samples: Sample[]) => new Map(samples.map((s) => [key(s.metric), s.value]));
	const keyedBy = (samples: Sample[], resource: string) =>
		keyed(samples.filter((s) => s.metric.resource === resource));
	const readyByPod = keyed(r.podReady);
	const restartsByPod = keyed(r.podRestarts);
	const cpuByPod = keyed(r.podCpu);
	const memByPod = keyed(r.podMem);
	const ageByPod = keyed(r.podStart);
	const cpuReq = keyedBy(r.podRequests, 'cpu');
	const memReq = keyedBy(r.podRequests, 'memory');
	const cpuLim = keyedBy(r.podLimits, 'cpu');
	const memLim = keyedBy(r.podLimits, 'memory');
	const nodeByPod = new Map(r.podInfo.map((s) => [key(s.metric), s.metric.node ?? '']));
	const active = new Set(r.activePods.map((s) => key(s.metric)));

	const reasons = new Map<string, string>();
	for (const s of r.podTerminated) reasons.set(key(s.metric), s.metric.reason);
	// Une attente en cours (CrashLoopBackOff…) prime sur la raison du dernier arrêt
	const waiting = new Set<string>();
	for (const s of r.podWaiting) {
		reasons.set(key(s.metric), s.metric.reason);
		waiting.add(key(s.metric));
	}

	const imagesByPod = new Map<string, Set<string>>();
	const imageByContainer = new Map<string, string>();
	for (const s of r.podImages) {
		const k = key(s.metric);
		if (!imagesByPod.has(k)) imagesByPod.set(k, new Set());
		imagesByPod.get(k)!.add(s.metric.image);
		imageByContainer.set(s.metric.container, s.metric.image);
	}

	const pods: PodStatus[] = r.podPhase
		.map(({ metric }) => {
			const k = key(metric);
			return {
				namespace: metric.namespace,
				name: metric.pod,
				node: nodeByPod.get(k) ?? '',
				phase: metric.phase,
				ready: readyByPod.get(k) === 1,
				restarts: restartsByPod.get(k) ?? 0,
				reason: reasons.get(k) ?? '',
				waiting: waiting.has(k),
				age: ageByPod.get(k) ?? null,
				cpu: cpuByPod.get(k) ?? null,
				cpuRequest: cpuReq.get(k) ?? null,
				cpuLimit: cpuLim.get(k) ?? null,
				memory: memByPod.get(k) ?? null,
				memoryRequest: memReq.get(k) ?? null,
				memoryLimit: memLim.get(k) ?? null,
				images: [...(imagesByPod.get(k) ?? [])]
			};
		})
		.sort((a, b) => a.namespace.localeCompare(b.namespace) || a.name.localeCompare(b.name));

	// --- Nœuds : node-exporter (instance ip:9100) rapproché du nom Kubernetes ---
	const byInstance = (samples: Sample[]) => new Map(samples.map((s) => [s.metric.instance, s.value]));
	const cpu = byInstance(r.nodeCpu);
	const cores = byInstance(r.nodeCores);
	const mem = byInstance(r.nodeMem);
	const memTotal = byInstance(r.nodeMemTotal);
	const disk = byInstance(r.nodeDisk);
	const diskSize = byInstance(r.nodeDiskSize);
	const diskFull = byInstance(r.nodeDiskFull);
	const load1 = byInstance(r.nodeLoad1);
	const load5 = byInstance(r.nodeLoad5);
	const uptime = byInstance(r.nodeUptime);
	const rx = byInstance(r.nodeRx);
	const tx = byInstance(r.nodeTx);
	const read = byInstance(r.nodeRead);
	const write = byInstance(r.nodeWrite);
	const ready = new Map(r.nodeReady.map((s) => [s.metric.node, s.value === 1]));
	const info = new Map(r.nodeInfo.map((s) => [s.metric.node, s.metric]));
	const alloc = (resource: string) =>
		new Map(r.allocatable.filter((s) => s.metric.resource === resource).map((s) => [s.metric.node, s.value]));
	const allocCpu = alloc('cpu');
	const allocMem = alloc('memory');
	const allocPods = alloc('pods');
	const cpuSeries = new Map(r.cpuHistory.map((m) => [m.metric.instance, m.points]));

	/** Somme des réservations des pods actifs d'un nœud, en % de son allouable */
	const reserved = (node: string, values: Map<string, number>, capacity: number | undefined) => {
		if (!capacity) return null;
		let total = 0;
		for (const p of pods) {
			const k = `${p.namespace}/${p.name}`;
			if (p.node === node && active.has(k)) total += values.get(k) ?? 0;
		}
		return (100 * total) / capacity;
	};

	const nodes: NodeStatus[] = r.unameInfo
		.map(({ metric }) => {
			const instance = metric.instance;
			const name = metric.nodename ?? instance;
			const ni = info.get(name) ?? {};
			return {
				name,
				ip: instance.split(':')[0],
				ready: ready.get(name) ?? false,
				cpu: cpu.get(instance) ?? null,
				cores: cores.get(instance) ?? null,
				memory: mem.get(instance) ?? null,
				memoryTotal: memTotal.get(instance) ?? null,
				disk: disk.get(instance) ?? null,
				diskSize: diskSize.get(instance) ?? null,
				diskFullIn: diskFull.get(instance) ?? null,
				load1: load1.get(instance) ?? null,
				load5: load5.get(instance) ?? null,
				uptime: uptime.get(instance) ?? null,
				netRx: rx.get(instance) ?? null,
				netTx: tx.get(instance) ?? null,
				diskRead: read.get(instance) ?? null,
				diskWrite: write.get(instance) ?? null,
				pods: pods.filter((p) => p.node === name && p.phase === 'Running').length,
				podsCapacity: allocPods.get(name) ?? null,
				cpuRequests: reserved(name, cpuReq, allocCpu.get(name)),
				cpuLimits: reserved(name, cpuLim, allocCpu.get(name)),
				memRequests: reserved(name, memReq, allocMem.get(name)),
				memLimits: reserved(name, memLim, allocMem.get(name)),
				kernel: metric.release ?? ni.kernel_version ?? '',
				arch: metric.machine ?? '',
				os: ni.os_image ?? '',
				kubelet: ni.kubelet_version ?? '',
				runtime: ni.container_runtime_version ?? '',
				cpuHistory: cpuSeries.get(instance) ?? []
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));
	const nodeName = new Map(nodes.map((n) => [`${n.ip}:9100`, n.name]));

	// --- Services applicatifs (pods annotés prometheus.io/scrape) ---
	const appMap = (samples: Sample[]) => new Map(samples.map((s) => [s.metric.app, s.value]));
	const instances = appMap(r.svcInstances);
	const latency = appMap(r.svcLatency);
	const latencyMax = appMap(r.svcLatencyMax);
	const p95 = appMap(r.svcP95);
	const heapUsed = appMap(r.svcHeapUsed);
	const heapMax = appMap(r.svcHeapMax);
	const threads = appMap(r.svcThreads);
	const gc = appMap(r.svcGc);
	const procCpu = appMap(r.svcCpu);
	const procUptime = appMap(r.svcUptime);
	const dbActive = appMap(r.svcDbActive);
	const dbMax = appMap(r.svcDbMax);
	const dbPending = appMap(r.svcDbPending);
	const logEvents = (level: string) => appMap(r.svcLogEvents.filter((s) => s.metric.level === level));
	const logErrors = logEvents('error');
	const logWarns = logEvents('warn');
	const rpsSeries = new Map(r.rpsHistory.map((m) => [m.metric.app, m.points]));

	const statusesByApp = new Map<string, Map<string, number>>();
	for (const s of r.svcStatus) {
		const cls = `${(s.metric.status ?? '?')[0]}xx`;
		if (!statusesByApp.has(s.metric.app)) statusesByApp.set(s.metric.app, new Map());
		const m = statusesByApp.get(s.metric.app)!;
		m.set(cls, (m.get(cls) ?? 0) + s.value);
	}

	const services: ServiceStatus[] = r.svcUp
		.filter((s) => s.metric.app)
		.map(({ metric, value }) => {
			const app = metric.app;
			const up = value === 1;
			const byStatus = statusesByApp.get(app) ?? new Map<string, number>();
			const statuses: StatusRate[] = [...byStatus]
				.map(([status, rps]) => ({ status, rps }))
				.sort((a, b) => a.status.localeCompare(b.status));
			const total = statuses.reduce((sum, s) => sum + s.rps, 0);
			// Pas de série = aucune requête applicative reçue : 0 req/s si le service répond
			const rps = statuses.length ? total : up ? 0 : null;
			const share = (cls: string) => (total > 0 ? (100 * (byStatus.get(cls) ?? 0)) / total : null);
			return {
				name: app,
				up,
				instances: instances.get(app) ?? 0,
				rps,
				errorRate: share('5xx'),
				clientErrorRate: share('4xx'),
				statuses,
				latencyMs: total > 0 ? (latency.get(app) ?? null) : null,
				latencyMaxMs: latencyMax.get(app) ?? null,
				p95Ms: p95.get(app) ?? null,
				heapUsed: heapUsed.get(app) ?? null,
				heapMax: heapMax.get(app) ?? null,
				threads: threads.get(app) ?? null,
				gcPercent: gc.get(app) ?? null,
				cpuPercent: procCpu.get(app) ?? null,
				uptime: procUptime.get(app) ?? null,
				dbActive: dbActive.get(app) ?? null,
				dbMax: dbMax.get(app) ?? null,
				dbPending: dbPending.get(app) ?? null,
				logErrors1h: logErrors.get(app) ?? (heapUsed.has(app) ? 0 : null),
				logWarns1h: logWarns.get(app) ?? (heapUsed.has(app) ? 0 : null),
				image: imageByContainer.get(app) ?? '',
				rpsHistory: rpsSeries.get(app) ?? []
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));

	// --- Workloads : Deployments, StatefulSets, DaemonSets ---
	const wkey = (m: Record<string, string>, label: string) => `${m.namespace}/${m[label]}`;
	const workloads: Workload[] = [];
	const collect = (
		kind: Workload['kind'],
		label: string,
		spec: Sample[],
		readySamples: Sample[],
		updated: Sample[]
	) => {
		const readyMap = new Map(readySamples.map((s) => [wkey(s.metric, label), s.value]));
		const updatedMap = new Map(updated.map((s) => [wkey(s.metric, label), s.value]));
		for (const s of spec) {
			const k = wkey(s.metric, label);
			const name = s.metric[label];
			const images = new Set<string>();
			for (const p of pods)
				if (p.namespace === s.metric.namespace && p.name.startsWith(`${name}-`))
					p.images.forEach((i) => images.add(i));
			workloads.push({
				kind,
				namespace: s.metric.namespace,
				name,
				desired: s.value,
				ready: readyMap.get(k) ?? 0,
				updated: updatedMap.get(k) ?? null,
				images: [...images]
			});
		}
	};
	collect('Deployment', 'deployment', r.deploySpec, r.deployReady, r.deployUpdated);
	collect('StatefulSet', 'statefulset', r.stsSpec, r.stsReady, r.stsUpdated);
	collect('DaemonSet', 'daemonset', r.dsSpec, r.dsReady, r.dsUpdated);
	workloads.sort((a, b) => a.namespace.localeCompare(b.namespace) || a.name.localeCompare(b.name));

	// --- Namespaces ---
	const nsMap = new Map<string, NamespaceSummary>();
	for (const p of pods) {
		const ns =
			nsMap.get(p.namespace) ??
			nsMap
				.set(p.namespace, {
					name: p.namespace,
					pods: 0,
					running: 0,
					notReady: 0,
					restarts: 0,
					cpu: 0,
					cpuRequests: 0,
					memory: 0,
					memoryRequests: 0
				})
				.get(p.namespace)!;
		const k = `${p.namespace}/${p.name}`;
		ns.pods++;
		if (p.phase === 'Running') ns.running++;
		if ((p.phase === 'Running' && !p.ready) || p.phase === 'Pending' || p.phase === 'Failed') ns.notReady++;
		ns.restarts += p.restarts;
		ns.cpu += p.cpu ?? 0;
		ns.memory += p.memory ?? 0;
		if (active.has(k)) {
			ns.cpuRequests += p.cpuRequest ?? 0;
			ns.memoryRequests += p.memoryRequest ?? 0;
		}
	}
	const namespaces = [...nsMap.values()].sort((a, b) => b.memory - a.memory);

	// --- Endpoints HTTP sur la période ---
	const epKey = (m: Record<string, string>) => `${m.app}|${m.method}|${m.uri}`;
	const epMap = (samples: Sample[]) => new Map(samples.map((s) => [epKey(s.metric), s.value]));
	const epSum = epMap(r.epSum);
	const epErrors = epMap(r.epErrors);
	const epMax = epMap(r.epMax);
	const endpoints: Endpoint[] = r.epCount
		.filter((s) => s.value >= 0.5)
		.map(({ metric, value }) => {
			const k = epKey(metric);
			const sum = epSum.get(k);
			return {
				app: metric.app ?? '',
				method: metric.method ?? '',
				uri: metric.uri ?? '',
				requests: value,
				rps: value / seconds,
				avgMs: sum !== undefined ? (1000 * sum) / value : null,
				maxMs: epMax.get(k) ?? null,
				errorRate: (100 * (epErrors.get(k) ?? 0)) / value
			};
		})
		.sort((a, b) => b.requests - a.requests)
		.slice(0, 30);

	// --- Collecte Prometheus par job ---
	const jobs = new Map<string, ScrapeJob>();
	for (const t of r.targets) {
		const job = t.metric.job ?? '?';
		const j = jobs.get(job) ?? jobs.set(job, { job, up: 0, total: 0, durationMs: null }).get(job)!;
		j.total++;
		if (t.value === 1) j.up++;
	}
	for (const s of r.scrapeDuration) {
		const j = jobs.get(s.metric.job);
		if (j) j.durationMs = s.value;
	}
	const scrapeJobs = [...jobs.values()].sort((a, b) => a.job.localeCompare(b.job));

	// --- Séries des graphiques ---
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

	// --- Indicateurs globaux ---
	const first = (samples: Sample[]) => (samples.length ? samples[0].value : null);
	const sumOf = (values: (number | null)[]) =>
		values.some((v) => v !== null) ? values.reduce<number>((a, v) => a + (v ?? 0), 0) : null;
	const running = pods.filter((p) => p.phase === 'Running');
	const totalCores = nodes.reduce((a, n) => a + (n.cores ?? 0), 0);
	const busyCores = nodes.reduce((a, n) => a + ((n.cpu ?? 0) / 100) * (n.cores ?? 0), 0);
	const memoryTotal = nodes.reduce((a, n) => a + (n.memoryTotal ?? 0), 0);
	const memoryUsed = sumOf(nodes.map((n) => (n.memory !== null && n.memoryTotal ? (n.memory / 100) * n.memoryTotal : null)));
	const allRps = services.reduce((a, s) => a + (s.rps ?? 0), 0);
	const all5xx = services.reduce((a, s) => a + (s.statuses.find((x) => x.status === '5xx')?.rps ?? 0), 0);
	const versions = nodes.map((n) => n.kubelet).filter(Boolean);

	const overview: Overview = {
		generatedAt: Date.now(),
		range,
		kpis: {
			nodesReady: nodes.filter((n) => n.ready).length,
			nodesTotal: nodes.length,
			podsRunning: running.length,
			podsTotal: pods.length,
			podsNotReady:
				running.filter((p) => !p.ready).length +
				pods.filter((p) => p.phase === 'Pending' || p.phase === 'Failed').length,
			restarts1h: Math.round(first(r.restarts1h) ?? 0),
			targetsUp: r.targets.filter((t) => t.value === 1).length,
			targetsTotal: r.targets.length,
			logsPerMinute: first(r.logsRate),
			errorsPerMinute: first(r.errorsRate) ?? (r.logsRate.length ? 0 : null),
			warningsPerMinute: first(r.warningsRate) ?? (r.logsRate.length ? 0 : null),
			cpu: totalCores > 0 ? (100 * busyCores) / totalCores : null,
			cores: totalCores,
			memoryUsed,
			memoryTotal,
			rps: services.length ? allRps : null,
			availability: allRps > 0 ? 100 * (1 - all5xx / allRps) : null,
			latencyMs: first(r.globalLatency),
			netRx: sumOf(nodes.map((n) => n.netRx)),
			netTx: sumOf(nodes.map((n) => n.netTx)),
			k8sVersion: versions.sort()[versions.length - 1] ?? ''
		},
		nodes,
		services,
		pods,
		workloads,
		namespaces,
		endpoints,
		scrapeJobs,
		prometheus: {
			headSeries: first(r.headSeries),
			samplesPerSecond: first(r.samples),
			storageBytes: first(r.storage)
		},
		charts: {
			cpuByNode: series(r.cpuHistory, 'instance', nodeName),
			memoryByNode: series(r.memHistory, 'instance', nodeName),
			networkByNode: series(r.netHistory, 'instance', nodeName),
			memoryByNamespace: series(r.memByNamespace, 'namespace'),
			cpuByNamespace: series(r.cpuByNamespace, 'namespace'),
			requestsByService: series(r.rpsHistory, 'app'),
			statusCodes: series(r.statusHistory, 'class'),
			latencyByService: series(r.latencyHistory, 'app'),
			errorRateByService: series(r.errorRateHistory, 'app'),
			logsByNamespace: series(zeroFill(r.logsHistory), 'namespace'),
			errorsByApp: series(zeroFill(r.errorsHistory), 'app')
		},
		errors
	};

	return json(overview, { headers: { 'cache-control': 'no-store' } });
};
