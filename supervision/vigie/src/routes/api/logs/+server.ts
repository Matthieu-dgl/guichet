import { json } from '@sveltejs/kit';
import { lokiLabelValues, lokiLogs } from '#lib/server/clients.ts';
import type { LogEntry, LogLevel, LogsResponse } from '#lib/types.ts';
import type { RequestHandler } from './$types';

const LABEL_VALUE = /^[\w.\-/]+$/;

/** Échappe une chaîne pour un littéral LogQL entre guillemets */
const quote = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

function detectLevel(line: string): LogLevel {
	const head = line.slice(0, 300);
	if (/\b(ERROR|FATAL|PANIC|CRITICAL)\b|level=(error|fatal)|"level":"(error|fatal)"|Exception\b/i.test(head))
		return 'error';
	if (/\bWARN(ING)?\b|level=warn|"level":"warn/i.test(head)) return 'warn';
	if (/\bINFO\b|level=info|"level":"info/i.test(head)) return 'info';
	if (/\b(DEBUG|TRACE)\b|level=(debug|trace)/i.test(head)) return 'debug';
	return 'other';
}

export const GET: RequestHandler = async ({ url }) => {
	const namespace = url.searchParams.get('namespace') ?? '';
	const app = url.searchParams.get('app') ?? '';
	const search = (url.searchParams.get('q') ?? '').slice(0, 200);
	const level = url.searchParams.get('level') ?? '';
	const minutes = Math.min(Math.max(Number(url.searchParams.get('minutes')) || 15, 1), 24 * 60);
	const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 200, 10), 1000);

	// Sélecteur : les valeurs de labels sont restreintes à des caractères sûrs
	const matchers = [
		namespace && LABEL_VALUE.test(namespace) ? `namespace=${quote(namespace)}` : 'namespace=~".+"',
		...(app && LABEL_VALUE.test(app) ? [`app=${quote(app)}`] : [])
	];
	let query = `{${matchers.join(', ')}}`;
	if (search) query += ` |= ${quote(search)}`;
	if (level === 'error') query += ' |~ `(?i)\\b(error|exception|fatal|panic)\\b`';
	if (level === 'warn') query += ' |~ `(?i)\\b(warn|warning|error|exception|fatal)\\b`';

	const end = Math.floor(Date.now() / 1000);
	const response: LogsResponse = { entries: [], namespaces: [], apps: [] };

	const [streams, namespaces, apps] = await Promise.allSettled([
		lokiLogs(query, end - minutes * 60, end + 1, limit),
		lokiLabelValues('namespace'),
		lokiLabelValues('app')
	]);

	if (streams.status === 'fulfilled') {
		const entries: LogEntry[] = [];
		for (const stream of streams.value) {
			for (const [ns, line] of stream.values) {
				entries.push({
					ts: Number(BigInt(ns) / 1_000_000n),
					line,
					level: detectLevel(line),
					namespace: stream.labels.namespace ?? '',
					app: stream.labels.app ?? '',
					pod: stream.labels.pod ?? ''
				});
			}
		}
		entries.sort((a, b) => b.ts - a.ts);
		response.entries = entries.slice(0, limit);
	} else {
		response.error = String(streams.reason instanceof Error ? streams.reason.message : streams.reason);
	}
	if (namespaces.status === 'fulfilled') response.namespaces = namespaces.value.sort();
	if (apps.status === 'fulfilled') response.apps = apps.value.sort();

	return json(response, { headers: { 'cache-control': 'no-store' } });
};
