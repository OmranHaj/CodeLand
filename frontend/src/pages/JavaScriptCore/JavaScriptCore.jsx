import NativeAuthoredContent from "../../components/Learning/NativeAuthoredContent";
import { adaptAuthoredCourseLesson, buildAuthoredProblemText, getAuthoredCodingTask, isAuthoredLesson } from "../../services/authoredLesson";
import { useEffect, useMemo, useRef, useState } from "react";

import { useNavigate } from "react-router-dom";

import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Code2,
  Lightbulb,
  Loader2,
  LockKeyhole,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Terminal,
  Trophy,
  XCircle,
} from "lucide-react";

import {
  completeWebWorldLevel,
  updateWebWorldLevelProgress,
} from "../../data/webWorldLevels";

import { getLevelContent, recordLessonCompletion, fetchStudentProgress } from "../../services/learningContentService";

import LessonRobot from "../../components/Learning/LessonRobot";
import LessonAnimation from "../../components/Learning/animations/LessonAnimation";
import LessonExplanationPanel from "../../components/Learning/LessonExplanationPanel";
import AiVerdictCard from "../../components/Learning/AiVerdictCard";

import { submitWithAiJudge } from "../../services/judgeService";
import { buildSubmitProblemText } from "../../services/lessonSubmission";
import { checkPageCodeFinishes, newRunToken, previewScripts, runJavaScript } from "../../services/javascriptRunner";

import styles from "./JavaScriptCore.module.css";

const LEVEL_ID = "javascript-core";

/* ====================================================== */
/* USER */
/* ====================================================== */

function getCurrentUser() {
  try {
    const storedUser = localStorage.getItem("codeland_current_user");

    return storedUser ? JSON.parse(storedUser) : null;
  } catch {
    return null;
  }
}

/* ====================================================== */
/* PROGRESS STORAGE */
/* ====================================================== */

function getLearningProgressKey(userId) {
  return `codeland_learning_progress_${userId}_${LEVEL_ID}`;
}

function getDefaultProgress() {
  return {
    completedLessonIds: [],
    completedChallengeIds: [],

    xp: 0,

    drafts: {},

    lastActiveUnitId: null,
  };
}

function loadLearningProgress(userId) {
  try {
    const saved = localStorage.getItem(getLearningProgressKey(userId));

    if (!saved) {
      return getDefaultProgress();
    }

    const parsed = JSON.parse(saved);

    const xp = Number(parsed.xp);

    return {
      ...getDefaultProgress(),

      ...parsed,

      completedLessonIds: Array.isArray(parsed.completedLessonIds)
        ? [...new Set(parsed.completedLessonIds)]
        : [],

      completedChallengeIds: Array.isArray(parsed.completedChallengeIds)
        ? [...new Set(parsed.completedChallengeIds)]
        : [],

      xp: Number.isFinite(xp) ? Math.max(0, xp) : 0,

      drafts:
        parsed.drafts && typeof parsed.drafts === "object" ? parsed.drafts : {},

      lastActiveUnitId:
        typeof parsed.lastActiveUnitId === "string"
          ? parsed.lastActiveUnitId
          : null,
    };
  } catch {
    return getDefaultProgress();
  }
}

function saveLearningProgress(userId, progress) {
  try {
    localStorage.setItem(
      getLearningProgressKey(userId),
      JSON.stringify(progress),
    );
  } catch (error) {
    console.error(
      "[CodeLand] Unable to save JavaScript learning progress:",
      error,
    );
  }
}

function sanitizeLearningProgress(progress, content) {
  const lessonIds = new Set(
    (content?.lessons || []).map((lesson) => lesson.id),
  );

  const challengeIds = new Set(
    (content?.challenges || []).map((challenge) => challenge.id),
  );

  const validUnitIds = new Set([...lessonIds, ...challengeIds]);

  const completedLessonIds = [
    ...new Set(progress.completedLessonIds || []),
  ].filter((id) => lessonIds.has(id));

  const completedChallengeIds = [
    ...new Set(progress.completedChallengeIds || []),
  ].filter((id) => challengeIds.has(id));

  const drafts = Object.fromEntries(
    Object.entries(progress.drafts || {}).filter(([unitId]) =>
      validUnitIds.has(unitId),
    ),
  );

  const xp = Number(progress.xp);

  return {
    ...getDefaultProgress(),
    ...progress,
    completedLessonIds,
    completedChallengeIds,
    xp: Number.isFinite(xp) ? Math.max(0, xp) : 0,
    drafts,
    lastActiveUnitId: validUnitIds.has(progress.lastActiveUnitId)
      ? progress.lastActiveUnitId
      : null,
  };
}

/* ====================================================== */
/* STATIC HTML PREVIEW */
/* ====================================================== */

function createPreviewDocument(html = "") {
  const content =
    String(html || "").trim() ||
    `
      <div class="empty-preview">
        JavaScript preview will appear here.
      </div>
    `;

  return `
<!DOCTYPE html>

<html>
  <head>
    <meta charset="UTF-8" />

    <style>
      * {
        box-sizing: border-box;
      }

      html,
      body {
        min-height: 100%;
      }

      body {
        margin: 0;
        padding: 30px;

        display: grid;
        place-items: center;

        font-family:
          Inter,
          system-ui,
          sans-serif;

        background:
          radial-gradient(
            circle at 50% 0%,
            rgba(255, 216, 77, 0.15),
            transparent 45%
          ),
          #f7f8fc;

        color: #161925;
      }

      button {
        min-height: 42px;

        padding: 0 18px;

        border: 0;
        border-radius: 10px;

        color: #10131d;

        background:
          linear-gradient(
            135deg,
            #ffd84d,
            #ffaf45
          );

        font: inherit;
        font-weight: 800;

        cursor: pointer;
      }

      .card {
        width: min(360px, 100%);

        padding: 26px;

        border:
          1px solid
          rgba(30, 34, 55, 0.09);

        border-radius: 18px;

        background: #ffffff;

        box-shadow:
          0 18px 50px
          rgba(30, 34, 55, 0.12);
      }

      .card h2 {
        margin-top: 0;
      }

      .card p {
        color: #667085;
      }

      .empty-preview {
        color: #8a91a5;

        font-size: 14px;
      }
    </style>
  </head>

  <body>
    ${content}
  </body>
</html>
`;
}

/* ====================================================== */
/* MAIN PAGE */
/* ====================================================== */

function JavaScriptCore() {
  const navigate = useNavigate();

  const currentUser = useMemo(() => getCurrentUser(), []);

  const userId = currentUser?.id || currentUser?.email || "guest";

  useEffect(() => {
    if (!currentUser) {
      navigate("/login", {
        replace: true,
      });
    }
  }, [currentUser, navigate]);

  /* ==================================================== */
  /* CONTENT */
  /* ==================================================== */

  const [content, setContent] = useState(null);

  const [loading, setLoading] = useState(true);

  const [loadError, setLoadError] = useState("");

  /* ==================================================== */
  /* PROGRESS */
  /* ==================================================== */

  const [learningProgress, setLearningProgress] = useState(() =>
    loadLearningProgress(userId),
  );

  /* ==================================================== */
  /* ACTIVE UNIT */
  /* ==================================================== */

  const [activeUnitId, setActiveUnitId] = useState(null);

  const [editorCode, setEditorCode] = useState("");

  const [labTab, setLabTab] = useState("code");

  const [consoleLines, setConsoleLines] = useState([]);

  const [result, setResult] = useState(null);

  const [hintIndex, setHintIndex] = useState(-1);

  const [running, setRunning] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  const [aiVerdict, setAiVerdict] = useState(null);

  // The last preview run: the document the iframe shows and the token its console messages carry.
  const [previewRun, setPreviewRun] = useState(null);

  const previewFrameRef = useRef(null);

  const [levelComplete, setLevelComplete] = useState(false);

  /* ==================================================== */
  /* ROBOT */
  /* ==================================================== */

  const [robotReaction, setRobotReaction] = useState({
    type: "idle",
    key: 0,
  });

  const triggerRobotReaction = (type) => {
    setRobotReaction((current) => ({
      type,

      key: current.key + 1,
    }));
  };

  /* ==================================================== */
  /* XP TOAST */
  /* ==================================================== */

  const [xpToast, setXpToast] = useState(null);

  /* ==================================================== */
  /* FEEDBACK EFFECT */
  /* ==================================================== */

  const [feedbackEffect, setFeedbackEffect] = useState(null);

  useEffect(() => {
    if (!xpToast) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setXpToast(null);
    }, 1900);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [xpToast?.key]);

  useEffect(() => {
    if (!feedbackEffect) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      setFeedbackEffect(null);
    }, 950);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [feedbackEffect?.key]);

  /* ==================================================== */
  /* LOAD CONTENT */
  /* ==================================================== */

  useEffect(() => {
    let cancelled = false;

    async function loadContent() {
      try {
        setLoading(true);

        const [data, progressRes] = await Promise.all([
          getLevelContent(LEVEL_ID),
          fetchStudentProgress().catch(() => null),
        ]);

        if (cancelled) {
          return;
        }

        setContent(data);

        if (progressRes?.progress && Array.isArray(progressRes.progress)) {
          const dbLevelProg = progressRes.progress.find((p) => p.levelId === LEVEL_ID);
          {
            setLearningProgress((current) => ({
              ...current,
              completedLessonIds: Array.from(
                new Set(Array.isArray(dbLevelProg?.completedLessonIds) ? dbLevelProg.completedLessonIds : []),
              ),
              completedChallengeIds: Array.from(
                new Set(Array.isArray(dbLevelProg?.completedChallengeIds) ? dbLevelProg.completedChallengeIds : []),
              ),
              xp: Number(dbLevelProg?.xp) || 0,
            }));
          }
        }

        setLoadError("");
      } catch (error) {
        if (cancelled) {
          return;
        }

        setLoadError(error?.message || "Unable to load JavaScript Core.");
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadContent();

    return () => {
      cancelled = true;
    };
  }, []);

  /* ==================================================== */
  /* SAVE PROGRESS */
  /* ==================================================== */

  useEffect(() => {
    saveLearningProgress(userId, learningProgress);
  }, [userId, learningProgress]);

  /* ==================================================== */
  /* UNITS */
  /* ==================================================== */

  const units = useMemo(() => {
    if (!content) {
      return [];
    }

    const lessons = (content.lessons || []).map((lesson) => ({
      kind: "lesson",

      id: lesson.id,

      data: adaptAuthoredCourseLesson(lesson, LEVEL_ID),
    }));

    const challenges = (content.challenges || []).map((challenge) => ({
      kind: "challenge",

      id: challenge.id,

      data: challenge,
    }));

    return [...lessons, ...challenges];
  }, [content]);

  const lessonCount = content?.lessons?.length || 0;

  const challengeCount = content?.challenges?.length || 0;

  const totalCount = units.length;

  /* ==================================================== */
  /* COMPLETION HELPERS */
  /* ==================================================== */

  const isCompleted = (unit) => {
    if (!unit) {
      return false;
    }

    if (unit.kind === "lesson") {
      return learningProgress.completedLessonIds.includes(unit.id);
    }

    return learningProgress.completedChallengeIds.includes(unit.id);
  };

  const isUnlocked = (unitIndex) => {
    const lessonCount = content?.lessons?.length || 0;

    if (unitIndex < lessonCount) {
      return true;
    }

    return units.slice(0, unitIndex).every((unit) => isCompleted(unit));
  };

  /* ==================================================== */
  /* ACTIVE UNIT */
  /* ==================================================== */

  const activeUnit = useMemo(
    () => units.find((unit) => unit.id === activeUnitId) || null,
    [units, activeUnitId],
  );

  useEffect(() => {
    if (!content) {
      return;
    }

    setLearningProgress((current) =>
      sanitizeLearningProgress(current, content),
    );
  }, [content]);

  const activeUnitIndex = activeUnit
    ? units.findIndex((unit) => unit.id === activeUnit.id)
    : -1;

  /* ==================================================== */
  /* INITIAL UNIT */
  /* ==================================================== */

  useEffect(() => {
    if (!units.length || activeUnitId) {
      return;
    }

    const savedUnit = units.find(
      (unit, index) =>
        unit.id === learningProgress.lastActiveUnitId && isUnlocked(index),
    );

    if (savedUnit) {
      setActiveUnitId(savedUnit.id);

      return;
    }

    const firstIncomplete = units.find(
      (unit, index) => !isCompleted(unit) && isUnlocked(index),
    );

    setActiveUnitId(
      firstIncomplete?.id ||
        learningProgress.lastActiveUnitId ||
        units[units.length - 1]?.id ||
        null,
    );
  }, [units, activeUnitId, learningProgress]);

  /* ==================================================== */
  /* UNIT DATA */
  /* ==================================================== */

  const lessonMission =
    activeUnit?.kind === "lesson" ? activeUnit.data.mission : null;

  const starterCode =
    activeUnit?.kind === "lesson"
      ? lessonMission?.starterCode || ""
      : activeUnit?.data?.starterCode || "";

  const starterHtml =
    activeUnit?.kind === "lesson"
      ? lessonMission?.starterHtml || ""
      : activeUnit?.data?.starterHtml || "";

  const hints =
    activeUnit?.kind === "lesson"
      ? lessonMission?.hints || []
      : activeUnit?.data?.hints || [];

  /* ==================================================== */
  /* LOAD UNIT DRAFT */
  /* ==================================================== */

  useEffect(() => {
    if (!activeUnit) {
      return;
    }

    const savedDraft = learningProgress.drafts?.[activeUnit.id];

    setEditorCode(typeof savedDraft === "string" ? savedDraft : starterCode);

    setConsoleLines([]);

    setResult(null);

    setAiVerdict(null);

    setPreviewRun(null);

    setHintIndex(-1);

    setLabTab("code");

    setRobotReaction((current) => ({
      type: "idle",

      key: current.key + 1,
    }));

    setLearningProgress((current) => {
      if (current.lastActiveUnitId === activeUnit.id) {
        return current;
      }

      return {
        ...current,

        lastActiveUnitId: activeUnit.id,
      };
    });
  }, [activeUnit?.id, starterCode]);

  /* ==================================================== */
  /* PROGRESS VALUES */
  /* ==================================================== */

  const completedCount =
    learningProgress.completedLessonIds.length +
    learningProgress.completedChallengeIds.length;

  const progressPercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  /* ==================================================== */
  /* SELECT UNIT */
  /* ==================================================== */

  const handleSelectUnit = (unit, index) => {
    if (!isUnlocked(index)) {
      return;
    }

    setActiveUnitId(unit.id);
  };

  /* ==================================================== */
  /* EDIT CODE */
  /* ==================================================== */

  const handleCodeChange = (event) => {
    const value = event.target.value;

    setEditorCode(value);

    if (!activeUnit) {
      return;
    }

    setLearningProgress((current) => ({
      ...current,

      drafts: {
        ...current.drafts,

        [activeUnit.id]: value,
      },

      lastActiveUnitId: activeUnit.id,
    }));

    setResult(null);
  };

  /* ==================================================== */
  /* RESET CODE */
  /* ==================================================== */

  const handleResetCode = () => {
    if (!activeUnit) {
      return;
    }

    setEditorCode(starterCode);

    setConsoleLines([]);

    setResult(null);

    setHintIndex(-1);

    setLearningProgress((current) => {
      const drafts = {
        ...current.drafts,
      };

      delete drafts[activeUnit.id];

      return {
        ...current,

        drafts,
      };
    });
  };

  /* ==================================================== */
  /* COMPLETE UNIT */
  /* ==================================================== */

  const completeUnit = (unit, alreadySynced = false) => {
    if (!unit) {
      return 0;
    }

    const alreadyCompleted = isCompleted(unit);

    const reward = alreadyCompleted ? 0 : Number(unit.data.xp) || 0;

    const next = {
      ...learningProgress,
      completedLessonIds: [...learningProgress.completedLessonIds],
      completedChallengeIds: [...learningProgress.completedChallengeIds],
      xp: Number(learningProgress.xp) + reward,
      lastActiveUnitId: unit.id,
    };

    if (unit.kind === "lesson" && !next.completedLessonIds.includes(unit.id)) {
      next.completedLessonIds.push(unit.id);
    }

    if (
      unit.kind === "challenge" &&
      !next.completedChallengeIds.includes(unit.id)
    ) {
      next.completedChallengeIds.push(unit.id);
    }

    const nextCompleted =
      next.completedLessonIds.length + next.completedChallengeIds.length;

    const nextPercent = totalCount
      ? Math.round((nextCompleted / totalCount) * 100)
      : 0;

    setLearningProgress(next);

    if (nextPercent >= 100) {
      completeWebWorldLevel(userId, LEVEL_ID);
    } else {
      updateWebWorldLevelProgress(userId, LEVEL_ID, nextPercent);
    }

    if (!alreadySynced) recordLessonCompletion(LEVEL_ID, unit.id, reward, unit.kind);

    if (reward > 0) {
      setXpToast((current) => ({
        amount: reward,
        key: (current?.key || 0) + 1,
      }));
    }

    return reward;
  };

  /* ==================================================== */
  /* RUN CODE */
  /* ==================================================== */

  const handleRunCode = async () => {
    if (!activeUnit || running || submitting) {
      return;
    }

    setRunning(true);

    setResult(null);

    setConsoleLines([]);

    try {
      if (starterHtml) {
        // A lesson with a page: the code runs in the preview, where the student can click and try it.
        const stopped = await checkPageCodeFinishes(editorCode);

        if (stopped) {
          setLabTab("console");
          setConsoleLines([{ type: "error", text: stopped }]);
          setResult({ type: "error", message: "Your code stopped with an error." });
          return;
        }

        setPreviewRun({ token: newRunToken(), code: editorCode });
        setLabTab("preview");
        setResult({
          type: "info",
          message: "Your code is running in the Preview. Try it, then press Submit to check it.",
        });
        return;
      }

      setLabTab("console");

      const { output, error } = await runJavaScript(editorCode);

      setConsoleLines([
        ...output,
        ...(error ? [{ type: "error", text: error }] : []),
      ]);

      setResult(
        error
          ? { type: "error", message: "Your code stopped with an error." }
          : { type: "info", message: "Your code ran. Press Submit when you are ready to check it." },
      );
    } catch (error) {
      setConsoleLines([
        {
          type: "error",

          text: error?.message || "Unable to run your code.",
        },
      ]);

      setResult({ type: "error", message: "Unable to run code." });
    } finally {
      setRunning(false);
    }
  };

  /* Console output of a preview run, sent by the preview iframe. */
  useEffect(() => {
    if (!previewRun) {
      return undefined;
    }

    const onMessage = (event) => {
      if (event.source !== previewFrameRef.current?.contentWindow) return;
      if (event.data?.codelandRun !== previewRun.token) return;

      setConsoleLines((current) =>
        current.length >= 200
          ? current
          : [...current, { type: event.data.type === "error" ? "error" : "output", text: String(event.data.text ?? "") }],
      );
    };

    window.addEventListener("message", onMessage);

    return () => window.removeEventListener("message", onMessage);
  }, [previewRun]);

  /* ==================================================== */
  /* AI SUBMIT */
  /* ==================================================== */

  const handleSubmitCode = async () => {
    if (!activeUnit || submitting || running) {
      return;
    }

    if (isAuthoredLesson(activeUnit.data) && !getAuthoredCodingTask(activeUnit.data)) return;

    setSubmitting(true);

    setAiVerdict(null);

    try {
      const response = await submitWithAiJudge({
        problemText: isAuthoredLesson(activeUnit.data) ? buildAuthoredProblemText(activeUnit.data, "JavaScript Core") : buildSubmitProblemText(activeUnit, "JavaScript Core", {
          language: "JavaScript",
          pageHtml: starterHtml,
        }),
        studentCode: editorCode,
        lessonId: activeUnit.id,
        levelId: LEVEL_ID,
      });

      setAiVerdict(response);

      if (response.verdict === "Accepted") {
        triggerRobotReaction("happy");

        setFeedbackEffect((current) => ({
          type: "success",
          key: (current?.key || 0) + 1,
        }));

        if (isAuthoredLesson(activeUnit.data)) {
          const saved = await recordLessonCompletion(LEVEL_ID, activeUnit.id, activeUnit.data.xp, "lesson");
          if (!saved?.success) throw new Error("Unable to save lesson progress.");
          completeUnit(activeUnit, true);
        } else {
          const saved = await recordLessonCompletion(LEVEL_ID, activeUnit.id, activeUnit.data.xp, activeUnit.kind);
          if (!saved?.success) throw new Error("Unable to save verified progress. Please retry.");
          completeUnit(activeUnit, true);
        }
      } else {
        triggerRobotReaction("sad");

        setFeedbackEffect((current) => ({
          type: "error",
          key: (current?.key || 0) + 1,
        }));
      }
    } catch (error) {
      setAiVerdict({
        verdict: "Run Time Error",
        failed_scenario: error?.message || "Failed to reach AI Judge service",
        feedback_ar: "تعذر الاتصال بخدمة التحقق الذكية (AI Judge). تأكد من تشغيل الخادم ثم أعد المحاولة.",
      });

      triggerRobotReaction("sad");
    } finally {
      setSubmitting(false);
    }
  };

  /* ==================================================== */
  /* HINT */
  /* ==================================================== */

  const handleHint = () => {
    if (!hints.length) {
      return;
    }

    setHintIndex((current) => {
      if (current >= hints.length - 1) {
        return 0;
      }

      return current + 1;
    });
  };

  /* ==================================================== */
  /* CONTINUE */
  /* ==================================================== */

  const handleContinue = () => {
    if (!activeUnit || !isCompleted(activeUnit)) {
      return;
    }

    const currentIndex = units.findIndex((unit) => unit.id === activeUnit.id);

    const nextUnit = units[currentIndex + 1];

    if (nextUnit) {
      setActiveUnitId(nextUnit.id);

      return;
    }

    setLevelComplete(true);
  };

  /* ==================================================== */
  /* ROBOT TEXT */
  /* ==================================================== */

  const robotMessage =
    robotReaction.type === "happy"
      ? "Great work! Your JavaScript logic passed."
      : robotReaction.type === "sad"
        ? "Almost there. Check the mission and try again."
        : "Run your JavaScript to try it, then Submit it to be checked.";

  /* ==================================================== */
  /* LINE NUMBERS */
  /* ==================================================== */

  const lineCount = Math.max(editorCode.split("\n").length, 12);

  /* ==================================================== */
  /* AUTH */
  /* ==================================================== */

  if (!currentUser) {
    return null;
  }

  /* ==================================================== */
  /* LOADING */
  /* ==================================================== */

  if (loading) {
    return (
      <main className={styles.loadingPage}>
        <div className={styles.loaderOrb} />

        <span>LOADING JAVASCRIPT CORE</span>
      </main>
    );
  }

  /* ==================================================== */
  /* ERROR */
  /* ==================================================== */

  if (loadError || !content) {
    return (
      <main className={styles.errorPage}>
        <XCircle size={32} />

        <h1>JavaScript Core could not load</h1>

        <p>{loadError || "Content is unavailable."}</p>

        <button type="button" onClick={() => navigate("/student/world")}>
          Back to World
        </button>
      </main>
    );
  }

  /* ==================================================== */
  /* RENDER */
  /* ==================================================== */



  return (
    <main className={styles.page}>
      {/* =============================================== */}
      {/* XP TOAST */}
      {/* =============================================== */}

      {xpToast && (
        <div key={xpToast.key} className={styles.xpToast}>
          <span className={styles.xpToastIcon}>
            <Sparkles size={16} />
          </span>

          <div>
            <strong>+{xpToast.amount} XP</strong>

            <small>MISSION REWARD</small>
          </div>
        </div>
      )}

      {/* =============================================== */}
      {/* HEADER */}
      {/* =============================================== */}

      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <button
            type="button"
            className={styles.backButton}
            onClick={() => navigate("/student/world")}
          >
            <ArrowLeft size={16} />
            World
          </button>

          <div className={styles.levelIdentity}>
            <div className={styles.jsMark}>JS</div>

            <div>
              <span>WORLD 03</span>

              <strong>JavaScript Core</strong>
            </div>
          </div>
        </div>

        <div className={styles.headerProgress}>
          <div className={styles.progressMeta}>
            <span>LEVEL PROGRESS</span>

            <strong>{progressPercent}%</strong>
          </div>

          <div className={styles.progressTrack}>
            <span
              style={{
                width: `${progressPercent}%`,
              }}
            />
          </div>
        </div>

        <div className={styles.xpBadge}>
          <Sparkles size={15} />

          <span>{learningProgress.xp}</span>

          <small>XP</small>
        </div>
      </header>

      {/* =============================================== */}
      {/* WORKSPACE */}
      {/* =============================================== */}

      <section className={styles.workspace}>
        {/* ============================================= */}
        {/* SIDEBAR */}
        {/* ============================================= */}

        <aside className={styles.sidebar}>
          <div className={styles.sidebarHeader}>
            <span>YOUR JOURNEY</span>

            <strong>
              {completedCount}/{totalCount}
            </strong>
          </div>

          {/* ROBOT */}

          <div
            className={`${styles.robotCoach} ${
              robotReaction.type === "happy" ? styles.robotCoachHappy : ""
            } ${robotReaction.type === "sad" ? styles.robotCoachSad : ""}`}
          >
            <div className={styles.robotStage}>
              <LessonRobot
                reaction={robotReaction.type}
                reactionKey={robotReaction.key}
              />

              <div className={styles.robotFloor} />
            </div>

            <div className={styles.robotCoachText}>
              <span>CODE BUDDY</span>

              <strong>{robotMessage}</strong>
            </div>
          </div>

          {/* LESSONS */}

          <div className={styles.sectionLabel}>
            <BookOpen size={13} />
            Lessons
          </div>

          <div className={styles.unitList}>
            {units.slice(0, lessonCount).map((unit, index) => {
              const completed = isCompleted(unit);

              const unlocked = isUnlocked(index);

              const active = activeUnit?.id === unit.id;

              return (
                <button
                  key={unit.id}
                  type="button"
                  disabled={!unlocked}
                  className={`${styles.unitButton} ${
                    active ? styles.unitButtonActive : ""
                  } ${completed ? styles.unitButtonCompleted : ""}`}
                  onClick={() => handleSelectUnit(unit, index)}
                >
                  <span className={styles.unitNumber}>
                    {String(index + 1).padStart(2, "0")}
                  </span>

                  <div>
                    <strong>{unit.data.title}</strong>

                    <small>{unit.data.xp} XP</small>
                  </div>

                  {completed ? (
                    <CheckCircle2 size={15} />
                  ) : unlocked ? (
                    <ChevronRight size={15} />
                  ) : (
                    <LockKeyhole size={14} />
                  )}
                </button>
              );
            })}
          </div>

          {/* CHALLENGES */}

          <div className={styles.sectionLabel}>
            <Trophy size={13} />
            Challenges
          </div>

          <div className={styles.unitList}>
            {units.slice(lessonCount).map((unit, challengeIndex) => {
              const index = lessonCount + challengeIndex;

              const completed = isCompleted(unit);

              const unlocked = isUnlocked(index);

              const active = activeUnit?.id === unit.id;

              return (
                <button
                  key={unit.id}
                  type="button"
                  disabled={!unlocked}
                  className={`${styles.unitButton} ${
                    active ? styles.unitButtonActive : ""
                  } ${completed ? styles.unitButtonCompleted : ""}`}
                  onClick={() => handleSelectUnit(unit, index)}
                >
                  <span
                    className={`${styles.unitNumber} ${styles.challengeNumber}`}
                  >
                    C{challengeIndex + 1}
                  </span>

                  <div>
                    <strong>{unit.data.title}</strong>

                    <small>{unit.data.xp} XP</small>
                  </div>

                  {completed ? (
                    <CheckCircle2 size={15} />
                  ) : unlocked ? (
                    <ChevronRight size={15} />
                  ) : (
                    <LockKeyhole size={14} />
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* ============================================= */}
        {/* LESSON AREA */}
        {/* ============================================= */}

        <section className={styles.lessonArea}>
          <div className={styles.lessonScroll}>
            {activeUnit && (
              <>
                <div className={styles.lessonEyebrow}>
                  {activeUnit.kind === "lesson" ? (
                    <>
                      <Code2 size={14} />
                      JAVASCRIPT LESSON {activeUnitIndex + 1}
                    </>
                  ) : (
                    <>
                      <Trophy size={14} />
                      JAVASCRIPT CHALLENGE
                    </>
                  )}
                </div>

                <h1 className={styles.lessonTitle}>{activeUnit.data.title}</h1>

                <p className={styles.lessonSubtitle}>
                  {activeUnit.data.subtitle}
                </p>

                <div className={styles.lessonMeta}>
                  <span>{activeUnit.data.difficulty}</span>

                  <i />

                  <span>{activeUnit.data.estimatedMinutes} MIN</span>

                  <i />

                  <span>{activeUnit.data.xp} XP</span>
                </div>

                {activeUnit.kind === "lesson" && isAuthoredLesson(activeUnit.data) ? (
                  <NativeAuthoredContent key={activeUnit.id} lesson={activeUnit.data} styles={styles} levelId={LEVEL_ID}
                    completed={isCompleted(activeUnit)} onCompleted={() => completeUnit(activeUnit, true)} />
                ) : activeUnit.kind === "lesson" && (
                  <LessonExplanationPanel lessonId={activeUnit.data.id} />
                )}

                {/* LESSON BLOCKS */}

                {activeUnit.kind === "lesson" && !isAuthoredLesson(activeUnit.data) &&
                  (activeUnit.data.blocks || []).map((block) => {
                    if (block.type === "animation") {
                      return (
                        <LessonAnimation key={block.id} animation={block} />
                      );
                    }

                    if (block.type === "text") {
                      return (
                        <div key={block.id} className={styles.textBlock}>
                          <h2>{block.title}</h2>

                          <p>{block.content}</p>
                        </div>
                      );
                    }

                    if (block.type === "tip") {
                      return (
                        <div key={block.id} className={styles.tipBlock}>
                          <Lightbulb size={17} />

                          <div>
                            <strong>Quick Tip</strong>

                            <p>{block.content}</p>
                          </div>
                        </div>
                      );
                    }

                    if (block.type === "code") {
                      return (
                        <div key={block.id} className={styles.exampleCode}>
                          <div className={styles.codeHeader}>
                            <Code2 size={13} />
                            JavaScript Example
                          </div>

                          <pre>
                            <code>{block.code}</code>
                          </pre>
                        </div>
                      );
                    }

                    return null;
                  })}

                {/* MISSION */}

                {activeUnit.kind === "lesson" && lessonMission && (
                  <div className={styles.missionCard}>
                    <div className={styles.missionIcon}>
                      <Target size={18} />
                    </div>

                    <div>
                      <span>JS MISSION</span>

                      <h2>{lessonMission.title}</h2>

                      <p>{lessonMission.instructions}</p>
                    </div>
                  </div>
                )}

                {/* CHALLENGE INTRO */}

                {activeUnit.kind === "challenge" && (
                  <div className={styles.challengeIntro}>
                    <Trophy size={20} />

                    <div>
                      <span>CODELAND CHALLENGE</span>

                      <p>{activeUnit.data.description}</p>
                    </div>
                  </div>
                )}

                {/* HINT */}

                <div className={styles.hintArea}>
                  <button type="button" onClick={handleHint}>
                    <Lightbulb size={15} />
                    Need a hint?
                  </button>

                  {hintIndex >= 0 && hints[hintIndex] && (
                    <div className={styles.hintBubble}>{hints[hintIndex]}</div>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        {/* ============================================= */}
        {/* JAVASCRIPT LAB */}
        {/* ============================================= */}

        <section
          className={`${styles.lab} ${
            feedbackEffect?.type === "success" ? styles.labSuccess : ""
          } ${feedbackEffect?.type === "error" ? styles.labError : ""}`}
        >
          <div className={styles.labHeader}>
            <div>
              <span>JAVASCRIPT LAB</span>

              <strong>CodeLand Runner</strong>
            </div>

            <div className={styles.runnerStatusOnline}>
              <i />
              Runner Online
            </div>

            <button
              type="button"
              className={styles.resetButton}
              onClick={handleResetCode}
            >
              <RotateCcw size={13} />
              Reset
            </button>
          </div>

          {/* TABS */}

          <div className={styles.labTabs}>
            <button
              type="button"
              className={labTab === "code" ? styles.labTabActive : ""}
              onClick={() => setLabTab("code")}
            >
              <Code2 size={13} />
              JavaScript
            </button>

            <button
              type="button"
              className={labTab === "console" ? styles.labTabActive : ""}
              onClick={() => setLabTab("console")}
            >
              <Terminal size={13} />
              Console
            </button>

            {starterHtml && (
              <button
                type="button"
                className={labTab === "preview" ? styles.labTabActive : ""}
                onClick={() => setLabTab("preview")}
              >
                <Play size={13} />
                Preview
              </button>
            )}
          </div>

          {/* BODY */}

          <div className={styles.labBody}>
            {/* CODE */}

            {labTab === "code" && (
              <div className={styles.editor}>
                <div className={styles.lineRail}>
                  {Array.from({
                    length: lineCount,
                  }).map((_, index) => (
                    <span key={index}>{index + 1}</span>
                  ))}
                </div>

                <textarea
                  value={editorCode}
                  onChange={handleCodeChange}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  aria-label="JavaScript code editor"
                />
              </div>
            )}

            {/* CONSOLE */}

            {labTab === "console" && (
              <div className={styles.console}>
                <div className={styles.consoleTop}>
                  <Terminal size={13} />
                  CONSOLE
                </div>

                <div className={styles.consoleOutput}>
                  {!consoleLines.length ? (
                    <div className={styles.consoleEmpty}>
                      <span>&gt;</span>
                      Run your code to see output here.
                    </div>
                  ) : (
                    consoleLines.map((line, index) => (
                      <div
                        key={`${line.type}-${index}`}
                        className={`${styles.consoleLine} ${
                          line.type === "error" ? styles.consoleError : ""
                        } ${
                          line.type === "system" ? styles.consoleSystem : ""
                        } ${line.type === "muted" ? styles.consoleMuted : ""}`}
                      >
                        <span>&gt;</span>

                        <code>{line.text}</code>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* PREVIEW */}

            {labTab === "preview" && (
              <div className={styles.preview}>
                <div className={styles.browserBar}>
                  <i />
                  <i />
                  <i />

                  <span>codeland.preview</span>
                </div>

                {previewRun ? (
                  // allow-scripts without allow-same-origin: the student's code cannot reach this
                  // page, its storage or the login token.
                  <iframe
                    key={previewRun.token}
                    ref={previewFrameRef}
                    title="JavaScript lesson preview"
                    sandbox="allow-scripts"
                    srcDoc={createPreviewDocument(
                      starterHtml + previewScripts(previewRun.code, previewRun.token),
                    )}
                  />
                ) : (
                  <iframe
                    title="JavaScript lesson preview"
                    sandbox=""
                    srcDoc={createPreviewDocument(starterHtml)}
                  />
                )}
              </div>
            )}
          </div>

          {/* RESULT */}

          {result && (
            <div
              className={`${styles.result} ${
                result.type === "success"
                  ? styles.resultSuccess
                  : result.type === "info"
                    ? styles.resultOffline
                    : styles.resultError
              }`}
            >
              {result.type === "success" ? (
                <CheckCircle2 size={17} />
              ) : result.type === "info" ? (
                <Terminal size={17} />
              ) : (
                <XCircle size={17} />
              )}

              <div>
                <strong>
                  {result.type === "info"
                    ? "Code ran"
                    : result.type === "success"
                      ? "Mission complete"
                      : "Check your code"}
                </strong>

                <span>{result.message}</span>
              </div>
            </div>
          )}

          <AiVerdictCard verdict={aiVerdict} onClose={() => setAiVerdict(null)} />

          {/* FOOTER */}

          <div className={styles.labFooter}>
            <div>
              <span>REWARD</span>

              <strong>{activeUnit?.data?.xp || 0} XP</strong>
            </div>

            <div className={styles.footerActions}>
              <button
                type="button"
                className="cl-btn-run"
                disabled={running || submitting}
                onClick={handleRunCode}
              >
                {running ? <Loader2 size={15} className="cl-btn-spin" /> : <Play size={15} fill="currentColor" />}

                {running ? "Running..." : "Run"}
              </button>

              {isCompleted(activeUnit) ? (
                <button
                  type="button"
                  className={styles.continueButton}
                  onClick={handleContinue}
                >
                  Continue
                  <ChevronRight size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  className="cl-btn-submit"
                  disabled={!activeUnit || running || submitting || (isAuthoredLesson(activeUnit.data) && !getAuthoredCodingTask(activeUnit.data))}
                  onClick={handleSubmitCode}
                >
                  {submitting ? <Loader2 size={15} className="cl-btn-spin" /> : <CheckCircle2 size={15} />}

                  {submitting ? "Submitting..." : "Submit"}
                </button>
              )}
            </div>
          </div>
        </section>
      </section>

      {/* =============================================== */}
      {/* COMPLETE */}
      {/* =============================================== */}

      {levelComplete && (
        <div className={styles.completeOverlay}>
          <div className={styles.completeCard}>
            <div className={styles.completeGlow} />

            <div className={styles.trophyCircle}>
              <Trophy size={31} />
            </div>

            <span>JAVASCRIPT CORE COMPLETE</span>

            <h2>React Nexus Unlocked</h2>

            <p>
              You mastered JavaScript Core. Your next journey brings structure,
              styling and logic together with React.
            </p>

            <div className={styles.completeStats}>
              <div>
                <strong>{lessonCount}</strong>

                <span>LESSONS</span>
              </div>

              <div>
                <strong>{challengeCount}</strong>

                <span>CHALLENGES</span>
              </div>

              <div>
                <strong>{learningProgress.xp}</strong>

                <span>XP EARNED</span>
              </div>
            </div>

            <button type="button" onClick={() => navigate("/student/world")}>
              Return to World
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

export default JavaScriptCore;
