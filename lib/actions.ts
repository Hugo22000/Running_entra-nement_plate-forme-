"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { generateTrainingPlan } from "@/lib/plan-generator.mjs";
import type { PlanPhase, SessionType } from "@/app/generated/prisma/enums";
import type { Prisma } from "@/app/generated/prisma/client";

interface GeneratedSession {
  type: string;
  dayOfWeek: number;
  distanceKm: number;
  steps: Prisma.InputJsonValue;
}

interface GeneratedWeek {
  weekNumber: number;
  phase: string;
  isDeload: boolean;
  targetVolumeKm: number;
  sessions: GeneratedSession[];
}

interface GeneratedPlan {
  totalWeeks: number;
  weeks: GeneratedWeek[];
}

const RACE_DISTANCE_M: Record<string, number> = {
  TEN_K: 10000,
  HALF_MARATHON: 21097,
  MARATHON: 42195,
};

function parsePaceToSeconds(pace: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(pace.trim());
  if (!match) return null;
  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  return minutes * 60 + seconds;
}

export async function createTrainingPlan(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  const raceDistance = String(formData.get("raceDistance") ?? "");
  const customDistanceM = Number(formData.get("customDistanceM") ?? 0);
  const raceDate = String(formData.get("raceDate") ?? "");
  const sessionsPerWeek = Number(formData.get("sessionsPerWeek") ?? 0);
  const thresholdPace = String(formData.get("thresholdPace") ?? "");
  const startVolumeKm = Number(formData.get("startVolumeKm") ?? 0);
  const peakVolumeKm = Number(formData.get("peakVolumeKm") ?? 0);

  const thresholdPaceSecPerKm = parsePaceToSeconds(thresholdPace);

  const errors: string[] = [];
  if (!email.includes("@")) errors.push("email invalide");
  if (!name) errors.push("nom du plan requis");
  if (!["TEN_K", "HALF_MARATHON", "MARATHON", "CUSTOM"].includes(raceDistance)) {
    errors.push("distance de course invalide");
  }
  if (raceDistance === "CUSTOM" && (!customDistanceM || customDistanceM <= 0)) {
    errors.push("distance personnalisée requise");
  }
  if (!raceDate || Number.isNaN(new Date(raceDate).getTime())) {
    errors.push("date de course invalide");
  } else if (new Date(raceDate).getTime() <= Date.now()) {
    errors.push("la date de course doit être dans le futur");
  }
  if (!Number.isInteger(sessionsPerWeek) || sessionsPerWeek < 2 || sessionsPerWeek > 6) {
    errors.push("nombre de séances par semaine invalide (entre 2 et 6)");
  }
  if (!thresholdPaceSecPerKm) errors.push("allure seuil invalide (format mm:ss)");
  if (!startVolumeKm || startVolumeKm <= 0) errors.push("volume de départ invalide");
  if (!peakVolumeKm || peakVolumeKm <= startVolumeKm) {
    errors.push("le volume de pic doit être supérieur au volume de départ");
  }

  if (errors.length > 0) {
    redirect(`/?error=${encodeURIComponent(errors.join(", "))}`);
  }

  const user = await prisma.user.upsert({
    where: { email },
    update: { thresholdPaceSecPerKm },
    create: { email, thresholdPaceSecPerKm },
  });

  const startDate = new Date().toISOString();
  const generated = generateTrainingPlan({
    startDate,
    raceDate,
    sessionsPerWeek,
    thresholdPaceSecPerKm: thresholdPaceSecPerKm as number,
    startVolumeKm,
    peakVolumeKm,
  }) as GeneratedPlan;

  const distanceM = raceDistance === "CUSTOM" ? customDistanceM : RACE_DISTANCE_M[raceDistance];

  const plan = await prisma.trainingPlan.create({
    data: {
      userId: user.id,
      name,
      raceDistance: raceDistance as "TEN_K" | "HALF_MARATHON" | "MARATHON" | "CUSTOM",
      customDistanceM: raceDistance === "CUSTOM" ? distanceM : null,
      raceDate: new Date(raceDate),
      sessionsPerWeek,
      totalWeeks: generated.totalWeeks,
      weeks: {
        create: generated.weeks.map((week) => ({
          weekNumber: week.weekNumber,
          phase: week.phase as PlanPhase,
          isDeload: week.isDeload,
          targetVolumeKm: week.targetVolumeKm,
          sessions: {
            create: week.sessions.map((session) => ({
              dayOfWeek: session.dayOfWeek,
              type: session.type as SessionType,
              distanceKm: session.distanceKm,
              steps: session.steps,
            })),
          },
        })),
      },
    },
  });

  redirect(`/plans/${plan.id}`);
}
