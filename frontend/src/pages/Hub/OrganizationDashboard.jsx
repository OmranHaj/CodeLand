import React, { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Users,
  Heart,
  Flame,
  Clock,
  Award,
  CheckCircle2,
  TrendingUp,
  Printer,
  Copy,
  Check,
  Compass,
  MessageSquareHeart,
  Send,
  Target,
  Brain,
  UserMinus,
} from "lucide-react";
import HubLayout from "../../components/Hub/HubLayout";
import StudentMasteryOrb from "../../components/Organization/StudentMasteryOrb";
import { getOrganizationCode, getUser, writeStored, startPreview } from "../../services/learningHub";
import { apiRequest } from "../../services/api";
import {
  toDashboardStudents,
  monthTrendLabel,
  lastActiveLabel,
  shortDate,
} from "../../services/organizationStudents";
import { ACHIEVEMENT_ACCENTS, ACHIEVEMENT_ICONS } from "../../data/achievementVisuals";
import {
  getOrganizationStudents,
  sendStudentCheer,
  updateStudentWeeklyGoal,
  removeStudentFromOrganization,
} from "../../services/organizationDashboardService";
import styles from "./OrganizationDashboard.module.css";

export default function OrganizationDashboard() {
  const [user, setUser] = useState(getUser);
  const [copyStatus, setCopyStatus] = useState("");
  const [cheerInput, setCheerInput] = useState("");
  const [cheerSent, setCheerSent] = useState(false);
  const [cheerSending, setCheerSending] = useState(false);
  const [cheerError, setCheerError] = useState("");
  const [goalSaving, setGoalSaving] = useState(false);
  const [goalFeedback, setGoalFeedback] = useState("");

  useEffect(() => {
    async function syncUser() {
      const token = localStorage.getItem("codeland_token");
      if (token) {
        try {
          const profile = await apiRequest("/auth/me");
          if (profile) {
            const rawRole = (profile.role || "").toLowerCase();
            const updated = {
              ...getUser(),
              ...profile,
              role: rawRole,
              organizationCode: profile.organizationCode,
              inviteCode: profile.organizationCode || profile.inviteCode,
              fullName: profile.name || profile.fullName,
            };
            writeStored("codeland_current_user", updated);
            setUser(updated);
          }
        } catch {
          // ignore error
        }
      }
    }
    syncUser();

    const handleUpdate = () => setUser(getUser());
    window.addEventListener("codeland:update", handleUpdate);
    return () => window.removeEventListener("codeland:update", handleUpdate);
  }, []);

  const inviteCode = user?.organizationCode || user?.inviteCode || getOrganizationCode(user) || "";

  const [realStudents, setRealStudents] = useState([]);

  useEffect(() => {
    async function loadStudents() {
      const data = await getOrganizationStudents();
      if (Array.isArray(data) && data.length > 0) {
        setRealStudents(data);
      }
    }
    loadStudents();
  }, []);

  // const mockMode = import.meta.env.VITE_USE_MOCK_API === "true";
  // const storedUsers = mockMode ? readStored("codeland_mock_users", []) : [];

  // Students linked to this organization, with figures computed by the backend from real activity
  const students = useMemo(() => toDashboardStudents(realStudents), [realStudents]);

  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.id);

  useEffect(() => {
    if (students.length > 0 && !students.some((c) => c.id === selectedStudentId)) {
      setSelectedStudentId(students[0]?.id);
    }
  }, [students, selectedStudentId]);

  const selectedStudent = useMemo(() => {
    return students.find((c) => c.id === selectedStudentId) || students[0];
  }, [students, selectedStudentId]);

  // Removing a student asks for a second click first; both are tied to the student shown.
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState(null);
  const confirmingRemove = Boolean(selectedStudent) && confirmRemoveId === selectedStudent.id;

  const handleRemoveStudent = async () => {
    if (!selectedStudent?.id || removing) return;
    const studentId = selectedStudent.id;
    setRemoving(true);
    setRemoveError(null);
    try {
      await removeStudentFromOrganization(studentId);
      setRealStudents((current) => current.filter((s) => s.id !== studentId));
      setConfirmRemoveId(null);
    } catch (err) {
      setRemoveError({
        id: studentId,
        message: err?.message || "Could not remove the student. Please try again.",
      });
    } finally {
      setRemoving(false);
    }
  };

  // 30-day timeline from the backend (one entry per day, quiet days included)
  const activityDays = selectedStudent?.dailyActivities || [];

  // Weekly study goal state
  const [weeklyGoal, setWeeklyGoal] = useState(
    selectedStudent?.weeklyGoalHours || 6,
  );

  useEffect(() => {
    if (selectedStudent?.weeklyGoalHours) {
      setWeeklyGoal(selectedStudent.weeklyGoalHours);
    }
  }, [selectedStudent?.id, selectedStudent?.weeklyGoalHours]);

  // Handle updating the student's weekly study goal in the database
  const handleUpdateGoal = async (newGoal) => {
    if (!selectedStudent?.id || goalSaving) return;
    const clampedGoal = Math.min(25, Math.max(1, newGoal));
    setWeeklyGoal(clampedGoal);
    setGoalSaving(true);
    setGoalFeedback("");

    try {
      await updateStudentWeeklyGoal(selectedStudent.id, clampedGoal);
      setGoalFeedback("Saved!");
      setTimeout(() => setGoalFeedback(""), 2500);

      // Keep realStudents state updated in memory
      setRealStudents((prev) =>
        prev.map((c) =>
          c.id === selectedStudent.id
            ? { ...c, weeklyGoalHours: clampedGoal }
            : c,
        ),
      );
    } catch (err) {
      console.error("[OrganizationDashboard] Error updating goal:", err);
      setWeeklyGoal(selectedStudent.weeklyGoalHours || 6);
      setGoalFeedback("Failed to save");
      setTimeout(() => setGoalFeedback(""), 3000);
    } finally {
      setGoalSaving(false);
    }
  };

  // Copy invitation code
  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopyStatus("Copied!");
      setTimeout(() => setCopyStatus(""), 3000);
    } catch {
      setCopyStatus("Select code manually");
    }
  };

  // Send a cheer to the student via the backend API
  const handleSendCheer = async (e) => {
    e.preventDefault();
    if (!cheerInput.trim() || !selectedStudent?.id) return;

    setCheerSending(true);
    setCheerError("");
    setCheerSent(false);

    try {
      await sendStudentCheer(selectedStudent.id, cheerInput.trim());
      setCheerSent(true);
      setCheerInput("");
      setTimeout(() => setCheerSent(false), 4500);
    } catch (err) {
      console.error("[OrganizationDashboard] Error sending cheer:", err);
      setCheerError(
        err?.message || "Failed to deliver cheer note. Please try again.",
      );
    } finally {
      setCheerSending(false);
    }
  };

  // Print Monthly Report
  const handlePrintReport = () => {
    window.print();
  };

  // If not logged in as an organization, show preview / login screen
  if (String(user?.role || "").toLowerCase() !== "organization") {
    return (
      <HubLayout title="Organization Dashboard">
        <div className="hub-empty">
          <Users size={40} color="#a855f7" />
          <h1>A Front-Row Seat to Their Future.</h1>
          <p>
            Sign in with an organization account to follow your students' 30-day learning journey,
            review skill progress, and guide their coding habits.
          </p>
          <div className="hub-flex" style={{ justifyContent: "center", marginTop: "20px" }}>
            <Link to="/login" className="hub-btn primary">
              Organization Log In
            </Link>
            <button
              className="hub-btn"
              onClick={() => {
                startPreview("organization");
                setUser(getUser());
              }}
            >
              Preview Organization Dashboard
            </button>
          </div>
        </div>
      </HubLayout>
    );
  }

  return (
    <HubLayout title="Organization Dashboard">
      <div className={styles.dashboard}>
        {/* Top Header */}
        <div className={styles.topHeader}>
          <div className={styles.headerTitleArea}>
            <div className="hub-eyebrow">
              <Heart size={13} color="#f43f5e" /> ORGANIZATION DASHBOARD & INSIGHTS
            </div>
            <h1>Empowering Their Coding Journey</h1>
            <p className={styles.headerSubtitle}>
              Monitor 30-day learning activity, track skill mastery across Algorithms, Web, and C++,
              and celebrate every milestone together.
            </p>
          </div>

          <div className={styles.headerActions}>
            <button
              className={styles.actionBtn}
              onClick={handlePrintReport}
              title="Print or export monthly learning report"
            >
              <Printer size={15} /> Print Monthly Report
            </button>

            <button
              className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
              onClick={handleCopyCode}
              title="Copy organization code"
            >
              {copyStatus ? <Check size={15} /> : <Copy size={15} />}
              {copyStatus ? "Code Copied!" : `Organization Code: ${inviteCode}`}
            </button>
          </div>
        </div>

        {/* Dedicated Organization Code Banner */}
        <div style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "16px",
          padding: "16px 22px",
          background: "linear-gradient(135deg, rgba(99, 102, 241, 0.12), rgba(16, 22, 39, 0.9))",
          border: "1px solid #6366f1",
          borderRadius: "16px",
          flexWrap: "wrap"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div style={{
              width: "42px",
              height: "42px",
              borderRadius: "12px",
              background: "rgba(99, 102, 241, 0.2)",
              display: "grid",
              placeItems: "center",
              color: "#c4b5fd",
              flexShrink: 0
            }}>
              <Users size={20} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <strong style={{ fontSize: "14px", color: "#f8fafc" }}>Your Organization Code</strong>
                <span style={{ fontSize: "10px", padding: "2px 8px", borderRadius: "6px", background: "rgba(99, 102, 241, 0.25)", color: "#c4b5fd", fontWeight: "700" }}>JOIN REQUESTS</span>
              </div>
              <p style={{ fontSize: "12px", color: "#94a3b8", margin: "3px 0 0 0" }}>
                Share this code with your students. They enter it in their Settings to send you a join request, which you accept from Join Requests.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <code style={{
              fontFamily: "monospace",
              fontSize: "18px",
              fontWeight: "700",
              letterSpacing: "3px",
              padding: "8px 16px",
              background: "#0d1222",
              border: "1px dashed #6366f1",
              borderRadius: "10px",
              color: "#c4b5fd"
            }}>
              {inviteCode}
            </code>
            <button
              className={styles.actionBtn}
              onClick={handleCopyCode}
              style={{ padding: "9px 14px" }}
            >
              {copyStatus ? <Check size={15} color="#34d399" /> : <Copy size={15} />}
              <span>{copyStatus ? "Copied!" : "Copy Code"}</span>
            </button>
          </div>
        </div>

        {/* Student Selector Tabs Bar */}
        <div className={styles.studentSelectorBar}>
          <div className={styles.studentTabs}>
            <span style={{ fontSize: "11px", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "1px" }}>
              Enrolled Students:
            </span>
            {students.length > 0 ? (
              students.map((student) => {
                const isSelected = student.id === selectedStudent?.id;
                return (
                  <button
                    key={student.id}
                    className={`${styles.studentTab} ${isSelected ? styles.studentTabActive : ""}`}
                    onClick={() => {
                      setSelectedStudentId(student.id);
                      setWeeklyGoal(student.weeklyGoalHours || 6);
                    }}
                  >
                    <div className={styles.studentAvatar} style={{ background: student.themeColor }}>
                      {student.avatar}
                    </div>
                    <div className={styles.studentTabInfo}>
                      <span className={styles.studentTabName}>{student.fullName}</span>
                      <span className={styles.studentTabMeta}>
                        Level {student.level} · {student.streakDays}d Streak 🔥
                      </span>
                    </div>
                  </button>
                );
              })
            ) : (
              <span style={{ fontSize: "12px", color: "#94a3b8", padding: "4px 8px" }}>
                No students yet. Share your organization code above so students can send you a join request.
              </span>
            )}
          </div>
        </div>

        {!selectedStudent ? (
          <div style={{
            textAlign: "center",
            padding: "80px 20px",
            background: "rgba(15, 23, 42, 0.6)",
            borderRadius: "20px",
            border: "1px dashed rgba(99, 102, 241, 0.3)",
            marginTop: "24px"
          }}>
            <h3 style={{ color: "#f8fafc", fontSize: "18px", marginBottom: "8px" }}>
              No Student Account Connected Yet
            </h3>
            <p style={{ color: "#94a3b8", fontSize: "13px", maxWidth: "480px", margin: "0 auto 20px auto" }}>
              Ask your students to enter your organization code <code style={{ color: "#c4b5fd", fontWeight: 700 }}>{inviteCode}</code> in their Settings, then accept their requests from Join Requests.
            </p>
          </div>
        ) : (
          <>
        {/* Hero Grid: 3D Mastery Beacon + 4 Quick Stat Cards */}
        <div className={styles.heroGrid}>
          {/* 3D Mastery Beacon Card */}
          <div className={styles.beaconCard}>
            <div className={styles.beaconHeader}>
              <span className={styles.beaconBadge} style={{ color: selectedStudent.themeColor, borderColor: `${selectedStudent.themeColor}50` }}>
                {selectedStudent.activePath}
              </span>
              <div className={styles.beaconStatus}>
                <span className={styles.beaconStatusDot} style={{ background: selectedStudent.themeColor, boxShadow: `0 0 10px ${selectedStudent.themeColor}` }} />
                <span>{lastActiveLabel(selectedStudent.lastActiveDate)}</span>
              </div>
            </div>

            <StudentMasteryOrb
              color={selectedStudent.themeColor}
              studentName={selectedStudent.fullName}
              rankTitle={selectedStudent.rankTitle}
              level={selectedStudent.level}
            />

            <div style={{ marginTop: "14px", textAlign: "center" }}>
              <h3 style={{ fontSize: "17px", margin: "0 0 4px 0", color: "#f8fafc" }}>
                {selectedStudent.fullName}
              </h3>
              <p style={{ fontSize: "11px", color: "#94a3b8", margin: 0 }}>
                {selectedStudent.rankTitle} · Level {selectedStudent.level}
              </p>
            </div>

            <div className={styles.removeStudent}>
              {confirmingRemove ? (
                <>
                  <span>
                    Remove <strong>{selectedStudent.fullName}</strong> from your organization? Their progress stays
                    with them, and they can join again with your code.
                  </span>
                  <div className={styles.removeStudentActions}>
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                      onClick={handleRemoveStudent}
                      disabled={removing}
                    >
                      {removing ? "Removing…" : "Remove"}
                    </button>
                    <button
                      type="button"
                      className={styles.actionBtn}
                      onClick={() => setConfirmRemoveId(null)}
                      disabled={removing}
                    >
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className={`${styles.actionBtn} ${styles.removeStudentButton}`}
                  onClick={() => setConfirmRemoveId(selectedStudent.id)}
                >
                  <UserMinus size={14} /> Remove from organization
                </button>
              )}
              {removeError?.id === selectedStudent.id && (
                <p role="alert" className={styles.removeStudentError}>
                  {removeError.message}
                </p>
              )}
            </div>
          </div>

          {/* 4 Stat Cards with 3D Tilt Hover */}
          <div className={styles.statsGrid}>
            {/* Stat 1: 30-Day Study Time */}
            <div className={styles.statCard}>
              <div className={styles.statTop}>
                <div className={styles.statIconWrap} style={{ color: "#38bdf8", background: "rgba(56, 189, 248, 0.12)", borderColor: "rgba(56, 189, 248, 0.25)" }}>
                  <Clock size={22} />
                </div>
                <span className={styles.statTrend}>
                  <TrendingUp size={12} /> {monthTrendLabel(selectedStudent.monthTrendPercent)}
                </span>
              </div>
              <div className={styles.statMain}>
                <div className={styles.statValue}>{selectedStudent.monthlyHours} hrs</div>
                <div className={styles.statLabel}>30-Day Learning Time</div>
                <div className={styles.statSubtext}>
                  {selectedStudent.activeDays > 0
                    ? `Average ~${selectedStudent.avgMinutesPerActiveDay} mins per active day`
                    : "No learning activity in the last 30 days"}
                </div>
              </div>
            </div>

            {/* Stat 2: Current Streak */}
            <div className={styles.statCard}>
              <div className={styles.statTop}>
                <div className={styles.statIconWrap} style={{ color: "#f59e0b", background: "rgba(245, 158, 11, 0.12)", borderColor: "rgba(245, 158, 11, 0.25)" }}>
                  <Flame size={22} />
                </div>
                <span className={styles.statTrend} style={{ color: "#f59e0b", background: "rgba(245, 158, 11, 0.1)", borderColor: "rgba(245, 158, 11, 0.25)" }}>
                  {selectedStudent.activeToday
                    ? "Studied today"
                    : selectedStudent.streakDays > 0
                    ? "Study today to keep it"
                    : "No active streak"}
                </span>
              </div>
              <div className={styles.statMain}>
                <div className={styles.statValue}>{selectedStudent.streakDays} {selectedStudent.streakDays === 1 ? "Day" : "Days"} 🔥</div>
                <div className={styles.statLabel}>Daily Habit Streak</div>
                <div className={styles.statSubtext}>
                  Active on {selectedStudent.activeDays} of the last 30 days
                </div>
              </div>
            </div>

            {/* Stat 3: Quiz Accuracy */}
            <div className={styles.statCard}>
              <div className={styles.statTop}>
                <div className={styles.statIconWrap} style={{ color: "#10b981", background: "rgba(16, 185, 129, 0.12)", borderColor: "rgba(16, 185, 129, 0.25)" }}>
                  <CheckCircle2 size={22} />
                </div>
                <span className={styles.statTrend}>
                  {selectedStudent.quizMetrics.persistenceRating}
                </span>
              </div>
              <div className={styles.statMain}>
                <div className={styles.statValue}>{selectedStudent.quizMetrics.accuracy}%</div>
                <div className={styles.statLabel}>Quiz & Concept Accuracy</div>
                <div className={styles.statSubtext}>
                  {selectedStudent.quizMetrics.challengesSolved} of {selectedStudent.quizMetrics.totalQuizzesTaken} challenges passed
                </div>
              </div>
            </div>

            {/* Stat 4: Total XP & Level */}
            <div className={styles.statCard}>
              <div className={styles.statTop}>
                <div className={styles.statIconWrap} style={{ color: "#a855f7", background: "rgba(168, 85, 247, 0.12)", borderColor: "rgba(168, 85, 247, 0.25)" }}>
                  <Award size={22} />
                </div>
                <span className={styles.statTrend} style={{ color: "#a855f7", background: "rgba(168, 85, 247, 0.1)", borderColor: "rgba(168, 85, 247, 0.25)" }}>
                  Level {selectedStudent.level}
                </span>
              </div>
              <div className={styles.statMain}>
                <div className={styles.statValue}>{selectedStudent.totalXp.toLocaleString()} XP</div>
                <div className={styles.statLabel}>Total Experience Points</div>
                <div className={styles.statSubtext}>{selectedStudent.quizMetrics.codeSubmissions} code submissions judged</div>
              </div>
            </div>
          </div>
        </div>

        {/* 30-Day Activity Heatmap Panel */}
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2 className={styles.panelTitle}>
                <CalendarIcon /> 30-Day Learning Activity Heatmap
              </h2>
              <div className={styles.panelSubtitle}>
                Time counts only while a lesson or challenge page is open and in use. Hover a day for details.
              </div>
            </div>

            {/* Heatmap Legend */}
            <div className={styles.heatmapLegend}>
              <span>Less</span>
              <div className={styles.legendBox} style={{ background: "#141b30" }} title="0 mins" />
              <div className={styles.legendBox} style={{ background: "rgba(16, 185, 129, 0.25)" }} title="15 - 30 mins" />
              <div className={styles.legendBox} style={{ background: "rgba(16, 185, 129, 0.55)" }} title="30 - 60 mins" />
              <div className={styles.legendBox} style={{ background: "#10b981" }} title="60+ mins" />
              <span>More</span>
            </div>
          </div>

          {/* Heatmap Grid */}
          <div className={styles.heatmapGrid}>
            {activityDays.map((day, idx) => {
              let cellClass = styles.heatmapCellEmpty;
              if (day.minutes >= 60) cellClass = styles.heatmapCellHigh;
              else if (day.minutes >= 30) cellClass = styles.heatmapCellMed;
              else if (day.minutes > 0) cellClass = styles.heatmapCellLow;

              return (
                <div
                  key={idx}
                  className={`${styles.heatmapCell} ${cellClass}`}
                  title={`${day.date} (${day.dayName}): ${day.minutes} mins · ${day.lessonsCompleted} lessons · ${day.challengesCompleted || 0} challenges`}
                >
                  <span>{day.dayNumber}</span>
                </div>
              );
            })}
          </div>

          <div className={styles.heatmapFooter}>
            <div>
              <strong>Active Days:</strong> {selectedStudent.activeDays} of the last 30
            </div>
            <div>
              <strong>Busiest Day:</strong>{" "}
              {selectedStudent.bestDay
                ? `${selectedStudent.bestDay.minutes} mins, ${selectedStudent.bestDay.units} lessons & challenges on ${shortDate(selectedStudent.bestDay.date)}`
                : "No activity yet"}
            </div>
          </div>
        </div>

        {/* 2-Column Analytics Grid: Left (Study Hours & Subject Mastery) | Right (AI Insights, Badges, Cheer) */}
        <div className={styles.analyticsGrid}>
          {/* Left Column: Weekly Hours + Subject Mastery */}
          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            {/* Weekly Study Hours Breakdown */}
            <div className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2 className={styles.panelTitle}>
                    <TrendingUp size={18} color="#818cf8" /> Weekly Study Hours
                  </h2>
                  <div className={styles.panelSubtitle}>
                    Weekly progress toward target of {weeklyGoal} hrs/week
                  </div>
                </div>
              </div>

              <div className={styles.weeklyBars}>
                {selectedStudent.weeklyBreakdown.map((w, idx) => {
                  const percent = Math.min(100, Math.round((w.hours / 8) * 100));
                  const targetPercent = Math.round((weeklyGoal / 8) * 100);
                  return (
                    <div key={idx} className={styles.weekRow}>
                      <span className={styles.weekLabel}>{w.week}</span>
                      <div className={styles.weekTrack}>
                        <div
                          className={styles.weekFill}
                          style={{ width: `${percent}%` }}
                        />
                        <div
                          className={styles.weekTargetLine}
                          style={{ left: `${targetPercent}%` }}
                          title={`Target: ${weeklyGoal} hrs`}
                        />
                      </div>
                      <span className={styles.weekHours}>{w.hours}h</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Subject Mastery Progress */}
            <div className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2 className={styles.panelTitle}>
                    <Compass size={18} color="#10b981" /> Curriculum & Skill Mastery
                  </h2>
                  <div className={styles.panelSubtitle}>
                    Current standing across core coding disciplines
                  </div>
                </div>
              </div>

              <div className={styles.subjectList}>
                {(selectedStudent?.subjectMastery || []).map((subj) => (
                  <div key={subj.id} className={styles.subjectCard}>
                    <div className={styles.subjectHeader}>
                      <span className={styles.subjectTitle}>{subj.title}</span>
                      <span className={styles.subjectSectors}>
                        {subj.completedSectors} ({subj.percent}%)
                      </span>
                    </div>

                    <div className={styles.progressBar}>
                      <div
                        className={styles.progressFill}
                        style={{ width: `${subj.percent}%`, background: subj.color }}
                      />
                    </div>

                    <div className={styles.skillChips}>
                      {(subj.keySkills || []).map((skill, sIdx) => (
                        <span key={sIdx} className={styles.skillChip}>
                          ✓ {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: AI Insights, Badges, Cheer */}
          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            {/* AI Insights & Conversation Starter */}
            <div className={styles.aiInsightCard}>
              <div className={styles.insightHeader}>
                <div className={styles.insightIconWrap}>
                  <Brain size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "14px", color: "#f8fafc", fontWeight: 700 }}>
                    Learning Insight
                  </h3>
                  <span style={{ fontSize: "10px", color: "#c4b5fd" }}>
                    Based on {selectedStudent?.fullName}'s real activity and progress
                  </span>
                </div>
              </div>

              <div className={styles.insightPromptBox}>
                <strong>Ask About the Discovery:</strong>
                "{selectedStudent?.aiInsights?.conversationStarter || "Ask what new coding concept they are excited to explore today!"}"
              </div>

              <div style={{ fontSize: "11px", color: "#cbd5e1", lineHeight: "1.6" }}>
                <p style={{ margin: "0 0 8px 0" }}>
                  <strong>Key Strength:</strong> {selectedStudent?.aiInsights?.strength || "Ready to Learn"}
                </p>
                <p style={{ margin: 0 }}>
                  <strong>Growth Tip:</strong> {selectedStudent?.aiInsights?.growthTip || "Encourage regular short learning sessions."}
                </p>
              </div>
            </div>

            {/* Recent Milestones & Badges */}
            <div className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2 className={styles.panelTitle}>
                    <Award size={18} color="#fbbf24" /> 30-Day Milestones & Badges
                  </h2>
                  <div className={styles.panelSubtitle}>
                    Achievements unlocked this past month
                  </div>
                </div>
              </div>

              <div className={styles.badgeList}>
                {(selectedStudent?.recentBadges || []).length > 0 ? (
                  selectedStudent.recentBadges.map((b) => (
                    <div key={b.id} className={styles.badgeRow}>
                      <div className={styles.badgeIcon} style={{ color: ACHIEVEMENT_ACCENTS[b.id] || "#fbbf24" }}>
                        {(() => {
                          const BadgeIcon = ACHIEVEMENT_ICONS[b.id] || Award;
                          return <BadgeIcon size={20} />;
                        })()}
                      </div>
                      <div className={styles.badgeContent}>
                        <div className={styles.badgeTitle}>{b.title}</div>
                        <div className={styles.badgeDesc}>{b.desc}</div>
                      </div>
                      <span className={styles.badgeDate}>{shortDate(b.date)}</span>
                    </div>
                  ))
                ) : (
                  <div style={{ textAlign: "center", padding: "18px 12px", color: "#64748b", fontSize: "12px" }}>
                    No milestones unlocked yet. They will appear here once earned!
                  </div>
                )}
              </div>
            </div>

            {/* Organization Actions: Goal Setter & Cheer Sender */}
            <div className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2 className={styles.panelTitle}>
                    <MessageSquareHeart size={18} color="#f43f5e" /> Send a Cheer
                  </h2>
                  <div className={styles.panelSubtitle}>
                    Send an encouraging note to appear on {selectedStudent.fullName}'s learning hub
                  </div>
                </div>
              </div>

              <form onSubmit={handleSendCheer} className={styles.cheerSection}>
                <div className={styles.cheerChips}>
                  {[
                    "Super proud of your streak! 🔥",
                    "Your algorithm logic was brilliant! 🚀",
                    "Keep building! You've got this! 💻",
                    "Take a break and grab a healthy snack! 🍎"
                  ].map((chip, cIdx) => (
                    <button
                      key={cIdx}
                      type="button"
                      className={styles.cheerChip}
                      onClick={() => setCheerInput(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    type="text"
                    className={styles.cheerInput}
                    placeholder={`Write a cheer note to ${selectedStudent.fullName}...`}
                    value={cheerInput}
                    onChange={(e) => setCheerInput(e.target.value)}
                  />
                  <button
                    type="submit"
                    className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                    style={{ padding: "0 16px" }}
                    disabled={cheerSending}
                    aria-label={`Send cheer to ${selectedStudent.fullName}`}
                    title="Send cheer"
                  >
                    <Send size={15} />
                  </button>
                </div>

                {cheerSent && (
                  <div style={{ fontSize: "11px", color: "#34d399", display: "flex", alignItems: "center", gap: "6px" }}>
                    <Check size={14} /> Cheer note delivered to {selectedStudent.fullName}'s dashboard!
                  </div>
                )}

                {cheerError && (
                  <div style={{ fontSize: "11px", color: "#f87171", display: "flex", alignItems: "center", gap: "6px" }}>
                    {cheerError}
                  </div>
                )}
              </form>

              {/* Weekly Goal Adjuster */}
              <div style={{ marginTop: "18px", paddingTop: "14px", borderTop: "1px solid #1c263d", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Target size={16} color="#818cf8" />
                  <span style={{ fontSize: "11px", color: "#cbd5e1" }}>Weekly Target Goal:</span>
                  {goalFeedback && (
                    <span
                      style={{
                        fontSize: "11px",
                        color: goalFeedback === "Saved!" ? "#34d399" : "#f87171",
                        fontWeight: "700",
                        padding: "1px 6px",
                        borderRadius: "4px",
                        background:
                          goalFeedback === "Saved!"
                            ? "rgba(52, 211, 153, 0.15)"
                            : "rgba(248, 113, 113, 0.15)",
                      }}
                    >
                      {goalFeedback}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <button
                    className="hub-btn small"
                    disabled={goalSaving || weeklyGoal <= 1}
                    onClick={() => handleUpdateGoal(weeklyGoal - 1)}
                    title="Decrease weekly goal"
                  >
                    -
                  </button>
                  <strong style={{ fontSize: "12px", color: "#f8fafc" }}>
                    {weeklyGoal} hrs / wk
                  </strong>
                  <button
                    className="hub-btn small"
                    disabled={goalSaving || weeklyGoal >= 25}
                    onClick={() => handleUpdateGoal(weeklyGoal + 1)}
                    title="Increase weekly goal"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        </>
        )}
      </div>
    </HubLayout>
  );
}

function CalendarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
      <line x1="16" x2="16" y1="2" y2="6" />
      <line x1="8" x2="8" y1="2" y2="6" />
      <line x1="3" x2="21" y1="10" y2="10" />
    </svg>
  );
}
