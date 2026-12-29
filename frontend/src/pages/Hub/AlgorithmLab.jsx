import { algorithmSampleCode, getAlgorithmSampleInfo } from "../../services/algorithmSample";
import { ALGO_LANGUAGES, getAlgorithmLessonCode } from "../../data/algorithmMultiLang";
import { AuthoredBlocks } from "../../components/Learning/AuthoredLesson";
import CustomVisualization from "../../components/Learning/CustomVisualization";
import LessonAnimation from "../../components/Learning/animations/LessonAnimation";
import { adaptAuthoredAlgorithmLesson, buildAuthoredProblemText, getAuthoredCodingTask, isAuthoredLesson } from "../../services/authoredLesson";
import useAuthoredLessons from "../../hooks/useAuthoredLessons";
import { useState, useMemo, useEffect, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Code2,
  Cpu,
  Copy,
  Check,
  Play,
  Sparkles,
  BookOpen,
  Terminal,
  Loader2,
  ChevronDown,
  ChevronUp,
  Clock,
  LockKeyhole,
} from "lucide-react";
import Editor from "@monaco-editor/react";

import LessonRobot from "../../components/Learning/LessonRobot";
import AlgoVisualizer from "../../components/AlgorithmWorld/AlgoVisualizer";
import {
  ALGO_SECTORS,
  loadAlgoWorldProgress,
  saveAlgoWorldProgress,
} from "../../data/algorithmWorldLevels";
import { userKey } from "../../services/learningHub";
import { recordLessonCompletion, fetchStudentProgress } from "../../services/learningContentService";
import { runCustomCode, runVsCodeStyle, detectCodeNeedsInput, submitWithAiJudge } from "../../services/judgeService";
import LessonExplanationPanel from "../../components/Learning/LessonExplanationPanel";
import AiVerdictCard from "../../components/Learning/AiVerdictCard";
import styles from "./AlgorithmLab.module.css";

// Matches each algorithm lesson's XP in the database; the server awards it once per lesson,
// whether the student passes the quiz or the code challenge first.
const LESSON_XP = 75;

// Use exactly the existing quiz card styles for admin-authored quizzes as well.
function AuthoredQuiz({ block, onPassed }) {
  const [selected, setSelected] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const passed = submitted && selected === block.answer;
  return <section className={styles.quizCard}>
    <div className={styles.quizTag}><BookOpen size={13} /> <span>TEST YOUR UNDERSTANDING</span></div>
    <h3 className={styles.quizQuestion}>{block.question}</h3>
    <div className={styles.quizOptionsList}>
      {block.options.map((option, index) => <button key={index} type="button"
        className={`${styles.quizOption} ${selected === index ? styles.quizOptionSelected : ""}`}
        disabled={passed} onClick={() => { setSelected(index); setSubmitted(false); }}>
        <span className={styles.quizOptionLetter}>{String.fromCharCode(65 + index)}</span><span>{option}</span>
      </button>)}
    </div>
    <button type="button" className={styles.submitQuizBtn} disabled={selected === null || passed}
      onClick={() => { setSubmitted(true); if (selected === block.answer) onPassed(block.id); }}>
      Submit Answer
    </button>
    {submitted && <div className={`${styles.feedbackBox} ${passed ? styles.feedbackSuccess : styles.feedbackError}`}>
      <strong>{passed ? "✓ Outstanding! Correct answer!" : "✕ Not quite! Try again."}</strong>
      {passed && block.explanation && <p>{block.explanation}</p>}
    </div>}
  </section>;
}

export default function AlgorithmLab() {
  const { sectorId } = useParams();
  const navigate = useNavigate();
  const userId = useMemo(() => userKey(), []);

  // Find sector from params or default to first
  const staticSector = useMemo(() => {
    return ALGO_SECTORS.find((s) => s.id === sectorId) || ALGO_SECTORS[0];
  }, [sectorId]);
  const currentSector = useAuthoredLessons(staticSector.id, staticSector);

  const [activeLessonIdx, setActiveLessonIdx] = useState(0);
  const [restoredSectorId, setRestoredSectorId] = useState(null);
  const lastLessonStorageKey = `codeland_algo_last_lesson_${userId}_${staticSector.id}`;

  useEffect(() => {
    if (restoredSectorId === staticSector.id || !currentSector.lessons.length) return;
    try {
      const savedLessonId = localStorage.getItem(lastLessonStorageKey);
      if (savedLessonId) {
        const idx = currentSector.lessons.findIndex((lesson) => lesson.id === savedLessonId);
        if (idx >= 0) setActiveLessonIdx(idx);
      }
    } catch {
      // ignore storage errors
    }
    setRestoredSectorId(staticSector.id);
  }, [staticSector.id, currentSector.lessons, lastLessonStorageKey, restoredSectorId]);

  useEffect(() => {
    if (restoredSectorId !== staticSector.id) return;
    const lessonId = currentSector.lessons[activeLessonIdx]?.id;
    if (!lessonId) return;
    try {
      localStorage.setItem(lastLessonStorageKey, lessonId);
    } catch {
      // ignore storage errors
    }
  }, [activeLessonIdx, currentSector.lessons, lastLessonStorageKey, restoredSectorId, staticSector.id]);
  const [worldProgress, setWorldProgress] = useState(() =>
    loadAlgoWorldProgress(userId)
  );

  useEffect(() => {
    let cancelled = false;
    fetchStudentProgress()
      .then((res) => {
        if (cancelled || !res?.progress || !Array.isArray(res.progress)) return;
        const algoRecords = res.progress.filter((p) => p.levelId?.startsWith("algo-"));
        {
          const dbCompletedLessons = [];
          const dbCompletedSectors = [];
          algoRecords.forEach((rec) => {
            if (Array.isArray(rec.completedLessonIds)) {
              dbCompletedLessons.push(...rec.completedLessonIds);
            }
            if (rec.status === "COMPLETED") {
              dbCompletedSectors.push(rec.levelId);
            }
          });

          setWorldProgress((current) => ({
            ...current,
            completedLessons: Array.from(
              new Set(dbCompletedLessons)
            ),
            completedSectors: Array.from(
              new Set(dbCompletedSectors)
            ),
          }));
        }
      })
      .catch(() => { });

    return () => {
      cancelled = true;
    };
  }, []);

  // Robot Reaction State ("idle", "happy", "sad")
  const [robotReaction, setRobotReaction] = useState("idle");
  const [robotKey, setRobotKey] = useState(0);
  const [robotMessage, setRobotMessage] = useState(
    "Hello explorer! I'm your robot companion. Explore the algorithm with 3D animation, and I'll celebrate your victories! 🤖✨"
  );

  // Quiz State
  const [selectedOption, setSelectedOption] = useState(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizIsCorrect, setQuizIsCorrect] = useState(false);

  // Code Playground State
  const [selectedLanguage, setSelectedLanguage] = useState(() => {
    try {
      const saved = localStorage.getItem("codeland_algo_lang");
      return ["cpp", "python", "javascript"].includes(saved) ? saved : "cpp";
    } catch {
      return "cpp";
    }
  });
  const draftsRef = useRef({});
  const [userCode, setUserCode] = useState("");
  const [codeRunOutput, setCodeRunOutput] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [isRunningCode, setIsRunningCode] = useState(false);
  const [isSubmittingCode, setIsSubmittingCode] = useState(false);
  const [aiVerdict, setAiVerdict] = useState(null);

  const needsInput = useMemo(
    () => detectCodeNeedsInput(userCode, selectedLanguage),
    [userCode, selectedLanguage],
  );

  const rawLesson = currentSector.lessons[activeLessonIdx] || currentSector.lessons[0];
  const currentLesson = useMemo(() => adaptAuthoredAlgorithmLesson(rawLesson), [rawLesson]);
  const lessonCode = useMemo(
    () => getAlgorithmLessonCode(currentLesson, selectedLanguage),
    [currentLesson, selectedLanguage],
  );
  const authored = isAuthoredLesson(currentLesson);
  const codingTask = getAuthoredCodingTask(currentLesson);
  const authoredQuizzes = authored ? currentLesson.blocks.filter((block) => block.type === "quiz") : [];
  const [passedAuthoredQuizzes, setPassedAuthoredQuizzes] = useState([]);
  const [authoredSaving, setAuthoredSaving] = useState(false);
  const [authoredError, setAuthoredError] = useState("");

  const handleLanguageChange = (nextLang) => {
    if (nextLang === selectedLanguage) return;
    draftsRef.current[`${currentLesson.id}:${selectedLanguage}`] = userCode;
    setSelectedLanguage(nextLang);
    setCodeRunOutput(null);
    setAiVerdict(null);
    try {
      localStorage.setItem("codeland_algo_lang", nextLang);
    } catch {
      /* ignore storage errors */
    }
  };

  // Initialize/reset lesson-specific state
  useEffect(() => {
    setSelectedOption(null);
    setQuizSubmitted(false);
    setQuizIsCorrect(false);
    setCodeRunOutput(null);
    setAiVerdict(null);
    setCustomInput(currentLesson.sampleInput || "");
    setShowCustomInput(Boolean(currentLesson.sampleInput));
    setPassedAuthoredQuizzes([]);
    setAuthoredError("");
    setRobotReaction("idle");
    setRobotMessage(
      `Welcome to the "${currentLesson.title}" lab! Check out the analogy and animation, then test your understanding!`
    );
  }, [currentLesson]);

  // Swap editor starter code / saved draft when lesson or language changes
  useEffect(() => {
    const key = `${currentLesson.id}:${selectedLanguage}`;
    setUserCode(
      Object.prototype.hasOwnProperty.call(draftsRef.current, key)
        ? draftsRef.current[key]
        : lessonCode.starterCode || "",
    );
  }, [currentLesson.id, selectedLanguage, lessonCode.starterCode]);

  const completedLessons = worldProgress?.completedLessons || [];

  // The new coding mission must pass Submit. Quiz-only lessons still complete via their quizzes.
  async function completeAuthoredLesson() {
    if (authoredSaving) return false;
    if (completedLessons.includes(currentLesson.id)) return true;
    setAuthoredSaving(true);
    setAuthoredError("");
    try {
      const result = await recordLessonCompletion(currentSector.id, currentLesson.id, currentLesson.xp, "lesson");
      if (!result?.success) throw new Error("Unable to save progress. Please retry.");
      const nextLessons = [...new Set([...completedLessons, currentLesson.id])];
      const done = currentSector.lessons.every((lesson) => nextLessons.includes(lesson.id));
      const nextProgress = {
        ...worldProgress,
        completedLessons: nextLessons,
        completedSectors: done ? [...new Set([...(worldProgress.completedSectors || []), currentSector.id])] : (worldProgress.completedSectors || []),
        xp: (worldProgress.xp || 0) + (Number(result.xpEarned) || 0),
      };
      setWorldProgress(nextProgress);
      saveAlgoWorldProgress(userId, nextProgress);
      return true;
    } catch (error) {
      setAuthoredError(error.message || "Unable to save progress.");
      return false;
    } finally { setAuthoredSaving(false); }
  }

  function handleAuthoredQuizPassed(id) {
    const next = [...new Set([...passedAuthoredQuizzes, id])];
    setPassedAuthoredQuizzes(next);
    setRobotReaction("happy");
    setRobotKey((previous) => previous + 1);
    setRobotMessage(codingTask ? "Correct! Now complete the coding mission and press Submit." : "Excellent! You understood this concept.");
    if (!codingTask && authoredQuizzes.every((quiz) => next.includes(quiz.id))) completeAuthoredLesson();
  }

  // Handle Quiz Submission
  const handleQuizSubmit = async () => {
    if (selectedOption === null) return;
    const isCorrect = selectedOption === currentLesson.answer;
    setQuizSubmitted(true);
    setQuizIsCorrect(isCorrect);

    if (isCorrect) {
      const saved = await recordLessonCompletion(currentSector.id, currentLesson.id, LESSON_XP, "lesson", selectedOption);
      if (!saved?.success) {
        setQuizSubmitted(false);
        setQuizIsCorrect(false);
        setRobotMessage("Unable to save quiz progress. Please try again.");
        return;
      }
      // Robot Happy Reaction!
      setRobotReaction("happy");
      setRobotKey((prev) => prev + 1);
      setRobotMessage("Brilliant work! That's completely correct! 🎉🤖 You've mastered this algorithm concept!");

      // Save progress & XP
      if (!completedLessons.includes(currentLesson.id)) {
        const nextLessons = [...completedLessons, currentLesson.id];
        let nextSectors = [...(worldProgress.completedSectors || [])];
        const allDone = saved.progress?.status === "COMPLETED";
        if (allDone && !nextSectors.includes(currentSector.id)) {
          nextSectors.push(currentSector.id);
        }

        const nextProgress = {
          ...worldProgress,
          completedLessons: nextLessons,
          completedSectors: nextSectors,
          xp: (worldProgress.xp || 0) + (Number(saved.xpEarned) || 0),
        };
        setWorldProgress(nextProgress);
        saveAlgoWorldProgress(userId, nextProgress);


        /*
        // MOCK DATA: Commented out legacy python storage sync
        try {
          const oldPython = readStored(`codeland_python_${userId}`, []);
          const sIdx = ALGO_SECTORS.findIndex((s) => s.id === currentSector.id);
          if (sIdx >= 0 && sIdx < 5 && !oldPython.includes(sIdx)) {
            writeStored(`codeland_python_${userId}`, [...oldPython, sIdx]);
          }
        } catch {
          // ignore
        }
        */
      }
    } else {
      // Robot Sad Reaction
      setRobotReaction("sad");
      setRobotKey((prev) => prev + 1);
      setRobotMessage("So close! 🥺 Don't give up—review the element movement in the visualizer and try another option!");
    }
  };

  const willWrapSample = (code, lang) => {
    if (authored) return false;
    if (lang === "python") return !/if\s+__name__\s*==\s*['"]__main__['"]/.test(code);
    if (lang === "javascript") return !/\b(process\.stdin|readline)\b/.test(code);
    return !/\bmain\s*\(/.test(code);
  };

  const activeSampleInfo = useMemo(
    () => (willWrapSample(userCode, selectedLanguage) ? getAlgorithmSampleInfo(currentLesson.id, selectedLanguage) : null),
    [authored, userCode, currentLesson.id, selectedLanguage],
  );

  // Handle Code Playground Execution (VS Code-style: check syntax first, then prompt stdin if needed)
  const handleRunCode = async (overrideInput = null) => {
    if (isRunningCode) return;

    const inputToUse = overrideInput !== null ? overrideInput : customInput;
    const isFunctionOnly = willWrapSample(userCode, selectedLanguage);

    setIsRunningCode(true);
    setCodeRunOutput(null);

    // Run the student's code directly (no hidden sample call or hidden output injected).
    // For function-only C++ lessons without main(), append a no-op main() at the bottom so line numbers stay accurate.
    let codeToExecute = userCode;
    if (selectedLanguage === "cpp" && !/\bmain\s*\(/.test(userCode)) {
      let suffix = "\nint main() { return 0; }\n";
      if (currentLesson.id === "lst-reverse" && !/\b(?:struct|class)\s+ListNode\s*\{/.test(userCode)) {
        codeToExecute = `struct ListNode { int val; ListNode* next; ListNode(int x): val(x), next(nullptr) {} };\n${userCode}${suffix}`;
      } else if (currentLesson.id === "tre-structure-bst" && !/\b(?:struct|class)\s+TreeNode\s*\{/.test(userCode)) {
        codeToExecute = `struct TreeNode { int val; TreeNode* left; TreeNode* right; TreeNode(int x): val(x), left(nullptr), right(nullptr) {} };\n${userCode}${suffix}`;
      } else {
        codeToExecute = `${userCode}${suffix}`;
      }
    }

    try {
      const result = await runVsCodeStyle({
        code: codeToExecute,
        language: selectedLanguage,
        customInput: inputToUse || "",
        overrideInput,
      });

      if (result.status === "WAITING_FOR_INPUT") {
        setShowCustomInput(true);
        setRobotReaction("idle");
        setRobotKey((prev) => prev + 1);
        setRobotMessage(`Syntax OK! Your ${lessonCode.label} code needs stdin input — enter it in the console below and press Enter.`);
        setCodeRunOutput({
          success: false,
          waitingForInput: true,
          status: "WAITING_FOR_INPUT",
          stdout: result.stdout || "",
          stderr: "",
          compileError: null,
          executionTime: result.executionTime || null,
          sampleInfo: null,
        });
        return;
      }

      const isSuccess = result.status === "SUCCESS";
      const isCompileError = result.status === "COMPILATION_ERROR";
      const isTimeLimit = result.status === "TIME_LIMIT_EXCEEDED";

      if (isSuccess) {
        setRobotReaction("happy");
        setRobotKey((prev) => prev + 1);
        setRobotMessage(
          isFunctionOnly && !String(result.stdout || "").trim()
            ? `Syntax OK! No main()/output statement yet — click "Run Sample" or add print/main() to see output.`
            : "Code compiled and executed successfully! Output is displayed in the console below. 🚀✨",
        );
      } else if (isCompileError) {
        setRobotReaction("sad");
        setRobotKey((prev) => prev + 1);
        setRobotMessage("Syntax / compilation error detected! Review the errors in the console below. 🛠️");
      } else if (isTimeLimit) {
        setRobotReaction("sad");
        setRobotKey((prev) => prev + 1);
        setRobotMessage("Time limit exceeded! Please check for infinite loops or deep recursions. ⏱️");
      } else {
        setRobotReaction("sad");
        setRobotKey((prev) => prev + 1);
        setRobotMessage(result.stderr || "Runtime error occurred during execution. Check your code logic.");
      }

      setCodeRunOutput({
        success: isSuccess,
        waitingForInput: false,
        status: isSuccess && isFunctionOnly && !String(result.stdout || "").trim() ? "SYNTAX OK" : result.status,
        stdout:
          result.stdout ||
          (isSuccess && isFunctionOnly
            ? `Syntax OK (${lessonCode.label}) — no output/main() call yet. Add print/console.log/main() to test custom I/O, or click "Run Sample".`
            : ""),
        stderr: result.stderr,
        compileError: result.compileError,
        executionTime: result.executionTime,
        sampleInfo: null,
      });
    } catch (err) {
      setCodeRunOutput({
        success: false,
        waitingForInput: false,
        status: "RUNTIME_ERROR",
        stderr: err?.message || "Failed to reach compiler service.",
        compileError: null,
        stdout: "",
        executionTime: null,
      });
      setRobotReaction("sad");
      setRobotKey((prev) => prev + 1);
      setRobotMessage("Unable to reach the compiler service. Please ensure the backend is active!");
    } finally {
      setIsRunningCode(false);
    }
  };

  // Optional explicit sample runner for function-only algorithm lessons
  const handleRunSample = async () => {
    if (isRunningCode) return;
    const runSample = getAlgorithmSampleInfo(currentLesson.id, selectedLanguage);
    if (!runSample) return;

    setIsRunningCode(true);
    setCodeRunOutput(null);

    try {
      const result = await runCustomCode({
        code: algorithmSampleCode(currentLesson.id, userCode, selectedLanguage),
        language: selectedLanguage,
        customInput: "",
      });
      const isSuccess = result.status === "SUCCESS";
      setRobotReaction(isSuccess ? "happy" : "sad");
      setRobotKey((prev) => prev + 1);
      setRobotMessage(
        isSuccess
          ? "Sample test ran on the real compiler! Check output below."
          : "Sample test failed — review the console output below.",
      );
      setCodeRunOutput({
        success: isSuccess,
        waitingForInput: false,
        status: result.status,
        stdout: result.stdout,
        stderr: result.stderr,
        compileError: result.compileError,
        executionTime: result.executionTime,
        sampleInfo: runSample,
      });
    } catch (err) {
      setCodeRunOutput({
        success: false,
        waitingForInput: false,
        status: "RUNTIME_ERROR",
        stderr: err?.message || "Failed to reach compiler service.",
        compileError: null,
        stdout: "",
        executionTime: null,
      });
    } finally {
      setIsRunningCode(false);
    }
  };

  /* AI SUBMISSION */
  const handleSubmitCode = async () => {
    if (isSubmittingCode || isRunningCode) return;

    setIsSubmittingCode(true);
    setAiVerdict(null);

    const problemText = authored
      ? `${buildAuthoredProblemText(currentLesson, currentSector.title)}\n\nSelected Language: ${lessonCode.label}`
      : [
          `Algorithm Sector: ${currentSector.title} (${currentSector.code})`,
          `Lesson Title: ${currentLesson.title}`,
          `Selected Language: ${lessonCode.label}`,
          `Concept: ${currentLesson.concept}`,
          `Analogy: ${currentLesson.analogyTitle} - ${currentLesson.analogyDescription}`,
          `Time Complexity: ${currentLesson.timeComplexity}, Space Complexity: ${currentLesson.spaceComplexity}`,
          currentLesson.task ? `Task: ${currentLesson.task}` : "",
          `Reference Implementation (${lessonCode.label}):\n${lessonCode.referenceCode || ""}`,
        ].filter(Boolean).join("\n\n");

    try {
      const response = await submitWithAiJudge({
        problemText,
        studentCode: userCode,
        lessonId: currentLesson.id,
        levelId: currentSector.id,
        language: selectedLanguage,
      });

      setAiVerdict(response);

      if (response.verdict === "Accepted") {
        setRobotReaction("happy");
        setRobotKey((prev) => prev + 1);
        setRobotMessage("Awesome work! The AI Judge evaluated your code and it PASSED! 🎉🤖 Next lesson is now unlocked!");

        if (authored) {
          const saved = await completeAuthoredLesson();
          setRobotMessage(saved ? "Accepted! Your lesson progress has been saved." : "Code accepted, but progress could not be saved. Please submit again.");
          return;
        }

        const savedLesson = await recordLessonCompletion(currentSector.id, currentLesson.id, LESSON_XP, "lesson");
        const savedMastery = await recordLessonCompletion(currentSector.id, `${currentLesson.id}-quiz`, LESSON_XP, "challenge");
        if (!savedLesson?.success || !savedMastery?.success) {
          setRobotMessage("Code accepted, but progress could not be saved. Please submit again.");
          return;
        }
        {
          const nextLessons = [...new Set([...completedLessons, currentLesson.id])];
          let nextSectors = [...(worldProgress.completedSectors || [])];
          const allDone = savedMastery.progress?.status === "COMPLETED";
          if (allDone && !nextSectors.includes(currentSector.id)) {
            nextSectors.push(currentSector.id);
          }

          const nextProgress = {
            ...worldProgress,
            completedLessons: nextLessons,
            completedSectors: nextSectors,
            xp: (worldProgress.xp || 0) + (Number(savedLesson.xpEarned) || 0) + (Number(savedMastery.xpEarned) || 0),
          };
          setWorldProgress(nextProgress);
          saveAlgoWorldProgress(userId, nextProgress);

        }

        // Passing code is the lesson's Mastery Test, a challenge of its own on the server
        // ("<lesson id>-quiz"); without it a finished sector stays at 50%.

      } else {
        setRobotReaction("sad");
        setRobotKey((prev) => prev + 1);
        setRobotMessage(response.feedback_ar || "The code did not pass the AI evaluation. Check the diagnosis below!");
      }
    } catch (err) {
      setAiVerdict({
        verdict: "Run Time Error",
        failed_scenario: err?.message || "Failed to reach AI Judge service",
        feedback_ar: "تعذر الاتصال بخدمة التحقق الذكية (AI Judge). تأكد من تشغيل الخادم ثم أعد المحاولة.",
      });
      setRobotReaction("sad");
    } finally {
      setIsSubmittingCode(false);
    }
  };

  const handleCopyCode = () => {
    if (navigator.clipboard && lessonCode.referenceCode) {
      navigator.clipboard.writeText(lessonCode.referenceCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };


  return (
    <div className={styles.labPage}>
      <div className={styles.bgGlow} />

      <div className={styles.labContainer}>
        {/* Top Header & Navigation */}
        <header className={styles.labHeader}>
          <div className={styles.labHeaderLeft}>
            <Link to="/student/python-world" className={styles.backBtn}>
              <ArrowLeft size={16} />
              <span>Return to 3D Matrix</span>
            </Link>

            <div
              className={styles.sectorBadge}
              style={{ "--accent": currentSector.accent }}
            >
              <Cpu size={16} color={currentSector.accent} />
              <span className={styles.sectorCode}>{currentSector.code} · SECTOR {currentSector.order}</span>
              <span className={styles.sectorTitle}>{currentSector.title}</span>
            </div>
          </div>

          {/* Lesson Switcher Tabs */}
          <div className={styles.lessonNavRow}>
            {currentSector.lessons.map((les, idx) => {
              const isDone = completedLessons.includes(les.id);
              const isUnlocked = true;
              return (
                <button
                  key={les.id}
                  type="button"
                  className={`${styles.lessonTab} ${activeLessonIdx === idx ? styles.lessonTabActive : ""
                    }`}
                  disabled={!isUnlocked || (authored && (authoredSaving || isSubmittingCode || isRunningCode))}
                  style={!isUnlocked ? { opacity: 0.45, cursor: "not-allowed" } : {}}
                  onClick={() => {
                    if (isUnlocked) setActiveLessonIdx(idx);
                  }}
                >
                  {!isUnlocked && <LockKeyhole size={11} style={{ display: "inline", marginRight: "4px" }} />}
                  {isDone && <CheckCircle2 size={13} style={{ display: "inline", marginRight: "4px" }} />}
                  <span>{idx + 1}. {les.title}</span>
                </button>
              );
            })}
          </div>
        </header>

        {/* 3D Mascot Robot Companion Card */}
        <section className={styles.robotCompanionCard}>
          <div className={styles.robotCanvasWrap}>
            <LessonRobot reaction={robotReaction} reactionKey={robotKey} />
          </div>

          <div className={styles.robotSpeech}>
            <div className={styles.robotSpeechHeader}>
              <Sparkles size={13} />
              <span>CODELAND ROBOT COMPANION</span>
            </div>
            <div className={styles.robotSpeechBubble}>
              {robotMessage}
            </div>
          </div>
        </section>

        {/* Main 2-Column Learning Workspace */}
        <main className={styles.workspaceGrid}>
          {/* Left Column: Visual Explanation & 3D Visualizer & Youth Analogy */}
          <div className={styles.columnLeft}>
            {/* Interactive 3D / GSAP Visualizer */}
            {authored ? currentLesson.blocks.filter((block) => ["custom-visualization", "animation"].includes(block.type)).map((block) => (
              <section key={block.id} className={styles.codeCard}>
                <div className={styles.codeHeader}>
                  <div className={styles.codeBadge}><Sparkles size={16} /><span>{block.title || "LESSON VISUALIZATION"}</span></div>
                </div>
                {block.type === "custom-visualization" ? <CustomVisualization block={block} buttonClassName={styles.runCodeBtn} /> : <LessonAnimation animation={block} />}
              </section>
            )) : <AlgoVisualizer lesson={currentLesson} accent={currentSector.accent} />}

            {/* Youth-Friendly Analogy & Story Card */}
            {authored ? <>
              <section className={styles.youthAnalogyCard}>
                <div className={styles.analogyHeader}><h3 className={styles.analogyTitle}>{currentLesson.title}</h3><span className={styles.analogyTag}>{currentLesson.xp} XP</span></div>
                {currentLesson.subtitle && <p className={styles.analogyText}>{currentLesson.subtitle}</p>}
                {currentLesson.description && <p className={styles.analogyText}>{currentLesson.description}</p>}
                {codingTask?.timeComplexity && <p className={styles.analogyText}>Time: {codingTask.timeComplexity}</p>}
                {codingTask?.spaceComplexity && <p className={styles.analogyText}>Space: {codingTask.spaceComplexity}</p>}
              </section>
              {currentLesson.blocks.filter((block) => ["text", "tip", "code", "practice"].includes(block.type)).map((block) =>
                block.type === "code" ? <section key={block.id} className={styles.codeCard}>
                  <div className={styles.codeHeader}><div className={styles.codeBadge}><Code2 size={16} /><span>{block.title || "CODE EXAMPLE"}</span></div></div>
                  <pre className={styles.codeBlock}><code>{block.code}</code></pre>
                </section> : block.type === "practice" ? <AuthoredBlocks key={block.id} blocks={[block]} /> :
                <section key={block.id} className={styles.youthAnalogyCard}>
                  <h3 className={styles.analogyTitle}>{block.title || (block.type === "tip" ? "Quick Tip" : "Explanation")}</h3>
                  <p className={styles.analogyText} style={{ whiteSpace: "pre-wrap" }}>{block.content}</p>
                </section>
              )}
            </> : <section className={styles.youthAnalogyCard}>
              <div className={styles.analogyHeader}>
                <h3 className={styles.analogyTitle}>
                  {currentLesson.analogyTitle || "Intuitive & Fun Explanation 💡"}
                </h3>
                <span className={styles.analogyTag}>YOUTH-FRIENDLY ANALOGY</span>
              </div>

              <p className={styles.analogyText}>
                {currentLesson.analogyDescription || currentLesson.concept}
              </p>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "4px" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, padding: "4px 10px", borderRadius: "8px", background: "rgba(16, 185, 129, 0.15)", border: "1px solid #10b981", color: "#34d399" }}>
                  Time: {currentLesson.timeComplexity}
                </span>
                <span style={{ fontSize: "11px", fontWeight: 700, padding: "4px 10px", borderRadius: "8px", background: "rgba(245, 158, 11, 0.15)", border: "1px solid #f59e0b", color: "#fbbf24" }}>
                  Space: {currentLesson.spaceComplexity}
                </span>
              </div>
            </section>}

            {!authored && <LessonExplanationPanel lessonId={currentLesson.id} />}

            {/* Multi-Language Code Showcase */}
            {(!authored || codingTask) && <section className={styles.codeCard}>
              <div className={styles.codeHeader} style={{ flexWrap: "wrap", gap: "10px" }}>
                <div className={styles.codeBadge}>
                  <Code2 size={16} />
                  <span>{lessonCode.title}</span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <div className={styles.langSwitcher} role="tablist" aria-label="Reference code language">
                    {ALGO_LANGUAGES.map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        role="tab"
                        aria-selected={selectedLanguage === lang.id}
                        className={`${styles.langTab} ${selectedLanguage === lang.id ? styles.langTabActive : ""}`}
                        onClick={() => handleLanguageChange(lang.id)}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className={styles.copyCodeBtn}
                    onClick={handleCopyCode}
                  >
                    {copiedCode ? <Check size={13} color="#34d399" /> : <Copy size={13} />}
                    <span>{copiedCode ? "Copied!" : `Copy ${lessonCode.label} Code`}</span>
                  </button>
                </div>
              </div>

              <pre className={styles.codeBlock}>
                <code>{lessonCode.referenceCode}</code>
              </pre>
            </section>}
          </div>

          {/* Right Column: Quiz & Interactive Code Playground */}
          <div className={styles.columnRight}>
            {/* Multiple Choice Quiz */}
            {authored ? authoredQuizzes.map((block) => <AuthoredQuiz key={currentLesson.id + block.id} block={block} onPassed={handleAuthoredQuizPassed} />) : <section className={styles.quizCard}>
              <div className={styles.quizTag}>
                <BookOpen size={13} />
                <span>TEST YOUR UNDERSTANDING · +{LESSON_XP} XP</span>
              </div>

              <h3 className={styles.quizQuestion}>
                {currentLesson.question}
              </h3>

              <div className={styles.quizOptionsList}>
                {currentLesson.options.map((opt, oIdx) => (
                  <button
                    key={oIdx}
                    type="button"
                    className={`${styles.quizOption} ${selectedOption === oIdx ? styles.quizOptionSelected : ""
                      }`}
                    onClick={() => {
                      setSelectedOption(oIdx);
                      setQuizSubmitted(false);
                    }}
                  >
                    <span className={styles.quizOptionLetter}>
                      {String.fromCharCode(65 + oIdx)}
                    </span>
                    <span>{opt}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                className={styles.submitQuizBtn}
                disabled={selectedOption === null}
                onClick={handleQuizSubmit}
              >
                <span>Submit Answer</span>
              </button>

              {quizSubmitted && (
                <div
                  className={`${styles.feedbackBox} ${quizIsCorrect ? styles.feedbackSuccess : styles.feedbackError
                    }`}
                >
                  <strong>
                    {quizIsCorrect
                      ? `✓ Outstanding! Correct answer and +${LESSON_XP} XP awarded!`
                      : "✕ Not quite! Review the explanation and try again."}
                  </strong>
                  <p style={{ margin: "6px 0 0", fontSize: "12px" }}>
                    {quizIsCorrect
                      ? currentLesson.explanation
                      : "Look closely at how elements move in the visualizer above and give it another try!"}
                  </p>
                </div>
              )}
            </section>}

            {authored && !codingTask && <section className={styles.quizCard}>
              {authoredError && <p role="alert">{authoredError}</p>}
              <button type="button" className={styles.submitQuizBtn}
                disabled={authoredSaving || completedLessons.includes(currentLesson.id) || !authoredQuizzes.every((quiz) => passedAuthoredQuizzes.includes(quiz.id))}
                onClick={completeAuthoredLesson}>
                {completedLessons.includes(currentLesson.id) ? "✓ Lesson completed" : authoredSaving ? "Saving…" : "Complete lesson"}
              </button>
            </section>}

            {/* Interactive Code Playground */}
            {(!authored || codingTask) && <section className={styles.playgroundCard}>
              <div className={styles.playgroundHeader} style={{ flexWrap: "wrap", gap: "10px" }}>
                <div className={styles.playgroundTag}>
                  <Terminal size={15} />
                  <span>Write & Test Your Algorithm ({lessonCode.label} Playground)</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <div className={styles.langSwitcher} role="tablist" aria-label="Editor language">
                    {ALGO_LANGUAGES.map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        role="tab"
                        aria-selected={selectedLanguage === lang.id}
                        className={`${styles.langTab} ${selectedLanguage === lang.id ? styles.langTabActive : ""}`}
                        onClick={() => handleLanguageChange(lang.id)}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                  <span style={{ fontSize: "11px", color: "#34d399", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
                    <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#10b981", display: "inline-block" }} />
                    ONLINE JUDGE
                  </span>
                </div>
              </div>

              {codingTask && <div className={styles.youthAnalogyCard}>
                <h3 className={styles.analogyTitle}>{codingTask.title || "Coding mission"}</h3>
                <p className={styles.analogyText} style={{ whiteSpace: "pre-wrap" }}>{codingTask.content}</p>
                {codingTask.sampleInput && <><strong>Sample input</strong><pre className={styles.codeBlock}>{codingTask.sampleInput}</pre></>}
                {codingTask.expectedOutput && <><strong>Expected output</strong><pre className={styles.codeBlock}>{codingTask.expectedOutput}</pre></>}
                {codingTask.hint && <details><summary>Hint</summary><p>{codingTask.hint}</p></details>}
                {authoredError && <p role="alert">{authoredError}</p>}
              </div>}

              {/* Monaco Code Editor */}
              <div className={styles.editorWrap}>
                <Editor
                  height="220px"
                  language={lessonCode.monaco}
                  theme="vs-dark"
                  value={userCode}
                  onChange={(val) => {
                    const next = val || "";
                    draftsRef.current[`${currentLesson.id}:${selectedLanguage}`] = next;
                    setUserCode(next);
                  }}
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

              {/* Sample Test Runner Transparency Notice */}
              {activeSampleInfo && (
                <div
                  style={{
                    marginTop: "10px",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    background: "rgba(14, 165, 233, 0.08)",
                    border: "1px solid rgba(56, 189, 248, 0.25)",
                    fontSize: "11px",
                    color: "#cbd5e1",
                    display: "flex",
                    flexDirection: "column",
                    gap: "3px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                    <strong style={{ color: "#38bdf8", fontSize: "10px", letterSpacing: "0.06em", textTransform: "uppercase" }}>
                      Optional Sample Test ({lessonCode.label})
                    </strong>
                    <button
                      type="button"
                      disabled={isRunningCode || isSubmittingCode}
                      onClick={handleRunSample}
                      style={{
                        border: "1px solid rgba(56, 189, 248, 0.4)",
                        background: "rgba(14, 165, 233, 0.14)",
                        color: "#7dd3fc",
                        borderRadius: "6px",
                        padding: "3px 8px",
                        fontSize: "10px",
                        fontWeight: 700,
                        cursor: isRunningCode || isSubmittingCode ? "not-allowed" : "pointer",
                      }}
                    >
                      Run Sample
                    </button>
                  </div>
                  <span style={{ fontFamily: "'Fira Code', monospace", color: "#e2e8f0" }}>
                    {activeSampleInfo.call} → expected: <strong style={{ color: "#34d399" }}>{activeSampleInfo.expected}</strong>
                  </span>
                </div>
              )}

              {/* Custom Input Accordion */}
              <div className={styles.customInputSection}>
                <button
                  type="button"
                  className={styles.customInputToggle}
                  onClick={() => setShowCustomInput((prev) => !prev)}
                  style={needsInput ? { borderColor: "rgba(56, 189, 248, 0.5)", background: "rgba(14, 165, 233, 0.12)", color: "#38bdf8" } : {}}
                >
                  {showCustomInput || needsInput ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  <span>{needsInput ? "Program Input (stdin) Detected" : "Custom Input (stdin)"}</span>
                </button>
                {(showCustomInput || needsInput) && (
                  <textarea
                    className={styles.customInputArea}
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder="Enter custom input / stdin for cin (e.g. 25)..."
                    spellCheck={false}
                  />
                )}
              </div>

              <div style={{ display: "flex", gap: "10px", marginTop: "12px" }}>
                <button
                  type="button"
                  className="cl-btn-run"
                  style={{ flex: 1 }}
                  onClick={() => handleRunCode()}
                  disabled={isRunningCode || isSubmittingCode}
                >
                  {isRunningCode ? (
                    <>
                      <Loader2 size={15} className="cl-btn-spin" />
                      <span>Running...</span>
                    </>
                  ) : (
                    <>
                      <Play size={15} fill="currentColor" />
                      <span>Run</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  className="cl-btn-submit"
                  style={{ flex: 1 }}
                  onClick={handleSubmitCode}
                  disabled={isRunningCode || isSubmittingCode}
                >
                  {isSubmittingCode ? (
                    <>
                      <Loader2 size={15} className="cl-btn-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={15} />
                      <span>Submit</span>
                    </>
                  )}
                </button>
              </div>

              <AiVerdictCard verdict={aiVerdict} onClose={() => setAiVerdict(null)} />

              {codeRunOutput && (
                <div
                  className={styles.testResultConsole}
                  style={{
                    borderColor: codeRunOutput.waitingForInput
                      ? "#38bdf8"
                      : codeRunOutput.success
                        ? "#10b981"
                        : "#f43f5e",
                  }}
                >
                  <div className={styles.consoleStatusRow}>
                    <span
                      className={`${styles.consoleBadge} ${codeRunOutput.waitingForInput
                        ? styles.badgeWarn
                        : codeRunOutput.success
                          ? styles.badgeSuccess
                          : codeRunOutput.status === "TIME_LIMIT_EXCEEDED"
                            ? styles.badgeWarn
                            : styles.badgeError
                        }`}
                    >
                      {codeRunOutput.status || (codeRunOutput.success ? "SUCCESS" : "ERROR")}
                    </span>

                    {codeRunOutput.executionTime && (
                      <span className={styles.consoleMeta}>
                        <Clock size={12} />
                        <span>{codeRunOutput.executionTime}</span>
                      </span>
                    )}
                  </div>

                  {codeRunOutput.waitingForInput && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      <span style={{ fontSize: "12px", color: "#7dd3fc" }}>
                        Syntax OK — enter input values (stdin), then press Enter to run:
                      </span>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <input
                          type="text"
                          autoFocus
                          value={customInput}
                          onChange={(e) => setCustomInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleRunCode(customInput);
                            }
                          }}
                          placeholder="e.g. 5 7 (or use Custom Input above for multi-line)"
                          style={{
                            flex: 1,
                            padding: "8px 12px",
                            background: "#020617",
                            border: "1px solid rgba(56, 189, 248, 0.45)",
                            borderRadius: "8px",
                            color: "#38bdf8",
                            fontFamily: "'Fira Code', monospace",
                            fontSize: "12px",
                            outline: "none",
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleRunCode(customInput)}
                          style={{
                            padding: "0 12px",
                            borderRadius: "8px",
                            border: 0,
                            background: "linear-gradient(135deg, #2563eb, #0ea5e9)",
                            color: "#fff",
                            fontSize: "11px",
                            fontWeight: 800,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          Send &amp; Run
                        </button>
                      </div>
                    </div>
                  )}

                  {codeRunOutput.compileError && (
                    <div style={{ color: "#fda4af", whiteSpace: "pre-wrap", fontSize: "12px" }}>
                      <strong style={{ display: "block", marginBottom: "4px" }}>Compilation Error:</strong>
                      <pre style={{ margin: 0, color: "#fca5a5", whiteSpace: "pre-wrap" }}>{codeRunOutput.compileError}</pre>
                    </div>
                  )}

                  {codeRunOutput.stderr && !codeRunOutput.compileError && (
                    <div style={{ color: "#fb7185", whiteSpace: "pre-wrap", fontSize: "12px" }}>
                      <strong style={{ display: "block", marginBottom: "4px" }}>Standard Error:</strong>
                      <pre style={{ margin: 0, color: "#fda4af", whiteSpace: "pre-wrap" }}>{codeRunOutput.stderr}</pre>
                    </div>
                  )}

                  {codeRunOutput.stdout && (
                    <div style={{ whiteSpace: "pre-wrap", fontSize: "12px" }}>
                      {codeRunOutput.sampleInfo && (
                        <div style={{ marginBottom: "6px", fontSize: "11px", color: "#94a3b8", fontFamily: "'Fira Code', monospace" }}>
                          Test: <span style={{ color: "#e2e8f0" }}>{codeRunOutput.sampleInfo.call}</span>
                          {" · "}Expected: <span style={{ color: "#34d399" }}>{codeRunOutput.sampleInfo.expected}</span>
                        </div>
                      )}
                      <strong style={{ color: "#34d399", display: "block", marginBottom: "4px" }}>Standard Output:</strong>
                      <pre style={{ margin: 0, color: "#e2e8f0", whiteSpace: "pre-wrap" }}>{codeRunOutput.stdout}</pre>
                      {codeRunOutput.sampleInfo && codeRunOutput.success && (
                        <div
                          style={{
                            marginTop: "6px",
                            fontSize: "11px",
                            fontWeight: 700,
                            color:
                              codeRunOutput.stdout.trim() === codeRunOutput.sampleInfo.expected.trim()
                                ? "#34d399"
                                : "#fbbf24",
                          }}
                        >
                          {codeRunOutput.stdout.trim() === codeRunOutput.sampleInfo.expected.trim()
                            ? "✓ Syntax OK & matches sample output"
                            : `≠ Syntax OK, but output differs from sample expected (${codeRunOutput.sampleInfo.expected})`}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>}
          </div>
        </main>
      </div>
    </div>
  );
}
