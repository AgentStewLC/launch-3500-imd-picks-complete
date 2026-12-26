/// <reference types="vite/client" />
// IMD PICKS redesign layer. Loaded last by main.tsx, after every existing stylesheet.
// Order: tokens, base, then every other partial of this folder (alphabetical). Partials are
// picked up by glob, never by name: a missing one is simply not loaded.
import "./tokens.css";
import "./base.css";

// Vite writes the imports of an eager glob above the imports of the file that calls it, so the
// two lines above alone would load after the partials. These two one-file globs come first in
// that hoisted block, in this order, and keep tokens and base ahead of everything else.
import.meta.glob("./tokens.css", { eager: true });
import.meta.glob("./base.css", { eager: true });

import.meta.glob("./*.css", { eager: true });
