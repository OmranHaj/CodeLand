import { runInSandbox } from "../games/sandbox/runInSandbox.js";

/**
 * Runs a student's JavaScript so they can try it ("Run"). Nothing here decides whether the
 * mission is solved: "Submit" sends the code to the AI judge.
 *
 * - Plain code runs in the isolated sandbox Worker (no page, no login token, no network),
 *   with console.log captured for the Console tab.
 * - Code for a lesson with HTML runs in a sandboxed iframe holding that HTML, so the student can
 *   click and see it work; its console is relayed back with postMessage.
 */

const MAX_LINES = 200;
const RUN_TIMEOUT_MS = 2000;

// Shared by the Worker and the preview iframe: how a console.log argument is shown.
const SHOW_VALUE = `function (v) {
  if (typeof v === "string") return v;
  if (v === undefined) return "undefined";
  if (typeof v === "function") return "[Function " + (v.name || "anonymous") + "]";
  try { var s = JSON.stringify(v); return s === undefined ? String(v) : s; } catch (e) { return String(v); }
}`;

const WORKER_CONSOLE = `const __out = [];
const __show = ${SHOW_VALUE};
const __push = (type) => (...args) => { if (__out.length < ${MAX_LINES}) __out.push({ type, text: args.map(__show).join(" ") }); };
const console = Object.freeze({ log: __push("output"), info: __push("output"), warn: __push("warn"), error: __push("error") });
let __error = null;`;

/** A stand-in page for the Worker: any property or call works, so only loops that never end stop it. */
const STUB_PAGE = `const __stub = new Proxy(function () {}, {
  get: (target, key) => (key === Symbol.toPrimitive ? () => "" : __stub),
  apply: () => __stub,
  construct: () => __stub,
  set: () => true,
});
const document = __stub;
const window = __stub;`;

/** The sandbox job for code without a page: console.log is captured, an error ends the run. */
export function consoleJob(code) {
  return {
    setup: WORKER_CONSOLE,
    code: `try {\n${code}\n;\n} catch (__e) { __error = (__e && __e.name ? __e.name + ": " + __e.message : String(__e)); }`,
    finish: "{ output: __out, error: __error }",
  };
}

/** The sandbox job that runs page code against a stand-in page (only to find loops that never end). */
export function stubPageJob(code) {
  return { setup: STUB_PAGE, code: `try {\n${code}\n;\n} catch (__e) {}`, finish: "true" };
}

/** Runs code without a page. Resolves with { output: [{ type, text }], error }. */
export async function runJavaScript(code) {
  const res = await runInSandbox(consoleJob(code), { timeoutMs: RUN_TIMEOUT_MS });
  if (!res.ok) return { output: [], error: res.error };
  return { output: res.result?.output || [], error: res.result?.error || null };
}

/**
 * Before code runs in the preview iframe, it runs once in the Worker against a stand-in page,
 * so a loop that never ends is stopped there instead of freezing the lesson.
 * Resolves with null when the code finishes, or with the error to show.
 */
export async function checkPageCodeFinishes(code) {
  const res = await runInSandbox(stubPageJob(code), { timeoutMs: RUN_TIMEOUT_MS });
  if (res.timedOut) return res.error;
  // A syntax error shows the same way in the page; anything else is the stand-in's fault.
  if (!res.ok && /^SyntaxError/.test(res.error || "")) return res.error;
  return null;
}

/** "</script" inside code placed in a script tag would end the tag early. */
export const inlineScript = (code) => String(code).replace(/<\/script/gi, "<\\/script");

/** A preview iframe's console, reporting to the parent page and tagged with this run's token. */
export function consoleBridgeScript(token) {
  return `
<script>
(function () {
  var token = ${JSON.stringify(token)};
  var show = ${SHOW_VALUE};
  var send = function (type, args) {
    parent.postMessage({ codelandRun: token, type: type, text: Array.prototype.map.call(args, show).join(" ") }, "*");
  };
  console.log = function () { send("output", arguments); };
  console.info = function () { send("output", arguments); };
  console.warn = function () { send("warn", arguments); };
  console.error = function () { send("error", arguments); };
  // event.error carries the details when the message is empty (e.g. an error React reports).
  window.addEventListener("error", function (event) {
    var e = event.error;
    send("error", [e && e.name ? e.name + ": " + e.message : event.message]);
  });
})();
</script>`;
}

/**
 * The scripts added to the lesson HTML for a preview run: a console that reports to the parent
 * page (tagged with this run's token), then the student's code.
 */
export function previewScripts(code, token) {
  return `${consoleBridgeScript(token)}
<script>
${inlineScript(code)}
</script>`;
}

export const newRunToken = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

