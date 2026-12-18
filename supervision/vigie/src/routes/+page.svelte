<script lang="ts">
	import { onMount } from 'svelte';
	import Chart from '#lib/components/Chart.svelte';
	import LogStream from '#lib/components/LogStream.svelte';
	import Meter from '#lib/components/Meter.svelte';
	import ServiceControl from '#lib/components/ServiceControl.svelte';
	import SloPanel from '#lib/components/SloPanel.svelte';
	import SloHistory from '#lib/components/SloHistory.svelte';
	import Sparkline from '#lib/components/Sparkline.svelte';
	import WorkloadTable from '#lib/components/WorkloadTable.svelte';
	import * as f from '#lib/format.ts';
	import type {
		ControlAction,
		ControlState,
		ControlWorkload,
		Endpoint,
		Overview,
		PodStatus,
		RangeKey,
		Slo,
		SloReport,
		SloState
	} from '#lib/types.ts';

	const RANGES: RangeKey[] = ['15m', '1h', '6h', '24h'];
	const REFRESH_MS = 15_000;
	const CONTROL_REFRESH_MS = 5_000;
	const SLO_REFRESH_MS = 20_000;

	type View = 'overview' | 'services' | 'slo' | 'endpoints' | 'infra' | 'workloads' | 'logs' | 'collecte';
	const VIEWS: { id: View; label: string; title: string; subtitle: string; icon: string }[] = [
		{ id: 'overview', label: 'Vue d’ensemble', title: 'Vue d’ensemble', subtitle: 'État du cluster et des services Guichet', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
		{ id: 'services', label: 'Services', title: 'Services', subtitle: 'Démarrer, arrêter, redémarrer, mettre à l’échelle · SLO et SLA de chaque service', icon: 'M4 5h16v6H4zM4 13h16v6H4zM8 8h.01M8 16h.01' },
		{ id: 'slo', label: 'SLO & SLA', title: 'SLO & SLA', subtitle: 'Objectifs, engagements et budgets d’erreur sur 7 jours glissants', icon: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 11a1 1 0 1 0 1 1M21 3l-9 9' },
		{ id: 'endpoints', label: 'Endpoints', title: 'Endpoints HTTP', subtitle: 'Trafic, latence et erreurs par route', icon: 'M4 6h10M4 12h16M4 18h7' },
		{ id: 'infra', label: 'Infrastructure', title: 'Infrastructure', subtitle: 'Nœuds, ressources et capacité par namespace', icon: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4' },
		{ id: 'workloads', label: 'Workloads & pods', title: 'Workloads & pods', subtitle: 'Tous les namespaces du cluster', icon: 'M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10' },
		{ id: 'logs', label: 'Logs', title: 'Logs', subtitle: 'Volume, erreurs et flux en direct (Loki)', icon: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5' },
		{ id: 'collecte', label: 'Collecte', title: 'Collecte', subtitle: 'Cibles et stockage de Prometheus', icon: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' }
	];

	const STATUS_COLORS: Record<string, string> = {
		'1xx': 'var(--c6)',
		'2xx': 'var(--ok)',
		'3xx': 'var(--c1)',
		'4xx': 'var(--warn)',
		'5xx': 'var(--crit)'
	};
	const SLO_TONES: Record<SloState, f.Tone> = { ok: 'ok', risk: 'warn', slo: 'warn', sla: 'crit', nodata: 'muted' };

	let view = $state<View>('overview');
	let range = $state<RangeKey>('1h');
	let data = $state<Overview | null>(null);
	let slo = $state<SloReport | null>(null);
	let control = $state<ControlState | null>(null);
	let failure = $state('');
	let sloFailure = $state('');
	let loading = $state(false);
	let now = $state(Date.now());
	let sloFocus = $state('');

	async function getJson<T>(url: string): Promise<T> {
		const res = await fetch(url);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		return res.json() as Promise<T>;
	}
	const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

	async function refresh() {
		loading = true;
		try {
			data = await getJson<Overview>(`/api/overview?range=${range}`);
			failure = '';
		} catch (err) {
			failure = message(err);
		} finally {
			loading = false;
		}
	}
	async function refreshSlo() {
		try {
			slo = await getJson<SloReport>('/api/slo');
			sloFailure = '';
		} catch (err) {
			sloFailure = message(err);
		}
	}
	async function refreshControl() {
		try {
			control = await getJson<ControlState>('/api/control');
		} catch (err) {
			control = { enabled: false, namespaces: [], workloads: [], events: [], journal: [], error: message(err) };
		}
	}
	const refreshAll = () => (refresh(), refreshSlo(), refreshControl());

	$effect(() => {
		void range;
		refresh();
	});

	function go(id: View) {
		view = id;
		history.replaceState(null, '', `#${id}`);
		window.scrollTo({ top: 0 });
	}

	onMount(() => {
		const fromHash = () => {
			const id = location.hash.slice(1) as View;
			if (VIEWS.some((v) => v.id === id)) view = id;
		};
		fromHash();
		window.addEventListener('hashchange', fromHash);
		refreshSlo();
		refreshControl();
		const timers = [
			setInterval(() => !document.hidden && refresh(), REFRESH_MS),
			setInterval(() => !document.hidden && refreshControl(), CONTROL_REFRESH_MS),
			setInterval(() => !document.hidden && refreshSlo(), SLO_REFRESH_MS),
			setInterval(() => (now = Date.now()), 1000)
		];
		return () => {
			timers.forEach(clearInterval);
			window.removeEventListener('hashchange', fromHash);
		};
	});

	// --- Actions sur les workloads : confirmation, exécution, notification ---
	interface Pending {
		title: string;
		text: string;
		confirm: string;
		danger: boolean;
		run: () => void;
	}
	interface Toast {
		id: number;
		ok: boolean;
		text: string;
	}
	let pending = $state<Pending | null>(null);
	let toasts = $state<Toast[]>([]);
	let busy = $state<Record<string, boolean>>({});
	let toastId = 0;

	function toast(ok: boolean, text: string) {
		const id = ++toastId;
		toasts = [...toasts, { id, ok, text }];
		setTimeout(() => (toasts = toasts.filter((t) => t.id !== id)), 6000);
	}

	const wkey = (w: ControlWorkload) => `${w.kind}/${w.namespace}/${w.name}`;

	async function execute(w: ControlWorkload, action: ControlAction, extra: { replicas?: number; pod?: string } = {}) {
		busy = { ...busy, [wkey(w)]: true };
		try {
			const res = await fetch('/api/control', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action, kind: w.kind, namespace: w.namespace, name: w.name, ...extra })
			});
			const body = (await res.json()) as { ok: boolean; message: string };
			toast(body.ok, `${w.name} : ${body.message}`);
		} catch (err) {
			toast(false, `${w.name} : ${message(err)}`);
		} finally {
			busy = { ...busy, [wkey(w)]: false };
			refreshControl();
		}
	}

	function request(w: ControlWorkload, action: ControlAction, extra: { replicas?: number; pod?: string } = {}) {
		const run = () => execute(w, action, extra);
		const db = w.kind === 'StatefulSet' ? ' C’est une base de données : les services qui en dépendent vont échouer.' : '';
		if (action === 'stop' || (action === 'scale' && extra.replicas === 0))
			pending = {
				title: `Arrêter ${w.name} ?`,
				text: `Le ${w.kind} passe à 0 réplica et ne répond plus jusqu’à son redémarrage (${w.desired} réplica(s) mémorisé(s)). Ses SLO consomment du budget d’erreur pendant l’arrêt.${db}`,
				confirm: 'Arrêter',
				danger: true,
				run: () => execute(w, 'stop')
			};
		else if (action === 'restart')
			pending = {
				title: `Redémarrer ${w.name} ?`,
				text: `Les pods sont remplacés un par un (rollout). Avec un seul réplica, le service peut être indisponible quelques secondes.${db}`,
				confirm: 'Redémarrer',
				danger: false,
				run
			};
		else if (action === 'delete-pod')
			pending = {
				title: `Supprimer le pod ${extra.pod} ?`,
				text: `Kubernetes le recrée aussitôt. Simule le crash d’une instance.${db}`,
				confirm: 'Supprimer le pod',
				danger: true,
				run
			};
		else run();
	}

	function confirmPending() {
		pending?.run();
		pending = null;
	}

	function openSlo(id: string) {
		sloFocus = id;
		go('slo');
	}

	// --- Points d'attention calculés à partir des données ---
	interface Alert {
		level: 'warn' | 'crit';
		text: string;
		view: View;
	}
	const alerts = $derived.by(() => {
		if (!data) return [] as Alert[];
		const list: Alert[] = [];
		const add = (level: Alert['level'], v: View, text: string) => list.push({ level, text, view: v });

		for (const s of slo?.slos ?? []) {
			const name = `${s.scope === 'plateforme' ? 'Plateforme' : s.scope} · ${s.title.toLowerCase()}`;
			if (s.state === 'sla') add('crit', 'slo', `SLA violé : ${name} à ${f.sli(s.sli)} (SLA ${f.sli(s.sla)})`);
			else if (s.state === 'slo') add('warn', 'slo', `SLO manqué : ${name} à ${f.sli(s.sli)} (objectif ${f.sli(s.objective)})`);
			if (s.alert === 'page') add('crit', 'slo', `Budget d'erreur consommé très vite : ${name}`);
			else if (s.alert === 'ticket') add('warn', 'slo', `Budget d'erreur consommé trop vite : ${name}`);
			else if (s.state === 'risk') add('warn', 'slo', `Budget d'erreur presque épuisé : ${name} (${f.percent(s.budgetRemaining)} restant)`);
		}
		for (const w of control?.workloads ?? []) {
			if (w.desired === 0) add('warn', 'services', `${w.name} est arrêté (0 réplica)`);
		}
		for (const n of data.nodes) {
			if (!n.ready) add('crit', 'infra', `Nœud ${n.name} non prêt`);
			if ((n.cpu ?? 0) >= 85) add('warn', 'infra', `CPU de ${n.name} à ${f.percent(n.cpu)}`);
			if ((n.memory ?? 0) >= 90) add('warn', 'infra', `Mémoire de ${n.name} à ${f.percent(n.memory)}`);
			if ((n.disk ?? 0) >= 85) add('warn', 'infra', `Disque de ${n.name} à ${f.percent(n.disk)}`);
			if (n.diskFullIn !== null && n.diskFullIn < 7 * 86400)
				add(n.diskFullIn < 86400 ? 'crit' : 'warn', 'infra', `Disque de ${n.name} plein dans ${f.duration(n.diskFullIn)} au rythme actuel`);
			if ((n.memRequests ?? 0) >= 95) add('warn', 'infra', `Mémoire de ${n.name} réservée à ${f.percent(n.memRequests)} : plus de place pour planifier`);
		}
		for (const p of data.pods) {
			const id = `${p.namespace}/${p.name}`;
			if (p.waiting && /BackOff|Err|Invalid/.test(p.reason) && p.phase !== 'Succeeded')
				add('crit', 'workloads', `Pod ${id} : ${p.reason}`);
			else if (p.phase === 'Pending' || p.phase === 'Failed' || (p.phase === 'Running' && !p.ready))
				add('warn', 'workloads', `Pod ${id} : ${p.phase === 'Running' ? 'non prêt' : p.phase}`);
			if (!p.waiting && p.reason === 'OOMKilled') add('warn', 'workloads', `Pod ${id} : dernier arrêt OOMKilled (mémoire)`);
			if (p.memory !== null && p.memoryLimit && p.memory / p.memoryLimit >= 0.9)
				add('warn', 'workloads', `Pod ${id} à ${f.percent((100 * p.memory) / p.memoryLimit)} de sa limite mémoire`);
		}
		for (const w of data.workloads) {
			if (w.desired > 0 && w.ready < w.desired)
				add(w.ready === 0 ? 'crit' : 'warn', 'workloads', `${w.kind} ${w.namespace}/${w.name} : ${w.ready}/${w.desired} prêt(s)`);
		}
		for (const s of data.services) {
			if (!s.up) add('crit', 'services', `Service ${s.name} injoignable`);
			else if ((s.errorRate ?? 0) >= 5) add('warn', 'services', `Service ${s.name} : ${f.percent(s.errorRate, 1)} d'erreurs 5xx`);
			if ((s.dbPending ?? 0) > 0) add('warn', 'services', `Service ${s.name} : ${s.dbPending} requête(s) en attente d'une connexion BDD`);
			if (s.heapUsed && s.heapMax && s.heapUsed / s.heapMax >= 0.9)
				add('warn', 'services', `Service ${s.name} : heap JVM à ${f.percent((100 * s.heapUsed) / s.heapMax)}`);
		}
		const down = data.kpis.targetsTotal - data.kpis.targetsUp;
		if (down > 0) add('warn', 'collecte', `${down} cible(s) Prometheus en échec`);
		if (data.kpis.restarts1h > 0)
			add('warn', 'workloads', `${data.kpis.restarts1h} redémarrage(s) de conteneur sur la dernière heure`);
		return list.sort((a, b) => (a.level === b.level ? 0 : a.level === 'crit' ? -1 : 1));
	});
	const health = $derived(
		!data ? 'muted' : alerts.some((a) => a.level === 'crit') ? 'crit' : alerts.length ? 'warn' : 'ok'
	);
	let showAlerts = $state(false);

	const sloMet = $derived(slo ? slo.slos.filter((s) => s.state === 'ok' || s.state === 'risk').length : null);
	const sloMeasured = $derived(slo ? slo.slos.filter((s) => s.state !== 'nodata').length : null);
	const slosOf = (app: string): Slo[] => (slo?.slos ?? []).filter((s) => s.scope === app);
	const serviceOf = (app: string) => data?.services.find((s) => s.name === app);
	const current = $derived(VIEWS.find((v) => v.id === view)!);

	/** Workloads pilotables : services applicatifs d'abord, bases ensuite */
	const controlled = $derived(
		[...(control?.workloads ?? [])].sort(
			(a, b) =>
				Number(!serviceOf(a.app)) - Number(!serviceOf(b.app)) ||
				a.kind.localeCompare(b.kind) ||
				a.name.localeCompare(b.name)
		)
	);
	/** Services applicatifs (métriques et SLO) en cartes, le reste en tableau */
	const appWorkloads = $derived(controlled.filter((w) => serviceOf(w.app)));
	const otherWorkloads = $derived(controlled.filter((w) => !serviceOf(w.app)));
	const counts = $derived.by(() => {
		const c = { ok: 0, warn: 0, crit: 0, muted: 0 };
		for (const w of controlled) c[workloadState(w).tone]++;
		return c;
	});
	const workloadState = (w: ControlWorkload): { label: string; tone: f.Tone } =>
		w.desired === 0
			? { label: 'Arrêté', tone: 'muted' }
			: w.ready === 0
				? { label: 'Hors service', tone: 'crit' }
				: w.progressing
					? { label: 'Déploiement', tone: 'warn' }
					: w.ready < w.desired
						? { label: 'Dégradé', tone: 'warn' }
						: { label: 'En service', tone: 'ok' };

	// --- Tableau des pods ---
	let podNamespace = $state('');
	let podSearch = $state('');
	type SortKey = 'name' | 'restarts' | 'cpu' | 'memory' | 'age';
	let sortKey = $state<SortKey>('name');
	let sortDesc = $state(false);

	const podNamespaces = $derived([...new Set((data?.pods ?? []).map((p) => p.namespace))].sort());
	const pods = $derived.by(() => {
		const q = podSearch.trim().toLowerCase();
		const rows = (data?.pods ?? []).filter(
			(p) => (!podNamespace || p.namespace === podNamespace) && (!q || p.name.toLowerCase().includes(q))
		);
		const value = (p: PodStatus) => (sortKey === 'name' ? `${p.namespace}/${p.name}` : (p[sortKey] ?? -1));
		return rows.sort((a, b) => {
			const va = value(a);
			const vb = value(b);
			const cmp = typeof va === 'string' ? va.localeCompare(vb as string) : va - (vb as number);
			return sortDesc ? -cmp : cmp;
		});
	});
	function sortBy(key: SortKey) {
		if (sortKey === key) sortDesc = !sortDesc;
		else {
			sortKey = key;
			sortDesc = key !== 'name';
		}
	}
	const arrow = (active: boolean, desc: boolean) => (active ? (desc ? '↓' : '↑') : '');

	// --- Tableau des endpoints ---
	type EpKey = 'requests' | 'avgMs' | 'maxMs' | 'errorRate';
	let epSort = $state<EpKey>('requests');
	let epApp = $state('');
	const endpointApps = $derived([...new Set((data?.endpoints ?? []).map((e) => e.app))].sort());
	const endpoints = $derived(
		(data?.endpoints ?? [])
			.filter((e) => !epApp || e.app === epApp)
			.sort((a: Endpoint, b: Endpoint) => (b[epSort] ?? -1) - (a[epSort] ?? -1))
	);

	const podTone = (p: PodStatus) =>
		p.phase === 'Succeeded' ? 'muted' : p.phase !== 'Running' ? 'crit' : p.ready ? 'ok' : 'warn';
	const ago = $derived(data ? Math.max(0, Math.round((now - data.generatedAt) / 1000)) : null);
	const pct = (part: number | null, whole: number | null) => (part !== null && whole ? (100 * part) / whole : null);
	const since = (t: number) => f.duration(Math.max(0, (now - t) / 1000));
	const ACTION_LABELS: Record<ControlAction, string> = {
		start: 'Démarrage',
		stop: 'Arrêt',
		restart: 'Redémarrage',
		scale: 'Mise à l’échelle',
		'delete-pod': 'Suppression de pod'
	};
</script>

<svelte:head>
	<title>{health === 'crit' ? '🔴' : health === 'warn' ? '🟠' : '🟢'} Vigie · {current.label}</title>
</svelte:head>

<div class="shell">
	<aside class="sidebar">
		<div class="brand">
			<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
				<rect width="32" height="32" rx="9" fill="var(--surface-raised)" stroke="var(--border)" />
				<path d="M5 18h5l3-8 4 13 3-7h7" fill="none" stroke="var(--c1)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
			<div>
				<strong>Vigie</strong>
				<span>Back-office Guichet</span>
			</div>
		</div>

		<nav aria-label="Vues">
			{#each VIEWS as v (v.id)}
				{@const n = alerts.filter((a) => a.view === v.id)}
				<a href="#{v.id}" class:active={view === v.id} onclick={(e) => (e.preventDefault(), go(v.id))} aria-current={view === v.id ? 'page' : undefined}>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d={v.icon} /></svg>
					<span>{v.label}</span>
					{#if n.length}<span class="badge {n.some((a) => a.level === 'crit') ? 'crit' : 'warn'}">{n.length}</span>{/if}
				</a>
			{/each}
		</nav>

		<div class="side-foot">
			<div class="health {health}">
				<span class="dot"></span>
				{!data ? 'Chargement…' : alerts.length === 0 ? 'Tout est nominal' : `${alerts.length} point${alerts.length > 1 ? 's' : ''} d'attention`}
			</div>
			{#if data}
				<span>Kubernetes {data.kpis.k8sVersion} · {data.kpis.nodesReady}/{data.kpis.nodesTotal} nœuds</span>
			{/if}
			<span>Pilotage : {control?.enabled ? control.namespaces.join(', ') : 'indisponible'}</span>
		</div>
	</aside>

	<main>
		<header class="top">
			<div>
				<h1>{current.title}</h1>
				<p>{current.subtitle}</p>
			</div>
			<div class="controls">
				<button class="status {health}" onclick={() => (showAlerts = !showAlerts)} aria-expanded={showAlerts}>
					<span class="dot"></span>
					{alerts.length ? `${alerts.length} alerte${alerts.length > 1 ? 's' : ''}` : 'Nominal'}
				</button>
				<div class="segmented" role="group" aria-label="Période">
					{#each RANGES as r}
						<button class:active={range === r} onclick={() => (range = r)}>{r}</button>
					{/each}
				</div>
				<button class="refresh" onclick={refreshAll} title="Rafraîchir maintenant" class:spinning={loading} aria-label="Rafraîchir">
					<svg viewBox="0 0 24 24" width="16" height="16"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
				</button>
				<span class="updated">{ago === null ? '' : ago < 2 ? 'à l’instant' : `il y a ${ago} s`}</span>
			</div>
		</header>

		{#if showAlerts && alerts.length}
			<ul class="alerts">
				{#each alerts as a}
					<li class={a.level}><span class="dot"></span><button class="alert-link" onclick={() => go(a.view)}>{a.text}</button></li>
				{/each}
			</ul>
		{/if}

		{#if failure}
			<div class="banner crit">Impossible de joindre l'API de Vigie : {failure}</div>
		{/if}
		{#if data?.errors.length}
			<details class="banner warn">
				<summary>{data.errors.length} requête(s) en échec : certaines valeurs manquent</summary>
				<ul>{#each data.errors as e}<li>{e}</li>{/each}</ul>
			</details>
		{/if}

		{#if !data && !failure}
			<div class="loading">Chargement des données du cluster…</div>
		{:else if data}
			{@const k = data.kpis}

			<!-- ================= Vue d'ensemble ================= -->
			{#if view === 'overview'}
				<section class="kpis">
					<article class="kpi">
						<span class="kpi-label">Nœuds prêts</span>
						<strong class:crit={k.nodesReady < k.nodesTotal}>{k.nodesReady}<small>/{k.nodesTotal}</small></strong>
						<span class="kpi-sub">{k.cores} cœurs · {f.bytes(k.memoryTotal)}</span>
					</article>
					<article class="kpi">
						<span class="kpi-label">CPU du cluster</span>
						<strong class={f.tone(k.cpu, 70, 85) === 'ok' ? '' : f.tone(k.cpu, 70, 85)}>{f.percent(k.cpu)}</strong>
						<span class="kpi-sub">{f.number(((k.cpu ?? 0) / 100) * k.cores, 2)} cœurs utilisés</span>
					</article>
					<article class="kpi">
						<span class="kpi-label">Mémoire du cluster</span>
						<strong>{f.percent(pct(k.memoryUsed, k.memoryTotal))}</strong>
						<span class="kpi-sub">{f.bytes(k.memoryUsed)} / {f.bytes(k.memoryTotal)}</span>
					</article>
					<article class="kpi">
						<span class="kpi-label">Pods en cours</span>
						<strong>{k.podsRunning}<small>/{k.podsTotal}</small></strong>
						<span class="kpi-sub" class:warn={k.podsNotReady > 0}>{k.podsNotReady ? `${k.podsNotReady} non prêt(s)` : 'tous prêts'}</span>
					</article>
					<article class="kpi">
						<span class="kpi-label">SLO tenus</span>
						<strong class:warn={sloMet !== null && sloMeasured !== null && sloMet < sloMeasured}>{sloMet ?? f.dash}<small>/{sloMeasured ?? f.dash}</small></strong>
						<span class="kpi-sub">sur {slo?.windowDays ?? 7} jours glissants</span>
					</article>
					<article class="kpi">
						<span class="kpi-label">Trafic HTTP</span>
						<strong>{f.number(k.rps, 2)}<small> req/s</small></strong>
						<span class="kpi-sub">services Guichet, hors Actuator</span>
					</article>
					<article class="kpi">
						<span class="kpi-label">Disponibilité</span>
						<strong class={k.availability !== null && k.availability < 99 ? 'warn' : ''}>{f.sli(k.availability)}</strong>
						<span class="kpi-sub">réponses sans 5xx, 2 min</span>
					</article>
					<article class="kpi">
						<span class="kpi-label">Latence moyenne</span>
						<strong>{f.ms(k.latencyMs)}</strong>
						<span class="kpi-sub">tous services, 5 min</span>
					</article>
					<article class="kpi">
						<span class="kpi-label">Redémarrages</span>
						<strong class:warn={k.restarts1h > 0}>{k.restarts1h}</strong>
						<span class="kpi-sub">sur la dernière heure</span>
					</article>
					<article class="kpi">
						<span class="kpi-label">Logs</span>
						<strong>{f.number(k.logsPerMinute, 0)}<small> /min</small></strong>
						<span class="kpi-sub">
							<span class:crit={(k.errorsPerMinute ?? 0) > 1}>{f.number(k.errorsPerMinute, 1)} erreurs</span> ·
							<span class:warn={(k.warningsPerMinute ?? 0) > 1}>{f.number(k.warningsPerMinute, 1)} warn</span>
						</span>
					</article>
				</section>

				<section class="card">
					<div class="table-head">
						<h2>État des services <span class="muted">(SLI sur {slo?.windowDays ?? 7} j)</span></h2>
						<button class="ghost" onclick={() => go('services')}>Piloter les services →</button>
					</div>
					<div class="table-wrap">
						<table>
							<thead>
								<tr>
									<th>Service</th>
									<th>État</th>
									<th class="num">Réplicas</th>
									<th class="num">Disponibilité</th>
									<th class="num">Latence</th>
									<th class="num">Joignabilité</th>
									<th class="num">Trafic</th>
									<th class="num">5xx</th>
									<th class="num">Latence moy.</th>
								</tr>
							</thead>
							<tbody>
								{#each controlled as w (wkey(w))}
									{@const st = workloadState(w)}
									{@const svc = serviceOf(w.app)}
									<tr class="clickable" onclick={() => go('services')}>
										<td><strong>{w.name}</strong> <span class="faint">{w.kind === 'StatefulSet' ? 'base' : ''}</span></td>
										<td><span class="pill {st.tone}">{st.label}</span></td>
										<td class="num">{w.ready}<span class="faint">/{w.desired}</span></td>
										{#each ['availability', 'latency', 'uptime'] as kind}
											{@const s = slosOf(w.app).find((x) => x.kind === kind)}
											<td class="num">
												{#if s}
													<button class="slo-cell t-{SLO_TONES[s.state]}" onclick={(e) => (e.stopPropagation(), openSlo(s.id))} title="SLO {f.sli(s.objective)} · SLA {f.sli(s.sla)}">{f.sli(s.sli)}</button>
												{:else}<span class="faint">{f.dash}</span>{/if}
											</td>
										{/each}
										<td class="num">{svc ? f.rate(svc.rps) : f.dash}</td>
										<td class="num {svc ? f.tone(svc.errorRate, 1, 5) : ''}">{svc ? f.percent(svc.errorRate, 1) : f.dash}</td>
										<td class="num">{svc ? f.ms(svc.latencyMs) : f.dash}</td>
									</tr>
								{:else}
									{#each data.services as s (s.name)}
										<tr>
											<td><strong>{s.name}</strong></td>
											<td><span class="pill {s.up ? 'ok' : 'crit'}">{s.up ? 'UP' : 'DOWN'}</span></td>
											<td class="num">{s.instances}</td>
											{#each ['availability', 'latency', 'uptime'] as kind}
												{@const x = slosOf(s.name).find((y) => y.kind === kind)}
												<td class="num t-{x ? SLO_TONES[x.state] : 'muted'}">{f.sli(x?.sli)}</td>
											{/each}
											<td class="num">{f.rate(s.rps)}</td>
											<td class="num">{f.percent(s.errorRate, 1)}</td>
											<td class="num">{f.ms(s.latencyMs)}</td>
										</tr>
									{/each}
								{/each}
							</tbody>
						</table>
					</div>
				</section>

				<section class="grid-2">
					<article class="card">
						<h2>Points d'attention <span class="muted">({alerts.length})</span></h2>
						{#if alerts.length}
							<ul class="attention">
								{#each alerts.slice(0, 10) as a}
									<li class={a.level}><span class="dot"></span><button class="alert-link" onclick={() => go(a.view)}>{a.text}</button></li>
								{/each}
							</ul>
							{#if alerts.length > 10}<p class="muted">… et {alerts.length - 10} autre(s)</p>{/if}
						{:else}
							<p class="empty-state">✓ Tout est nominal</p>
						{/if}
					</article>
					<article class="card">
						<h2>Codes de réponse HTTP <span class="muted">(requêtes/s)</span></h2>
						<Chart series={data.charts.statusCodes} stacked colors={STATUS_COLORS} format={(v) => f.rate(v)} height={200} />
					</article>
					<article class="card">
						<h2>Trafic par service <span class="muted">(requêtes/s)</span></h2>
						<Chart series={data.charts.requestsByService} format={(v) => f.rate(v)} height={200} />
					</article>
					<article class="card">
						<h2>CPU par nœud</h2>
						<Chart series={data.charts.cpuByNode} max={100} format={(v) => f.percent(v)} height={200} />
					</article>
				</section>
			{/if}

			<!-- ================= Services ================= -->
			{#if view === 'services'}
				{#if control && !control.enabled}
					<div class="banner warn">
						Pilotage indisponible : Vigie n'a pas accès à l'API Kubernetes (compte de service absent ; hors cluster, définir
						KUBE_API_URL et KUBE_TOKEN).{control.error ? ` ${control.error}` : ''}
					</div>
				{:else if control?.error}
					<div class="banner crit">Lecture des workloads impossible : {control.error}</div>
				{/if}

				{#if controlled.length}
					<section class="svc-summary">
						<div class="sum ok"><strong>{counts.ok}</strong> en service</div>
						<div class="sum warn" class:zero={!counts.warn}><strong>{counts.warn}</strong> dégradé(s) ou en déploiement</div>
						<div class="sum crit" class:zero={!counts.crit}><strong>{counts.crit}</strong> hors service</div>
						<div class="sum muted" class:zero={!counts.muted}><strong>{counts.muted}</strong> arrêté(s)</div>
						<span class="muted sum-note">Namespace {control?.namespaces.join(', ')} · actualisé toutes les 5 s</span>
					</section>

					<h2 class="group-title">Services applicatifs <span class="muted">(métriques, SLO et SLA)</span></h2>
					<section class="svc-grid">
						{#each appWorkloads as w (wkey(w))}
							<ServiceControl
								{w}
								service={serviceOf(w.app)}
								slos={slosOf(w.app)}
								busy={busy[wkey(w)] ?? false}
								enabled={control?.enabled ?? false}
								{now}
								onaction={(action, extra) => request(w, action, extra)}
								onslo={openSlo}
							/>
						{/each}
					</section>

					{#if otherWorkloads.length}
						<section class="card">
							<h2>Autres workloads <span class="muted">(front, notifications, e-mails, bases de données)</span></h2>
							<WorkloadTable
								workloads={otherWorkloads}
								{busy}
								enabled={control?.enabled ?? false}
								{now}
								onaction={(w, action, extra) => request(w, action, extra)}
							/>
						</section>
					{/if}
				{:else}
					<section class="svc-grid">
						{#each data.services as s (s.name)}
							<article class="card">
								<h3>{s.name}</h3>
								<p class="muted">{s.up ? 'UP' : 'DOWN'} · {f.rate(s.rps)} · {f.ms(s.latencyMs)}</p>
								<Sparkline points={s.rpsHistory} color="var(--c2)" />
							</article>
						{/each}
					</section>
				{/if}

				<section class="grid-2">
					<article class="card">
						<h2>Journal des actions <span class="muted">(depuis le démarrage de Vigie)</span></h2>
						{#if control?.journal.length}
							<ul class="feed">
								{#each control.journal as j (j.at + j.target)}
									<li>
										<span class="pill {j.ok ? 'ok' : 'crit'}">{j.ok ? '✓' : '✕'} {ACTION_LABELS[j.action]}</span>
										<div>
											<strong>{j.target}</strong>
											<span class="faint">{j.message}</span>
										</div>
										<time class="faint">{f.clockSeconds(j.at)}</time>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="empty-state">Aucune action pour l'instant.</p>
						{/if}
					</article>
					<article class="card">
						<h2>Événements Kubernetes <span class="muted">({control?.namespaces.join(', ') || f.dash})</span></h2>
						{#if control?.events.length}
							<ul class="feed events">
								{#each control.events.slice(0, 25) as e, i (i)}
									<li>
										<span class="pill {e.type === 'Warning' ? 'warn' : 'muted'}">{e.reason}</span>
										<div>
											<strong class="mono">{e.object}</strong>
											<span class="faint">{e.message}{e.count > 1 ? ` (×${e.count})` : ''}</span>
										</div>
										<time class="faint">il y a {since(e.time)}</time>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="empty-state">Aucun événement récent.</p>
						{/if}
					</article>
				</section>

				<section class="grid-2">
					<article class="card">
						<h2>Latence moyenne par service</h2>
						<Chart series={data.charts.latencyByService} format={(v) => f.ms(v)} empty="Aucune requête sur la période" height={200} />
					</article>
					<article class="card">
						<h2>Taux d'erreurs 5xx par service <span class="muted">(%)</span></h2>
						<Chart
							series={data.charts.errorRateByService}
							format={(v) => f.percent(v, 1)}
							thresholds={[{ value: 5, label: 'seuil d’alerte 5 %', tone: 'warn' }]}
							empty="Aucune requête sur la période"
							height={200}
						/>
					</article>
				</section>

				<section class="card">
					<h2>Détail JVM des services Spring</h2>
					<div class="table-wrap">
						<table>
							<thead>
								<tr>
									<th>Service</th>
									<th class="num">p95 / max</th>
									<th class="num">4xx</th>
									<th class="num">Heap</th>
									<th class="num">Threads</th>
									<th class="num">GC</th>
									<th class="num">Connexions BDD</th>
									<th class="num">Logs 1 h (ERROR · WARN)</th>
									<th class="num">Démarré depuis</th>
								</tr>
							</thead>
							<tbody>
								{#each data.services as s (s.name)}
									<tr>
										<td><strong>{s.name}</strong> <span class="mono faint">{f.image(s.image)}</span></td>
										<td class="num">{f.ms(s.p95Ms ?? s.latencyMaxMs)}</td>
										<td class="num">{f.percent(s.clientErrorRate, 1)}</td>
										<td class="num {f.tone(pct(s.heapUsed, s.heapMax), 80, 90)}">{f.bytes(s.heapUsed)} <span class="faint">/ {f.bytes(s.heapMax)}</span></td>
										<td class="num">{f.number(s.threads, 0)}</td>
										<td class="num">{f.percent(s.gcPercent, 2)}</td>
										<td class="num" class:warn={(s.dbPending ?? 0) > 0}>{f.number(s.dbActive, 0)} <span class="faint">/ {f.number(s.dbMax, 0)}</span></td>
										<td class="num"><span class:crit={(s.logErrors1h ?? 0) > 0}>{f.number(s.logErrors1h, 0)}</span> · {f.number(s.logWarns1h, 0)}</td>
										<td class="num faint">{f.duration(s.uptime)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			{/if}

			<!-- ================= SLO & SLA ================= -->
			{#if view === 'slo'}
				<SloPanel report={slo} failure={sloFailure} focus={sloFocus} />
				<SloHistory />
			{/if}

			<!-- ================= Endpoints ================= -->
			{#if view === 'endpoints'}
				<section class="card">
					<div class="table-head">
						<h2>Routes <span class="muted">(sur {range}, {endpoints.length} routes)</span></h2>
						<div class="table-tools">
							<select bind:value={epApp} aria-label="Service">
								<option value="">Tous les services</option>
								{#each endpointApps as a}<option value={a}>{a}</option>{/each}
							</select>
						</div>
					</div>
					<div class="table-wrap">
						<table>
							<thead>
								<tr>
									<th>Service</th>
									<th>Route</th>
									<th class="num"><button onclick={() => (epSort = 'requests')}>Requêtes {arrow(epSort === 'requests', true)}</button></th>
									<th class="num">req/s</th>
									<th class="num"><button onclick={() => (epSort = 'avgMs')}>Moyenne {arrow(epSort === 'avgMs', true)}</button></th>
									<th class="num"><button onclick={() => (epSort = 'maxMs')}>Max {arrow(epSort === 'maxMs', true)}</button></th>
									<th class="num"><button onclick={() => (epSort = 'errorRate')}>5xx {arrow(epSort === 'errorRate', true)}</button></th>
								</tr>
							</thead>
							<tbody>
								{#each endpoints as e (`${e.app}|${e.method}|${e.uri}`)}
									<tr>
										<td>{e.app}</td>
										<td><span class="method">{e.method}</span> <span class="mono">{e.uri}</span></td>
										<td class="num">{f.number(e.requests, 0)}</td>
										<td class="num">{f.number(e.rps, 3)}</td>
										<td class="num {f.tone(e.avgMs, 300, 1000) === 'ok' ? '' : f.tone(e.avgMs, 300, 1000)}">{f.ms(e.avgMs)}</td>
										<td class="num faint">{f.ms(e.maxMs)}</td>
										<td class="num {(e.errorRate ?? 0) > 0 ? f.tone(e.errorRate, 0.01, 5) : 'faint'}">{f.percent(e.errorRate, 1)}</td>
									</tr>
								{:else}
									<tr><td colspan="7" class="muted">Aucune requête sur la période : utilisez le front Guichet pour générer du trafic.</td></tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
				<section class="card">
					<h2>Trafic HTTP par service <span class="muted">(requêtes/s, hors Actuator)</span></h2>
					<Chart series={data.charts.requestsByService} format={(v) => f.rate(v)} />
				</section>
			{/if}

			<!-- ================= Infrastructure ================= -->
			{#if view === 'infra'}
				<section class="nodes">
					{#each data.nodes as n (n.name)}
						<article class="card node">
							<header>
								<div>
									<h3>{n.name}</h3>
									<span class="muted">{n.ip} · {n.os || n.arch} · en service depuis {f.duration(n.uptime)}</span>
								</div>
								<span class="pill {n.ready ? 'ok' : 'crit'}">{n.ready ? '✓ Ready' : '✕ NotReady'}</span>
							</header>
							<div class="meters">
								<Meter label="CPU ({f.number(n.cores, 0)} cœurs)" value={n.cpu} warn={70} crit={85} detail="charge 1 min / 5 min : {f.number(n.load1, 2)} / {f.number(n.load5, 2)}" />
								<Meter label="Mémoire ({f.bytes(n.memoryTotal)})" value={n.memory} warn={80} crit={90} />
								<Meter
									label="Disque / ({f.bytes(n.diskSize)})"
									value={n.disk}
									warn={75}
									crit={85}
									detail={n.diskFullIn !== null ? `plein dans ${f.duration(n.diskFullIn)} au rythme des 6 dernières heures` : 'pas de tendance à la hausse'}
								/>
								<Meter label="CPU réservé (requests)" value={n.cpuRequests} warn={85} crit={100} detail="limites : {f.percent(n.cpuLimits)} de l'allouable" />
								<Meter label="Mémoire réservée (requests)" value={n.memRequests} warn={85} crit={95} detail="limites : {f.percent(n.memLimits)} de l'allouable" />
							</div>
							<dl class="compact">
								<div><dt>Réseau ↓ / ↑</dt><dd>{f.bytesRate(n.netRx)}<small>&nbsp;/ {f.bytesRate(n.netTx)}</small></dd></div>
								<div><dt>Disque lu / écrit</dt><dd>{f.bytesRate(n.diskRead)}<small>&nbsp;/ {f.bytesRate(n.diskWrite)}</small></dd></div>
								<div><dt>Pods</dt><dd>{n.pods}{#if n.podsCapacity}<small>&nbsp;/ {n.podsCapacity}</small>{/if}</dd></div>
								<div><dt>Kubelet</dt><dd class="mono-dd">{n.kubelet || f.dash}</dd></div>
							</dl>
							<Sparkline points={n.cpuHistory} max={100} color="var(--c1)" />
							<p class="versions mono">{[n.kernel, n.arch, n.runtime].filter(Boolean).join(' · ')}</p>
						</article>
					{/each}
				</section>

				<section class="grid-3">
					<article class="card">
						<h2>CPU par nœud</h2>
						<Chart series={data.charts.cpuByNode} max={100} format={(v) => f.percent(v)} height={200} />
					</article>
					<article class="card">
						<h2>Mémoire par nœud</h2>
						<Chart series={data.charts.memoryByNode} max={100} format={(v) => f.percent(v)} height={200} />
					</article>
					<article class="card">
						<h2>Réseau par nœud <span class="muted">(entrant + sortant)</span></h2>
						<Chart series={data.charts.networkByNode} format={f.bytesRate} height={200} />
					</article>
				</section>

				<section class="card">
					<h2>Capacité par namespace</h2>
					<div class="table-wrap">
						<table>
							<thead>
								<tr>
									<th>Namespace</th>
									<th class="num">Pods</th>
									<th class="num">Non prêts</th>
									<th class="num">Redém.</th>
									<th class="num">CPU utilisé</th>
									<th class="num">CPU réservé</th>
									<th class="num">Mémoire</th>
									<th class="num">Mémoire réservée</th>
									<th>Part de la mémoire du cluster</th>
								</tr>
							</thead>
							<tbody>
								{#each data.namespaces as ns (ns.name)}
									{@const share = pct(ns.memory, data.kpis.memoryTotal)}
									<tr>
										<td><strong>{ns.name}</strong></td>
										<td class="num">{ns.running}<span class="faint">/{ns.pods}</span></td>
										<td class="num" class:warn={ns.notReady > 0}>{ns.notReady}</td>
										<td class="num" class:warn={ns.restarts > 0}>{ns.restarts}</td>
										<td class="num">{f.cores(ns.cpu)}</td>
										<td class="num faint">{f.cores(ns.cpuRequests)}</td>
										<td class="num">{f.bytes(ns.memory)}</td>
										<td class="num faint">{f.bytes(ns.memoryRequests)}</td>
										<td>
											<div class="share">
												<div class="bar"><span style:width="{Math.min(100, share ?? 0)}%" style:background="var(--c1)"></span></div>
												<span class="faint">{f.percent(share, 1)}</span>
											</div>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
				<section class="grid-2">
					<article class="card">
						<h2>Mémoire par namespace <span class="muted">(empilée)</span></h2>
						<Chart series={data.charts.memoryByNamespace} stacked format={f.bytes} />
					</article>
					<article class="card">
						<h2>CPU par namespace <span class="muted">(cœurs, empilés)</span></h2>
						<Chart series={data.charts.cpuByNamespace} stacked format={f.cores} />
					</article>
				</section>
			{/if}

			<!-- ================= Workloads & pods ================= -->
			{#if view === 'workloads'}
				<section class="card">
					<h2>Workloads <span class="muted">({data.workloads.length} : Deployments, StatefulSets, DaemonSets)</span></h2>
					<div class="table-wrap">
						<table>
							<thead>
								<tr>
									<th>Type</th>
									<th>Nom</th>
									<th>Réplicas prêts</th>
									<th class="num">À jour</th>
									<th>Image</th>
								</tr>
							</thead>
							<tbody>
								{#each data.workloads as w (`${w.kind}/${w.namespace}/${w.name}`)}
									{@const tone = w.desired === 0 ? 'muted' : w.ready >= w.desired ? 'ok' : w.ready === 0 ? 'crit' : 'warn'}
									<tr>
										<td class="faint">{w.kind}</td>
										<td><span class="ns">{w.namespace}/</span>{w.name}</td>
										<td><span class="pill {tone}">{tone === 'ok' ? '✓' : tone === 'crit' ? '✕' : tone === 'muted' ? '■' : '!'} {w.ready}/{w.desired}</span></td>
										<td class="num" class:warn={w.updated !== null && w.updated < w.desired}>{w.updated ?? f.dash}</td>
										<td class="mono faint">{w.images.map(f.image).join(', ') || f.dash}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>

				<section class="card">
					<div class="table-head">
						<h2>Pods <span class="muted">({pods.length})</span></h2>
						<div class="table-tools">
							<select bind:value={podNamespace} aria-label="Namespace">
								<option value="">Tous les namespaces</option>
								{#each podNamespaces as ns}<option value={ns}>{ns}</option>{/each}
							</select>
							<input type="search" placeholder="Filtrer…" bind:value={podSearch} />
						</div>
					</div>
					<div class="table-wrap">
						<table>
							<thead>
								<tr>
									<th><button onclick={() => sortBy('name')}>Pod {arrow(sortKey === 'name', sortDesc)}</button></th>
									<th>État</th>
									<th>Nœud</th>
									<th class="num"><button onclick={() => sortBy('age')}>Âge {arrow(sortKey === 'age', sortDesc)}</button></th>
									<th class="num"><button onclick={() => sortBy('restarts')}>Redém. {arrow(sortKey === 'restarts', sortDesc)}</button></th>
									<th class="num"><button onclick={() => sortBy('cpu')}>CPU {arrow(sortKey === 'cpu', sortDesc)}</button></th>
									<th class="num">CPU req. / lim.</th>
									<th class="num"><button onclick={() => sortBy('memory')}>Mémoire {arrow(sortKey === 'memory', sortDesc)}</button></th>
									<th>Mémoire / limite</th>
								</tr>
							</thead>
							<tbody>
								{#each pods as p (`${p.namespace}/${p.name}`)}
									{@const memPct = p.memory !== null && p.memoryLimit ? (100 * p.memory) / p.memoryLimit : null}
									<tr>
										<td><span class="ns">{p.namespace}/</span>{p.name}</td>
										<td>
											<span class="pill {podTone(p)}">{p.phase === 'Running' && !p.ready ? 'NotReady' : p.phase}</span>
											{#if p.reason}
												<span
													class="pill {p.waiting && /BackOff|Err|Invalid/.test(p.reason) ? 'crit' : p.reason === 'OOMKilled' ? 'warn' : 'muted'}"
													title={p.waiting ? 'Attente en cours' : 'Raison du dernier arrêt'}
												>{p.waiting ? p.reason : `dernier arrêt : ${p.reason}`}</span>
											{/if}
										</td>
										<td class="faint">{p.node}</td>
										<td class="num faint">{f.duration(p.age)}</td>
										<td class="num" class:warn={p.restarts > 0}>{p.restarts}</td>
										<td class="num">{f.cores(p.cpu)}</td>
										<td class="num faint">{f.cores(p.cpuRequest)} / {f.cores(p.cpuLimit)}</td>
										<td class="num">{f.bytes(p.memory)}</td>
										<td>
											{#if memPct !== null}
												<div class="share">
													<div class="bar {f.tone(memPct, 80, 90)}"><span style:width="{Math.min(100, memPct)}%"></span></div>
													<span class="faint">{f.percent(memPct)} de {f.bytes(p.memoryLimit)}</span>
												</div>
											{:else}
												<span class="faint">sans limite</span>
											{/if}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			{/if}

			<!-- ================= Logs ================= -->
			{#if view === 'logs'}
				<section class="grid-2">
					<article class="card">
						<h2>Volume de logs par namespace <span class="muted">(lignes/min)</span></h2>
						<Chart series={data.charts.logsByNamespace} stacked format={(v) => f.number(v, 0)} />
					</article>
					<article class="card">
						<h2>Lignes d'erreur par application <span class="muted">(lignes/min)</span></h2>
						<Chart series={data.charts.errorsByApp} format={(v) => f.number(v, 1)} empty="Aucune erreur sur la période 🎉" />
					</article>
				</section>
				<section class="card">
					<h2>Logs en direct</h2>
					<LogStream />
				</section>
			{/if}

			<!-- ================= Collecte ================= -->
			{#if view === 'collecte'}
				<section class="grid-2">
					<article class="card">
						<h2>Jobs de collecte Prometheus</h2>
						<div class="table-wrap">
							<table>
								<thead>
									<tr>
										<th>Job</th>
										<th>Cibles</th>
										<th class="num">Collecte la plus lente</th>
									</tr>
								</thead>
								<tbody>
									{#each data.scrapeJobs as j (j.job)}
										<tr>
											<td class="mono">{j.job}</td>
											<td><span class="pill {j.up === j.total ? 'ok' : j.up === 0 ? 'crit' : 'warn'}">{j.up}/{j.total}</span></td>
											<td class="num {f.tone(j.durationMs, 1000, 5000) === 'ok' ? '' : f.tone(j.durationMs, 1000, 5000)}">{f.ms(j.durationMs)}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					</article>
					<article class="card">
						<h2>Prometheus</h2>
						<dl class="big-dl">
							<div><dt>Séries actives</dt><dd>{f.compact(data.prometheus.headSeries)}</dd></div>
							<div><dt>Échantillons ingérés</dt><dd>{f.number(data.prometheus.samplesPerSecond, 0)}<small>&nbsp;/s</small></dd></div>
							<div><dt>Stockage (blocs + WAL)</dt><dd>{f.bytes(data.prometheus.storageBytes)}<small>&nbsp;/ 4 Go max</small></dd></div>
							<div><dt>Rétention</dt><dd>7 jours</dd></div>
						</dl>
						<p class="muted">Les SLO sont calculés sur toute la rétention : au-delà de 7 jours, les données n'existent plus.</p>
					</article>
				</section>
			{/if}
		{/if}

		<footer>
			Métriques toutes les 15 s · pilotage toutes les 5 s · SLO toutes les 20 s · Prometheus, Loki et API Kubernetes
		</footer>
	</main>
</div>

{#if pending}
	<div class="modal-backdrop" role="presentation" onclick={() => (pending = null)}>
		<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.key === 'Escape' && (pending = null)}>
			<h2 id="modal-title">{pending.title}</h2>
			<p>{pending.text}</p>
			<div class="modal-actions">
				<button class="btn-plain" onclick={() => (pending = null)}>Annuler</button>
				<!-- svelte-ignore a11y_autofocus -->
				<button class="btn-confirm" class:danger={pending.danger} onclick={confirmPending} autofocus>{pending.confirm}</button>
			</div>
		</div>
	</div>
{/if}

<div class="toasts" aria-live="polite">
	{#each toasts as t (t.id)}
		<div class="toast {t.ok ? 'ok' : 'crit'}"><span>{t.ok ? '✓' : '✕'}</span>{t.text}</div>
	{/each}
</div>

<style>
	.shell {
		display: grid;
		grid-template-columns: 236px minmax(0, 1fr);
		min-height: 100vh;
	}
	.sidebar {
		position: sticky;
		top: 0;
		display: flex;
		flex-direction: column;
		gap: 18px;
		height: 100vh;
		padding: 20px 14px;
		background: color-mix(in srgb, var(--surface) 70%, transparent);
		border-right: 1px solid var(--border);
		backdrop-filter: blur(12px);
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 6px;
	}
	.brand strong {
		display: block;
		font-size: 17px;
		letter-spacing: -0.02em;
	}
	.brand span {
		font-size: 12px;
		color: var(--text-faint);
	}
	nav {
		display: grid;
		gap: 2px;
	}
	nav a {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border-radius: 10px;
		color: var(--text-muted);
		font-size: 13.5px;
		font-weight: 500;
		text-decoration: none;
	}
	nav a:hover {
		background: var(--hover);
		color: var(--text);
	}
	nav a.active {
		background: color-mix(in srgb, var(--c1) 14%, transparent);
		color: var(--text);
		font-weight: 600;
	}
	nav svg {
		flex: none;
		width: 18px;
		height: 18px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	nav a.active svg {
		stroke: var(--c1);
	}
	nav a span:not(.badge) {
		flex: 1;
	}
	.badge {
		min-width: 20px;
		padding: 0 6px;
		border-radius: 999px;
		font-size: 11px;
		font-weight: 700;
		line-height: 18px;
		text-align: center;
		color: var(--bg);
		background: var(--tone);
	}
	.badge.warn {
		--tone: var(--warn);
		color: #fff;
	}
	.badge.crit {
		--tone: var(--crit);
		color: #fff;
	}
	.side-foot {
		display: grid;
		gap: 6px;
		margin-top: auto;
		padding: 12px;
		border: 1px solid var(--border-faint);
		border-radius: 12px;
		background: var(--surface-sunken);
		font-size: 11.5px;
		color: var(--text-faint);
	}
	.health {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		font-weight: 600;
		color: var(--text);
	}
	.health.ok,
	.status.ok {
		--tone: var(--ok);
	}
	.health.warn,
	.status.warn {
		--tone: var(--warn);
	}
	.health.crit,
	.status.crit {
		--tone: var(--crit);
	}
	.health.muted,
	.status.muted {
		--tone: var(--text-faint);
	}
	.dot {
		flex: none;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--tone);
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--tone) 22%, transparent);
	}
	main {
		display: grid;
		align-content: start;
		gap: 18px;
		min-width: 0;
		max-width: 1480px;
		padding: 22px 28px 40px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
	}
	h1 {
		margin: 0;
		font-size: 24px;
		letter-spacing: -0.02em;
	}
	.top p {
		margin: 2px 0 0;
		color: var(--text-faint);
		font-size: 13px;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.status {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 34px;
		padding: 0 14px;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--tone) 45%, var(--border));
		background: color-mix(in srgb, var(--tone) 10%, var(--surface));
		color: var(--text);
		font-weight: 600;
		font-size: 13px;
		cursor: pointer;
	}
	.refresh {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-muted);
		cursor: pointer;
	}
	.refresh:hover {
		color: var(--text);
	}
	.refresh.spinning svg {
		animation: spin 0.9s linear infinite;
	}
	.updated {
		min-width: 80px;
		font-size: 12px;
		color: var(--text-faint);
		font-variant-numeric: tabular-nums;
	}
	.alerts,
	.attention {
		margin: 0;
		list-style: none;
		display: grid;
		gap: 6px;
	}
	.alerts {
		padding: 12px 16px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 14px;
	}
	.attention {
		padding: 0;
	}
	.alerts li,
	.attention li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 13px;
	}
	.alerts .warn,
	.attention .warn {
		--tone: var(--warn);
	}
	.alerts .crit,
	.attention .crit {
		--tone: var(--crit);
	}
	.alert-link {
		padding: 0;
		border: none;
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.alert-link:hover {
		text-decoration: underline;
	}
	.banner {
		padding: 10px 14px;
		border-radius: 12px;
		font-size: 13px;
	}
	.banner.crit {
		color: var(--crit);
		background: color-mix(in srgb, var(--crit) 10%, transparent);
	}
	.banner.warn {
		color: var(--warn);
		background: color-mix(in srgb, var(--warn) 10%, transparent);
	}
	.banner ul {
		margin: 6px 0 0;
		color: var(--text-muted);
		font-family: var(--mono);
		font-size: 12px;
	}
	.kpis {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: 12px;
	}
	.kpi {
		display: grid;
		align-content: start;
		gap: 2px;
		padding: 14px 16px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 14px;
	}
	.kpi-label {
		font-size: 12px;
		color: var(--text-muted);
	}
	.kpi strong {
		font-size: 26px;
		font-weight: 700;
		letter-spacing: -0.02em;
		font-variant-numeric: tabular-nums;
	}
	.kpi strong small {
		font-size: 15px;
		font-weight: 500;
		color: var(--text-faint);
	}
	.kpi-sub {
		font-size: 12px;
		color: var(--text-faint);
	}
	.warn,
	strong.warn {
		color: var(--warn);
	}
	.crit,
	strong.crit {
		color: var(--crit);
	}
	.faint,
	.t-muted {
		color: var(--text-faint);
	}
	.t-warn {
		color: var(--warn);
	}
	.t-crit {
		color: var(--crit);
	}
	.t-ok {
		color: var(--text);
	}
	.ghost {
		padding: 6px 10px;
		border: 1px solid var(--border);
		border-radius: 9px;
		background: none;
		color: var(--text-muted);
		font-size: 12.5px;
		cursor: pointer;
	}
	.ghost:hover {
		color: var(--text);
	}
	.clickable {
		cursor: pointer;
	}
	.slo-cell {
		padding: 2px 6px;
		border: none;
		border-radius: 6px;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}
	.slo-cell:hover {
		background: var(--hover);
	}
	.empty-state {
		margin: 0;
		padding: 24px 0;
		text-align: center;
		color: var(--text-faint);
	}
	.svc-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 470px), 1fr));
		align-items: start;
		gap: 16px;
	}
	.svc-summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.sum {
		display: inline-flex;
		align-items: baseline;
		gap: 6px;
		padding: 8px 14px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-left: 3px solid var(--tone);
		border-radius: 12px;
		font-size: 13px;
		color: var(--text-muted);
	}
	.sum strong {
		font-size: 18px;
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.sum.ok {
		--tone: var(--ok);
	}
	.sum.warn {
		--tone: var(--warn);
	}
	.sum.crit {
		--tone: var(--crit);
	}
	.sum.muted {
		--tone: var(--text-faint);
	}
	.sum.zero {
		opacity: 0.55;
	}
	.sum-note {
		margin-left: auto;
	}
	.group-title {
		margin: 4px 0 -4px;
		font-size: 15px;
		font-weight: 600;
	}
	.feed {
		display: grid;
		gap: 2px;
		max-height: 420px;
		margin: 0;
		padding: 0;
		overflow-y: auto;
		list-style: none;
	}
	.feed li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: start;
		gap: 10px;
		padding: 8px 4px;
		border-bottom: 1px solid var(--border-faint);
		font-size: 12.5px;
	}
	.feed li > div {
		display: grid;
		min-width: 0;
	}
	.feed li > div span {
		overflow-wrap: anywhere;
	}
	.feed time {
		white-space: nowrap;
		font-size: 11.5px;
	}
	.nodes {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
		gap: 16px;
	}
	.card header {
		display: flex;
		justify-content: space-between;
		align-items: start;
		gap: 10px;
		margin-bottom: 14px;
	}
	.meters {
		display: grid;
		gap: 12px;
		margin-bottom: 14px;
	}
	dl {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px 16px;
		margin: 0 0 12px;
	}
	dt {
		font-size: 12px;
		color: var(--text-faint);
	}
	dd {
		margin: 0;
		font-size: 16px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	dd small {
		font-size: 12px;
		font-weight: 400;
		color: var(--text-faint);
	}
	dl.compact dd {
		font-size: 14px;
	}
	.mono-dd {
		font-family: var(--mono);
		font-size: 12px !important;
		font-weight: 500;
	}
	.big-dl dd {
		font-size: 22px;
	}
	.versions {
		margin: 10px 0 0;
		color: var(--text-faint);
		font-size: 11px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.table-head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
		margin-bottom: 12px;
	}
	.table-head h2 {
		margin: 0;
	}
	.table-tools {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.table-tools select,
	.table-tools input {
		height: 32px;
		padding: 0 10px;
		background: var(--surface-sunken);
		border: 1px solid var(--border);
		border-radius: 8px;
		color: var(--text);
		font: inherit;
		font-size: 13px;
	}
	.method {
		display: inline-block;
		min-width: 46px;
		padding: 1px 6px;
		border-radius: 6px;
		background: var(--surface-sunken);
		border: 1px solid var(--border-faint);
		font-family: var(--mono);
		font-size: 11px;
		font-weight: 700;
		text-align: center;
		color: var(--text-muted);
	}
	.share {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 160px;
	}
	.share .bar {
		flex: 1;
	}
	.loading {
		padding: 80px 0;
		text-align: center;
		color: var(--text-faint);
	}
	footer {
		text-align: center;
		font-size: 12px;
		color: var(--text-faint);
	}
	.modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 50;
		display: grid;
		place-items: center;
		padding: 20px;
		background: rgb(5 8 18 / 0.55);
		backdrop-filter: blur(3px);
	}
	.modal {
		width: min(460px, 100%);
		padding: 22px;
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: 16px;
		box-shadow: var(--shadow);
	}
	.modal h2 {
		margin: 0 0 8px;
		font-size: 17px;
	}
	.modal p {
		margin: 0 0 18px;
		color: var(--text-muted);
		font-size: 13.5px;
	}
	.modal-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
	.btn-plain,
	.btn-confirm {
		height: 34px;
		padding: 0 14px;
		border-radius: 9px;
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}
	.btn-plain {
		border: 1px solid var(--border);
		background: none;
		color: var(--text);
	}
	.btn-confirm {
		border: none;
		background: var(--c1);
		color: #fff;
	}
	.btn-confirm.danger {
		background: var(--crit);
	}
	.toasts {
		position: fixed;
		right: 20px;
		bottom: 20px;
		z-index: 60;
		display: grid;
		gap: 8px;
		width: min(380px, calc(100vw - 40px));
	}
	.toast {
		display: flex;
		gap: 10px;
		padding: 11px 14px;
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-left: 3px solid var(--tone);
		border-radius: 12px;
		box-shadow: var(--shadow);
		font-size: 13px;
		animation: slide 0.2s ease-out;
	}
	.toast.ok {
		--tone: var(--ok);
	}
	.toast.crit {
		--tone: var(--crit);
	}
	.toast span {
		color: var(--tone);
		font-weight: 700;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes slide {
		from {
			transform: translateY(8px);
			opacity: 0;
		}
	}
	@media (max-width: 900px) {
		.shell {
			grid-template-columns: 1fr;
		}
		.sidebar {
			position: sticky;
			z-index: 10;
			height: auto;
			flex-direction: row;
			align-items: center;
			padding: 10px 12px;
			border-right: none;
			border-bottom: 1px solid var(--border);
			overflow-x: auto;
		}
		.brand div,
		.side-foot {
			display: none;
		}
		nav {
			display: flex;
		}
		nav a span:not(.badge) {
			white-space: nowrap;
		}
		main {
			padding: 16px;
		}
	}
</style>
