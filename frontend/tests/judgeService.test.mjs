import test from "node:test";
import assert from "node:assert/strict";
import { detectCodeNeedsInput, runVsCodeStyle } from "../src/services/judgeService.js";

function withMockFetch(handler, fn) {
  const original = globalThis.fetch;
  const originalStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init?.body || "{}");
    const payload = await handler(body);
    return {
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => payload,
      text: async () => JSON.stringify(payload),
    };
  };
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = original;
      globalThis.localStorage = originalStorage;
    });
}

test("detectCodeNeedsInput detects stdin in C++, Python, and JavaScript", () => {
  assert.equal(detectCodeNeedsInput("std::cin >> x;", "cpp"), true);
  assert.equal(detectCodeNeedsInput("std::cout << 1;", "cpp"), false);
  assert.equal(detectCodeNeedsInput("name = input('Name: ')", "python"), true);
  assert.equal(detectCodeNeedsInput("print('hi')", "python"), false);
  assert.equal(detectCodeNeedsInput("const s = fs.readFileSync(0, 'utf8')", "javascript"), true);
  assert.equal(detectCodeNeedsInput("console.log('hi')", "javascript"), false);
});

test("runVsCodeStyle surfaces C++ compilation errors before asking for stdin", async () => {
  await withMockFetch(
    () => ({ status: "COMPILATION_ERROR", stdout: "", stderr: "", compileError: "line 3: expected ';'" }),
    async () => {
      const res = await runVsCodeStyle({
        code: "int main(){ int x\nstd::cin >> x; }",
        language: "cpp",
        customInput: "",
      });
      assert.equal(res.status, "COMPILATION_ERROR");
      assert.match(res.compileError, /expected ';'/);
    },
  );
});

test("runVsCodeStyle prompts for stdin after C++ syntax passes and keeps stdout prompt", async () => {
  const calls = [];
  await withMockFetch(
    (body) => {
      calls.push(body.customInput);
      return { status: "SUCCESS", stdout: "Enter x: ", stderr: "", compileError: null };
    },
    async () => {
      const res = await runVsCodeStyle({
        code: "int main(){ int x; std::cout << \"Enter x: \"; std::cin >> x; }",
        language: "cpp",
        customInput: "",
      });
      assert.equal(res.status, "WAITING_FOR_INPUT");
      assert.equal(res.waitingForInput, true);
      assert.equal(res.stdout, "Enter x: ");
      assert.deepEqual(calls, [""]);
    },
  );
});

test("runVsCodeStyle detects Python SyntaxError immediately and prompts on EOFError", async () => {
  await withMockFetch(
    () => ({ status: "RUNTIME_ERROR", stdout: "", stderr: "SyntaxError: invalid syntax" }),
    async () => {
      const res = await runVsCodeStyle({
        code: "x = input(\nprint(x)",
        language: "python",
        customInput: "",
      });
      assert.equal(res.status, "COMPILATION_ERROR");
      assert.match(res.compileError, /SyntaxError/);
    },
  );

  await withMockFetch(
    (body) =>
      body.customInput === "Ali"
        ? { status: "SUCCESS", stdout: "Name: Hello Ali\n", stderr: "" }
        : { status: "RUNTIME_ERROR", stdout: "Name: ", stderr: "EOFError: EOF when reading a line" },
    async () => {
      const first = await runVsCodeStyle({
        code: "name = input('Name: ')\nprint('Hello', name)",
        language: "python",
        customInput: "",
      });
      assert.equal(first.status, "WAITING_FOR_INPUT");
      assert.equal(first.stdout, "Name: ");

      const second = await runVsCodeStyle({
        code: "name = input('Name: ')\nprint('Hello', name)",
        language: "python",
        customInput: "Ali",
        overrideInput: "Ali",
      });
      assert.equal(second.status, "SUCCESS");
      assert.equal(second.stdout, "Name: Hello Ali\n");
    },
  );
});
