import { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { runVsCodeStyle } from "../../services/judgeService";
import { recordLessonCompletion } from "../../services/learningContentService";
import { AUTHORED_LESSON } from "../../services/authoredLesson";
import CustomVisualization from "./CustomVisualization";
import LessonAnimation from "./animations/LessonAnimation";
import "./AuthoredLesson.css";

function SelfCheck({ block, onPassed }) {
  const [selected, setSelected] = useState(null);
  const [checked, setChecked] = useState(false);
  const right = checked && selected === block.answer;
  return (
    <div className="authored-quiz">
      <strong>{block.question}</strong>
      {(block.options || []).map((option, index) => (
        <button type="button" key={index} aria-pressed={selected === index} disabled={right}
          className={selected === index ? "authored-selected" : ""} onClick={() => { setSelected(index); setChecked(false); }}>
          {String.fromCharCode(65 + index)}. {option}
        </button>
      ))}
      <button type="button" className="authored-lesson-button" disabled={selected === null || right} onClick={() => { setChecked(true); if (selected === block.answer) onPassed(); }}>Check answer</button>
      {checked && <p role="status">{right ? (block.explanation || "Correct!") : "Not quite. Try again."}</p>}
    </div>
  );
}

function Practice({ block }) {
  const [code, setCode] = useState(block.starterCode || "");
  const [stdin, setStdin] = useState(block.customInput || "");
  const [waitingForInput, setWaitingForInput] = useState(false);
  const [output, setOutput] = useState(null);
  const [rendered, setRendered] = useState(null);
  const [busy, setBusy] = useState(false);
  const language = block.language || "javascript";
  const visual = language === "html" || language === "css";
  async function run(overrideInput = null) {
    if (busy) return;
    if (visual) { setRendered(code); return; }
    setBusy(true); setOutput(null); setWaitingForInput(false);
    try {
      const result = await runVsCodeStyle({ code, language, customInput: stdin, overrideInput });
      if (result.status === "WAITING_FOR_INPUT") {
        setWaitingForInput(true);
        setOutput({
          text: `${result.stdout ? `${result.stdout}\n` : ""}Syntax OK — enter input (stdin) below and press Enter to run.`,
          matches: null,
        });
        return;
      }
      const value = result.stdout || result.compileError || result.stderr || result.error || "";
      const resultText = Array.isArray(value) ? value.join("\n") : String(value);
      setOutput({ text: resultText, matches: block.expectedOutput ? resultText.trim() === block.expectedOutput.trim() : null });
    } catch (error) {
      setOutput({ text: error.message || "Execution failed.", matches: null });
    } finally { setBusy(false); }
  }
  return <div className="authored-practice">
    <p className="authored-prose">{block.content}</p>
    <label>Code ({language})<textarea value={code} rows={8} spellCheck={false} onChange={(event) => { setCode(event.target.value); setOutput(null); setWaitingForInput(false); }} /></label>
    {!visual && <label>Input / stdin (optional)<textarea value={stdin} rows={2} spellCheck={false} placeholder="Enter input values (stdin)..." onChange={(event) => setStdin(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && waitingForInput && !event.shiftKey) { event.preventDefault(); run(stdin); } }} /></label>}
    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
      <button type="button" className="cl-btn-run" disabled={busy} onClick={() => run()}>
        {busy ? <Loader2 size={15} className="cl-btn-spin" /> : <Play size={15} fill="currentColor" />}
        {busy ? "Running..." : visual ? "Preview" : waitingForInput ? "Send & Run" : "Run"}
      </button>
    </div>
    {rendered !== null && visual && <CustomVisualization block={{ title: "Practice preview", html: language === "html" ? rendered : '<div class="demo">CodeLand preview</div>', css: language === "css" ? rendered : "" }} />}
    {output && <><pre role="status">{output.text || "(No output)"}</pre>{output.matches !== null && <p>{output.matches ? "Output matches the example." : "Output differs from the example."}</p>}</>}
  </div>;
}

export function AuthoredBlocks({ blocks = [], onQuizPassed = () => {} }) {
  return blocks.filter((block) => block && block.type !== AUTHORED_LESSON).map((block, index) => (
    <section className="authored-block" key={block.id || index}>
      {block.title && <h2>{block.title}</h2>}
      {["text", "tip"].includes(block.type) && <p className="authored-prose">{block.content}</p>}
      {block.type === "practice" && <Practice block={block} />}
      {block.type === "coding-task" && <>
        <p className="authored-prose">{block.content}</p>
        <strong>Reference implementation</strong><pre><code>{block.referenceCode}</code></pre>
        <strong>Student editor (starter code)</strong><pre><code>{block.starterCode}</code></pre>
        <span className="authored-muted">Run / Submit available in the course's native editor.</span>
      </>}
      {block.type === "code" && <><span className="authored-muted">{block.language || "Code"}</span><pre><code>{block.code}</code></pre></>}
      {block.type === "custom-visualization" && <CustomVisualization block={block} />}
      {block.type === "animation" && <LessonAnimation animation={block} />}
      {block.type === "quiz" && <SelfCheck block={block} onPassed={() => onQuizPassed(block.id)} />}
    </section>
  ));
}

// Render only newly authored lessons; all existing lessons keep their original UI and judging.
export default function AuthoredLesson({ lesson, levelId, completed, units, onSelect, onCompleted, onBack }) {
  const [passed, setPassed] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const quizzes = (lesson.blocks || []).filter((block) => block.type === "quiz");
  const ready = quizzes.every((block) => passed.includes(block.id));
  const finish = async () => {
    if (saving || completed || !ready) return;
    setSaving(true); setError("");
    try {
      const result = await recordLessonCompletion(levelId, lesson.id, lesson.xp, "lesson");
      if (!result?.success) throw new Error("Could not save your progress. Please try again.");
      onCompleted();
    } catch (err) {
      setError(err.message || "Could not save your progress.");
    } finally { setSaving(false); }
  };
  return (
    <main className="authored-lesson-page">
      <header className="authored-header">
        <button type="button" className="authored-lesson-button" onClick={onBack}>← Back to world</button>
        <span>CODELAND · LESSON LAB</span>
      </header>
      <div className="authored-layout">
        <aside className="authored-sidebar">
          <h2>Course content</h2>
          {units.map((unit) => <button type="button" key={unit.id} disabled={unit.locked}
            aria-current={unit.id === lesson.id ? "page" : undefined} onClick={() => onSelect(unit.id)}>
            {unit.completed ? "✓ " : unit.locked ? "🔒 " : ""}{unit.title}
          </button>)}
        </aside>
        <article className="authored-main">
          <span className="authored-muted">{lesson.difficulty} · {lesson.estimatedMinutes} min · {lesson.xp} XP</span>
          <h1>{lesson.title}</h1>
          {lesson.subtitle && <p>{lesson.subtitle}</p>}
          {lesson.description && <p className="authored-prose">{lesson.description}</p>}
          <AuthoredBlocks blocks={lesson.blocks} onQuizPassed={(id) => setPassed((previous) => previous.includes(id) ? previous : [...previous, id])} />
          <footer className="authored-footer">
            {error && <p role="alert">{error}</p>}
            {!completed && !ready && <p>Complete each self-check to finish this lesson.</p>}
            <button type="button" className="authored-lesson-button" disabled={completed || saving || !ready} onClick={finish}>
              {completed ? "✓ Lesson completed" : saving ? "Saving…" : "Complete lesson"}
            </button>
          </footer>
        </article>
      </div>
    </main>
  );
}
