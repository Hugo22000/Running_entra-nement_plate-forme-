import assert from "node:assert/strict";
import {
  generateTrainingPlan,
  sessionTemplate,
  splitPhases,
  PLAN_PHASES,
} from "../lib/plan-generator.mjs";

function testSplitPhases() {
  const { baseWeeks, buildWeeks, taperWeeks } = splitPhases(16);
  assert.equal(baseWeeks + buildWeeks + taperWeeks, 16);
  assert.ok(taperWeeks >= 2 && taperWeeks <= 3);
}

function testSessionTemplateCounts() {
  for (const n of [2, 3, 4, 5, 6]) {
    const template = sessionTemplate(n);
    assert.equal(template.length, n, `sessionTemplate(${n}) should have ${n} sessions`);
  }
  // Hors bornes : clampé entre 2 et 6
  assert.equal(sessionTemplate(1).length, 2);
  assert.equal(sessionTemplate(10).length, 6);
}

function testGeneratePlanShape() {
  const plan = generateTrainingPlan({
    startDate: "2026-01-05",
    raceDate: "2026-05-03", // ~17 semaines
    sessionsPerWeek: 4,
    thresholdPaceSecPerKm: 270, // 4:30/km
    startVolumeKm: 25,
    peakVolumeKm: 60,
  });

  assert.ok(plan.totalWeeks >= 16 && plan.totalWeeks <= 18);
  assert.equal(plan.weeks.length, plan.totalWeeks);

  for (const week of plan.weeks) {
    assert.equal(week.sessions.length, 4);
    assert.ok(Object.values(PLAN_PHASES).includes(week.phase));
    assert.ok(week.targetVolumeKm > 0);
  }

  const lastPhaseWeeks = plan.weeks.slice(-plan.phases.taperWeeks);
  assert.ok(lastPhaseWeeks.every((w) => w.phase === PLAN_PHASES.TAPER));

  const deloadWeeks = plan.weeks.filter((w) => w.isDeload);
  assert.ok(deloadWeeks.length > 0, "at least one deload week expected");
  for (const w of deloadWeeks) {
    assert.equal(w.weekNumber % 4, 0);
  }

  // Le volume de pic doit être proche du volume de pic demandé, pas dépassé de beaucoup
  const maxVolume = Math.max(...plan.weeks.map((w) => w.targetVolumeKm));
  assert.ok(maxVolume <= 61, `peak volume too high: ${maxVolume}`);
}

function testVolumeNeverNegative() {
  const plan = generateTrainingPlan({
    startDate: "2026-01-05",
    raceDate: "2026-01-26", // plan court, borne min 4 semaines
    sessionsPerWeek: 2,
    thresholdPaceSecPerKm: 300,
    startVolumeKm: 10,
    peakVolumeKm: 20,
  });
  assert.equal(plan.totalWeeks, 4);
  for (const week of plan.weeks) {
    assert.ok(week.targetVolumeKm > 0);
    for (const session of week.sessions) {
      assert.ok(session.distanceKm >= 0);
    }
  }
}

const tests = [
  testSplitPhases,
  testSessionTemplateCounts,
  testGeneratePlanShape,
  testVolumeNeverNegative,
];

let failed = 0;
for (const test of tests) {
  try {
    test();
    console.log(`ok - ${test.name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL - ${test.name}`);
    console.error(err);
  }
}

if (failed > 0) {
  console.error(`\n${failed}/${tests.length} test(s) failed`);
  process.exit(1);
} else {
  console.log(`\nAll ${tests.length} tests passed`);
}
