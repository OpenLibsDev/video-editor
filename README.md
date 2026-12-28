# Video editor

[![npm](https://img.shields.io/npm/v/@openlibsdev/video-editor?label=npm&color=0d6efd)](https://www.npmjs.com/package/@openlibsdev/video-editor) [![CI](https://github.com/OpenLibsDev/video-editor/actions/workflows/ci.yml/badge.svg)](https://github.com/OpenLibsDev/video-editor/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-198754)](https://github.com/OpenLibsDev/video-editor/blob/main/LICENSE) [![Texts in 29 languages](https://img.shields.io/badge/texts-29_languages-6f42c1)](https://openlibs.dev/en/lib/video-editor/)

**Video editing in the browser on WebCodecs: trim, convert to MP4, WebM or MKV, make a GIF, extract the sound, change speed, size, rotation, apply filters and add captions. The file never leaves the computer and no codec is downloaded.**

[Live app](https://openlibs.dev/en/app/video-editor/) · [Documentation](https://openlibs.dev/en/lib/video-editor/) · [Demo page](demo/index.html) · [npm](https://www.npmjs.com/package/@openlibsdev/video-editor) · [All OpenLibs libraries](https://openlibs.dev/en/lib/)

<a href="https://openlibs.dev/en/app/video-editor/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/OpenLibsDev/video-editor/main/.github/screenshots/dark.png">
    <img src="https://raw.githubusercontent.com/OpenLibsDev/video-editor/main/.github/screenshots/light.png" alt="Video editor: the app" width="880">
  </picture>
</a>

`@openlibsdev/video-editor` is the code of the free [Video editor](https://openlibs.dev/en/app/video-editor/) app on OpenLibs, in two parts:

- **the library** — `import VideoEditor from "@openlibsdev/video-editor"`: an ES module with no interface and no texts, for your own UI;
- **the app** — `import { init } from "@openlibsdev/video-editor/ui"`: the same app as on openlibs.dev, with its HTML template, styles, texts in 29 languages and a light and a dark theme, built on [App-Kit](https://github.com/OpenLibsDev/app-kit).

It runs in the browser: files are processed on the device and are not uploaded anywhere. Free, no sign-up.

**Documentation in 29 languages:** [العربية](https://openlibs.dev/ar/lib/video-editor/) · [བོད་ཡིག](https://openlibs.dev/bo/lib/video-editor/) · [Català](https://openlibs.dev/ca/lib/video-editor/) · [Čeština](https://openlibs.dev/cs/lib/video-editor/) · [Deutsch](https://openlibs.dev/de/lib/video-editor/) · [English](https://openlibs.dev/en/lib/video-editor/) · [Español](https://openlibs.dev/es/lib/video-editor/) · [Euskara](https://openlibs.dev/eu/lib/video-editor/) · [فارسی](https://openlibs.dev/fa/lib/video-editor/) · [Français](https://openlibs.dev/fr/lib/video-editor/) · [עברית](https://openlibs.dev/he/lib/video-editor/) · [हिन्दी](https://openlibs.dev/hi/lib/video-editor/) · [Hrvatski](https://openlibs.dev/hr/lib/video-editor/) · [Magyar](https://openlibs.dev/hu/lib/video-editor/) · [Bahasa Indonesia](https://openlibs.dev/id/lib/video-editor/) · [Íslenska](https://openlibs.dev/is/lib/video-editor/) · [Italiano](https://openlibs.dev/it/lib/video-editor/) · [日本語](https://openlibs.dev/ja/lib/video-editor/) · [한국어](https://openlibs.dev/ko/lib/video-editor/) · [Polski](https://openlibs.dev/pl/lib/video-editor/) · [Português](https://openlibs.dev/pt/lib/video-editor/) · [Português (Brasil)](https://openlibs.dev/pt-BR/lib/video-editor/) · [Română](https://openlibs.dev/ro/lib/video-editor/) · [Русский](https://openlibs.dev/ru/lib/video-editor/) · [Shqip](https://openlibs.dev/sq/lib/video-editor/) · [Türkçe](https://openlibs.dev/tr/lib/video-editor/) · [Українська](https://openlibs.dev/uk/lib/video-editor/) · [简体中文](https://openlibs.dev/zh-Hans/lib/video-editor/) · [繁體中文](https://openlibs.dev/zh-Hant/lib/video-editor/)

## Install

```sh
npm install @openlibsdev/video-editor
```

The app also needs `@openlibsdev/app-kit` and `bootstrap`:

```sh
npm install @openlibsdev/app-kit bootstrap
```

Or install nothing: the import maps below load everything from jsDelivr.

## The library

```js
import VideoEditor from "@openlibsdev/video-editor";

const file = document.querySelector("input[type=file]").files[0];
const engine = VideoEditor.createEngine();
const info = await engine.probe(file);      // { duration, width, height, hasAudio, ... }
// a caption and sepia together, saved as an animated GIF
const job = VideoEditor.normalize({
  in: 1, out: 3, output: "gif",
  edits: { text: true, filter: true }, text: "Hello", filter: "sepia"
}, info.duration);
const result = await engine.run(file, job, {
  hasAudio: info.hasAudio,
  onProgress: p => console.log(Math.round(p * 100) + "%")
});
console.log(result.name, result.blob.size);   // a new file, e.g. clip_filter-text.gif
```

Without a build step:

```html
<script type="module">
  import VideoEditor from "https://cdn.jsdelivr.net/npm/@openlibsdev/video-editor@1.1.0/+esm";
</script>
```

### Files loaded at run time

Some files are loaded only when they are needed (`@imagemagick/magick-wasm`, `@imagemagick/magick-wasm/magick.wasm`, `dejavu-fonts/`, `google-fonts/`, `imagetracerjs`, `jspdf`). The library finds them through the page's import map, so add these entries (or point them at your own copies):

```html
<script type="importmap">
{
  "imports": {
    "@imagemagick/magick-wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/index.js",
    "@imagemagick/magick-wasm/magick.wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/magick.wasm",
    "dejavu-fonts/": "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/",
    "google-fonts/": "https://fonts.googleapis.com/",
    "imagetracerjs": "https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/+esm",
    "jspdf": "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/+esm"
  }
}
</script>
```

### API

- `VideoEditor.APP` — Name, version and release date of the library: {name, version, created}.
- `VideoEditor.AUDIO_CODECS` — Audio codecs tried in order of preference for each container.
- `VideoEditor.AUDIO_FORMATS` — Output sound formats.
- `VideoEditor.DEFAULTS` — Default values of every job field.
- `VideoEditor.EDITS` — The edits a job can combine: resize, rotate, filter, text, watermark, speed, mute, soundtrack.
- `VideoEditor.FILTERS` — Picture filters: grayscale, sepia, brighter, contrast, invert, blur, sharpen, vignette.
- `VideoEditor.FORMATS` — Output video containers.
- `VideoEditor.GIF_FPS` — Frame rates offered for a GIF.
- `VideoEditor.GIF_WIDTHS` — Widths offered for a GIF, in pixels.
- `VideoEditor.HEIGHTS` — Frame heights offered for resizing, in pixels (the video is never enlarged).
- `VideoEditor.MIME` — MIME type of each output extension.
- `VideoEditor.OPS` — The operations: trim, convert, gif, audio, speed, resize, rotate, filter, text. A job of version 1.0 with one op still works.
- `VideoEditor.OUTPUTS` — What the result is saved as: video, gif, audio.
- `VideoEditor.OUTPUT_EDITS` — Which edits each output takes.
- `VideoEditor.ROTATIONS` — Rotations and flips: cw, ccw, 180, hflip, vflip.
- `VideoEditor.TEXT_POSITIONS` — Positions of a caption: top, center, bottom.
- `VideoEditor.VIDEO_CODECS` — Video codecs tried in order of preference for each container.
- `VideoEditor.WATERMARK_POSITIONS` — Positions of a watermark: topLeft, topRight, bottomLeft, bottomRight, center.
- `VideoEditor.activeEdits(job)` — The edits of a job that apply to its output.
- `VideoEditor.applyFilter(img, name)` — Applies a filter to an ImageData frame.
- `VideoEditor.baseName(name)` — File name without its extension, with characters not allowed in file names replaced.
- `VideoEditor.buildJob(job, info)` — Turns a job into a plan: what is decoded, changed and encoded, and the name and type of the result.
- `VideoEditor.captionFamilies()` — Font families available for captions.
- `VideoEditor.captionTextFontData` — Data for the caption's text and font block (font-forge's, limited to fonts usable for captions).
- `VideoEditor.createEngine()` — Creates the processing engine; see its methods below.
- `VideoEditor.extOf(name)` — Extension of a file name in lower case ("mp4" when there is none).
- `VideoEditor.findNamedColor(text, lang)` — Finds a named color by its name in the given language ("dark blue" → #00008b).
- `VideoEditor.fontFor(family, bold, italic)` — Browser font name of a family and style, loading it first.
- `VideoEditor.listNamedColors(lang)` — Lists the named colors with their names in the given language.
- `VideoEditor.mixAudio(tracks, seconds, sampleRate)` — Mixes sound tracks ({channels, sampleRate, gain, fadeOut}) into one of the given length; used for the soundtrack.
- `VideoEditor.namedColorTexts(lang)` — Labels of the color field in the given language (the texts of the color picker), English for a missing language.
- `VideoEditor.normalize(job, duration)` — Checks a job and fills in defaults: {in, out, edits, output, format, speed, …}; the times are clamped to the video length.
- `VideoEditor.parseTimecode(text)` — "1:02.5" or "62.5" → seconds.
- `VideoEditor.sizeText(bytes, units)` — File size as text ("12.4 MB").
- `VideoEditor.stretchAudio(channels, sampleRate, speed)` — Changes the speed of sound without changing its pitch (WSOLA).
- `VideoEditor.textFontData` — Data for a text and font block: the font list, loading a font style, adding a font file, the block's labels in a language and the default values.
- `VideoEditor.timecode(sec)` — Seconds → "h:mm:ss.s".
- `VideoEditor.watermarkRect(w, h, wm, iw, ih)` — Where a watermark goes on a frame: {x, y, w, h} (size in % of the frame width).

`VideoEditor.createEngine()` returns an object (`engine`):

- `engine.load()` — Prepares the engine in advance (otherwise the first call does it).
- `engine.loaded` — Whether the engine is ready.
- `engine.probe(file, opts)` — Reads a file: duration, size, codecs and whether it has sound and picture.
- `engine.run(file, job, opts)` — Processes a file by a job and returns {blob, name, mime, ext, plan, codecs}. Options: hasAudio, frameHeight, onProgress, onLog, signal; soundtrack: the sound file for the soundtrack edit.
- `engine.terminate()` — Stops the current job.

The full reference, in 29 languages: https://openlibs.dev/en/lib/video-editor/ · TypeScript types: `index.d.ts`.

## React, Vue and Svelte

Ready components, one file each: they draw when they mount, follow new props and clean up when they unmount.

- React 18 and 19: [`examples/react/VideoTrim.jsx`](https://github.com/OpenLibsDev/video-editor/blob/main/examples/react/VideoTrim.jsx)
- Vue 3 (`<script setup>`): [`examples/vue/VideoTrim.vue`](https://github.com/OpenLibsDev/video-editor/blob/main/examples/vue/VideoTrim.vue)
- Svelte 5 (runes): [`examples/svelte/VideoTrim.svelte`](https://github.com/OpenLibsDev/video-editor/blob/main/examples/svelte/VideoTrim.svelte)

Install the library with npm, and give the page the import map of the files it loads at run time (above). With server rendering (Next.js, Nuxt, SvelteKit), show the component only in the browser. On the [documentation page](https://openlibs.dev/en/lib/video-editor/#usage) each one opens as a ready Vite project on StackBlitz.

## The app

The whole app in a page of yours: Bootstrap 5.3 for the look, an import map for the modules, an element where the app goes.

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Video editor</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">
  <script type="importmap">
  {
    "imports": {
      "@openlibsdev/video-editor": "https://cdn.jsdelivr.net/npm/@openlibsdev/video-editor@1.1.0/src/video-editor.js",
      "@openlibsdev/video-editor/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/video-editor@1.1.0/src/video-editor_ui.js",
      "@openlibsdev/video-editor/": "https://cdn.jsdelivr.net/npm/@openlibsdev/video-editor@1.1.0/",
      "@openlibsdev/font-forge": "https://cdn.jsdelivr.net/npm/@openlibsdev/font-forge@1.1.0/src/font-forge.js",
      "@openlibsdev/font-forge/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/font-forge@1.1.0/src/font-forge_ui.js",
      "@openlibsdev/font-forge/": "https://cdn.jsdelivr.net/npm/@openlibsdev/font-forge@1.1.0/",
      "@openlibsdev/image-forge": "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/src/image-forge.js",
      "@openlibsdev/image-forge/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/src/image-forge_ui.js",
      "@openlibsdev/image-forge/": "https://cdn.jsdelivr.net/npm/@openlibsdev/image-forge@1.1.0/",
      "@openlibsdev/app-kit": "https://cdn.jsdelivr.net/npm/@openlibsdev/app-kit@1.0.0/src/app-kit/app-kit.js",
      "@openlibsdev/app-kit/shared/": "https://cdn.jsdelivr.net/npm/@openlibsdev/app-kit@1.0.0/src/shared/",
      "@openlibsdev/text-to-speech": "https://cdn.jsdelivr.net/npm/@openlibsdev/text-to-speech@1.0.0/src/text-to-speech.js",
      "@openlibsdev/text-to-speech/ui": "https://cdn.jsdelivr.net/npm/@openlibsdev/text-to-speech@1.0.0/src/text-to-speech_ui.js",
      "@openlibsdev/text-to-speech/": "https://cdn.jsdelivr.net/npm/@openlibsdev/text-to-speech@1.0.0/",
      "@breezystack/lamejs": "https://esm.sh/@breezystack/lamejs@1.2.7",
      "@imagemagick/magick-wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/index.js",
      "@imagemagick/magick-wasm/magick.wasm": "https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@0.0.35/dist/magick.wasm",
      "@popperjs/core": "https://cdn.jsdelivr.net/npm/@popperjs/core@2.11.8/+esm",
      "@simonwep/pickr": "https://cdn.jsdelivr.net/npm/@simonwep/pickr@1.10.2/dist/pickr.min.mjs",
      "@simonwep/pickr/dist/themes/classic.min.css": "https://cdn.jsdelivr.net/npm/@simonwep/pickr@1.10.2/dist/themes/classic.min.css",
      "bootstrap": "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.esm.min.js",
      "dejavu-fonts/": "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/",
      "gifenc": "https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js",
      "google-fonts/": "https://fonts.googleapis.com/",
      "harfbuzzjs": "https://cdn.jsdelivr.net/npm/harfbuzzjs@1.6.4/dist/index.mjs",
      "imagetracerjs": "https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/+esm",
      "jspdf": "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/+esm",
      "mediabunny": "https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs"
    }
  }
  </script>
</head>
<body>
  <main class="container py-3">
    <div data-ol-mount></div>
  </main>
  <script type="module">
    import { init } from "@openlibsdev/video-editor/ui";
    const app = await init({ lang: "en" });
  </script>
</body>
</html>
```

`init(options)` builds the app and resolves with it (`App` in `ui.d.ts`):

- `lang` — the language of its texts, one of the 29 below; `"en"` by default;
- `mount` — where it goes: an element or a CSS selector; by default the element with `data-ol-mount`, else the end of `<body>`;
- `template` — the address of your own template (see below).

The running app: `app.setLang("de")`, `app.log("ok", "Done")`, `app.project()` (the project as an object), `app.exportProject()`, `app.openProject(data)`, `app.t(key)` …

### Language and theme

The texts come in 29 languages: `ar`, `bo`, `ca`, `cs`, `de`, `en`, `es`, `eu`, `fa`, `fr`, `he`, `hi`, `hr`, `hu`, `id`, `is`, `it`, `ja`, `ko`, `pl`, `pt`, `pt-BR`, `ro`, `ru`, `sq`, `tr`, `uk`, `zh-Hans`, `zh-Hant`. Switch without a reload with `app.setLang(code)` or with the event the OpenLibs apps listen to:

```js
document.dispatchEvent(new CustomEvent("app:lang", { detail: { code: "de" } }));
```

The app sets `<html lang dir>`: Arabic, Hebrew and Persian go right to left.

The light or dark look is Bootstrap's `data-bs-theme` on `<html>`. After you switch it, tell the app, so that what it draws itself (canvases, previews) follows:

```js
document.documentElement.setAttribute("data-bs-theme", "dark");
document.dispatchEvent(new CustomEvent("app:theme", { detail: { mode: "dark", dark: true } }));
```

### The template

The app's markup is `src/video-editor_tpl.html`: blocks (`<template data-block="name">`) that go into App-Kit's frame — the title bar, the toolbar, the "Settings" and "Result" cards, the windows. Its texts are keys (`data-i18n="key"`), filled from `src/locales/<lang>.json`.

- **One block of your own**: put `<template data-block="name">…</template>` into your page; the app takes it instead of its own.
- **A template of your own**: copy `src/video-editor_tpl.html`, change it, and pass its address: `init({ template: "/my/video-editor_tpl.html" })`.
- **Only some blocks**: a template that builds on this one gives only the blocks it changes: `<template data-extends="@openlibsdev/video-editor/src/video-editor_tpl.html"></template>` and then its blocks (the address is found through the import map).

Keep the `id` and `data-*` attributes the code uses; the classes and the layout are yours. The common styles are `src/shared/layout.css` of App-Kit (linked by the app when the page does not), its own are in `src/video-editor.css`.

### Working offline

The toolbar gets an **Offline** button: it keeps the app and everything it needs on the device, so the app opens and works without the network. It needs one file on your site, App-Kit's service worker: copy `src/app-kit/offline-worker.js` of `@openlibsdev/app-kit` next to your page as `sw.js` and register it there:

```html
<script>
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
</script>
```

Without it there is no button, so a page never shows one that cannot work. The worker serves only the files the button kept (your site's files from the network first, so an update is never mixed with old code; the kept copy only without the network); every other request of your site goes to the network as before. The button's texts come in the 29 languages.

### Demo

`demo/index.html` is a page with the app, a light / dark switch and a language menu. Serve the package folder and open it:

```sh
npx serve .
# then http://localhost:3000/demo/
```

It loads the package's own files from `../src/` and the rest from jsDelivr. Its `sw.js` is App-Kit's worker: the Offline button works there too.

## Dependencies

| Package | Version | License |
|---|---|---|
| [@breezystack/lamejs](https://github.com/gideonstele/lamejs#readme) | 1.2.7 | LGPL-3.0 |
| [@imagemagick/magick-wasm](https://github.com/dlemstra/magick-wasm) | 0.0.35 | Apache-2.0 |
| [@popperjs/core](https://github.com/floating-ui/floating-ui) | 2.11.8 | MIT |
| [@simonwep/pickr](https://github.com/simonwep/pickr#readme) | 1.10.2 | MIT |
| [bootstrap](https://getbootstrap.com/) | 5.3.9 | MIT |
| [bootstrap-icons](https://icons.getbootstrap.com/) | 1.11.3 | MIT |
| [dejavu-fonts-ttf](https://dejavu-fonts.github.io/) | 2.37.3 | Bitstream-Vera |
| [gifenc](https://github.com/mattdesl/gifenc) | 1.0.3 | MIT |
| [Google Fonts](https://fonts.google.com/) |  | OFL-1.1 (each font its own) |
| [harfbuzzjs](https://harfbuzz.github.io/harfbuzzjs) | 1.6.4 | MIT |
| [imagetracerjs](https://github.com/jankovicsandras/imagetracerjs#readme) | 1.2.6 | Unlicense |
| [jspdf](https://github.com/parallax/jsPDF) | 4.2.1 | MIT |
| [mediabunny](https://mediabunny.dev) | 1.66.8 | MPL-2.0 |

Each is loaded from its own address (jsDelivr, esm.sh, unpkg or the import map you give); this package holds none of their files.

## Contributing

Bug reports, ideas and better translations are welcome: see [CONTRIBUTING.md](https://github.com/OpenLibsDev/video-editor/blob/main/CONTRIBUTING.md). A security problem: please report it privately, as [SECURITY.md](https://github.com/OpenLibsDev/video-editor/blob/main/SECURITY.md) says.

## License

MIT © 2026 OpenLibs team · [openlibs.dev](https://openlibs.dev)
