import { useEffect, useMemo, useState } from "react";
import { getLevelContent } from "../services/learningContentService";
import { mergeAuthoredLessons } from "../services/authoredLesson";

// C++ and Algorithm labs intentionally keep their existing local lesson engines.
// Fetch only the new builder-authored lessons without changing those engines.
export default function useAuthoredLessons(levelId, base) {
  const [remote, setRemote] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getLevelContent(levelId).then((content) => {
      if (!cancelled) setRemote({ levelId, lessons: content.lessons || [] });
    }).catch(() => {
      if (!cancelled) setRemote(null);
    });
    return () => { cancelled = true; };
  }, [levelId]);
  return useMemo(() => {
    const lessons = mergeAuthoredLessons(base.lessons || [], remote?.levelId === levelId ? remote.lessons : []);
    return lessons === base.lessons ? base : { ...base, lessons };
  }, [base, levelId, remote]);
}
