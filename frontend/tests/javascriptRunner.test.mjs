import test from "node:test";
import assert from "node:assert/strict";

const { consoleJob, stubPageJob, previewScripts } = await import("../src/services/javascriptRunner.js");
const { buildSubmitProblemText } = await import("../src/services/lessonSubmission.js");
const { evaluateStudentCode } = await import("../src/games/sandbox/evaluate.js");
const { JAVASCRIPT_CORE_CONTENT } = await import("../src/data/javascriptCoreContent.js");

/** What Run shows: the console lines and the error, as the sandbox Worker returns them. */
const run = (code) => JSON.parse(JSON.stringify(evaluateStudentCode(consoleJob(code))));

test("Run shows what console.log prints", () => {
  assert.deepEqual(run('console.log("Hello CodeLand!");').output, [{ type: "output", text: "Hello CodeLand!" }]);
});

test("values are shown the way a browser console shows them", () => {
  const { output } = run('console.log("score", 75, [1, 2], { level: 3 }, undefined, true); function greet() {} console.log(greet);');
  assert.equal(output[0].text, 'score 75 [1,2] {"level":3} undefined true');
  assert.equal(output[1].text, "[Function greet]");
});

test("an error keeps the lines printed before it and explains what went wrong", () => {
  const { output, error } = run('console.log("before"); playerScore.toFixed(2); console.log("after");');
  assert.deepEqual(output.map((l) => l.text), ["before"]);
  assert.match(error, /^ReferenceError: playerScore is not defined/);
});

test("warnings and errors are marked so the console can colour them", () => {
  const { output } = run('console.warn("careful"); console.error("broken");');
  assert.deepEqual(output.map((l) => l.type), ["warn", "error"]);
});

test("a syntax error is reported instead of running anything", () => {
  assert.throws(() => run('console.log("missing bracket";'), /SyntaxError/);
});

test("a run that prints forever is capped", () => {
  assert.equal(run("for (let i = 0; i < 1000; i++) console.log(i);").output.length, 200);
});

test("the student cannot replace the captured console", () => {
  const { error } = run('console.log = () => {}; console.log("x");');
  assert.match(error, /TypeError/);
});

test("page code runs against the stand-in page without failing", () => {
  const code = `const button = document.querySelector("#activateButton");
button.addEventListener("click", () => { document.getElementById("status").textContent = "Activated!"; });
document.querySelector("#title").classList.add("active");`;
  assert.equal(evaluateStudentCode(stubPageJob(code)), true);
});

test("the preview cannot be broken out of with </script>", () => {
  const scripts = previewScripts('console.log("</script><img src=x onerror=alert(1)>");', "token-1");
  assert.equal((scripts.match(/<\/script>/gi) || []).length, 2, "only the two script tags of the preview close");
  assert.match(scripts, /token-1/);
});

test("Submit sends the AI judge the task, its checks, the language and the page", () => {
  const lesson = JAVASCRIPT_CORE_CONTENT.lessons[0];
  const text = buildSubmitProblemText({ kind: "lesson", id: lesson.id, data: lesson }, "JavaScript Core", {
    language: "JavaScript",
    pageHtml: "<button id=\"go\">Go</button>",
  });
  assert.match(text, /Expected Criteria: .*consoleOutputEquals.*Hello CodeLand!/);
  assert.match(text, /Language: JavaScript/);
  assert.match(text, /The code runs in a page with this HTML:\n<button id="go">Go<\/button>/);
});

test("every JavaScript lesson and challenge sends its checks to the AI judge", () => {
  const units = [
    ...JAVASCRIPT_CORE_CONTENT.lessons.map((data) => ({ kind: "lesson", id: data.id, data })),
    ...JAVASCRIPT_CORE_CONTENT.challenges.map((data) => ({ kind: "challenge", id: data.id, data })),
  ];
  assert.equal(units.length, 16); // 10 lessons + 6 challenges
  for (const unit of units) {
    const text = buildSubmitProblemText(unit, "JavaScript Core", { language: "JavaScript" });
    assert.match(text, /Expected Criteria: /, unit.id);
    assert.doesNotMatch(text, /The code runs in a page/, unit.id);
  }
});
