import type {
	JobPosting,
	JobRequirementPriority,
	JobSeniority,
} from "@/domain/job";

export interface RequirementsPreviewProps {
	job: JobPosting;
}

function formatSeniority(seniority: JobSeniority): string {
	switch (seniority) {
		case "junior":
			return "Júnior";
		case "mid":
			return "Pleno";
		case "senior":
			return "Sênior";
		case "staff_plus":
			return "Staff+";
		case "unknown":
			return "Não especificado";
		default: {
			const _exhaustive: never = seniority;
			return _exhaustive;
		}
	}
}

function priorityBadgeClass(priority: JobRequirementPriority): string {
	switch (priority) {
		case "must_have":
			return "border-amber-400 bg-amber-950/70 text-amber-200";
		case "nice_to_have":
			return "border-sky-400 bg-sky-950/70 text-sky-200";
		default: {
			const _exhaustive: never = priority;
			return _exhaustive;
		}
	}
}

function priorityLabel(priority: JobRequirementPriority): string {
	switch (priority) {
		case "must_have":
			return "Obrigatório";
		case "nice_to_have":
			return "Diferencial";
		default: {
			const _exhaustive: never = priority;
			return _exhaustive;
		}
	}
}

export function RequirementsPreview({ job }: RequirementsPreviewProps) {
	return (
		<section className="pixel-panel p-4 space-y-3">
			<div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-slate-700 pb-2">
				<div>
					<h2 className="font-pixel-display text-xs text-emerald-400 uppercase">
						Vaga Carregada
					</h2>
					<p className="text-2xl text-slate-100 mt-1">
						{job.title} <span className="text-slate-400">na</span> {job.company}
					</p>
				</div>
				<span className="border-2 border-slate-500 bg-slate-800 px-2.5 py-0.5 text-lg text-slate-200">
					Senioridade: {formatSeniority(job.seniority)}
				</span>
			</div>

			<div className="space-y-2">
				<p className="text-lg text-slate-300">
					Requisitos identificados ({job.requirements.length}):
				</p>
				<ul className="flex flex-wrap gap-2">
					{job.requirements.map((req) => (
						<li
							key={req.id}
							className={`border-2 px-2.5 py-1 text-lg flex items-center gap-2 ${priorityBadgeClass(
								req.priority,
							)}`}
						>
							<span className="text-xs font-pixel-display uppercase opacity-80">
								{priorityLabel(req.priority)}
							</span>
							<span>{req.label}</span>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}
