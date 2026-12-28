import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { getLastLessonRoute, getProfile, getSummary, getUser, pathRoute, readStored, recordLastLessonRoute, resolveLessonTarget, startPreview, writeStored } from "../src/services/learningHub.js";
import { buildWebWorldLevels, canAccessWebWorldLevel } from "../src/data/webWorldLevels.js";

const storage = new Map();
const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) };
globalThis.localStorage = localStorage;
globalThis.window = { localStorage, dispatchEvent() {} };
beforeEach(() => storage.clear());

test("empty and invalid storage produce a usable new learner profile", () => {
  storage.set("codeland_current_user", "not-json");
  assert.equal(getUser(), null);
  assert.equal(getProfile().name, "Explorer");
  assert.equal(getSummary().xp, 0);
  assert.equal(getSummary().webPercent, 0);
  assert.equal(readStored("missing", 42), 42);
});

test("summaries combine existing lessons with Python and arena progress", () => {
  const user = { id: "learner-1" };
  writeStored("codeland_learning_progress_learner-1_html-foundations", { completedLessonIds: ["intro", "elements"], completedChallengeIds: ["first-page"], xp: 120 });
  writeStored("codeland_python_learner-1", [0, 1]);
  writeStored("codeland_practice_learner-1", [1, 2]);
  const summary = getSummary(user);
  assert.equal(summary.lessons, 4);
  assert.equal(summary.challenges, 3);
  assert.equal(summary.xp, 270);
  assert.equal(summary.pythonPercent, 40);
});

test("duplicate and invalid practice records cannot inflate rewards", () => {
  writeStored("codeland_python_guest", [0, 0, 1, -1, 9, "2"]);
  writeStored("codeland_practice_guest", [1, 1, 2, 0, 7, "3"]);
  const summary = getSummary();
  assert.equal(summary.lessons, 2);
  assert.equal(summary.challenges, 2);
  assert.equal(summary.xp, 150);
});

test("learner progress stays isolated between profiles", () => {
  writeStored("codeland_python_alex", [0, 1, 2, 3, 4]);
  assert.equal(getSummary({ id: "alex" }).completed, 1);
  assert.equal(getSummary({ id: "sam" }).lessons, 0);
});

test("saved world progress appears in the overview", () => {
  writeStored("codeland_web_world_progress_guest", { completedLevelIds: ["html-foundations"], levelProgress: { "html-foundations": 100 } });
  const summary = getSummary();
  assert.equal(summary.completed, 1);
  assert.equal(summary.webPercent, 20);
  assert.equal(summary.web[1].status, "current");
});

test("bad preferences fall back to accessible, valid defaults", () => {
  writeStored("codeland_profile_guest", { name: null, goal: 0, reducedMotion: "yes" });
  assert.equal(getProfile().name, "Explorer");
  assert.equal(getProfile().goal, 3);
  assert.equal(getProfile().reducedMotion, false);
});

test("preview sessions are separate and each learning path has its own route", () => {
  startPreview();
  assert.equal(getUser().id, "preview-student");
  assert.equal(getUser().isDemo, true);
  startPreview("organization");
  assert.equal(getUser().role, "organization");
  assert.equal(pathRoute("cpp-developer"), "/student/cpp-world");
  assert.equal(pathRoute("python-explorer"), "/student/python-world");
  assert.equal(pathRoute("web-creator"), "/student/world");
});

test("a session saved with an account type the site does not know counts as signed out", () => {
  localStorage.setItem("codeland_current_user", JSON.stringify({ id: "u1", role: "viewer" }));
  assert.equal(getUser(), null);
  localStorage.setItem("codeland_current_user", JSON.stringify({ id: "u1", role: "ORGANIZATION" }));
  assert.equal(getUser().id, "u1");
});

test("all Web World levels are open and non-sequential completion is preserved", () => {
  const initial = buildWebWorldLevels();
  assert.equal(initial[0].status, "current");
  assert.ok(initial.slice(1).every((level) => level.status === "available"));
  assert.ok(initial.every((level) => canAccessWebWorldLevel(undefined, level.id)));

  const nonSequential = buildWebWorldLevels({ completedLevelIds: ["css-styling"], levelProgress: {} });
  assert.equal(nonSequential[0].status, "current");
  assert.equal(nonSequential[1].status, "completed");
  assert.equal(nonSequential[2].status, "available");
});

test("last visited lesson route is tracked safely per student across all tracks", () => {
  const student = { id: "s1", role: "student" };
  assert.equal(resolveLessonTarget("/student/level/cpp-syntax-core")?.route, "/student/level/cpp-syntax-core");
  assert.equal(resolveLessonTarget("/student/level/javascript-core")?.pathName, "Web Creator");
  assert.equal(resolveLessonTarget("/student/algorithm-lab/algo-arrays")?.route, "/student/algorithm-lab/algo-arrays");
  assert.equal(resolveLessonTarget("/student/dashboard"), null);
  assert.equal(resolveLessonTarget("https://evil.example"), null);

  assert.equal(recordLastLessonRoute("/student/level/cpp-syntax-core", { id: "d1", role: "student", isDemo: true }), null);
  assert.equal(recordLastLessonRoute("/student/level/cpp-syntax-core", { id: "a1", role: "admin" }), null);

  recordLastLessonRoute("/student/level/cpp-memory-vault", student);
  assert.equal(getLastLessonRoute(student)?.route, "/student/level/cpp-memory-vault");
  assert.equal(getLastLessonRoute(student)?.levelTitle, "Memory Vault");

  recordLastLessonRoute("/student/algorithm-lab/algo-graphs", student);
  assert.equal(getLastLessonRoute(student)?.route, "/student/algorithm-lab/algo-graphs");
  assert.equal(getLastLessonRoute({ id: "other", role: "student" }), null);
});
