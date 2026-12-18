import { json } from '@sveltejs/kit';
import {
	actionJournal,
	enabled,
	listEvents,
	listWorkloads,
	namespaces,
	runAction,
	type ActionRequest
} from '#lib/server/kube.ts';
import type { ControlState } from '#lib/types.ts';
import type { RequestHandler } from './$types';

const noStore = { 'cache-control': 'no-store' };

export const GET: RequestHandler = async () => {
	const state: ControlState = {
		enabled: enabled(),
		namespaces,
		workloads: [],
		events: [],
		journal: actionJournal()
	};
	if (!state.enabled) return json(state, { headers: noStore });

	const [workloads, events] = await Promise.allSettled([listWorkloads(), listEvents()]);
	if (workloads.status === 'fulfilled') state.workloads = workloads.value;
	else state.error = String(workloads.reason instanceof Error ? workloads.reason.message : workloads.reason);
	if (events.status === 'fulfilled') state.events = events.value;
	return json(state, { headers: noStore });
};

export const POST: RequestHandler = async ({ request }) => {
	if (!enabled()) return json({ ok: false, message: 'API Kubernetes inaccessible' }, { status: 503 });
	let body: ActionRequest;
	try {
		body = (await request.json()) as ActionRequest;
	} catch {
		return json({ ok: false, message: 'requête invalide' }, { status: 400 });
	}
	try {
		const message = await runAction(body);
		return json({ ok: true, message }, { headers: noStore });
	} catch (err) {
		return json(
			{ ok: false, message: err instanceof Error ? err.message : String(err) },
			{ status: 400, headers: noStore }
		);
	}
};
