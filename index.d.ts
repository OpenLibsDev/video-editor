// Type definitions for @openlibsdev/video-editor 1.1.0: the library (src/video-editor.js).
// Made from the library's own exports. Documentation: https://openlibs.dev/en/lib/video-editor/

/** What createEngine() returns (VideoEditor.createEngine()). */
export interface VideoEditorInstance {
  /** Prepares the engine in advance (otherwise the first call does it). */
  load: () => Promise<any>;
  /** Whether the engine is ready. */
  loaded: boolean;
  /** Reads a file: duration, size, codecs and whether it has sound and picture. */
  probe: (file?: any, opts?: any) => Promise<any>;
  /** Processes a file by a job and returns {blob, name, mime, ext, plan, codecs}. Options: hasAudio, frameHeight, onProgress, onLog, signal; soundtrack: the sound file for the soundtrack edit. */
  run: (file?: any, job?: any, opts?: any) => Promise<any>;
  /** Stops the current job. */
  terminate: () => any;
  [member: string]: any;
}

/** Video editing in the browser on WebCodecs: trim, convert to MP4, WebM or MKV, make a GIF, extract the sound, change speed, size, rotation, apply filters and add captions. The file never leaves the computer and no codec is downloaded. */
declare const VideoEditor: {
  /** Name, version and release date of the library: {name, version, created}. */
  readonly APP: { readonly name: string; readonly version: string; readonly created?: string; readonly [key: string]: any };
  /** Audio codecs tried in order of preference for each container. */
  readonly AUDIO_CODECS: Record<string, any>;
  /** Output sound formats. */
  readonly AUDIO_FORMATS: readonly any[];
  /** Default values of every job field. */
  readonly DEFAULTS: Record<string, any>;
  /** The edits a job can combine: resize, rotate, filter, text, watermark, speed, mute, soundtrack. */
  readonly EDITS: Record<string, any>;
  /** Picture filters: grayscale, sepia, brighter, contrast, invert, blur, sharpen, vignette. */
  readonly FILTERS: Record<string, any>;
  /** Output video containers. */
  readonly FORMATS: readonly any[];
  /** Frame rates offered for a GIF. */
  readonly GIF_FPS: readonly any[];
  /** Widths offered for a GIF, in pixels. */
  readonly GIF_WIDTHS: readonly any[];
  /** Frame heights offered for resizing, in pixels (the video is never enlarged). */
  readonly HEIGHTS: readonly any[];
  /** MIME type of each output extension. */
  readonly MIME: Record<string, any>;
  /** The operations: trim, convert, gif, audio, speed, resize, rotate, filter, text. A job of version 1.0 with one op still works. */
  readonly OPS: Record<string, any>;
  /** What the result is saved as: video, gif, audio. */
  readonly OUTPUTS: Record<string, any>;
  /** Which edits each output takes. */
  readonly OUTPUT_EDITS: Record<string, any>;
  /** Rotations and flips: cw, ccw, 180, hflip, vflip. */
  readonly ROTATIONS: readonly any[];
  /** Positions of a caption: top, center, bottom. */
  readonly TEXT_POSITIONS: readonly any[];
  /** Video codecs tried in order of preference for each container. */
  readonly VIDEO_CODECS: Record<string, any>;
  /** Positions of a watermark: topLeft, topRight, bottomLeft, bottomRight, center. */
  readonly WATERMARK_POSITIONS: readonly any[];
  /** The edits of a job that apply to its output. */
  readonly activeEdits: (job?: any) => any;
  /** Applies a filter to an ImageData frame. */
  readonly applyFilter: (img?: any, name?: any) => any;
  /** File name without its extension, with characters not allowed in file names replaced. */
  readonly baseName: (name?: any) => any;
  /** Turns a job into a plan: what is decoded, changed and encoded, and the name and type of the result. */
  readonly buildJob: (job?: any, info?: any) => any;
  /** Font families available for captions. */
  readonly captionFamilies: () => any;
  /** Data for the caption's text and font block (font-forge's, limited to fonts usable for captions). */
  readonly captionTextFontData: Record<string, any>;
  /** Creates the processing engine; see its methods below. */
  readonly createEngine: () => VideoEditorInstance;
  /** Extension of a file name in lower case ("mp4" when there is none). */
  readonly extOf: (name?: any) => any;
  /** Finds a named color by its name in the given language ("dark blue" → #00008b). */
  readonly findNamedColor: (text?: any, lang?: any) => Promise<any>;
  /** Browser font name of a family and style, loading it first. */
  readonly fontFor: (family?: any, bold?: any, italic?: any) => Promise<any>;
  /** Lists the named colors with their names in the given language. */
  readonly listNamedColors: (lang?: any) => Promise<any>;
  /** Mixes sound tracks ({channels, sampleRate, gain, fadeOut}) into one of the given length; used for the soundtrack. */
  readonly mixAudio: (tracks?: any, seconds?: any, sampleRate?: any) => any;
  /** Labels of the color field in the given language (the texts of the color picker), English for a missing language. */
  readonly namedColorTexts: (lang?: any) => Promise<any>;
  /** Checks a job and fills in defaults: {in, out, edits, output, format, speed, …}; the times are clamped to the video length. */
  readonly normalize: (job?: any, duration?: any) => any;
  /** "1:02.5" or "62.5" → seconds. */
  readonly parseTimecode: (text?: any) => any;
  /** File size as text ("12.4 MB"). */
  readonly sizeText: (bytes?: any, units?: any) => any;
  /** Changes the speed of sound without changing its pitch (WSOLA). */
  readonly stretchAudio: (channels?: any, sampleRate?: any, speed?: any) => any;
  /** Data for a text and font block: the font list, loading a font style, adding a font file, the block's labels in a language and the default values. */
  readonly textFontData: Record<string, any>;
  /** Seconds → "h:mm:ss.s". */
  readonly timecode: (sec?: any) => any;
  /** Where a watermark goes on a frame: {x, y, w, h} (size in % of the frame width). */
  readonly watermarkRect: (w?: any, h?: any, wm?: any, iw?: any, ih?: any) => any;
};
export default VideoEditor;

export declare const APP: typeof VideoEditor["APP"];
export declare const AUDIO_CODECS: typeof VideoEditor["AUDIO_CODECS"];
export declare const AUDIO_FORMATS: typeof VideoEditor["AUDIO_FORMATS"];
export declare const DEFAULTS: typeof VideoEditor["DEFAULTS"];
export declare const EDITS: typeof VideoEditor["EDITS"];
export declare const FILTERS: typeof VideoEditor["FILTERS"];
export declare const FORMATS: typeof VideoEditor["FORMATS"];
export declare const GIF_FPS: typeof VideoEditor["GIF_FPS"];
export declare const GIF_WIDTHS: typeof VideoEditor["GIF_WIDTHS"];
export declare const HEIGHTS: typeof VideoEditor["HEIGHTS"];
export declare const MIME: typeof VideoEditor["MIME"];
export declare const OPS: typeof VideoEditor["OPS"];
export declare const OUTPUTS: typeof VideoEditor["OUTPUTS"];
export declare const OUTPUT_EDITS: typeof VideoEditor["OUTPUT_EDITS"];
export declare const ROTATIONS: typeof VideoEditor["ROTATIONS"];
export declare const TEXT_POSITIONS: typeof VideoEditor["TEXT_POSITIONS"];
export declare const VIDEO_CODECS: typeof VideoEditor["VIDEO_CODECS"];
export declare const WATERMARK_POSITIONS: typeof VideoEditor["WATERMARK_POSITIONS"];
export declare const activeEdits: typeof VideoEditor["activeEdits"];
export declare const applyFilter: typeof VideoEditor["applyFilter"];
export declare const baseName: typeof VideoEditor["baseName"];
export declare const buildJob: typeof VideoEditor["buildJob"];
export declare const captionFamilies: typeof VideoEditor["captionFamilies"];
export declare const captionTextFontData: typeof VideoEditor["captionTextFontData"];
export declare const createEngine: typeof VideoEditor["createEngine"];
export declare const extOf: typeof VideoEditor["extOf"];
export declare const findNamedColor: typeof VideoEditor["findNamedColor"];
export declare const fontFor: typeof VideoEditor["fontFor"];
export declare const listNamedColors: typeof VideoEditor["listNamedColors"];
export declare const mixAudio: typeof VideoEditor["mixAudio"];
export declare const namedColorTexts: typeof VideoEditor["namedColorTexts"];
export declare const normalize: typeof VideoEditor["normalize"];
export declare const parseTimecode: typeof VideoEditor["parseTimecode"];
export declare const sizeText: typeof VideoEditor["sizeText"];
export declare const stretchAudio: typeof VideoEditor["stretchAudio"];
export declare const textFontData: typeof VideoEditor["textFontData"];
export declare const timecode: typeof VideoEditor["timecode"];
export declare const watermarkRect: typeof VideoEditor["watermarkRect"];
