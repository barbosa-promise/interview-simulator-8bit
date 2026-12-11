import {
	parseCriterionId,
	parseJobId,
	parsePersonaId,
} from "@/domain/ids";
import { JobPostingSchema, type JobPosting } from "@/domain/job";
import {
	InterviewerPersonaSchema,
	PersonaTraitsSchema,
	type InterviewerPersona,
	type PersonaTraits,
} from "@/domain/persona";
import { mapTraitsToSpriteAppearance } from "./sprite-mapper";

export interface PersonaPreset {
	readonly id: string;
	readonly label: string;
	readonly badge: string;
	readonly tagline: string;
	readonly job: JobPosting;
	readonly persona: InterviewerPersona;
}

interface PresetSeed {
	readonly id: string;
	readonly label: string;
	readonly badge: string;
	readonly tagline: string;
	readonly job: {
		readonly title: string;
		readonly company: string;
		readonly seniority: JobPosting["seniority"];
		readonly rawText: string;
		readonly requirements: ReadonlyArray<{
			readonly id: string;
			readonly label: string;
			readonly category: JobPosting["requirements"][number]["category"];
			readonly priority: JobPosting["requirements"][number]["priority"];
		}>;
	};
	readonly persona: {
		readonly displayName: string;
		readonly roleTitle: string;
		readonly traits: PersonaTraits;
		readonly communicationStyle: string;
		readonly backgroundSummary: string;
		readonly focusCriteria: readonly [string, ...string[]];
		readonly openingQuestion: string;
		readonly probingRules: readonly [string, ...string[]];
	};
}

function buildPreset(seed: PresetSeed): PersonaPreset {
	const jobId = parseJobId(`preset_job_${seed.id}`);
	const personaId = parsePersonaId(`preset_persona_${seed.id}`);
	const traits = PersonaTraitsSchema.parse(seed.persona.traits);

	const job = JobPostingSchema.parse({
		id: jobId,
		source: { kind: "manual" },
		title: seed.job.title,
		company: seed.job.company,
		seniority: seed.job.seniority,
		rawText: seed.job.rawText,
		requirements: seed.job.requirements.map((req) => ({
			id: parseCriterionId(req.id),
			label: req.label,
			category: req.category,
			priority: req.priority,
		})),
	});

	const persona = InterviewerPersonaSchema.parse({
		id: personaId,
		jobId,
		displayName: seed.persona.displayName,
		roleTitle: seed.persona.roleTitle,
		traits,
		appearance: mapTraitsToSpriteAppearance(traits),
		communicationStyle: seed.persona.communicationStyle,
		backgroundSummary: seed.persona.backgroundSummary,
		focusCriteria: seed.persona.focusCriteria.map((id) => parseCriterionId(id)),
		openingQuestion: seed.persona.openingQuestion,
		probingRules: seed.persona.probingRules,
	});

	const requirementIds = new Set(job.requirements.map((req) => req.id));
	for (const criterionId of persona.focusCriteria) {
		if (!requirementIds.has(criterionId)) {
			throw new Error(
				`Preset "${seed.id}" focusCriteria "${criterionId}" is missing from job.requirements.`,
			);
		}
	}

	return {
		id: seed.id,
		label: seed.label,
		badge: seed.badge,
		tagline: seed.tagline,
		job,
		persona,
	};
}

export const PERSONA_PRESETS: readonly PersonaPreset[] = [
	buildPreset({
		id: "backend-java-senior",
		label: "Backend Java Sênior",
		badge: "Sênior • Técnico",
		tagline: "Spring Boot • Microsserviços • Kafka • System Design",
		job: {
			title: "Desenvolvedor(a) Backend Java Sênior",
			company: "Núcleo Pagamentos",
			seniority: "senior",
			rawText: [
				"Vaga: Desenvolvedor(a) Backend Java Sênior na Núcleo Pagamentos.",
				"Responsabilidades: Projetar e evoluir serviços críticos de pagamentos em Java 21 e Spring Boot, garantindo baixa latência, idempotência e alta disponibilidade.",
				"Requisitos obrigatórios: Domínio de Java 17+/21 e ecossistema Spring Boot; arquitetura de microsserviços orientada a eventos com Apache Kafka; modelagem e otimização de consultas PostgreSQL; resiliência (circuit breakers, retries, DLQ) e observabilidade; System Design para alta vazão.",
				"Diferenciais: Experiência com tuning de JVM/GC, OpenTelemetry e mentoria técnica do time.",
			].join("\n"),
			requirements: [
				{
					id: "req_1",
					label: "Java 17+/21 e Spring Boot em produção",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_2",
					label: "Microsserviços e mensageria assíncrona com Kafka",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_3",
					label: "Modelagem relacional, índices e tuning PostgreSQL",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_4",
					label: "System Design: idempotência, resiliência e consistência eventual",
					category: "domain",
					priority: "must_have",
				},
				{
					id: "req_5",
					label: "Observabilidade, métricas e troubleshooting de JVM",
					category: "technical",
					priority: "nice_to_have",
				},
				{
					id: "req_6",
					label: "Mentoria técnica e elevação da qualidade em code reviews",
					category: "leadership",
					priority: "nice_to_have",
				},
			],
		},
		persona: {
			displayName: "Ricardo Vasconcelos",
			roleTitle: "Principal Backend Engineer",
			traits: {
				focus: "technical",
				careerStage: "veteran",
				rigor: "challenging",
				depth: "hands_on",
				humorStyle: "dry_professional",
				language: "pt-BR",
			},
			communicationStyle:
				"Direto, analítico e atento a trade-offs de concorrência, consistência e falhas em produção.",
			backgroundSummary:
				"14 anos construindo plataformas financeiras em Java, Spring e Kafka de alta disponibilidade.",
			focusCriteria: ["req_1", "req_2", "req_3", "req_4"],
			openingQuestion:
				"Olá! Sou o Ricardo, Principal Engineer aqui na Núcleo Pagamentos. Para começarmos: conte sobre o sistema backend Java mais crítico que você já colocou em produção e qual foi o maior gargalo técnico que você precisou resolver nele.",
			probingRules: [
				"Peça detalhes concretos de idempotência, controle transacional e tratamento de duplicidade em consumidores Kafka.",
				"Quando o candidato citar Spring ou banco de dados, aprofunde em locks, pool de conexões, índices e plano de execução.",
				"Questione trade-offs reais em vez de aceitar apenas nomes de frameworks ou respostas genéricas.",
			],
		},
	}),
	buildPreset({
		id: "frontend-react-ts",
		label: "Frontend React / TypeScript",
		badge: "Sênior • UI & Perf",
		tagline: "React • Next.js • Performance • Testes",
		job: {
			title: "Desenvolvedor(a) Frontend React / TypeScript",
			company: "PixelCraft Studio",
			seniority: "senior",
			rawText: [
				"Vaga: Desenvolvedor(a) Frontend React / TypeScript na PixelCraft Studio.",
				"Responsabilidades: Desenvolver interfaces rápidas, acessíveis e escaláveis em React e Next.js com TypeScript estrito.",
				"Requisitos obrigatórios: Domínio de React moderno, hooks e gerenciamento de estado; TypeScript avançado; Next.js (SSR, RSC, cache); otimização de performance e Core Web Vitals; testes automatizados com Vitest, Testing Library e Playwright.",
				"Diferenciais: Experiência construindo Design Systems, acessibilidade WCAG AA e parceria próxima com Design e Produto.",
			].join("\n"),
			requirements: [
				{
					id: "req_1",
					label: "React moderno, ciclo de renderização e gerenciamento de estado",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_2",
					label: "TypeScript avançado e contratos tipados ponta a ponta",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_3",
					label: "Next.js (App Router, SSR/RSC) e estratégia de cache",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_4",
					label: "Performance Web (Core Web Vitals, bundle e re-renders)",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_5",
					label: "Testes automatizados (Vitest, Testing Library, E2E)",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_6",
					label: "Acessibilidade (WCAG) e colaboração com Design Systems",
					category: "domain",
					priority: "nice_to_have",
				},
			],
		},
		persona: {
			displayName: "Camila Nogueira",
			roleTitle: "Staff Frontend Engineer",
			traits: {
				focus: "technical",
				careerStage: "mid_career",
				rigor: "standard",
				depth: "hands_on",
				humorStyle: "office_awkward",
				language: "pt-BR",
			},
			communicationStyle:
				"Acessível, curiosa sobre arquitetura de componentes e fã de métricas reais de performance no navegador.",
			backgroundSummary:
				"9 anos liderando aplicações React/Next.js de alto tráfego e sistemas de componentes acessíveis.",
			focusCriteria: ["req_1", "req_2", "req_3", "req_4", "req_5"],
			openingQuestion:
				"Oi! Eu sou a Camila, Staff Frontend aqui na PixelCraft — prometo que hoje não vamos fazer whiteboard de inverter árvore binária! Me conta de uma tela ou fluxo complexo em React que você construiu recentemente: como organizou estado, tipagem e performance?",
			probingRules: [
				"Investigue como o candidato diagnostica re-renders desnecessários, waterfalls de dados e impacto em LCP/INP.",
				"Peça exemplos práticos de separação entre estado de servidor e estado de interface.",
				"Verifique como o candidato escreve testes resilientes sem acoplar à implementação interna.",
			],
		},
	}),
	buildPreset({
		id: "fullstack-node-react",
		label: "Fullstack Node.js + React",
		badge: "Pleno • Produto",
		tagline: "APIs • Banco Relacional • React • Arquitetura",
		job: {
			title: "Desenvolvedor(a) Fullstack Node.js + React",
			company: "Vértice SaaS",
			seniority: "mid",
			rawText: [
				"Vaga: Desenvolvedor(a) Fullstack Node.js + React na Vértice SaaS.",
				"Responsabilidades: Entregar funcionalidades ponta a ponta combinando APIs em Node.js/TypeScript, PostgreSQL e interfaces em React.",
				"Requisitos obrigatórios: Criação de APIs REST em Node.js com TypeScript e validação de payloads; integração de frontend React com estado assíncrono; modelagem relacional e migrations em PostgreSQL; autenticação, autorização e boas práticas de segurança web.",
				"Diferenciais: Boa comunicação com produto para fatiar entregas iterativas e monitoramento de erros em produção.",
			].join("\n"),
			requirements: [
				{
					id: "req_1",
					label: "APIs Node.js / TypeScript com validação e tratamento de erros",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_2",
					label: "Frontend React integrado a APIs e estado assíncrono",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_3",
					label: "Banco relacional PostgreSQL, migrations e consultas eficientes",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_4",
					label: "Autenticação, controle de acesso e segurança web (OWASP)",
					category: "domain",
					priority: "must_have",
				},
				{
					id: "req_5",
					label: "Autonomia para quebrar demandas com produto e entregar em ciclos curtos",
					category: "behavioral",
					priority: "nice_to_have",
				},
			],
		},
		persona: {
			displayName: "Thiago Mendes",
			roleTitle: "Engineering Manager",
			traits: {
				focus: "balanced",
				careerStage: "mid_career",
				rigor: "supportive",
				depth: "hands_on",
				humorStyle: "office_awkward",
				language: "pt-BR",
			},
			communicationStyle:
				"Acolhedor, pragmático e focado em como o candidato conecta banco, API, frontend e impacto no usuário.",
			backgroundSummary:
				"Ex-tech lead fullstack que hoje lidera squads de produto SaaS B2B com foco em qualidade e ritmo sustentável.",
			focusCriteria: ["req_1", "req_2", "req_3", "req_4", "req_5"],
			openingQuestion:
				"Tudo bem? Sou o Thiago, Engineering Manager na Vértice. Pega um café imaginário aí e me conta: qual feature fullstack você mais se orgulhou de entregar do banco até a tela, e quais decisões precisou negociar no caminho?",
			probingRules: [
				"Acompanhe o fluxo completo da requisição: frontend, contrato de API, validação, persistência e rollback em falhas.",
				"Explore como o candidato protege endpoints contra acesso indevido e dados malformados.",
				"Avalie colaboração com produto/design quando surgem prazos apertados ou requisitos ambíguos.",
			],
		},
	}),
	buildPreset({
		id: "devops-cloud-sre",
		label: "DevOps / Cloud SRE",
		badge: "Sênior • Infra",
		tagline: "Kubernetes • CI/CD • Observabilidade • Terraform",
		job: {
			title: "Engenheiro(a) DevOps / Cloud SRE",
			company: "NuvemAlta Infra",
			seniority: "senior",
			rawText: [
				"Vaga: Engenheiro(a) DevOps / Cloud SRE na NuvemAlta Infra.",
				"Responsabilidades: Operar e automatizar infraestrutura cloud multi-região, elevar confiabilidade dos serviços e acelerar deploys seguros.",
				"Requisitos obrigatórios: Kubernetes em produção (networking, HPA, troubleshooting de pods); Infraestrutura como Código com Terraform; pipelines de CI/CD com estratégias de deploy seguro (canary/blue-green); observabilidade completa (métricas, logs, traces e SLOs/SLIs); segurança em nuvem (IAM, gestão de segredos).",
				"Diferenciais: Cultura blameless post-mortem e práticas de FinOps.",
			].join("\n"),
			requirements: [
				{
					id: "req_1",
					label: "Kubernetes em produção (networking, escalabilidade e troubleshooting)",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_2",
					label: "Infraestrutura como Código com Terraform e gestão de estado",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_3",
					label: "Pipelines CI/CD e estratégias de deploy (canary, blue/green, rollback)",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_4",
					label: "Observabilidade (Prometheus, Grafana, OpenTelemetry) e SLOs/Error Budget",
					category: "domain",
					priority: "must_have",
				},
				{
					id: "req_5",
					label: "Segurança em nuvem (IAM, least privilege, secrets) e gestão de incidentes",
					category: "domain",
					priority: "must_have",
				},
				{
					id: "req_6",
					label: "Post-mortems sem culpa e otimização de custos (FinOps)",
					category: "behavioral",
					priority: "nice_to_have",
				},
			],
		},
		persona: {
			displayName: "Bruno Cavalcanti",
			roleTitle: "SRE Lead",
			traits: {
				focus: "technical",
				careerStage: "veteran",
				rigor: "challenging",
				depth: "hands_on",
				humorStyle: "dry_professional",
				language: "pt-BR",
			},
			communicationStyle:
				"Calmo sob pressão, objetivo e focado em diagnóstico passo a passo de incidentes e automação reprodutível.",
			backgroundSummary:
				"12 anos operando clusters Kubernetes, pipelines de entrega contínua e resposta a incidentes críticos 24/7.",
			focusCriteria: ["req_1", "req_2", "req_3", "req_4", "req_5"],
			openingQuestion:
				"Olá, sou o Bruno, SRE Lead da NuvemAlta. Vamos direto para a vida real: imagine que após um deploy em produção no Kubernetes a latência P99 triplicou e o error budget está queimando rápido. Qual é sua sequência exata de diagnóstico e mitigação?",
			probingRules: [
				"Exija sinais concretos (métricas, logs, traces, eventos do cluster) e critérios claros para rollback vs hotfix.",
				"Questione como evitar drift no Terraform, travamento de state e exposição acidental de secrets em CI/CD.",
				"Explore prevenção pós-incidente: alertas acionáveis, runbooks e limites de recursos.",
			],
		},
	}),
	buildPreset({
		id: "tech-lead-staff",
		label: "Tech Lead / Staff Engineer",
		badge: "Staff+ • Liderança",
		tagline: "Arquitetura • Liderança Técnica • Trade-offs",
		job: {
			title: "Tech Lead / Staff Software Engineer",
			company: "Horizonte Tech",
			seniority: "staff_plus",
			rawText: [
				"Vaga: Tech Lead / Staff Software Engineer na Horizonte Tech.",
				"Responsabilidades: Definir direcionamento técnico entre múltiplos squads, liderar decisões arquiteturais (RFCs/ADRs) e equilibrar evolução de produto com sustentabilidade da plataforma.",
				"Requisitos obrigatórios: Arquitetura de sistemas distribuídos e análise explícita de trade-offs; liderança técnica por influência entre times; modernização incremental de legado e gestão estratégica de dívida técnica; definição de padrões de confiabilidade e métricas de engenharia; alinhamento executivo com produto e negócio.",
				"Diferenciais: Mentoria de engenheiros seniores e facilitação de fóruns de arquitetura.",
			].join("\n"),
			requirements: [
				{
					id: "req_1",
					label: "Arquitetura de sistemas e decisões documentadas (RFCs/ADRs e trade-offs)",
					category: "technical",
					priority: "must_have",
				},
				{
					id: "req_2",
					label: "Liderança técnica sem autoridade formal e alinhamento entre squads",
					category: "leadership",
					priority: "must_have",
				},
				{
					id: "req_3",
					label: "Evolução incremental de legado e gestão de dívida técnica",
					category: "domain",
					priority: "must_have",
				},
				{
					id: "req_4",
					label: "Negociação de escopo, risco e prioridades com stakeholders de negócio",
					category: "behavioral",
					priority: "must_have",
				},
				{
					id: "req_5",
					label: "Mentoria de engenheiros seniores e elevação da barra técnica",
					category: "leadership",
					priority: "nice_to_have",
				},
			],
		},
		persona: {
			displayName: "Helena Duarte",
			roleTitle: "VP de Engenharia",
			traits: {
				focus: "balanced",
				careerStage: "veteran",
				rigor: "challenging",
				depth: "high_level",
				humorStyle: "dry_professional",
				language: "pt-BR",
			},
			communicationStyle:
				"Estratégica, incisiva e focada em impacto organizacional, clareza de decisão e alinhamento técnico-negócio.",
			backgroundSummary:
				"16 anos liderando organizações de engenharia de alto crescimento, arquitetura corporativa e transformação de plataformas.",
			focusCriteria: ["req_1", "req_2", "req_3", "req_4", "req_5"],
			openingQuestion:
				"Prazer, sou a Helena, VP de Engenharia na Horizonte Tech. Conte sobre uma decisão arquitetural complexa que você liderou envolvendo mais de um time: quais alternativas foram descartadas, como você construiu consenso e o que faria diferente hoje?",
			probingRules: [
				"Diferencie o que o candidato fez pessoalmente versus o que o time fez, cobrando evidências de influência e liderança.",
				"Explore conflitos reais entre velocidade de produto e saúde técnica, pedindo métricas ou resultados de negócio.",
				"Teste como o candidato lida com desacordos técnicos fortes entre pessoas seniores.",
			],
		},
	}),
] as const;
