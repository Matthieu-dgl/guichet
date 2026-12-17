<script lang="ts">
	import { onMount } from 'svelte';
	import type { LogEntry, LogsResponse } from '#lib/types.ts';
	import { clockSeconds } from '#lib/format.ts';

	const LEVELS = [
		{ value: '', label: 'Tous' },
		{ value: 'warn', label: 'Avertissements' },
		{ value: 'error', label: 'Erreurs' }
	];

	let namespace = $state('guichet');
	let app = $state('');
	let level = $state('');
	let search = $state('');
	let live = $state(true);

	let entries = $state<LogEntry[]>([]);
	let namespaces = $state<string[]>([]);
	let apps = $state<string[]>([]);
	let error = $state('');
	let loading = $state(false);
	let expanded = $state(new Set<string>());

	const entryKey = (e: LogEntry, i: number) => `${e.ts}-${e.pod}-${i}`;

	async function load() {
		loading = true;
		const params = new URLSearchParams({ limit: '300', minutes: '30' });
		if (namespace) params.set('namespace', namespace);
		if (app) params.set('app', app);
		if (level) params.set('level', level);
		if (search.trim()) params.set('q', search.trim());
		try {
			const res = await fetch(`/api/logs?${params}`);
			const data = (await res.json()) as LogsResponse;
			entries = data.entries;
			namespaces = data.namespaces;
			apps = data.apps;
			error = data.error ?? '';
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
		} finally {
			loading = false;
		}
	}

	// Recharge quand un filtre change (la recherche attend la fin de la frappe)
	let debounce: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		void [namespace, app, level, search];
		clearTimeout(debounce);
		debounce = setTimeout(load, 300);
		return () => clearTimeout(debounce);
	});

	onMount(() => {
		const timer = setInterval(() => {
			if (live && !document.hidden) load();
		}, 5000);
		return () => clearInterval(timer);
	});

	function toggle(key: string) {
		const next = new Set(expanded);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		expanded = next;
	}

	const counts = $derived({
		error: entries.filter((e) => e.level === 'error').length,
		warn: entries.filter((e) => e.level === 'warn').length
	});
</script>

<div class="logs">
	<div class="toolbar">
		<label>
			<span>Namespace</span>
			<select bind:value={namespace}>
				<option value="">Tous</option>
				{#each namespaces as ns}<option value={ns}>{ns}</option>{/each}
			</select>
		</label>
		<label>
			<span>Application</span>
			<select bind:value={app}>
				<option value="">Toutes</option>
				{#each apps as a}<option value={a}>{a}</option>{/each}
			</select>
		</label>
		<div class="segmented" role="group" aria-label="Niveau">
			{#each LEVELS as l}
				<button class:active={level === l.value} onclick={() => (level = l.value)}>{l.label}</button>
			{/each}
		</div>
		<input class="search" type="search" placeholder="Rechercher dans les logs…" bind:value={search} />
		<button class="live" class:on={live} onclick={() => (live = !live)} title="Rafraîchissement toutes les 5 s">
			<span class="pulse"></span>{live ? 'En direct' : 'En pause'}
		</button>
	</div>

	<div class="summary">
		{entries.length} lignes (30 dernières minutes)
		{#if counts.error}<span class="badge crit">{counts.error} erreurs</span>{/if}
		{#if counts.warn}<span class="badge warn">{counts.warn} avertissements</span>{/if}
		{#if loading}<span class="spinner" aria-label="Chargement"></span>{/if}
	</div>

	{#if error}
		<div class="error">Loki ne répond pas : {error}</div>
	{/if}

	<div class="stream">
		{#each entries as entry, i (entryKey(entry, i))}
			{@const key = entryKey(entry, i)}
			<button class="line {entry.level}" class:open={expanded.has(key)} onclick={() => toggle(key)}>
				<span class="time">{clockSeconds(entry.ts)}</span>
				<span class="lvl">{entry.level === 'other' ? '' : entry.level}</span>
				<span class="src" title={entry.pod}>{entry.app || entry.pod}</span>
				<span class="msg">{entry.line}</span>
			</button>
		{:else}
			{#if !loading && !error}
				<div class="none">Aucun log ne correspond à ces filtres.</div>
			{/if}
		{/each}
	</div>
</div>

<style>
	.logs {
		display: grid;
		gap: 10px;
		min-width: 0;
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 10px;
	}
	label {
		display: grid;
		gap: 4px;
		font-size: 11px;
		color: var(--text-faint);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	select,
	.search {
		height: 32px;
		padding: 0 10px;
		background: var(--surface-sunken);
		border: 1px solid var(--border);
		border-radius: 8px;
		color: var(--text);
		font: inherit;
		font-size: 13px;
	}
	.search {
		flex: 1 1 220px;
		min-width: 160px;
	}
	.live {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 32px;
		padding: 0 12px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-sunken);
		color: var(--text-muted);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.live.on {
		color: var(--ok);
		border-color: color-mix(in srgb, var(--ok) 40%, transparent);
	}
	.pulse {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: currentColor;
	}
	.live.on .pulse {
		animation: pulse 1.6s infinite;
	}
	.summary {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12px;
		color: var(--text-faint);
	}
	.badge {
		padding: 1px 8px;
		border-radius: 999px;
		font-weight: 600;
	}
	.badge.crit {
		color: var(--crit);
		background: color-mix(in srgb, var(--crit) 14%, transparent);
	}
	.badge.warn {
		color: var(--warn);
		background: color-mix(in srgb, var(--warn) 14%, transparent);
	}
	.error {
		padding: 10px 12px;
		border-radius: 8px;
		color: var(--crit);
		background: color-mix(in srgb, var(--crit) 10%, transparent);
		font-size: 13px;
	}
	.stream {
		max-height: 460px;
		overflow: auto;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-sunken);
		font-family: var(--mono);
		font-size: 12px;
	}
	.line {
		display: grid;
		grid-template-columns: 64px 44px 110px minmax(0, 1fr);
		gap: 10px;
		width: 100%;
		padding: 4px 12px;
		border: none;
		border-bottom: 1px solid var(--border-faint);
		border-left: 3px solid transparent;
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.line:hover {
		background: var(--hover);
	}
	.line.error {
		border-left-color: var(--crit);
	}
	.line.warn {
		border-left-color: var(--warn);
	}
	.time {
		color: var(--text-faint);
		font-variant-numeric: tabular-nums;
	}
	.lvl {
		text-transform: uppercase;
		font-size: 10px;
		font-weight: 700;
		color: var(--text-faint);
		padding-top: 1px;
	}
	.error .lvl {
		color: var(--crit);
	}
	.warn .lvl {
		color: var(--warn);
	}
	.info .lvl {
		color: var(--c1);
	}
	.src {
		color: var(--c4);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.msg {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.line.open .msg {
		white-space: pre-wrap;
		word-break: break-word;
	}
	.none {
		padding: 24px;
		text-align: center;
		color: var(--text-faint);
		font-family: var(--sans);
	}
	.spinner {
		width: 12px;
		height: 12px;
		border: 2px solid var(--border);
		border-top-color: var(--c1);
		border-radius: 50%;
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes pulse {
		0% {
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--ok) 60%, transparent);
		}
		70% {
			box-shadow: 0 0 0 6px transparent;
		}
		100% {
			box-shadow: 0 0 0 0 transparent;
		}
	}
	@media (max-width: 640px) {
		.line {
			grid-template-columns: 58px minmax(0, 1fr);
		}
		.lvl,
		.src {
			display: none;
		}
	}
</style>
