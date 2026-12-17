import { defineEnvVars } from '@sveltejs/kit/env';

/** Adresses internes du cluster, lues au démarrage (modifiables par variables d'environnement) */
export const variables = defineEnvVars({
	PROMETHEUS_URL: {
		description: 'URL de l’API Prometheus',
		schema: (value) => value || 'http://prometheus-server.supervision.svc.cluster.local'
	},
	LOKI_URL: {
		description: 'URL de l’API Loki',
		schema: (value) => value || 'http://loki.supervision.svc.cluster.local:3100'
	}
});
