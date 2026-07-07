import { createTrainingPlan } from "@/lib/actions";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-black">
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 py-16">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-black dark:text-zinc-50">
            Running Planner
          </h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            Génère un plan d&apos;entraînement course à pied personnalisé (10km,
            semi, marathon ou distance custom), exportable en fichiers .FIT
            pour import manuel dans Garmin Connect.
          </p>
        </header>

        {error && (
          <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
            {decodeURIComponent(error)}
          </div>
        )}

        <form
          action={createTrainingPlan}
          className="flex flex-col gap-5 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <Field label="Email" htmlFor="email">
            <input
              type="email"
              id="email"
              name="email"
              required
              placeholder="vous@example.com"
              className={inputClass}
            />
          </Field>

          <Field label="Nom du plan" htmlFor="name">
            <input
              type="text"
              id="name"
              name="name"
              required
              placeholder="Mon premier semi"
              className={inputClass}
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Distance de course" htmlFor="raceDistance">
              <select id="raceDistance" name="raceDistance" required className={inputClass} defaultValue="HALF_MARATHON">
                <option value="TEN_K">10 km</option>
                <option value="HALF_MARATHON">Semi-marathon</option>
                <option value="MARATHON">Marathon</option>
                <option value="CUSTOM">Distance personnalisée</option>
              </select>
            </Field>

            <Field label="Distance perso. (m)" htmlFor="customDistanceM">
              <input
                type="number"
                id="customDistanceM"
                name="customDistanceM"
                min={1}
                placeholder="ex: 15000"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Date de la course" htmlFor="raceDate">
              <input type="date" id="raceDate" name="raceDate" required className={inputClass} />
            </Field>

            <Field label="Séances / semaine" htmlFor="sessionsPerWeek">
              <input
                type="number"
                id="sessionsPerWeek"
                name="sessionsPerWeek"
                min={2}
                max={6}
                required
                defaultValue={4}
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Allure seuil (mm:ss / km)" htmlFor="thresholdPace">
            <input
              type="text"
              id="thresholdPace"
              name="thresholdPace"
              required
              pattern="\d{1,2}:[0-5]\d"
              placeholder="4:30"
              className={inputClass}
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Volume de départ (km/sem.)" htmlFor="startVolumeKm">
              <input
                type="number"
                id="startVolumeKm"
                name="startVolumeKm"
                min={1}
                step="0.5"
                required
                defaultValue={20}
                className={inputClass}
              />
            </Field>

            <Field label="Volume de pic (km/sem.)" htmlFor="peakVolumeKm">
              <input
                type="number"
                id="peakVolumeKm"
                name="peakVolumeKm"
                min={1}
                step="0.5"
                required
                defaultValue={50}
                className={inputClass}
              />
            </Field>
          </div>

          <button
            type="submit"
            className="mt-2 rounded-full bg-black px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
          >
            Générer mon plan
          </button>
        </form>
      </main>
    </div>
  );
}

const inputClass =
  "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-black outline-none focus:border-black dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:border-white";

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-zinc-700 dark:text-zinc-300">{label}</span>
      {children}
    </label>
  );
}
