import { useState } from "react";
import { buildVisualizationDocument } from "../../services/authoredLesson";

export default function CustomVisualization({ block, buttonClassName = "authored-lesson-button" }) {
  const [running, setRunning] = useState(false);
  const [revision, setRevision] = useState(0);
  const hasScript = Boolean(block.javascript?.trim());
  const height = Math.min(800, Math.max(180, Number(block.height) || 340));
  return (
    <div>
      {hasScript && (
        <button type="button" className={buttonClassName} onClick={() => { setRunning(true); setRevision((value) => value + 1); }}>
          {running ? "Restart interactive demo" : "Run interactive demo"}
        </button>
      )}
      <iframe
        key={revision}
        title={block.title || "Lesson visualization"}
        sandbox={running && hasScript ? "allow-scripts" : ""}
        srcDoc={buildVisualizationDocument(block, running && hasScript)}
        style={{ display: "block", width: "100%", height, border: "1px solid #334155", borderRadius: 12, marginTop: 10, background: "#111827" }}
        referrerPolicy="no-referrer"
      />
    </div>
  );
}
