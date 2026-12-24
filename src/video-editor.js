/*!
 * video-editor — a standalone ES module: cut and convert video in the browser with the browser's own codecs
 * (WebCodecs) and Mediabunny (reading and writing MP4, WebM, MKV, MOV, OGG). No FFmpeg, no WebAssembly engine:
 * the browser encodes and decodes (often in hardware), so nothing large is downloaded and no codec is shipped.
 * Logic only: no page wiring, no storage, no external URLs, English only.
 *
 *   import VideoEditor from "@openlibsdev/video-editor";
 *   const engine = VideoEditor.createEngine();
 *   const info = await engine.probe(file);                  // { duration, hasAudio, hasVideo, width, height, videoCodec, audioCodec }
 *   const job = { ...VideoEditor.DEFAULTS, in: 1, out: 4, output: "gif", edits: { text: true, filter: true }, text: "Hi", filter: "sepia" };
 *   const result = await engine.run(file, job, { hasAudio, frameHeight, onProgress, onLog });
 *   // result = { blob, name, mime, ext, plan, codecs: { video, audio } }
 *
 * A job is the selected part [in, out] of the clip, any set of edits that all apply together in one pass
 * (EDITS: resize (never enlarges), rotate / flip, filter (black & white, sepia, brighter, more contrast, invert,
 * blur, sharpen, vignette), text (a caption in any font of font-forge, its size in % of the frame height, with an
 * optional box), speed (0.25–4×, the sound keeps its pitch) and mute), and what it is saved as (OUTPUTS): video
 * (MP4 / WebM / MKV), gif (an animated picture, with every frame edit and the speed) or audio (MP3 / WAV / OGG
 * Opus, with the speed). A job of version 1.0 with a single "op" is still read (normalize turns it into edits).
 * buildJob() is pure: it only makes the plan of a job (container, codecs wanted, frame changes), so it can be
 * tested without a browser; applyFilter() and stretchAudio() are pure too.
 *
 * Codecs: MP4 and MKV get H.264 when the browser can encode it (else VP9 or AV1), and AAC sound (else Opus:
 * Chrome on Linux has no AAC encoder). WebM gets VP8 + Opus. The plan names the codecs wanted; the result
 * names the codecs used. A cut of the whole frame keeps the video's own packets where the container takes its
 * codec and the cut starts on a key frame (no quality lost, fast); everything else is encoded again. A browser
 * that says it encodes a codec and then fails with it gets the job again with the next codecs (the sound first:
 * AAC -> Opus, then H.264 -> VP9 -> AV1).
 *
 * Bare imports (resolved by the page's import map):
 *   "mediabunny"           containers + WebCodecs pipeline (MPL-2.0, used unmodified)
 *   "gifenc"               GIF encoder (MIT)
 *   "@breezystack/lamejs"  MP3 encoder (LGPL-3.0), loaded on the first MP3 export only, as a separate module
 *   "font-forge"           fonts for captions (registered as browser fonts, so the canvas can draw them)
 *   "image-forge"          named colors for the color fields
 *
 * License: MIT.
 *
 * Live demo:     https://openlibs.dev/en/app/video-editor/
 * Documentation: https://openlibs.dev/en/lib/video-editor/
 * Source:        https://github.com/OpenLibsDev/video-editor
 */
import {
    Input, Output, Conversion, ALL_FORMATS, BlobSource, BufferTarget,
    Mp4OutputFormat, WebMOutputFormat, MkvOutputFormat, OggOutputFormat,
    VideoSampleSink, AudioBufferSink, CanvasSink, VideoSampleSource, AudioBufferSource, VideoSample,
    getFirstEncodableVideoCodec, getFirstEncodableAudioCodec, QUALITY_HIGH
} from "mediabunny";
import { GIFEncoder, quantize, applyPalette } from "gifenc";
import { textFontData } from "@openlibsdev/font-forge";
import { listNamedColors, namedColorTexts, findNamedColor } from "@openlibsdev/image-forge";

const APP = { name: "Video-Editor", version: "1.1.0", created: "2026-11-14" };

/* the single operations of version 1.0 (a job with "op" is still read; see EDITS and OUTPUTS) */
const OPS = {
    trim: { icon: "scissors" }, convert: { icon: "arrow-left-right" }, gif: { icon: "filetype-gif" },
    audio: { icon: "music-note-beamed" }, speed: { icon: "speedometer2" }, resize: { icon: "aspect-ratio" },
    rotate: { icon: "arrow-clockwise" }, filter: { icon: "magic" }, text: { icon: "fonts" }, mute: { icon: "volume-mute" }
};
/* the edits of a job (any of them together) and what the result is saved as */
const EDITS = { resize: { icon: "aspect-ratio" }, rotate: { icon: "arrow-clockwise" }, filter: { icon: "magic" }, text: { icon: "fonts" }, watermark: { icon: "badge-tm" },
    speed: { icon: "speedometer2" }, mute: { icon: "volume-mute" }, soundtrack: { icon: "music-note-beamed" } };
const OUTPUTS = { video: { icon: "film" }, gif: { icon: "filetype-gif" }, audio: { icon: "music-note-beamed" } };
/* which edits matter for each output (the rest are kept in the job but do nothing) */
const OUTPUT_EDITS = { video: ["resize", "rotate", "filter", "text", "watermark", "speed", "mute", "soundtrack"], gif: ["rotate", "filter", "text", "watermark", "speed"], audio: ["speed", "soundtrack"] };
const FORMATS = ["mp4", "webm", "mkv"];
const AUDIO_FORMATS = ["mp3", "wav", "ogg"];
const GIF_WIDTHS = [320, 480, 640, 800];
const GIF_FPS = [8, 10, 12, 15, 20, 24];
const HEIGHTS = [240, 360, 480, 720, 1080];
const ROTATIONS = ["cw", "ccw", "180", "hflip", "vflip"];
/* the frame filters (applyFilter does them on RGBA pixels, the same in every browser) */
const FILTERS = { gray: "grayscale", sepia: "sepia", bright: "brightness +12%", contrast: "contrast ×1.35", invert: "invert", blur: "blur", sharpen: "sharpen", vignette: "vignette" };
const TEXT_POSITIONS = ["top", "center", "bottom"];
/* where the watermark picture goes */
const WATERMARK_POSITIONS = ["topLeft", "topRight", "bottomLeft", "bottomRight", "center"];
const MIME = { mp4: "video/mp4", webm: "video/webm", mkv: "video/x-matroska", gif: "image/gif", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg" };
/* the codecs wanted per container, best first (Mediabunny names) */
const VIDEO_CODECS = { mp4: ["avc", "vp9", "av1"], mkv: ["avc", "vp9", "av1"], webm: ["vp8", "vp9", "av1"] };
const AUDIO_CODECS = { mp4: ["aac", "opus"], mkv: ["aac", "opus"], webm: ["opus"], ogg: ["opus"] };
/* failures that other codecs cannot mend (a job is done again with other codecs after any other failure) */
const NO_RETRY = ["noVideo", "noAudio", "noSoundtrack", "noText", "noWatermark", "noEncoder"];

const DEFAULTS = {
    in: 0, out: 0, output: "video",
    edits: { resize: false, rotate: false, filter: false, text: false, watermark: false, speed: false, mute: false, soundtrack: false },
    format: "mp4", audioFormat: "mp3",
    gifWidth: 480, gifFps: 12,
    speed: 1, height: 720, rotate: "cw", filter: "gray",
    text: "", textFamily: textFontData.defaults.family, textBold: true, textItalic: false, textSize: 8,
    textColor: "#ffffff", textPos: "bottom", textBox: true, boxColor: "#000000",
    watermark: "", watermarkPos: "bottomRight", watermarkSize: 20, watermarkOpacity: 0.8,      // the picture (a data URL or an address), % of the frame width
    soundtrackVolume: 1, originalVolume: 0,                                                   // the new sound and the video's own (0: replaced)
    soundtrackName: ""                                                                       // the soundtrack file's name (the file itself is given to run)
};

/* ----- small helpers ----- */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pick = (v, list, def) => (list.indexOf(v) >= 0 ? v : def);
function num(v, def) { v = parseFloat(v); return isFinite(v) ? v : def; }
function fail(code, message) { const e = new Error("video-editor: " + message); e.code = code; return e; }
/* "HH:MM:SS.mmm"; rounded once, so it never shows ".1000" or ":60". */
function timecode(sec) {
    let ms = Math.round(Math.max(0, num(sec, 0)) * 1000);
    const h = Math.floor(ms / 3600000); ms -= h * 3600000;
    const m = Math.floor(ms / 60000); ms -= m * 60000;
    const s = Math.floor(ms / 1000); ms -= s * 1000;
    const p = (n, l) => String(n).padStart(l || 2, "0");
    return p(h) + ":" + p(m) + ":" + p(s) + "." + p(ms, 3);
}
/* Seconds from "HH:MM:SS.mmm", "MM:SS", "SS.s" (comma accepted); NaN when it is not a time. */
function parseTimecode(text) {
    const t = String(text == null ? "" : text).trim().replace(",", ".");
    if (!/^\d+(\.\d+)?$|^\d+:\d{1,2}(\.\d+)?$|^\d+:\d{1,2}:\d{1,2}(\.\d+)?$/.test(t)) return NaN;
    return t.split(":").reduce(function (acc, part) { return acc * 60 + parseFloat(part); }, 0);
}
function sizeText(bytes, units) {
    units = units || ["B", "KB", "MB", "GB"];
    let i = 0, v = bytes;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return (i ? v.toFixed(i > 1 ? 2 : 1) : String(v)) + " " + units[i];
}
function baseName(name) { return String(name || "video").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, "_") || "video"; }
function extOf(name) { const m = /\.([a-z0-9]{1,5})$/i.exec(String(name || "")); return m ? m[1].toLowerCase() : "mp4"; }
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

/* A job with every value checked; in/out kept inside [0, duration] with at least 0.1 s between them. */
function normalize(job, duration) {
    const j = Object.assign({}, DEFAULTS, job || {});
    const d = isFinite(duration) && duration > 0 ? duration : Math.max(num(j.out, 0), 0);
    const edits = {}, from = j.edits && typeof j.edits === "object" ? j.edits : {};
    Object.keys(EDITS).forEach(function (k) { edits[k] = !!from[k]; });
    let output = OUTPUTS[j.output] ? j.output : "video";
    // a job of version 1.0: one operation (also { ...DEFAULTS, op }), when no edit is ticked and no other output asked
    if (job && OPS[job.op] && !Object.keys(edits).some(function (k) { return edits[k]; }) && output === "video") {
        if (EDITS[job.op]) edits[job.op] = true;
        output = job.op === "gif" || job.op === "audio" ? job.op : "video";
        if (job.op !== "convert" && output === "video") j.format = "mp4";
    }
    const o = {
        output: output, edits: edits,
        format: pick(j.format, FORMATS, "mp4"), audioFormat: pick(j.audioFormat, AUDIO_FORMATS, "mp3"),
        gifWidth: pick(+j.gifWidth, GIF_WIDTHS, 480), gifFps: pick(+j.gifFps, GIF_FPS, 12),
        speed: clamp(num(j.speed, 1), 0.25, 4), height: pick(+j.height, HEIGHTS, 720),
        rotate: pick(j.rotate, ROTATIONS, "cw"), filter: FILTERS[j.filter] ? j.filter : "gray",
        text: String(j.text || "").slice(0, 300), textFamily: String(j.textFamily || DEFAULTS.textFamily),
        textBold: !!j.textBold, textItalic: !!j.textItalic, textSize: clamp(Math.round(num(j.textSize, 8)), 2, 30),      // % of the frame height
        textColor: /^#[0-9a-f]{6}$/i.test(j.textColor) ? j.textColor : DEFAULTS.textColor,
        textPos: pick(j.textPos, TEXT_POSITIONS, "bottom"), textBox: !!j.textBox,
        boxColor: /^#[0-9a-f]{6}$/i.test(j.boxColor) ? j.boxColor : DEFAULTS.boxColor,
        watermark: typeof j.watermark === "string" ? j.watermark : "", watermarkPos: pick(j.watermarkPos, WATERMARK_POSITIONS, "bottomRight"),
        watermarkSize: clamp(Math.round(num(j.watermarkSize, 20)), 5, 60), watermarkOpacity: Math.round(clamp(num(j.watermarkOpacity, 0.8), 0.05, 1) * 100) / 100,
        soundtrackVolume: Math.round(clamp(num(j.soundtrackVolume, 1), 0, 1) * 100) / 100, originalVolume: Math.round(clamp(num(j.originalVolume, 0), 0, 1) * 100) / 100,
        soundtrackName: String(j.soundtrackName || "").slice(0, 200)
    };
    let a = clamp(num(j.in, 0), 0, d), b = clamp(num(j.out, d) || d, 0, d);
    if (b - a < 0.1) { if (a + 0.1 <= d) b = a + 0.1; else { a = Math.max(0, d - 0.1); b = d; } }
    o.in = Math.round(a * 1000) / 1000; o.out = Math.round(b * 1000) / 1000;
    return o;
}

/* The edits of a job that do something for its output, in the order of EDITS. */
function activeEdits(job) {
    const j = normalize(job, job && job.out);
    return OUTPUT_EDITS[j.output].filter(function (k) { return j.edits[k]; });
}

/*
 * The plan of a job (pure): what is read, what is written and what happens to every frame and to the sound.
 *   info: { hasAudio, height (source frame), sourceName, soundtrack (true when a soundtrack file is given to run) }
 * -> { op, edits, kind: "convert" | "speed" | "gif" | "audio", container, ext, mime, name, start, end, duration,
 *      video: { codecs, height?, rotate?, flip?, filter?, text?, watermark? } | null, audio: { codecs } | null, copy?, speed?, gif?, audioFormat?,
 *      mix?: { original, soundtrack } (the volumes, when a soundtrack is added) }
 * kind "speed" is a video drawn again frame by frame: at another speed or with a soundtrack; gif and audio take the speed too.
 * Throws an Error with .code when the job cannot be done: "noAudio", "noText", "noWatermark", "noSoundtrack".
 */
function buildJob(job, info) {
    info = info || {};
    const j = normalize(job, job && job.out);
    const on = activeEdits(j), has = function (k) { return on.indexOf(k) >= 0; };
    if (has("soundtrack") && !info.soundtrack) throw fail("noSoundtrack", "no soundtrack file");
    const own = info.hasAudio !== false && !has("mute") && (!has("soundtrack") || j.originalVolume > 0);     // the video's own sound is used
    const hasAudio = own || has("soundtrack");
    const srcH = info.height > 0 ? info.height : 0;
    const plan = { op: on.length ? on.join("+") : (j.output === "video" ? "trim" : j.output), edits: on, kind: "convert", container: j.format,
        start: j.in, end: j.out, duration: j.out - j.in, video: { codecs: VIDEO_CODECS[j.format] }, audio: hasAudio ? { codecs: AUDIO_CODECS[j.format] } : null };
    if (has("soundtrack")) plan.mix = { original: own ? j.originalVolume : 0, soundtrack: j.soundtrackVolume };
    if (has("resize")) {
        plan.video.height = srcH ? Math.min(j.height, srcH) : j.height;   // never enlarges a smaller video
        if (srcH && plan.video.height === srcH) delete plan.video.height;
    }
    if (has("rotate")) Object.assign(plan.video, { cw: { rotate: 90 }, ccw: { rotate: 270 }, "180": { rotate: 180 }, hflip: { flip: true }, vflip: { rotate: 180, flip: true } }[j.rotate]);
    if (has("filter")) plan.video.filter = j.filter;
    if (has("text")) {
        if (!j.text.trim()) throw fail("noText", "the caption is empty");
        plan.video.text = { text: j.text, family: j.textFamily, bold: j.textBold, italic: j.textItalic, size: j.textSize,
            color: j.textColor, pos: j.textPos, box: j.textBox, boxColor: j.boxColor };
    }
    if (has("watermark")) {
        if (!j.watermark) throw fail("noWatermark", "no watermark picture");
        plan.video.watermark = { src: j.watermark, pos: j.watermarkPos, size: j.watermarkSize, opacity: j.watermarkOpacity };
    }
    if (has("speed") && j.speed !== 1) { plan.speed = j.speed; plan.duration = (j.out - j.in) / j.speed; }
    if (j.output === "gif") {
        plan.kind = "gif"; plan.container = "gif"; plan.gif = { width: j.gifWidth, fps: j.gifFps }; plan.audio = null;
        delete plan.video.codecs; delete plan.video.height;
    } else if (j.output === "audio") {
        if (!hasAudio) throw fail("noAudio", "the video has no sound");
        if (plan.mix && !own) plan.mix.original = 0;
        plan.kind = "audio"; plan.container = j.audioFormat; plan.audioFormat = j.audioFormat; plan.video = null;
        plan.audio = { codecs: j.audioFormat === "ogg" ? AUDIO_CODECS.ogg : [j.audioFormat === "mp3" ? "mp3" : "pcm-s16"] };
    } else {
        const v = plan.video;
        // packets are copied where the codecs allow it (fast, no quality loss) when nothing changes the frames
        plan.copy = j.format !== "webm" && !v.height && !v.rotate && !v.flip && !v.filter && !v.text && !v.watermark;
        if (plan.speed || plan.mix) plan.kind = "speed";
    }
    plan.ext = plan.container;
    plan.mime = MIME[plan.ext];
    plan.name = baseName(info.sourceName) + "_" + (on.length ? on.join("-") : (j.output === "video" ? "trim" : j.output)) + "." + plan.ext;
    return plan;
}

/* ----- frame filters: RGBA pixels in place (ImageData-like { data, width, height }) ----- */
function blurPass(src, dst, w, h, r, horizontal) {
    // one box blur pass along rows or columns, 4 channels
    const len = horizontal ? w : h, lines = horizontal ? h : w, step = horizontal ? 4 : w * 4, lineStep = horizontal ? w * 4 : 4, k = 1 / (2 * r + 1);
    for (let l = 0; l < lines; l++) {
        const base = l * lineStep;
        for (let c = 0; c < 4; c++) {
            let acc = 0;
            for (let i = -r; i <= r; i++) acc += src[base + clamp(i, 0, len - 1) * step + c];
            for (let i = 0; i < len; i++) {
                dst[base + i * step + c] = acc * k;
                acc += src[base + Math.min(len - 1, i + r + 1) * step + c] - src[base + Math.max(0, i - r) * step + c];
            }
        }
    }
}
function applyFilter(img, name) {
    const d = img.data, w = img.width, h = img.height, n = d.length;
    if (name === "gray" || name === "sepia" || name === "invert" || name === "bright" || name === "contrast") {
        for (let i = 0; i < n; i += 4) {
            const r = d[i], g = d[i + 1], b = d[i + 2];
            if (name === "gray") { const y = 0.299 * r + 0.587 * g + 0.114 * b; d[i] = d[i + 1] = d[i + 2] = y; }
            else if (name === "sepia") { d[i] = Math.min(255, .393 * r + .769 * g + .189 * b); d[i + 1] = Math.min(255, .349 * r + .686 * g + .168 * b); d[i + 2] = Math.min(255, .272 * r + .534 * g + .131 * b); }
            else if (name === "invert") { d[i] = 255 - r; d[i + 1] = 255 - g; d[i + 2] = 255 - b; }
            else if (name === "bright") { d[i] = Math.min(255, r + 31); d[i + 1] = Math.min(255, g + 31); d[i + 2] = Math.min(255, b + 31); }
            else { d[i] = clamp((r - 128) * 1.35 + 128, 0, 255); d[i + 1] = clamp((g - 128) * 1.35 + 128, 0, 255); d[i + 2] = clamp((b - 128) * 1.35 + 128, 0, 255); }
        }
    } else if (name === "blur" || name === "sharpen") {
        const r = Math.max(1, Math.round(h / (name === "blur" ? 120 : 360)));     // ~6 px on a 720p frame
        const a = new Float32Array(d), b = new Float32Array(n);
        for (let pass = 0; pass < (name === "blur" ? 3 : 1); pass++) { blurPass(a, b, w, h, r, true); blurPass(b, a, w, h, r, false); }
        if (name === "blur") { for (let i = 0; i < n; i++) if ((i & 3) !== 3) d[i] = a[i]; }
        else { for (let i = 0; i < n; i++) if ((i & 3) !== 3) d[i] = clamp(d[i] + 1.2 * (d[i] - a[i]), 0, 255); }   // unsharp mask
    } else if (name === "vignette") {
        const cx = w / 2, cy = h / 2, rr = Math.hypot(cx, cy);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const t = Math.hypot(x - cx, y - cy) / rr, f = 1 - 0.75 * Math.pow(Math.max(0, (t - 0.35) / 0.65), 1.6), i = (y * w + x) * 4;
            d[i] *= f; d[i + 1] *= f; d[i + 2] *= f;
        }
    }
    return img;
}

/* ----- the sound at another speed with the same pitch (WSOLA: overlapping windows, each placed where it fits best) ----- */
function stretchAudio(channels, sampleRate, speed) {
    if (Math.abs(speed - 1) < 1e-6) return channels.map(function (c) { return new Float32Array(c); });
    const N = Math.round(sampleRate * 0.04) & ~1, hop = N / 2, tol = Math.round(sampleRate * 0.012);
    const len = channels[0].length, outLen = Math.max(1, Math.floor(len / speed));
    const out = channels.map(function () { return new Float32Array(outLen + N); }), norm = new Float32Array(outLen + N);
    const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    const mono = new Float32Array(len); channels.forEach(function (c) { for (let i = 0; i < len; i++) mono[i] += c[i] / channels.length; });
    let prev = 0;                                   // where the last window was taken from
    for (let o = 0; o < outLen; o += hop) {
        const ideal = Math.round(o * speed);
        let best = clamp(ideal, 0, Math.max(0, len - N)), bestScore = -Infinity;
        if (o > 0) {
            // the window that continues best what was taken last (its natural continuation starts at prev + hop)
            const ref = prev + hop;
            for (let s = Math.max(0, ideal - tol); s <= Math.min(len - N, ideal + tol); s += 2) {
                let score = 0;
                for (let i = 0; i < hop; i += 4) score += mono[s + i] * (ref + i < len ? mono[ref + i] : 0);
                if (score > bestScore) { bestScore = score; best = s; }
            }
        }
        for (let ch = 0; ch < channels.length; ch++) {
            const src = channels[ch], dst = out[ch];
            for (let i = 0; i < N && best + i < len; i++) dst[o + i] += src[best + i] * win[i];
        }
        for (let i = 0; i < N; i++) norm[o + i] += win[i];
        prev = best;
    }
    return out.map(function (c) { const r = new Float32Array(outLen); for (let i = 0; i < outLen; i++) r[i] = norm[i] > 1e-3 ? c[i] / norm[i] : 0; return r; });
}

/* ----- captions: drawn on the canvas with a font registered by font-forge ----- */
function captionFamilies() { return textFontData.listFamilies(); }
const captionTextFontData = Object.freeze(Object.assign({}, textFontData, { listFamilies: captionFamilies }));
/* The browser font name of a family + style (font-forge registers it as a FontFace). */
async function fontFor(family, bold, italic) {
    const name = await textFontData.useFamily(family, { bold: !!bold, italic: !!italic });
    if (!name) throw fail("badFont", "the font \"" + family + "\" cannot be loaded");
    try { if (typeof document !== "undefined" && document.fonts) await document.fonts.load("32px \"" + name + "\""); } catch (_) {}
    return { name: name };
}
function drawCaption(ctx, w, h, t, fontName) {
    const px = Math.max(8, Math.round(h * t.size / 100)), lines = String(t.text).split(/\r?\n/), lh = Math.round(px * 1.2);
    ctx.save();
    ctx.font = px + "px \"" + fontName + "\", sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    const tw = Math.max.apply(null, lines.map(function (l) { return ctx.measureText(l).width; })), th = lh * lines.length;
    const y = t.pos === "top" ? h * 0.06 : t.pos === "center" ? (h - th) / 2 : h - th - h * 0.06;
    if (t.box) {
        const pad = Math.round(px * 0.35);
        ctx.fillStyle = t.boxColor; ctx.globalAlpha = 0.55;
        ctx.fillRect(Math.round(w / 2 - tw / 2 - pad), Math.round(y - pad), Math.round(tw + 2 * pad), Math.round(th + 2 * pad));
        ctx.globalAlpha = 1;
    }
    ctx.fillStyle = t.color;
    lines.forEach(function (l, i) { ctx.fillText(l, w / 2, y + i * lh); });
    ctx.restore();
}

/* ----- the watermark: a picture in a corner (or the middle) of the frame ----- */
async function loadWatermark(src) {
    const blob = await (await fetch(src)).blob();
    try { return await createImageBitmap(blob); } catch (_) {}
    // SVG and others createImageBitmap does not take: drawn by an <img> first
    const url = URL.createObjectURL(blob);
    try {
        const img = await new Promise(function (ok, bad) { const i = new Image(); i.onload = function () { ok(i); }; i.onerror = bad; i.src = url; });
        const w = img.naturalWidth || 512, h = img.naturalHeight || 512, c = new OffscreenCanvas(w, h);
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        return await createImageBitmap(c);
    } catch (e) { throw fail("badWatermark", "the watermark picture cannot be read"); }
    finally { URL.revokeObjectURL(url); }
}
/* Where the picture goes on a w×h frame: { x, y, w, h } (size: % of the frame width; a margin of 3 % of the shorter side). */
function watermarkRect(w, h, wm, iw, ih) {
    const ww = Math.max(2, Math.round(w * wm.size / 100)), hh = Math.max(2, Math.round(ww * ih / Math.max(1, iw))), m = Math.round(Math.min(w, h) * 0.03);
    const x = /Left$/.test(wm.pos) ? m : /Right$/.test(wm.pos) ? w - ww - m : Math.round((w - ww) / 2);
    const y = /^top/.test(wm.pos) ? m : /^bottom/.test(wm.pos) ? h - hh - m : Math.round((h - hh) / 2);
    return { x: x, y: y, w: ww, h: hh };
}
function drawWatermark(ctx, w, h, wm, bmp) {
    const r = watermarkRect(w, h, wm, bmp.width, bmp.height);
    ctx.save(); ctx.globalAlpha = wm.opacity; ctx.drawImage(bmp, r.x, r.y, r.w, r.h); ctx.restore();
}

/* ----- sounds put together: each track resampled to one rate, at its volume; a cut soundtrack fades out ----- */
function resample(c, from, to, length) {
    if (from === to) { const r = new Float32Array(length); r.set(c.subarray(0, Math.min(length, c.length))); return r; }
    const r = new Float32Array(length), k = from / to;
    for (let i = 0; i < length; i++) { const p = i * k, a = Math.floor(p); if (a + 1 >= c.length) { if (a < c.length) r[i] = c[a]; break; } r[i] = c[a] + (c[a + 1] - c[a]) * (p - a); }
    return r;
}
/* tracks: [{ channels, sampleRate, gain, fadeOut }] -> { channels, sampleRate } of `seconds`, at the rate of the first track
   (mono and stereo mixed together give stereo). */
function mixAudio(tracks, seconds, sampleRate) {
    tracks = tracks.filter(function (tr) { return tr && tr.channels && tr.channels.length && tr.gain > 0; });
    sampleRate = sampleRate || (tracks[0] ? tracks[0].sampleRate : 48000);
    const len = Math.max(1, Math.round(seconds * sampleRate)), chs = Math.min(2, Math.max.apply(null, [1].concat(tracks.map(function (tr) { return tr.channels.length; }))));
    const out = Array.from({ length: chs }, function () { return new Float32Array(len); });
    tracks.forEach(function (tr) {
        const parts = tr.channels.map(function (c) { return resample(c, tr.sampleRate, sampleRate, len); });
        const have = Math.min(len, Math.round(tr.channels[0].length * sampleRate / tr.sampleRate));
        const fade = tr.fadeOut && tr.channels[0].length * sampleRate / tr.sampleRate > len + 1 ? Math.min(len, Math.round(sampleRate * 0.5)) : 0;
        for (let c = 0; c < chs; c++) {
            const src = parts[Math.min(c, parts.length - 1)], dst = out[c];
            for (let i = 0; i < have; i++) dst[i] += src[i] * tr.gain * (fade && i > len - fade ? (len - i) / fade : 1);
        }
    });
    out.forEach(function (c) { for (let i = 0; i < len; i++) c[i] = clamp(c[i], -1, 1); });
    return { channels: out, sampleRate: sampleRate };
}

/* ----- files written by the module itself ----- */
function wavBlob(channels, sampleRate) {
    const n = channels[0].length, chs = channels.length, buf = new ArrayBuffer(44 + n * chs * 2), v = new DataView(buf);
    const str = function (o, s) { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, 36 + n * chs * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, chs, true); v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * chs * 2, true); v.setUint16(32, chs * 2, true);
    v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * chs * 2, true);
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < chs; c++) { v.setInt16(o, clamp(channels[c][i], -1, 1) * 32767, true); o += 2; }
    return new Blob([buf], { type: MIME.wav });
}
let mp3Module = null;
async function mp3Blob(channels, sampleRate, onProgress) {
    if (!mp3Module) mp3Module = import("@breezystack/lamejs");
    const mod = await mp3Module, Mp3Encoder = mod.Mp3Encoder || (mod.default && mod.default.Mp3Encoder);
    const chs = Math.min(2, channels.length), enc = new Mp3Encoder(chs, sampleRate, 192), parts = [], block = 1152 * 20;
    const toInt = function (f, a, b) { const r = new Int16Array(b - a); for (let i = a; i < b; i++) r[i - a] = clamp(f[i], -1, 1) * 32767; return r; };
    for (let i = 0; i < channels[0].length; i += block) {
        const e = Math.min(channels[0].length, i + block);
        const m = chs === 2 ? enc.encodeBuffer(toInt(channels[0], i, e), toInt(channels[1], i, e)) : enc.encodeBuffer(toInt(channels[0], i, e));
        if (m.length) parts.push(new Uint8Array(m));
        if (onProgress) onProgress(e / channels[0].length);
    }
    const end = enc.flush(); if (end.length) parts.push(new Uint8Array(end));
    return new Blob(parts, { type: MIME.mp3 });
}

/* ----- the engine ----- */
function outputFormat(container) {
    if (container === "mp4") return new Mp4OutputFormat({ fastStart: "in-memory" });
    if (container === "webm") return new WebMOutputFormat();
    if (container === "mkv") return new MkvOutputFormat();
    if (container === "ogg") return new OggOutputFormat();
    throw fail("format", "no container " + container);
}
function createEngine() {
    let cancelled = false, current = null;
    const codecCache = {};
    async function videoCodec(list, w, h) {
        const k = list.join() + w + "x" + h;
        if (!(k in codecCache)) codecCache[k] = await getFirstEncodableVideoCodec(list, { width: w, height: h });
        if (!codecCache[k]) throw fail("noEncoder", "this browser cannot encode " + list.join(" / ") + " video");
        return codecCache[k];
    }
    async function audioCodec(list, ch, sr) {
        const k = list.join() + ch + "/" + sr;
        if (!(k in codecCache)) codecCache[k] = await getFirstEncodableAudioCodec(list, { numberOfChannels: ch, sampleRate: sr });
        return codecCache[k];
    }
    function open(file) { return new Input({ source: new BlobSource(file), formats: ALL_FORMATS }); }
    function check() { if (cancelled) throw Object.assign(fail("cancelled", "cancelled"), { cancelled: true }); }

    async function probe(file, opts) {
        opts = opts || {};
        if (typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined") throw fail("noWebCodecs", "this browser has no WebCodecs (video encoding)");
        const input = open(file);
        try {
            let vt, at, duration;
            try {
                vt = await input.getPrimaryVideoTrack(); at = await input.getPrimaryAudioTrack();
                duration = await input.computeDuration();
            } catch (e) { throw fail("probe", "the file cannot be read as a video"); }
            if (!vt && !at) throw fail("probe", "the file cannot be read as a video");
            const r = { duration: num(duration, 0), hasAudio: !!at, hasVideo: !!vt, width: 0, height: 0, videoCodec: "", audioCodec: "" };
            if (vt) {
                r.width = await vt.getDisplayWidth(); r.height = await vt.getDisplayHeight(); r.videoCodec = (await vt.getCodec()) || "";
                if (!(await vt.canDecode())) throw fail("noDecoder", "this browser cannot decode the video (" + (r.videoCodec || "unknown codec") + ")");
            }
            if (at) { r.audioCodec = (await at.getCodec()) || ""; if (!(await at.canDecode())) { r.hasAudio = false; r.audioUndecodable = true; } }
            if (opts.onLog) opts.onLog("probe: " + r.width + "×" + r.height + " " + r.videoCodec + (at ? " + " + r.audioCodec : "") + ", " + r.duration.toFixed(3) + " s");
            return r;
        } finally { try { input.dispose(); } catch (_) {} }
    }

    /* frame changes (filter, caption) drawn on a canvas, for Conversion's video.process */
    async function frameProcessor(plan) {
        const v = plan.video || {};
        if (!v.filter && !v.text && !v.watermark) return null;
        const font = v.text ? (await fontFor(v.text.family, v.text.bold, v.text.italic)).name : "";
        const mark = v.watermark ? await loadWatermark(v.watermark.src) : null;
        let canvas = null, ctx = null;
        return function (sample) {
            const w = sample.displayWidth, h = sample.displayHeight;
            if (!canvas || canvas.width !== w || canvas.height !== h) { canvas = new OffscreenCanvas(w, h); ctx = canvas.getContext("2d", { willReadFrequently: !!v.filter }); }
            sample.draw(ctx, 0, 0, w, h);
            if (v.filter) { const img = ctx.getImageData(0, 0, w, h); applyFilter(img, v.filter); ctx.putImageData(img, 0, 0); }
            if (mark) drawWatermark(ctx, w, h, v.watermark, mark);
            if (v.text) drawCaption(ctx, w, h, v.text, font);
            return canvas;
        };
    }

    /* the size of the result: turned by the rotation, then scaled to a height (resize) or to a width (GIF) */
    function geometry(sw, sh, v, width) {
        const turned = v && (v.rotate === 90 || v.rotate === 270), bw = turned ? sh : sw, bh = turned ? sw : sh;
        let ow = bw, oh = bh;
        if (width) { ow = Math.max(2, Math.round(width)); oh = Math.max(2, Math.round(bh * ow / bw)); }   // the width chosen, as for "resize" (larger too)
        else if (v && v.height) { oh = v.height; ow = even(bw * oh / bh); }
        else { ow = even(bw); oh = even(bh); }
        return { w: ow, h: oh, dw: turned ? oh : ow, dh: turned ? ow : oh };
    }
    /* draws one frame turned, flipped and scaled to g, then the filter and the caption: paint(ctx, w, h) draws the
       source frame at (0, 0, w, h) */
    async function frameRenderer(plan, g) {
        const v = plan.video || {}, canvas = new OffscreenCanvas(g.w, g.h);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const font = v.text ? (await fontFor(v.text.family, v.text.bold, v.text.italic)).name : "";
        const mark = v.watermark ? await loadWatermark(v.watermark.src) : null;
        return function (paint) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, g.w, g.h);
            if (v.flip) { ctx.translate(g.w, 0); ctx.scale(-1, 1); }
            if (v.rotate === 90) { ctx.translate(g.w, 0); ctx.rotate(Math.PI / 2); }
            else if (v.rotate === 270) { ctx.translate(0, g.h); ctx.rotate(-Math.PI / 2); }
            else if (v.rotate === 180) { ctx.translate(g.w, g.h); ctx.rotate(Math.PI); }
            paint(ctx, g.dw, g.dh);
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            if (v.filter) { const img = ctx.getImageData(0, 0, g.w, g.h); applyFilter(img, v.filter); ctx.putImageData(img, 0, 0); }
            if (mark) drawWatermark(ctx, g.w, g.h, v.watermark, mark);
            if (v.text) drawCaption(ctx, g.w, g.h, v.text, font);
            return canvas;
        };
    }

    async function runConvert(file, plan, opts) {
        const input = open(file), target = new BufferTarget();
        try {
            const output = new Output({ format: outputFormat(plan.container), target: target });
            const vt = await input.getPrimaryVideoTrack();
            const w = vt ? await vt.getDisplayWidth() : 0, h = vt ? await vt.getDisplayHeight() : 0;
            const rotated = plan.video && (plan.video.rotate === 90 || plan.video.rotate === 270);
            const outH = plan.video && plan.video.height ? plan.video.height : (rotated ? w : h);
            const outW = plan.video && plan.video.height ? even((rotated ? h : w) * plan.video.height / (rotated ? w : h)) : (rotated ? h : w);
            const codecs = { video: null, audio: null };
            const process = await frameProcessor(plan);
            let videoOpts = { discard: true };
            // copying: when the source codec suits the container and nothing changes the frames, its packets are kept
            const srcV = vt ? await vt.getCodec() : null, keepV = plan.copy && !process && plan.video && plan.video.codecs.indexOf(srcV) >= 0;
            if (plan.video && vt) {
                codecs.video = keepV ? srcV : await videoCodec(plan.video.codecs, outW, outH);
                // a quality asks for encoding again, so it is given only where the packets are not to be kept (Mediabunny
                // still encodes again where it must: a rotated source, a cut that does not start on a key frame)
                videoOpts = Object.assign({ codec: codecs.video, allowTransformationMetadata: false },
                    plan.video.height ? { height: plan.video.height } : {}, plan.video.rotate ? { rotate: plan.video.rotate } : {},
                    plan.video.flip ? { flip: true } : {}, process ? { process: process } : {}, keepV ? {} : { quality: QUALITY_HIGH, forceTranscode: true });
            }
            let audioOpts = { discard: true };
            if (plan.audio) {
                const at = await input.getPrimaryAudioTrack();
                if (at) {
                    // the first codec this browser can encode (an exact cut re-encodes the sound; the same codec is copied where possible)
                    codecs.audio = await audioCodec(plan.audio.codecs, await at.getNumberOfChannels(), await at.getSampleRate());
                    if (codecs.audio) audioOpts = { codec: codecs.audio, bitrate: 160000 };
                    else if (opts.onLog) opts.onLog("audio: this browser cannot encode " + plan.audio.codecs.join(" / ") + " — the result has no sound");
                }
            }
            plan.used = codecs;
            // packets are kept only from a key frame exactly at the start: else the result would begin before the cut
            const conversion = await Conversion.init({ input: input, output: output, trim: { start: plan.start, end: plan.end }, video: videoOpts, audio: audioOpts,
                copy: { boundaryTolerance: 0 } });
            if (!conversion.isValid) throw fail("invalid", "cannot convert: " + conversion.discardedTracks.map(function (d) { return d.reason; }).join(", "));
            conversion.discardedTracks.forEach(function (d) { if (opts.onLog) opts.onLog("left out: " + d.track.type + " track (" + d.reason + ")"); });
            current = conversion;
            if (opts.onLog) opts.onLog(plan.op + ": " + plan.container.toUpperCase() + ", " + (codecs.video || "no video") + " + " + (codecs.audio || "no sound") + (plan.video && vt ? ", " + outW + "×" + outH : ""));
            conversion.onProgress = function (p) { if (opts.onProgress) opts.onProgress(clamp(p, 0, 1)); };
            await conversion.execute();
            check();
            return { blob: new Blob([target.buffer], { type: plan.mime }), codecs: codecs };
        } finally { current = null; try { input.dispose(); } catch (_) {} }
    }

    async function readAudio(file, start, end, onProgress) {
        const input = open(file);
        try {
            const at = await input.getPrimaryAudioTrack();
            if (!at) return null;
            const sink = new AudioBufferSink(at), parts = [];
            let sr = 0, chs = 0, total = 0;
            for await (const wb of sink.buffers(start, end)) {
                check();
                const b = wb.buffer, t0 = wb.timestamp, a = Math.max(0, Math.round((start - t0) * b.sampleRate)), z = Math.min(b.length, Math.round((end - t0) * b.sampleRate));
                if (z <= a) continue;
                sr = b.sampleRate; chs = b.numberOfChannels;
                parts.push(Array.from({ length: chs }, function (_, c) { return b.getChannelData(c).slice(a, z); })); total += z - a;
                if (onProgress) onProgress(clamp((t0 - start) / (end - start), 0, 1));
            }
            if (!total) return null;
            const ch = Array.from({ length: chs }, function () { return new Float32Array(total); });
            let o = 0; parts.forEach(function (p) { p.forEach(function (c, i) { ch[i].set(c, o); }); o += p[0].length; });
            return { channels: ch, sampleRate: sr };
        } finally { try { input.dispose(); } catch (_) {} }
    }
    function audioBuffer(channels, sampleRate) {
        const b = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate: sampleRate });
        channels.forEach(function (c, i) { b.copyToChannel(c, i); });
        return b;
    }

    /* the sound of the result: the video's own (at the job's speed) and the soundtrack (opts.soundtrack), mixed; null: none */
    async function composeSound(file, plan, opts, onProgress) {
        const ownGain = plan.mix ? plan.mix.original : 1;
        let own = null;
        if (ownGain > 0 && opts.hasAudio !== false) {
            own = await readAudio(file, plan.start, plan.end, onProgress);
            if (own && plan.speed) own.channels = stretchAudio(own.channels, own.sampleRate, plan.speed);
        }
        if (!plan.mix) return own;
        const track = await readAudio(opts.soundtrack, 0, plan.duration);
        if (!track) throw fail("noSoundtrack", "the soundtrack file has no sound");
        if (opts.onLog) opts.onLog("soundtrack: " + track.channels.length + " ch, " + track.sampleRate + " Hz, " + Math.round(plan.mix.soundtrack * 100) + "%" + (own ? " + own sound " + Math.round(ownGain * 100) + "%" : ""));
        return mixAudio([own && Object.assign(own, { gain: ownGain }), Object.assign(track, { gain: plan.mix.soundtrack, fadeOut: true })], plan.duration, own ? own.sampleRate : track.sampleRate);
    }

    async function runAudio(file, plan, opts) {
        const pr = opts.onProgress || function () {};
        const a = await composeSound(file, plan, opts, function (p) { pr(p * 0.6); });
        if (!a) throw fail("noAudio", "the video has no sound");
        if (opts.onLog) opts.onLog("audio: " + a.channels.length + " ch, " + a.sampleRate + " Hz, " + (a.channels[0].length / a.sampleRate).toFixed(3) + " s -> " + plan.audioFormat);
        if (plan.audioFormat === "wav") { pr(1); return { blob: wavBlob(a.channels, a.sampleRate), codecs: { video: null, audio: "pcm-s16" } }; }
        if (plan.audioFormat === "mp3") return { blob: await mp3Blob(a.channels, a.sampleRate, function (p) { pr(0.6 + p * 0.4); }), codecs: { video: null, audio: "mp3" } };
        const codec = await audioCodec(plan.audio.codecs, a.channels.length, a.sampleRate);
        if (!codec) throw fail("noEncoder", "this browser cannot encode Opus sound");
        plan.used = { video: null, audio: codec };
        const target = new BufferTarget(), output = new Output({ format: outputFormat("ogg"), target: target });
        const src = new AudioBufferSource({ codec: codec, bitrate: 160000 });
        output.addAudioTrack(src); await output.start();
        await src.add(audioBuffer(a.channels, a.sampleRate)); await output.finalize(); pr(1);
        return { blob: new Blob([target.buffer], { type: plan.mime }), codecs: { video: null, audio: codec } };
    }

    async function runGif(file, plan, opts) {
        const input = open(file);
        try {
            const vt = await input.getPrimaryVideoTrack();
            if (!vt) throw fail("noVideo", "the file has no picture");
            const g = geometry(await vt.getDisplayWidth(), await vt.getDisplayHeight(), plan.video, plan.gif.width);
            const render = await frameRenderer(plan, g);
            const sink = new CanvasSink(vt, { width: g.dw, height: g.dh, fit: "fill", poolSize: 1 });
            const speed = plan.speed || 1, step = speed / plan.gif.fps, times = [];
            for (let t = plan.start; t < plan.end - 1e-6; t += step) times.push(t);
            const gif = GIFEncoder(), delay = Math.round(1000 / plan.gif.fps);
            let i = 0;
            if (opts.onLog) opts.onLog("gif: " + g.w + "×" + g.h + ", " + plan.gif.fps + " fps, " + times.length + " frames" + (plan.edits.length ? ", " + plan.edits.join(" + ") : ""));
            for await (const c of sink.canvasesAtTimestamps(times)) {
                check();
                if (c) {
                    const out = render(function (ctx, w, h) { ctx.drawImage(c.canvas, 0, 0, w, h); });
                    const rgba = out.getContext("2d").getImageData(0, 0, g.w, g.h).data;
                    const palette = quantize(rgba, 256, { format: "rgb565" }), index = applyPalette(rgba, palette, "rgb565");
                    gif.writeFrame(index, g.w, g.h, { palette: palette, delay: delay, repeat: 0 });
                }
                i++; if (opts.onProgress) opts.onProgress(i / times.length);
            }
            gif.finish();
            return { blob: new Blob([gif.bytes()], { type: MIME.gif }), codecs: { video: "gif", audio: null } };
        } finally { try { input.dispose(); } catch (_) {} }
    }

    /* a video at another speed: every frame drawn again (with the other edits), the sound stretched with its pitch kept */
    async function runSpeed(file, plan, opts) {
        const pr = opts.onProgress || function () {};
        const input = open(file), target = new BufferTarget();
        try {
            const vt = await input.getPrimaryVideoTrack();
            if (!vt) throw fail("noVideo", "the file has no picture");
            const g = geometry(await vt.getDisplayWidth(), await vt.getDisplayHeight(), plan.video, 0);
            const render = await frameRenderer(plan, g);
            const output = new Output({ format: outputFormat(plan.container), target: target });
            const vcodec = await videoCodec(plan.video.codecs, g.w, g.h);
            const vsrc = new VideoSampleSource({ codec: vcodec, quality: QUALITY_HIGH });
            output.addVideoTrack(vsrc);
            let asrc = null, acodec = null, sound = null;
            if (plan.audio) {
                sound = await composeSound(file, plan, opts);
                if (sound) {
                    acodec = await audioCodec(plan.audio.codecs, sound.channels.length, sound.sampleRate);
                    if (acodec) { asrc = new AudioBufferSource({ codec: acodec, bitrate: 160000 }); output.addAudioTrack(asrc); }
                }
            }
            plan.used = { video: vcodec, audio: acodec };
            if (opts.onLog) opts.onLog(plan.op + ": " + plan.container.toUpperCase() + ", " + vcodec + " + " + (acodec || "no sound") + ", " + g.w + "×" + g.h);
            await output.start();
            if (asrc) await asrc.add(audioBuffer(sound.channels, sound.sampleRate));
            const speed = plan.speed || 1;
            const sink = new VideoSampleSink(vt);
            for await (const s of sink.samples(plan.start, plan.end)) {
                try {
                    check();
                    const t = (Math.max(plan.start, s.timestamp) - plan.start) / speed;
                    const canvas = render(function (ctx, w, h) { s.draw(ctx, 0, 0, w, h); });
                    const out = new VideoSample(canvas, { timestamp: t, duration: s.duration / speed });
                    await vsrc.add(out); out.close();
                    pr(clamp((s.timestamp - plan.start) / (plan.end - plan.start), 0, 1));
                } finally { s.close(); }
            }
            await output.finalize();
            return { blob: new Blob([target.buffer], { type: plan.mime }), codecs: { video: vcodec, audio: acodec } };
        } finally { try { input.dispose(); } catch (_) {} }
    }

    /* the same job with what is left to try after a failure (null: nothing): the next sound codec of the container
       (AAC -> Opus), then the video encoded again instead of its packets kept, then the next video codec
       (H.264 -> VP9 -> AV1). p.used: the codecs the failed try chose. */
    function nextTry(p) {
        const u = p.used;
        if (!u) return null;
        const rest = function (list, c) { const i = list ? list.indexOf(c) : -1; return i >= 0 && i < list.length - 1 ? list.slice(i + 1) : null; };
        const a = p.audio && u.audio ? rest(p.audio.codecs, u.audio) : null;
        if (a) return Object.assign({}, p, { audio: Object.assign({}, p.audio, { codecs: a }), used: null });
        if (p.copy && p.kind === "convert" && u.video) return Object.assign({}, p, { copy: false, used: null });
        const v = p.video && u.video ? rest(p.video.codecs, u.video) : null;
        if (v) return Object.assign({}, p, { video: Object.assign({}, p.video, { codecs: v }), copy: false, used: null });
        return null;
    }
    async function run(file, job, opts) {
        opts = opts || {};
        cancelled = false;
        const plan = buildJob(job, { hasAudio: opts.hasAudio !== false, height: opts.frameHeight || 0, sourceName: file.name, soundtrack: !!opts.soundtrack });
        const work = ({ convert: runConvert, gif: runGif, audio: runAudio, speed: runSpeed })[plan.kind];
        let p = plan, first = null;
        // a browser can say that it encodes a codec and then fail with it (a phone's own AAC or H.264 encoder, a
        // container that does not take what an encoder gives): the job is done again with the next codecs (nextTry),
        // up to three times; the error of the first try is the one reported when every try fails
        for (let tries = 0; ; tries++) {
            try {
                const r = await work(file, p, opts);
                check();
                if (!r.blob.size) throw fail("empty", "the result is empty");
                if (opts.onProgress) opts.onProgress(1);
                return { blob: r.blob, name: plan.name, mime: plan.mime, ext: plan.ext, plan: p, codecs: r.codecs };
            } catch (e) {
                if (cancelled) throw Object.assign(fail("cancelled", "cancelled"), { cancelled: true });
                first = first || e;
                const next = tries < 3 && !(e && NO_RETRY.indexOf(e.code) >= 0) ? nextTry(p) : null;
                if (opts.onLog && p.used) opts.onLog("failed: " + p.container.toUpperCase() + ", " + (p.used.video || "no video") + " + " + (p.used.audio || "no sound") +
                    (p.copy && p.kind === "convert" && p.used.video ? " (copy where possible)" : "") + ": " + (e && e.message ? e.message : String(e)) + (next ? " -> once more with other codecs" : ""));
                if (!next) throw first;
                if (opts.onProgress) opts.onProgress(0);
                p = next;
            }
        }
    }
    /* Stops at once (a running job rejects with .cancelled). */
    function terminate() { cancelled = true; if (current) { try { current.cancel(); } catch (_) {} } }
    /* Nothing to download: the browser's codecs are used. Kept so a page can await it before the first job. */
    async function load() { return true; }
    return { load: load, probe: probe, run: run, terminate: terminate, get loaded() { return true; } };
}

const VideoEditor = {
    APP, OPS, EDITS, OUTPUTS, OUTPUT_EDITS, FORMATS, AUDIO_FORMATS, GIF_WIDTHS, GIF_FPS, HEIGHTS, ROTATIONS, FILTERS, TEXT_POSITIONS, WATERMARK_POSITIONS, MIME, DEFAULTS, VIDEO_CODECS, AUDIO_CODECS,
    timecode, parseTimecode, sizeText, normalize, activeEdits, buildJob, applyFilter, stretchAudio, mixAudio, watermarkRect, baseName, extOf, createEngine,
    captionFamilies, captionTextFontData, fontFor, textFontData, listNamedColors, namedColorTexts, findNamedColor
};
export default VideoEditor;
export {
    APP, OPS, EDITS, OUTPUTS, OUTPUT_EDITS, FORMATS, AUDIO_FORMATS, GIF_WIDTHS, GIF_FPS, HEIGHTS, ROTATIONS, FILTERS, TEXT_POSITIONS, WATERMARK_POSITIONS, MIME, DEFAULTS, VIDEO_CODECS, AUDIO_CODECS,
    timecode, parseTimecode, sizeText, normalize, activeEdits, buildJob, applyFilter, stretchAudio, mixAudio, watermarkRect, baseName, extOf, createEngine,
    captionFamilies, captionTextFontData, fontFor, textFontData, listNamedColors, namedColorTexts, findNamedColor
};
