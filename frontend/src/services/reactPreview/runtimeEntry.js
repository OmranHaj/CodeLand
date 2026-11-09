// The React that runs a student's component inside the sandboxed preview iframe. Bundled into
// public/react-preview-runtime.js by scripts/build-react-preview.mjs (the iframe cannot load the
// site's own modules, so it gets its own copy as a plain script).
import * as React from "react";
import { createRoot } from "react-dom/client";

window.React = React;
window.ReactDOMClient = { createRoot };
