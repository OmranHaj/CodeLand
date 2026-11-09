import { runInSandbox } from "../games/sandbox/runInSandbox.js";
import { inlineScript } from "./javascriptRunner.js";
import { ONLY_REACT, stubRenderJob } from "./reactRunner.js";

/**
 * Runs a Project Showcase project for its preview. The student's code never runs on the site's
 * page: it first renders once in the sandbox Worker with a stand-in React (a loop that never ends
 * is stopped there), then in a sandboxed iframe with no access to the site (no allow-same-origin),
 * which reports back over postMessage whether the component rendered.
 */

const RUN_TIMEOUT_MS = 2000;

export const PREVIEW_MESSAGE_SOURCE = "codeland-project-preview";

export const NO_DEFAULT_EXPORT =
  "No default React component was found. Add `export default YourComponent;` to your JSX.";

/** The component a project exports: `export default App` (compiled to exports.default). */
const DEFAULT_EXPORT = `(typeof module.exports === "function"
  ? module.exports
  : module.exports && typeof module.exports.default === "function"
    ? module.exports.default
    : null)`;

/** The sandbox job that renders the project's default export once with a stand-in React. */
export function projectRenderJob(compiled) {
  return stubRenderJob(compiled, `(${DEFAULT_EXPORT} || function () {})`);
}

/** Resolves with null when the project renders in time, or with the error to show. */
export async function checkProjectCodeFinishes(compiled) {
  const res = await runInSandbox(projectRenderJob(compiled), { timeoutMs: RUN_TIMEOUT_MS });
  return res.timedOut ? res.error : null;
}

const BASE_CSS = `
:root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0b0d14; color: #f7f8fc; }
* { box-sizing: border-box; }
html, body, #root { min-height: 100%; margin: 0; }
body { min-height: 100vh; padding: 24px; background: radial-gradient(circle at 15% 0%, rgba(255, 207, 90, 0.08), transparent 28%), #0b0d14; }
button, input, textarea, select { font: inherit; }
`;

/** The preview iframe document: the student's CSS, React, then the default export rendered into #root. */
export function projectPreviewDocument({ runtime, compiled, css = "", token }) {
  const styles = `${BASE_CSS}\n${css}`.replace(/<\/style/gi, "<\\/style");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>${styles}</style>
</head>
<body>
<div id="root"></div>
<script>${inlineScript(runtime)}</script>
<script>
(function () {
  var token = ${JSON.stringify(String(token))};
  var failed = false;
  function send(state, message) {
    parent.postMessage({ source: ${JSON.stringify(PREVIEW_MESSAGE_SOURCE)}, token: token, state: state, message: message }, "*");
  }
  function describe(error) {
    return error && error.name ? error.name + ": " + error.message : String(error);
  }
  window.addEventListener("error", function (event) {
    if (failed) return;
    failed = true;
    send("error", event.error ? describe(event.error) : String(event.message || "The preview stopped with an error."));
  });
  var require = ${ONLY_REACT};
  var exports = {};
  var module = { exports: exports };
  try {
${inlineScript(compiled)}
;
    var Component = ${DEFAULT_EXPORT};
    if (!Component) throw new Error(${JSON.stringify(NO_DEFAULT_EXPORT)});
    ReactDOMClient.createRoot(document.getElementById("root")).render(React.createElement(Component));
    setTimeout(function () {
      if (!failed) send("success", "Preview ready");
    }, 80);
  } catch (error) {
    failed = true;
    send("error", describe(error));
  }
})();
</script>
</body>
</html>`;
}
