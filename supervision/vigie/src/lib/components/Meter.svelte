<script lang="ts">
	import { percent, tone } from '#lib/format.ts';

	interface Props {
		label: string;
		value: number | null; // %
		detail?: string;
		warn?: number;
		crit?: number;
	}

	let { label, value, detail = '', warn = 75, crit = 90 }: Props = $props();

	const level = $derived(tone(value, warn, crit));
</script>

<div class="meter">
	<div class="row">
		<span class="label">{label}</span>
		<span class="value {level}">{percent(value)}</span>
	</div>
	<div class="track" role="meter" aria-label={label} aria-valuenow={value ?? 0} aria-valuemin="0" aria-valuemax="100">
		<div class="fill {level}" style:width="{Math.min(100, Math.max(0, value ?? 0))}%"></div>
	</div>
	{#if detail}<div class="detail">{detail}</div>{/if}
</div>

<style>
	.meter {
		display: grid;
		gap: 5px;
	}
	.row {
		display: flex;
		justify-content: space-between;
		font-size: 12px;
	}
	.label {
		color: var(--text-muted);
	}
	.value {
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.track {
		height: 6px;
		border-radius: 999px;
		background: var(--track);
		overflow: hidden;
	}
	.fill {
		height: 100%;
		border-radius: inherit;
		transition: width 0.6s ease;
		background: var(--ok);
	}
	.fill.warn,
	.value.warn {
		--tone: var(--warn);
	}
	.fill.crit,
	.value.crit {
		--tone: var(--crit);
	}
	.fill.warn,
	.fill.crit {
		background: var(--tone);
	}
	.value.warn,
	.value.crit {
		color: var(--tone);
	}
	.detail {
		font-size: 11px;
		color: var(--text-faint);
	}
</style>
