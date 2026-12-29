import { useEffect, useMemo, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import {
  generateArenaHiddenTests,
  saveArenaHiddenTests,
} from "../../services/arenaProblemService";

const MAX_HIDDEN_TESTS = 30;

const GENERATOR_TYPES = [
  { id: "single_int", label: "Single Integer", labelAr: "عدد صحيح واحد" },
  { id: "two_ints", label: "Two Integers", labelAr: "عددان صحيحان" },
  { id: "multiple_ints", label: "Multiple Integers", labelAr: "عدة أعداد صحيحة" },
  { id: "int_array", label: "Integer Array", labelAr: "مصفوفة أعداد صحيحة" },
  { id: "string", label: "String", labelAr: "نص (String)" },
  { id: "matrix", label: "Matrix", labelAr: "مصفوفة ثنائية (Matrix)" },
  { id: "grid", label: "Grid", labelAr: "شبكة رموز (Grid)" },
  { id: "custom", label: "Custom Inputs", labelAr: "مدخلات مخصصة" },
];

const DEFAULT_PARAMS = {
  single_int: { minVal: 1, maxVal: 1000, parity: "any" },
  two_ints: {
    minVal: 1,
    maxVal: 1000,
    minVal2: 1,
    maxVal2: 1000,
    separator: "space",
    relation: "any",
    allowEqual: true,
  },
  multiple_ints: {
    minLen: 2,
    maxLen: 6,
    minVal: 1,
    maxVal: 100,
    separator: "space",
    sorted: "none",
    allowDuplicates: true,
    includeLength: false,
  },
  int_array: {
    minLen: 1,
    maxLen: 20,
    minVal: -100,
    maxVal: 100,
    separator: "space",
    sorted: "none",
    allowDuplicates: true,
    includeLength: true,
    smallMaxLen: 12,
  },
  string: {
    minLen: 1,
    maxLen: 25,
    charset: "lowercase",
    customChars: "abc",
    includeLength: false,
    allowDuplicates: true,
    palindrome: false,
    smallMaxLen: 20,
  },
  matrix: {
    minRows: 1,
    maxRows: 5,
    minCols: 1,
    maxCols: 5,
    minVal: 0,
    maxVal: 20,
    includeDims: true,
    allowDuplicates: true,
    squareOnly: false,
  },
  grid: {
    minRows: 2,
    maxRows: 6,
    minCols: 2,
    maxCols: 6,
    symbols: ".#",
    includeDims: true,
    spaceSeparated: false,
    ensureStartEnd: false,
    startChar: "S",
    endChar: "E",
    squareOnly: false,
  },
  custom: {},
};

const REFERENCE_PLACEHOLDER = `# Read from stdin and print the exact expected output\nimport sys\n\ndef solve():\n    data = sys.stdin.read().strip().split()\n    if not data:\n        return\n    # TODO: write optimal reference solution\n    print(data[0])\n\nif __name__ == "__main__":\n    solve()\n`;

function formatPreview(text, max = 140) {
  const s = String(text ?? "");
  return s.length > max ? `${s.slice(0, max)}… (${s.length} chars)` : s;
}

export default function GenerateHiddenTestsModal({
  problem,
  onClose,
  onSaved,
  onValidationFailed,
}) {
  const existingCount = problem.hiddenTestCount ?? problem.hiddenTests?.length ?? 0;
  const manualCount =
    problem.manualTestCount ??
    (problem.hiddenTests
      ? problem.hiddenTests.filter((t) => t.isManual || t.kind === "manual").length
      : 0);

  const [referenceSolution, setReferenceSolution] = useState(
    () => problem.referenceSolution || REFERENCE_PLACEHOLDER
  );
  const [bruteForceSolution, setBruteForceSolution] = useState(
    () => problem.bruteForceSolution || ""
  );
  const [generatorType, setGeneratorType] = useState("single_int");
  const [paramsByType, setParamsByType] = useState(() => ({ ...DEFAULT_PARAMS }));
  const [count, setCount] = useState(() => {
    const remaining = Math.max(1, MAX_HIDDEN_TESTS - existingCount);
    return existingCount > 0 ? Math.min(10, remaining) : 10;
  });
  const [customInputs, setCustomInputs] = useState([""]);

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState("");
  const [validationResult, setValidationResult] = useState(null);
  const [selectedTests, setSelectedTests] = useState([]);
  const [saveMode, setSaveMode] = useState(existingCount > 0 ? "append" : "replace");
  const [keepManual, setKeepManual] = useState(true);
  const inFlightRef = useRef(false);

  const busy = generating || saving;
  const currentParams = paramsByType[generatorType] || {};

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const setParam = (key, value) => {
    setParamsByType((prev) => ({
      ...prev,
      [generatorType]: {
        ...(prev[generatorType] || {}),
        [key]: value,
      },
    }));
  };

  const resetResults = () => {
    setValidationResult(null);
    setSelectedTests([]);
    setError("");
  };

  const summary = useMemo(() => {
    if (!selectedTests.length) {
      return (
        validationResult?.summary || {
          total: 0,
          edge: 0,
          random: 0,
          large: 0,
          bruteChecked: 0,
        }
      );
    }
    const baseBrute = validationResult?.summary?.bruteChecked ?? 0;
    const removedBrute = (validationResult?.tests || []).filter(
      (orig) =>
        orig.checkBrute &&
        !selectedTests.some((kept) => kept.input === orig.input && kept.kind === orig.kind)
    ).length;
    return {
      total: selectedTests.length,
      edge: selectedTests.filter((t) => t.kind === "edge").length,
      random: selectedTests.filter((t) => t.kind === "random").length,
      large: selectedTests.filter((t) => t.kind === "large").length,
      bruteChecked: Math.max(0, baseBrute - removedBrute),
    };
  }, [selectedTests, validationResult]);

  const keptExistingCount =
    saveMode === "append" ? existingCount : keepManual ? manualCount : 0;
  const exceedsMaxOnSave = keptExistingCount + selectedTests.length > MAX_HIDDEN_TESTS;

  const handleGenerate = async () => {
    if (inFlightRef.current || busy) return;
    if (!referenceSolution.trim()) {
      setError("Please write a Python Reference Solution first. / يرجى كتابة الحل المرجعي بلغة Python.");
      return;
    }

    const cleanedCustom = customInputs.map((v) => v).filter((v) => v.trim().length > 0);
    if (generatorType === "custom" && cleanedCustom.length === 0) {
      setError("Please enter at least one custom input. / يرجى إدخال حالة مخصصة واحدة على الأقل.");
      return;
    }

    inFlightRef.current = true;
    setGenerating(true);
    setError("");
    setValidationResult(null);
    setSelectedTests([]);
    setProgressText(
      "Generating inputs locally (no AI) & validating solutions in Judge0… / جاري توليد المدخلات والتحقق من الحلول داخل Judge0…"
    );

    try {
      const payload = {
        referenceSolution,
        ...(bruteForceSolution.trim() ? { bruteForceSolution } : {}),
        generatorType,
        params: generatorType === "custom" ? {} : currentParams,
        count: Math.min(MAX_HIDDEN_TESTS, Math.max(1, Number(count) || 10)),
        ...(generatorType === "custom" ? { customInputs: cleanedCustom } : {}),
      };

      const res = await generateArenaHiddenTests(problem.id, payload);
      setValidationResult(res);

      if (res.status === "failed") {
        setError(res.error || "Validation failed. No tests were changed.");
        onValidationFailed?.(res.error);
      } else {
        setSelectedTests(res.tests || []);
      }
    } catch (err) {
      setError(err.message || "Failed to generate and validate hidden tests.");
    } finally {
      inFlightRef.current = false;
      setGenerating(false);
      setProgressText("");
    }
  };

  const handleDeleteRow = (index) => {
    setSelectedTests((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    if (inFlightRef.current || busy) return;
    if (validationResult?.status !== "validated" || selectedTests.length === 0) return;
    if (exceedsMaxOnSave) {
      setError(
        `Total hidden tests (${keptExistingCount + selectedTests.length}) exceeds the limit of ${MAX_HIDDEN_TESTS}. Delete some rows or switch to Replace.`
      );
      return;
    }

    inFlightRef.current = true;
    setSaving(true);
    setError("");
    setProgressText(
      "Re-verifying outputs on server via Judge0 & saving in transaction… / جاري إعادة التحقق على الخادم وحفظ الاختبارات…"
    );

    try {
      // Never send expectedOutput: backend recomputes and verifies authoritatively.
      const updated = await saveArenaHiddenTests(problem.id, {
        referenceSolution,
        ...(bruteForceSolution.trim() ? { bruteForceSolution } : {}),
        inputs: selectedTests.map((t) => ({
          input: t.input,
          kind: t.kind,
          checkBrute: Boolean(t.checkBrute),
        })),
        mode: existingCount > 0 ? saveMode : "replace",
        keepManual: existingCount > 0 ? keepManual : true,
      });
      onSaved(updated);
    } catch (err) {
      setError(err.message || "Could not save hidden tests.");
      onValidationFailed?.(err.message);
    } finally {
      inFlightRef.current = false;
      setSaving(false);
      setProgressText("");
    }
  };

  const renderNumberField = (label, key, min, max) => (
    <label className="ght-field">
      <span>{label}</span>
      <input
        type="number"
        value={currentParams[key] ?? ""}
        min={min}
        max={max}
        disabled={busy}
        onChange={(e) => setParam(key, e.target.value === "" ? "" : Number(e.target.value))}
      />
    </label>
  );

  const renderDynamicFields = () => {
    switch (generatorType) {
      case "single_int":
        return (
          <div className="ght-params-grid">
            {renderNumberField("Min value", "minVal")}
            {renderNumberField("Max value", "maxVal")}
            <label className="ght-field">
              <span>Parity</span>
              <select
                value={currentParams.parity || "any"}
                disabled={busy}
                onChange={(e) => setParam("parity", e.target.value)}
              >
                <option value="any">Any</option>
                <option value="even">Even only</option>
                <option value="odd">Odd only</option>
              </select>
            </label>
          </div>
        );

      case "two_ints":
        return (
          <div className="ght-params-grid">
            {renderNumberField("First Min", "minVal")}
            {renderNumberField("First Max", "maxVal")}
            {renderNumberField("Second Min", "minVal2")}
            {renderNumberField("Second Max", "maxVal2")}
            <label className="ght-field">
              <span>Relation</span>
              <select
                value={currentParams.relation || "any"}
                disabled={busy}
                onChange={(e) => setParam("relation", e.target.value)}
              >
                <option value="any">Any</option>
                <option value="a_le_b">a ≤ b</option>
                <option value="a_lt_b">a &lt; b</option>
                <option value="a_ge_b">a ≥ b</option>
                <option value="a_gt_b">a &gt; b</option>
              </select>
            </label>
            <label className="ght-field">
              <span>Separator</span>
              <select
                value={currentParams.separator || "space"}
                disabled={busy}
                onChange={(e) => setParam("separator", e.target.value)}
              >
                <option value="space">Space (a b)</option>
                <option value="newline">New line (a / b)</option>
              </select>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={currentParams.allowEqual !== false}
                disabled={busy}
                onChange={(e) => setParam("allowEqual", e.target.checked)}
              />
              <span>Allow equal values (a == b)</span>
            </label>
          </div>
        );

      case "multiple_ints":
      case "int_array":
        return (
          <div className="ght-params-grid">
            {renderNumberField("Min count (N)", "minLen", 1, 20000)}
            {renderNumberField("Max count (N)", "maxLen", 1, 20000)}
            {renderNumberField("Min value", "minVal")}
            {renderNumberField("Max value", "maxVal")}
            {renderNumberField("Small N for brute-force", "smallMaxLen", 1, 200)}
            <label className="ght-field">
              <span>Order</span>
              <select
                value={currentParams.sorted || "none"}
                disabled={busy}
                onChange={(e) => setParam("sorted", e.target.value)}
              >
                <option value="none">Unsorted</option>
                <option value="asc">Sorted ascending</option>
                <option value="desc">Sorted descending</option>
              </select>
            </label>
            <label className="ght-field">
              <span>Separator</span>
              <select
                value={currentParams.separator || "space"}
                disabled={busy}
                onChange={(e) => setParam("separator", e.target.value)}
              >
                <option value="space">Space-separated</option>
                <option value="newline">One per line</option>
              </select>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={Boolean(currentParams.includeLength)}
                disabled={busy}
                onChange={(e) => setParam("includeLength", e.target.checked)}
              />
              <span>Include N on first line</span>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={currentParams.allowDuplicates !== false}
                disabled={busy}
                onChange={(e) => setParam("allowDuplicates", e.target.checked)}
              />
              <span>Allow duplicates</span>
            </label>
          </div>
        );

      case "string":
        return (
          <div className="ght-params-grid">
            {renderNumberField("Min length", "minLen", 1, 20000)}
            {renderNumberField("Max length", "maxLen", 1, 20000)}
            {renderNumberField("Small len (brute-force)", "smallMaxLen", 1, 500)}
            <label className="ght-field">
              <span>Charset</span>
              <select
                value={currentParams.charset || "lowercase"}
                disabled={busy}
                onChange={(e) => setParam("charset", e.target.value)}
              >
                <option value="lowercase">Lowercase (a–z)</option>
                <option value="uppercase">Uppercase (A–Z)</option>
                <option value="alpha">Letters (a–z, A–Z)</option>
                <option value="digits">Digits (0–9)</option>
                <option value="alphanumeric">Alphanumeric</option>
                <option value="binary">Binary (0/1)</option>
                <option value="custom">Custom characters</option>
              </select>
            </label>
            {currentParams.charset === "custom" && (
              <label className="ght-field">
                <span>Custom characters</span>
                <input
                  type="text"
                  value={currentParams.customChars || ""}
                  disabled={busy}
                  onChange={(e) => setParam("customChars", e.target.value)}
                />
              </label>
            )}
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={Boolean(currentParams.includeLength)}
                disabled={busy}
                onChange={(e) => setParam("includeLength", e.target.checked)}
              />
              <span>Include length on first line</span>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={currentParams.allowDuplicates !== false}
                disabled={busy}
                onChange={(e) => setParam("allowDuplicates", e.target.checked)}
              />
              <span>Allow duplicate chars</span>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={Boolean(currentParams.palindrome)}
                disabled={busy}
                onChange={(e) => setParam("palindrome", e.target.checked)}
              />
              <span>Palindromes only</span>
            </label>
          </div>
        );

      case "matrix":
        return (
          <div className="ght-params-grid">
            {renderNumberField("Min rows", "minRows", 1, 100)}
            {renderNumberField("Max rows", "maxRows", 1, 100)}
            {!currentParams.squareOnly && renderNumberField("Min cols", "minCols", 1, 100)}
            {!currentParams.squareOnly && renderNumberField("Max cols", "maxCols", 1, 100)}
            {renderNumberField("Min cell value", "minVal")}
            {renderNumberField("Max cell value", "maxVal")}
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={currentParams.includeDims !== false}
                disabled={busy}
                onChange={(e) => setParam("includeDims", e.target.checked)}
              />
              <span>Include R C header</span>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={Boolean(currentParams.squareOnly)}
                disabled={busy}
                onChange={(e) => setParam("squareOnly", e.target.checked)}
              />
              <span>Square (R == C)</span>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={currentParams.allowDuplicates !== false}
                disabled={busy}
                onChange={(e) => setParam("allowDuplicates", e.target.checked)}
              />
              <span>Allow duplicates</span>
            </label>
          </div>
        );

      case "grid":
        return (
          <div className="ght-params-grid">
            {renderNumberField("Min rows", "minRows", 1, 100)}
            {renderNumberField("Max rows", "maxRows", 1, 100)}
            {!currentParams.squareOnly && renderNumberField("Min cols", "minCols", 1, 100)}
            {!currentParams.squareOnly && renderNumberField("Max cols", "maxCols", 1, 100)}
            <label className="ght-field">
              <span>Symbols</span>
              <input
                type="text"
                value={currentParams.symbols || ".#"}
                disabled={busy}
                onChange={(e) => setParam("symbols", e.target.value)}
              />
            </label>
            {currentParams.ensureStartEnd && (
              <>
                <label className="ght-field">
                  <span>Start char</span>
                  <input
                    type="text"
                    maxLength={1}
                    value={currentParams.startChar || "S"}
                    disabled={busy}
                    onChange={(e) => setParam("startChar", e.target.value)}
                  />
                </label>
                <label className="ght-field">
                  <span>End char</span>
                  <input
                    type="text"
                    maxLength={1}
                    value={currentParams.endChar || "E"}
                    disabled={busy}
                    onChange={(e) => setParam("endChar", e.target.value)}
                  />
                </label>
              </>
            )}
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={currentParams.includeDims !== false}
                disabled={busy}
                onChange={(e) => setParam("includeDims", e.target.checked)}
              />
              <span>Include R C header</span>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={Boolean(currentParams.spaceSeparated)}
                disabled={busy}
                onChange={(e) => setParam("spaceSeparated", e.target.checked)}
              />
              <span>Space between cells</span>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={Boolean(currentParams.ensureStartEnd)}
                disabled={busy}
                onChange={(e) => setParam("ensureStartEnd", e.target.checked)}
              />
              <span>Place Start / End corners</span>
            </label>
            <label className="ght-checkbox">
              <input
                type="checkbox"
                checked={Boolean(currentParams.squareOnly)}
                disabled={busy}
                onChange={(e) => setParam("squareOnly", e.target.checked)}
              />
              <span>Square (R == C)</span>
            </label>
          </div>
        );

      case "custom":
        return (
          <div className="ght-custom-inputs">
            <p className="ght-hint">
              Enter custom stdin cases without expected outputs — outputs are computed by running your Reference Solution inside Judge0.
              <br />
              <span dir="rtl">أدخل المدخلات فقط دون كتابة المخرجات — سيتم حساب المخرجات تلقائياً بتشغيل الحل المرجعي.</span>
            </p>
            {customInputs.map((value, idx) => (
              <div key={idx} className="ght-custom-row">
                <textarea
                  rows={3}
                  className="admin-code-area"
                  placeholder={`Custom input #${idx + 1}`}
                  value={value}
                  disabled={busy}
                  onChange={(e) =>
                    setCustomInputs((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                />
                <button
                  type="button"
                  className="admin-btn ghost admin-btn-sm"
                  disabled={busy || customInputs.length === 1}
                  onClick={() => setCustomInputs((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`Remove custom input ${idx + 1}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {customInputs.length < MAX_HIDDEN_TESTS && (
              <button
                type="button"
                className="admin-btn secondary admin-btn-sm"
                disabled={busy}
                onClick={() => setCustomInputs((prev) => [...prev, ""])}
              >
                <Plus size={13} /> Add custom input
              </button>
            )}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div
      className="admin-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ght-modal-title"
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className="admin-modal-card ght-modal-card">
        <div className="admin-modal-header">
          <div>
            <div className="admin-modal-breadcrumb">
              <span className="admin-badge-track">Sunday Arena</span>
              <span className="admin-course-tag">No AI / Judge0 Sandbox</span>
            </div>
            <h2 id="ght-modal-title">
              Generate Hidden Tests · <span dir="rtl">توليد الاختبارات المخفية</span>
            </h2>
            <p className="admin-modal-subtitle">
              {problem.title} — {existingCount}/{MAX_HIDDEN_TESTS} existing hidden tests
              {manualCount > 0 ? ` (${manualCount} manual)` : ""}
            </p>
          </div>
          <button
            type="button"
            className="admin-close-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ght-body">
          {/* Editors */}
          <div className="ght-editors-grid">
            <div className="ght-editor-box">
              <div className="ght-editor-head">
                <strong>
                  Reference Solution (Python) <span className="req">*</span>
                </strong>
                <span>Authoritative expected output</span>
              </div>
              <Editor
                height="240px"
                language="python"
                theme="vs-dark"
                value={referenceSolution}
                onChange={(val) => setReferenceSolution(val ?? "")}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  scrollBeyondLastLine: false,
                  readOnly: busy,
                  automaticLayout: true,
                }}
              />
            </div>

            <div className="ght-editor-box">
              <div className="ght-editor-head">
                <strong>Brute Force Solution (Python)</strong>
                <span>Optional cross-check on small inputs</span>
              </div>
              <Editor
                height="240px"
                language="python"
                theme="vs-dark"
                value={bruteForceSolution}
                onChange={(val) => setBruteForceSolution(val ?? "")}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  scrollBeyondLastLine: false,
                  readOnly: busy,
                  automaticLayout: true,
                }}
              />
              {!bruteForceSolution.trim() && (
                <p className="ght-hint compact">
                  Tip: leave empty to validate against visible examples only, or paste a simple brute-force solution to cross-check small cases.
                </p>
              )}
            </div>
          </div>

          {/* Generator configuration */}
          <div className="ght-config-card">
            <div className="ght-config-top">
              <label className="ght-field">
                <span>Input Generator Type / نوع المدخلات</span>
                <select
                  value={generatorType}
                  disabled={busy}
                  onChange={(e) => {
                    setGeneratorType(e.target.value);
                    resetResults();
                  }}
                >
                  {GENERATOR_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} — {t.labelAr}
                    </option>
                  ))}
                </select>
              </label>

              {generatorType !== "custom" && (
                <label className="ght-field ght-count-field">
                  <span>Hidden test count (1–{MAX_HIDDEN_TESTS})</span>
                  <input
                    type="number"
                    min={1}
                    max={MAX_HIDDEN_TESTS}
                    value={count}
                    disabled={busy}
                    onChange={(e) => setCount(e.target.value === "" ? "" : Number(e.target.value))}
                  />
                </label>
              )}
            </div>

            {renderDynamicFields()}
          </div>

          {/* Progress */}
          {busy && (
            <div className="ght-progress-box" role="status">
              <Loader2 size={18} className="ght-spin" />
              <span>{progressText || "Processing…"}</span>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="arena-error" role="alert">
              <AlertCircle size={18} />
              <div>
                <strong>Validation failed / فشل التحقق</strong>
                <p style={{ whiteSpace: "pre-wrap" }}>{error}</p>
              </div>
            </div>
          )}

          {/* Warnings */}
          {validationResult?.warnings?.length > 0 && (
            <div className="ght-warning-box">
              {validationResult.warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          {/* Validated results */}
          {validationResult?.status === "validated" && (
            <div className="ght-results-card">
              <div className="ght-results-head">
                <div className="ght-status-ok">
                  <CheckCircle2 size={18} />
                  <span>Validated · تم التحقق بنجاح</span>
                </div>
                <div className="ght-summary-pills">
                  <span>Total: {summary.total}</span>
                  <span>Edge: {summary.edge}</span>
                  <span>Random/Large: {summary.random + summary.large}</span>
                  <span>Brute-checked: {summary.bruteChecked}</span>
                </div>
              </div>

              {selectedTests.length === 0 ? (
                <p className="ght-hint">
                  All generated tests were deleted from this preview. Click Regenerate to build a new batch.
                </p>
              ) : (
                <div className="ght-table-wrap">
                  <table className="ght-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Input</th>
                        <th>Expected Output</th>
                        <th>Test Type</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {selectedTests.map((t, idx) => (
                        <tr key={`${idx}-${t.kind}-${t.input.slice(0, 20)}`}>
                          <td>{idx + 1}</td>
                          <td>
                            <pre>{formatPreview(t.input)}</pre>
                          </td>
                          <td>
                            <pre>{formatPreview(t.expectedOutput)}</pre>
                          </td>
                          <td>
                            <span className={`ght-kind-badge ${t.kind}`}>
                              {t.kind}
                              {t.checkBrute ? " · BF" : ""}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="admin-btn ghost admin-btn-sm"
                              disabled={busy}
                              onClick={() => handleDeleteRow(idx)}
                              title="Remove test before saving"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {existingCount > 0 && (
                <div className="ght-save-mode">
                  <strong>
                    This problem already has {existingCount} hidden test(s). Choose how to save / تحتوي المسألة على اختبارات سابقة:
                  </strong>
                  <div className="ght-mode-options">
                    <label>
                      <input
                        type="radio"
                        name="ght-save-mode"
                        value="append"
                        checked={saveMode === "append"}
                        disabled={busy}
                        onChange={() => setSaveMode("append")}
                      />
                      <span>Append (keep all existing tests + add new) · إضافة</span>
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="ght-save-mode"
                        value="replace"
                        checked={saveMode === "replace"}
                        disabled={busy}
                        onChange={() => setSaveMode("replace")}
                      />
                      <span>Replace existing tests · استبدال</span>
                    </label>
                    {saveMode === "replace" && manualCount > 0 && (
                      <label className="ght-keep-manual">
                        <input
                          type="checkbox"
                          checked={keepManual}
                          disabled={busy}
                          onChange={(e) => setKeepManual(e.target.checked)}
                        />
                        <span>Keep {manualCount} manual test(s) safe · الحفاظ على الاختبارات اليدوية</span>
                      </label>
                    )}
                  </div>
                  {exceedsMaxOnSave && (
                    <p className="ght-limit-warn">
                      Kept ({keptExistingCount}) + new ({selectedTests.length}) = {keptExistingCount + selectedTests.length} exceeds max {MAX_HIDDEN_TESTS}.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="admin-modal-footer ght-footer">
          <div className="admin-footer-buttons">
            <button type="button" className="admin-btn secondary" onClick={onClose} disabled={busy}>
              Cancel / إلغاء
            </button>
            <button
              type="button"
              className="admin-btn secondary"
              onClick={handleGenerate}
              disabled={busy}
            >
              {validationResult ? <RefreshCw size={15} /> : <FlaskConical size={15} />}
              <span>
                {generating
                  ? "Validating…"
                  : validationResult
                  ? "Regenerate & Validate"
                  : "Generate & Validate"}
              </span>
            </button>
          </div>

          <button
            type="button"
            className="admin-btn primary"
            onClick={handleSave}
            disabled={
              busy ||
              validationResult?.status !== "validated" ||
              selectedTests.length === 0 ||
              exceedsMaxOnSave
            }
          >
            <Save size={15} />
            <span>
              {saving
                ? "Saving…"
                : `Save ${selectedTests.length || ""} Hidden Tests`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
