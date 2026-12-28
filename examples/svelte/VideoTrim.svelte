<script>
  import VideoEditor from "@openlibsdev/video-editor";

  let { from = 0.5, to = 2 } = $props();
  let file = $state(null);
  let progress = $state(null);
  let out = $state(null);   // { name, blob }

  // one engine for the component's life; stop its worker when it goes away
  const engine = VideoEditor.createEngine();
  $effect(() => () => engine.terminate());

  // cut the file from "from" to "to" (seconds)
  $effect(() => {
    const f = file, a = from, b = to;
    if (!f) return;
    let live = true;
    out = null;
    (async () => {
      const info = await engine.probe(f);   // { duration, width, height, hasAudio, ... }
      const job = VideoEditor.normalize({ op: "trim", in: a, out: Math.min(b, info.duration) }, info.duration);
      const result = await engine.run(f, job, { hasAudio: info.hasAudio, onProgress: p => { if (live) progress = p; } });
      if (live) out = { name: result.name, blob: result.blob };
    })();
    return () => { live = false; };
  });

  // a URL for the link and the player, freed when the result changes
  let url = $derived(out && URL.createObjectURL(out.blob));
  $effect(() => {
    const u = url;
    return () => u && URL.revokeObjectURL(u);
  });
</script>

<input type="file" accept="video/*" onchange={e => (file = e.target.files[0] || null)} />
{#if file && !out && progress !== null}
  <p>{Math.round(progress * 100)}%</p>
{/if}
{#if out}
  <p>
    <a href={url} download={out.name}>{out.name}</a> · {out.blob.size} bytes<br />
    <!-- svelte-ignore a11y_media_has_caption (a cut of the user's own file has no captions) -->
    <video controls src={url} style="max-width: 100%"></video>
  </p>
{/if}
