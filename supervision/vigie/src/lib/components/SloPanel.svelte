<script lang="ts">
	import Chart from '#lib/components/Chart.svelte';
	import * as f from '#lib/format.ts';
	import type { Slo, SloReport, SloState } from '#lib/types.ts';

	interface Props {
		report: SloReport | null;
		failure?: string;
		/** SLO à afficher en détail (choisi ailleurs, par exemple depuis une carte de service) */
		focus?: string;
	}

	let { report, failure = '', focus = '' }: Props = $props();

	const STATES: Record<SloState, { label: string; icon: string; tone: f.Tone }> = {
		ok: { label: 'Tenu', icon: '✓', tone: 'ok' },
		risk: { label: 'À risque', icon: '!', tone: 'warn' },
		slo: { label: 'SLO manqué', icon: '!', tone: 'warn' },
		sla: { label: 'SLA violé', icon: '✕', tone: 'crit' },
		nodata: { label: 'Pas de données', icon: '–', tone: 'muted' }
	};
	const SEVERITY: Record<SloState, number> = { sla: 0, slo: 1, risk: 2, ok: 3, nodata: 4 };

	const slos = $derived(report?.slos ?? []);
	const counts = $derived(
		(Object.keys(STATES) as SloState[]).map((s) => ({ state: s, n: slos.filter((x) => x.state === s).length }))
	);
	const alerting = $derived(slos.filter((s) => s.alert));

	// SLO affiché en détail : choisi par clic, sinon le plus mal en point
	let selectedId = $state('');
	$effect(() => {
		if (focus) selectedId = focus;
	});
	const selected = $derived.by(() => {
		const chosen = slos.find((s) => s.id === selectedId);
		if (chosen) return chosen;
		return [...slos].sort(
			(a, b) =>
				SEVERITY[a.state] - SEVERITY[b.state] || (a.budgetRemaining ?? 101) - (b.budgetRemaining ?? 101)
		)[0];
	});

	const scopeLabel = (scope: string) => (scope === 'plateforme' ? 'Plateforme' : scope);

	const budgetTone = (remaining: number | null): f.Tone =>
		remaining === null ? 'muted' : remaining < 0 ? 'crit' : remaining < 25 ? 'crit' : remaining < 50 ? 'warn' : 'ok';
	const burnTone = (b: number | null): string => {
		if (b === null || !report) return 'faint';
		if (b >= report.thresholds.page) return 't-crit';
		if (b >= report.thresholds.ticket) return 't-warn';
		return b >= 1 ? '' : 'faint';
	};
	const burn = (b: number | null) => (b === null ? f.dash : `×${f.number(b, b >= 10 ? 0 : b >= 1 ? 1 : 2)}`);
	const windowOf = (s: Slo, key: string) => s.windows.find((w) => w.key === key) ?? null;

	// Graphiques du SLO sélectionné
	const historyMin = $derived.by(() => {
		if (!selected) return 0;
		const lowest = Math.min(...selected.history.map((p) => p[1]), selected.sla - (100 - selected.sla));
		return Math.max(0, Math.floor(lowest));
	});
	const burndownMin = $derived(
		selected ? Math.min(0, Math.floor(Math.min(...selected.burndown.map((p) => p[1]), 0) / 10) * 10) : 0
	);

	// Référence : indisponibilité autorisée par objectif
	const DAY = 86400;
	const references = $derived.by(() => {
		const map = new Map<number, Set<string>>();
		for (const s of slos) {
			if (!map.has(s.objective)) map.set(s.objective, new Set());
			if (!map.has(s.sla)) map.set(s.sla, new Set());
			map.get(s.objective)!.add(`SLO ${s.title.toLowerCase()}`);
			map.get(s.sla)!.add(`SLA ${s.title.toLowerCase()}`);
		}
		return [...map].sort((a, b) => b[0] - a[0]).map(([value, uses]) => ({ value, uses: [...uses] }));
	});
</script>

{#if failure && !report}
	<div class="banner">Impossible de calculer les SLO : {failure}</div>
{:else if !report}
	<div class="card loading">Calcul des SLO…</div>
{:else}
	<div class="summary">
		{#each counts as c (c.state)}
			<div class="summary-item {STATES[c.state].tone}" class:zero={c.n === 0}>
				<span class="pill {STATES[c.state].tone}">{STATES[c.state].icon} {STATES[c.state].label}</span>
				<strong>{c.n}</strong>
			</div>
		{/each}
		<div class="summary-item" class:zero={alerting.length === 0}>
			<span class="pill {alerting.length ? 'crit' : 'muted'}">🔥 Burn rate</span>
			<strong>{alerting.length}</strong>
			<span class="muted">alerte{alerting.length > 1 ? 's' : ''}</span>
		</div>
		<p class="muted window">
			Fenêtre glissante de {report.windowDays} jours (rétention de Prometheus) · calculé à
			{f.clock(report.generatedAt)}
		</p>
	</div>

	{#if report.errors.length}
		<details class="banner">
			<summary>{report.errors.length} requête(s) SLO en échec</summary>
			<ul>{#each report.errors as e}<li>{e}</li>{/each}</ul>
		</details>
	{/if}

	<div class="card">
		<h2>Objectifs de niveau de service <span class="muted">(cliquer une ligne pour le détail)</span></h2>
		<div class="table-wrap">
			<table class="slo-table">
				<thead>
					<tr>
						<th>Périmètre</th>
						<th>Indicateur</th>
						<th class="num">SLI {report.windowDays} j</th>
						<th class="num">SLO</th>
						<th class="num">SLA</th>
						<th>Budget d'erreur restant</th>
						<th class="num" title="Burn rate sur 1 h">Burn 1 h</th>
						<th class="num" title="Burn rate sur 6 h">Burn 6 h</th>
						<th class="num" title="Burn rate sur 24 h">Burn 24 h</th>
						<th>État</th>
					</tr>
				</thead>
				<tbody>
					{#each slos as s, i (s.id)}
						{@const st = STATES[s.state]}
						{@const remaining = s.budgetRemaining}
						<tr
							class:selected={selected?.id === s.id}
							class:group-start={i === 0 || slos[i - 1].scope !== s.scope}
							onclick={() => (selectedId = s.id)}
						>
							<td>
								{#if i === 0 || slos[i - 1].scope !== s.scope}<strong>{scopeLabel(s.scope)}</strong>{/if}
							</td>
							<td>
								<button class="link" onclick={() => (selectedId = s.id)}>{s.title}</button>
								<span class="muted">· {s.sliLabel}</span>
							</td>
							<td class="num strong t-{st.tone}">{f.sli(s.sli)}</td>
							<td class="num">{f.sli(s.objective)}</td>
							<td class="num faint">{f.sli(s.sla)}</td>
							<td>
								<div class="budget">
									<div class="bar {budgetTone(remaining)}">
										<span style:width="{Math.max(0, Math.min(100, remaining ?? 0))}%"></span>
									</div>
									<span class="budget-value t-{budgetTone(remaining)}">
										{remaining === null ? f.dash : remaining < 0 ? 'épuisé' : f.percent(remaining)}
									</span>
								</div>
							</td>
							{#each ['1 h', '6 h', '24 h'] as key}
								{@const b = windowOf(s, key)?.burnRate ?? null}
								<td class="num {burnTone(b)}">{burn(b)}</td>
							{/each}
							<td>
								<span class="pill {st.tone}">{st.icon} {st.label}</span>
								{#if s.alert}
									<span class="pill crit" title="Alerte burn rate">{s.alert === 'page' ? 'Urgent' : 'À traiter'}</span>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>

	{#if selected}
		{@const s = selected}
		{@const st = STATES[s.state]}
		<div class="card detail">
			<header class="detail-head">
				<div>
					<h2>{scopeLabel(s.scope)} · {s.title}</h2>
					<p class="muted">{s.sliLabel}</p>
				</div>
				<span class="pill {st.tone}">{st.icon} {st.label}</span>
			</header>

			<div class="facts">
				<div class="fact">
					<span>SLI sur {report.windowDays} j</span>
					<strong class="t-{st.tone}">{f.sli(s.sli)}</strong>
					<small>objectif {f.sli(s.objective)} · SLA {f.sli(s.sla)}</small>
				</div>
				<div class="fact">
					<span>Événements mesurés</span>
					<strong>{f.compact(s.total)}</strong>
					<small>{s.unit} · {f.compact(s.good)} bons</small>
				</div>
				<div class="fact">
					<span>Budget d'erreur</span>
					<strong class="t-{budgetTone(s.budgetRemaining)}">
						{s.budgetRemaining === null ? f.dash : s.budgetRemaining < 0 ? 'épuisé' : `${f.percent(s.budgetRemaining)} restant`}
					</strong>
					<small>
						{f.number(s.budgetSpent, 1)} / {f.number(s.budgetAllowed, 1)} {s.unit} autorisés ({f.percent(100 - s.objective, 2)})
					</small>
				</div>
				<div class="fact">
					<span>Épuisement du budget</span>
					<strong class={s.exhaustion !== null && s.exhaustion < 86400 ? 't-crit' : ''}>
						{s.exhaustion === null ? 'pas de consommation' : s.exhaustion === 0 ? 'déjà épuisé' : `dans ${f.duration(s.exhaustion)}`}
					</strong>
					<small>au rythme des dernières 24 h</small>
				</div>
				<div class="fact">
					<span>Couverture des données</span>
					<strong class={(s.coverage ?? 0) < 0.9 ? 't-warn' : ''}>{f.percent((s.coverage ?? 0) * 100)}</strong>
					<small>de la fenêtre de {report.windowDays} j</small>
				</div>
				<div class="fact">
					<span>SLA : marge restante</span>
					<strong class={s.sli !== null && s.sli < s.sla ? 't-crit' : ''}>
						{s.sli === null ? f.dash : `${s.sli - s.sla >= 0 ? '+' : ''}${f.number(s.sli - s.sla, 3)} pt`}
					</strong>
					<small>
						{s.total !== null && s.good !== null
							? `${f.number(Math.max(0, s.good - (s.sla / 100) * s.total), 0)} ${s.unit} en échec avant violation`
							: f.dash}
					</small>
				</div>
			</div>

			<div class="table-wrap">
				<table class="windows">
					<thead>
						<tr>
							<th>Fenêtre</th>
							{#each s.windows as w}<th class="num">{w.key}</th>{/each}
						</tr>
					</thead>
					<tbody>
						<tr>
							<td class="faint">SLI</td>
							{#each s.windows as w}
								<td class="num {w.sli === null ? 'faint' : w.sli < s.sla ? 't-crit' : w.sli < s.objective ? 't-warn' : ''}">{f.sli(w.sli)}</td>
							{/each}
						</tr>
						<tr>
							<td class="faint">Burn rate</td>
							{#each s.windows as w}<td class="num {burnTone(w.burnRate)}">{burn(w.burnRate)}</td>{/each}
						</tr>
					</tbody>
				</table>
			</div>

			<div class="grid-2 charts">
				<div>
					<h3 class="chart-title">SLI heure par heure</h3>
					<Chart
						series={[{ name: s.title, points: s.history }]}
						max={100}
						min={historyMin}
						height={200}
						format={(v) => f.sli(v)}
						thresholds={[
							{ value: s.objective, label: `SLO ${f.sli(s.objective)}`, tone: 'warn' },
							{ value: s.sla, label: `SLA ${f.sli(s.sla)}`, tone: 'crit' }
						]}
						empty="Aucun événement mesuré sur la fenêtre"
					/>
				</div>
				<div>
					<h3 class="chart-title">Budget d'erreur restant (burndown)</h3>
					<Chart
						series={[{ name: 'Budget restant', points: s.burndown }]}
						max={100}
						min={burndownMin}
						height={200}
						format={(v) => f.percent(v)}
						thresholds={[
							{ value: 25, label: 'à risque', tone: 'warn' },
							{ value: 0, label: 'épuisé', tone: 'crit' }
						]}
						empty="Pas de budget calculable (aucun trafic)"
					/>
				</div>
			</div>
		</div>
	{/if}

	<div class="grid-2">
		<div class="card">
			<h2>Indisponibilité autorisée <span class="muted">(par objectif)</span></h2>
			<div class="table-wrap">
				<table>
					<thead>
						<tr>
							<th>Niveau</th>
							<th class="num">par jour</th>
							<th class="num">par semaine</th>
							<th class="num">par 30 jours</th>
							<th>Utilisé par</th>
						</tr>
					</thead>
					<tbody>
						{#each references as r (r.value)}
							<tr>
								<td><strong>{f.sli(r.value)}</strong></td>
								<td class="num">{f.allowedDowntime(r.value, DAY)}</td>
								<td class="num">{f.allowedDowntime(r.value, 7 * DAY)}</td>
								<td class="num">{f.allowedDowntime(r.value, 30 * DAY)}</td>
								<td class="muted wrap">{r.uses.join(', ')}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
		<div class="card glossary">
			<h2>Comment lire ces indicateurs</h2>
			<dl>
				<dt>SLI</dt>
				<dd>L'indicateur mesuré : part des requêtes sans 5xx, part des requêtes assez rapides, part des minutes où le service répond.</dd>
				<dt>SLO</dt>
				<dd>L'objectif interne sur {report.windowDays} jours glissants. 100 % − SLO = <strong>budget d'erreur</strong> : ce qu'on s'autorise à rater.</dd>
				<dt>SLA</dt>
				<dd>L'engagement envers les utilisateurs, volontairement plus bas que le SLO : manquer le SLO prévient avant de violer le SLA.</dd>
				<dt>Burn rate</dt>
				<dd>
					Vitesse de consommation du budget : ×1 l'épuise pile en fin de fenêtre. Alerte <em>urgente</em> au-delà de
					×{f.number(report.thresholds.page, 1)} sur 1 h (confirmée sur 5 min), <em>à traiter</em> au-delà de
					×{f.number(report.thresholds.ticket, 0)} sur 6 h.
				</dd>
				<dt>Latence</dt>
				<dd>
					Mesurée par requête si les services publient l'histogramme <span class="mono">http.server.requests</span> ;
					sinon par tranches de 5 min dont la latence moyenne reste sous le seuil.
				</dd>
			</dl>
			<p class="muted">Objectifs modifiables dans <span class="mono">src/lib/slo.ts</span>.</p>
		</div>
	</div>
{/if}

<style>
	.banner {
		padding: 10px 14px;
		border-radius: 12px;
		font-size: 13px;
		color: var(--warn);
		background: color-mix(in srgb, var(--warn) 10%, transparent);
	}
	.banner ul {
		margin: 6px 0 0;
		color: var(--text-muted);
		font-family: var(--mono);
		font-size: 12px;
	}
	.loading {
		padding: 40px;
		text-align: center;
		color: var(--text-faint);
	}
	.summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.summary-item {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 8px 12px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 12px;
	}
	.summary-item strong {
		font-size: 18px;
		font-variant-numeric: tabular-nums;
	}
	.summary-item.zero {
		opacity: 0.55;
	}
	.window {
		margin: 0 0 0 auto;
	}
	.slo-table tbody tr {
		cursor: pointer;
	}
	.slo-table tr.group-start td {
		border-top: 1px solid var(--border);
	}
	.slo-table tr.selected {
		background: color-mix(in srgb, var(--c1) 10%, transparent);
	}
	.link {
		padding: 0;
		background: none;
		border: none;
		color: var(--text);
		font-weight: 600;
		cursor: pointer;
	}
	.strong {
		font-weight: 700;
	}
	.budget {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 150px;
	}
	.budget .bar {
		flex: 1;
	}
	.budget-value {
		min-width: 52px;
		text-align: right;
		font-size: 12px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.t-warn {
		color: var(--warn);
	}
	.t-crit {
		color: var(--crit);
	}
	.faint,
	.t-muted {
		color: var(--text-faint);
	}
	.detail {
		display: grid;
		gap: 16px;
	}
	.detail-head {
		display: flex;
		justify-content: space-between;
		align-items: start;
		gap: 12px;
	}
	.detail-head h2 {
		margin: 0;
	}
	.detail-head p {
		margin: 2px 0 0;
	}
	.facts {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: 10px;
	}
	.fact {
		display: grid;
		gap: 2px;
		padding: 10px 12px;
		background: var(--surface-sunken);
		border: 1px solid var(--border-faint);
		border-radius: 12px;
	}
	.fact span {
		font-size: 12px;
		color: var(--text-muted);
	}
	.fact strong {
		font-size: 18px;
		font-variant-numeric: tabular-nums;
	}
	.fact small {
		font-size: 11px;
		color: var(--text-faint);
	}
	.windows {
		max-width: 640px;
	}
	.chart-title {
		margin: 0 0 8px;
		font-size: 13px;
		font-weight: 600;
		color: var(--text-muted);
	}
	.charts {
		gap: 20px;
	}
	.wrap {
		white-space: normal;
	}
	.glossary dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 6px 14px;
		margin: 0 0 10px;
		font-size: 13px;
	}
	.glossary dt {
		font-weight: 700;
		color: var(--text);
	}
	.glossary dd {
		margin: 0;
		color: var(--text-muted);
	}
</style>
