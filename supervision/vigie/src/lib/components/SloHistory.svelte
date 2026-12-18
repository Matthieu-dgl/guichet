<script lang="ts">
	import Chart from '#lib/components/Chart.svelte';
	import * as f from '#lib/format.ts';
	import type { HistoryGranularity, SloHistory as History, SloHistorySeries } from '#lib/types.ts';

	const GRANULARITIES: { id: HistoryGranularity; label: string; span: string }[] = [
		{ id: 'day', label: 'Jours', span: '30 derniers jours' },
		{ id: 'week', label: 'Semaines', span: '12 dernières semaines' },
		{ id: 'month', label: 'Mois', span: '6 derniers mois' }
	];

	let granularity: HistoryGranularity = $state('day');
	let history = $state<History | null>(null);
	let failure = $state('');
	let selectedId = $state('');

	$effect(() => {
		const g = granularity;
		const controller = new AbortController();
		fetch(`/api/slo/history?granularity=${g}`, { signal: controller.signal })
			.then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
			.then((data: History) => {
				history = data;
				failure = '';
			})
			.catch((e: Error) => {
				if (e.name !== 'AbortError') failure = e.message;
			});
		return () => controller.abort();
	});

	type Status = 'ok' | 'slo' | 'sla' | 'none';
	const status = (s: SloHistorySeries, sli: number | null): Status =>
		sli === null ? 'none' : sli >= s.objective ? 'ok' : sli >= s.sla ? 'slo' : 'sla';
	const STATUS: Record<Status, { label: string; icon: string }> = {
		ok: { label: 'SLO tenu', icon: '✓' },
		slo: { label: 'SLO manqué', icon: '!' },
		sla: { label: 'SLA violé', icon: '✕' },
		none: { label: 'Pas de données', icon: '–' }
	};

	const slos = $derived(history?.slos ?? []);
	const periods = $derived(history?.periods ?? []);
	const cells = $derived(slos.flatMap((s) => s.values.map((v) => status(s, v.sli))));
	const counts = $derived({
		ok: cells.filter((c) => c === 'ok').length,
		slo: cells.filter((c) => c === 'slo').length,
		sla: cells.filter((c) => c === 'sla').length,
		all: cells.filter((c) => c !== 'none').length
	});
	const worst = $derived.by(() => {
		let best: { s: SloHistorySeries; i: number; margin: number } | null = null;
		for (const s of slos)
			s.values.forEach((v, i) => {
				if (v.sli === null) return;
				// Écart à l'objectif rapporté au budget d'erreur : compare des SLO d'exigences différentes
				const margin = (v.sli - s.objective) / (100 - s.objective);
				if (!best || margin < best.margin) best = { s, i, margin };
			});
		return best as { s: SloHistorySeries; i: number; margin: number } | null;
	});

	// SLO détaillé : choisi par clic, sinon celui qui a le plus de périodes ratées
	const selected = $derived.by(() => {
		const chosen = slos.find((s) => s.id === selectedId);
		if (chosen) return chosen;
		const misses = (s: SloHistorySeries) => s.values.filter((v) => status(s, v.sli) !== 'ok').length;
		return [...slos].sort((a, b) => misses(b) - misses(a))[0];
	});
	const points = $derived(
		selected
			? selected.values.flatMap((v, i) => (v.sli === null ? [] : [[periods[i].start / 1000, v.sli] as [number, number]]))
			: []
	);
	const chartMin = $derived.by(() => {
		if (!selected) return 0;
		const lowest = Math.min(...points.map((p) => p[1]), selected.sla - (100 - selected.sla) / 2);
		return Math.max(0, Math.floor(lowest * 10) / 10);
	});
	const labelOf = $derived(new Map(periods.map((p) => [p.start / 1000, p.label])));

	const incidents = $derived(
		slos
			.flatMap((s) => s.incidents.map((i) => ({ ...i, slo: s })))
			.sort((a, b) => b.day - a.day)
	);

	const scopeLabel = (scope: string) => (scope === 'plateforme' ? 'Plateforme' : scope);
	const isMinutes = (s: SloHistorySeries) => s.unit.startsWith('minutes');
	const badLabel = (s: SloHistorySeries, bad: number) =>
		isMinutes(s)
			? bad === 0
				? 'aucun arrêt'
				: `${f.duration(bad * 60)} d'arrêt${s.unit === 'minutes-nœud' ? ' (cumul nœuds)' : ''}`
			: bad === 0
				? 'aucun échec'
				: `${f.compact(bad)} requêtes ratées`;
	const cellTitle = (s: SloHistorySeries, i: number) => {
		const v = s.values[i];
		const st = STATUS[status(s, v.sli)];
		return `${scopeLabel(s.scope)} · ${s.title} — ${periods[i].label}\nSLI ${f.sli(v.sli)} (SLO ${f.sli(s.objective)}, SLA ${f.sli(s.sla)}) : ${st.label}\n${badLabel(s, v.total - v.good)}`;
	};
	const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
	const span = $derived(GRANULARITIES.find((g) => g.id === granularity)!.span);
</script>

<div class="card history">
	<header class="head">
		<div>
			<h2>
				Historique des SLI <span class="pill warn" title="Prometheus ne conserve que 7 jours : ces valeurs sont fabriquées pour la démonstration">Données de test simulées</span>
			</h2>
			<p class="muted">
				{span} · valeurs générées (déterministes) avec quelques incidents placés, pour visualiser l'historique au-delà
				des 7 jours de rétention de Prometheus. Les SLO et SLA sont ceux configurés.
			</p>
		</div>
		<div class="segmented" role="tablist" aria-label="Granularité">
			{#each GRANULARITIES as g (g.id)}
				<button role="tab" aria-selected={granularity === g.id} class:active={granularity === g.id} onclick={() => (granularity = g.id)}>
					{g.label}
				</button>
			{/each}
		</div>
	</header>

	{#if failure}
		<p class="t-crit">Historique indisponible : {failure}</p>
	{:else if !history}
		<p class="muted">Chargement de l'historique…</p>
	{:else}
		<div class="summary">
			<div class="tile">
				<span class="muted">Périodes conformes au SLO</span>
				<strong>{counts.ok} / {counts.all}</strong>
				<span class="muted">{f.percent((100 * counts.ok) / Math.max(1, counts.all))} des mesures</span>
			</div>
			<div class="tile">
				<span class="muted">SLO manqués (SLA tenu)</span>
				<strong class:t-warn={counts.slo > 0}>{counts.slo}</strong>
				<span class="muted">périodes × indicateurs</span>
			</div>
			<div class="tile">
				<span class="muted">SLA violés</span>
				<strong class:t-crit={counts.sla > 0}>{counts.sla}</strong>
				<span class="muted">périodes × indicateurs</span>
			</div>
			<div class="tile">
				<span class="muted">Pire période</span>
				{#if worst}
					<strong class="t-{status(worst.s, worst.s.values[worst.i].sli) === 'sla' ? 'crit' : status(worst.s, worst.s.values[worst.i].sli) === 'slo' ? 'warn' : 'ok'}">
						{f.sli(worst.s.values[worst.i].sli)}
					</strong>
					<span class="muted">{scopeLabel(worst.s.scope)} · {worst.s.title.toLowerCase()} · {periods[worst.i].label}</span>
				{:else}
					<strong>{f.dash}</strong>
				{/if}
			</div>
		</div>

		<div class="table-wrap">
			<table class="grid" class:dense={granularity === 'day'}>
				<thead>
					<tr>
						<th>Périmètre</th>
						<th>Indicateur</th>
						{#each periods as p, i (p.start)}
							<th class="period" title={p.label}>
								{#if granularity === 'day'}
									{i % 5 === 0 || i === periods.length - 1 ? new Date(p.start).getUTCDate() : ''}
								{:else if granularity === 'week'}
									{p.label.replace('sem. du ', '')}
								{:else}
									{p.label.split(' ')[0]}
								{/if}
							</th>
						{/each}
						<th class="num">Sur la période</th>
					</tr>
				</thead>
				<tbody>
					{#each slos as s, r (s.id)}
						<tr class:selected={selected?.id === s.id} class:group-start={r > 0 && slos[r - 1].scope !== s.scope} onclick={() => (selectedId = s.id)}>
							<td>{#if r === 0 || slos[r - 1].scope !== s.scope}<strong>{scopeLabel(s.scope)}</strong>{/if}</td>
							<td><button class="link" onclick={() => (selectedId = s.id)}>{s.title}</button></td>
							{#each s.values as v, i (i)}
								{@const st = status(s, v.sli)}
								<td class="cell">
									<span class="c c-{st}" title={cellTitle(s, i)}>
										{#if granularity === 'day'}{st === 'ok' ? '' : STATUS[st].icon}{:else}{f.sli(v.sli)}{/if}
									</span>
								</td>
							{/each}
							<td class="num total">
								<strong class="t-{status(s, s.sli) === 'sla' ? 'crit' : status(s, s.sli) === 'slo' ? 'warn' : 'ok'}">{f.sli(s.sli)}</strong>
								<span class="muted">{badLabel(s, s.bad)}</span>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="legend muted">
			<span><span class="c c-ok sw"></span> SLO tenu</span>
			<span><span class="c c-slo sw">!</span> SLO manqué, SLA tenu</span>
			<span><span class="c c-sla sw">✕</span> SLA violé</span>
			<span>· survoler une case pour le détail, cliquer une ligne pour la courbe</span>
		</div>

		{#if selected}
			<div class="detail">
				<div>
					<h3 class="chart-title">
						{scopeLabel(selected.scope)} · {selected.title} <span class="muted">— SLI par {granularity === 'day' ? 'jour' : granularity === 'week' ? 'semaine' : 'mois'}</span>
					</h3>
					<Chart
						series={[{ name: 'SLI', points }]}
						max={100}
						min={chartMin}
						height={220}
						format={(v) => f.sli(v)}
						timeLabel={(t) => labelOf.get(t) ?? ''}
						thresholds={[
							{ value: selected.objective, label: `SLO ${f.sli(selected.objective)}`, tone: 'warn' },
							{ value: selected.sla, label: `SLA ${f.sli(selected.sla)}`, tone: 'crit' }
						]}
					/>
				</div>
				<div class="incidents">
					<h3 class="chart-title">Incidents simulés sur la période</h3>
					{#if incidents.length === 0}
						<p class="muted">Aucun incident sur cette période.</p>
					{:else}
						<ul>
							{#each incidents as inc (inc.slo.id + inc.day)}
								<li>
									<button class="link" onclick={() => (selectedId = inc.slo.id)}>
										<span class="mono">{dayFmt.format(inc.day)}</span>
										<strong>{scopeLabel(inc.slo.scope)}</strong> · {inc.slo.title.toLowerCase()}
									</button>
									<span class="muted">{inc.label}</span>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</div>
		{/if}
	{/if}
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 14px;
	}
	.head h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 4px;
	}
	.head p {
		margin: 0;
		max-width: 760px;
	}
	.segmented {
		display: inline-flex;
		padding: 3px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-sunken);
	}
	.segmented button {
		padding: 5px 14px;
		border: 0;
		border-radius: 7px;
		background: none;
		color: var(--text-muted);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.segmented button.active {
		background: var(--surface-raised);
		color: var(--text);
		font-weight: 600;
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
	}
	.summary {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		gap: 10px;
		margin-bottom: 14px;
	}
	.tile {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding: 10px 12px;
		border: 1px solid var(--border-faint);
		border-radius: 12px;
		background: var(--surface-sunken);
	}
	.tile strong {
		font-size: 20px;
		font-variant-numeric: tabular-nums;
	}
	.tile .muted:last-child {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.grid {
		border-collapse: separate;
		border-spacing: 0;
	}
	.grid th.period {
		padding: 6px 2px;
		text-align: center;
		font-weight: 500;
		white-space: nowrap;
	}
	.grid td.cell {
		padding: 3px 2px;
		text-align: center;
	}
	.grid tbody tr {
		cursor: pointer;
	}
	.grid tbody tr.selected td {
		background: var(--hover);
	}
	.grid tbody tr.group-start td {
		border-top: 1px solid var(--border);
	}
	.c {
		display: inline-grid;
		place-items: center;
		min-width: 64px;
		height: 24px;
		padding: 0 6px;
		border-radius: 5px;
		font-size: 12px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--text);
		background: color-mix(in srgb, var(--tone) 22%, transparent);
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone) 45%, transparent);
	}
	.dense .c {
		min-width: 18px;
		width: 18px;
		height: 22px;
		padding: 0;
		font-size: 11px;
	}
	.c-ok {
		--tone: var(--ok);
	}
	.c-slo {
		--tone: var(--warn);
		background: color-mix(in srgb, var(--tone) 55%, transparent);
	}
	.c-sla {
		--tone: var(--crit);
		background: var(--crit);
		color: #fff;
	}
	.c-none {
		--tone: var(--text-faint);
	}
	.total {
		white-space: nowrap;
	}
	.total strong {
		display: block;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 14px;
		align-items: center;
		margin: 10px 0 4px;
	}
	.legend > span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.c.sw {
		min-width: 18px;
		width: 18px;
		height: 18px;
		padding: 0;
		font-size: 10px;
	}
	.detail {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
		gap: 18px;
		margin-top: 16px;
	}
	@media (max-width: 900px) {
		.detail {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.chart-title {
		margin: 0 0 8px;
		font-size: 13px;
		font-weight: 600;
	}
	.incidents ul {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.incidents li {
		display: flex;
		flex-direction: column;
		padding: 7px 10px;
		border: 1px solid var(--border-faint);
		border-radius: 10px;
		background: var(--surface-sunken);
	}
	.incidents .mono {
		margin-right: 6px;
		color: var(--text-muted);
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.link:hover {
		text-decoration: underline;
	}
	.t-warn {
		color: var(--warn);
	}
	.t-crit {
		color: var(--crit);
	}
	.t-ok {
		color: var(--ok);
	}
</style>
