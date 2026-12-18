import { json } from '@sveltejs/kit';
import { simulatedHistory } from '#lib/server/demo.ts';
import type { HistoryGranularity } from '#lib/types.ts';
import type { RequestHandler } from './$types';

const GRANULARITIES: HistoryGranularity[] = ['day', 'week', 'month'];

/** Historique SLI simulé (données de test) : Prometheus ne conserve que 7 jours */
export const GET: RequestHandler = ({ url }) => {
	const asked = url.searchParams.get('granularity') as HistoryGranularity | null;
	const granularity = asked && GRANULARITIES.includes(asked) ? asked : 'day';
	return json(simulatedHistory(granularity), { headers: { 'cache-control': 'no-store' } });
};
