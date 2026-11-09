import test from "node:test";
import assert from "node:assert/strict";

const { summarizeProgress, hasStarted, trackPercent } = await import("../src/services/progressSummary.js");

const response = {
  user: { totalXp: 195 },
  progress: [
    { levelId: "html-foundations", completedLessonIds: ["html-intro", "html-elements", "html-intro"], completedChallengeIds: [] },
    { levelId: "css-styling", completedLessonIds: ["css-intro"], completedChallengeIds: ["css-profile-card"] },
  ],
  practiceChallengesPassed: 1,
};

test("totals come from the server: XP, distinct lessons, and level + practice challenges", () => {
  assert.deepEqual(summarizeProgress(response), { totalXp: 195, lessons: 3, challenges: 2 });
});

test("missing data counts as zero", () => {
  assert.deepEqual(summarizeProgress(null), { totalXp: 0, lessons: 0, challenges: 0 });
  assert.deepEqual(summarizeProgress({ user: { totalXp: "x" }, progress: "none" }), { totalXp: 0, lessons: 0, challenges: 0 });
});

test("a student has started when they have level progress or XP", () => {
  assert.equal(hasStarted(response), true);
  assert.equal(hasStarted({ user: { totalXp: 25 }, progress: [] }), true);
  assert.equal(hasStarted({ user: { totalXp: 0 }, progress: [] }), false);
  assert.equal(hasStarted(null), false);
});

test("a track's % comes from the server's trackProgress", () => {
  const res = { trackProgress: [{ id: "web-creator", percent: 5 }, { id: "cpp-developer", percent: 140 }] };
  assert.equal(trackPercent(res, "web-creator"), 5);
  assert.equal(trackPercent(res, "cpp-developer"), 100);
  assert.equal(trackPercent(res, "algorithm-master"), 0);
  assert.equal(trackPercent(null, "web-creator"), 0);
});
