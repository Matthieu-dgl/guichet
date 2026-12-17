import { LOKI_URL, PROMETHEUS_URL } from '$app/env/private';
import type { Point } from '#lib/types.ts';

const TIMEOUT_MS = 10_000;

async function getJson<T>(base: string, path: string, params: Record<string, string | number>) {
	const url = new URL(path, base);
	for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));

	const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (!response.ok) {
		const body = (await response.text()).slice(0, 200);
		throw new Error(`${response.status} ${body}`);
	}
	const json = (await response.json()) as { status: string; data: T; error?: string };
	if (json.status !== 'success') throw new Error(json.error ?? 'réponse invalide');
	return json.data;
}

type Labels = Record<string, string>;

export interface Sample {
	metric: Labels;
	value: number;
}

export interface Matrix {
	metric: Labels;
	points: Point[];
}

const toNumber = (raw: string) => {
	const n = Number(raw);
	return Number.isFinite(n) ? n : 0;
};

/** Requête PromQL instantanée */
export async function promInstant(query: string): Promise<Sample[]> {
	const data = await getJson<{ result: { metric: Labels; value: [number, string] }[] }>(
		PROMETHEUS_URL,
		'/api/v1/query',
		{ query }
	);
	return data.result.map((r) => ({ metric: r.metric, value: toNumber(r.value[1]) }));
}

/** Requête PromQL sur une plage de temps */
export async function promRange(
	query: string,
	start: number,
	end: number,
	step: number
): Promise<Matrix[]> {
	const data = await getJson<{ result: { metric: Labels; values: [number, string][] }[] }>(
		PROMETHEUS_URL,
		'/api/v1/query_range',
		{ query, start, end, step }
	);
	return data.result.map((r) => ({
		metric: r.metric,
		points: r.values.map(([t, v]) => [t, toNumber(v)] as Point)
	}));
}

/** Requête LogQL métrique (count_over_time…) sur une plage de temps */
export async function lokiMetricRange(
	query: string,
	start: number,
	end: number,
	step: number
): Promise<Matrix[]> {
	const data = await getJson<{ result: { metric: Labels; values: [number, string][] }[] }>(
		LOKI_URL,
		'/loki/api/v1/query_range',
		{ query, start: start * 1e9, end: end * 1e9, step }
	);
	return data.result.map((r) => ({
		metric: r.metric,
		points: r.values.map(([t, v]) => [Number(t), toNumber(v)] as Point)
	}));
}

/** Requête LogQL métrique instantanée */
export async function lokiInstant(query: string): Promise<Sample[]> {
	const data = await getJson<{ result: { metric: Labels; value: [number, string] }[] }>(
		LOKI_URL,
		'/loki/api/v1/query',
		{ query }
	);
	return data.result.map((r) => ({ metric: r.metric, value: toNumber(r.value[1]) }));
}

export interface LogStream {
	labels: Labels;
	values: [string, string][]; // [timestamp en ns, ligne]
}

/** Lignes de logs, les plus récentes d'abord */
export async function lokiLogs(
	query: string,
	start: number,
	end: number,
	limit: number
): Promise<LogStream[]> {
	const data = await getJson<{ result: { stream: Labels; values: [string, string][] }[] }>(
		LOKI_URL,
		'/loki/api/v1/query_range',
		{ query, start: start * 1e9, end: end * 1e9, limit, direction: 'backward' }
	);
	return data.result.map((r) => ({ labels: r.stream, values: r.values }));
}

/** Valeurs d'un label Loki sur la dernière heure */
export async function lokiLabelValues(label: string): Promise<string[]> {
	const end = Math.floor(Date.now() / 1000);
	return getJson<string[]>(LOKI_URL, `/loki/api/v1/label/${encodeURIComponent(label)}/values`, {
		start: (end - 3600) * 1e9,
		end: end * 1e9
	}).then((values) => values ?? []);
}
