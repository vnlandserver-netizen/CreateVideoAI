const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");

function load(relativePath) {
  const sourcePath = path.join(root, relativePath);
  const source = fs.readFileSync(sourcePath, "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", js)((request) => require(request), mod, mod.exports);
  return mod.exports;
}

(async () => {
  const { createStoredZip, crc32 } = load("lib/zip-store.ts");
  const { encodeAudioBufferToWav } = load("lib/wav-encoder.ts");
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926, "CRC-32 must match the standard test vector");

  const content = new Blob(["frame-data"]);
  const zip = await createStoredZip([
    { name: "frames/frame_000001.png", blob: content },
    { name: "manifest.json", blob: new Blob(["{}"], { type: "application/json" }) }
  ], new Date("2026-01-02T03:04:06Z"));
  const bytes = new Uint8Array(await zip.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50, "ZIP must begin with a local file header");
  assert.equal(view.getUint16(8, true), 0, "already-compressed frames must use STORE method");
  const firstNameLength = view.getUint16(26, true);
  const firstSize = view.getUint32(22, true);
  const firstName = new TextDecoder().decode(bytes.slice(30, 30 + firstNameLength));
  assert.equal(firstName, "frames/frame_000001.png");
  const firstPayload = bytes.slice(30 + firstNameLength, 30 + firstNameLength + firstSize);
  assert.equal(new TextDecoder().decode(firstPayload), "frame-data");
  assert.equal(view.getUint32(14, true), crc32(firstPayload), "local header CRC must match its payload");
  const eocdOffset = bytes.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50, "ZIP must include an end-of-central-directory record");
  assert.equal(view.getUint16(eocdOffset + 10, true), 2, "ZIP central directory must include both entries");
  await assert.rejects(() => createStoredZip([{ name: "../escape.txt", blob: new Blob(["x"]) }]), /unsafe segment/);
  await assert.rejects(() => createStoredZip([{ name: "folder\\..\\escape.txt", blob: new Blob(["x"]) }]), /unsafe segment/);
  await assert.rejects(() => createStoredZip([{ name: "bad\u0000name.txt", blob: new Blob(["x"]) }]), /control character/);
  await assert.rejects(() => createStoredZip([{ name: "same.txt", blob: new Blob(["x"]) }], new Date("invalid")), /valid Date/);
  await assert.rejects(() => createStoredZip([
    { name: "same.txt", blob: new Blob(["a"]) },
    { name: "same.txt", blob: new Blob(["b"]) }
  ]), /duplicate entry/);
  await assert.rejects(() => createStoredZip([{ name: "bad.txt", blob: "not a blob" }]), /must contain a Blob/);

  const audio = {
    numberOfChannels: 2,
    length: 2,
    sampleRate: 48000,
    getChannelData(channel) { return channel === 0 ? new Float32Array([-1, 0.5]) : new Float32Array([1, -0.5]); }
  };
  const wav = encodeAudioBufferToWav(audio);
  const wavBytes = new Uint8Array(await wav.arrayBuffer());
  const wavView = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  assert.equal(new TextDecoder().decode(wavBytes.slice(0, 4)), "RIFF");
  assert.equal(new TextDecoder().decode(wavBytes.slice(8, 12)), "WAVE");
  assert.equal(wavView.getUint16(22, true), 2);
  assert.equal(wavView.getUint32(24, true), 48000);
  assert.equal(wavView.getUint16(34, true), 16);
  assert.equal(wavView.getInt16(44, true), -32768);
  assert.equal(wavView.getInt16(46, true), 32767);
  assert.equal(wavView.getInt16(48, true), 16384);
  assert.equal(wavView.getInt16(50, true), -16384);
  assert.throws(() => encodeAudioBufferToWav({ ...audio, numberOfChannels: 3 }), /one or two channels/);
  assert.throws(() => encodeAudioBufferToWav({ ...audio, getChannelData: () => new Float32Array(1) }), /shorter than the declared frame count/);

  const timeline = fs.readFileSync(path.join(root, "components/audio-timeline.tsx"), "utf8");
  assert.doesNotMatch(timeline, /session-only; re-import it after reloading/i, "audio persistence UI must not claim that all audio is session-only");
  assert.match(timeline, /IndexedDB is available/i, "audio timeline must explain browser autosave and portable project audio");
  const studio = fs.readFileSync(path.join(root, "components/studio.tsx"), "utf8");
  assert.match(studio, /!audioHydrated/, "autosave must wait for IndexedDB audio hydration");
  assert.match(studio, /storagePersisted: boolean/, "runtime audio assets must track whether their binary is safely persisted");
  assert.match(studio, /audioPersistenceFailed/, "embedded audio that could not be persisted must block metadata-only autosave");
  assert.match(studio, /setStorageWriteBlocked\(true\)[\s\S]{0,180}metadata/i, "missing audio assets must protect their local metadata from autosave overwrite");
  assert.match(studio, /MAX_FRAME_SEQUENCE_BYTES = 512 \* 1024 \* 1024/, "frame export must have a bounded browser memory budget");
  assert.match(studio, /may drop or repeat visual frames under load/, "real-time capture must not claim exact frame cadence after dropping frames");
  assert.match(studio, /Export exact \{frameRate\} FPS · PNG sequence \+ WAV/, "the Studio must expose deterministic frame-sequence export");
  assert.match(studio, /renderOfflineAudioMix\(/, "frame-sequence export must include an offline audio mix");
  assert.match(studio, /frame_\$\{String\(absoluteFrame \+ 1\)\.padStart\(6, "0"\)\}\.png/, "every rendered frame must be exported with a stable sequential name");
  console.log("Export archive tests passed (ZIP STORE/CRC/path safety, bounded 16-bit PCM WAV and deterministic Studio export wiring).");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
