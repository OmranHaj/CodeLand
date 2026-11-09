import { runInSandbox } from "../games/sandbox/runInSandbox.js";
import { consoleBridgeScript, inlineScript } from "./javascriptRunner.js";

/**
 * Runs a student's React component so they can try it ("Run"); "Submit" sends it to the AI judge.
 *
 * The JSX is turned into plain JavaScript with sucrase (loaded only on the React lessons), then the
 * component renders in a sandboxed iframe with its own copy of React
 * (public/react-preview-runtime.js, built by scripts/build-react-preview.mjs). Before that it runs
 * once in the sandbox Worker with a stand-in React, so a loop that never ends is stopped there.
 */

const RUN_TIMEOUT_MS = 2000;

export const ONLY_REACT = `function (name) {
  if (name === "react") return React;
  throw new Error('Only "react" can be imported in this lesson (not "' + name + '").');
}`;

/** JSX + `import ... from "react"` → plain JavaScript using React.createElement and require("react"). */
export async function compileReact(code) {
  const { transform } = await import("sucrase");
  try {
    return transform(String(code), { transforms: ["jsx", "imports"], jsxRuntime: "classic", production: true }).code;
  } catch (error) {
    throw new SyntaxError(String(error?.message || error).replace(/^Error transforming [^:]*:\s*/, ""));
  }
}

/** The component the preview shows: App when there is one, otherwise the last component defined. */
export function findRootComponent(source) {
  const names = [];
  const patterns = [
    /\bfunction\s+([A-Z][A-Za-z0-9_$]*)\s*\(/g,
    /\b(?:const|let|var)\s+([A-Z][A-Za-z0-9_$]*)\s*=\s*(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g,
  ];
  for (const pattern of patterns) {
    for (const match of String(source).matchAll(pattern)) names.push({ name: match[1], at: match.index });
  }
  if (!names.length) return null;
  if (names.some((n) => n.name === "App")) return "App";
  return names.sort((a, b) => a.at - b.at)[names.length - 1].name;
}

/** The sandbox job that renders the root component once with a stand-in React (only to find loops that never end). */
export function stubRenderJob(compiled, root) {
  return {
    setup: `const React = Object.freeze({
  createElement: () => ({}),
  Fragment: {},
  useState: (v) => [typeof v === "function" ? v() : v, () => {}],
  useReducer: (reducer, v) => [v, () => {}],
  useEffect() {},
  useLayoutEffect() {},
  useMemo: (f) => f(),
  useCallback: (f) => f,
  useRef: (v) => ({ current: v }),
  useContext() {},
  useId: () => "id",
  createContext: () => ({ Provider: {}, Consumer: {} }),
});
const require = ${ONLY_REACT};
const exports = {};
const module = { exports };`,
    code: `${compiled}\n;\ntry { ${root}({}); } catch (__e) {}`,
    finish: "true",
  };
}

/** Resolves with null when the component renders in time, or with the error to show. */
export async function checkReactCodeFinishes(compiled, root) {
  const res = await runInSandbox(stubRenderJob(compiled, root), { timeoutMs: RUN_TIMEOUT_MS });
  if (res.timedOut) return res.error;
  return null;
}

let runtimeRequest = null;

/** The React bundle for the preview iframe (fetched once). */
export function loadReactRuntime() {
  runtimeRequest ??= fetch("/react-preview-runtime.js")
    .then((res) => {
      if (!res.ok) throw new Error("The React preview could not load. Restart the site with npm run dev.");
      return res.text();
    })
    .catch((error) => {
      runtimeRequest = null;
      throw error;
    });
  return runtimeRequest;
}

const PREVIEW_STYLE = `
* { box-sizing: border-box; }
body { margin: 0; padding: 26px; font-family: Inter, system-ui, sans-serif; color: #161925; background: #f7f8fc; }
button { min-height: 38px; padding: 0 16px; border: 0; border-radius: 10px; font: inherit; font-weight: 700; color: #ffffff; background: linear-gradient(135deg, #38bdf8, #6366f1); cursor: pointer; }
input { min-height: 36px; padding: 0 10px; border: 1px solid #c7cbe0; border-radius: 8px; font: inherit; }
`;

/** The preview iframe document: the console relay, React, then the student's component rendered into #root. */
export function reactPreviewDocument({ runtime, compiled, root, token }) {
  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8" /><style>${PREVIEW_STYLE}</style></head>
<body>
<div id="root"></div>
${consoleBridgeScript(token)}
<script>${inlineScript(runtime)}</script>
<script>
(function () {
  var require = ${ONLY_REACT};
  var exports = {};
  var module = { exports: exports };
  try {
${inlineScript(compiled)}
;
    ReactDOMClient.createRoot(document.getElementById("root")).render(React.createElement(${root}));
  } catch (error) {
    console.error(error && error.name ? error.name + ": " + error.message : String(error));
  }
})();
</script>
</body>
</html>`;
}
