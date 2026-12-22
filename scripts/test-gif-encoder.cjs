const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "lib/gif-encoder.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} };
new Function("module", "exports", js)(mod, mod.exports);
const { quantizeRgb332, encodeAnimatedGif, buildGifFrameSchedule } = mod.exports;
const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
const indexed = quantizeRgb332(rgba);
assert.equal(indexed.length, 4);
const gif = encodeAnimatedGif(2, 2, [{ pixels: indexed, delayCentiseconds: 8 }, { pixels: indexed, delayCentiseconds: 8 }]);
assert.equal(String.fromCharCode(...gif.slice(0, 6)), "GIF89a");
assert.equal(gif[gif.length - 1], 0x3b);
assert.ok(gif.length > 800);
fs.writeFileSync("/tmp/stickforge-gif-test.gif", gif);
assert.throws(() => encodeAnimatedGif(0, 2, [{ pixels: indexed }]), /dimensions/);
const samples = buildGifFrameSchedule(240, 24, 2);
assert.equal(samples.length, 120, "10 seconds at 12 FPS should produce 120 GIF samples");
assert.equal(samples[0].frame, 0);
assert.equal(samples[1].frame, 2);
assert.equal(samples.at(-1).frame, 238);
assert.ok(samples.some((sample) => sample.delayCentiseconds === 9), "24→12 FPS timing must distribute 9cs intervals");
assert.ok(samples.some((sample) => sample.delayCentiseconds === 8), "24→12 FPS timing must distribute 8cs intervals");
assert.equal(samples.reduce((sum, sample) => sum + sample.delayCentiseconds, 0), 1000, "10-second GIF delay sum must stay at exactly 1000 centiseconds");
const samples30 = buildGifFrameSchedule(300, 30, 2);
assert.equal(samples30.length, 150, "10 seconds at 30 source FPS sampled every 2 frames should produce 150 GIF frames");
assert.equal(samples30.reduce((sum, sample) => sum + sample.delayCentiseconds, 0), 1000, "30 FPS source sampling must preserve exact 10-second duration");
const samples27 = buildGifFrameSchedule(270, 27, 2);
assert.equal(samples27.reduce((sum, sample) => sum + sample.delayCentiseconds, 0), 1000, "27 FPS source sampling must preserve exact 10-second duration");
const oddSamples = buildGifFrameSchedule(49, 24, 2);
assert.equal(oddSamples.at(-1).sourceFrameCount, 1, "odd source frame counts must preserve the final single frame duration");
assert.equal(oddSamples.reduce((sum, sample) => sum + sample.delayCentiseconds, 0), Math.round(49 * 100 / 24), "odd-duration GIF must preserve cumulative source duration");
assert.throws(() => buildGifFrameSchedule(0), /duration/i);
assert.throws(() => buildGifFrameSchedule(120, 120, 1), /100 sampled FPS/i, "GIF schedule must reject a sample rate that cannot be represented on its 10ms timebase");
const highRateSamples = buildGifFrameSchedule(120, 120, 2);
assert.equal(highRateSamples.reduce((sum, sample) => sum + sample.delayCentiseconds, 0), 100, "120 FPS source sampled every 2 frames should preserve one second at 60 GIF FPS");
assert.throws(() => encodeAnimatedGif(2, 2, [{ pixels: indexed, delayCentiseconds: Number.NaN }]), /delays must be finite/i);
assert.throws(() => encodeAnimatedGif(2, 2, [{ pixels: indexed, delayCentiseconds: 0 }]), /delays must be finite/i);
assert.throws(() => encodeAnimatedGif(2, 2, [{ pixels: indexed }], Number.NaN), /loop count/i);

// Golden LZW boundary fixture: deterministic 64×64 high-entropy pixels fill and
// reset the 12-bit dictionary. This byte signature was independently decoded
// with Pillow during the v1.1.2 audit and prevents the code-width regression.
let seed = 0x12345678;
const boundaryPixels = new Uint8Array(64 * 64);
for (let index = 0; index < boundaryPixels.length; index += 1) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  boundaryPixels[index] = seed >>> 24;
}
const boundaryGif = encodeAnimatedGif(64, 64, [{ pixels: boundaryPixels, delayCentiseconds: 8 }]);
const boundaryHash = crypto.createHash("sha256").update(boundaryGif).digest("hex");
assert.equal(boundaryHash, "4bdb27939a0417cbd20d6d151bf2ae86d369dee018b110fdf1ae186fd4f07f26", "GIF LZW dictionary-width/reset output must remain stable");
fs.writeFileSync("/tmp/stickforge-gif-lzw-boundary.gif", boundaryGif);

// Larger high-entropy fixture crosses the 12-bit dictionary ceiling and forces
// a clear/reset cycle. Independently decoded with Pillow during this audit.
let resetSeed = 0xdecafbad;
const resetPixels = new Uint8Array(128 * 128);
for (let index = 0; index < resetPixels.length; index += 1) {
  resetSeed = (Math.imul(1664525, resetSeed) + 1013904223) >>> 0;
  resetPixels[index] = resetSeed >>> 24;
}
const resetGif = encodeAnimatedGif(128, 128, [{ pixels: resetPixels, delayCentiseconds: 8 }]);
const resetHash = crypto.createHash("sha256").update(resetGif).digest("hex");
assert.equal(resetHash, "3c2f4031b900962b64972831ece4318839ce5a23a3df46bae5131c3f69b75ed7", "GIF LZW full-dictionary reset output must remain stable");
fs.writeFileSync("/tmp/stickforge-gif-lzw-reset.gif", resetGif);
console.log("GIF encoder tests passed (valid encoding, bounded frames, accurate 24→12 FPS timing, LZW width/reset boundaries and invalid-input rejection).");
