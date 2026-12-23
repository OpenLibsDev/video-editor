# Changelog

## 1.1.0

- In video-editor 1.1.0 a job combines any edits in one pass and names its output: video, gif or audio.
- The app in the package: its interface (`src/video-editor_ui.js`, `import { init } from "@openlibsdev/video-editor/ui"`), its HTML template (`src/video-editor_tpl.html`), styles and texts in 29 languages, a demo page (`demo/index.html`) and types (`ui.d.ts`). `init({ template })` takes a template of your own. The app is built on [`@openlibsdev/app-kit`](https://github.com/OpenLibsDev/app-kit).
- Release notes: https://openlibs.dev/en/blog/video-editor-library-1-1-0/

## 1.0.1

- The caption now uses font-forge's default family for the page's language (Zakon Text or DejaVu Sans) instead of a fixed font; requires @openlibsdev/font-forge 1.0.1.

## 1.0.0

First release as a separate package (ES module) on npm and GitHub. The engine works on the browser's own codecs (WebCodecs) and Mediabunny; FFmpeg is not used, so no GPL code is involved.

Documentation: https://openlibs.dev/en/lib/video-editor/
