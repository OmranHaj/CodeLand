import test from "node:test";
import assert from "node:assert/strict";

const { compileReact } = await import("../src/services/reactRunner.js");
const { projectRenderJob, projectPreviewDocument, NO_DEFAULT_EXPORT } = await import("../src/services/projectPreview.js");
const { evaluateStudentCode } = await import("../src/games/sandbox/evaluate.js");
const { PROJECT_SHOWCASE_CONTENT } = await import("../src/data/projectShowcaseContent.js");

const projects = [...PROJECT_SHOWCASE_CONTENT.lessons, ...PROJECT_SHOWCASE_CONTENT.challenges];

test("every project's starter compiles and renders its default export with the stand-in React", async () => {
  assert.equal(projects.length, 6);
  for (const project of projects) {
    assert.ok(project.starterCode, project.id);
    assert.equal(evaluateStudentCode(projectRenderJob(await compileReact(project.starterCode))), true, project.id);
  }
});

test("export default function and export default Name are both found", async () => {
  for (const code of [
    "export default function App() { return <p>hi</p>; }",
    "function Card() { return <p>hi</p>; }\nexport default Card;",
  ]) {
    const job = projectRenderJob(await compileReact(code));
    const found = evaluateStudentCode({ ...job, finish: "typeof module.exports.default" });
    assert.equal(found, "function", code);
  }
});

test("the preview document reports back with its token and keeps the student's text inside its tags", async () => {
  const compiled = await compileReact('export default function App() { return <p>{"</script><b>x"}</p>; }');
  const html = projectPreviewDocument({ runtime: "window.React = {};", compiled, css: "p { color: red; } </style><script>alert(1)</script>", token: "tok-1" });
  assert.match(html, /"tok-1"/);
  assert.match(html, /codeland-project-preview/);
  assert.equal((html.match(/<\/style>/g) || []).length, 1);
  // Inside <style> only </style can end it; after it, the runtime and the project are the only scripts.
  assert.equal((html.split("</style>")[1].match(/<\/script>/g) || []).length, 2);
  assert.ok(html.includes(JSON.stringify(NO_DEFAULT_EXPORT)));
});
