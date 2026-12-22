import { useState } from "react";
import { ANIMATION_TEMPLATES } from "../Learning/animations/animationTemplates";
import { getAuthoredTaskLanguage } from "../../services/authoredLesson";
import { AuthoredBlocks } from "../Learning/AuthoredLesson";
import "./LessonBlocksEditor.css";

const TYPES = [
  ["text", "Explanation"], ["code", "Code example"], ["tip", "Tip"],
  ["custom-visualization", "HTML / CSS / JS visualization"],
  ["animation", "Existing animation"], ["quiz", "Self-check quiz"], ["practice", "Practice task"], ["coding-task", "Graded coding task (Run / Submit)"],
];

function newBlock(type, language) {
  const block = { id: crypto.randomUUID(), type, title: "" };
  if (type === "code") return { ...block, language, code: "" };
  if (type === "custom-visualization") return { ...block, title: "Interactive visualization", html: "<div class=\"demo\">Hello CodeLand!</div>", css: ".demo { padding: 24px; background: #7c3aed; border-radius: 12px; }", javascript: "", height: 340 };
  if (type === "animation") return { ...block, template: ANIMATION_TEMPLATES[0].id, props: {} };
  if (type === "coding-task") return { ...block, title: "Coding mission", language, content: "", starterCode: "", referenceCode: "", sampleInput: "", expectedOutput: "", starterHtml: "", starterCss: "", timeComplexity: "", spaceComplexity: "", hint: "" };
  if (type === "practice") return { ...block, content: "", language: ["cpp", "python", "javascript", "html", "css"].includes(language) ? language : "javascript", starterCode: "", customInput: "", expectedOutput: "" };
  if (type === "quiz") return { ...block, question: "", options: ["", "", "", ""], answer: 0, explanation: "" };
  return { ...block, content: "" };
}

export default function LessonBlocksEditor({ blocks, onChange, language, courseId }) {
  const taskLanguage = getAuthoredTaskLanguage(courseId, language);
  const [preview, setPreview] = useState(null);
  const replace = (index, patch) => onChange(blocks.map((block, i) => i === index ? { ...block, ...patch } : block));
  const move = (index, direction) => {
    const next = [...blocks];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    onChange(next);
  };
  return (
    <div className="lesson-builder admin-field-group full-width">
      <label>Lesson content blocks</label>
      <p className="lesson-builder-help">Add and reorder explanations, examples, diagrams and practice tasks. Visualizations use isolated HTML/CSS and optional JavaScript.</p>
      {blocks.map((block, index) => {
        const field = (name, label, rows = 3) => (
          <label className="lesson-builder-field">{label}
            <textarea rows={rows} value={block[name] || ""} spellCheck={name === "content" || name === "question" || name === "explanation"} onChange={(event) => replace(index, { [name]: event.target.value })} />
          </label>
        );
        return (
          <section className="lesson-builder-block" key={block.id}>
            <div className="lesson-builder-heading">
              <strong>{index + 1}. {TYPES.find(([type]) => type === block.type)?.[1] || block.type}</strong>
              <div>
                <button type="button" aria-label="Move block up" disabled={!index} onClick={() => move(index, -1)}>↑</button>
                <button type="button" aria-label="Move block down" disabled={index === blocks.length - 1} onClick={() => move(index, 1)}>↓</button>
                <button type="button" onClick={() => onChange(blocks.filter((_, i) => i !== index))}>Remove</button>
              </div>
            </div>
            <label className="lesson-builder-field">Heading (optional)<input value={block.title || ""} onChange={(event) => replace(index, { title: event.target.value })} /></label>
            {["text", "tip", "practice"].includes(block.type) && field("content", "Content / instructions")}
            {block.type === "practice" && <>
              <label className="lesson-builder-field">Language<select value={block.language} onChange={(event) => replace(index, { language: event.target.value })}>{["html", "css", "javascript", "cpp", "python"].map((item) => <option key={item}>{item}</option>)}</select></label>
              {field("starterCode", "Starter code", 5)}
              {!["html", "css"].includes(block.language) && <>
                {field("customInput", "Sample input (optional)")}
                {field("expectedOutput", "Expected output (optional, self-check)")}
              </>}
            </>}
            {block.type === "coding-task" && <>
              <p className="lesson-builder-help">The student will see the problem, starter code, Run and Submit. Code is evaluated using CodeLand's existing AI Judge. The reference solution is intentionally visible as an example, just like the original algorithm lessons.</p>
              <label className="lesson-builder-field">Language<input value={block.language} readOnly /></label>
              {field("content", "Problem statement / instructions", 5)}
              {field("starterCode", "Starter code for the student editor", 7)}
              {field("referenceCode", "Reference implementation / solution", 7)}
              {["css", "javascript"].includes(block.language) && field("starterHtml", "Starter page HTML", 4)}
              {courseId === "project-showcase" && field("starterCss", "Starter stylesheet (optional)", 5)}
              {block.language === "cpp" && <>
                {field("sampleInput", "Sample input (optional)")}
                {field("expectedOutput", "Sample expected output (optional)")}
                {field("timeComplexity", "Time complexity (optional)", 1)}
                {field("spaceComplexity", "Space complexity (optional)", 1)}
              </>}
              {field("hint", "Hint (optional)")}
            </>}
            {block.type === "code" && <>
              <label className="lesson-builder-field">Language<select value={block.language || language} onChange={(event) => replace(index, { language: event.target.value })}>{["html", "css", "javascript", "jsx", "cpp", "python"].map((item) => <option key={item}>{item}</option>)}</select></label>
              {field("code", "Example code", 5)}
            </>}
            {block.type === "custom-visualization" && <>
              {field("html", "HTML", 5)}
              {field("css", "CSS", 6)}
              {field("javascript", "JavaScript (optional, run on demand)", 5)}
              <label className="lesson-builder-field">Height (pixels)<input type="number" min="180" max="800" value={block.height || 340} onChange={(event) => replace(index, { height: Number(event.target.value) })} /></label>
            </>}
            {block.type === "animation" && <label className="lesson-builder-field">Animation template<select value={block.template} onChange={(event) => replace(index, { template: event.target.value, props: {} })}>{ANIMATION_TEMPLATES.map((template) => <option key={template.id} value={template.id}>{template.category} · {template.label}</option>)}</select></label>}
            {block.type === "quiz" && <>
              {field("question", "Question")}
              {(block.options || []).map((option, i) => <label key={i} className="lesson-builder-field">Option {i + 1}<input value={option} onChange={(event) => replace(index, { options: block.options.map((value, j) => i === j ? event.target.value : value) })} /></label>)}
              <label className="lesson-builder-field">Correct answer<select value={block.answer} onChange={(event) => replace(index, { answer: Number(event.target.value) })}>{(block.options || []).map((_, i) => <option key={i} value={i}>Option {i + 1}</option>)}</select></label>
              {field("explanation", "Feedback when correct")}
            </>}
          </section>
        );
      })}
      <div className="lesson-builder-actions">
        {TYPES.map(([type, label]) => <button key={type} type="button" disabled={type === "coding-task" && blocks.some((block) => block.type === "coding-task")} onClick={() => onChange([...blocks, newBlock(type, type === "coding-task" ? taskLanguage : language)])}>+ {label}</button>)}
      </div>
      <button type="button" className="admin-btn secondary" onClick={() => setPreview({ blocks: structuredClone(blocks), key: Date.now() })}>Preview lesson blocks</button>
      {preview && <div className="lesson-builder-preview" key={preview.key}>
        <div className="lesson-builder-heading"><strong>Student preview</strong><button type="button" onClick={() => setPreview(null)}>Close preview</button></div>
        <AuthoredBlocks blocks={preview.blocks} />
      </div>}
    </div>
  );
}
