import { getAuthoredTaskLanguage, MAX_LESSON_HIDDEN_TESTS } from "../../services/authoredLesson";
import "./LessonBlocksEditor.css";

function helperTextForLanguage(language) {
  if (language === "cpp") {
    return "Optional. On Submit, the student's code executes against each Input (stdin) and compares stdout with Expected output. Never shown to students.";
  }
  if (language === "javascript") {
    return "Optional. Console JS solutions execute with Input (stdin) / Expected output (stdout); browser DOM solutions are evaluated server-side by the AI Judge against these scenarios. Never shown to students.";
  }
  return "Optional. On Submit, these confidential scenarios and expected behaviors are evaluated server-side by the AI Judge. Never shown to students.";
}

export default function LessonHiddenTestsEditor({
  tests = [],
  onChange,
  courseId,
  language,
}) {
  const effectiveLanguage = getAuthoredTaskLanguage(courseId, language);
  const isAiScenario = ["html", "css", "jsx"].includes(effectiveLanguage);
  const inputLabel = isAiScenario ? "Scenario / input (optional)" : "Input / stdin (optional)";
  const outputLabel = isAiScenario ? "Expected behavior / output *" : "Expected output / stdout *";

  const addTest = () => {
    if (tests.length >= MAX_LESSON_HIDDEN_TESTS) return;
    onChange([...tests, { id: crypto.randomUUID(), input: "", expectedOutput: "" }]);
  };

  const updateTest = (index, field, value) => {
    onChange(tests.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  };

  const removeTest = (index) => {
    onChange(tests.filter((_, i) => i !== index));
  };

  return (
    <div className="lesson-builder lesson-hidden-tests admin-field-group full-width">
      <div className="lesson-builder-heading">
        <label style={{ margin: 0 }}>Hidden tests (optional)</label>
        <span className="lesson-hidden-tests-badge">
          {tests.length} / {MAX_LESSON_HIDDEN_TESTS}
        </span>
      </div>
      <p className="lesson-builder-help">{helperTextForLanguage(effectiveLanguage)}</p>

      {tests.map((test, index) => (
        <section className="lesson-builder-block" key={test.id || index}>
          <div className="lesson-builder-heading">
            <strong>Hidden test #{index + 1}</strong>
            <button type="button" onClick={() => removeTest(index)}>
              Remove
            </button>
          </div>
          <label className="lesson-builder-field">
            {inputLabel}
            <textarea
              rows={2}
              value={test.input || ""}
              spellCheck={isAiScenario}
              placeholder={isAiScenario ? "e.g. Empty list or mobile width 375px" : "Leave blank if no stdin is needed"}
              onChange={(event) => updateTest(index, "input", event.target.value)}
            />
          </label>
          <label className="lesson-builder-field">
            {outputLabel}
            <textarea
              rows={2}
              value={test.expectedOutput || ""}
              spellCheck={isAiScenario}
              placeholder={isAiScenario ? "e.g. Displays a <h1> heading and keeps 2-column grid" : "Exact expected output"}
              onChange={(event) => updateTest(index, "expectedOutput", event.target.value)}
            />
          </label>
        </section>
      ))}

      <div className="lesson-builder-actions">
        <button
          type="button"
          disabled={tests.length >= MAX_LESSON_HIDDEN_TESTS}
          onClick={addTest}
        >
          + Add hidden test
        </button>
      </div>
    </div>
  );
}
