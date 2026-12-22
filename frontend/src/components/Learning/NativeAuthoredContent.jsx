import { useState } from "react";
import { getAuthoredCodingTask } from "../../services/authoredLesson";
import { recordLessonCompletion } from "../../services/learningContentService";
import { AuthoredBlocks } from "./AuthoredLesson";
import CustomVisualization from "./CustomVisualization";
import LessonAnimation from "./animations/LessonAnimation";

// Render inside the original course briefing, using that course's own CSS module.
export default function NativeAuthoredContent({ lesson, styles, levelId, completed, onCompleted }) {
  const [passed, setPassed] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const task = getAuthoredCodingTask(lesson);
  const quizzes = lesson.blocks.filter((block) => block.type === "quiz");
  const ready = quizzes.every((quiz) => passed.includes(quiz.id));
  const card = styles.textBlock || styles.briefCard;
  const action = styles.checkButton || styles.runCodeBtn || styles.runButton || "authored-lesson-button";

  async function complete() {
    if (task || completed || saving || !ready) return;
    setSaving(true);
    setError("");
    try {
      const result = await recordLessonCompletion(levelId, lesson.id, lesson.xp, "lesson");
      if (!result?.success) throw new Error("Unable to save progress. Please retry.");
      onCompleted();
    } catch (err) {
      setError(err.message || "Unable to save progress.");
    } finally { setSaving(false); }
  }

  return <>
    {lesson.description && <div className={card}><p style={{ whiteSpace: "pre-wrap" }}>{lesson.description}</p></div>}
    {lesson.blocks.map((block) => {
      if (block.type === "text" || block.type === "tip") return <section key={block.id} className={card}>
        {block.title && <h2>{block.title}</h2>}
        <p style={{ whiteSpace: "pre-wrap" }}>{block.content}</p>
      </section>;
      if (block.type === "code" || block.type === "coding-task") return <section key={block.id} className={styles.exampleCode || card}>
        <div className={styles.codeHeader}>{block.type === "coding-task" ? "REFERENCE IMPLEMENTATION" : block.title || "CODE EXAMPLE"}</div>
        <pre style={{ overflow: "auto" }}><code>{block.type === "coding-task" ? block.referenceCode : block.code}</code></pre>
        {block.type === "coding-task" && block.sampleInput && <><strong>Sample input</strong><pre>{block.sampleInput}</pre></>}
        {block.type === "coding-task" && block.expectedOutput && <><strong>Expected output</strong><pre>{block.expectedOutput}</pre></>}
      </section>;
      if (block.type === "custom-visualization") return <section key={block.id} className={card}>
        {block.title && <h2>{block.title}</h2>}
        <CustomVisualization block={block} buttonClassName={action} />
      </section>;
      if (block.type === "animation") return <LessonAnimation key={block.id} animation={block} />;
      if (block.type === "quiz" || block.type === "practice") return <AuthoredBlocks key={block.id} blocks={[block]} onQuizPassed={(id) => setPassed((previous) => previous.includes(id) ? previous : [...previous, id])} />;
      return null;
    })}
    {!task && <div className={card}>
      {error && <p role="alert">{error}</p>}
      <button type="button" className={action} disabled={completed || saving || !ready} onClick={complete}>
        {completed ? "✓ Lesson completed" : saving ? "Saving…" : "Complete lesson"}
      </button>
    </div>}
  </>;
}
