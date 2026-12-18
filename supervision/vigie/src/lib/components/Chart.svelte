<script lang="ts">
	import type { Series } from '#lib/types.ts';
	import { clock, day, niceMax } from '#lib/format.ts';

	interface Props {
		series: Series[];
		/** Format des valeurs (axe et infobulle) */
		format?: (value: number) => string;
		height?: number;
		/** Courbes empilées (aires) ou superposées (lignes) */
		stacked?: boolean;
		/** Valeur maximale imposée (ex. 100 pour des pourcentages) */
		max?: number;
		/** Valeur minimale de l'axe (0 par défaut) : les valeurs plus basses sont écrêtées */
		min?: number;
		/** Lignes horizontales de référence (objectif, SLA, seuil…) */
		thresholds?: Threshold[];
		/** Couleur imposée par nom de série (sinon la palette, dans l'ordre) */
		colors?: Record<string, string>;
		/** Libellé imposé pour un instant (secondes), ex. une période agrégée */
		timeLabel?: (t: number) => string;
		empty?: string;
	}

	interface Threshold {
		value: number;
		label: string;
		tone?: 'ok' | 'warn' | 'crit' | 'muted';
	}

	let {
		series,
		format = (v: number) => v.toFixed(1),
		height = 220,
		stacked = false,
		max,
		min = 0,
		thresholds = [],
		colors = {},
		timeLabel,
		empty = 'Aucune donnée sur la période'
	}: Props = $props();

	const PALETTE = ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6', '--c7', '--c8'];
	const PAD = { top: 12, right: 12, bottom: 26, left: 56 };

	const uid = Math.random().toString(36).slice(2, 8);
	let width = $state(600);
	let hidden = $state(new Set<string>());
	let hoverX: number | null = $state(null);

	const colored = $derived(
		series.map((s, i) => ({ ...s, color: colors[s.name] ?? `var(${PALETTE[i % PALETTE.length]})` }))
	);
	const visible = $derived(colored.filter((s) => !hidden.has(s.name) && s.points.length > 0));

	// Abscisses communes : union des timestamps de toutes les séries
	const times = $derived(
		[...new Set(visible.flatMap((s) => s.points.map((p) => p[0])))].sort((a, b) => a - b)
	);
	const valueAt = $derived(
		visible.map((s) => new Map(s.points.map(([t, v]) => [t, v] as [number, number])))
	);

	// Valeurs empilées : pour chaque série, [bas, haut] à chaque instant
	const layers = $derived.by(() => {
		const base = new Map<number, number>();
		return visible.map((s, i) =>
			times.map((t) => {
				const v = valueAt[i].get(t);
				if (v === undefined) return null;
				const low = stacked ? (base.get(t) ?? 0) : 0;
				const high = low + v;
				if (stacked) base.set(t, high);
				return [t, low, high] as [number, number, number];
			})
		);
	});

	const yMax = $derived(
		max ??
			niceMax(
				Math.max(
					0,
					...layers.flatMap((layer) => layer.map((p) => (p ? p[2] : 0))),
					...thresholds.map((t) => t.value)
				) * 1.05
			)
	);
	const tMin = $derived(times[0] ?? 0);
	const tMax = $derived(times[times.length - 1] ?? 1);
	const plotW = $derived(Math.max(10, width - PAD.left - PAD.right));
	const plotH = $derived(height - PAD.top - PAD.bottom);

	const x = (t: number) => PAD.left + (tMax === tMin ? 0 : ((t - tMin) / (tMax - tMin)) * plotW);
	const y = (v: number) => {
		const clamped = Math.min(yMax, Math.max(min, v));
		return PAD.top + plotH - ((clamped - min) / (yMax - min || 1)) * plotH;
	};

	/** Chemin SVG en sautant les trous (valeurs absentes) */
	function linePath(layer: ([number, number, number] | null)[]) {
		let d = '';
		let pen = false;
		for (const p of layer) {
			if (!p) {
				pen = false;
				continue;
			}
			d += `${pen ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[2]).toFixed(1)}`;
			pen = true;
		}
		return d;
	}

	function areaPath(layer: ([number, number, number] | null)[]) {
		const segments: [number, number, number][][] = [];
		let current: [number, number, number][] = [];
		for (const p of layer) {
			if (p) current.push(p);
			else if (current.length) {
				segments.push(current);
				current = [];
			}
		}
		if (current.length) segments.push(current);
		return segments
			.map((seg) => {
				const top = seg.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[2]).toFixed(1)}`);
				const bottom = [...seg].reverse().map((p) => `L${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`);
				return `${top.join('')}${bottom.join('')}Z`;
			})
			.join('');
	}

	const yTicks = $derived([0, 0.25, 0.5, 0.75, 1].map((f) => min + f * (yMax - min)));
	const xTicks = $derived.by(() => {
		if (times.length < 2) return [];
		const n = Math.max(2, Math.min(6, Math.floor(plotW / 110)));
		return Array.from({ length: n }, (_, i) => tMin + ((tMax - tMin) * i) / (n - 1));
	});
	const spansDays = $derived(tMax - tMin > 20 * 3600);

	const hoverIndex = $derived.by(() => {
		if (hoverX === null || times.length === 0) return null;
		const t = tMin + ((hoverX - PAD.left) / plotW) * (tMax - tMin);
		let best = 0;
		for (let i = 1; i < times.length; i++) {
			if (Math.abs(times[i] - t) < Math.abs(times[best] - t)) best = i;
		}
		return best;
	});

	const tooltip = $derived.by(() => {
		if (hoverIndex === null) return null;
		const t = times[hoverIndex];
		const rows = visible
			.map((s, i) => ({ name: s.name, color: s.color, value: valueAt[i].get(t) }))
			.filter((r) => r.value !== undefined)
			.sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
		return { t, left: x(t), rows };
	});

	function onMove(event: PointerEvent) {
		const rect = (event.currentTarget as SVGElement).getBoundingClientRect();
		const px = event.clientX - rect.left;
		hoverX = px >= PAD.left && px <= PAD.left + plotW ? px : null;
	}

	function toggle(name: string) {
		const next = new Set(hidden);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		hidden = next;
	}
</script>

<div class="chart" bind:clientWidth={width}>
	{#if series.every((s) => s.points.length === 0)}
		<div class="empty" style:height="{height}px">{empty}</div>
	{:else}
		<svg
			{width}
			{height}
			role="img"
			aria-label="Graphique"
			onpointermove={onMove}
			onpointerleave={() => (hoverX = null)}
		>
			<defs>
				{#each visible as s, i (s.name)}
					<linearGradient id="g-{uid}-{i}" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0%" stop-color={s.color} stop-opacity={stacked ? 0.55 : 0.28} />
						<stop offset="100%" stop-color={s.color} stop-opacity={stacked ? 0.25 : 0} />
					</linearGradient>
				{/each}
			</defs>

			{#each yTicks as tick}
				<line class="grid" x1={PAD.left} x2={PAD.left + plotW} y1={y(tick)} y2={y(tick)} />
				<text class="axis" x={PAD.left - 8} y={y(tick)} text-anchor="end" dominant-baseline="middle">
					{format(tick)}
				</text>
			{/each}
			{#each thresholds as th}
				<line class="threshold {th.tone ?? 'muted'}" x1={PAD.left} x2={PAD.left + plotW} y1={y(th.value)} y2={y(th.value)} />
				<text class="threshold-label" x={PAD.left + plotW - 4} y={y(th.value) - 5} text-anchor="end">{th.label}</text>
			{/each}
			{#each xTicks as tick}
				<text class="axis" x={x(tick)} y={height - 6} text-anchor="middle">
					{timeLabel ? timeLabel(tick) : spansDays ? `${day(tick * 1000)} ${clock(tick * 1000)}` : clock(tick * 1000)}
				</text>
			{/each}

			{#each visible as s, i (s.name)}
				<path d={areaPath(layers[i])} fill="url(#g-{uid}-{i})" />
				<path d={linePath(layers[i])} fill="none" stroke={s.color} stroke-width="1.8" stroke-linejoin="round" />
			{/each}

			{#if tooltip}
				<line class="cursor" x1={tooltip.left} x2={tooltip.left} y1={PAD.top} y2={PAD.top + plotH} />
				{#each visible as s, i (s.name)}
					{@const p = layers[i][hoverIndex ?? 0]}
					{#if p}
						<circle cx={x(p[0])} cy={y(p[2])} r="3.5" fill={s.color} class="dot" />
					{/if}
				{/each}
			{/if}
		</svg>

		{#if tooltip && tooltip.rows.length}
			<div
				class="tooltip"
				style:left="{Math.min(tooltip.left + 12, width - 220)}px"
				style:top="{PAD.top}px"
			>
				<div class="tooltip-time">{timeLabel ? timeLabel(tooltip.t) : spansDays ? `${day(tooltip.t * 1000)} ${clock(tooltip.t * 1000)}` : clock(tooltip.t * 1000)}</div>
				{#each tooltip.rows.slice(0, 8) as row}
					<div class="tooltip-row">
						<span class="swatch" style:background={row.color}></span>
						<span class="tooltip-name">{row.name}</span>
						<span class="tooltip-value">{format(row.value ?? 0)}</span>
					</div>
				{/each}
			</div>
		{/if}

		<div class="legend">
			{#each colored as s (s.name)}
				<button
					class="legend-item"
					class:off={hidden.has(s.name)}
					onclick={() => toggle(s.name)}
					title="Afficher / masquer"
				>
					<span class="swatch" style:background={s.color}></span>{s.name}
				</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.chart {
		position: relative;
		width: 100%;
		min-width: 0;
	}
	svg {
		display: block;
		touch-action: none;
	}
	.grid {
		stroke: var(--grid);
		stroke-width: 1;
	}
	.axis {
		fill: var(--text-faint);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}
	.threshold {
		stroke-width: 1.5;
		stroke-dasharray: 6 4;
		stroke: var(--text-faint);
	}
	.threshold.ok {
		stroke: var(--ok);
	}
	.threshold.warn {
		stroke: var(--warn);
	}
	.threshold.crit {
		stroke: var(--crit);
	}
	.threshold-label {
		fill: var(--text-muted);
		font-size: 11px;
		font-weight: 600;
		paint-order: stroke;
		stroke: var(--surface);
		stroke-width: 3px;
	}
	.cursor {
		stroke: var(--text-faint);
		stroke-dasharray: 3 3;
	}
	.dot {
		stroke: var(--surface);
		stroke-width: 2;
	}
	.empty {
		display: grid;
		place-items: center;
		color: var(--text-faint);
		font-size: 13px;
		border: 1px dashed var(--border);
		border-radius: 10px;
	}
	.tooltip {
		position: absolute;
		pointer-events: none;
		min-width: 180px;
		max-width: 220px;
		padding: 8px 10px;
		background: var(--surface-raised);
		border: 1px solid var(--border);
		border-radius: 10px;
		box-shadow: var(--shadow);
		font-size: 12px;
		z-index: 2;
	}
	.tooltip-time {
		color: var(--text-faint);
		margin-bottom: 4px;
	}
	.tooltip-row {
		display: flex;
		align-items: center;
		gap: 6px;
		line-height: 1.6;
	}
	.tooltip-name {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tooltip-value {
		font-variant-numeric: tabular-nums;
		font-weight: 600;
	}
	.swatch {
		width: 8px;
		height: 8px;
		border-radius: 3px;
		flex: none;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		margin-top: 6px;
		padding-left: 56px;
	}
	.legend-item {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 2px 0;
		background: none;
		border: none;
		color: var(--text-muted);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.legend-item:hover {
		color: var(--text);
	}
	.legend-item.off {
		opacity: 0.35;
	}
</style>
