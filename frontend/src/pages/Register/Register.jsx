import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import registerVisual from "../../assets/images/register-visual.png";
import organizationRegisterVisual from "../../assets/images/organization-register-visual.png";
import studentRegisterVisual from "../../assets/images/student-register-visual.png";

import {
  Bot,
  UserPlus,
  BookOpen,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
} from "lucide-react";

import { registerOrganization, registerStudent } from "../../services/authService";
import { getHomeRoute } from "../../services/learningHub";

import styles from "./Register.module.css";

function Register() {
  const navigate = useNavigate();

  const [accountType, setAccountType] = useState("");
  const [step, setStep] = useState("choose");

  /* ====================================================== */
  /* ORGANIZATION */
  /* ====================================================== */

  const [organizationForm, setOrganizationForm] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  const [organizationError, setOrganizationError] = useState("");
  const [organizationLoading, setOrganizationLoading] = useState(false);

  const [showOrganizationPassword, setShowOrganizationPassword] = useState(false);
  const [showOrganizationConfirmPassword, setShowOrganizationConfirmPassword] =
    useState(false);

  /* ====================================================== */
  /* STUDENT */
  /* ====================================================== */

  const [studentForm, setStudentForm] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  const [studentError, setStudentError] = useState("");
  const [studentLoading, setStudentLoading] = useState(false);

  const [showStudentPassword, setShowStudentPassword] = useState(false);
  const [showStudentConfirmPassword, setShowStudentConfirmPassword] =
    useState(false);

  /* ====================================================== */
  /* ACCOUNT TYPE */
  /* ====================================================== */

  const handleContinue = () => {
    if (!accountType) return;

    if (accountType === "organization") {
      setStep("organization");
    }

    if (accountType === "student") {
      setStep("student");
    }
  };

  /* ====================================================== */
  /* ORGANIZATION FORM CHANGE */
  /* ====================================================== */

  const handleOrganizationChange = (e) => {
    const { name, value } = e.target;

    setOrganizationForm((prev) => ({
      ...prev,
      [name]: value,
    }));

    setOrganizationError("");
  };

  /* ====================================================== */
  /* CREATE ORGANIZATION */
  /* ====================================================== */

  const handleOrganizationSubmit = async (e) => {
    e.preventDefault();

    setOrganizationError("");

    if (
      !organizationForm.fullName.trim() ||
      !organizationForm.email.trim() ||
      !organizationForm.password ||
      !organizationForm.confirmPassword
    ) {
      setOrganizationError("Please complete all fields.");
      return;
    }

    if (organizationForm.password.length < 8) {
      setOrganizationError("Password must be at least 8 characters.");
      return;
    }

    if (organizationForm.password !== organizationForm.confirmPassword) {
      setOrganizationError("Passwords do not match.");
      return;
    }

    setOrganizationLoading(true);

    const normalizedEmail = organizationForm.email.trim().toLowerCase();

    try {
      await registerOrganization({
        fullName: organizationForm.fullName.trim(),
        email: normalizedEmail,
        password: organizationForm.password,
      });

      navigate("/login", {
        replace: true,
        state: {
          registered: true,
          accountType: "organization",
          email: normalizedEmail,
          message: "Organization account created successfully. Please log in.",
        },
      });
    } catch (error) {
      setOrganizationError(error.message || "Unable to create your account.");
    } finally {
      setOrganizationLoading(false);
    }
  };

  /* ====================================================== */
  /* STUDENT FORM CHANGE */
  /* ====================================================== */

  const handleStudentChange = (e) => {
    const { name, value } = e.target;

    setStudentForm((prev) => ({
      ...prev,
      [name]: value,
    }));

    setStudentError("");
  };

  /* ====================================================== */
  /* CREATE STUDENT */
  /* ====================================================== */

  const handleStudentSubmit = async (e) => {
    e.preventDefault();

    setStudentError("");

    if (
      !studentForm.fullName.trim() ||
      !studentForm.email.trim() ||
      !studentForm.password ||
      !studentForm.confirmPassword
    ) {
      setStudentError("Please complete all fields.");
      return;
    }

    if (studentForm.password.length < 8) {
      setStudentError("Password must be at least 8 characters.");
      return;
    }

    if (studentForm.password !== studentForm.confirmPassword) {
      setStudentError("Passwords do not match.");
      return;
    }

    setStudentLoading(true);

    const normalizedEmail = studentForm.email.trim().toLowerCase();

    try {
      await registerStudent({
        fullName: studentForm.fullName.trim(),
        email: normalizedEmail,
        password: studentForm.password,
      });

      navigate("/login", {
        replace: true,
        state: {
          registered: true,
          accountType: "student",
          email: normalizedEmail,
          message: "Student account created successfully. Please log in.",
        },
      });
    } catch (error) {
      setStudentError(error.message || "Unable to create your account.");
    } finally {
      setStudentLoading(false);
    }
  };

  /* ====================================================== */
  /* VISUAL IMAGE */
  /* ====================================================== */

  const getVisualImage = () => {
    if (step === "organization") {
      return organizationRegisterVisual;
    }

    if (step === "student") {
      return studentRegisterVisual;
    }

    return registerVisual;
  };

  const getVisualAlt = () => {
    if (step === "organization") {
      return "Organization supporting students learning coding";
    }

    if (step === "student") {
      return "Student studying and learning with CodeLand";
    }

    return "Student learning coding with CodeLand";
  };

  return (
    <main className={styles.page}>
      <div className={styles.glowOne} />
      <div className={styles.glowTwo} />

      <div className={styles.registerCard}>
        {/* ================================================= */}
        {/* LEFT VISUAL */}
        {/* ================================================= */}

        <div className={styles.visualSide}>
          <img src={getVisualImage()} alt={getVisualAlt()} />

          <div className={styles.imageOverlay} />

          <div className={styles.visualText}>
            {/* ORGANIZATION */}

            {step === "organization" && (
              <>
                <h2 className={styles.visualTitle}>
                  Guide Their
                  <br />
                  Learning
                  <br />
                  <span>Journey.</span>
                </h2>

                <p className={styles.visualDescription}>
                  Support their curiosity, track their progress,
                  <br />
                  and grow together.
                </p>
              </>
            )}

            {/* STUDENT */}

            {step === "student" && (
              <>
                <h2 className={styles.visualTitle}>
                  Learn Today
                  <br />
                  Build
                  <br />
                  <span>Tomorrow.</span>
                </h2>

                <p className={styles.visualDescription}>
                  A brighter future starts
                  <br />
                  with the right tools.
                </p>
              </>
            )}

            {/* DEFAULT */}

            {step === "choose" && (
              <>
                <h2 className={styles.visualTitle}>
                  A Brighter
                  <br />
                  Future Through
                  <br />
                  <span>Coding</span>
                </h2>

                <p className={styles.visualDescription}>
                  Helping kids learn, create, and grow
                  <br />
                  with technology.
                </p>
              </>
            )}
          </div>
        </div>

        {/* ================================================= */}
        {/* RIGHT SIDE */}
        {/* ================================================= */}

        <div className={styles.formSide}>
          {/* TOP BAR */}

          <div className={styles.topBar}>
            <Link to="/" className={styles.backButton}>
              <ArrowLeft size={16} />
              Back to Home
            </Link>

            <Link to={getHomeRoute()} className={styles.logo}>
              <div className={styles.logoIcon}>
                <Bot size={21} />
              </div>

              <span className={styles.logoText}>
                Code<span>Land</span>
              </span>
            </Link>
          </div>

          {/* ================================================= */}
          {/* CHOOSE ACCOUNT */}
          {/* ================================================= */}

          {step === "choose" && (
            <div className={styles.stepContent}>
              <div className={styles.heading}>
                <span className={styles.badge}>Join CodeLand</span>

                <h1>
                  Create Your
                  <span> Account.</span>
                </h1>

                <p>Choose the type of account you want to create.</p>
              </div>

              <div className={styles.accountTypes}>
                {/* ORGANIZATION */}

                <button
                  type="button"
                  className={`${styles.accountCard} ${
                    accountType === "organization" ? styles.selected : ""
                  }`}
                  onClick={() => setAccountType("organization")}
                >
                  {accountType === "organization" && (
                    <div className={styles.check}>
                      <Check size={14} />
                    </div>
                  )}

                  <div className={styles.accountIcon}>
                    <UserPlus size={24} />
                  </div>

                  <h2>Organization Account</h2>

                  <p>
                    For schools, universities, and teachers who want to follow
                    their students' learning.
                  </p>

                  <span className={styles.accountLabel}>I'm an Organization</span>
                </button>

                {/* STUDENT */}

                <button
                  type="button"
                  className={`${styles.accountCard} ${
                    accountType === "student" ? styles.selected : ""
                  }`}
                  onClick={() => setAccountType("student")}
                >
                  {accountType === "student" && (
                    <div className={styles.check}>
                      <Check size={14} />
                    </div>
                  )}

                  <div className={styles.accountIcon}>
                    <BookOpen size={24} />
                  </div>

                  <h2>Student Account</h2>

                  <p>Create your own account and start learning right away.</p>

                  <span className={styles.accountLabel}>I'm a Student</span>
                </button>
              </div>

              <button
                type="button"
                className={styles.continueButton}
                disabled={!accountType}
                onClick={handleContinue}
              >
                Continue
                <ArrowRight size={17} />
              </button>

              <p className={styles.loginText}>
                Already have an account?
                <Link to="/login">Log In</Link>
              </p>
            </div>
          )}

          {/* ================================================= */}
          {/* ORGANIZATION REGISTER */}
          {/* ================================================= */}

          {step === "organization" && (
            <div className={styles.stepContent}>
              <button
                type="button"
                className={styles.changeTypeButton}
                disabled={organizationLoading}
                onClick={() => {
                  setStep("choose");
                  setOrganizationError("");
                }}
              >
                <ArrowLeft size={15} />
                Change account type
              </button>

              <div className={styles.organizationHeading}>
                <span className={styles.badge}>Organization Account</span>

                <h1>Create Organization Account</h1>

                <p>
                  Create your account first. Your students will send a join
                  request using your organization code.
                </p>
              </div>

              <form
                className={styles.registerForm}
                onSubmit={handleOrganizationSubmit}
              >
                {/* FULL NAME */}

                <div className={styles.field}>
                  <label htmlFor="fullName">Organization Name</label>

                  <input
                    id="fullName"
                    name="fullName"
                    type="text"
                    placeholder="School, university, or teacher name"
                    autoComplete="organization"
                    value={organizationForm.fullName}
                    onChange={handleOrganizationChange}
                    disabled={organizationLoading}
                    required
                  />
                </div>

                {/* EMAIL */}

                <div className={styles.field}>
                  <label htmlFor="email">Email</label>

                  <input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    value={organizationForm.email}
                    onChange={handleOrganizationChange}
                    disabled={organizationLoading}
                    required
                  />
                </div>

                {/* PASSWORDS */}

                <div className={styles.passwordRow}>
                  {/* PASSWORD */}

                  <div className={styles.field}>
                    <label htmlFor="password">Password</label>

                    <div className={styles.passwordInputWrapper}>
                      <input
                        id="password"
                        name="password"
                        type={showOrganizationPassword ? "text" : "password"}
                        placeholder="Password"
                        autoComplete="new-password"
                        value={organizationForm.password}
                        onChange={handleOrganizationChange}
                        minLength={8}
                        disabled={organizationLoading}
                        required
                      />

                      <button
                        type="button"
                        className={styles.passwordToggle}
                        disabled={organizationLoading}
                        onClick={() => setShowOrganizationPassword((prev) => !prev)}
                        aria-label={
                          showOrganizationPassword ? "Hide password" : "Show password"
                        }
                      >
                        {showOrganizationPassword ? (
                          <EyeOff size={17} />
                        ) : (
                          <Eye size={17} />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* CONFIRM PASSWORD */}

                  <div className={styles.field}>
                    <label htmlFor="confirmPassword">Confirm Password</label>

                    <div className={styles.passwordInputWrapper}>
                      <input
                        id="confirmPassword"
                        name="confirmPassword"
                        type={showOrganizationConfirmPassword ? "text" : "password"}
                        placeholder="Repeat password"
                        autoComplete="new-password"
                        value={organizationForm.confirmPassword}
                        onChange={handleOrganizationChange}
                        minLength={8}
                        disabled={organizationLoading}
                        required
                      />

                      <button
                        type="button"
                        className={styles.passwordToggle}
                        disabled={organizationLoading}
                        onClick={() =>
                          setShowOrganizationConfirmPassword((prev) => !prev)
                        }
                        aria-label={
                          showOrganizationConfirmPassword
                            ? "Hide password"
                            : "Show password"
                        }
                      >
                        {showOrganizationConfirmPassword ? (
                          <EyeOff size={17} />
                        ) : (
                          <Eye size={17} />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* ERROR */}

                {organizationError && (
                  <div className={styles.errorMessage} role="alert">
                    {organizationError}
                  </div>
                )}

                {/* SUBMIT */}

                <button
                  type="submit"
                  className={styles.createButton}
                  disabled={organizationLoading}
                >
                  {organizationLoading ? (
                    "Creating account..."
                  ) : (
                    <>
                      Create Organization Account
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </form>

              <p className={styles.loginText}>
                Already have an account?
                <Link to="/login">Log In</Link>
              </p>
            </div>
          )}

          {/* ================================================= */}
          {/* STUDENT REGISTER */}
          {/* ================================================= */}

          {step === "student" && (
            <div className={styles.stepContent}>
              <button
                type="button"
                className={styles.changeTypeButton}
                disabled={studentLoading}
                onClick={() => {
                  setStep("choose");
                  setStudentError("");
                }}
              >
                <ArrowLeft size={15} />
                Change account type
              </button>

              <div className={styles.organizationHeading}>
                <span className={styles.badge}>Student Account</span>

                <h1>Create Student Account</h1>

                <p>
                  Create your personal CodeLand account. You can join your
                  school or teacher later from Settings using their code.
                </p>
              </div>

              {/* STUDENT FORM */}

              <form
                className={styles.registerForm}
                onSubmit={handleStudentSubmit}
              >
                {/* FULL NAME */}

                <div className={styles.field}>
                  <label htmlFor="studentFullName">Full Name</label>

                  <input
                    id="studentFullName"
                    name="fullName"
                    type="text"
                    placeholder="Student full name"
                    autoComplete="name"
                    value={studentForm.fullName}
                    onChange={handleStudentChange}
                    disabled={studentLoading}
                    required
                  />
                </div>

                {/* EMAIL */}

                <div className={styles.field}>
                  <label htmlFor="studentEmail">Email</label>

                  <input
                    id="studentEmail"
                    name="email"
                    type="email"
                    placeholder="student@example.com"
                    autoComplete="email"
                    value={studentForm.email}
                    onChange={handleStudentChange}
                    disabled={studentLoading}
                    required
                  />
                </div>

                {/* PASSWORDS */}

                <div className={styles.passwordRow}>
                  {/* PASSWORD */}

                  <div className={styles.field}>
                    <label htmlFor="studentPassword">Password</label>

                    <div className={styles.passwordInputWrapper}>
                      <input
                        id="studentPassword"
                        name="password"
                        type={showStudentPassword ? "text" : "password"}
                        placeholder="Password"
                        autoComplete="new-password"
                        value={studentForm.password}
                        onChange={handleStudentChange}
                        minLength={8}
                        disabled={studentLoading}
                        required
                      />

                      <button
                        type="button"
                        className={styles.passwordToggle}
                        disabled={studentLoading}
                        onClick={() => setShowStudentPassword((prev) => !prev)}
                        aria-label={
                          showStudentPassword
                            ? "Hide password"
                            : "Show password"
                        }
                      >
                        {showStudentPassword ? (
                          <EyeOff size={17} />
                        ) : (
                          <Eye size={17} />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* CONFIRM PASSWORD */}

                  <div className={styles.field}>
                    <label htmlFor="studentConfirmPassword">
                      Confirm Password
                    </label>

                    <div className={styles.passwordInputWrapper}>
                      <input
                        id="studentConfirmPassword"
                        name="confirmPassword"
                        type={showStudentConfirmPassword ? "text" : "password"}
                        placeholder="Repeat password"
                        autoComplete="new-password"
                        value={studentForm.confirmPassword}
                        onChange={handleStudentChange}
                        minLength={8}
                        disabled={studentLoading}
                        required
                      />

                      <button
                        type="button"
                        className={styles.passwordToggle}
                        disabled={studentLoading}
                        onClick={() =>
                          setShowStudentConfirmPassword((prev) => !prev)
                        }
                        aria-label={
                          showStudentConfirmPassword
                            ? "Hide password"
                            : "Show password"
                        }
                      >
                        {showStudentConfirmPassword ? (
                          <EyeOff size={17} />
                        ) : (
                          <Eye size={17} />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* ERROR */}

                {studentError && (
                  <div className={styles.errorMessage} role="alert">
                    {studentError}
                  </div>
                )}

                {/* SUBMIT */}

                <button
                  type="submit"
                  className={styles.createButton}
                  disabled={studentLoading}
                >
                  {studentLoading ? (
                    "Creating account..."
                  ) : (
                    <>
                      Create Student Account
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </form>

              <p className={styles.loginText}>
                Already have an account?
                <Link to="/login">Log In</Link>
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

export default Register;
