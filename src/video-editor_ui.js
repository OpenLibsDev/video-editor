/*!
 * video-editor_ui — the Video-Editor PAGE: binds the markup of video-editor.html
 * to video-editor.js (open a video by button or drag and drop, preview, the
 * timeline with in / out handles and editable time codes, the edits (any of
 * them together) and their settings, what the result is saved as, a preview of
 * the filter, the caption and the speed, a caption in the site's text + font block, processing with
 * progress and cancel, the result with download, undo / redo, journal with the
 * engine log, project import / export, interface language).
 *
 *   init({ lang, mount }) -> Promise<App-Kit app>      mount: where the app goes when the page does not hold it yet: texts, intro, help, journal (+ the engine log in Copy), undo/redo,
 *   project, autosave (with the video up to a size) and shortcuts come from App-Kit.
 *
 * Settings are form fields with data-key="<job key>"; the job (VideoEditor.DEFAULTS
 * + in / out) is the single source of truth. Colors are the site's color picker
 * (ImageMagick names via image-forge.js); the caption font comes from font-forge
 * (every family of font-forge: the canvas draws the caption with the browser font).
 *
 * License: MIT.
 */
import { createApp } from "@openlibsdev/app-kit";
import { saveFile } from "@openlibsdev/image-forge";
import { autoEnhance } from "@openlibsdev/app-kit/shared/color-picker.js";
import { mountTextFont } from "@openlibsdev/app-kit/shared/text-font.js";
import VideoEditor, { APP } from "./video-editor.js";

const $ = (id) => document.getElementById(id);
const V = VideoEditor;
const AUTOSAVE_FILE_LIMIT = 200 * 1024 * 1024;   // larger videos are not kept for "Restore unsaved work"

let job = V.normalize({}, 0);
let file = null, info = null, previewUrl = null, result = null, resultUrl = null;
let soundFile = null;     // the soundtrack (kept out of the job: the job holds its name only)
let ffLog = [], snapTimer = null;
let app = null, block = null, busy = false;   // App-Kit: texts, intro, help, journal, undo/redo, project, autosave, shortcuts
const engine = V.createEngine();

function injectOwnCss() {
    if (document.querySelector('link[href$="video-editor.css"]')) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL("./video-editor.css", import.meta.url).href;
    document.head.appendChild(link);
}
function t(key, params) { return app ? app.t(key, params) : key; }
function errText(e) {
    if (e && e.code && app && app.texts()["err." + e.code]) return t("err." + e.code);
    return e && e.message ? e.message.replace(/^video-editor: /, "") : String(e);
}
function h(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function sizeText(bytes) { return V.sizeText(bytes, [t("unit.b"), t("unit.kb"), t("unit.mb"), t("unit.gb")]); }

/* ----- journal and status ----- */
/* the journal window is shared by every module: src/app-kit/app-kit.js (createJournal) (filter, copy, clear, 29 languages);
   the engine's own lines stay under "Engine log" in it and go into Copy too */
function log(type, msg) { if (app) app.log(type, msg); }
function renderEngineLog() { $("ffmpegLog").textContent = ffLog.length ? ffLog.join("\n") : t("j.noFfmpeg"); }
function engineLine(line) { ffLog.push(line); if (ffLog.length > 400) ffLog.splice(0, ffLog.length - 400); }
function status(kind, msg) {
    const el = $("veStatus");
    el.className = "alert py-2 px-3 small mt-3 mb-0" + (msg ? " alert-" + kind : " d-none");
    el.textContent = msg || "";
}
/* why processing failed: under the progress bar, where the eyes are after pressing the button (on a phone the top
   of the page is far away); a template without #runError gets it in the status line */
function runError(msg) {
    const el = $("runError");
    if (!el) { if (msg) status("danger", msg); return; }
    el.textContent = msg || "";
    el.classList.toggle("d-none", !msg);
    if (msg) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
/* the codecs of a result, by the names people know ("H.264 + AAC") */
const CODEC_NAMES = { avc: "H.264", hevc: "H.265", vp8: "VP8", vp9: "VP9", av1: "AV1", aac: "AAC", opus: "Opus", mp3: "MP3", "pcm-s16": "PCM" };
function codecText(c) {
    if (!c) return "";
    return [c.video, c.audio].filter(function (x) { return x && CODEC_NAMES[x]; }).map(function (x) { return CODEC_NAMES[x]; }).join(" + ");
}
/* ----- undo steps of the settings (App-Kit keeps the history); a change becomes a step after a short pause ----- */
function changed() { if (app) app.touch(); }
function snapshot() { clearTimeout(snapTimer); snapTimer = null; if (app) app.commit(); }
function scheduleSnapshot() { clearTimeout(snapTimer); snapTimer = setTimeout(snapshot, 450); }
function applyJob(next) {
    job = V.normalize(next, duration());
    writeFields(); drawTimeline(); changed();
}

/* ----- fields ----- */
function fields() { return document.querySelectorAll("[data-key]"); }
function readFields() {
    const next = Object.assign({}, job);
    fields().forEach(function (el) { next[el.dataset.key] = el.type === "checkbox" ? el.checked : el.value; });
    next.edits = {};
    document.querySelectorAll('input[name="edit"]').forEach(function (el) { next.edits[el.value] = el.checked; });
    const out = document.querySelector('input[name="out"]:checked');
    if (out) next.output = out.value;
    return V.normalize(next, duration());
}
function writeFields() {
    fields().forEach(function (el) {
        const v = job[el.dataset.key];
        if (el.type === "checkbox") el.checked = !!v; else if (String(el.value) !== String(v)) el.value = v;
    });
    document.querySelectorAll('input[name="edit"]').forEach(function (el) { el.checked = !!job.edits[el.value]; });
    const out = document.querySelector('input[name="out"][value="' + job.output + '"]');
    if (out) out.checked = true;
    if (block) block.setState({ text: job.text, family: job.textFamily, bold: job.textBold, italic: job.textItalic, size: job.textSize });
    updateDependent();
}
function updateDependent() {
    const usable = V.OUTPUT_EDITS[job.output];
    document.querySelectorAll('input[name="edit"]').forEach(function (el) {
        const off = usable.indexOf(el.value) < 0;
        el.disabled = busy || off;
        el.nextElementSibling.classList.toggle("opacity-50", off);
    });
    document.querySelectorAll("[data-edit]").forEach(function (el) { el.classList.toggle("d-none", !job.edits[el.dataset.edit] || usable.indexOf(el.dataset.edit) < 0); });
    document.querySelectorAll("[data-out]").forEach(function (el) { el.classList.toggle("d-none", el.dataset.out !== job.output); });
    const unused = Object.keys(V.EDITS).filter(function (k) { return job.edits[k] && usable.indexOf(k) < 0; });
    $("editNote").textContent = unused.length ? t("hint.notApplied", { out: t("out." + job.output), list: unused.map(function (k) { return t("op." + k); }).join(", ") }) : "";
    $("editNote").classList.toggle("d-none", !unused.length);
    $("captionCard").classList.toggle("d-none", !(job.edits.text && usable.indexOf("text") >= 0));
    $("speedOut").textContent = String(job.speed).replace(/\.0+$/, "") + "×";
    const pct = function (v) { return Math.round(v * 100) + "%"; };
    $("wmSizeOut").textContent = job.watermarkSize + "%"; $("wmOpacityOut").textContent = pct(job.watermarkOpacity);
    $("stVolOut").textContent = pct(job.soundtrackVolume); $("origVolOut").textContent = pct(job.originalVolume);
    const thumb = $("wmThumb");
    if (job.watermark) { if (thumb.getAttribute("src") !== job.watermark) thumb.src = job.watermark; } else thumb.removeAttribute("src");
    thumb.classList.toggle("d-none", !job.watermark);
    $("stName").textContent = soundFile ? soundFile.name + " · " + sizeText(soundFile.size) : t("st.none");
    $("boxColorWrap").classList.toggle("d-none", !job.textBox);
    const noAudio = info && !info.hasAudio;
    $("audioWarn").classList.toggle("d-none", !(noAudio && job.output === "audio" && !(job.edits.soundtrack && soundFile)));
    $("runBtn").disabled = !file || busy;
    updatePreview();
}
/* "Caption + Filter → GIF": the edits that apply and what the result is saved as */
function jobLabel() {
    const on = V.activeEdits(job);
    return (on.length ? on.map(function (k) { return t("op." + k); }).join(" + ") : t("op.none")) + " → " + t("out." + job.output);
}
function toggle(group, type, value, icon, text) {
    const col = h("div", "col");
    const input = h("input", "btn-check"); input.type = type; input.name = group; input.id = group + "-" + value; input.value = value; input.autocomplete = "off";
    const label = h("label", "btn btn-outline-secondary ve-op w-100 h-100 d-flex flex-column align-items-center gap-1 py-2 small");
    label.htmlFor = input.id;
    const i = h("i", "bi bi-" + icon + " fs-5"); i.setAttribute("aria-hidden", "true");
    label.append(i, h("span", "", text));
    col.append(input, label);
    return col;
}
function buildOps() {
    const edits = $("editGrid"), outs = $("outGrid");
    edits.innerHTML = ""; outs.innerHTML = "";
    Object.keys(V.EDITS).forEach(function (k) { edits.appendChild(toggle("edit", "checkbox", k, V.EDITS[k].icon, t("op." + k))); });
    Object.keys(V.OUTPUTS).forEach(function (k) { outs.appendChild(toggle("out", "radio", k, V.OUTPUTS[k].icon, t("out." + k))); });
}

/* ----- the preview of the edits: a CSS filter like the frame filter, the caption over the picture, the speed ----- */
const CSS_FILTERS = { gray: "grayscale(1)", sepia: "sepia(1)", bright: "brightness(1.12)", contrast: "contrast(1.35)", invert: "invert(1)", blur: "blur({b}px)", sharpen: "contrast(1.08) saturate(1.05)", vignette: "none" };
let previewFont = { key: "", name: "" };
function pictureRect() {
    const v = $("preview"), W = v.clientWidth, H = v.clientHeight, vw = v.videoWidth || 16, vh = v.videoHeight || 9;
    const s = Math.min(W / vw, H / vh), w = vw * s, hh = vh * s;
    return { left: v.offsetLeft + (W - w) / 2, top: v.offsetTop + (H - hh) / 2, width: w, height: hh };
}
function place(el, r) { el.style.left = r.left + "px"; el.style.top = r.top + "px"; el.style.width = r.width + "px"; el.style.height = r.height + "px"; }
function updatePreview() {
    const v = $("preview");
    if (!v) return;
    const usable = V.OUTPUT_EDITS[job.output], on = function (k) { return job.edits[k] && usable.indexOf(k) >= 0; };
    const r = pictureRect();
    v.style.filter = on("filter") ? CSS_FILTERS[job.filter].replace("{b}", String(Math.max(1, Math.round(r.height / 120)))) : "";
    const vig = $("vigPrev");
    vig.classList.toggle("d-none", !(on("filter") && job.filter === "vignette"));
    place(vig, r);
    v.playbackRate = on("speed") ? job.speed : 1;
    $("previewNote").classList.toggle("d-none", !(on("rotate") || on("resize")));
    const wm = $("wmPrev"), showWm = on("watermark") && !!job.watermark;
    wm.classList.toggle("d-none", !showWm);
    if (showWm) {
        if (wm.getAttribute("src") !== job.watermark) { wm.onload = updatePreview; wm.src = job.watermark; }
        if (wm.naturalWidth) {
            const q = V.watermarkRect(r.width, r.height, { size: job.watermarkSize, pos: job.watermarkPos }, wm.naturalWidth, wm.naturalHeight);
            place(wm, { left: r.left + q.x, top: r.top + q.y, width: q.w, height: q.h });
            wm.style.opacity = job.watermarkOpacity;
        }
    }
    const cap = $("capPrev"), show = on("text") && job.text.trim() !== "";
    cap.classList.toggle("d-none", !show);
    if (!show) return;
    place(cap, r);
    const px = Math.max(8, Math.round(r.height * job.textSize / 100)), span = cap.firstElementChild;
    cap.style.justifyContent = job.textPos === "top" ? "flex-start" : job.textPos === "center" ? "center" : "flex-end";
    cap.style.padding = (r.height * 0.06 - px * 0.35) + "px 0";
    cap.style.fontSize = px + "px";
    span.textContent = job.text;
    span.style.color = job.textColor;
    span.style.background = job.textBox ? hexAlpha(job.boxColor, 0.55) : "transparent";
    const key = job.textFamily + "|" + job.textBold + "|" + job.textItalic;
    if (previewFont.key === key) span.style.fontFamily = "\"" + previewFont.name + "\", sans-serif";
    else {
        previewFont = { key: key, name: "" };
        V.fontFor(job.textFamily, job.textBold, job.textItalic).then(function (f) {
            if (previewFont.key !== key) return;
            previewFont.name = f.name; span.style.fontFamily = "\"" + f.name + "\", sans-serif";
        }).catch(function () {});
    }
}
function hexAlpha(hex, a) { const n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; }
function option(value, text) { const o = h("option", "", text); o.value = value; return o; }
function buildSelects() {
    const fill = function (id, list, label) { const s = $(id); s.innerHTML = ""; list.forEach(function (v) { s.appendChild(option(v, label(v))); }); };
    fill("format", V.FORMATS, function (v) { return t("fmt." + v); });
    fill("audioFormat", V.AUDIO_FORMATS, function (v) { return t("afmt." + v); });
    fill("gifWidth", V.GIF_WIDTHS, function (v) { return v + " " + t("unit.px"); });
    fill("gifFps", V.GIF_FPS, function (v) { return String(v); });
    fill("height", V.HEIGHTS, function (v) { return v + "p"; });
    fill("rotate", V.ROTATIONS, function (v) { return t("rot." + v); });
    fill("filter", Object.keys(V.FILTERS), function (v) { return t("flt." + v); });
    fill("textPos", V.TEXT_POSITIONS, function (v) { return t("pos." + v); });
    fill("watermarkPos", V.WATERMARK_POSITIONS, function (v) { return t("wmpos." + v); });
}

/* ----- the video ----- */
function duration() { return info && info.duration > 0 ? info.duration : 0; }
async function openFile(f) {
    if (!f) return;
    if (!/^video\//.test(f.type) && !/\.(mp4|m4v|webm|mov|mkv|avi|ogv|3gp|mpg|mpeg|ts|wmv|flv)$/i.test(f.name)) {
        status("warning", t("warn.notVideo")); log("error", t("warn.notVideo")); return;
    }
    file = f; info = null; clearResult();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(f);
    const v = $("preview");
    v.src = previewUrl;
    $("emptyState").classList.add("d-none"); $("editorState").classList.remove("d-none");
    status("", "");
    renderFileInfo();
    log("action", t("logOpened", { name: f.name, size: sizeText(f.size) }));
    // the browser's own length first (may be missing: Infinity for a MediaRecorder WebM), then ffprobe
    const fromElement = await new Promise(function (res) {
        if (v.readyState >= 1) return res(v.duration);
        const done = function () { v.removeEventListener("loadedmetadata", done); v.removeEventListener("error", fail); res(v.duration); };
        const fail = function () { v.removeEventListener("loadedmetadata", done); v.removeEventListener("error", fail); res(NaN); };
        v.addEventListener("loadedmetadata", done); v.addEventListener("error", fail);
    });
    info = { duration: isFinite(fromElement) && fromElement > 0 ? fromElement : 0, hasAudio: true, width: v.videoWidth, height: v.videoHeight, probed: false };
    job = V.normalize(Object.assign({}, job, { in: 0, out: info.duration }), info.duration);
    writeFields(); drawTimeline(); renderFileInfo();
    if (app) app.reset(); changed();
    probe();
}
async function probe() {
    const f = file;
    $("probeNote").classList.remove("d-none");
    try {
        const p = await engine.probe(f, { onLog: engineLine });
        if (f !== file) return;
        const hadLength = info.duration > 0;
        info = Object.assign(info, { hasAudio: p.hasAudio, probed: true, width: p.width || info.width, height: p.height || info.height });
        if (!hadLength && p.duration > 0) { info.duration = p.duration; job = V.normalize(Object.assign({}, job, { in: 0, out: p.duration }), p.duration); writeFields(); drawTimeline(); }
        if (!p.hasVideo) log("hint", t("logNoVideo"));
    } catch (e) {
        log("error", t("err.probe") + " " + errText(e));
    } finally {
        if (f === file) { $("probeNote").classList.add("d-none"); renderFileInfo(); updateDependent(); }
    }
}
function renderFileInfo() {
    const box = $("fileInfo"); box.innerHTML = "";
    if (!file) { box.appendChild(h("div", "text-secondary small", t("file.none"))); return; }
    const rows = [[t("file.name"), file.name], [t("file.size"), sizeText(file.size)]];
    if (info && info.duration) rows.push([t("file.duration"), V.timecode(info.duration)]);
    if (info && info.width) rows.push([t("file.frame"), info.width + " × " + info.height]);
    if (info && info.probed) rows.push([t("file.sound"), info.hasAudio ? t("yes") : t("no")]);
    const dl = h("dl", "row small mb-0");
    rows.forEach(function (r) { dl.append(h("dt", "col-5 fw-normal text-secondary", r[0]), h("dd", "col-7 mb-1 text-break", r[1])); });
    box.appendChild(dl);
}

/* ----- the timeline ----- */
function drawTimeline() {
    const d = duration(), rIn = $("rIn"), rOut = $("rOut");
    rIn.max = rOut.max = d || 1;
    rIn.value = job.in; rOut.value = job.out;
    const a = d ? job.in / d * 100 : 0, b = d ? job.out / d * 100 : 100;
    $("tlRegion").style.insetInlineStart = a + "%";
    $("tlRegion").style.width = Math.max(0, b - a) + "%";
    // the handle that is pushed against the other one stays on top, so both can always be grabbed
    rIn.classList.toggle("ve-top", job.in > d / 2);
    if (document.activeElement !== $("tcIn")) $("tcIn").value = V.timecode(job.in);
    if (document.activeElement !== $("tcOut")) $("tcOut").value = V.timecode(job.out);
    $("tcDur").textContent = V.timecode(job.out - job.in);
    drawPlayhead();
}
function drawPlayhead() {
    const d = duration(), v = $("preview");
    $("tlPlayhead").style.insetInlineStart = (d ? Math.min(1, v.currentTime / d) * 100 : 0) + "%";
}
function setRange(a, b, record) {
    job = V.normalize(Object.assign({}, job, { in: a, out: b }), duration());
    drawTimeline();
    if (record) snapshot(); else scheduleSnapshot();
}
let playToOut = false;

/* ----- processing ----- */
function setProgress(p, label) {
    $("progressWrap").classList.remove("d-none");
    const pct = Math.round(p * 100);
    $("progressBar").style.width = pct + "%";
    $("progressBar").parentElement.setAttribute("aria-valuenow", String(pct));
    $("progressPct").textContent = pct + "%";
    if (label) $("progressLabel").textContent = label;
}
function setBusy(on) {
    busy = on;
    $("runBtn").classList.toggle("d-none", on); $("cancelBtn").classList.toggle("d-none", !on);
    document.querySelectorAll("#editGrid input, #outGrid input, [data-key]").forEach(function (el) { el.disabled = on; });
    updateDependent();
}
async function run() {
    if (!file || busy) return;
    job = readFields();
    const usable = V.OUTPUT_EDITS[job.output], on = function (k) { return job.edits[k] && usable.indexOf(k) >= 0; };
    if (job.output === "audio" && info && info.probed && !info.hasAudio && !(on("soundtrack") && soundFile)) { status("warning", t("err.noAudio")); log("error", t("err.noAudio")); return; }
    if (on("watermark") && !job.watermark) { clearResult(); status("warning", t("err.noWatermark")); log("error", t("err.noWatermark")); $("wmBtn").focus(); return; }
    if (on("soundtrack") && !soundFile) { clearResult(); status("warning", t("err.noSoundtrack")); log("error", t("err.noSoundtrack")); $("stBtn").focus(); return; }
    if (job.edits.text && job.output !== "audio" && !job.text.trim()) {
        clearResult(); status("warning", t("err.noText")); log("error", t("err.noText"));
        const field = document.querySelector("#captionCard textarea, #captionCard input[type=text]");
        if (field) { field.classList.add("is-invalid"); field.focus(); field.addEventListener("input", function () { field.classList.remove("is-invalid"); }, { once: true }); }
        $("veStatus").scrollIntoView({ block: "nearest", behavior: "smooth" });
        return;
    }
    setBusy(true); status("", ""); clearResult();
    const started = performance.now();
    setProgress(0, engine.loaded ? t("prog.working") : t("prog.engine"));
    log("action", t("logRun", { op: jobLabel(), a: V.timecode(job.in), b: V.timecode(job.out) }));
    try {
        await engine.load();
        setProgress(0, t("prog.working"));
        const r = await engine.run(file, job, {
            hasAudio: !(info && info.probed && !info.hasAudio), frameHeight: info ? info.height : 0, soundtrack: soundFile,
            onLog: engineLine,
            onProgress: function (p) { setProgress(p, t("prog.working")); }
        });
        showResult(r);
        setProgress(1, t("prog.done"));
        log("action", t("logDone", { name: r.name, size: sizeText(r.blob.size), sec: ((performance.now() - started) / 1000).toFixed(1) }));
    } catch (e) {
        if (e && e.cancelled) { setProgress(0, t("prog.cancelled")); log("hint", t("logCancelled")); }
        else { setProgress(0, t("prog.failed")); runError(t("err.run") + " " + errText(e)); log("error", t("err.run") + " " + errText(e)); }
    } finally {
        setBusy(false); renderEngineLog();
    }
}
function cancel() {
    if (!busy) return;
    engine.terminate();     // stops the job at once; it rejects with .cancelled
    log("action", t("logCancel"));
}
function clearResult() {
    runError("");
    $("resultMedia").querySelectorAll("video, audio, img").forEach(function (m) { m.removeAttribute("src"); if (m.load) m.load(); });   // let go of the file before its address is freed
    $("resultBlock").classList.add("d-none"); $("resultMedia").innerHTML = "";
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    result = null; resultUrl = null;
    $("exportResultBtn").disabled = true;
}
function showResult(r) {
    clearResult();
    result = r; resultUrl = URL.createObjectURL(r.blob);
    let media;
    if (/^video\//.test(r.mime)) { media = h("video", "w-100 rounded bg-black d-block"); media.controls = true; media.playsInline = true; }
    else if (/^audio\//.test(r.mime)) { media = h("audio", "w-100"); media.controls = true; }
    else { media = h("img", "img-fluid rounded d-block mx-auto"); media.alt = r.name; }
    media.id = "resultEl"; media.src = resultUrl;
    $("resultMedia").appendChild(media);
    $("resultName").textContent = r.name;
    $("resultSize").textContent = sizeText(r.blob.size);
    const codecs = codecText(r.codecs);
    if ($("resultCodecs")) $("resultCodecs").textContent = codecs ? " · " + codecs : "";
    $("resultBlock").classList.remove("d-none");
    $("exportResultBtn").disabled = false;
    $("resultBlock").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function downloadResult() {
    if (!result) return;
    saveFile(result.blob, result.name);
    log("action", t("logDownload", { name: result.name }));
}

/* ----- project ----- */
/* the project file of this page: { app, version, source (the video's name), job } */
function buildProject() { return { app: APP.name, version: APP.version, source: file ? file.name : "", job: job }; }
function parseProject(data) {
    if (!data || typeof data.job !== "object") return null;
    if (data.source && (!file || file.name !== data.source)) log("hint", t("logImportSource", { name: data.source }));
    return data.job;
}
function getWork() {
    return { job: job, file: file && file.size <= AUTOSAVE_FILE_LIMIT ? file : null, fileName: file ? file.name : "", fileType: file ? file.type : "",
        soundtrack: soundFile && soundFile.size <= AUTOSAVE_FILE_LIMIT ? soundFile : null, soundtrackType: soundFile ? soundFile.type : "" };
}
async function restoreWork(saved) {
    if (!saved) return;
    if (saved.file) {
        const f = saved.file instanceof File ? saved.file : new File([saved.file], saved.fileName || "video.mp4", { type: saved.fileType || saved.file.type || "video/mp4" });
        await openFile(f);
    } else if (saved.fileName) log("hint", t("logRestoreNoFile", { name: saved.fileName }));
    if (saved.soundtrack) soundFile = saved.soundtrack instanceof File ? saved.soundtrack : new File([saved.soundtrack], (saved.job && saved.job.soundtrackName) || "sound", { type: saved.soundtrackType || saved.soundtrack.type || "" });
    if (saved.job) applyJob(saved.job);
    log("action", t("logRestored"));
}

/* ----- caption block ----- */
async function mountCaption() {
    block = await mountTextFont($("captionTextFont"), {
        data: V.captionTextFontData,
        value: { text: job.text, family: job.textFamily, bold: job.textBold, italic: job.textItalic, size: job.textSize },
        size: { min: 2, max: 30, step: 1, unit: t("unit.pctFrame") },
        hide: ["underline", "letterSpacing", "lineHeight"],
        extra: $("captionExtra"),
        onInput: function (st) { job = V.normalize(Object.assign({}, job, { text: st.text, textFamily: st.family, textBold: st.bold, textItalic: st.italic, textSize: st.size }), duration()); updatePreview(); scheduleSnapshot(); },
        onChange: function () { snapshot(); },
        onUpload: function (f, name) { log("action", t("logFontUploaded", { name: name })); }
    });
    const ta = block.root.querySelector(".tf-text");
    if (ta) { ta.rows = 2; ta.placeholder = t("ph.caption"); ta.maxLength = 300; }
}

/* ----- texts the page sets itself (App-Kit fills data-i18n / data-i18n-title) ----- */
function ownTexts() {
    document.querySelectorAll("[data-i18n-title]").forEach(function (el) { if (el.textContent.trim()) el.removeAttribute("aria-label"); else el.setAttribute("aria-label", t(el.getAttribute("data-i18n-title"))); });   // a name only for an icon button: visible text names the rest
    document.querySelectorAll("[data-i18n-ph]").forEach(function (el) { el.placeholder = t(el.getAttribute("data-i18n-ph")); });
    const ta = block && block.root.querySelector(".tf-text");
    if (ta) ta.placeholder = t("ph.caption");
    buildOps(); buildSelects(); writeFields(); renderFileInfo(); renderEngineLog();
}

/* ----- wiring ----- */
function wire() {
    $("openBtn").addEventListener("click", function () { $("fileInput").click(); });
    $("emptyOpenBtn").addEventListener("click", function () { $("fileInput").click(); });
    $("fileInput").addEventListener("change", function () { const f = this.files[0]; this.value = ""; if (f) openFile(f); });
    const drop = $("olResult");   // a file dropped on the Result card opens
    ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("border-primary"); }); });
    ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("border-primary"); }); });
    drop.addEventListener("drop", function (e) { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) openFile(f); });

    $("editGrid").addEventListener("change", function () { job = readFields(); updateDependent(); snapshot(); log("action", t("logOp", { op: jobLabel() })); });
    $("outGrid").addEventListener("change", function () { job = readFields(); updateDependent(); snapshot(); log("action", t("logOp", { op: jobLabel() })); });
    fields().forEach(function (el) {
        el.addEventListener("input", function () { job = readFields(); updateDependent(); scheduleSnapshot(); });
        el.addEventListener("change", function () { job = readFields(); updateDependent(); snapshot(); });
    });

    const v = $("preview");
    v.addEventListener("timeupdate", function () {
        drawPlayhead();
        if (playToOut && v.currentTime >= job.out - 0.02) { v.pause(); playToOut = false; v.currentTime = job.out; }
    });
    v.addEventListener("pause", function () { playToOut = false; });
    v.addEventListener("loadedmetadata", updatePreview);
    if (window.ResizeObserver) new ResizeObserver(updatePreview).observe(v);
    $("rIn").addEventListener("input", function () { setRange(Math.min(+this.value, job.out - 0.1), job.out); v.currentTime = job.in; });
    $("rOut").addEventListener("input", function () { setRange(job.in, Math.max(+this.value, job.in + 0.1)); v.currentTime = job.out; });
    ["rIn", "rOut"].forEach(function (id) { $(id).addEventListener("change", function () { snapshot(); }); });
    ["tcIn", "tcOut"].forEach(function (id) {
        $(id).addEventListener("change", function () {
            const s = V.parseTimecode(this.value);
            if (!isFinite(s)) { this.classList.add("is-invalid"); return; }
            this.classList.remove("is-invalid");
            if (id === "tcIn") setRange(Math.min(s, job.out - 0.1), job.out, true); else setRange(job.in, Math.max(s, job.in + 0.1), true);
            this.value = V.timecode(id === "tcIn" ? job.in : job.out);     // the field shows the time as it was taken
        });
    });
    $("setIn").addEventListener("click", function () { setRange(Math.min(v.currentTime, job.out - 0.1), job.out, true); log("action", t("logIn", { t: V.timecode(job.in) })); });
    $("setOut").addEventListener("click", function () { setRange(job.in, Math.max(v.currentTime, job.in + 0.1), true); log("action", t("logOut", { t: V.timecode(job.out) })); });
    $("playSel").addEventListener("click", function () { v.currentTime = job.in; playToOut = true; const p = v.play(); if (p && p.catch) p.catch(function () {}); });
    $("wholeBtn").addEventListener("click", function () { setRange(0, duration(), true); });

    // the watermark picture (kept in the job as a data URL: undo and the project file keep it) and the soundtrack file
    $("wmBtn").addEventListener("click", function () { $("wmFile").click(); });
    $("wmFile").addEventListener("change", async function () {
        const f = this.files[0]; this.value = ""; if (!f) return;
        const src = await new Promise(function (ok, bad) { const r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = bad; r.readAsDataURL(f); }).catch(function () { return ""; });
        if (!src) { status("danger", t("err.wmRead")); log("error", t("err.wmRead")); return; }
        job = V.normalize(Object.assign({}, job, { watermark: src, edits: Object.assign({}, job.edits, { watermark: true }) }), duration());
        writeFields(); snapshot(); status("", ""); log("action", t("logWatermark", { name: f.name }));
    });
    $("stBtn").addEventListener("click", function () { $("stFile").click(); });
    $("stFile").addEventListener("change", function () {
        const f = this.files[0]; this.value = ""; if (!f) return;
        soundFile = f;
        job = V.normalize(Object.assign({}, job, { soundtrackName: f.name, edits: Object.assign({}, job.edits, { soundtrack: true }) }), duration());
        writeFields(); snapshot(); status("", ""); log("action", t("logSoundtrack", { name: f.name }));
    });

    $("runBtn").addEventListener("click", run);
    $("cancelBtn").addEventListener("click", cancel);
    $("downloadBtn").addEventListener("click", downloadResult);
    $("exportResultBtn").addEventListener("click", downloadResult);
    // this page's own keys (undo / redo, Ctrl+J… come from App-Kit): Ctrl+Enter runs, Ctrl+S saves the project, I / O set the range
    document.addEventListener("keydown", function (e) {
        const tag = (e.target && e.target.tagName) || "";
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target && e.target.isContentEditable);
        if (document.querySelector(".modal.show")) return;
        const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
        if (ctrl && k === "enter") { e.preventDefault(); run(); return; }
        if (typing) return;
        if (ctrl && k === "s") { e.preventDefault(); app.exportProject(); }
        else if (!ctrl && file && k === "i") { e.preventDefault(); $("setIn").click(); }
        else if (!ctrl && file && k === "o") { e.preventDefault(); $("setOut").click(); }
    });
    window.addEventListener("beforeunload", function () { if (previewUrl) URL.revokeObjectURL(previewUrl); if (resultUrl) URL.revokeObjectURL(resultUrl); });
}

let started = null;
function init(options) {
    if (started) return started;
    const o = options || {};
    started = (async function () {
        injectOwnCss();
        app = await createApp({
            slug: "video-editor", name: APP.name, version: APP.version, base: new URL("./", import.meta.url), lang: o.lang || "en",
            template: o.template || new URL("./video-editor_tpl.html", import.meta.url), mount: o.mount,
            state: { get: function () { return job; }, set: applyJob },
            project: { name: function () { return (file ? V.baseName(file.name) : "video") + "-project.json"; }, build: buildProject, parse: parseProject },
            keys: { exported: "logExport", imported: "logImport", importError: "err.import" },
            work: { get: getWork, restore: restoreWork },                // the autosave keeps the video too (up to a size)
            journal: { copyExtra: function () { return ffLog.length ? ffLog.join("\n") : ""; } },
            beforeUndo: function () { if (snapTimer) snapshot(); },
            ownKeys: ["KeyS"],
            onText: ownTexts
        });
        app.journal.onClear(function () { ffLog = []; renderEngineLog(); });
        $("journalModal").addEventListener("show.bs.modal", renderEngineLog);
        wire();
        autoEnhance({ colors: V.listNamedColors, texts: V.namedColorTexts });
        await mountCaption();
        drawTimeline();
        app.reset();
        return app;
    })();
    return started;
}

const VideoEditorUI = Object.assign({ init: init }, VideoEditor);
export default VideoEditorUI;
export { init };
export * from "./video-editor.js";
