<script lang="ts">
	import Sparkline from '#lib/components/Sparkline.svelte';
	import * as f from '#lib/format.ts';
	import type { ControlAction, ControlWorkload, ServiceStatus, Slo, SloState } from '#lib/types.ts';

	interface Props {
		w: ControlWorkload;
		service?: ServiceStatus;
		slos: Slo[];
		busy: boolean;
		enabled: boolean;
		now: number;
		onaction: (action: ControlAction, extra?: { replicas?: number; pod?: string }) => void;
		onslo: (id: string) => void;
	}

	let { w, service, slos, busy, enabled, now, onaction, onslo }: Props = $props();

	const SLO_STATES: Record<SloState, { label: string; tone: f.Tone }> = {
		ok: { label: 'Tenu', tone: 'ok' },
		risk: { label: 'À risque', tone: 'warn' },
		slo: { label: 'SLO manqué', tone: 'warn' },
		sla: { label: 'SLA violé', tone: 'crit' },
		nodata: { label: 'Pas de données', tone: 'muted' }
	};

	const state = $derived.by(() => {
		if (w.desired === 0)
			return w.pods.length ? { label: 'Arrêt en cours', tone: 'warn', icon: '◌' } : { label: 'Arrêté', tone: 'muted', icon: '■' };
		if (w.ready === 0) return { label: 'Hors service', tone: 'crit', icon: '✕' };
		if (w.progressing) return { label: 'Déploiement en cours', tone: 'warn', icon: '↻' };
		if (w.ready < w.desired) return { label: 'Dégradé', tone: 'warn', icon: '!' };
		return { label: 'En service', tone: 'ok', icon: '✓' };
	});

	const since = (t: number | null) => (t === null ? f.dash : f.duration(Math.max(0, (now - t) / 1000)));
	const shortPod = (name: string) =>
		w.kind === 'Deployment' && name.startsWith(`${w.name}-`) ? `…${name.slice(name.lastIndexOf('-'))}` : name;
	const idle = $derived(service !== undefined && (service.rps ?? 0) === 0);
	const disabled = $derived(!enabled || busy);
</script>

<article class="svc state-{state.tone}" class:busy>
	<header>
		<div class="id">
			<span class="led {state.tone}" aria-hidden="true"></span>
			<div>
				<h3>{w.name}</h3>
				<span class="sub">{w.kind} · {w.namespace} · <span class="mono">{w.images.map(f.image).join(', ')}</span></span>
			</div>
		</div>
		<span class="pill {state.tone}">{state.icon} {state.label}</span>
	</header>

	<div class="controls">
		<div class="replicas" title="Réplicas prêts / demandés">
			<strong>{w.ready}</strong><span class="of">/{w.desired}</span>
			<span class="label">réplica{w.desired > 1 ? 's' : ''} prêt{w.ready > 1 ? 's' : ''}</span>
		</div>
		<div class="stepper" role="group" aria-label="Nombre de réplicas">
			<button
				disabled={disabled || w.desired === 0}
				onclick={() => onaction(w.desired === 1 ? 'stop' : 'scale', { replicas: w.desired - 1 })}
				aria-label="Retirer un réplica">−</button
			>
			<span>{w.desired}</span>
			<button
				disabled={disabled || w.desired >= 10}
				onclick={() => onaction(w.desired === 0 ? 'start' : 'scale', { replicas: w.desired + 1 })}
				aria-label="Ajouter un réplica">+</button
			>
		</div>
		<div class="actions">
		{#if w.desired === 0}
			<button class="btn primary" {disabled} onclick={() => onaction('start')}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>
				Démarrer{#if w.savedReplicas}&nbsp;({w.savedReplicas}){/if}
			</button>
		{:else}
			<button class="btn" {disabled} onclick={() => onaction('restart')}>
				<svg viewBox="0 0 24 24" aria-hidden="true" class="stroke"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" /></svg>
				Redémarrer
			</button>
			<button class="btn danger" {disabled} onclick={() => onaction('stop')}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
				Arrêter
			</button>
		{/if}
			{#if busy}<span class="spinner" aria-label="Action en cours"></span>{/if}
		</div>
	</div>

	{#if slos.length}
		<div class="slos">
			<div class="slo-head"><span>SLO / SLA</span><span>SLI 7 j · 1 h</span><span>Budget</span><span></span></div>
			{#each slos as s (s.id)}
				{@const st = SLO_STATES[s.state]}
				{@const remaining = s.budgetRemaining}
				{@const hour = s.windows.find((x) => x.key === '1 h')?.sli ?? null}
				<button class="slo" onclick={() => onslo(s.id)} title="{s.sliLabel} — voir le détail">
					<span class="slo-name">
						<span class="slo-title">{s.title}</span>
						<span class="slo-target">SLO {f.sli(s.objective)} · SLA {f.sli(s.sla)}</span>
					</span>
					<span class="slo-sli">
						<strong class="t-{st.tone}">{f.sli(s.sli)}</strong>
						<small class={hour !== null && hour < s.sla ? 't-crit' : hour !== null && hour < s.objective ? 't-warn' : ''}>1 h : {f.sli(hour)}</small>
					</span>
					<span class="slo-budget">
						<span class="bar {remaining === null ? 'muted' : remaining < 25 ? 'crit' : remaining < 50 ? 'warn' : 'ok'}">
							<span style:width="{Math.max(0, Math.min(100, remaining ?? 0))}%"></span>
						</span>
						<span class="budget">{remaining === null ? f.dash : remaining < 0 ? 'épuisé' : f.percent(remaining)}</span>
					</span>
					<span class="pill {st.tone}">{st.label}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if service}
		<dl class="metrics">
			<div><dt>Trafic</dt><dd>{f.rate(service.rps)}</dd></div>
			<div><dt>Latence</dt><dd>{f.ms(service.latencyMs)}</dd></div>
			<div><dt>5xx</dt><dd class="t-{f.tone(service.errorRate, 1, 5)}">{f.percent(service.errorRate, 1)}</dd></div>
			<div><dt>Heap</dt><dd>{f.bytes(service.heapUsed)}</dd></div>
			<div><dt>CPU</dt><dd>{f.percent(service.cpuPercent, 1)}</dd></div>
		</dl>
		{#if idle}<p class="idle">Aucune requête ces 2 dernières minutes : latence et taux d'erreur non mesurés.</p>{/if}
		<Sparkline points={service.rpsHistory} color="var(--c2)" height={28} />
	{/if}

	<ul class="pods">
		{#each w.pods as p (p.name)}
			<li>
				<span class="dot {p.phase === 'Terminating' ? 'warn' : p.ready ? 'ok' : p.phase === 'Pending' ? 'warn' : 'crit'}"></span>
				<span class="mono pod-name" title={p.name}>{shortPod(p.name)}</span>
				<span class="faint">{p.phase === 'Running' && !p.ready ? 'NotReady' : p.phase}{p.reason ? ` · ${p.reason}` : ''}</span>
				<span class="faint grow">{p.node} · {since(p.startedAt)}{p.restarts ? ` · ${p.restarts} redém.` : ''}</span>
				<button class="kill" {disabled} onclick={() => onaction('delete-pod', { pod: p.name })} title="Supprimer ce pod (Kubernetes le recrée)" aria-label="Supprimer le pod {p.name}">✕</button>
			</li>
		{:else}
			<li class="faint">Aucun pod</li>
		{/each}
	</ul>

	<footer>
		{#if w.restartedAt}Redémarré il y a {since(w.restartedAt)}{:else}Créé il y a {since(w.createdAt)}{/if}
	</footer>
</article>

<style>
	.svc {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 14px;
		align-content: start;
		min-width: 0;
		padding: 16px 18px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 16px;
		box-shadow: inset 3px 0 0 var(--tone, var(--border));
		transition: opacity 0.2s;
	}
	.state-ok {
		--tone: var(--ok);
	}
	.state-warn {
		--tone: var(--warn);
	}
	.state-crit {
		--tone: var(--crit);
	}
	.state-muted {
		--tone: var(--text-faint);
	}
	.busy {
		opacity: 0.75;
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: start;
		gap: 10px;
	}
	.id {
		display: flex;
		gap: 10px;
		min-width: 0;
	}
	.id > div {
		min-width: 0;
	}
	header .pill {
		flex: none;
	}
	.led {
		flex: none;
		width: 10px;
		height: 10px;
		margin-top: 5px;
		border-radius: 50%;
		background: var(--tone);
		box-shadow: 0 0 0 4px color-mix(in srgb, var(--tone) 22%, transparent);
	}
	.led.ok {
		--tone: var(--ok);
	}
	.led.warn {
		--tone: var(--warn);
	}
	.led.crit {
		--tone: var(--crit);
	}
	.led.muted {
		--tone: var(--text-faint);
	}
	h3 {
		font-size: 16px;
	}
	.sub {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 12px;
		color: var(--text-faint);
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 12px;
		padding: 10px 12px;
		background: var(--surface-sunken);
		border: 1px solid var(--border-faint);
		border-radius: 12px;
	}
	.replicas {
		margin-right: auto;
		white-space: nowrap;
	}
	.replicas strong {
		font-size: 22px;
		font-variant-numeric: tabular-nums;
	}
	.replicas .of {
		font-size: 16px;
		color: var(--text-faint);
	}
	.replicas .label {
		margin-left: 6px;
		font-size: 12px;
		color: var(--text-muted);
	}
	.stepper {
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		overflow: hidden;
	}
	.stepper button {
		width: 32px;
		height: 30px;
		border: none;
		background: none;
		color: var(--text);
		font-size: 16px;
		cursor: pointer;
	}
	.stepper button:hover:not(:disabled) {
		background: var(--hover);
	}
	.stepper span {
		min-width: 26px;
		text-align: center;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 30px;
		padding: 0 11px;
		border: 1px solid var(--border);
		border-radius: 9px;
		background: var(--surface-raised);
		color: var(--text);
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}
	.btn:hover:not(:disabled) {
		border-color: var(--text-faint);
	}
	.btn svg {
		width: 14px;
		height: 14px;
		fill: currentColor;
	}
	.btn svg.stroke {
		fill: none;
		stroke: currentColor;
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.btn.primary {
		border-color: color-mix(in srgb, var(--ok) 50%, var(--border));
		background: color-mix(in srgb, var(--ok) 16%, var(--surface-raised));
	}
	.btn.danger {
		color: var(--crit);
		border-color: color-mix(in srgb, var(--crit) 40%, var(--border));
	}
	button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
	.spinner {
		width: 16px;
		height: 16px;
		border: 2px solid var(--border);
		border-top-color: var(--c1);
		border-radius: 50%;
		animation: spin 0.8s linear infinite;
	}
	.slos {
		display: grid;
		gap: 2px;
		padding: 6px;
		background: var(--surface-sunken);
		border: 1px solid var(--border-faint);
		border-radius: 12px;
	}
	.slo-head,
	.slo {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 84px 80px 92px;
		align-items: center;
		gap: 8px;
	}
	.slo-head {
		padding: 2px 8px 4px;
		font-size: 10.5px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--text-faint);
	}
	.slo {
		padding: 6px 8px;
		text-align: left;
		background: none;
		border: none;
		border-radius: 9px;
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}
	.slo:hover {
		background: var(--hover);
	}
	.slo-name {
		display: grid;
		min-width: 0;
	}
	.slo-title {
		font-size: 13px;
		font-weight: 600;
	}
	.slo-target {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 11px;
		color: var(--text-faint);
	}
	.slo-sli {
		display: grid;
		justify-items: end;
		font-variant-numeric: tabular-nums;
	}
	.slo-sli strong {
		font-size: 15px;
	}
	.slo-sli small {
		font-size: 11px;
		color: var(--text-faint);
		white-space: nowrap;
	}
	.slo-sli small.t-warn {
		color: var(--warn);
	}
	.slo-sli small.t-crit {
		color: var(--crit);
	}
	.slo-budget {
		display: grid;
		gap: 3px;
	}
	.slo-budget .bar {
		display: block;
		min-width: 0;
	}
	.budget {
		font-size: 11px;
		color: var(--text-faint);
		font-variant-numeric: tabular-nums;
	}
	.slo .pill {
		justify-self: end;
		padding: 2px 8px;
		font-size: 10.5px;
	}
	.idle {
		margin: -6px 0 0;
		font-size: 11.5px;
		color: var(--text-faint);
	}
	.t-warn {
		color: var(--warn);
	}
	.t-crit {
		color: var(--crit);
	}
	.t-muted {
		color: var(--text-faint);
	}
	.metrics {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 8px 10px;
		margin: 0;
	}
	.metrics dt {
		font-size: 11px;
		color: var(--text-faint);
	}
	.metrics dd {
		margin: 0;
		font-size: 14px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.metrics dd.faint {
		font-size: 12px;
		font-weight: 500;
	}
	.pods {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 12px;
	}
	.pods li {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 4px 6px;
		border-radius: 8px;
	}
	.pods li:hover {
		background: var(--hover);
	}
	.pod-name {
		flex: none;
		max-width: 45%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.grow {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: right;
	}
	.dot {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--tone);
	}
	.dot.ok {
		--tone: var(--ok);
	}
	.dot.warn {
		--tone: var(--warn);
	}
	.dot.crit {
		--tone: var(--crit);
	}
	.kill {
		flex: none;
		width: 22px;
		height: 22px;
		border: none;
		border-radius: 6px;
		background: none;
		color: var(--text-faint);
		cursor: pointer;
	}
	.kill:hover:not(:disabled) {
		color: var(--crit);
		background: color-mix(in srgb, var(--crit) 12%, transparent);
	}
	.faint {
		color: var(--text-faint);
	}
	footer {
		font-size: 11px;
		color: var(--text-faint);
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
