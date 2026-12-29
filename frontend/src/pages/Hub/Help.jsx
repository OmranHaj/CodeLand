import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  Code2,
  Compass,
  Copy,
  Mail,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import HubLayout from "../../components/Hub/HubLayout";
import styles from "./Help.module.css";

const SUPPORT_EMAIL = "ba32397@gmail.com";

const CATEGORIES = ["All", "Getting Started", "Progress & XP", "Accounts", "Technical"];

const QUESTIONS = [
  {
    id: "start",
    category: "Getting Started",
    question: "Where should I start?",
    answer:
      "Start with Web Creator if you want to build websites, C++ Developer if you enjoy logic and systems, or Algorithm & Data Structures for visual problem solving. Choose a path, open the first world, and follow the lessons in order.",
  },
  {
    id: "progress",
    category: "Progress & XP",
    question: "How does progress work?",
    answer:
      "Lessons and challenges save progress in this browser. Complete each world's required work to unlock the next one. Your overview and achievements use those saved results. Clearing your browser data or using another device will not carry over this local progress.",
  },
  {
    id: "install",
    category: "Technical",
    question: "Do I need to install anything?",
    answer:
      "You can read lessons, explore worlds and solve the practice arena challenges right in your browser. All interactive 3D visualizations run seamlessly in modern web browsers.",
  },
  {
    id: "org-connect",
    category: "Accounts",
    question: "How do organization and student accounts connect?",
    answer:
      "Students create their own account without any code. An organization (school, university, or teacher) shares its organization code; the student enters it in Settings to send a join request, and the student is linked once the organization accepts it from Join Requests.",
  },
  {
    id: "locked-world",
    category: "Progress & XP",
    question: "Why is a world locked?",
    answer:
      "Worlds build on one another. Finish the previous world's lessons and challenges to unlock the next. You can always return to completed lessons to practice.",
  },
  {
    id: "explore-first",
    category: "Getting Started",
    question: "Can I explore before creating an account?",
    answer:
      "Yes. Use the student preview from the login page or the learning workspace. Preview progress stays in a separate demo profile on this browser and is not transferred into a registered account.",
  },
  {
    id: "points-xp",
    category: "Progress & XP",
    question: "How are points and achievements awarded?",
    answer:
      "Complete lesson activities to earn their listed XP. Each practice arena challenge earns 25 XP once, and each curriculum lesson earns listed XP once. Repeating the same activity is great practice, but doesn't add duplicate points.",
  },
];

const QUICK_LINKS = [
  {
    to: "/courses",
    icon: Compass,
    title: "Explore Tracks",
    desc: "Web, C++, and Algorithms",
    tone: styles.quickViolet,
  },
  {
    to: "/challenges",
    icon: Code2,
    title: "Practice Arena",
    desc: "Solve puzzles & earn XP",
    tone: styles.quickCyan,
  },
  {
    to: "/settings",
    icon: Settings,
    title: "Account Settings",
    desc: "Profile, goals & org code",
    tone: styles.quickEmerald,
  },
];

export default function Help() {
  const recovery = useLocation().pathname === "/forgot-password";
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [openIds, setOpenIds] = useState(() => [QUESTIONS[0].id]);
  const [copied, setCopied] = useState(false);

  const filteredQuestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return QUESTIONS.filter((item) => {
      const matchesCategory = category === "All" || item.category === category;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  const toggleItem = (id) => {
    setOpenIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <HubLayout title={recovery ? "Account help" : "Help & support"}>
      <div className={styles.page}>
        {/* HERO */}
        <section className={styles.hero}>
          <span className={styles.heroOrbA} aria-hidden="true" />
          <span className={styles.heroOrbB} aria-hidden="true" />

          <div className={styles.heroContent}>
            <span className={styles.eyebrow}>
              <CircleHelp size={13} />
              A little guidance goes a long way
            </span>

            <h1 className={styles.heroTitle}>
              {recovery ? (
                <>
                  Let&apos;s get you{" "}
                  <span className={styles.heroAccent}>back on track.</span>
                </>
              ) : (
                <>
                  Questions are where{" "}
                  <span className={styles.heroAccent}>learning starts.</span>
                </>
              )}
            </h1>

            <p className={styles.heroSubtitle}>
              {recovery
                ? "Help with accessing your CodeLand account."
                : "Everything you need for a confident start to your adventure."}
            </p>

            <div className={styles.searchBar}>
              <Search size={17} className={styles.searchIcon} />
              <input
                type="text"
                className={styles.searchInput}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search help topics (XP, worlds, account, browser...)"
                aria-label="Search help topics"
              />
              {query && (
                <button
                  type="button"
                  className={styles.clearBtn}
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
              <span className={styles.searchCount}>
                {filteredQuestions.length} found
              </span>
            </div>
          </div>

          <div className={styles.heroVisual} aria-hidden="true">
            <div className={styles.orbIconWrap}>
              <span className={styles.orbRing} />
              <Sparkles size={30} />
            </div>
            <div className={styles.heroStats}>
              <div className={styles.statChip}>
                <strong>{QUESTIONS.length}</strong>
                <span>Guides</span>
              </div>
              <div className={styles.statChip}>
                <strong>3</strong>
                <span>Tracks</span>
              </div>
              <div className={styles.statChip}>
                <strong>24/7</strong>
                <span>Docs</span>
              </div>
            </div>
          </div>
        </section>

        {/* ACCOUNT RECOVERY (only on /forgot-password) */}
        {recovery && (
          <section className={styles.recoveryCard}>
            <div className={styles.recoveryMain}>
              <div className={styles.recoveryIcon}>
                <ShieldCheck size={24} />
              </div>
              <div>
                <h2>Account recovery</h2>
                <p>
                  Password recovery email isn&apos;t connected yet. Contact CodeLand
                  support for help with your account. Never include your password in a
                  support message.
                </p>
              </div>
            </div>
            <div className={styles.recoveryActions}>
              <a
                className="hub-btn primary"
                href={`mailto:${SUPPORT_EMAIL}?subject=CodeLand%20account%20help`}
              >
                <Mail size={15} />
                Contact support
              </a>
              <Link className="hub-btn ghost" to="/login">
                Back to log in
              </Link>
            </div>
          </section>
        )}

        {/* QUICK NAVIGATION */}
        {!recovery && (
          <section className={styles.quickGrid} aria-label="Quick help links">
            {QUICK_LINKS.map(({ to, icon: Icon, title, desc, tone }) => (
              <Link key={to} to={to} className={`${styles.quickCard} ${tone}`}>
                <span className={styles.quickIcon}>
                  <Icon size={21} />
                </span>
                <span className={styles.quickCopy}>
                  <strong>{title}</strong>
                  <span>{desc}</span>
                </span>
                <ArrowRight size={17} className={styles.quickArrow} />
              </Link>
            ))}
          </section>
        )}

        {/* FAQ ACCORDION */}
        <section className={styles.faqPanel}>
          <div className={styles.faqHeader}>
            <div>
              <span className={styles.sectionKicker}>Knowledge Base</span>
              <h2>Good to know</h2>
            </div>

            <div className={styles.filterRow} role="tablist" aria-label="Filter questions">
              {CATEGORIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={category === item}
                  className={`${styles.filterChip} ${
                    category === item ? styles.filterChipActive : ""
                  }`}
                  onClick={() => setCategory(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          {filteredQuestions.length === 0 ? (
            <div className={styles.emptyState}>
              <CircleHelp size={26} />
              <strong>No matching help topics</strong>
              <span>Try a different keyword or switch back to all categories.</span>
              <button
                type="button"
                className="hub-btn ghost"
                onClick={() => {
                  setQuery("");
                  setCategory("All");
                }}
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className={styles.faqList}>
              {filteredQuestions.map((item, index) => {
                const isOpen = openIds.includes(item.id) || Boolean(query.trim());
                return (
                  <article
                    key={item.id}
                    className={`${styles.faqItem} ${isOpen ? styles.faqItemOpen : ""}`}
                  >
                    <button
                      type="button"
                      className={styles.faqTrigger}
                      aria-expanded={isOpen}
                      onClick={() => toggleItem(item.id)}
                    >
                      <span className={styles.faqNumber}>
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className={styles.faqTitleWrap}>
                        <span className={styles.faqCategory}>{item.category}</span>
                        <span className={styles.faqQuestion}>{item.question}</span>
                      </span>
                      <ChevronDown size={19} className={styles.faqChevron} />
                    </button>
                    <div className={styles.faqAnswerWrap}>
                      <div className={styles.faqAnswerInner}>
                        <p className={styles.faqAnswer}>{item.answer}</p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* BOTTOM SUPPORT CALLOUT */}
        <section className={styles.callout}>
          <div className={styles.calloutIcon}>
            <Mail size={24} />
          </div>

          <div className={styles.calloutCopy}>
            <h3>Still need a hand?</h3>
            <p>Tell us what you were trying to do and where you got stuck.</p>
            <span className={styles.emailPill}>{SUPPORT_EMAIL}</span>
          </div>

          <div className={styles.calloutActions}>
            <button
              type="button"
              className={`${styles.copyBtn} ${copied ? styles.copyBtnDone : ""}`}
              onClick={handleCopyEmail}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? "Copied!" : "Copy email"}
            </button>

            <a
              className="hub-btn primary"
              href={`mailto:${SUPPORT_EMAIL}?subject=CodeLand%20support`}
            >
              Contact support
              <ArrowRight size={15} />
            </a>
          </div>
        </section>
      </div>
    </HubLayout>
  );
}
