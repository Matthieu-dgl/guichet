/** Point d'une série temporelle : [timestamp en secondes, valeur] */
export type Point = [number, number];

export interface Series {
	name: string;
	points: Point[];
}

export type RangeKey = '15m' | '1h' | '6h' | '24h';

export interface NodeStatus {
	name: string;
	ip: string;
	ready: boolean;
	cpu: number | null; // %
	cores: number | null;
	memory: number | null; // %
	memoryTotal: number | null; // octets
	disk: number | null; // %
	diskSize: number | null; // octets
	/** Secondes avant que / soit plein, au rythme des 6 dernières heures (null : pas de tendance) */
	diskFullIn: number | null;
	load1: number | null;
	load5: number | null;
	uptime: number | null; // secondes
	netRx: number | null; // octets/s
	netTx: number | null;
	diskRead: number | null; // octets/s
	diskWrite: number | null;
	pods: number;
	podsCapacity: number | null;
	/** Réservations des pods en % de l'allouable du nœud */
	cpuRequests: number | null;
	cpuLimits: number | null;
	memRequests: number | null;
	memLimits: number | null;
	kernel: string;
	arch: string;
	os: string;
	kubelet: string;
	runtime: string;
	cpuHistory: Point[];
}

export interface StatusRate {
	/** Classe de statut : 2xx, 3xx, 4xx, 5xx */
	status: string;
	rps: number;
}

export interface ServiceStatus {
	name: string;
	up: boolean;
	instances: number;
	rps: number | null;
	errorRate: number | null; // % de réponses 5xx
	clientErrorRate: number | null; // % de réponses 4xx
	statuses: StatusRate[];
	latencyMs: number | null; // latence moyenne
	latencyMaxMs: number | null; // maximum récent (Micrometer)
	p95Ms: number | null; // si l'histogramme est publié
	heapUsed: number | null;
	heapMax: number | null;
	threads: number | null;
	gcPercent: number | null; // % du temps en pause GC
	cpuPercent: number | null; // CPU du processus
	uptime: number | null; // secondes
	dbActive: number | null; // connexions HikariCP
	dbMax: number | null;
	dbPending: number | null;
	logErrors1h: number | null; // événements logback ERROR
	logWarns1h: number | null;
	image: string;
	rpsHistory: Point[];
}

export interface PodStatus {
	namespace: string;
	name: string;
	node: string;
	phase: string;
	ready: boolean;
	restarts: number;
	/** Raison d'attente (CrashLoopBackOff…) ou du dernier arrêt (OOMKilled…) */
	reason: string;
	/** true : reason est une attente en cours ; false : la raison du dernier arrêt */
	waiting: boolean;
	age: number | null; // secondes
	cpu: number | null; // cœurs
	cpuRequest: number | null;
	cpuLimit: number | null;
	memory: number | null; // octets
	memoryRequest: number | null;
	memoryLimit: number | null;
	images: string[];
}

export interface Workload {
	kind: 'Deployment' | 'StatefulSet' | 'DaemonSet';
	namespace: string;
	name: string;
	desired: number;
	ready: number;
	updated: number | null;
	images: string[];
}

export interface NamespaceSummary {
	name: string;
	pods: number;
	running: number;
	notReady: number;
	restarts: number;
	cpu: number; // cœurs
	cpuRequests: number;
	memory: number; // octets
	memoryRequests: number;
}

export interface Endpoint {
	app: string;
	method: string;
	uri: string;
	requests: number; // sur la période
	rps: number;
	avgMs: number | null;
	maxMs: number | null;
	errorRate: number | null; // % 5xx
}

export interface ScrapeJob {
	job: string;
	up: number;
	total: number;
	durationMs: number | null; // durée de collecte la plus longue
}

export interface Overview {
	generatedAt: number;
	range: RangeKey;
	kpis: {
		nodesReady: number;
		nodesTotal: number;
		podsRunning: number;
		podsTotal: number;
		podsNotReady: number;
		restarts1h: number;
		targetsUp: number;
		targetsTotal: number;
		logsPerMinute: number | null;
		errorsPerMinute: number | null;
		warningsPerMinute: number | null;
		cpu: number | null; // % du cluster
		cores: number;
		memoryUsed: number | null; // octets
		memoryTotal: number;
		rps: number | null;
		/** % de réponses sans 5xx sur 5 min, tous services */
		availability: number | null;
		latencyMs: number | null;
		netRx: number | null;
		netTx: number | null;
		k8sVersion: string;
	};
	nodes: NodeStatus[];
	services: ServiceStatus[];
	pods: PodStatus[];
	workloads: Workload[];
	namespaces: NamespaceSummary[];
	endpoints: Endpoint[];
	scrapeJobs: ScrapeJob[];
	prometheus: {
		headSeries: number | null;
		samplesPerSecond: number | null;
		storageBytes: number | null;
	};
	charts: {
		cpuByNode: Series[];
		memoryByNode: Series[];
		networkByNode: Series[];
		memoryByNamespace: Series[];
		cpuByNamespace: Series[];
		requestsByService: Series[];
		statusCodes: Series[];
		latencyByService: Series[];
		errorRateByService: Series[];
		logsByNamespace: Series[];
		errorsByApp: Series[];
	};
	/** Requêtes qui ont échoué : le reste du tableau reste affiché */
	errors: string[];
}

// --- SLO / SLA ---

export type SloKind = 'availability' | 'latency' | 'uptime' | 'nodes' | 'apiserver';

/**
 * ok : SLO tenu ; risk : tenu mais budget presque épuisé ou consommé trop vite ;
 * slo : SLO manqué mais SLA tenu ; sla : SLA violé ; nodata : pas de mesure
 */
export type SloState = 'ok' | 'risk' | 'slo' | 'sla' | 'nodata';

export interface SloWindow {
	key: string; // 5m, 1h, 6h, 1d, 7d
	sli: number | null; // %
	burnRate: number | null;
}

export interface Slo {
	id: string;
	/** Service (label app) ou « plateforme » */
	scope: string;
	kind: SloKind;
	title: string;
	/** Ce que mesure le SLI */
	sliLabel: string;
	/** Unité des événements comptés (requêtes, minutes…) */
	unit: string;
	objective: number; // %
	sla: number; // %
	sli: number | null; // % sur la fenêtre
	good: number | null;
	total: number | null;
	budgetAllowed: number | null; // événements « mauvais » autorisés
	budgetSpent: number | null;
	budgetRemaining: number | null; // % (négatif si dépassé)
	/** Secondes avant épuisement du budget au rythme des dernières 24 h */
	exhaustion: number | null;
	windows: SloWindow[];
	alert: 'page' | 'ticket' | null;
	state: SloState;
	/** Part de la fenêtre couverte par des données (0–1) */
	coverage: number | null;
	history: Point[]; // SLI horaire (%)
	burndown: Point[]; // budget restant (%)
}

export interface SloReport {
	generatedAt: number;
	windowDays: number;
	thresholds: { page: number; ticket: number };
	slos: Slo[];
	errors: string[];
}

// --- Logs ---

export type LogLevel = 'error' | 'warn' | 'info' | 'debug' | 'other';

export interface LogEntry {
	ts: number; // millisecondes
	line: string;
	level: LogLevel;
	namespace: string;
	app: string;
	pod: string;
}

export interface LogsResponse {
	entries: LogEntry[];
	namespaces: string[];
	apps: string[];
	error?: string;
}

// --- Pilotage Kubernetes ---

export type WorkloadKind = 'Deployment' | 'StatefulSet';
export type ControlAction = 'start' | 'stop' | 'restart' | 'scale' | 'delete-pod';

export interface ControlPod {
	name: string;
	phase: string;
	ready: boolean;
	restarts: number;
	node: string;
	startedAt: number | null; // ms
	reason: string;
}

export interface ControlWorkload {
	kind: WorkloadKind;
	namespace: string;
	name: string;
	/** Label app du gabarit de pod : relie le workload à ses métriques et SLO */
	app: string;
	desired: number;
	ready: number;
	updated: number;
	/** Réplicas mémorisés à l'arrêt, rendus au redémarrage */
	savedReplicas: number | null;
	images: string[];
	restartedAt: number | null; // ms
	createdAt: number | null; // ms
	/** Déploiement en cours (nouvelle version, redémarrage, mise à l'échelle) */
	progressing: boolean;
	pods: ControlPod[];
}

export interface KubeEvent {
	time: number; // ms
	type: string; // Normal | Warning
	reason: string;
	message: string;
	object: string; // Kind/nom
	namespace: string;
	count: number;
}

export interface ActionRecord {
	at: number; // ms
	action: ControlAction;
	target: string;
	ok: boolean;
	message: string;
}

export interface ControlState {
	/** false : Vigie n'a pas d'accès à l'API Kubernetes (hors cluster, sans jeton) */
	enabled: boolean;
	namespaces: string[];
	workloads: ControlWorkload[];
	events: KubeEvent[];
	journal: ActionRecord[];
	error?: string;
}

// --- Historique SLI (données de test simulées) ---

export type HistoryGranularity = 'day' | 'week' | 'month';

export interface HistoryPeriod {
	label: string;
	start: number; // millisecondes
	end: number;
}

export interface SloHistorySeries {
	id: string;
	scope: string;
	kind: SloKind;
	title: string;
	unit: string;
	objective: number;
	sla: number;
	/** Une valeur par période, dans l'ordre de `periods` */
	values: { sli: number | null; good: number; total: number }[];
	/** SLI sur l'ensemble des périodes affichées */
	sli: number | null;
	/** Événements ratés sur l'ensemble des périodes */
	bad: number;
	incidents: { day: number; label: string }[];
}

export interface SloHistory {
	/** Toujours vrai : ces valeurs sont fabriquées, pas mesurées */
	simulated: true;
	granularity: HistoryGranularity;
	generatedAt: number;
	periods: HistoryPeriod[];
	slos: SloHistorySeries[];
}
