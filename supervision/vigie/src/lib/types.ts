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
	memory: number | null; // %
	memoryTotal: number | null; // octets
	disk: number | null; // %
	load1: number | null;
	uptime: number | null; // secondes
	cpuHistory: Point[];
}

export interface ServiceStatus {
	name: string;
	up: boolean;
	rps: number | null;
	errorRate: number | null; // % de réponses 5xx
	latencyMs: number | null; // latence moyenne
	heapUsed: number | null;
	heapMax: number | null;
	rpsHistory: Point[];
}

export interface PodStatus {
	namespace: string;
	name: string;
	node: string;
	phase: string;
	ready: boolean;
	restarts: number;
	cpu: number | null; // cœurs
	memory: number | null; // octets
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
	};
	nodes: NodeStatus[];
	services: ServiceStatus[];
	pods: PodStatus[];
	charts: {
		cpuByNode: Series[];
		memoryByNamespace: Series[];
		requestsByService: Series[];
		logsByNamespace: Series[];
		errorsByApp: Series[];
	};
	/** Requêtes qui ont échoué : le reste du tableau reste affiché */
	errors: string[];
}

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
