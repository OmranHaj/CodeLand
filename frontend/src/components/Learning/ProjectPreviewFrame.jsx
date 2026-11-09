import { useEffect, useRef, useState } from "react";
import { compileReact, loadReactRuntime } from "../../services/reactRunner";
import { newRunToken } from "../../services/javascriptRunner";
import {
  checkProjectCodeFinishes,
  PREVIEW_MESSAGE_SOURCE,
  projectPreviewDocument,
} from "../../services/projectPreview";

/*
  The student's project runs in a sandboxed iframe with no access to the site (no
  allow-same-origin), after a first render in the sandbox Worker that stops a loop that never
  ends. The iframe reports "success" or "error" back over postMessage.
*/
function ProjectPreviewFrame({
  code,
  css = "",
  runKey = 0,
  title = "Project preview",
  onStatusChange,
}) {
  const iframeRef = useRef(null);
  const onStatusChangeRef = useRef(onStatusChange);
  const [previewDocument, setPreviewDocument] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    let cancelled = false;
    const token = newRunToken();

    function report(status) {
      if (!cancelled) {
        onStatusChangeRef.current?.(status);
      }
    }

    function fail(message) {
      if (cancelled) {
        return;
      }

      setError(message);
      report({ state: "error", message });
    }

    function handleMessage(event) {
      const data = event.data;

      if (
        event.source !== iframeRef.current?.contentWindow ||
        data?.source !== PREVIEW_MESSAGE_SOURCE ||
        data.token !== token
      ) {
        return;
      }

      if (data.state === "error") {
        fail(String(data.message || "The preview could not be rendered."));
      } else {
        report({ state: "success", message: "Preview ready" });
      }
    }

    window.addEventListener("message", handleMessage);

    async function renderPreview() {
      setError("");
      setPreviewDocument("");
      report({ state: "running", message: "Compiling preview..." });

      try {
        const compiled = await compileReact(code || "");
        const stopped = await checkProjectCodeFinishes(compiled);

        if (stopped) {
          fail(stopped);
          return;
        }

        const runtime = await loadReactRuntime();

        if (!cancelled) {
          setPreviewDocument(projectPreviewDocument({ runtime, compiled, css, token }));
        }
      } catch (previewError) {
        fail(
          previewError instanceof Error
            ? `${previewError.name}: ${previewError.message}`
            : "The preview could not be rendered.",
        );
      }
    }

    renderPreview();

    return () => {
      cancelled = true;
      window.removeEventListener("message", handleMessage);
    };
  }, [code, css, runKey]);

  return (
    <div
      style={{
        position: "relative",
        minHeight: 390,
        height: "100%",
      }}
    >
      <iframe
        ref={iframeRef}
        title={title}
        sandbox="allow-scripts"
        srcDoc={previewDocument}
        style={{
          display: "block",
          width: "100%",
          minHeight: 390,
          height: "100%",
          border: 0,
          background: "#0b0d14",
        }}
      />

      {error && (
        <div
          style={{
            position: "absolute",
            inset: 14,
            overflow: "auto",
            padding: 16,

            border: "1px solid rgba(255, 109, 132, 0.28)",

            borderRadius: 12,

            color: "#ffd7de",

            background: "rgba(26, 8, 13, 0.96)",

            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",

            fontSize: 12,
            lineHeight: 1.55,
            whiteSpace: "pre-wrap",
          }}
        >
          {error}
        </div>
      )}
    </div>
  );
}

export default ProjectPreviewFrame;
