<script setup>
import { onBeforeUnmount, ref, watch, watchEffect } from "vue";
import VideoEditor from "@openlibsdev/video-editor";

const props = defineProps({ from: { type: Number, default: 0.5 }, to: { type: Number, default: 2 } });
const file = ref(null);
const progress = ref(null);
const out = ref(null);   // { name, blob }
const url = ref(null);

// one engine for the component's life; stop its worker when it goes away
const engine = VideoEditor.createEngine();
onBeforeUnmount(() => engine.terminate());

// cut the file from "from" to "to" (seconds)
watchEffect(async onCleanup => {
  const f = file.value, { from, to } = props;
  if (!f) return;
  let live = true;
  onCleanup(() => { live = false; });
  out.value = null;
  const info = await engine.probe(f);   // { duration, width, height, hasAudio, ... }
  const job = VideoEditor.normalize({ op: "trim", in: from, out: Math.min(to, info.duration) }, info.duration);
  const result = await engine.run(f, job, { hasAudio: info.hasAudio, onProgress: p => { if (live) progress.value = p; } });
  if (live) out.value = { name: result.name, blob: result.blob };
});

// a URL for the link and the player, freed when the result changes
watch(out, (o, _, onCleanup) => {
  if (!o) return;
  const u = URL.createObjectURL(o.blob);
  url.value = u;
  onCleanup(() => URL.revokeObjectURL(u));
});
</script>

<template>
  <input type="file" accept="video/*" @change="file = $event.target.files[0] || null" />
  <p v-if="file && !out && progress !== null">{{ Math.round(progress * 100) }}%</p>
  <p v-if="out && url">
    <a :href="url" :download="out.name">{{ out.name }}</a> · {{ out.blob.size }} bytes<br />
    <video controls :src="url" style="max-width: 100%" />
  </p>
</template>
