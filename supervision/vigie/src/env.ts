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
	},
	CONTROL_NAMESPACES: {
		description: 'Namespaces dont Vigie peut piloter les workloads (séparés par des virgules)',
		schema: (value) => value || 'guichet'
	},
	KUBE_API_URL: {
		description: 'API Kubernetes hors du cluster (développement) ; dans le cluster : compte de service',
		schema: (value) => value || ''
	},
	KUBE_TOKEN: {
		description: 'Jeton d’accès à KUBE_API_URL (développement)',
		schema: (value) => value || ''
	}
});
