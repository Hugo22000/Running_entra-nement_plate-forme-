import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";

const PHASE_LABEL: Record<string, string> = {
  BASE: "Base",
  BUILD: "Développement",
  TAPER: "Affûtage",
};

const SESSION_TYPE_LABEL: Record<string, string> = {
  EASY_RUN: "Footing",
  LONG_RUN: "Sortie longue",
  SHORT_INTERVALS: "Fractionné court",
  LONG_INTERVALS: "Fractionné long",
  TEMPO: "Tempo",
  REST: "Repos",
};

const DAY_LABEL = ["", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

export default async function PlanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const plan = await prisma.trainingPlan.findUnique({
    where: { id },
    include: {
      weeks: {
        orderBy: { weekNumber: "asc" },
        include: {
          sessions: {
            orderBy: { dayOfWeek: "asc" },
          },
        },
      },
    },
  });

  if (!plan) notFound();

  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-black">
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-16">
        <header className="flex flex-col gap-2">
          <Link href="/" className="text-sm text-zinc-500 hover:underline">
            &larr; Nouveau plan
          </Link>
          <h1 className="text-3xl font-semibold tracking-tight text-black dark:text-zinc-50">
            {plan.name}
          </h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            {plan.totalWeeks} semaines · {plan.sessionsPerWeek} séances/semaine ·
            course le {new Date(plan.raceDate).toLocaleDateString("fr-FR")}
          </p>
        </header>

        <div className="flex flex-col gap-6">
          {plan.weeks.map((week) => (
            <section
              key={week.id}
              className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"
            >
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-medium text-black dark:text-zinc-50">
                  Semaine {week.weekNumber}
                </h2>
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {PHASE_LABEL[week.phase] ?? week.phase}
                </span>
                {week.isDeload && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                    Décharge
                  </span>
                )}
                <span className="ml-auto text-sm text-zinc-500">
                  {week.targetVolumeKm} km
                </span>
              </div>

              <ul className="flex flex-col gap-2">
                {week.sessions.map((session) => (
                  <li
                    key={session.id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-900"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-9 shrink-0 font-medium text-zinc-500">
                        {DAY_LABEL[session.dayOfWeek]}
                      </span>
                      <span className="text-black dark:text-zinc-50">
                        {SESSION_TYPE_LABEL[session.type] ?? session.type}
                      </span>
                      {session.distanceKm ? (
                        <span className="text-zinc-500">{session.distanceKm} km</span>
                      ) : null}
                    </div>
                    <a
                      href={`/api/sessions/${session.id}/fit`}
                      className="shrink-0 rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 hover:border-black hover:text-black dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-white dark:hover:text-white"
                    >
                      Télécharger .FIT
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
