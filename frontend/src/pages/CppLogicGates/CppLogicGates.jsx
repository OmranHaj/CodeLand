import NativeAuthoredContent from "../../components/Learning/NativeAuthoredContent";
import { adaptAuthoredCourseLesson, buildAuthoredProblemText, getAuthoredCodingTask, isAuthoredLesson } from "../../services/authoredLesson";
import useAuthoredLessons from "../../hooks/useAuthoredLessons";
import {
  useEffect,
  useMemo,
  useState,
} from "react";

import { useNavigate } from "react-router-dom";

import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Code2,
  Cpu,
  Lightbulb,
  Loader2,
  LockKeyhole,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  Trophy,
  XCircle,
  Zap,
} from "lucide-react";

import LessonRobot from "../../components/Learning/LessonRobot";
import CppLessonAnimation from "../../components/Learning/CppLessonAnimation";
import LessonExplanationPanel from "../../components/Learning/LessonExplanationPanel";
import Editor from "@monaco-editor/react";
import AiVerdictCard from "../../components/Learning/AiVerdictCard";

import cppLogicGatesContent from "../../data/cppLogicGatesContent";

import {
  completeCppWorldLevel,
  updateCppWorldLevelProgress,
} from "../../data/cppWorldLevels";
import { recordLessonCompletion, fetchStudentProgress } from "../../services/learningContentService";

import styles from "./CppLogicGates.module.css";

const LEVEL_ID = "cpp-logic-gates";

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
/* PROGRESS */
/* ====================================================== */

function getProgressKey(userId) {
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

function loadProgress(userId) {
  try {
    const saved = localStorage.getItem(
      getProgressKey(userId),
    );

    if (!saved) {
      return getDefaultProgress();
    }

    const parsed = JSON.parse(saved);

    const xp = Number(parsed.xp);

    return {
      ...getDefaultProgress(),
      ...parsed,

      completedLessonIds: Array.isArray(
        parsed.completedLessonIds,
      )
        ? [...new Set(parsed.completedLessonIds)]
        : [],

      completedChallengeIds: Array.isArray(
        parsed.completedChallengeIds,
      )
        ? [...new Set(parsed.completedChallengeIds)]
        : [],

      xp: Number.isFinite(xp)
        ? Math.max(0, xp)
        : 0,

      drafts:
        parsed.drafts &&
        typeof parsed.drafts === "object"
          ? parsed.drafts
          : {},

      lastActiveUnitId:
        typeof parsed.lastActiveUnitId === "string"
          ? parsed.lastActiveUnitId
          : null,
    };
  } catch {
    return getDefaultProgress();
  }
}

function saveProgress(userId, progress) {
  try {
    localStorage.setItem(
      getProgressKey(userId),
      JSON.stringify(progress),
    );
  } catch (error) {
    console.error(
      "[CodeLand] Unable to save C++ Logic Gates progress:",
      error,
    );
  }
}

/* ====================================================== */
/* C++ REMOTE COMPILER RUNNER                            */
/* ====================================================== */

import { runCppExecution, detectCodeNeedsInput, submitWithAiJudge } from "../../services/judgeService";
import { buildLessonProblemText } from "../../services/aiJudgeHelper";

async function runCppCode({
  code,
  customInput = "",
}) {
  return await runCppExecution({ code, customInput });
}

/* ====================================================== */
/* PAGE */
/* ====================================================== */

function CppLogicGates() {
  const navigate = useNavigate();

  const currentUser = useMemo(
    () => getCurrentUser(),
    [],
  );

  const userId =
    currentUser?.id ||
    currentUser?.email ||
    "guest";

  const content = useAuthoredLessons(LEVEL_ID, cppLogicGatesContent);

  const [learningProgress, setLearningProgress] =
    useState(() => loadProgress(userId));

  useEffect(() => {
    let cancelled = false;
    fetchStudentProgress()
      .then((res) => {
        if (cancelled || !res?.progress || !Array.isArray(res.progress)) return;
        const dbLevelProg = res.progress.find((p) => p.levelId === LEVEL_ID);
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
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const [activeUnitId, setActiveUnitId] =
    useState(null);

  const [editorCode, setEditorCode] =
    useState("");

  const [labTab, setLabTab] =
    useState("code");

  const [consoleLines, setConsoleLines] =
    useState([]);

  const [result, setResult] =
    useState(null);

  const [hintIndex, setHintIndex] =
    useState(-1);

  const [running, setRunning] =
    useState(false);

  const [submitting, setSubmitting] =
    useState(false);

  const [aiVerdict, setAiVerdict] =
    useState(null);

  const [waitingForInput, setWaitingForInput] =
    useState(false);

  const [customInput, setCustomInput] = useState("");

  const needsInput = useMemo(
    () => detectCodeNeedsInput(editorCode),
    [editorCode],
  );

  const [robotReaction, setRobotReaction] =
    useState({
      type: "idle",
      key: 0,
    });

  const [xpToast, setXpToast] =
    useState(null);

  const [feedbackEffect, setFeedbackEffect] =
    useState(null);

  const [levelComplete, setLevelComplete] =
    useState(false);

  const runnerAvailable = Boolean(
    content.execution?.enabled,
  );

  /* ==================================================== */
  /* AUTH */
  /* ==================================================== */

  useEffect(() => {
    if (!currentUser) {
      navigate("/login", {
        replace: true,
      });
    }
  }, [currentUser, navigate]);

  /* ==================================================== */
  /* SAVE */
  /* ==================================================== */

  useEffect(() => {
    saveProgress(
      userId,
      learningProgress,
    );
  }, [userId, learningProgress]);

  /* ==================================================== */
  /* TIMER CLEANUP */
  /* ==================================================== */

  useEffect(() => {
    if (!xpToast) {
      return undefined;
    }

    const timeoutId =
      window.setTimeout(() => {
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

    const timeoutId =
      window.setTimeout(() => {
        setFeedbackEffect(null);
      }, 950);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [feedbackEffect?.key]);

  /* ==================================================== */
  /* UNITS */
  /* ==================================================== */

  const units = useMemo(() => {
    const lessons =
      (content.lessons || []).map(
        (lesson) => ({
          id: lesson.id,
          kind: "lesson",
          data: adaptAuthoredCourseLesson(lesson, LEVEL_ID),
        }),
      );

    const challenges =
      (content.challenges || []).map(
        (challenge) => ({
          id: challenge.id,
          kind: "challenge",
          data: challenge,
        }),
      );

    return [...lessons, ...challenges];
  }, [content]);

  const lessonCount =
    content.lessons?.length || 0;

  const challengeCount =
    content.challenges?.length || 0;

  const totalCount = units.length;

  const isCompleted = (unit) => {
    if (!unit) {
      return false;
    }

    if (unit.kind === "lesson") {
      return learningProgress.completedLessonIds.includes(
        unit.id,
      );
    }

    return learningProgress.completedChallengeIds.includes(
      unit.id,
    );
  };

  const isUnlocked = (index) => {
    const lessonCount = content?.lessons?.length || 0;

    if (index < lessonCount) {
      return true;
    }

    return units.slice(0, index).every((unit) => isCompleted(unit));
  };

  /* ==================================================== */
  /* ACTIVE UNIT */
  /* ==================================================== */

  const activeUnit = useMemo(
    () =>
      units.find(
        (unit) =>
          unit.id === activeUnitId,
      ) || null,
    [units, activeUnitId],
  );

  const activeUnitIndex = activeUnit
    ? units.findIndex(
        (unit) =>
          unit.id === activeUnit.id,
      )
    : -1;

  useEffect(() => {
    if (!units.length || activeUnitId) {
      return;
    }

    const savedUnit = units.find(
      (unit, index) =>
        unit.id ===
          learningProgress.lastActiveUnitId &&
        isUnlocked(index),
    );

    if (savedUnit) {
      setActiveUnitId(savedUnit.id);

      return;
    }

    const firstIncomplete =
      units.find(
        (unit, index) =>
          !isCompleted(unit) &&
          isUnlocked(index),
      );

    setActiveUnitId(
      firstIncomplete?.id ||
        units[units.length - 1]?.id ||
        null,
    );
  }, [
    units,
    activeUnitId,
    learningProgress,
  ]);

  const mission =
    activeUnit?.kind === "lesson"
      ? activeUnit.data.mission
      : null;

  const starterCode =
    activeUnit?.kind === "lesson"
      ? mission?.starterCode || ""
      : activeUnit?.data?.starterCode || "";

  const hints =
    activeUnit?.kind === "lesson"
      ? mission?.hints || []
      : activeUnit?.data?.hints || [];

  const validation =
    activeUnit?.kind === "lesson"
      ? mission?.validation || []
      : activeUnit?.data?.validation || [];

  useEffect(() => {
    if (!activeUnit) {
      return;
    }

    const savedDraft =
      learningProgress.drafts?.[
        activeUnit.id
      ];

    setEditorCode(
      typeof savedDraft === "string"
        ? savedDraft
        : starterCode,
    );

    setLabTab("code");
    setConsoleLines([]);
    setResult(null);
    setAiVerdict(null);
    setHintIndex(-1);
    setCustomInput("");

    setRobotReaction((current) => ({
      type: "idle",
      key: current.key + 1,
    }));

    setLearningProgress(
      (current) => {
        if (
          current.lastActiveUnitId ===
          activeUnit.id
        ) {
          return current;
        }

        return {
          ...current,
          lastActiveUnitId:
            activeUnit.id,
        };
      },
    );
  }, [
    activeUnit?.id,
    starterCode,
  ]);

  /* ==================================================== */
  /* PROGRESS VALUES */
  /* ==================================================== */

  const completedCount =
    learningProgress.completedLessonIds
      .length +
    learningProgress.completedChallengeIds
      .length;

  const progressPercent =
    totalCount > 0
      ? Math.round(
          (completedCount / totalCount) *
            100,
        )
      : 0;

  /* ==================================================== */
  /* INTERACTIONS */
  /* ==================================================== */

  const handleSelectUnit = (
    unit,
    index,
  ) => {
    if (!isUnlocked(index)) {
      return;
    }

    setActiveUnitId(unit.id);
  };

  const handleCodeChange = (event) => {
    const value =
      event.target.value;

    setEditorCode(value);

    if (!activeUnit) {
      return;
    }

    setLearningProgress(
      (current) => ({
        ...current,

        drafts: {
          ...current.drafts,
          [activeUnit.id]: value,
        },

        lastActiveUnitId:
          activeUnit.id,
      }),
    );

    setResult(null);
  };

  const handleResetCode = () => {
    if (!activeUnit) {
      return;
    }

    setEditorCode(starterCode);

    setConsoleLines([]);
    setResult(null);
    setHintIndex(-1);

    setLearningProgress(
      (current) => {
        const drafts = {
          ...current.drafts,
        };

        delete drafts[
          activeUnit.id
        ];

        return {
          ...current,
          drafts,
        };
      },
    );
  };

  const triggerRobotReaction = (
    type,
  ) => {
    setRobotReaction(
      (current) => ({
        type,
        key: current.key + 1,
      }),
    );
  };

  const completeUnit = (unit, alreadySynced = false) => {
    if (!unit) {
      return 0;
    }

    const alreadyCompleted =
      isCompleted(unit);

    const reward =
      alreadyCompleted
        ? 0
        : Number(unit.data.xp) || 0;

    const next = {
      ...learningProgress,

      completedLessonIds: [
        ...learningProgress.completedLessonIds,
      ],

      completedChallengeIds: [
        ...learningProgress.completedChallengeIds,
      ],

      xp:
        Number(learningProgress.xp) +
        reward,

      lastActiveUnitId: unit.id,
    };

    if (
      unit.kind === "lesson" &&
      !next.completedLessonIds.includes(
        unit.id,
      )
    ) {
      next.completedLessonIds.push(
        unit.id,
      );
    }

    if (
      unit.kind === "challenge" &&
      !next.completedChallengeIds.includes(
        unit.id,
      )
    ) {
      next.completedChallengeIds.push(
        unit.id,
      );
    }

    const nextCompleted =
      next.completedLessonIds.length +
      next.completedChallengeIds.length;

    const nextPercent =
      totalCount > 0
        ? Math.round(
            (nextCompleted /
              totalCount) *
              100,
          )
        : 0;

    setLearningProgress(next);

    if (nextPercent >= 100) {
      completeCppWorldLevel(
        userId,
        LEVEL_ID,
      );
    } else {
      updateCppWorldLevelProgress(
        userId,
        LEVEL_ID,
        nextPercent,
      );
    }

    if (!alreadySynced) recordLessonCompletion(LEVEL_ID, unit.id, reward, unit.kind);

    if (reward > 0) {
      setXpToast((current) => ({
        amount: reward,
        key:
          (current?.key || 0) + 1,
      }));
    }

    return reward;
  };

  /* ==================================================== */
  /* RUNNER */
  /* ==================================================== */

  const handleRunCode = async (overrideInput = null) => {
    if (!activeUnit || running) {
      return;
    }

    const inputToUse = overrideInput !== null ? overrideInput : customInput;

    // If code has cin/scanf/getline and no input was provided yet, wait for input!
    if (needsInput && !inputToUse.trim() && overrideInput === null) {
      setWaitingForInput(true);
      setLabTab("console");
      setConsoleLines([
        {
          type: "system",
          text: "CodeLand C++ Interactive Console",
        },
        {
          type: "muted",
          text: "Program requires standard input (cin >>). Waiting for input...",
        },
      ]);
      setResult({
        type: "waiting",
        message: "Program is waiting for input (cin >>). Enter value(s) below to continue.",
      });
      triggerRobotReaction("idle");
      return;
    }

    setWaitingForInput(false);
    setRunning(true);
    setResult(null);
    setConsoleLines([]);
    setLabTab("console");

    try {
      const response = await runCppCode({
        code: editorCode,
        customInput: inputToUse,
      });

      if (!response.connected) {
        setConsoleLines([
          {
            type: "system",
            text: "CodeLand C++ Compiler",
          },
          {
            type: "muted",
            text: "Compiler service is not connected yet.",
          },
          {
            type: "muted",
            text: "Your C++ code is saved and ready for the backend runner.",
          },
        ]);

        setResult({
          type: "offline",
          message: response.message,
        });

        return;
      }

      const output = Array.isArray(response.output) ? response.output : [];

      setConsoleLines(
        output.map((line) => ({
          type: "output",
          text: String(line),
        })),
      );

      if (response.error) {
        setConsoleLines((current) => [
          ...current,
          {
            type: "error",
            text: response.error,
          },
        ]);
      }

      if (response.success) {
        setResult({
          type: "success",
          message: response.executionTime
            ? `Execution finished in ${response.executionTime}`
            : "Execution finished successfully.",
        });

        triggerRobotReaction("happy");

        setFeedbackEffect((current) => ({
          type: "success",
          key: (current?.key || 0) + 1,
        }));
      } else {
        setResult({
          type: "error",
          message: response.message || "Compilation or runtime error occurred.",
        });

        triggerRobotReaction("sad");

        setFeedbackEffect((current) => ({
          type: "error",
          key: (current?.key || 0) + 1,
        }));
      }
    } catch (error) {
      setConsoleLines([
        {
          type: "error",
          text: error?.message || "Unable to reach the compiler service.",
        },
      ]);

      setResult({
        type: "error",
        message: "Unable to compile code.",
      });

      triggerRobotReaction("sad");
    } finally {
      setRunning(false);
    }
  };

  /* ==================================================== */
  /* AI SUBMIT                                            */
  /* ==================================================== */

  const handleSubmitCode = async () => {
    if (!activeUnit || submitting || running) {
      return;
    }

    if (isAuthoredLesson(activeUnit.data) && !getAuthoredCodingTask(activeUnit.data)) return;

    setSubmitting(true);
    setAiVerdict(null);

    const problemText = isAuthoredLesson(activeUnit.data) ? buildAuthoredProblemText(activeUnit.data, "C++ Logic Gates") : buildLessonProblemText(activeUnit, "C++ Logic Gates");

    try {
      const response = await submitWithAiJudge({
        problemText,
        studentCode: editorCode,
        lessonId: activeUnit.id,
        levelId: LEVEL_ID,
        customInput: isAuthoredLesson(activeUnit.data) ? undefined : customInput,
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
  /* HINT / CONTINUE */
  /* ==================================================== */

  const handleHint = () => {
    if (!hints.length) {
      return;
    }

    setHintIndex((current) => {
      if (
        current >=
        hints.length - 1
      ) {
        return 0;
      }

      return current + 1;
    });
  };

  const handleContinue = () => {
    if (
      !activeUnit ||
      !isCompleted(activeUnit)
    ) {
      return;
    }

    const currentIndex =
      units.findIndex(
        (unit) =>
          unit.id === activeUnit.id,
      );

    const nextUnit =
      units[currentIndex + 1];

    if (nextUnit) {
      setActiveUnitId(
        nextUnit.id,
      );

      return;
    }

    setLevelComplete(true);
  };

  /* ==================================================== */
  /* ROBOT COPY */
  /* ==================================================== */

  const robotMessage =
    robotReaction.type === "happy"
      ? "Excellent. Logic Gates are routing decisions correctly."
      : robotReaction.type === "sad"
        ? "Compiler fault detected. Check the mission and inspect your syntax."
        : runnerAvailable
          ? "Write your C++ code, then send it to the compiler."
          : "Logic Terminal is online. Backend compilation comes next.";

  const lineCount = Math.max(
    editorCode.split("\n").length,
    16,
  );

  if (!currentUser) {
    return null;
  }



  return (
    <main className={styles.page}>
      {/* XP */}

      {xpToast && (
        <div
          key={xpToast.key}
          className={
            styles.xpToast
          }
        >
          <Zap size={15} />

          <div>
            <strong>
              +{xpToast.amount} XP
            </strong>

            <span>
              LOGIC ENERGY
            </span>
          </div>
        </div>
      )}

      {/* HEADER */}

      <header className={styles.header}>
        <div
          className={
            styles.headerLeft
          }
        >
          <button
            type="button"
            className={
              styles.backButton
            }
            onClick={() =>
              navigate(
                "/student/cpp-world",
              )
            }
          >
            <ArrowLeft size={16} />

            Core Map
          </button>

          <div
            className={
              styles.identity
            }
          >
            <div
              className={
                styles.coreMark
              }
            >
              <Cpu size={20} />
            </div>

            <div>
              <span>
                SECTOR 02
              </span>

              <strong>
                LOGIC GATES
              </strong>
            </div>
          </div>
        </div>

        <div
          className={
            styles.headerProgress
          }
        >
          <div
            className={
              styles.progressMeta
            }
          >
            <span>
              GATE SYNC
            </span>

            <strong>
              {progressPercent}%
            </strong>
          </div>

          <div
            className={
              styles.progressTrack
            }
          >
            <span
              style={{
                width: `${progressPercent}%`,
              }}
            />
          </div>
        </div>

        <div
          className={
            styles.xpBadge
          }
        >
          <Sparkles size={14} />

          <strong>
            {learningProgress.xp}
          </strong>

          <span>XP</span>
        </div>
      </header>

      {/* WORKSPACE */}

      <section
        className={
          styles.workspace
        }
      >
        {/* LEFT NAV */}

        <aside
          className={
            styles.sidebar
          }
        >
          <div
            className={
              styles.sidebarTop
            }
          >
            <span>
              TRAINING MATRIX
            </span>

            <strong>
              {completedCount}/
              {totalCount}
            </strong>
          </div>

          <div
            className={
              styles.robotCard
            }
          >
            <div
              className={
                styles.robotStage
              }
            >
              <LessonRobot
                reaction={
                  robotReaction.type
                }
                reactionKey={
                  robotReaction.key
                }
              />

              <div
                className={
                  styles.robotFloor
                }
              />
            </div>

            <div
              className={
                styles.robotCopy
              }
            >
              <span>
                LOGIC ENGINEER
              </span>

              <strong>
                {robotMessage}
              </strong>
            </div>
          </div>

          <div
            className={
              styles.trainingScroll
            }
          >
          <div
            className={
              styles.sectionLabel
            }
          >
            <BookOpen size={13} />

            Lessons
          </div>

          <div
            className={
              styles.unitList
            }
          >
            {units
              .slice(
                0,
                lessonCount,
              )
              .map(
                (
                  unit,
                  index,
                ) => {
                  const completed =
                    isCompleted(
                      unit,
                    );

                  const unlocked =
                    isUnlocked(
                      index,
                    );

                  const active =
                    activeUnit?.id ===
                    unit.id;

                  return (
                    <button
                      key={
                        unit.id
                      }
                      type="button"
                      disabled={
                        !unlocked
                      }
                      className={`${styles.unitButton} ${
                        active
                          ? styles.unitButtonActive
                          : ""
                      } ${
                        completed
                          ? styles.unitButtonCompleted
                          : ""
                      }`}
                      onClick={() =>
                        handleSelectUnit(
                          unit,
                          index,
                        )
                      }
                    >
                      <span
                        className={
                          styles.unitIndex
                        }
                      >
                        {completed ? (
                          <CheckCircle2
                            size={13}
                          />
                        ) : unlocked ? (
                          String(
                            index +
                              1,
                          ).padStart(
                            2,
                            "0",
                          )
                        ) : (
                          <LockKeyhole
                            size={12}
                          />
                        )}
                      </span>

                      <div>
                        <strong>
                          {
                            unit
                              .data
                              .title
                          }
                        </strong>

                        <small>
                          {
                            unit
                              .data
                              .xp
                          }{" "}
                          XP
                        </small>
                      </div>

                      <ChevronRight
                        size={14}
                      />
                    </button>
                  );
                },
              )}
          </div>

          <div
            className={
              styles.sectionLabel
            }
          >
            <Trophy size={13} />

            Challenges
          </div>

          <div
            className={
              styles.unitList
            }
          >
            {units
              .slice(
                lessonCount,
              )
              .map(
                (
                  unit,
                  challengeIndex,
                ) => {
                  const index =
                    lessonCount +
                    challengeIndex;

                  const completed =
                    isCompleted(
                      unit,
                    );

                  const unlocked =
                    isUnlocked(
                      index,
                    );

                  const active =
                    activeUnit?.id ===
                    unit.id;

                  return (
                    <button
                      key={
                        unit.id
                      }
                      type="button"
                      disabled={
                        !unlocked
                      }
                      className={`${styles.unitButton} ${
                        active
                          ? styles.unitButtonActive
                          : ""
                      } ${
                        completed
                          ? styles.unitButtonCompleted
                          : ""
                      }`}
                      onClick={() =>
                        handleSelectUnit(
                          unit,
                          index,
                        )
                      }
                    >
                      <span
                        className={`${styles.unitIndex} ${styles.challengeIndex}`}
                      >
                        {completed ? (
                          <CheckCircle2
                            size={13}
                          />
                        ) : (
                          `C${
                            challengeIndex +
                            1
                          }`
                        )}
                      </span>

                      <div>
                        <strong>
                          {
                            unit
                              .data
                              .title
                          }
                        </strong>

                        <small>
                          {
                            unit
                              .data
                              .xp
                          }{" "}
                          XP
                        </small>
                      </div>

                      <ChevronRight
                        size={14}
                      />
                    </button>
                  );
                },
              )}
          </div>
          </div>
        </aside>

        {/* BRIEFING */}

        <section
          className={
            styles.briefing
          }
        >
          <div
            className={
              styles.briefingScroll
            }
          >
            {activeUnit && (
              <>
                <div
                  className={
                    styles.eyebrow
                  }
                >
                  {activeUnit.kind ===
                  "lesson" ? (
                    <>
                      <Code2
                        size={13}
                      />

                      LOGIC TRAINING{" "}
                      {activeUnitIndex +
                        1}
                    </>
                  ) : (
                    <>
                      <Trophy
                        size={13}
                      />

                      SYNTAX
                      CHALLENGE
                    </>
                  )}
                </div>

                <h1>
                  {
                    activeUnit
                      .data.title
                  }
                </h1>

                <p
                  className={
                    styles.subtitle
                  }
                >
                  {
                    activeUnit
                      .data
                      .subtitle
                  }
                </p>

                {activeUnit.kind === "lesson" && !isAuthoredLesson(activeUnit.data) && (
                  <CppLessonAnimation
                    type={activeUnit.data.animation || activeUnit.data.id}
                    lesson={activeUnit.data}
                  />
                )}

                <div
                  className={
                    styles.meta
                  }
                >
                  <span>
                    {
                      activeUnit
                        .data
                        .difficulty
                    }
                  </span>

                  <i />

                  <span>
                    {
                      activeUnit
                        .data
                        .estimatedMinutes
                    }{" "}
                    MIN
                  </span>

                  <i />

                  <span>
                    {
                      activeUnit
                        .data.xp
                    }{" "}
                    XP
                  </span>
                </div>

                {activeUnit.kind === "lesson" && isAuthoredLesson(activeUnit.data) ? (
                  <NativeAuthoredContent key={activeUnit.id} lesson={activeUnit.data} styles={styles} levelId={LEVEL_ID}
                    completed={isCompleted(activeUnit)} onCompleted={() => completeUnit(activeUnit, true)} />
                ) : activeUnit.kind === "lesson" && (
                  <LessonExplanationPanel lessonId={activeUnit.data.id} />
                )}

                {activeUnit.kind === "lesson" && !isAuthoredLesson(activeUnit.data) &&
                  (
                    activeUnit.data
                      .blocks || []
                  ).map(
                    (block) => {
                      if (
                        block.type ===
                        "text"
                      ) {
                        return (
                          <div
                            key={
                              block.id
                            }
                            className={
                              styles.textBlock
                            }
                          >
                            <h2>
                              {
                                block.title
                              }
                            </h2>

                            <p>
                              {
                                block.content
                              }
                            </p>
                          </div>
                        );
                      }

                      if (
                        block.type ===
                        "tip"
                      ) {
                        return (
                          <div
                            key={
                              block.id
                            }
                            className={
                              styles.tipBlock
                            }
                          >
                            <Lightbulb
                              size={
                                16
                              }
                            />

                            <div>
                              <strong>
                                Engineer
                                Tip
                              </strong>

                              <p>
                                {
                                  block.content
                                }
                              </p>
                            </div>
                          </div>
                        );
                      }

                      if (
                        block.type ===
                        "code"
                      ) {
                        return (
                          <div
                            key={
                              block.id
                            }
                            className={
                              styles.exampleCode
                            }
                          >
                            <div>
                              <Code2
                                size={
                                  13
                                }
                              />

                              C++ Example
                            </div>

                            <pre>
                              <code>
                                {
                                  block.code
                                }
                              </code>
                            </pre>
                          </div>
                        );
                      }

                      return null;
                    },
                  )}

                {activeUnit.kind ===
                  "lesson" &&
                  mission && (
                    <div
                      className={
                        styles.missionCard
                      }
                    >
                      <Zap
                        size={18}
                      />

                      <div>
                        <span>
                          CORE
                          MISSION
                        </span>

                        <h2>
                          {
                            mission.title
                          }
                        </h2>

                        <p>
                          {
                            mission.instructions
                          }
                        </p>
                      </div>
                    </div>
                  )}

                {activeUnit.kind ===
                  "challenge" && (
                  <div
                    className={
                      styles.challengeCard
                    }
                  >
                    <Trophy
                      size={19}
                    />

                    <div>
                      <span>
                        COMPILER
                        CHALLENGE
                      </span>

                      <p>
                        {
                          activeUnit
                            .data
                            .description
                        }
                      </p>
                    </div>
                  </div>
                )}

                {!runnerAvailable && (
                  <div
                    className={
                      styles.runnerNotice
                    }
                  >
                    <Terminal
                      size={16}
                    />

                    <div>
                      <strong>
                        C++ Compiler
                        Offline
                      </strong>

                      <p>
                        Write and save
                        your code now.
                        Secure
                        compilation and
                        automated tests
                        will connect to
                        the backend
                        runner later.
                      </p>
                    </div>
                  </div>
                )}

                <div
                  className={
                    styles.hintArea
                  }
                >
                  <button
                    type="button"
                    onClick={
                      handleHint
                    }
                  >
                    <Lightbulb
                      size={14}
                    />

                    Request Hint
                  </button>

                  {hintIndex >= 0 &&
                    hints[
                      hintIndex
                    ] && (
                      <div
                        className={
                          styles.hintBubble
                        }
                      >
                        {
                          hints[
                            hintIndex
                          ]
                        }
                      </div>
                    )}
                </div>
              </>
            )}
          </div>
        </section>

        {/* LOGIC TERMINAL */}

        <section
          className={`cl-pg-chamber ${styles.chamber} ${
            feedbackEffect?.type === "success" ? styles.chamberSuccess : ""
          } ${feedbackEffect?.type === "error" ? styles.chamberError : ""}`}
        >
          <div className="cl-pg-card">
            <div className="cl-pg-header">
              <div className="cl-pg-tag">
                <Terminal size={15} />
                <span>Write & Test Your C++ Code (C++ Playground)</span>
              </div>
              <div className="cl-pg-head-right">
                <span className={`cl-pg-status ${runnerAvailable ? "" : "is-offline"}`}>
                  <i />
                  {runnerAvailable ? "ONLINE JUDGE" : "OFFLINE"}
                </span>
                <button
                  type="button"
                  className="cl-pg-reset"
                  onClick={handleResetCode}
                >
                  <RotateCcw size={13} />
                  Reset
                </button>
              </div>
            </div>

            <div className="cl-pg-editor">
              <Editor
                height="260px"
                language="cpp"
                theme="vs-dark"
                value={editorCode}
                onChange={(val) => handleCodeChange({ target: { value: val || "" } })}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  fontFamily: "'Fira Code', monospace",
                  scrollBeyondLastLine: false,
                  tabSize: 2,
                  automaticLayout: true,
                  lineNumbersMinChars: 3,
                  padding: { top: 8, bottom: 8 },
                }}
              />
            </div>

            <div className="cl-pg-input-wrap">
              <div className={`cl-pg-input-label ${needsInput || waitingForInput ? "is-detected" : ""}`}>
                <Terminal size={12} />
                <span>
                  {needsInput || waitingForInput
                    ? "Program Input (cin >>) Detected - stdin"
                    : "Custom Input (stdin)"}
                </span>
              </div>
              <textarea
                className="cl-pg-input-area"
                value={customInput}
                autoFocus={waitingForInput}
                onChange={(e) => setCustomInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && waitingForInput) {
                    e.preventDefault();
                    handleRunCode(customInput);
                  }
                }}
                placeholder="Enter custom input / stdin for cin (e.g. 25)..."
                spellCheck={false}
              />
            </div>

            <div className="cl-pg-actions">
              <button
                type="button"
                className="cl-btn-run"
                style={{ flex: 1 }}
                disabled={running || submitting}
                onClick={() => handleRunCode()}
              >
                {running ? (
                  <>
                    <Loader2 size={15} className="cl-btn-spin" />
                    Running...
                  </>
                ) : (
                  <>
                    <Play size={15} fill="currentColor" />
                    Run
                  </>
                )}
              </button>

              <button
                type="button"
                className="cl-btn-submit"
                style={{ flex: 1 }}
                disabled={!activeUnit || running || submitting || (isAuthoredLesson(activeUnit.data) && !getAuthoredCodingTask(activeUnit.data))}
                onClick={handleSubmitCode}
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="cl-btn-spin" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={15} />
                    Submit
                  </>
                )}
              </button>
            </div>

            <AiVerdictCard verdict={aiVerdict} onClose={() => setAiVerdict(null)} />

            {(result || consoleLines.length > 0) && (
              <div
                className={`cl-pg-console ${
                  result?.type === "success"
                    ? "is-success"
                    : result?.type === "waiting"
                      ? "is-waiting"
                      : "is-error"
                }`}
              >
                <div className="cl-pg-console-head">
                  <span
                    className={`cl-pg-badge ${
                      result?.type === "success"
                        ? "is-success"
                        : result?.type === "waiting"
                          ? "is-waiting"
                          : "is-error"
                    }`}
                  >
                    {result?.type === "success"
                      ? "SUCCESS"
                      : result?.type === "waiting"
                        ? "WAITING FOR INPUT"
                        : result?.type === "offline"
                          ? "OFFLINE"
                          : "ERROR"}
                  </span>
                  {result?.message && (
                    <span className="cl-pg-console-msg">{result.message}</span>
                  )}
                </div>
                {consoleLines.length > 0 && (
                  <pre
                    className={`cl-pg-output-pre ${
                      result?.type && result.type !== "success" && result.type !== "waiting"
                        ? "is-error"
                        : ""
                    }`}
                  >
                    {consoleLines.map((line) => line.text).join("\n")}
                  </pre>
                )}
                {waitingForInput && (
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      className="cl-pg-reset"
                      onClick={() => handleRunCode(customInput)}
                    >
                      <Play size={12} fill="currentColor" />
                      Send & Run
                    </button>
                    <button
                      type="button"
                      className="cl-pg-reset"
                      onClick={() => handleRunCode("")}
                    >
                      Run empty
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="cl-pg-footer">
              <div className="cl-pg-reward">
                <span>DECISION REWARD</span>
                <strong>{activeUnit?.data?.xp || 0} XP</strong>
              </div>

              <div className="cl-pg-nav">
                {activeUnitIndex > 0 && (
                  <button
                    type="button"
                    className={styles.continueButton}
                    style={{
                      background: "rgba(255, 255, 255, 0.06)",
                      border: "1px solid rgba(255, 255, 255, 0.12)",
                      color: "#cbd5e1",
                    }}
                    onClick={() => setActiveUnitId(units[activeUnitIndex - 1].id)}
                  >
                    <ArrowLeft size={14} />
                    Previous
                  </button>
                )}

                {activeUnitIndex < units.length - 1 && (
                  <button
                    type="button"
                    className={styles.continueButton}
                    disabled={!isUnlocked(activeUnitIndex + 1)}
                    style={
                      !isUnlocked(activeUnitIndex + 1)
                        ? { opacity: 0.45, cursor: "not-allowed", filter: "grayscale(0.6)" }
                        : {}
                    }
                    onClick={() => {
                      if (isUnlocked(activeUnitIndex + 1)) {
                        setActiveUnitId(units[activeUnitIndex + 1].id);
                      }
                    }}
                  >
                    {!isUnlocked(activeUnitIndex + 1) && <LockKeyhole size={13} style={{ marginRight: 4 }} />}
                    Next
                    <ChevronRight size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </section>

      {levelComplete && (
        <div
          className={
            styles.completeOverlay
          }
        >
          <div
            className={
              styles.completeCard
            }
          >
            <div
              className={
                styles.completeCore
              }
            >
              <Cpu size={31} />
            </div>

            <span>
              LOGIC GATES ONLINE
            </span>

            <h2>
              Function Engine
              Unlocked
            </h2>

            <p>
              You brought the Logic Gates online. Your next chamber introduces functions, parameters, return values, scope, and reusable systems.
            </p>

            <div
              className={
                styles.completeStats
              }
            >
              <div>
                <strong>
                  {lessonCount}
                </strong>

                <span>
                  LESSONS
                </span>
              </div>

              <div>
                <strong>
                  {challengeCount}
                </strong>

                <span>
                  CHALLENGES
                </span>
              </div>

              <div>
                <strong>
                  {
                    learningProgress.xp
                  }
                </strong>

                <span>XP</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                navigate(
                  "/student/cpp-world",
                )
              }
            >
              Return to C++ Core

              <ChevronRight
                size={16}
              />
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

export default CppLogicGates;
