const nf = (digits: number) =>
	new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

export const dash = '—';

export function number(value: number | null | undefined, digits = 1): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return dash;
	return nf(digits).format(value);
}

export function percent(value: number | null | undefined, digits = 0): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return dash;
	return `${nf(digits).format(value)} %`;
}

export function bytes(value: number | null | undefined): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return dash;
	const units = ['o', 'Ko', 'Mo', 'Go', 'To'];
	let v = value;
	let i = 0;
	while (Math.abs(v) >= 1024 && i < units.length - 1) {
		v /= 1024;
		i++;
	}
	return `${nf(v < 10 && i > 0 ? 1 : 0).format(v)} ${units[i]}`;
}

export function cores(value: number | null | undefined): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return dash;
	if (value < 1) return `${nf(0).format(value * 1000)} m`;
	return `${nf(2).format(value)} cœurs`;
}

export function rate(value: number | null | undefined, unit = '/s'): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return dash;
	const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
	return `${nf(digits).format(value)} ${unit}`;
}

export function ms(value: number | null | undefined): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return dash;
	if (value >= 1000) return `${nf(2).format(value / 1000)} s`;
	return `${nf(value >= 10 ? 0 : 1).format(value)} ms`;
}

export function duration(seconds: number | null | undefined): string {
	if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return dash;
	const d = Math.floor(seconds / 86400);
	const h = Math.floor((seconds % 86400) / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	if (d > 0) return `${d} j ${h} h`;
	if (h > 0) return `${h} h ${m} min`;
	return `${m} min`;
}

const timeFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const timeSecFmt = new Intl.DateTimeFormat('fr-FR', {
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit'
});
const dayFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' });

export const clock = (ms: number) => timeFmt.format(ms);
export const clockSeconds = (ms: number) => timeSecFmt.format(ms);
export const day = (ms: number) => dayFmt.format(ms);

/** Échelle « ronde » pour l'axe vertical d'un graphique */
export function niceMax(max: number): number {
	if (!Number.isFinite(max) || max <= 0) return 1;
	const exp = Math.pow(10, Math.floor(Math.log10(max)));
	const f = max / exp;
	const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
	return nice * exp;
}

export type Tone = 'ok' | 'warn' | 'crit' | 'muted';

export function tone(value: number | null | undefined, warn: number, crit: number): Tone {
	if (value === null || value === undefined || !Number.isFinite(value)) return 'muted';
	if (value >= crit) return 'crit';
	if (value >= warn) return 'warn';
	return 'ok';
}

/** Pourcentage de SLI : assez de décimales pour distinguer 99,9 de 99,95 */
export function sli(value: number | null | undefined): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return dash;
	const digits = value >= 99.9 ? 3 : value >= 99 ? 2 : 1;
	return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits }).format(value)} %`;
}

/** Débit en octets par seconde */
export function bytesRate(value: number | null | undefined): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return dash;
	return `${bytes(value)}/s`;
}

/** Nombre compact : 1 234, 12,3 k, 4,5 M */
export function compact(value: number | null | undefined): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return dash;
	return new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

/** Durée autorisée par un objectif (en %) sur une période (en secondes) */
export function allowedDowntime(objective: number, periodSeconds: number): string {
	const s = ((100 - objective) / 100) * periodSeconds;
	if (s < 60) return `${nf(0).format(s)} s`;
	if (s < 3600) {
		const m = Math.floor(s / 60);
		const rest = Math.round(s % 60);
		return rest ? `${m} min ${rest} s` : `${m} min`;
	}
	return duration(s);
}

/** Version courte d'une image : nom:tag sans le registre */
export function image(ref: string): string {
	const last = ref.split('/').pop() ?? ref;
	return last.split('@')[0];
}
