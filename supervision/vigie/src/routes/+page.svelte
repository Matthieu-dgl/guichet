<script lang="ts">
	import { onMount } from 'svelte';
	import Chart from '#lib/components/Chart.svelte';
	import LogStream from '#lib/components/LogStream.svelte';
	import Meter from '#lib/components/Meter.svelte';
	import SloPanel from '#lib/components/SloPanel.svelte';
	import Sparkline from '#lib/components/Sparkline.svelte';
	import * as f from '#lib/format.ts';
	import type { Endpoint, Overview, PodStatus, RangeKey, SloReport } from '#lib/types.ts';

	const RANGES: RangeKey[] = ['15m', '1h', '6h', '24h'];
	const REFRESH_MS = 15_000;
	const SLO_REFRESH_MS = 60_000;

	const SECTIONS = [
		['synthese', 'Synthèse'],
		['slo', 'SLO & SLA'],
		['services', 'Services'],
		['endpoints', 'Endpoints'],
		['noeuds', 'Nœuds'],
		['capacite', 'Capacité'],
		['workloads', 'Workloads'],
		['pods', 'Pods'],
		['logs', 'Logs'],
		['collecte', 'Collecte']
	] as const;

	const STATUS_COLORS: Record<string, string> = {
		'1xx': 'var(--c6)',
		'2xx': 'var(--ok)',
		'3xx': 'var(--c1)',
		'4xx': 'var(--warn)',
		'5xx': 'var(--crit)'
	};

	let range = $state<RangeKey>('1h');
	let data = $state<Overview | null>(null);
	let slo = $state<SloReport | null>(null);
	let failure = $state('');
	let sloFailure = $state('');
	let loading = $state(false);
	let now = $state(Date.now());

	async function refresh() {
		loading = true;
		try {
			const res = await fetch(`/api/overview?range=${range}`);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			data = await res.json();
			failure = '';
		} catch (err) {
			failure = err instanceof Error ? err.message : String(err);
		} finally {
			loading = false;
		}
	}

	async function refreshSlo() {
		try {
			const res = await fetch('/api/slo');
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			slo = await res.json();
			sloFailure = '';
		} catch (err) {
			sloFailure = err instanceof Error ? err.message : String(err);
		}
	}

	$effect(() => {
		void range;
		refresh();
	});

	onMount(() => {
		refreshSlo();
		const poll = setInterval(() => !document.hidden && refresh(), REFRESH_MS);
		const pollSlo = setInterval(() => !document.hidden && refreshSlo(), SLO_REFRESH_MS);
		const tick = setInterval(() => (now = Date.now()), 1000);
		return () => {
			clearInterval(poll);
			clearInterval(pollSlo);
			clearInterval(tick);
		};
	});

	// --- Points d'attention calculés à partir des données ---
	interface Alert {
		level: 'warn' | 'crit';
		text: string;
		section: string;
	}
	const alerts = $derived.by(() => {
		if (!data) return [] as Alert[];
		const list: Alert[] = [];
		const add = (level: Alert['level'], section: string, text: string) => list.push({ level, text, section });

		for (const s of slo?.slos ?? []) {
			const name = `${s.scope === 'plateforme' ? 'Plateforme' : s.scope} · ${s.title.toLowerCase()}`;
			if (s.state === 'sla') add('crit', 'slo', `SLA violé : ${name} à ${f.sli(s.sli)} (SLA ${f.sli(s.sla)})`);
			else if (s.state === 'slo') add('warn', 'slo', `SLO manqué : ${name} à ${f.sli(s.sli)} (objectif ${f.sli(s.objective)})`);
			if (s.alert === 'page') add('crit', 'slo', `Budget d'erreur consommé très vite : ${name}`);
			else if (s.alert === 'ticket') add('warn', 'slo', `Budget d'erreur consommé trop vite : ${name}`);
			else if (s.state === 'risk') add('warn', 'slo', `Budget d'erreur presque épuisé : ${name} (${f.percent(s.budgetRemaining)} restant)`);
		}
		for (const n of data.nodes) {
			if (!n.ready) add('crit', 'noeuds', `Nœud ${n.name} non prêt`);
			if ((n.cpu ?? 0) >= 85) add('warn', 'noeuds', `CPU de ${n.name} à ${f.percent(n.cpu)}`);
			if ((n.memory ?? 0) >= 90) add('warn', 'noeuds', `Mémoire de ${n.name} à ${f.percent(n.memory)}`);
			if ((n.disk ?? 0) >= 85) add('warn', 'noeuds', `Disque de ${n.name} à ${f.percent(n.disk)}`);
			if (n.diskFullIn !== null && n.diskFullIn < 7 * 86400)
				add(n.diskFullIn < 86400 ? 'crit' : 'warn', 'noeuds', `Disque de ${n.name} plein dans ${f.duration(n.diskFullIn)} au rythme actuel`);
			if ((n.memRequests ?? 0) >= 95) add('warn', 'noeuds', `Mémoire de ${n.name} réservée à ${f.percent(n.memRequests)} : plus de place pour planifier`);
		}
		for (const p of data.pods) {
			const id = `${p.namespace}/${p.name}`;
			if (p.waiting && /BackOff|Err|Invalid/.test(p.reason) && p.phase !== 'Succeeded')
				add('crit', 'pods', `Pod ${id} : ${p.reason}`);
			else if (p.phase === 'Pending' || p.phase === 'Failed' || (p.phase === 'Running' && !p.ready))
				add('warn', 'pods', `Pod ${id} : ${p.phase === 'Running' ? 'non prêt' : p.phase}`);
			if (!p.waiting && p.reason === 'OOMKilled') add('warn', 'pods', `Pod ${id} : dernier arrêt OOMKilled (mémoire)`);
			if (p.memory !== null && p.memoryLimit && p.memory / p.memoryLimit >= 0.9)
				add('warn', 'pods', `Pod ${id} à ${f.percent((100 * p.memory) / p.memoryLimit)} de sa limite mémoire`);
		}
		for (const w of data.workloads) {
			if (w.ready < w.desired)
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
			add('warn', 'pods', `${data.kpis.restarts1h} redémarrage(s) de conteneur sur la dernière heure`);
		return list.sort((a, b) => (a.level === b.level ? 0 : a.level === 'crit' ? -1 : 1));
	});
	const health = $derived(
		!data ? 'muted' : alerts.some((a) => a.level === 'crit') ? 'crit' : alerts.length ? 'warn' : 'ok'
	);
	let showAlerts = $state(false);

	const sloMet = $derived(slo ? slo.slos.filter((s) => s.state === 'ok' || s.state === 'risk').length : null);
	const sloMeasured = $derived(slo ? slo.slos.filter((s) => s.state !== 'nodata').length : null);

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
	const pct = (part: number | null, whole: number | null) =>
		part !== null && whole ? (100 * part) / whole : null;
</script>

<svelte:head>
	<title>{health === 'crit' ? '🔴' : health === 'warn' ? '🟠' : '🟢'} Vigie · supervision Guichet</title>
</svelte:head>

<div class="page">
	<header class="top">
		<div class="brand">
			<svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
				<rect width="32" height="32" rx="9" fill="var(--surface-raised)" stroke="var(--border)" />
				<path d="M5 18h5l3-8 4 13 3-7h7" fill="none" stroke="var(--c1)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
			<div>
				<h1>Vigie</h1>
				<p>
					Supervision du cluster Guichet · Prometheus &amp; Loki
					{#if data?.kpis.k8sVersion}· Kubernetes {data.kpis.k8sVersion}{/if}
				</p>
			</div>
		</div>

		<div class="controls">
			<button class="status {health}" onclick={() => (showAlerts = !showAlerts)} aria-expanded={showAlerts}>
				<span class="dot"></span>
				{#if !data}
					Chargement…
				{:else if alerts.length === 0}
					Tout est nominal
				{:else}
					{alerts.length} point{alerts.length > 1 ? 's' : ''} d'attention
				{/if}
			</button>
			<div class="segmented" role="group" aria-label="Période">
				{#each RANGES as r}
					<button class:active={range === r} onclick={() => (range = r)}>{r}</button>
				{/each}
			</div>
			<button class="refresh" onclick={() => (refresh(), refreshSlo())} title="Rafraîchir maintenant" class:spinning={loading} aria-label="Rafraîchir">
				<svg viewBox="0 0 24 24" width="16" height="16"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
			</button>
			<span class="updated">{ago === null ? '' : ago < 2 ? 'à l’instant' : `il y a ${ago} s`}</span>
		</div>
	</header>

	<nav class="sections" aria-label="Sections">
		{#each SECTIONS as [id, label]}
			{@const n = alerts.filter((a) => a.section === id)}
			<a href="#{id}">
				{label}
				{#if n.length}<span class="badge {n.some((a) => a.level === 'crit') ? 'crit' : 'warn'}">{n.length}</span>{/if}
			</a>
		{/each}
	</nav>

	{#if showAlerts && alerts.length}
		<ul class="alerts">
			{#each alerts as a}
				<li class={a.level}><span class="dot"></span><a href="#{a.section}">{a.text}</a></li>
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

	{#if data}
		{@const k = data.kpis}
		<section id="synthese" class="kpis">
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
				<span class="kpi-label">Redémarrages</span>
				<strong class:warn={k.restarts1h > 0}>{k.restarts1h}</strong>
				<span class="kpi-sub">sur la dernière heure</span>
			</article>
			<article class="kpi">
				<span class="kpi-label">SLO tenus</span>
				<strong class:warn={sloMet !== null && sloMeasured !== null && sloMet < sloMeasured}>
					{sloMet ?? f.dash}<small>/{sloMeasured ?? f.dash}</small>
				</strong>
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
				<span class="kpi-label">Réseau</span>
				<strong class="small">↓ {f.bytesRate(k.netRx)}</strong>
				<span class="kpi-sub">↑ {f.bytesRate(k.netTx)}</span>
			</article>
			<article class="kpi">
				<span class="kpi-label">Cibles Prometheus</span>
				<strong class:warn={k.targetsUp < k.targetsTotal}>{k.targetsUp}<small>/{k.targetsTotal}</small></strong>
				<span class="kpi-sub">collectées avec succès</span>
			</article>
			<article class="kpi">
				<span class="kpi-label">Logs</span>
				<strong>{f.number(k.logsPerMinute, 0)}<small> /min</small></strong>
				<span class="kpi-sub">
					<span class:crit={(k.errorsPerMinute ?? 0) > 1}>{f.number(k.errorsPerMinute, 1)} erreurs</span> ·
					<span class:warn={(k.warningsPerMinute ?? 0) > 1}>{f.number(k.warningsPerMinute, 1)} warn</span> /min
				</span>
			</article>
		</section>

		<section id="slo" class="stack">
			<h2 class="section-title big">SLO &amp; SLA</h2>
			<SloPanel report={slo} failure={sloFailure} />
		</section>

		<section id="services" class="stack">
			<h2 class="section-title big">Services Guichet</h2>
			<div class="services">
				{#each data.services as s (s.name)}
					{@const total = s.statuses.reduce((a, x) => a + x.rps, 0)}
					<article class="card service">
						<header>
							<div>
								<h3>{s.name} <span class="muted">×{s.instances}</span></h3>
								{#if s.image}<span class="mono faint">{f.image(s.image)}</span>{/if}
							</div>
							<span class="pill {s.up ? 'ok' : 'crit'}">{s.up ? '✓ UP' : '✕ DOWN'}</span>
						</header>
						{#if total > 0}
							<div class="status-bar" aria-label="Répartition des statuts HTTP">
								{#each s.statuses as x}
									<span style:width="{(100 * x.rps) / total}%" style:background={STATUS_COLORS[x.status] ?? 'var(--text-faint)'} title="{x.status} : {f.rate(x.rps)}"></span>
								{/each}
							</div>
							<div class="status-legend">
								{#each s.statuses as x}
									<span><i style:background={STATUS_COLORS[x.status] ?? 'var(--text-faint)'}></i>{x.status} {f.percent((100 * x.rps) / total, 1)}</span>
								{/each}
							</div>
						{/if}
						<dl>
							<div><dt>Requêtes</dt><dd>{f.rate(s.rps)}</dd></div>
							<div><dt>Latence moy.</dt><dd>{f.ms(s.latencyMs)}</dd></div>
							<div><dt>Erreurs 5xx</dt><dd class={f.tone(s.errorRate, 1, 5)}>{f.percent(s.errorRate, 1)}</dd></div>
							<div>
								<dt>{s.p95Ms !== null ? 'p95' : 'Latence max'}</dt>
								<dd>{f.ms(s.p95Ms ?? s.latencyMaxMs)}</dd>
							</div>
							<div><dt>Erreurs 4xx</dt><dd class={f.tone(s.clientErrorRate, 10, 25)}>{f.percent(s.clientErrorRate, 1)}</dd></div>
							<div><dt>CPU processus</dt><dd class={f.tone(s.cpuPercent, 70, 90)}>{f.percent(s.cpuPercent, 1)}</dd></div>
							<div>
								<dt>Heap JVM</dt>
								<dd class={f.tone(pct(s.heapUsed, s.heapMax), 80, 90)}>{f.bytes(s.heapUsed)}{#if s.heapMax}<small>&nbsp;/ {f.bytes(s.heapMax)}</small>{/if}</dd>
							</div>
							<div><dt>Threads · GC</dt><dd>{f.number(s.threads, 0)}<small>&nbsp;· {f.percent(s.gcPercent, 2)}</small></dd></div>
							<div>
								<dt>Connexions BDD</dt>
								<dd class:warn={(s.dbPending ?? 0) > 0}>
									{f.number(s.dbActive, 0)}{#if s.dbMax}<small>&nbsp;/ {f.number(s.dbMax, 0)}</small>{/if}
									{#if s.dbPending}<small class="warn">&nbsp;({s.dbPending} en attente)</small>{/if}
								</dd>
							</div>
							<div>
								<dt>Logs 1 h (ERROR · WARN)</dt>
								<dd>
									<span class:crit={(s.logErrors1h ?? 0) > 0}>{f.number(s.logErrors1h, 0)}</span>
									<small>&nbsp;· {f.number(s.logWarns1h, 0)}</small>
								</dd>
							</div>
							<div><dt>Démarré depuis</dt><dd>{f.duration(s.uptime)}</dd></div>
						</dl>
						<Sparkline points={s.rpsHistory} color="var(--c2)" />
					</article>
				{:else}
					<p class="muted">Aucun service n'expose de métriques (annotation prometheus.io/scrape).</p>
				{/each}
			</div>

			<div class="grid-2">
				<article class="card">
					<h2>Trafic HTTP par service <span class="muted">(requêtes/s, hors Actuator)</span></h2>
					<Chart series={data.charts.requestsByService} format={(v) => f.rate(v)} />
				</article>
				<article class="card">
					<h2>Codes de réponse HTTP <span class="muted">(requêtes/s, empilées)</span></h2>
					<Chart series={data.charts.statusCodes} stacked colors={STATUS_COLORS} format={(v) => f.rate(v)} />
				</article>
				<article class="card">
					<h2>Latence moyenne par service</h2>
					<Chart series={data.charts.latencyByService} format={(v) => f.ms(v)} empty="Aucune requête sur la période" />
				</article>
				<article class="card">
					<h2>Taux d'erreurs 5xx par service <span class="muted">(%)</span></h2>
					<Chart
						series={data.charts.errorRateByService}
						format={(v) => f.percent(v, 1)}
						thresholds={[{ value: 5, label: 'seuil d’alerte 5 %', tone: 'warn' }]}
						empty="Aucune requête sur la période"
					/>
				</article>
			</div>
		</section>

		<section id="endpoints" class="card">
			<div class="table-head">
				<h2>Endpoints HTTP <span class="muted">(sur {range}, {endpoints.length} routes)</span></h2>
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
								<td class="num">{f.rate(e.rps, '')}</td>
								<td class="num {f.tone(e.avgMs, 300, 1000) === 'ok' ? '' : f.tone(e.avgMs, 300, 1000)}">{f.ms(e.avgMs)}</td>
								<td class="num faint">{f.ms(e.maxMs)}</td>
								<td class="num {(e.errorRate ?? 0) > 0 ? f.tone(e.errorRate, 0.01, 5) : 'faint'}">{f.percent(e.errorRate, 1)}</td>
							</tr>
						{:else}
							<tr><td colspan="7" class="muted">Aucune requête sur la période.</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section id="noeuds" class="stack">
			<h2 class="section-title big">Nœuds</h2>
			<div class="nodes">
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
			</div>

			<div class="grid-3">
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
			</div>
		</section>

		<section id="capacite" class="stack">
			<h2 class="section-title big">Capacité par namespace</h2>
			<div class="card">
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
			</div>
			<div class="grid-2">
				<article class="card">
					<h2>Mémoire par namespace <span class="muted">(empilée)</span></h2>
					<Chart series={data.charts.memoryByNamespace} stacked format={f.bytes} />
				</article>
				<article class="card">
					<h2>CPU par namespace <span class="muted">(cœurs, empilés)</span></h2>
					<Chart series={data.charts.cpuByNamespace} stacked format={f.cores} />
				</article>
			</div>
		</section>

		<section id="workloads" class="card">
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
							{@const tone = w.ready >= w.desired ? 'ok' : w.ready === 0 && w.desired > 0 ? 'crit' : 'warn'}
							<tr>
								<td class="faint">{w.kind}</td>
								<td><span class="ns">{w.namespace}/</span>{w.name}</td>
								<td>
									<span class="pill {tone}">{tone === 'ok' ? '✓' : tone === 'crit' ? '✕' : '!'} {w.ready}/{w.desired}</span>
								</td>
								<td class="num" class:warn={w.updated !== null && w.updated < w.desired}>{w.updated ?? f.dash}</td>
								<td class="mono faint">{w.images.map(f.image).join(', ') || f.dash}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section id="pods" class="card">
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

		<section id="logs" class="stack">
			<div class="grid-2">
				<article class="card">
					<h2>Volume de logs par namespace <span class="muted">(lignes/min)</span></h2>
					<Chart series={data.charts.logsByNamespace} stacked format={(v) => f.number(v, 0)} />
				</article>
				<article class="card">
					<h2>Lignes d'erreur par application <span class="muted">(lignes/min)</span></h2>
					<Chart series={data.charts.errorsByApp} format={(v) => f.number(v, 1)} empty="Aucune erreur sur la période 🎉" />
				</article>
			</div>
			<article class="card">
				<h2>Logs en direct</h2>
				<LogStream />
			</article>
		</section>

		<section id="collecte" class="grid-2">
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
				<p class="muted">
					Les SLO sont calculés sur la rétention complète : au-delà de 7 jours, les données n'existent plus.
				</p>
			</article>
		</section>
	{:else if !failure}
		<div class="loading">Chargement des données du cluster…</div>
	{/if}

	<footer>
		Rafraîchissement automatique toutes les 15 s (SLO : toutes les minutes) · données Prometheus et Loki du namespace supervision
	</footer>
</div>

<style>
	.page {
		max-width: 1440px;
		margin: 0 auto;
		padding: 24px 24px 40px;
		display: grid;
		gap: 20px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	h1 {
		margin: 0;
		font-size: 22px;
		letter-spacing: -0.02em;
	}
	.brand p {
		margin: 0;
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
	.status.ok {
		--tone: var(--ok);
	}
	.status.warn {
		--tone: var(--warn);
	}
	.status.crit {
		--tone: var(--crit);
	}
	.status.muted {
		--tone: var(--text-faint);
	}
	.status .dot,
	.alerts .dot {
		flex: none;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--tone);
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--tone) 22%, transparent);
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
	.sections {
		position: sticky;
		top: 0;
		z-index: 5;
		display: flex;
		gap: 4px;
		overflow-x: auto;
		margin: 0 -8px;
		padding: 8px;
		background: color-mix(in srgb, var(--bg) 82%, transparent);
		backdrop-filter: blur(10px);
		border-bottom: 1px solid var(--border-faint);
	}
	.sections a {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 5px 10px;
		border-radius: 8px;
		color: var(--text-muted);
		font-size: 13px;
		text-decoration: none;
		white-space: nowrap;
	}
	.sections a:hover {
		background: var(--hover);
		color: var(--text);
	}
	.badge {
		min-width: 18px;
		padding: 0 5px;
		border-radius: 999px;
		font-size: 11px;
		font-weight: 700;
		text-align: center;
		color: var(--bg);
		background: var(--tone);
	}
	.badge.warn {
		--tone: var(--warn);
	}
	.badge.crit {
		--tone: var(--crit);
	}
	section[id] {
		scroll-margin-top: 60px;
	}
	.alerts {
		margin: 0;
		padding: 12px 16px;
		list-style: none;
		display: grid;
		gap: 6px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 14px;
	}
	.alerts li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 13px;
	}
	.alerts a {
		color: inherit;
		text-decoration: none;
	}
	.alerts a:hover {
		text-decoration: underline;
	}
	.alerts .warn {
		--tone: var(--warn);
	}
	.alerts .crit {
		--tone: var(--crit);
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
		grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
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
		font-size: 28px;
		font-weight: 700;
		letter-spacing: -0.02em;
		font-variant-numeric: tabular-nums;
	}
	.kpi strong.small {
		font-size: 20px;
		line-height: 1.6;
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
	.faint {
		color: var(--text-faint);
	}
	.stack {
		display: grid;
		gap: 16px;
	}
	.section-title.big {
		margin: 8px 0 0;
		font-size: 17px;
	}
	.nodes,
	.services {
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
	.status-bar {
		display: flex;
		gap: 2px;
		height: 8px;
		margin-bottom: 6px;
		border-radius: 999px;
		overflow: hidden;
		background: var(--track);
	}
	.status-bar span {
		min-width: 2px;
	}
	.status-legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		margin-bottom: 14px;
		font-size: 11px;
		color: var(--text-muted);
	}
	.status-legend span {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}
	.status-legend i {
		width: 8px;
		height: 8px;
		border-radius: 3px;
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
	dd.ok {
		color: var(--text);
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
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (max-width: 640px) {
		.page {
			padding: 16px 16px 32px;
		}
		.kpi strong {
			font-size: 24px;
		}
	}
</style>
