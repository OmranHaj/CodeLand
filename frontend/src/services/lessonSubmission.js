import { buildLessonProblemText } from "./aiJudgeHelper.js";

/**
 * The problem statement sent to the AI judge when a student presses Submit on a JavaScript or
 * React unit. The judge helper lists a unit's checks only when they are an array, and lessons keep
 * a single check object, so it is wrapped here; the language and the page HTML the code runs with
 * are added so the judge knows the full task.
 */
function withCheckList(unit) {
  const mission = unit?.kind === "lesson" ? unit.data?.mission : unit?.data;
  const checks = mission?.validation;
  if (!checks || Array.isArray(checks)) return unit;
  if (unit.kind === "lesson") {
    return { ...unit, data: { ...unit.data, mission: { ...mission, validation: [checks] } } };
  }
  return { ...unit, data: { ...unit.data, validation: [checks] } };
}

export function buildSubmitProblemText(unit, levelTitle, { language, pageHtml = "" } = {}) {
  const sections = [buildLessonProblemText(withCheckList(unit), levelTitle), `Language: ${language}`];
  if (String(pageHtml).trim()) {
    sections.push(`The code runs in a page with this HTML:\n${pageHtml}`);
  }
  return sections.join("\n\n---\n\n");
}
