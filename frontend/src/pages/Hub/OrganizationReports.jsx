import React, { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  FileText,
  Printer,
  Clock,
  ArrowRight,
  Sparkles,
  Users,
  Copy,
  Check,
} from "lucide-react";
import HubLayout from "../../components/Hub/HubLayout";
import { getUser, writeStored } from "../../services/learningHub";
import { toDashboardStudents, STANDING_COLORS } from "../../services/organizationStudents";
import { getOrganizationStudents } from "../../services/organizationDashboardService";
import { apiRequest } from "../../services/api";

export default function OrganizationReports() {
  const [user, setUser] = useState(getUser);
  const [realStudents, setRealStudents] = useState([]);
  const [copyStatus, setCopyStatus] = useState("");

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
          // ignore
        }
      }
    }
    syncUser();

    async function loadStudents() {
      const data = await getOrganizationStudents();
      if (Array.isArray(data) && data.length > 0) {
        setRealStudents(data);
      }
    }
    loadStudents();
  }, []);

  const inviteCode = user?.organizationCode || user?.inviteCode || "";

  const handleCopyCode = async () => {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopyStatus("copied");
      setTimeout(() => setCopyStatus(""), 2000);
    } catch {
      // ignore
    }
  };

  // Students linked to this organization, with figures computed by the backend from real activity
  const students = useMemo(() => toDashboardStudents(realStudents), [realStudents]);

  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.id);

  useEffect(() => {
    if (students.length > 0 && !students.some((c) => c.id === selectedStudentId)) {
      setSelectedStudentId(students[0]?.id);
    }
  }, [students, selectedStudentId]);

  const selectedStudent = useMemo(() => {
    return students.find((c) => c.id === selectedStudentId) || students[0] || null;
  }, [students, selectedStudentId]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <HubLayout title="Monthly Reports">
      <div className="hub-heading">
        <div>
          <div className="hub-eyebrow">
            <FileText size={14} color="#38bdf8" /> MONTHLY ACADEMIC & PROGRESS AUDIT
          </div>
          <h1>Official Learning Progress Reports</h1>
          <p>
            Comprehensive monthly performance review, screen-time balance, curriculum milestones,
            and downloadable certificates for your records.
          </p>
        </div>

        {selectedStudent && (
          <div style={{ display: "flex", gap: "10px" }}>
            <button className="hub-btn primary" onClick={handlePrint}>
              <Printer size={15} /> Print / Export Official Report
            </button>
          </div>
        )}
      </div>

      {!selectedStudent ? (
        <div
          style={{
            textAlign: "center",
            padding: "80px 24px",
            background: "rgba(15, 23, 42, 0.6)",
            borderRadius: "20px",
            border: "1px dashed rgba(99, 102, 241, 0.3)",
            marginTop: "16px"
          }}
        >
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "16px",
              background: "rgba(99, 102, 241, 0.15)",
              color: "#a5b4fc",
              display: "grid",
              placeItems: "center",
              margin: "0 auto 16px auto"
            }}
          >
            <Users size={28} />
          </div>
          <h3 style={{ color: "#f8fafc", fontSize: "20px", marginBottom: "8px", fontWeight: "700" }}>
            No Student Account Connected Yet
          </h3>
          <p style={{ color: "#94a3b8", fontSize: "14px", maxWidth: "520px", margin: "0 auto 24px auto", lineHeight: "1.6" }}>
            Monthly evaluation audits, attendance records, and certificates are generated once a student joins your organization.
          </p>

          {inviteCode && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "12px",
                padding: "10px 18px",
                background: "#0d1222",
                border: "1px solid #6366f1",
                borderRadius: "12px",
                marginBottom: "24px",
                flexWrap: "wrap",
                justifyContent: "center"
              }}
            >
              <span style={{ fontSize: "12px", color: "#94a3b8" }}>Your Organization Code:</span>
              <code style={{ fontSize: "16px", fontWeight: "700", color: "#c4b5fd", letterSpacing: "2px" }}>
                {inviteCode}
              </code>
              <button
                onClick={handleCopyCode}
                style={{
                  background: copyStatus ? "#10b981" : "#6366f1",
                  color: "white",
                  border: "none",
                  borderRadius: "8px",
                  padding: "6px 12px",
                  fontSize: "12px",
                  fontWeight: "600",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                {copyStatus ? <Check size={13} /> : <Copy size={13} />}
                {copyStatus ? "Copied" : "Copy Code"}
              </button>
            </div>
          )}

          <div>
            <Link
              to="/organization/dashboard"
              className="hub-btn primary"
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "8px" }}
            >
              Go to Organization Dashboard <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Student Selector Tabs */}
          {students.length > 1 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "12px 18px",
                background: "#0f1527",
                border: "1px solid #202b44",
                borderRadius: "14px",
                marginBottom: "28px",
                flexWrap: "wrap"
              }}
            >
              <span style={{ fontSize: "11px", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "1px" }}>
                Select Student:
              </span>
              {students.map((student) => {
                const isSelected = student.id === selectedStudent?.id;
                return (
                  <button
                    key={student.id}
                    onClick={() => setSelectedStudentId(student.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "7px 14px",
                      borderRadius: "10px",
                      fontSize: "12px",
                      fontWeight: "600",
                      cursor: "pointer",
                      background: isSelected ? "linear-gradient(135deg, rgba(99, 102, 241, 0.2), #1e1b4b)" : "#131a2e",
                      border: isSelected ? "1px solid #6366f1" : "1px solid #263352",
                      color: isSelected ? "#ffffff" : "#94a3b8"
                    }}
                  >
                    <span
                      style={{
                        width: "20px",
                        height: "20px",
                        borderRadius: "6px",
                        background: student.themeColor || "#6366f1",
                        color: "white",
                        display: "grid",
                        placeItems: "center",
                        fontSize: "10px",
                        fontWeight: "700"
                      }}
                    >
                      {student.avatar || "S"}
                    </span>
                    <span>{student.fullName}</span>
                  </button>
                );
              })}
            </div>
          )}

      {/* Official Monthly Report Card Container */}
      <div
        className="hub-panel"
        style={{
          background: "linear-gradient(170deg, #10162a, #0b0f1d)",
          border: "1px solid #283556",
          borderRadius: "20px",
          padding: "32px"
        }}
      >
        {/* Certificate / Report Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            borderBottom: "1px solid #1f2b47",
            paddingBottom: "22px",
            marginBottom: "26px",
            flexWrap: "wrap",
            gap: "16px"
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Sparkles size={18} color="#fbbf24" />
              <span style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "1.5px", color: "#a5b4fc", textTransform: "uppercase" }}>
                CodeLand Academic Progress Certificate
              </span>
            </div>
            <h2 style={{ fontSize: "24px", color: "#f8fafc", margin: "6px 0 4px 0" }}>
              Monthly Evaluation for {selectedStudent.fullName || "Student"}
            </h2>
            <p style={{ margin: 0, fontSize: "12px", color: "#94a3b8" }}>
              Period: Past 30 Days · Active on {selectedStudent.activeDays} of 30 days · Standing:{" "}
              <strong style={{ color: STANDING_COLORS[selectedStudent.standing.tone] || "#94a3b8" }}>
                {selectedStudent.standing.label}
              </strong>
            </p>
          </div>

          <div
            style={{
              padding: "10px 18px",
              borderRadius: "12px",
              background: "rgba(16, 185, 129, 0.12)",
              border: "1px solid rgba(16, 185, 129, 0.3)",
              textAlign: "right"
            }}
          >
            <span style={{ fontSize: "10px", color: "#6ee7b7", textTransform: "uppercase", letterSpacing: "1px", display: "block" }}>
              Overall Accuracy
            </span>
            <strong style={{ fontSize: "22px", color: "#34d399" }}>
              {selectedStudent.quizMetrics?.accuracy ?? 0}%
            </strong>
          </div>
        </div>

        {/* 4 Summary Metric Columns */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "16px",
            marginBottom: "30px"
          }}
        >
          <div style={{ padding: "16px", background: "#12192e", borderRadius: "14px", border: "1px solid #1f2a48" }}>
            <span style={{ fontSize: "11px", color: "#94a3b8", display: "block", marginBottom: "4px" }}>
              Study Time
            </span>
            <strong style={{ fontSize: "22px", color: "#38bdf8" }}>
              {selectedStudent.monthlyHours ?? 0} Hours
            </strong>
            <span style={{ fontSize: "10px", color: "#64748b", display: "block", marginTop: "4px" }}>
              Target: {(selectedStudent.weeklyGoalHours ?? 6) * 4} hrs/month
            </span>
          </div>

          <div style={{ padding: "16px", background: "#12192e", borderRadius: "14px", border: "1px solid #1f2a48" }}>
            <span style={{ fontSize: "11px", color: "#94a3b8", display: "block", marginBottom: "4px" }}>
              Active Streak
            </span>
            <strong style={{ fontSize: "22px", color: "#f59e0b" }}>
              {selectedStudent.streakDays ?? 0} {selectedStudent.streakDays === 1 ? "Day" : "Days"} 🔥
            </strong>
            <span style={{ fontSize: "10px", color: "#64748b", display: "block", marginTop: "4px" }}>
              Continuous daily sessions
            </span>
          </div>

          <div style={{ padding: "16px", background: "#12192e", borderRadius: "14px", border: "1px solid #1f2a48" }}>
            <span style={{ fontSize: "11px", color: "#94a3b8", display: "block", marginBottom: "4px" }}>
              Challenges Solved
            </span>
            <strong style={{ fontSize: "22px", color: "#34d399" }}>
              {selectedStudent.quizMetrics?.challengesSolved ?? 0} Passed
            </strong>
            <span style={{ fontSize: "10px", color: "#64748b", display: "block", marginTop: "4px" }}>
              out of {selectedStudent.quizMetrics?.totalQuizzesTaken ?? 0} challenges attempted
            </span>
          </div>

          <div style={{ padding: "16px", background: "#12192e", borderRadius: "14px", border: "1px solid #1f2a48" }}>
            <span style={{ fontSize: "11px", color: "#94a3b8", display: "block", marginBottom: "4px" }}>
              Experience Earned
            </span>
            <strong style={{ fontSize: "22px", color: "#c084fc" }}>
              {(selectedStudent.totalXp ?? 0).toLocaleString()} XP
            </strong>
            <span style={{ fontSize: "10px", color: "#64748b", display: "block", marginTop: "4px" }}>
              Level {selectedStudent.level ?? 1} · {selectedStudent.rankTitle || "Novice Explorer"}
            </span>
          </div>
        </div>

        {/* Screen-Time Health Meter */}
        <div
          style={{
            background: "#131b31",
            border: "1px solid #233152",
            borderRadius: "16px",
            padding: "20px",
            marginBottom: "30px"
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", flexWrap: "wrap", gap: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <Clock size={18} color="#38bdf8" />
              <strong style={{ fontSize: "14px", color: "#f8fafc" }}>
                Screen-Time Balance & Cognitive Wellness
              </strong>
            </div>
            <span style={{ fontSize: "11px", padding: "4px 10px", borderRadius: "6px", background: "rgba(16, 185, 129, 0.15)", color: "#34d399", fontWeight: "700" }}>
              {selectedStudent.loadZone || "NO ACTIVITY YET"}
            </span>
          </div>

          <p style={{ margin: "0 0 14px 0", fontSize: "12px", color: "#94a3b8", lineHeight: "1.6" }}>
            {selectedStudent.activeDays > 0 ? (
              <>
                {selectedStudent.fullName || "Your student"} averaged{" "}
                <strong>~{selectedStudent.avgMinutesPerActiveDay} minutes per active day</strong> and about{" "}
                <strong>{selectedStudent.avgWeeklyHours} hours per week</strong> over the last 30 days. Time counts
                only while a lesson or challenge page is open and in use.
              </>
            ) : (
              <>{selectedStudent.fullName || "Your student"} has no learning activity in the last 30 days yet.</>
            )}
          </p>

          <div style={{ height: "10px", background: "#0d1324", borderRadius: "5px", overflow: "hidden", display: "flex" }}>
            <div
              style={{
                width: `${Math.min(100, Math.round(((selectedStudent.avgWeeklyHours || 0) / 15) * 100))}%`,
                background: "linear-gradient(90deg, #38bdf8, #818cf8)",
              }}
              title={`About ${selectedStudent.avgWeeklyHours || 0} hrs/week`}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "8px", fontSize: "10px", color: "#64748b" }}>
            <span>0 hrs</span>
            <span>Balanced Zone: 4–7 hrs/week</span>
            <span>Excessive: &gt;15 hrs/week</span>
          </div>
        </div>

        {/* Subject Competencies */}
        <h3 style={{ fontSize: "16px", color: "#f8fafc", marginBottom: "14px" }}>
          Subject Competency Breakdown
        </h3>
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {(selectedStudent.subjectMastery || []).map((subj) => (
            <div
              key={subj.id}
              style={{
                padding: "16px",
                background: "#12182c",
                border: "1px solid #1f2a44",
                borderRadius: "12px"
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                <strong style={{ fontSize: "13px", color: "#f1f5f9" }}>{subj.title}</strong>
                <span style={{ fontSize: "12px", fontWeight: "700", color: subj.color }}>
                  {subj.percent}% Mastery ({subj.completedSectors})
                </span>
              </div>
              <div style={{ height: "6px", background: "#172138", borderRadius: "3px", overflow: "hidden" }}>
                <div style={{ width: `${subj.percent}%`, height: "100%", background: subj.color, borderRadius: "3px" }} />
              </div>
            </div>
          ))}
        </div>
      </div>
      </>
    )}
  </HubLayout>
);
}
