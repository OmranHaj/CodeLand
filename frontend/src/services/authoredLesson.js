export const AUTHORED_LESSON = "lesson-builder";

export function isAuthoredLesson(lesson) {
  return Array.isArray(lesson?.blocks) && lesson.blocks.some((block) => block?.type === AUTHORED_LESSON);
}

// Only published, server-backed builder lessons are added to existing static curricula.
// Keep all existing exercises, metadata, ordering and visualizers untouched.
export function mergeAuthoredLessons(base = [], server = []) {
  const identity = (lesson) => String(lesson.slug || lesson.id);
  const existing = base.filter((lesson) => !isAuthoredLesson(lesson));
  const known = new Set(existing.map(identity));
  const additions = [];
  for (const lesson of server) {
    if (!isAuthoredLesson(lesson) || lesson.status !== "published" || known.has(identity(lesson))) continue;
    known.add(identity(lesson));
    additions.push({ ...lesson, id: identity(lesson) });
  }
  if (!additions.length && existing.length === base.length) return base;
  // Insert by order without reordering the existing curriculum.
  const entries = existing.map((lesson, index) => ({ lesson, order: Number(lesson.order) || index + 1 }));
  for (const lesson of additions.sort((a, b) => (Number(a.order) || Infinity) - (Number(b.order) || Infinity))) {
    const order = Number(lesson.order) || Infinity;
    const index = entries.findIndex((entry) => entry.order > order);
    entries.splice(index === -1 ? entries.length : index, 0, { lesson, order });
  }
  return entries.map((entry) => entry.lesson);
}

export function buildVisualizationDocument(block, enableScript = false) {
  const html = String(block?.html || "");
  const css = String(block?.css || "").replace(/<\/style/gi, "<\\/style");
  const js = enableScript ? String(block?.javascript || "").replace(/<\/script/gi, "<\\/script") : "";
  // The iframe has an opaque origin, no storage/parent access and no resource loads.
  const csp = "default-src 'none'; script-src " + (enableScript ? "'unsafe-inline'" : "'none'") +
    "; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="' +
    csp + '"><style>body{margin:0;padding:16px;box-sizing:border-box;font:16px system-ui;color:#e2e8f0;background:#111827}*{box-sizing:border-box}' +
    css + '</style></head><body>' + html + (enableScript && js ? '<script>' + js + '</script>' : '') + '</body></html>';
}

// A coding task is a lesson block, not a separate contest/challenge record.
export function getAuthoredCodingTask(lesson) {
  return isAuthoredLesson(lesson) ? lesson.blocks.find((block) => block?.type === "coding-task") || null : null;
}

export function getAuthoredTaskLanguage(courseId, fallback = "cpp") {
  if (courseId?.startsWith("algo-") || courseId?.startsWith("cpp-")) return "cpp";
  return ({ "html-foundations": "html", "css-styling": "css", "javascript-core": "javascript", "react-nexus": "jsx", "project-showcase": "jsx" })[courseId] || fallback;
}

export function buildAuthoredProblemText(lesson, levelTitle = "") {
  const task = getAuthoredCodingTask(lesson);
  if (!task) return "";
  return [
    `Course: ${levelTitle}`, `Lesson: ${lesson.title}`,
    `Language: ${task.language}`, `Task: ${task.content}`,
    task.sampleInput && `Sample input:\n${task.sampleInput}`,
    task.expectedOutput && `Sample expected output:\n${task.expectedOutput}`,
    task.timeComplexity && `Required time complexity: ${task.timeComplexity}`,
    task.spaceComplexity && `Required space complexity: ${task.spaceComplexity}`,
    task.starterHtml && `Page HTML:\n${task.starterHtml}`,
    task.starterCss && `Starter stylesheet:\n${task.starterCss}`,
    `Reference implementation:\n${task.referenceCode}`,
  ].filter(Boolean).join("\n\n");
}

export function adaptAuthoredAlgorithmLesson(lesson) {
  if (!isAuthoredLesson(lesson)) return lesson;
  const task = getAuthoredCodingTask(lesson);
  const example = lesson.blocks.find((block) => block.type === "code" && block.language === "cpp");
  return {
    ...lesson,
    task: task?.content || "",
    cppCode: task?.referenceCode || example?.code || "",
    starterCode: task?.starterCode || "",
    timeComplexity: task?.timeComplexity || "",
    spaceComplexity: task?.spaceComplexity || "",
    sampleInput: task?.sampleInput || "",
  };
}

// Adapt only authored lessons to the existing native editor's data contract.
export function adaptAuthoredCourseLesson(lesson, courseId) {
  if (!isAuthoredLesson(lesson)) return lesson;
  const task = getAuthoredCodingTask(lesson);
  if (!task) return lesson;
  const mission = {
    title: task.title || "Coding mission", instructions: task.content,
    starterCode: task.starterCode, starterHtml: task.starterHtml || "",
    hints: task.hint ? [task.hint] : [], validation: [],
  };
  if (courseId === "html-foundations" || courseId === "css-styling") {
    return { ...lesson, blocks: [...lesson.blocks.filter((block) => block.id !== task.id + "-native"), {
      type: "interactive", id: task.id + "-native", ...mission,
      starterCss: task.language === "css" ? task.starterCode : "",
    }] };
  }
  return { ...lesson, mission };
}

export const MAX_LESSON_HIDDEN_TESTS = 30;

export function validateLessonHiddenTests(hiddenTests) {
  if (!Array.isArray(hiddenTests)) return "Hidden tests must be a list.";
  if (hiddenTests.length > MAX_LESSON_HIDDEN_TESTS) {
    return `Maximum ${MAX_LESSON_HIDDEN_TESTS} hidden tests per lesson.`;
  }
  const seen = new Set();
  for (const [index, test] of hiddenTests.entries()) {
    if (!test || typeof test !== "object") return `Hidden test #${index + 1} is invalid.`;
    const input = typeof test.input === "string" ? test.input : "";
    const expectedOutput = typeof test.expectedOutput === "string" ? test.expectedOutput : "";
    if (!expectedOutput.trim()) {
      return `Hidden test #${index + 1}: expected output is required.`;
    }
    if (input.length > 10000 || expectedOutput.length > 10000) {
      return `Hidden test #${index + 1}: input and expected output must be under 10,000 characters.`;
    }
    const key = `${input.replace(/\r\n/g, "\n").trim()}\u0000${expectedOutput.replace(/\r\n/g, "\n").trim()}`;
    if (seen.has(key)) {
      return `Hidden test #${index + 1} duplicates another hidden test.`;
    }
    seen.add(key);
  }
  return "";
}

export function validateAuthoredBlocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) return "Add at least one content block.";
  if (blocks.length > 50) return "A lesson can contain up to 50 blocks.";
  const ids = new Set();
  if (blocks.filter((block) => block?.type === "coding-task").length > 1) return "Add only one graded coding task per lesson.";
  const nonempty = (value) => typeof value === "string" && Boolean(value.trim());
  for (const [index, block] of blocks.entries()) {
    const prefix = "Block " + (index + 1) + ": ";
    if (!block || !nonempty(block.id) || ids.has(block.id) || !["text", "tip", "code", "custom-visualization", "quiz", "animation", "practice", "coding-task"].includes(block.type)) return prefix + "invalid block.";
    ids.add(block.id);
    if (["text", "tip", "practice"].includes(block.type) && !nonempty(block.content)) return prefix + "write some content.";
    if (block.type === "code" && !nonempty(block.code)) return prefix + "enter example code.";
    if (block.type === "custom-visualization" && !nonempty(block.html)) return prefix + "enter HTML for the visualization.";
    if (block.type === "quiz" && (!nonempty(block.question) || !Array.isArray(block.options) || block.options.length < 2 || block.options.some((option) => !nonempty(option)) || !Number.isInteger(block.answer) || block.answer < 0 || block.answer >= block.options.length)) return prefix + "enter a question, options and correct answer.";
    if (block.type === "animation" && !nonempty(block.template)) return prefix + "select a template.";
    if (block.type === "coding-task" && (!["cpp", "html", "css", "javascript", "jsx"].includes(block.language) || !nonempty(block.content) || !nonempty(block.starterCode) || !nonempty(block.referenceCode))) return prefix + "choose a language and enter the task, starter code and reference solution.";
  }
  if (JSON.stringify(blocks).length > 60000) return "Lesson content is too large (maximum 60,000 characters).";
  return "";
}
