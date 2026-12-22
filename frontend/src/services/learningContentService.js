import { HTML_FOUNDATIONS_CONTENT } from "../data/htmlFoundationsContent";
import { CSS_STYLING_CONTENT } from "../data/cssStylingContent";
import { JAVASCRIPT_CORE_CONTENT } from "../data/javascriptCoreContent";
import { REACT_NEXUS_CONTENT } from "../data/reactNexusContent";
import { PROJECT_SHOWCASE_CONTENT } from "../data/projectShowcaseContent";
import cppSyntaxCoreContent from "../data/cppSyntaxCoreContent";
import cppDataCircuitsContent from "../data/cppDataCircuitsContent";
import cppLogicGatesContent from "../data/cppLogicGatesContent";
import cppFunctionEngineContent from "../data/cppFunctionEngineContent";
import cppArrayMatrixContent from "../data/cppArrayMatrixContent";
import cppMemoryVaultContent from "../data/cppMemoryVaultContent";
import cppObjectForgeContent from "../data/cppObjectForgeContent";
import cppStlCommandContent from "../data/cppStlCommandContent";
import cppFinalSystemContent from "../data/cppFinalSystemContent";
import { apiRequest } from "./api";
import { getCourseLessons } from "./adminLessonService.js";
import { mergeAuthoredLessons } from "./authoredLesson.js";

/* ====================================================== */
/* CONFIG */
/* ====================================================== */

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

const USE_MOCK_API =
  String(import.meta.env.VITE_USE_MOCK_API).toLowerCase() === "true";

/*
  Levels previously forced to local mock are now served
  directly from PostgreSQL via /learning/levels/:levelId.
*/

const FORCE_LOCAL_LEVELS = [
  // "html-foundations",
  // "css-styling",
  // "javascript-core",
  // "react-nexus",
  // "project-showcase",
];

/* ====================================================== */
/* MOCK CONTENT */
/* ====================================================== */

const MOCK_LEVEL_CONTENT = {
  "html-foundations": HTML_FOUNDATIONS_CONTENT,

  "css-styling": CSS_STYLING_CONTENT,

  "javascript-core": JAVASCRIPT_CORE_CONTENT,

  "react-nexus": REACT_NEXUS_CONTENT,

  "project-showcase": PROJECT_SHOWCASE_CONTENT,

  "cpp-syntax-core": cppSyntaxCoreContent,
  "cpp-data-circuits": cppDataCircuitsContent,
  "cpp-logic-gates": cppLogicGatesContent,
  "cpp-function-engine": cppFunctionEngineContent,
  "cpp-array-matrix": cppArrayMatrixContent,
  "cpp-memory-vault": cppMemoryVaultContent,
  "cpp-object-forge": cppObjectForgeContent,
  "cpp-stl-command": cppStlCommandContent,
  "cpp-final-system": cppFinalSystemContent,
};

/* ====================================================== */
/* HELPERS */
/* ====================================================== */

function normalizeLevelId(levelId = "") {
  return String(levelId).trim().toLowerCase();
}

function sortByOrder(items = []) {
  return [...items].sort(
    (a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0),
  );
}

function getPublishedItems(items = []) {
  return items.filter((item) => {
    return item?.status !== "draft";
  });
}

function normalizeLevelContent(content) {
  if (!content) {
    return null;
  }

  const levelId = content.id || content.slug;
  let rawLessons = content.lessons || [];

  if (levelId) {
    try {
      const overlaid = getCourseLessons(levelId);
      if (Array.isArray(overlaid) && overlaid.length > 0) {
        rawLessons = overlaid;
      }
    } catch (err) {
      console.warn("[CodeLand Admin] Error applying lesson overlay:", err);
    }
  }

  const lessons = getPublishedItems(sortByOrder(mergeAuthoredLessons(rawLessons, content.lessons || [])));
  const challenges = getPublishedItems(sortByOrder(content.challenges || []));

  return {
    ...content,
    lessons,
    challenges,
  };
}

/* ====================================================== */
/* MOCK API */
/* ====================================================== */

async function getMockLevelContent(levelId) {
  const normalizedLevelId = normalizeLevelId(levelId);

  const content = MOCK_LEVEL_CONTENT[normalizedLevelId];

  if (!content) {
    throw new Error(
      `Learning content not found for level "${normalizedLevelId}".`,
    );
  }

  /*
    Keep this asynchronous so the frontend behaves
    similarly to the future backend API.
  */

  await Promise.resolve();

  return normalizeLevelContent(content);
}

/*
  The database keeps no checks for the HTML and CSS challenges (their tasks are empty),
  so each challenge without requirements takes them from the local content by slug.
  Without this, an empty answer would pass.
*/
function withLocalChecks(content, levelId) {
  const local = MOCK_LEVEL_CONTENT[levelId];

  if (!local || !Array.isArray(content?.challenges)) {
    return content;
  }

  const localChallenges = new Map(
    (local.challenges || []).map((challenge) => [challenge.slug || challenge.id, challenge]),
  );

  return {
    ...content,
    challenges: content.challenges.map((challenge) => {
      if (Array.isArray(challenge.requirements) && challenge.requirements.length > 0) {
        return challenge;
      }

      const requirements = localChallenges.get(challenge.slug || challenge.id)?.requirements;

      return requirements?.length ? { ...challenge, requirements } : challenge;
    }),
  };
}

/* ====================================================== */
/* REAL API */
/* ====================================================== */

async function requestLevelContent(levelId) {
  const normalizedLevelId = normalizeLevelId(levelId);

  try {
    const response = await fetch(
      `${API_URL}/learning/levels/${encodeURIComponent(normalizedLevelId)}`,
      {
        method: "GET",

        headers: {
          Accept: "application/json",
        },
      },
    );

    if (!response.ok) {
      /*
      // MOCK DATA: Commented out to serve only from PostgreSQL database
      if (MOCK_LEVEL_CONTENT[normalizedLevelId]) {
        console.warn(
          `[CodeLand] Backend learning endpoint not found for "${normalizedLevelId}". Falling back to local content.`,
        );
        return getMockLevelContent(normalizedLevelId);
      }
      */

      let message = "Unable to load learning content.";

      try {
        const errorData = await response.json();

        message = errorData?.message || errorData?.error || message;
      } catch {
        // Keep fallback message.
      }

      throw new Error(message);
    }

    const data = await response.json();

    const content = data?.level || data?.data || data;

    return normalizeLevelContent(withLocalChecks(content, normalizedLevelId));
  } catch (error) {
    /*
    // MOCK DATA: Commented out to serve only from PostgreSQL database
    if (MOCK_LEVEL_CONTENT[normalizedLevelId]) {
      console.warn(
        `[CodeLand] Failed to connect to backend for "${normalizedLevelId}". Falling back to local content.`,
        error,
      );
      return getMockLevelContent(normalizedLevelId);
    }
    */

    throw error;
  }
}

/* ====================================================== */
/* LEVEL CONTENT */
/* ====================================================== */

export async function getLevelContent(levelId) {
  if (!levelId) {
    throw new Error("A level id is required.");
  }

  const normalizedLevelId = normalizeLevelId(levelId);

  /*
    TEMP:
    Force selected frontend levels to use
    their local content while development
    is still in progress.
  */

  if (FORCE_LOCAL_LEVELS.includes(normalizedLevelId)) {
    const content = await getMockLevelContent(normalizedLevelId);

    console.log(`🔥 ${normalizedLevelId.toUpperCase()} SOURCE: LOCAL MOCK`);

    return content;
  }

  /*
    // MOCK DATA: Commented out to serve only from PostgreSQL database
    Global mock mode.
    if (USE_MOCK_API || getUser()?.isDemo) {
      return getMockLevelContent(normalizedLevelId);
    }
  */

  /*
    Otherwise use the real backend API.
  */

  return requestLevelContent(normalizedLevelId);
}

/* ====================================================== */
/* LESSONS */
/* ====================================================== */

export async function getLevelLessons(levelId) {
  const content = await getLevelContent(levelId);

  return content.lessons || [];
}

export async function getLesson(levelId, lessonId) {
  if (!lessonId) {
    throw new Error("A lesson id is required.");
  }

  const lessons = await getLevelLessons(levelId);

  const lesson = lessons.find(
    (item) => item.id === lessonId || item.slug === lessonId,
  );

  if (!lesson) {
    throw new Error(`Lesson "${lessonId}" was not found.`);
  }

  return lesson;
}

/* ====================================================== */
/* CHALLENGES */
/* ====================================================== */

export async function getLevelChallenges(levelId) {
  const content = await getLevelContent(levelId);

  return content.challenges || [];
}

export async function getChallenge(levelId, challengeId) {
  if (!challengeId) {
    throw new Error("A challenge id is required.");
  }

  const challenges = await getLevelChallenges(levelId);

  const challenge = challenges.find(
    (item) => item.id === challengeId || item.slug === challengeId,
  );

  if (!challenge) {
    throw new Error(`Challenge "${challengeId}" was not found.`);
  }

  return challenge;
}

/* ====================================================== */
/* CONTENT SUMMARY */
/* ====================================================== */

export async function getLevelContentSummary(levelId) {
  const content = await getLevelContent(levelId);

  const lessons = content.lessons || [];

  const challenges = content.challenges || [];

  const totalLessonXp = lessons.reduce(
    (total, lesson) => total + (Number(lesson?.xp) || 0),
    0,
  );

  const totalChallengeXp = challenges.reduce(
    (total, challenge) => total + (Number(challenge?.xp) || 0),
    0,
  );

  const lessonMinutes = lessons.reduce(
    (total, lesson) => total + (Number(lesson?.estimatedMinutes) || 0),
    0,
  );

  const challengeMinutes = challenges.reduce(
    (total, challenge) => total + (Number(challenge?.estimatedMinutes) || 0),
    0,
  );

  return {
    id: content.id,

    slug: content.slug,

    title: content.title,

    subtitle: content.subtitle,

    description: content.description,

    accent: content.accent,

    secondaryAccent: content.secondaryAccent,

    status: content.status,

    version: content.version,

    lessonCount: lessons.length,

    challengeCount: challenges.length,

    totalUnits: lessons.length + challenges.length,

    totalXp: totalLessonXp + totalChallengeXp,

    estimatedMinutes:
      Number(content.estimatedMinutes) || lessonMinutes + challengeMinutes,
  };
}

/* ====================================================== */
/* MOCK HELPERS */
/* ====================================================== */

export function hasMockLevelContent(levelId) {
  const normalizedLevelId = normalizeLevelId(levelId);

  return Boolean(MOCK_LEVEL_CONTENT[normalizedLevelId]);
}

export function getMockLevelIds() {
  return Object.keys(MOCK_LEVEL_CONTENT);
}

/* ====================================================== */
/* CONFIG INFO */
/* ====================================================== */

export function getLearningContentConfig() {
  return {
    apiUrl: API_URL,

    useMockApi: USE_MOCK_API,

    forceLocalLevels: [...FORCE_LOCAL_LEVELS],
  };
}

/* ====================================================== */
/* BACKEND SYNC */
/* ====================================================== */

// The server awards the lesson's XP from the database; _xp is ignored and kept so existing callers still work.
export async function recordLessonCompletion(levelId, lessonId, _xp, unitType = "lesson", quizAnswer = undefined) {
  try {
    const token = localStorage.getItem("codeland_token");
    if (!token) return null;

    return await apiRequest("/learning/complete-lesson", {
      method: "POST",
      body: JSON.stringify({ levelId, lessonId, unitType, quizAnswer }),
    });
  } catch (err) {
    console.warn("[CodeLand] Progress sync warning:", err);
    return null;
  }
}

export async function fetchStudentProgress() {
  const token = localStorage.getItem("codeland_token");
  if (!token) {
    throw new Error("No authorization token found. Please sign in.");
  }

  return await apiRequest("/learning/progress/me", {
    method: "GET",
  });
}

export const getStudentProgress = fetchStudentProgress;

// The server grades the answer and awards XP itself.
export async function submitChallengeProgress(challengeId, submittedCode = "") {
  try {
    const token = localStorage.getItem("codeland_token");
    if (!token) return null;

    return await apiRequest("/learning/challenges/submit", {
      method: "POST",
      body: JSON.stringify({
        challengeId: String(challengeId),
        submittedCode: String(submittedCode),
      }),
    });
  } catch (err) {
    console.warn("[CodeLand] Submit challenge warning:", err);
    return null;
  }
}

export async function fetchMyChallengeSubmissions() {
  try {
    const token = localStorage.getItem("codeland_token");
    if (!token) return null;

    return await apiRequest("/learning/challenges/my-submissions", {
      method: "GET",
    });
  } catch (err) {
    console.warn("[CodeLand] Fetch challenge submissions warning:", err);
    return null;
  }
}

