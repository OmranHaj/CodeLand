import { algorithmSampleCode, getAlgorithmSampleInfo } from "../../services/algorithmSample";
import { AuthoredBlocks } from "../../components/Learning/AuthoredLesson";
import CustomVisualization from "../../components/Learning/CustomVisualization";
import LessonAnimation from "../../components/Learning/animations/LessonAnimation";
import { adaptAuthoredAlgorithmLesson, buildAuthoredProblemText, getAuthoredCodingTask, isAuthoredLesson } from "../../services/authoredLesson";
import useAuthoredLessons from "../../hooks/useAuthoredLessons";
import { useState, useMemo, useEffect } from "react";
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
import { runCustomCode, detectCodeNeedsInput, submitWithAiJudge } from "../../services/judgeService";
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
  const [userCode, setUserCode] = useState("");
  const [codeRunOutput, setCodeRunOutput] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [isRunningCode, setIsRunningCode] = useState(false);
  const [isSubmittingCode, setIsSubmittingCode] = useState(false);
  const [aiVerdict, setAiVerdict] = useState(null);

  const needsInput = useMemo(
    () => detectCodeNeedsInput(userCode),
    [userCode],
  );

  const rawLesson = currentSector.lessons[activeLessonIdx] || currentSector.lessons[0];
  const currentLesson = useMemo(() => adaptAuthoredAlgorithmLesson(rawLesson), [rawLesson]);
  const authored = isAuthoredLesson(currentLesson);
  const codingTask = getAuthoredCodingTask(currentLesson);
  const authoredQuizzes = authored ? currentLesson.blocks.filter((block) => block.type === "quiz") : [];
  const [passedAuthoredQuizzes, setPassedAuthoredQuizzes] = useState([]);
  const [authoredSaving, setAuthoredSaving] = useState(false);
  const [authoredError, setAuthoredError] = useState("");

  // Initialize/reset lesson-specific state
  useEffect(() => {
    setSelectedOption(null);
    setQuizSubmitted(false);
    setQuizIsCorrect(false);
    setUserCode(currentLesson.starterCode || "");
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

  const activeSampleInfo = useMemo(
    () => (!authored && !/\bmain\s*\(/.test(userCode) ? getAlgorithmSampleInfo(currentLesson.id) : null),
    [authored, userCode, currentLesson.id],
  );

  // Handle Code Playground Execution with real backend Judge API (Run Mode)
  const handleRunCode = async (overrideInput = null) => {
    if (isRunningCode) return;

    const inputToUse = overrideInput !== null ? overrideInput : customInput;
    const runSample = !authored && !/\bmain\s*\(/.test(userCode) ? getAlgorithmSampleInfo(currentLesson.id) : null;

    // If code has cin/scanf/getline and no input was provided yet, wait for input!
    if (needsInput && !inputToUse.trim() && overrideInput === null) {
      setShowCustomInput(true);
      setRobotReaction("idle");
      setRobotKey((prev) => prev + 1);
      setRobotMessage("Your code contains cin >> input instructions! Please enter the input values below and click Run. ⌨️");
      return;
    }

    setIsRunningCode(true);
    setCodeRunOutput(null);

    // If student code is a standalone function and currentLesson has main(), synthesize complete code
    let codeToExecute = authored ? userCode : algorithmSampleCode(currentLesson.id, userCode);
    if (authored && !codeToExecute.includes("main(") && currentLesson.cppCode && currentLesson.cppCode.includes("int main(")) {
      const mainIdx = currentLesson.cppCode.indexOf("int main(");
      if (mainIdx !== -1) {
        const mainHarness = currentLesson.cppCode.slice(mainIdx);
        codeToExecute = `${userCode}\n\n${mainHarness}`;
      }
    }

    try {
      const result = await runCustomCode({
        code: codeToExecute,
        language: "cpp",
        customInput: inputToUse || "",
      });

      const isSuccess = result.status === "SUCCESS";
      const isCompileError = result.status === "COMPILATION_ERROR";
      const isTimeLimit = result.status === "TIME_LIMIT_EXCEEDED";

      if (isSuccess) {
        setRobotReaction("happy");
        setRobotKey((prev) => prev + 1);
        setRobotMessage("Code compiled and executed successfully! Output is displayed in the console below. 🚀✨");
      } else if (isCompileError) {
        setRobotReaction("sad");
        setRobotKey((prev) => prev + 1);
        setRobotMessage("Compiler syntax error detected! Review the compiler errors in the console below to fix line issues. 🛠️");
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

  /* AI SUBMISSION */
  const handleSubmitCode = async () => {
    if (isSubmittingCode || isRunningCode) return;

    setIsSubmittingCode(true);
    setAiVerdict(null);

    const problemText = authored ? buildAuthoredProblemText(currentLesson, currentSector.title) : [
      `Algorithm Sector: ${currentSector.title} (${currentSector.code})`,
      `Lesson Title: ${currentLesson.title}`,
      `Concept: ${currentLesson.concept}`,
      `Analogy: ${currentLesson.analogyTitle} - ${currentLesson.analogyDescription}`,
      `Time Complexity: ${currentLesson.timeComplexity}, Space Complexity: ${currentLesson.spaceComplexity}`,
      currentLesson.task ? `Task: ${currentLesson.task}` : "",
      `Reference Implementation:\n${currentLesson.cppCode || ""}`,
    ].filter(Boolean).join("\n\n");

    try {
      const response = await submitWithAiJudge({
        problemText,
        studentCode: userCode,
        lessonId: currentLesson.id,
        levelId: currentSector.id,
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
    if (navigator.clipboard && currentLesson.cppCode) {
      navigator.clipboard.writeText(currentLesson.cppCode);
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

            {/* C++ Code Showcase */}
            {(!authored || codingTask) && <section className={styles.codeCard}>
              <div className={styles.codeHeader}>
                <div className={styles.codeBadge}>
                  <Code2 size={16} />
                  <span>C++ IMPLEMENTATION</span>
                </div>

                <button
                  type="button"
                  className={styles.copyCodeBtn}
                  onClick={handleCopyCode}
                >
                  {copiedCode ? <Check size={13} color="#34d399" /> : <Copy size={13} />}
                  <span>{copiedCode ? "Copied!" : "Copy C++ Code"}</span>
                </button>
              </div>

              <pre className={styles.codeBlock}>
                <code>{currentLesson.cppCode}</code>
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
              <div className={styles.playgroundHeader}>
                <div className={styles.playgroundTag}>
                  <Terminal size={15} />
                  <span>Write & Test Your Algorithm (C++ Playground)</span>
                </div>
                <span style={{ fontSize: "11px", color: "#34d399", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#10b981", display: "inline-block" }} />
                  ONLINE JUDGE
                </span>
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
                  language="cpp"
                  theme="vs-dark"
                  value={userCode}
                  onChange={(val) => setUserCode(val || "")}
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
                  <strong style={{ color: "#38bdf8", fontSize: "10px", letterSpacing: "0.06em", textTransform: "uppercase" }}>
                    Sample Run Harness (Real C++ Compile &amp; Execution)
                  </strong>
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
                  <span>{needsInput ? "Program Input (cin >>) Detected - stdin" : "Custom Input (stdin)"}</span>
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
                    borderColor: codeRunOutput.success ? "#10b981" : "#f43f5e",
                  }}
                >
                  <div className={styles.consoleStatusRow}>
                    <span
                      className={`${styles.consoleBadge} ${codeRunOutput.success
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
