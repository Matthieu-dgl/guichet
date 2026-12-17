<script lang="ts">
	import { onMount } from 'svelte';
	import Chart from '#lib/components/Chart.svelte';
	import LogStream from '#lib/components/LogStream.svelte';
	import Meter from '#lib/components/Meter.svelte';
	import Sparkline from '#lib/components/Sparkline.svelte';
	import * as f from '#lib/format.ts';
	import type { Overview, PodStatus, RangeKey } from '#lib/types.ts';

	const RANGES: RangeKey[] = ['15m', '1h', '6h', '24h'];
	const REFRESH_MS = 15_000;

	let range = $state<RangeKey>('1h');
	let data = $state<Overview | null>(null);
	let failure = $state('');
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

	$effect(() => {
		void range;
		refresh();
	});

	onMount(() => {
		const poll = setInterval(() => !document.hidden && refresh(), REFRESH_MS);
		const tick = setInterval(() => (now = Date.now()), 1000);
		return () => {
			clearInterval(poll);
			clearInterval(tick);
		};
	});

	// --- Points d'attention calculés à partir des données ---
	interface Alert {
		level: 'warn' | 'crit';
		text: string;
	}
	const alerts = $derived.by(() => {
		if (!data) return [] as Alert[];
		const list: Alert[] = [];
		for (const n of data.nodes) {
			if (!n.ready) list.push({ level: 'crit', text: `Nœud ${n.name} non prêt` });
			if ((n.cpu ?? 0) >= 85) list.push({ level: 'warn', text: `CPU de ${n.name} à ${f.percent(n.cpu)}` });
			if ((n.memory ?? 0) >= 90) list.push({ level: 'warn', text: `Mémoire de ${n.name} à ${f.percent(n.memory)}` });
			if ((n.disk ?? 0) >= 85) list.push({ level: 'warn', text: `Disque de ${n.name} à ${f.percent(n.disk)}` });
		}
		for (const p of data.pods) {
			if (p.phase === 'Pending' || p.phase === 'Failed' || (p.phase === 'Running' && !p.ready))
				list.push({ level: 'warn', text: `Pod ${p.namespace}/${p.name} : ${p.phase === 'Running' ? 'non prêt' : p.phase}` });
		}
		for (const s of data.services) {
			if (!s.up) list.push({ level: 'crit', text: `Service ${s.name} injoignable` });
			else if ((s.errorRate ?? 0) >= 5)
				list.push({ level: 'warn', text: `Service ${s.name} : ${f.percent(s.errorRate, 1)} d'erreurs 5xx` });
		}
		const down = data.kpis.targetsTotal - data.kpis.targetsUp;
		if (down > 0) list.push({ level: 'warn', text: `${down} cible(s) Prometheus en échec` });
		if (data.kpis.restarts1h > 0)
			list.push({ level: 'warn', text: `${data.kpis.restarts1h} redémarrage(s) de conteneur sur la dernière heure` });
		return list.sort((a, b) => (a.level === b.level ? 0 : a.level === 'crit' ? -1 : 1));
	});
	const health = $derived(
		!data ? 'muted' : alerts.some((a) => a.level === 'crit') ? 'crit' : alerts.length ? 'warn' : 'ok'
	);
	let showAlerts = $state(false);

	// --- Tableau des pods ---
	let podNamespace = $state('');
	let podSearch = $state('');
	type SortKey = 'name' | 'restarts' | 'cpu' | 'memory';
	let sortKey = $state<SortKey>('name');
	let sortDesc = $state(false);

	const podNamespaces = $derived([...new Set((data?.pods ?? []).map((p) => p.namespace))].sort());
	const pods = $derived.by(() => {
		const q = podSearch.trim().toLowerCase();
		const rows = (data?.pods ?? []).filter(
			(p) => (!podNamespace || p.namespace === podNamespace) && (!q || p.name.toLowerCase().includes(q))
		);
		const value = (p: PodStatus) =>
			sortKey === 'name' ? `${p.namespace}/${p.name}` : (p[sortKey] ?? -1);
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

	const podTone = (p: PodStatus) =>
		p.phase === 'Succeeded' ? 'muted' : p.phase !== 'Running' ? 'crit' : p.ready ? 'ok' : 'warn';
	const ago = $derived(data ? Math.max(0, Math.round((now - data.generatedAt) / 1000)) : null);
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
				<p>Supervision du cluster Guichet · Prometheus &amp; Loki</p>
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
			<button class="refresh" onclick={refresh} title="Rafraîchir maintenant" class:spinning={loading} aria-label="Rafraîchir">
				<svg viewBox="0 0 24 24" width="16" height="16"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
			</button>
			<span class="updated">{ago === null ? '' : ago < 2 ? 'à l’instant' : `il y a ${ago} s`}</span>
		</div>
	</header>

	{#if showAlerts && alerts.length}
		<ul class="alerts">
			{#each alerts as a}
				<li class={a.level}><span class="dot"></span>{a.text}</li>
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
		<section class="kpis">
			<article class="kpi">
				<span class="kpi-label">Nœuds prêts</span>
				<strong class:crit={k.nodesReady < k.nodesTotal}>{k.nodesReady}<small>/{k.nodesTotal}</small></strong>
				<span class="kpi-sub">control-plane + workers</span>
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
				<span class="kpi-label">Cibles Prometheus</span>
				<strong class:warn={k.targetsUp < k.targetsTotal}>{k.targetsUp}<small>/{k.targetsTotal}</small></strong>
				<span class="kpi-sub">collectées avec succès</span>
			</article>
			<article class="kpi">
				<span class="kpi-label">Logs</span>
				<strong>{f.number(k.logsPerMinute, 0)}<small> /min</small></strong>
				<span class="kpi-sub">tous namespaces, 5 min</span>
			</article>
			<article class="kpi">
				<span class="kpi-label">Lignes d'erreur</span>
				<strong class:warn={(k.errorsPerMinute ?? 0) > 1}>{f.number(k.errorsPerMinute, 1)}<small> /min</small></strong>
				<span class="kpi-sub">error, exception, fatal</span>
			</article>
		</section>

		<section>
			<h2>Nœuds</h2>
			<div class="nodes">
				{#each data.nodes as n (n.name)}
					<article class="card node">
						<header>
							<div>
								<h3>{n.name}</h3>
								<span class="muted">{n.ip} · {f.bytes(n.memoryTotal)} · en service depuis {f.duration(n.uptime)}</span>
							</div>
							<span class="pill {n.ready ? 'ok' : 'crit'}">{n.ready ? 'Ready' : 'NotReady'}</span>
						</header>
						<div class="meters">
							<Meter label="CPU" value={n.cpu} warn={70} crit={85} detail="charge 1 min : {f.number(n.load1, 2)}" />
							<Meter label="Mémoire" value={n.memory} warn={80} crit={90} />
							<Meter label="Disque /" value={n.disk} warn={75} crit={85} />
						</div>
						<Sparkline points={n.cpuHistory} max={100} color="var(--c1)" />
					</article>
				{/each}
			</div>
		</section>

		<section class="grid-2">
			<article class="card">
				<h2>CPU par nœud</h2>
				<Chart series={data.charts.cpuByNode} max={100} format={(v) => f.percent(v)} />
			</article>
			<article class="card">
				<h2>Mémoire par namespace</h2>
				<Chart series={data.charts.memoryByNamespace} stacked format={f.bytes} />
			</article>
		</section>

		<section>
			<h2>Services Guichet</h2>
			<div class="services">
				{#each data.services as s (s.name)}
					<article class="card service">
						<header>
							<h3>{s.name}</h3>
							<span class="pill {s.up ? 'ok' : 'crit'}">{s.up ? 'UP' : 'DOWN'}</span>
						</header>
						<dl>
							<div><dt>Requêtes</dt><dd>{f.rate(s.rps)}</dd></div>
							<div><dt>Latence moy.</dt><dd>{f.ms(s.latencyMs)}</dd></div>
							<div>
								<dt>Erreurs 5xx</dt>
								<dd class={f.tone(s.errorRate, 1, 5)}>{f.percent(s.errorRate, 1)}</dd>
							</div>
							<div>
								<dt>Heap JVM</dt>
								<dd>{f.bytes(s.heapUsed)}{#if s.heapMax}<small>&nbsp;/ {f.bytes(s.heapMax)}</small>{/if}</dd>
							</div>
						</dl>
						<Sparkline points={s.rpsHistory} color="var(--c2)" />
					</article>
				{:else}
					<p class="muted">Aucun service n'expose de métriques (annotation prometheus.io/scrape).</p>
				{/each}
			</div>
		</section>

		<section class="card">
			<h2>Trafic HTTP par service <span class="muted">(requêtes/s, hors Actuator)</span></h2>
			<Chart series={data.charts.requestsByService} format={(v) => f.rate(v)} />
		</section>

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
							<th><button onclick={() => sortBy('name')}>Pod {sortKey === 'name' ? (sortDesc ? '↓' : '↑') : ''}</button></th>
							<th>État</th>
							<th>Nœud</th>
							<th class="num"><button onclick={() => sortBy('restarts')}>Redém. {sortKey === 'restarts' ? (sortDesc ? '↓' : '↑') : ''}</button></th>
							<th class="num"><button onclick={() => sortBy('cpu')}>CPU {sortKey === 'cpu' ? (sortDesc ? '↓' : '↑') : ''}</button></th>
							<th class="num"><button onclick={() => sortBy('memory')}>Mémoire {sortKey === 'memory' ? (sortDesc ? '↓' : '↑') : ''}</button></th>
						</tr>
					</thead>
					<tbody>
						{#each pods as p (`${p.namespace}/${p.name}`)}
							<tr>
								<td><span class="ns">{p.namespace}/</span>{p.name}</td>
								<td><span class="pill {podTone(p)}">{p.phase === 'Running' && !p.ready ? 'NotReady' : p.phase}</span></td>
								<td class="muted">{p.node}</td>
								<td class="num" class:warn={p.restarts > 0}>{p.restarts}</td>
								<td class="num">{f.cores(p.cpu)}</td>
								<td class="num">{f.bytes(p.memory)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{:else if !failure}
		<div class="loading">Chargement des données du cluster…</div>
	{/if}

	<footer>Rafraîchissement automatique toutes les 15 s · données Prometheus et Loki du namespace supervision</footer>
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
		border: 1px solid var(--border);
		background: var(--surface);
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
	.status {
		border-color: color-mix(in srgb, var(--tone) 45%, var(--border));
		background: color-mix(in srgb, var(--tone) 10%, var(--surface));
	}
	.status .dot,
	.alerts .dot {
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
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: 12px;
	}
	.kpi {
		display: grid;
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
	section > h2,
	.card h2 {
		margin: 0 0 12px;
		font-size: 15px;
		font-weight: 600;
	}
	h2 .muted {
		font-weight: 400;
		font-size: 12px;
	}
	.card {
		min-width: 0;
		padding: 16px 18px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 16px;
	}
	.grid-2 {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 520px), 1fr));
		gap: 16px;
	}
	.nodes,
	.services {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
		gap: 16px;
	}
	.card header {
		display: flex;
		justify-content: space-between;
		align-items: start;
		gap: 10px;
		margin-bottom: 14px;
	}
	h3 {
		margin: 0;
		font-size: 15px;
	}
	.muted {
		color: var(--text-faint);
		font-size: 12px;
	}
	.meters {
		display: grid;
		gap: 12px;
		margin-bottom: 12px;
	}
	.pill {
		flex: none;
		padding: 2px 9px;
		border-radius: 999px;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.02em;
		color: var(--tone);
		background: color-mix(in srgb, var(--tone) 14%, transparent);
	}
	.pill.ok {
		--tone: var(--ok);
	}
	.pill.warn {
		--tone: var(--warn);
	}
	.pill.crit {
		--tone: var(--crit);
	}
	.pill.muted {
		--tone: var(--text-faint);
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
		font-size: 17px;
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
	.table-wrap {
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
	}
	th {
		text-align: left;
		font-weight: 500;
		font-size: 12px;
		color: var(--text-faint);
		padding: 8px 10px;
		border-bottom: 1px solid var(--border);
		white-space: nowrap;
	}
	th button {
		padding: 0;
		background: none;
		border: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	th button:hover {
		color: var(--text);
	}
	td {
		padding: 7px 10px;
		border-bottom: 1px solid var(--border-faint);
		white-space: nowrap;
	}
	tbody tr:hover {
		background: var(--hover);
	}
	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.ns {
		color: var(--text-faint);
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
