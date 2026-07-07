import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { encodeWorkoutFit, planStepsToFitSteps } from "@/lib/fit-encoder";

const SESSION_TYPE_LABEL: Record<string, string> = {
  EASY_RUN: "Footing",
  LONG_RUN: "Sortie longue",
  SHORT_INTERVALS: "Fractionne court",
  LONG_INTERVALS: "Fractionne long",
  TEMPO: "Tempo",
  REST: "Repos",
};

export async function GET(
  _req: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/fit">
) {
  const { id } = await ctx.params;

  const session = await prisma.session.findUnique({ where: { id } });
  if (!session) {
    return new Response("Session not found", { status: 404 });
  }

  const steps = planStepsToFitSteps(
    session.steps as Array<{
      label: string;
      distanceKm?: number;
      repeats?: number;
      workDistanceKm?: number;
      recoveryDurationSec?: number;
      targetPaceSecPerKm?: { min: number; max: number };
    }>
  );

  const workoutName = SESSION_TYPE_LABEL[session.type] ?? session.type;
  const fileBytes = encodeWorkoutFit({ name: workoutName, steps });

  return new Response(new Uint8Array(fileBytes), {
    headers: {
      "Content-Type": "application/vnd.ant.fit",
      "Content-Disposition": `attachment; filename="seance-${session.id}.fit"`,
      "Content-Length": String(fileBytes.length),
    },
  });
}
