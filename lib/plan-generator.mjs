// Générateur de plan d'entraînement course à pied.
// Pur JS, sans dépendance externe, pour rester testable indépendamment de Next.js/Prisma.

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const SESSION_TYPES = {
  EASY_RUN: "EASY_RUN",
  LONG_RUN: "LONG_RUN",
  SHORT_INTERVALS: "SHORT_INTERVALS",
  LONG_INTERVALS: "LONG_INTERVALS",
  TEMPO: "TEMPO",
  REST: "REST",
};

export const PLAN_PHASES = {
  BASE: "BASE",
  BUILD: "BUILD",
  TAPER: "TAPER",
};

/**
 * Répartit les types de séance de la semaine selon le nombre de séances disponibles.
 * Les jours (1 = lundi ... 7 = dimanche) sont espacés pour laisser de la récupération
 * autour des séances qualitatives, la sortie longue est toujours placée le week-end.
 */
export function sessionTemplate(sessionsPerWeek) {
  const templates = {
    2: [
      { type: SESSION_TYPES.EASY_RUN, dayOfWeek: 3 },
      { type: SESSION_TYPES.LONG_RUN, dayOfWeek: 7 },
    ],
    3: [
      { type: SESSION_TYPES.EASY_RUN, dayOfWeek: 2 },
      { type: SESSION_TYPES.SHORT_INTERVALS, dayOfWeek: 4 },
      { type: SESSION_TYPES.LONG_RUN, dayOfWeek: 7 },
    ],
    4: [
      { type: SESSION_TYPES.EASY_RUN, dayOfWeek: 2 },
      { type: SESSION_TYPES.SHORT_INTERVALS, dayOfWeek: 3 },
      { type: SESSION_TYPES.TEMPO, dayOfWeek: 5 },
      { type: SESSION_TYPES.LONG_RUN, dayOfWeek: 7 },
    ],
    5: [
      { type: SESSION_TYPES.EASY_RUN, dayOfWeek: 1 },
      { type: SESSION_TYPES.SHORT_INTERVALS, dayOfWeek: 2 },
      { type: SESSION_TYPES.TEMPO, dayOfWeek: 4 },
      { type: SESSION_TYPES.EASY_RUN, dayOfWeek: 5 },
      { type: SESSION_TYPES.LONG_RUN, dayOfWeek: 7 },
    ],
    6: [
      { type: SESSION_TYPES.EASY_RUN, dayOfWeek: 1 },
      { type: SESSION_TYPES.SHORT_INTERVALS, dayOfWeek: 2 },
      { type: SESSION_TYPES.TEMPO, dayOfWeek: 3 },
      { type: SESSION_TYPES.EASY_RUN, dayOfWeek: 4 },
      { type: SESSION_TYPES.LONG_INTERVALS, dayOfWeek: 5 },
      { type: SESSION_TYPES.LONG_RUN, dayOfWeek: 7 },
    ],
  };

  const clamped = Math.min(6, Math.max(2, sessionsPerWeek));
  return templates[clamped];
}

/**
 * Calcule les allures cibles (sec/km) pour chaque type de séance à partir de
 * l'allure seuil (thresholdPaceSecPerKm). Plus le facteur est grand, plus l'allure est lente.
 */
export function computePaces(thresholdPaceSecPerKm) {
  const t = thresholdPaceSecPerKm;
  return {
    [SESSION_TYPES.EASY_RUN]: { min: Math.round(t * 1.2), max: Math.round(t * 1.35) },
    [SESSION_TYPES.LONG_RUN]: { min: Math.round(t * 1.15), max: Math.round(t * 1.3) },
    [SESSION_TYPES.TEMPO]: { min: Math.round(t * 1.0), max: Math.round(t * 1.05) },
    [SESSION_TYPES.SHORT_INTERVALS]: { min: Math.round(t * 0.88), max: Math.round(t * 0.95) },
    [SESSION_TYPES.LONG_INTERVALS]: { min: Math.round(t * 0.95), max: Math.round(t * 1.0) },
  };
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Construit les étapes détaillées (échauffement / corps de séance / récupération)
 * pour un type de séance donné, en fonction du volume cible de la semaine.
 */
export function buildSessionSteps(type, weekVolumeKm, paces) {
  const pace = paces[type];

  switch (type) {
    case SESSION_TYPES.REST:
      return [];

    case SESSION_TYPES.EASY_RUN: {
      const distanceKm = round1(weekVolumeKm * 0.18);
      return [
        { label: "Footing", distanceKm, targetPaceSecPerKm: pace },
      ];
    }

    case SESSION_TYPES.LONG_RUN: {
      const distanceKm = round1(weekVolumeKm * 0.3);
      return [
        { label: "Sortie longue", distanceKm, targetPaceSecPerKm: pace },
      ];
    }

    case SESSION_TYPES.TEMPO: {
      const workKm = round1(weekVolumeKm * 0.12);
      return [
        { label: "Échauffement", distanceKm: 2, targetPaceSecPerKm: paces[SESSION_TYPES.EASY_RUN] },
        { label: "Allure tempo", distanceKm: workKm, targetPaceSecPerKm: pace },
        { label: "Retour au calme", distanceKm: 1.5, targetPaceSecPerKm: paces[SESSION_TYPES.EASY_RUN] },
      ];
    }

    case SESSION_TYPES.SHORT_INTERVALS: {
      const repeats = 8;
      return [
        { label: "Échauffement", distanceKm: 2, targetPaceSecPerKm: paces[SESSION_TYPES.EASY_RUN] },
        {
          label: `${repeats} x 400m`,
          repeats,
          workDistanceKm: 0.4,
          recoveryDurationSec: 90,
          targetPaceSecPerKm: pace,
        },
        { label: "Retour au calme", distanceKm: 1.5, targetPaceSecPerKm: paces[SESSION_TYPES.EASY_RUN] },
      ];
    }

    case SESSION_TYPES.LONG_INTERVALS: {
      const repeats = 5;
      return [
        { label: "Échauffement", distanceKm: 2, targetPaceSecPerKm: paces[SESSION_TYPES.EASY_RUN] },
        {
          label: `${repeats} x 1000m`,
          repeats,
          workDistanceKm: 1,
          recoveryDurationSec: 120,
          targetPaceSecPerKm: pace,
        },
        { label: "Retour au calme", distanceKm: 1.5, targetPaceSecPerKm: paces[SESSION_TYPES.EASY_RUN] },
      ];
    }

    default:
      return [];
  }
}

function totalSessionDistanceKm(steps) {
  return round1(
    steps.reduce((sum, step) => {
      if (typeof step.distanceKm === "number") return sum + step.distanceKm;
      if (typeof step.workDistanceKm === "number" && typeof step.repeats === "number") {
        return sum + step.workDistanceKm * step.repeats;
      }
      return sum;
    }, 0)
  );
}

/**
 * Découpe le nombre total de semaines en 3 phases : base (~55%), build (le reste), taper (~15%, 2-3 sem).
 */
export function splitPhases(totalWeeks) {
  const taperWeeks = Math.min(3, Math.max(2, Math.round(totalWeeks * 0.15)));
  const baseWeeks = Math.max(1, Math.round((totalWeeks - taperWeeks) * (0.55 / 0.85)));
  const buildWeeks = Math.max(1, totalWeeks - taperWeeks - baseWeeks);

  return { baseWeeks, buildWeeks, taperWeeks };
}

/**
 * Génère la progression du volume hebdomadaire (en km) entre le volume de départ
 * et le volume de pic, avec une semaine de décharge tous les 4 blocs et une
 * réduction du volume pendant l'affûtage.
 */
export function buildVolumeProgression({ totalWeeks, startVolumeKm, peakVolumeKm, baseWeeks, buildWeeks, taperWeeks }) {
  const rampWeeks = baseWeeks + buildWeeks;
  const volumes = [];

  for (let w = 0; w < totalWeeks; w++) {
    const weekNumber = w + 1;
    const isTaper = w >= baseWeeks + buildWeeks;
    const isDeload = !isTaper && weekNumber % 4 === 0;

    let volumeKm;
    if (isTaper) {
      const taperIndex = w - rampWeeks; // 0-based within taper
      const taperRatio = taperWeeks <= 1 ? 0 : taperIndex / (taperWeeks - 1);
      // De ~80% du pic à ~40% du pic pendant l'affûtage
      volumeKm = peakVolumeKm * (0.8 - taperRatio * 0.4);
    } else {
      const rampRatio = rampWeeks <= 1 ? 1 : w / (rampWeeks - 1);
      volumeKm = startVolumeKm + (peakVolumeKm - startVolumeKm) * rampRatio;
    }

    if (isDeload) {
      volumeKm *= 0.7;
    }

    volumes.push({ volumeKm: round1(volumeKm), isDeload });
  }

  return volumes;
}

/**
 * Génère un plan complet : liste de semaines, chacune avec sa phase, son volume
 * cible et ses séances détaillées.
 */
export function generateTrainingPlan({
  startDate,
  raceDate,
  sessionsPerWeek,
  thresholdPaceSecPerKm,
  startVolumeKm,
  peakVolumeKm,
}) {
  const start = new Date(startDate);
  const race = new Date(raceDate);
  const totalWeeks = Math.max(4, Math.ceil((race.getTime() - start.getTime()) / (7 * MS_PER_DAY)));

  const { baseWeeks, buildWeeks, taperWeeks } = splitPhases(totalWeeks);
  const volumes = buildVolumeProgression({
    totalWeeks,
    startVolumeKm,
    peakVolumeKm,
    baseWeeks,
    buildWeeks,
    taperWeeks,
  });
  const paces = computePaces(thresholdPaceSecPerKm);
  const template = sessionTemplate(sessionsPerWeek);

  const weeks = volumes.map(({ volumeKm, isDeload }, index) => {
    const weekNumber = index + 1;
    const phase =
      index < baseWeeks
        ? PLAN_PHASES.BASE
        : index < baseWeeks + buildWeeks
          ? PLAN_PHASES.BUILD
          : PLAN_PHASES.TAPER;

    const sessions = template.map(({ type, dayOfWeek }) => {
      const steps = buildSessionSteps(type, volumeKm, paces);
      return {
        type,
        dayOfWeek,
        distanceKm: totalSessionDistanceKm(steps),
        steps,
      };
    });

    return {
      weekNumber,
      phase,
      isDeload,
      targetVolumeKm: volumeKm,
      sessions,
    };
  });

  return {
    totalWeeks,
    sessionsPerWeek,
    phases: { baseWeeks, buildWeeks, taperWeeks },
    weeks,
  };
}
