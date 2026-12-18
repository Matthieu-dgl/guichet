<script lang="ts">
	import * as f from '#lib/format.ts';
	import type { ControlAction, ControlWorkload } from '#lib/types.ts';

	interface Props {
		workloads: ControlWorkload[];
		busy: Record<string, boolean>;
		enabled: boolean;
		now: number;
		onaction: (w: ControlWorkload, action: ControlAction, extra?: { replicas?: number; pod?: string }) => void;
	}

	let { workloads, busy, enabled, now, onaction }: Props = $props();

	const key = (w: ControlWorkload) => `${w.kind}/${w.namespace}/${w.name}`;
	const since = (t: number | null) => (t === null ? f.dash : f.duration(Math.max(0, (now - t) / 1000)));
	const stateOf = (w: ControlWorkload): { label: string; tone: f.Tone; icon: string } =>
		w.desired === 0
			? w.pods.length
				? { label: 'Arrêt en cours', tone: 'warn', icon: '◌' }
				: { label: 'Arrêté', tone: 'muted', icon: '■' }
			: w.ready === 0
				? { label: 'Hors service', tone: 'crit', icon: '✕' }
				: w.progressing
					? { label: 'Déploiement', tone: 'warn', icon: '↻' }
					: w.ready < w.desired
						? { label: 'Dégradé', tone: 'warn', icon: '!' }
						: { label: 'En service', tone: 'ok', icon: '✓' };
	const restarts = (w: ControlWorkload) => w.pods.reduce((a, p) => a + p.restarts, 0);
</script>

<div class="table-wrap">
	<table>
		<thead>
			<tr>
				<th>Workload</th>
				<th>État</th>
				<th>Réplicas</th>
				<th>Pods</th>
				<th class="num">Redém.</th>
				<th class="num">Depuis</th>
				<th class="right">Actions</th>
			</tr>
		</thead>
		<tbody>
			{#each workloads as w (key(w))}
				{@const st = stateOf(w)}
				{@const disabled = !enabled || (busy[key(w)] ?? false)}
				<tr class:busy={busy[key(w)]}>
					<td>
						<strong>{w.name}</strong>
						<span class="sub">{w.kind === 'StatefulSet' ? 'Base de données' : 'Deployment'} · <span class="mono">{w.images.map(f.image).join(', ')}</span></span>
					</td>
					<td><span class="pill {st.tone}">{st.icon} {st.label}</span></td>
					<td>
						<div class="stepper" role="group" aria-label="Réplicas de {w.name}">
							<button disabled={disabled || w.desired === 0} onclick={() => onaction(w, w.desired === 1 ? 'stop' : 'scale', { replicas: w.desired - 1 })} aria-label="Retirer un réplica">−</button>
							<span>{w.ready}<small>/{w.desired}</small></span>
							<button disabled={disabled || w.desired >= 10} onclick={() => onaction(w, w.desired === 0 ? 'start' : 'scale', { replicas: w.desired + 1 })} aria-label="Ajouter un réplica">+</button>
						</div>
					</td>
					<td>
						<div class="pods">
							{#each w.pods as p (p.name)}
								<span class="pod" title="{p.name} · {p.phase}{p.reason ? ` · ${p.reason}` : ''} · {p.node}">
									<i class={p.phase === 'Terminating' ? 'warn' : p.ready ? 'ok' : p.phase === 'Pending' ? 'warn' : 'crit'}></i>
									{p.node}
									<button class="kill" {disabled} onclick={() => onaction(w, 'delete-pod', { pod: p.name })} title="Supprimer ce pod" aria-label="Supprimer le pod {p.name}">✕</button>
								</span>
							{:else}
								<span class="faint">aucun</span>
							{/each}
						</div>
					</td>
					<td class="num" class:warn={restarts(w) > 0}>{restarts(w)}</td>
					<td class="num faint">{since(w.restartedAt ?? w.createdAt)}</td>
					<td class="right">
						<div class="actions">
							{#if w.desired === 0}
								<button class="icon-btn start" {disabled} onclick={() => onaction(w, 'start')} title="Démarrer">
									<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>Démarrer
								</button>
							{:else}
								<button class="icon-btn" {disabled} onclick={() => onaction(w, 'restart')} title="Redémarrer" aria-label="Redémarrer {w.name}">
									<svg viewBox="0 0 24 24" aria-hidden="true" class="stroke"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" /></svg>
								</button>
								<button class="icon-btn stop" {disabled} onclick={() => onaction(w, 'stop')} title="Arrêter" aria-label="Arrêter {w.name}">
									<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
								</button>
							{/if}
						</div>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	td {
		vertical-align: middle;
	}
	tr.busy {
		opacity: 0.6;
	}
	.sub {
		display: block;
		font-size: 11.5px;
		color: var(--text-faint);
	}
	.right {
		text-align: right;
	}
	.faint {
		color: var(--text-faint);
	}
	.warn {
		color: var(--warn);
	}
	.stepper {
		display: inline-flex;
		align-items: center;
		border: 1px solid var(--border);
		border-radius: 9px;
		overflow: hidden;
	}
	.stepper button {
		width: 28px;
		height: 26px;
		border: none;
		background: none;
		color: var(--text);
		cursor: pointer;
	}
	.stepper button:hover:not(:disabled) {
		background: var(--hover);
	}
	.stepper span {
		min-width: 34px;
		text-align: center;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.stepper small {
		color: var(--text-faint);
		font-weight: 500;
	}
	.pods {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.pod {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 2px 2px 2px 8px;
		border: 1px solid var(--border-faint);
		border-radius: 999px;
		background: var(--surface-sunken);
		font-size: 11.5px;
		color: var(--text-muted);
	}
	.pod i {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--tone);
	}
	.pod i.ok {
		--tone: var(--ok);
	}
	.pod i.warn {
		--tone: var(--warn);
	}
	.pod i.crit {
		--tone: var(--crit);
	}
	.kill {
		width: 18px;
		height: 18px;
		border: none;
		border-radius: 50%;
		background: none;
		color: var(--text-faint);
		font-size: 10px;
		cursor: pointer;
	}
	.kill:hover:not(:disabled) {
		color: var(--crit);
		background: color-mix(in srgb, var(--crit) 12%, transparent);
	}
	.actions {
		display: inline-flex;
		gap: 6px;
	}
	.icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-width: 30px;
		height: 28px;
		padding: 0 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-raised);
		color: var(--text);
		font-size: 12.5px;
		font-weight: 600;
		cursor: pointer;
	}
	.icon-btn:hover:not(:disabled) {
		border-color: var(--text-faint);
	}
	.icon-btn svg {
		width: 13px;
		height: 13px;
		fill: currentColor;
	}
	.icon-btn svg.stroke {
		fill: none;
		stroke: currentColor;
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.icon-btn.stop {
		color: var(--crit);
	}
	.icon-btn.start {
		border-color: color-mix(in srgb, var(--ok) 50%, var(--border));
		background: color-mix(in srgb, var(--ok) 16%, var(--surface-raised));
	}
	button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
</style>
