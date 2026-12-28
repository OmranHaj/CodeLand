import { lazy, Suspense, useEffect, useSyncExternalStore } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { RouteEffects, RouteErrorBoundary } from "./components/Hub/RouteSupport";
import ProtectedRoute from "./components/ProtectedRoute/ProtectedRoute";
import useStudyTimeTracker from "./hooks/useStudyTimeTracker";
import { recordLastLessonRoute } from "./services/learningHub";

const Home = lazy(() => import("./pages/Home/Home"));
const Login = lazy(() => import("./pages/Login/Login"));
const Register = lazy(() => import("./pages/Register/Register"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword/ResetPassword"));

const ChoosePath = lazy(() => import("./pages/ChoosePath/ChoosePath"));

const StudentWorld = lazy(() => import("./pages/StudentWorld/StudentWorld"));

const CppWorld = lazy(() => import("./pages/CppWorld/CppWorld"));
const CppSyntaxCore = lazy(() => import("./pages/CppSyntaxCore/CppSyntaxCore"));
const CppDataCircuits = lazy(() => import("./pages/CppDataCircuits/CppDataCircuits"));
const CppLogicGates = lazy(() => import("./pages/CppLogicGates/CppLogicGates"));
const CppFunctionEngine = lazy(() => import("./pages/CppFunctionEngine/CppFunctionEngine"));
const CppArrayMatrix = lazy(() => import("./pages/CppArrayMatrix/CppArrayMatrix"));
const CppMemoryVault = lazy(() => import("./pages/CppMemoryVault/CppMemoryVault"));
const CppObjectForge = lazy(() => import("./pages/CppObjectForge/CppObjectForge"));
const CppStlCommand = lazy(() => import("./pages/CppStlCommand/CppStlCommand"));
const CppFinalSystem = lazy(() => import("./pages/CppFinalSystem/CppFinalSystem"));

const HTMLFoundations = lazy(() => import("./pages/HTMLFoundations/HTMLFoundations"));
const CSSStyling = lazy(() => import("./pages/CSSStyling/CSSStyling"));
const JavaScriptCore = lazy(() => import("./pages/JavaScriptCore/JavaScriptCore"));
const ReactNexus = lazy(() => import("./pages/ReactNexus/ReactNexus"));
const ProjectShowcase = lazy(() => import("./pages/ProjectShowcase/ProjectShowcase"));

const Dashboard = lazy(() => import("./pages/Hub/Dashboard"));
const Courses = lazy(() => import("./pages/Hub/Courses"));
const Challenges = lazy(() => import("./pages/Hub/Challenges"));
const Achievements = lazy(() => import("./pages/Hub/Achievements"));
const WeeklyContest = lazy(() => import("./pages/Hub/WeeklyContest"));
const Settings = lazy(() => import("./pages/Hub/Settings"));
const PythonWorld = lazy(() => import("./pages/Hub/PythonWorld"));
const AlgorithmLab = lazy(() => import("./pages/Hub/AlgorithmLab"));
const OrganizationDashboard = lazy(() => import("./pages/Hub/OrganizationDashboard"));
const OrganizationCurriculum = lazy(() => import("./pages/Hub/OrganizationCurriculum"));
const OrganizationReports = lazy(() => import("./pages/Hub/OrganizationReports"));
const OrganizationGuide = lazy(() => import("./pages/Hub/OrganizationGuide"));
const OrganizationRequests = lazy(() => import("./pages/Hub/OrganizationRequests"));
const GamesHub = lazy(() => import("./pages/Games/GamesHub"));
const GamePage = lazy(() => import("./pages/Games/GamePage"));
const Help = lazy(() => import("./pages/Hub/Help"));
const NotFound = lazy(() => import("./pages/Hub/NotFound"));
const AdminStudio = lazy(() => import("./pages/Admin/AdminStudio"));
const AdminUsers = lazy(() => import("./pages/Admin/AdminUsers"));
const AdminArenaProblems = lazy(() => import("./pages/Admin/AdminArenaProblems"));

function subscribeSession(callback) {
  window.addEventListener("codeland:update", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("codeland:update", callback);
    window.removeEventListener("storage", callback);
  };
}

function getSessionSnapshot() {
  try {
    return localStorage.getItem("codeland_current_user") || "guest";
  } catch {
    return "guest";
  }
}

function App() {
  const location = useLocation();
  const session = useSyncExternalStore(subscribeSession, getSessionSnapshot);
  useStudyTimeTracker(location.pathname);

  useEffect(() => {
    recordLastLessonRoute(location.pathname);
  }, [location.pathname, session]);

  return (
    <>
      <RouteEffects />
      <RouteErrorBoundary key={`${location.pathname}:${session}`}>
        <Suspense
          fallback={
            <div className="route-status" role="status">
              <span className="route-spinner" />
              <p>Opening your next adventure…</p>
            </div>
          }
        >
          <Routes>
            {/* ================================================= */}
            {/* PUBLIC ROUTES */}
            {/* ================================================= */}
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/help" element={<Help />} />

            {/* ================================================= */}
            {/* SUPER ADMIN DEDICATED ROUTES */}
            {/* ================================================= */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["admin", "superadmin"]}>
                  <AdminStudio />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <ProtectedRoute allowedRoles={["admin", "superadmin"]}>
                  <AdminUsers />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/arena"
              element={
                <ProtectedRoute allowedRoles={["admin", "superadmin"]}>
                  <AdminArenaProblems />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/courses"
              element={
                <ProtectedRoute allowedRoles={["admin", "superadmin"]}>
                  <AdminStudio />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/courses/:courseId"
              element={
                <ProtectedRoute allowedRoles={["admin", "superadmin"]}>
                  <AdminStudio />
                </ProtectedRoute>
              }
            />

            {/* ================================================= */}
            {/* AUTHENTICATED ROUTES (STUDENT & ORGANIZATION) */}
            {/* ================================================= */}
            <Route
              path="/courses"
              element={
                <ProtectedRoute>
                  <Courses />
                </ProtectedRoute>
              }
            />
            <Route
              path="/challenges"
              element={
                <ProtectedRoute>
                  <Challenges key="arena" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/challenges/:challengeId"
              element={
                <ProtectedRoute>
                  <Challenges key={location.pathname} />
                </ProtectedRoute>
              }
            />

            {/* ================================================= */}
            {/* STUDENT ONLY ROUTES */}
            {/* ================================================= */}
            <Route
              path="/student/dashboard"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/achievements"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <Achievements />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/contest"
              element={
                <ProtectedRoute allowedRoles={["student", "admin", "superadmin"]}>
                  <WeeklyContest />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute allowedRoles={["student", "organization", "admin", "superadmin"]}>
                  <Settings />
                </ProtectedRoute>
              }
            />
            <Route path="/student/settings" element={<Navigate to="/settings" replace />} />
            <Route
              path="/student/games"
              element={
                <ProtectedRoute allowedRoles={["student", "admin", "superadmin"]}>
                  <GamesHub />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/games/:gameId"
              element={
                <ProtectedRoute allowedRoles={["student", "admin", "superadmin"]}>
                  <GamePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/profile"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <Settings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/python-world"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <PythonWorld key={location.search} />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/algorithm-lab/:sectorId"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <AlgorithmLab />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/algorithm-lab"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <AlgorithmLab />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/choose-path"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <ChoosePath />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/world"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <StudentWorld />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/html-foundations"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <HTMLFoundations />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/css-styling"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CSSStyling />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/javascript-core"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <JavaScriptCore />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/react-nexus"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <ReactNexus />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/project-showcase"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <ProjectShowcase />
                </ProtectedRoute>
              }
            />

            {/* C++ WORLD */}
            <Route
              path="/student/cpp-world"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppWorld />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/cpp-syntax-core"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppSyntaxCore />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/cpp-data-circuits"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppDataCircuits />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/cpp-logic-gates"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppLogicGates />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/cpp-function-engine"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppFunctionEngine />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/cpp-array-matrix"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppArrayMatrix />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/cpp-memory-vault"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppMemoryVault />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/cpp-object-forge"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppObjectForge />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/cpp-stl-command"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppStlCommand />
                </ProtectedRoute>
              }
            />
            <Route
              path="/student/level/cpp-final-system"
              element={
                <ProtectedRoute allowedRoles={["student"]}>
                  <CppFinalSystem />
                </ProtectedRoute>
              }
            />

            {/* ================================================= */}
            {/* ORGANIZATION ONLY ROUTES */}
            {/* ================================================= */}
            <Route
              path="/organization/dashboard"
              element={
                <ProtectedRoute allowedRoles={["organization"]}>
                  <OrganizationDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/organization/requests"
              element={
                <ProtectedRoute allowedRoles={["organization"]}>
                  <OrganizationRequests />
                </ProtectedRoute>
              }
            />
            <Route
              path="/organization/curriculum"
              element={
                <ProtectedRoute allowedRoles={["organization"]}>
                  <OrganizationCurriculum />
                </ProtectedRoute>
              }
            />
            <Route
              path="/organization/reports"
              element={
                <ProtectedRoute allowedRoles={["organization"]}>
                  <OrganizationReports />
                </ProtectedRoute>
              }
            />
            <Route
              path="/organization/guide"
              element={
                <ProtectedRoute allowedRoles={["organization"]}>
                  <OrganizationGuide />
                </ProtectedRoute>
              }
            />

            {/* ================================================= */}
            {/* 404 NOT FOUND */}
            {/* ================================================= */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </>
  );
}

export default App;
