import test from "node:test";
import assert from "node:assert/strict";
import { mergeAuthoredLessons, buildVisualizationDocument, validateAuthoredBlocks, validateLessonHiddenTests, isAuthoredLesson, getAuthoredCodingTask, getAuthoredTaskLanguage, buildAuthoredProblemText, adaptAuthoredAlgorithmLesson, adaptAuthoredCourseLesson } from "../src/services/authoredLesson.js";

const builder = (slug, order, status = "published") => ({ id: "uuid-" + slug, slug, order, status, blocks: [{ type: "lesson-builder", version: 1 }] });

test("legacy curriculum stays identical without published builder lessons", () => {
  const base = [{ id: "a" }, { id: "b" }];
  assert.equal(mergeAuthoredLessons(base, [builder("draft", 1, "draft"), { id: "old-db" }]), base);
});
test("published lessons are inserted once without changing original units", () => {
  const base = [{ id: "first", order: 1 }, { id: "last", order: 3 }];
  const lesson = builder("new", 2);
  const merged = mergeAuthoredLessons(base, [lesson, lesson, builder("first", 1), builder("hidden", 2, "draft")]);
  assert.deepEqual(merged.map(item => item.id), ["first", "new", "last"]);
  assert.equal(merged[0], base[0]);
  assert.equal(merged[2], base[1]);
  assert.ok(isAuthoredLesson(merged[1]));
  assert.equal(mergeAuthoredLessons(merged, [builder("new", 2, "draft")]).length, 2);
});
test("custom visualizations are isolated and require explicit script activation", () => {
  const block = { html: "<div>Cube</div>", css: ".demo{transform:rotateY(45deg)}", javascript: "console.log('demo')" };
  const initial = buildVisualizationDocument(block);
  assert.match(initial, /script-src 'none'/);
  assert.match(initial, /connect-src 'none'/);
  assert.match(initial, /rotateY\(45deg\)/);
  assert.doesNotMatch(initial, /console\.log/);
  const interactive = buildVisualizationDocument(block, true);
  assert.match(interactive, /script-src 'unsafe-inline'/);
  assert.match(interactive, /console\.log/);
});
test("reject malformed content and invalid quiz answers", () => {
  assert.notEqual(validateAuthoredBlocks([]), "");
  assert.notEqual(validateAuthoredBlocks([{ id: "1", type: "quiz", question: "Q?", options: ["A", "B"], answer: 4 }]), "");
  assert.notEqual(validateAuthoredBlocks([{ id: "1", type: "text", content: 3 }]), "");
  assert.notEqual(validateAuthoredBlocks([{ id: "1", type: "practice", content: "" }]), "");
  assert.equal(validateAuthoredBlocks([{ id: "1", type: "text", content: "Explanation" }, { id: "2", type: "custom-visualization", html: "<div>3D</div>", css: ".demo{}" }]), "");
});

const task = {
  id: "task-1", type: "coding-task", title: "Find the path", language: "cpp",
  content: "Return the shortest path length.", starterCode: "int main() { /* TODO */ }",
  referenceCode: "int main() { return 0; }", sampleInput: "3", expectedOutput: "2",
  timeComplexity: "O(V+E)", spaceComplexity: "O(V)",
};

test("a graded lesson task needs a statement, starter and reference, with at most one task", () => {
  assert.equal(validateAuthoredBlocks([task]), "");
  assert.notEqual(validateAuthoredBlocks([{ ...task, referenceCode: "" }]), "");
  assert.notEqual(validateAuthoredBlocks([task, { ...task, id: "task-2" }]), "");
  assert.notEqual(validateAuthoredBlocks([{ ...task, language: "invalid" }]), "");
  assert.equal(getAuthoredTaskLanguage("algo-graphs", "javascript"), "cpp");
  assert.equal(getAuthoredTaskLanguage("css-styling"), "css");
  assert.equal(getAuthoredTaskLanguage("project-showcase"), "jsx");
});

test("algorithm lessons use authored starter, reference and sample input; legacy is unchanged", () => {
  const legacy = { id: "old", cppCode: "old code", starterCode: "old starter" };
  assert.equal(adaptAuthoredAlgorithmLesson(legacy), legacy);
  const lesson = { ...builder("new-bfs", 2), title: "New BFS" };
  lesson.blocks.push({ id: "text", type: "text", content: "Explanation" }, task);
  const adapted = adaptAuthoredAlgorithmLesson(lesson);
  assert.equal(adapted.cppCode, task.referenceCode);
  assert.equal(adapted.starterCode, task.starterCode);
  assert.equal(adapted.sampleInput, task.sampleInput);
  const problem = buildAuthoredProblemText(adapted, "Graphs");
  for (const value of [task.content, task.referenceCode, task.expectedOutput, task.timeComplexity, "Graphs"]) assert.ok(problem.includes(value));
  assert.equal(getAuthoredCodingTask(legacy), null);
  assert.equal(buildAuthoredProblemText(legacy), "");
  assert.equal(adaptAuthoredAlgorithmLesson({ ...builder("old-builder", 1) }).starterCode, "");
});

test("native course adapters supply the real editors without mutating saved blocks", () => {
  const legacy = { id: "original", mission: { starterCode: "legacy" } };
  assert.equal(adaptAuthoredCourseLesson(legacy, "cpp-syntax-core"), legacy);
  const lesson = { ...builder("new", 1), blocks: [{ type: "lesson-builder" }, task] };
  const cpp = adaptAuthoredCourseLesson(lesson, "cpp-syntax-core");
  assert.equal(cpp.mission.starterCode, task.starterCode);
  assert.equal(cpp.mission.instructions, task.content);
  assert.equal(lesson.mission, undefined);
  const cssTask = { ...task, language: "css", starterCode: ".demo {}", starterHtml: "<div>Demo</div>" };
  const cssLesson = { ...lesson, blocks: [lesson.blocks[0], cssTask] };
  const css = adaptAuthoredCourseLesson(cssLesson, "css-styling");
  const interactive = css.blocks.find(b => b.type === "interactive");
  assert.equal(interactive.starterCss, cssTask.starterCode);
  assert.equal(interactive.starterHtml, cssTask.starterHtml);
  assert.equal(cssLesson.blocks.length, 2);
  assert.equal(adaptAuthoredCourseLesson(css, "css-styling").blocks.length, 3);
});

test("lesson hidden tests are optional and reject blank expected output, duplicates, and >30 cases", () => {
  assert.equal(validateLessonHiddenTests([]), "");
  assert.equal(validateLessonHiddenTests([{ input: "2 3", expectedOutput: "5" }, { input: "", expectedOutput: "0" }]), "");
  assert.notEqual(validateLessonHiddenTests([{ input: "2 3", expectedOutput: "  " }]), "");
  assert.notEqual(validateLessonHiddenTests([{ input: "1", expectedOutput: "2" }, { input: "1", expectedOutput: "2" }]), "");
  assert.notEqual(
    validateLessonHiddenTests(Array.from({ length: 31 }, (_, i) => ({ input: String(i), expectedOutput: String(i) }))),
    ""
  );
});
