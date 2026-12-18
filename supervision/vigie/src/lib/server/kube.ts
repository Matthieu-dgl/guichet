import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { CONTROL_NAMESPACES, KUBE_API_URL, KUBE_TOKEN } from '$app/env/private';
import type {
	ActionRecord,
	ControlAction,
	ControlPod,
	ControlWorkload,
	KubeEvent,
	WorkloadKind
} from '#lib/types.ts';

/**
 * Client minimal de l'API Kubernetes. Dans le cluster : compte de service monté dans le pod (jeton
 * relu à chaque appel, il tourne) et CA fournie à Node par NODE_EXTRA_CA_CERTS. En développement :
 * KUBE_API_URL + KUBE_TOKEN. Les droits sont limités par le RBAC (voir ../vigie.tf).
 */

const SA = '/var/run/secrets/kubernetes.io/serviceaccount';
const TIMEOUT_MS = 10_000;
/** Annotation où l'on mémorise les réplicas d'un workload arrêté */
const SAVED = 'vigie.guichet/replicas';
const RESTARTED = 'kubectl.kubernetes.io/restartedAt';
const NAME = /^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/;

export const namespaces = CONTROL_NAMESPACES.split(',')
	.map((ns) => ns.trim())
	.filter((ns) => NAME.test(ns));

function connection() {
	if (KUBE_API_URL && KUBE_TOKEN) return { base: KUBE_API_URL, token: async () => KUBE_TOKEN };
	const host = process.env.KUBERNETES_SERVICE_HOST;
	if (host && existsSync(`${SA}/token`)) {
		const port = process.env.KUBERNETES_SERVICE_PORT ?? '443';
		return {
			base: `https://${host.includes(':') ? `[${host}]` : host}:${port}`,
			token: async () => (await readFile(`${SA}/token`, 'utf8')).trim()
		};
	}
	return null;
}

export const enabled = () => connection() !== null;

async function kube<T>(method: string, path: string, body?: unknown, contentType = 'application/json'): Promise<T> {
	const c = connection();
	if (!c) throw new Error('API Kubernetes inaccessible');
	const response = await fetch(new URL(path, c.base), {
		method,
		headers: {
			authorization: `Bearer ${await c.token()}`,
			accept: 'application/json',
			...(body === undefined ? {} : { 'content-type': contentType })
		},
		body: body === undefined ? undefined : JSON.stringify(body),
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (!response.ok) {
		let detail = '';
		try {
			detail = ((await response.json()) as { message?: string }).message ?? '';
		} catch {
			/* corps non JSON */
		}
		throw new Error(`${response.status} ${detail}`.trim());
	}
	return (await response.json()) as T;
}

// --- Lecture ---

type Labels = Record<string, string>;

interface K8sWorkload {
	metadata: { name: string; namespace: string; annotations?: Labels; creationTimestamp?: string; generation?: number };
	spec: {
		replicas?: number;
		selector: { matchLabels?: Labels };
		template: { metadata?: { labels?: Labels; annotations?: Labels }; spec: { containers: { image: string }[] } };
	};
	status?: {
		replicas?: number;
		readyReplicas?: number;
		updatedReplicas?: number;
		observedGeneration?: number;
		currentRevision?: string;
		updateRevision?: string;
	};
}

interface K8sPod {
	metadata: { name: string; labels?: Labels; deletionTimestamp?: string };
	spec: { nodeName?: string };
	status: {
		phase?: string;
		startTime?: string;
		containerStatuses?: {
			ready: boolean;
			restartCount: number;
			state?: { waiting?: { reason?: string }; terminated?: { reason?: string } };
		}[];
	};
}

interface K8sEvent {
	type?: string;
	reason?: string;
	message?: string;
	count?: number;
	lastTimestamp?: string;
	eventTime?: string;
	metadata: { creationTimestamp?: string };
	involvedObject: { kind?: string; name?: string; namespace?: string };
}

const ms = (iso?: string) => (iso ? Date.parse(iso) : null);
const RESOURCES: Record<WorkloadKind, string> = { Deployment: 'deployments', StatefulSet: 'statefulsets' };

function toPod(p: K8sPod): ControlPod {
	const statuses = p.status.containerStatuses ?? [];
	const stuck = statuses.find((s) => s.state?.waiting?.reason || s.state?.terminated?.reason);
	return {
		name: p.metadata.name,
		phase: p.metadata.deletionTimestamp ? 'Terminating' : (p.status.phase ?? 'Unknown'),
		ready: statuses.length > 0 && statuses.every((s) => s.ready),
		restarts: statuses.reduce((a, s) => a + s.restartCount, 0),
		node: p.spec.nodeName ?? '',
		startedAt: ms(p.status.startTime),
		reason: stuck?.state?.waiting?.reason ?? stuck?.state?.terminated?.reason ?? ''
	};
}

export async function listWorkloads(): Promise<ControlWorkload[]> {
	const perNamespace = await Promise.all(
		namespaces.map(async (ns) => {
			const [deployments, statefulsets, pods] = await Promise.all([
				kube<{ items: K8sWorkload[] }>('GET', `/apis/apps/v1/namespaces/${ns}/deployments`),
				kube<{ items: K8sWorkload[] }>('GET', `/apis/apps/v1/namespaces/${ns}/statefulsets`),
				kube<{ items: K8sPod[] }>('GET', `/api/v1/namespaces/${ns}/pods`)
			]);
			const build = (kind: WorkloadKind) => (w: K8sWorkload): ControlWorkload => {
				const desired = w.spec.replicas ?? 1;
				const st = w.status ?? {};
				const selector = Object.entries(w.spec.selector.matchLabels ?? {});
				const saved = Number(w.metadata.annotations?.[SAVED]);
				const updated = st.updatedReplicas ?? 0;
				return {
					kind,
					namespace: ns,
					name: w.metadata.name,
					app: w.spec.template.metadata?.labels?.app ?? w.metadata.name,
					desired,
					ready: st.readyReplicas ?? 0,
					updated,
					savedReplicas: Number.isFinite(saved) && saved > 0 ? saved : null,
					images: [...new Set(w.spec.template.spec.containers.map((c) => c.image))],
					restartedAt: ms(w.spec.template.metadata?.annotations?.[RESTARTED]),
					createdAt: ms(w.metadata.creationTimestamp),
					progressing:
						(st.observedGeneration ?? 0) < (w.metadata.generation ?? 0) ||
						updated < desired ||
						(st.replicas ?? 0) > desired ||
						(kind === 'StatefulSet' && st.currentRevision !== st.updateRevision),
					pods: pods.items
						.filter((p) => selector.length > 0 && selector.every(([k, v]) => p.metadata.labels?.[k] === v))
						.map(toPod)
						.sort((a, b) => a.name.localeCompare(b.name))
				};
			};
			return [
				...deployments.items.map(build('Deployment')),
				...statefulsets.items.map(build('StatefulSet'))
			];
		})
	);
	return perNamespace.flat().sort((a, b) => a.namespace.localeCompare(b.namespace) || a.name.localeCompare(b.name));
}

export async function listEvents(limit = 60): Promise<KubeEvent[]> {
	const lists = await Promise.all(
		namespaces.map((ns) => kube<{ items: K8sEvent[] }>('GET', `/api/v1/namespaces/${ns}/events`))
	);
	return lists
		.flatMap((l) => l.items)
		.map((e) => ({
			time: ms(e.lastTimestamp) ?? ms(e.eventTime) ?? ms(e.metadata.creationTimestamp) ?? 0,
			type: e.type ?? 'Normal',
			reason: e.reason ?? '',
			message: e.message ?? '',
			object: `${e.involvedObject.kind ?? ''}/${e.involvedObject.name ?? ''}`,
			namespace: e.involvedObject.namespace ?? '',
			count: e.count ?? 1
		}))
		.sort((a, b) => b.time - a.time)
		.slice(0, limit);
}

// --- Actions ---

const journal: ActionRecord[] = [];
export const actionJournal = () => journal.slice(0, 50);

export interface ActionRequest {
	action: ControlAction;
	kind: WorkloadKind;
	namespace: string;
	name: string;
	replicas?: number;
	pod?: string;
}

const merge = 'application/merge-patch+json';

export async function runAction(req: ActionRequest): Promise<string> {
	if (!namespaces.includes(req.namespace)) throw new Error(`namespace ${req.namespace} non autorisé`);
	if (!RESOURCES[req.kind]) throw new Error(`type ${req.kind} non pris en charge`);
	if (!NAME.test(req.name)) throw new Error('nom invalide');
	const path = `/apis/apps/v1/namespaces/${req.namespace}/${RESOURCES[req.kind]}/${req.name}`;
	const target = `${req.kind} ${req.namespace}/${req.name}`;

	let message: string;
	try {
		switch (req.action) {
			case 'stop': {
				const w = await kube<K8sWorkload>('GET', path);
				const current = w.spec.replicas ?? 1;
				await kube('PATCH', path, {
					metadata: { annotations: current > 0 ? { [SAVED]: String(current) } : {} },
					spec: { replicas: 0 }
				}, merge);
				message = `arrêté (${current} réplica(s) mémorisé(s))`;
				break;
			}
			case 'start': {
				const w = await kube<K8sWorkload>('GET', path);
				const saved = Number(w.metadata.annotations?.[SAVED]);
				const replicas = Number.isFinite(saved) && saved > 0 ? saved : 1;
				await kube('PATCH', path, { spec: { replicas } }, merge);
				message = `démarré avec ${replicas} réplica(s)`;
				break;
			}
			case 'restart': {
				await kube('PATCH', path, {
					spec: { template: { metadata: { annotations: { [RESTARTED]: new Date().toISOString() } } } }
				}, merge);
				message = 'redémarrage progressif lancé';
				break;
			}
			case 'scale': {
				const replicas = Math.trunc(Number(req.replicas));
				if (!Number.isFinite(replicas) || replicas < 0 || replicas > 10)
					throw new Error('réplicas entre 0 et 10');
				await kube('PATCH', path, { spec: { replicas } }, merge);
				message = `mis à l'échelle à ${replicas} réplica(s)`;
				break;
			}
			case 'delete-pod': {
				if (!req.pod || !NAME.test(req.pod)) throw new Error('pod invalide');
				await kube('DELETE', `/api/v1/namespaces/${req.namespace}/pods/${req.pod}`);
				message = `pod ${req.pod} supprimé, il va être recréé`;
				break;
			}
			default:
				throw new Error('action inconnue');
		}
	} catch (err) {
		const error = err instanceof Error ? err.message : String(err);
		record(req.action, target, false, error);
		throw new Error(error);
	}
	record(req.action, target, true, message);
	return message;
}

function record(action: ControlAction, target: string, ok: boolean, message: string) {
	journal.unshift({ at: Date.now(), action, target, ok, message });
	journal.length = Math.min(journal.length, 100);
	// Trace dans les logs du pod, donc dans Loki
	console.log(`[vigie] action=${action} target="${target}" ok=${ok} ${message}`);
}
