<script lang="ts">
	import type { Point } from '#lib/types.ts';

	interface Props {
		points: Point[];
		color?: string;
		height?: number;
		/** Valeur maximale de l'axe (sinon le maximum des points) */
		max?: number;
	}

	let { points, color = 'var(--c1)', height = 36, max }: Props = $props();

	let width = $state(160);
	const id = `spark-${Math.random().toString(36).slice(2, 9)}`;

	const path = $derived.by(() => {
		if (points.length < 2) return { line: '', area: '' };
		const t0 = points[0][0];
		const t1 = points[points.length - 1][0];
		const top = max ?? Math.max(...points.map((p) => p[1]), 1e-9);
		const coords = points.map(([t, v]) => [
			((t - t0) / (t1 - t0 || 1)) * width,
			height - 2 - (Math.min(v, top) / top) * (height - 4)
		]);
		const line = coords.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
		return { line, area: `${line}L${width},${height}L0,${height}Z` };
	});
</script>

<div class="spark" bind:clientWidth={width} style:height="{height}px">
	{#if path.line}
		<svg {width} {height} aria-hidden="true">
			<defs>
				<linearGradient {id} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0%" stop-color={color} stop-opacity="0.35" />
					<stop offset="100%" stop-color={color} stop-opacity="0" />
				</linearGradient>
			</defs>
			<path d={path.area} fill="url(#{id})" />
			<path d={path.line} fill="none" stroke={color} stroke-width="1.5" stroke-linejoin="round" />
		</svg>
	{/if}
</div>

<style>
	.spark {
		width: 100%;
		min-width: 0;
	}
	svg {
		display: block;
	}
</style>
