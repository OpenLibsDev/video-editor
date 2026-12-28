import { useEffect, useRef, useState } from "react";
import VideoEditor from "@openlibsdev/video-editor";

export default function VideoTrim({ from = 0.5, to = 2 }) {
  const engine = useRef(null);
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [out, setOut] = useState(null);   // { name, blob }
  const [url, setUrl] = useState(null);

  // one engine for the component's life; stop its worker when it goes away
  useEffect(() => {
    engine.current = VideoEditor.createEngine();
    return () => { engine.current.terminate(); engine.current = null; };
  }, []);

  // cut the file from "from" to "to" (seconds)
  useEffect(() => {
    if (!file) return;
    let live = true;
    setOut(null);
    (async () => {
      const e = engine.current;
      const info = await e.probe(file);   // { duration, width, height, hasAudio, ... }
      const job = VideoEditor.normalize({ op: "trim", in: from, out: Math.min(to, info.duration) }, info.duration);
      const result = await e.run(file, job, { hasAudio: info.hasAudio, onProgress: p => live && setProgress(p) });
      if (live) setOut({ name: result.name, blob: result.blob });
    })();
    return () => { live = false; };
  }, [file, from, to]);

  // a URL for the link and the player, freed when the result changes
  useEffect(() => {
    if (!out) return;
    const u = URL.createObjectURL(out.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [out]);

  return (
    <>
      <input type="file" accept="video/*" onChange={e => setFile(e.target.files[0] || null)} />
      {file && !out && progress !== null && <p>{Math.round(progress * 100)}%</p>}
      {out && url && (
        <p>
          <a href={url} download={out.name}>{out.name}</a> · {out.blob.size} bytes<br />
          <video controls src={url} style={{ maxWidth: "100%" }} />
        </p>
      )}
    </>
  );
}
