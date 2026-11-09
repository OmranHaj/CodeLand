import test from "node:test";
import assert from "node:assert/strict";

const { compileReact, findRootComponent, stubRenderJob, reactPreviewDocument } = await import("../src/services/reactRunner.js");
const { buildSubmitProblemText } = await import("../src/services/lessonSubmission.js");
const { evaluateStudentCode } = await import("../src/games/sandbox/evaluate.js");
const { REACT_NEXUS_CONTENT } = await import("../src/data/reactNexusContent.js");

const units = [
  ...REACT_NEXUS_CONTENT.lessons.map((data) => ({ kind: "lesson", id: data.id, data, code: data.mission.starterCode })),
  ...REACT_NEXUS_CONTENT.challenges.map((data) => ({ kind: "challenge", id: data.id, data, code: data.starterCode })),
];

test("JSX becomes plain JavaScript, and imports from react become require", async () => {
  const js = await compileReact('import { useState } from "react";\nfunction Counter() { const [n] = useState(0); return <button className="b">{n}</button>; }');
  assert.match(js, /React\.createElement\(\s*'button'/);
  assert.match(js, /require\('react'\)/);
  assert.doesNotMatch(js, /<button/);
});

test("a JSX syntax error is reported as a SyntaxError", async () => {
  await assert.rejects(() => compileReact("function A() { return <div>; }"), (error) => error.name === "SyntaxError");
});

test("the preview shows App, otherwise the last component defined", () => {
  assert.equal(findRootComponent("function Card() {}\nfunction App() { return <Card />; }\nfunction Footer() {}"), "App");
  assert.equal(findRootComponent("function Badge() {}\nfunction Profile() { return <Badge />; }"), "Profile");
  assert.equal(findRootComponent("const Title = () => <h1 />;\nconst Page = (props) => <Title />;"), "Page");
  assert.equal(findRootComponent("const total = 5;\nfunction helper() {}"), null);
});

test("every React lesson and challenge compiles and renders with the stand-in React", async () => {
  assert.equal(units.length, 19);
  for (const unit of units) {
    const root = findRootComponent(unit.code);
    assert.ok(root, unit.id);
    assert.equal(evaluateStudentCode(stubRenderJob(await compileReact(unit.code), root)), true, unit.id);
  }
});

test("only react can be imported", async () => {
  const js = await compileReact('import axios from "axios";\nfunction App() { return null; }');
  assert.throws(() => evaluateStudentCode(stubRenderJob(js, "App")), /Only "react" can be imported in this lesson \(not "axios"\)/);
});

test("the preview document renders the root component and cannot be broken out of with </script>", async () => {
  const compiled = await compileReact('function App() { return <p>{"</script><b>x</b>"}</p>; }');
  const doc = reactPreviewDocument({ runtime: "window.React = {}; /* </script> */", compiled, root: "App", token: "tok-9" });
  assert.match(doc, /render\(React\.createElement\(App\)\)/);
  assert.match(doc, /tok-9/);
  // The relay, the runtime and the component: three scripts, each closed once.
  assert.equal((doc.match(/<\/script>/gi) || []).length, 3);
});

test("Submit sends every React unit's task with its checks and the language", () => {
  for (const unit of units) {
    const text = buildSubmitProblemText(unit, "React Nexus", { language: "React (JSX)" });
    assert.match(text, /Expected Criteria: /, unit.id);
    assert.match(text, /Language: React \(JSX\)/, unit.id);
  }
});
