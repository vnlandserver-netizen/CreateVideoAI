const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const suites = [
  "test-advanced-toolkit.cjs",
  "test-ai-review-passes.cjs",
  "test-animation-craft-review.cjs",
  "test-animation-dynamics.cjs",
  "test-audio-cues.cjs",
  "test-audio-engine.cjs",
  "test-audio-project.cjs",
  "test-audio-track-timing.cjs",
  "test-audio-hitstop.cjs",
  "test-beat-metadata.cjs",
  "test-beat-timeline.cjs",
  "test-bounded-response.cjs",
  "test-camera.cjs",
  "test-character-proportions.cjs",
  "test-character-style.cjs",
  "test-cinematic-camera.cjs",
  "test-combat-engine.cjs",
  "test-combat-impact-reaction.cjs",
  "test-combo-library.cjs",
  "test-default-storyboard.cjs",
  "test-deployment-config.cjs",
  "test-director-skills.cjs",
  "test-drawing-cel.cjs",
  "test-environment-joints.cjs",
  "test-environment-motion.cjs",
  "test-export-archive.cjs",
  "test-generation-contract.cjs",
  "test-fight-choreography.cjs",
  "test-frame-rate.cjs",
  "test-gif-encoder.cjs",
  "test-groq-config.cjs",
  "test-import-graph.cjs",
  "test-media-pipeline.cjs",
  "test-motion-analysis.cjs",
  "test-motion-engine.cjs",
  "test-offline-audio-mix.cjs",
  "test-project-file.cjs",
  "test-project-storage.cjs",
  "test-rig-engine.cjs",
  "test-rigid-body-physics.cjs",
  "test-runway-prompt.cjs",
  "test-scene-quality.cjs",
  "test-scene-regeneration.cjs",
  "test-scene-tools.cjs",
  "test-security.cjs",
  "test-source-syntax.cjs",
  "test-sprite-sheet.cjs",
  "test-storyboard-normalizer.cjs",
  "test-timeline-operations.cjs",
  "test-vector-drawing.cjs",
  "test-vfx-renderer.cjs",
  "test-video-export-timing.cjs",
  "test-vision-sampling.cjs",
];

function runScript(scriptPath, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath], {
      cwd: root,
      stdio: "inherit",
      windowsHide: true
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 3_000).unref();
      settled = true;
      resolve({ ok: false, reason: `timed out after ${Math.round(timeoutMs / 1000)}s` });
    }, timeoutMs);
    timer.unref();
    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, reason: error.message });
    });
    child.once("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(code === 0
        ? { ok: true }
        : { ok: false, reason: signal ? `terminated by ${signal}` : `exit ${code}` });
    });
  });
}

async function main() {
  const startedAt = Date.now();
  const results = new Array(suites.length);
  let nextIndex = 0;
  const workerCount = Math.min(3, suites.length);

  async function worker() {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= suites.length) return;
      const suite = suites[index];
      const scriptPath = path.join(__dirname, suite);
      if (!fs.existsSync(scriptPath)) {
        results[index] = { suite, ok: false, reason: "missing test script" };
        process.stderr.write(`[${index + 1}/${suites.length}] MISSING ${suite}\n`);
        continue;
      }
      process.stdout.write(`[${index + 1}/${suites.length}] START ${suite}\n`);
      const result = await runScript(scriptPath, 180_000);
      results[index] = { suite, ...result };
      process.stdout.write(`[${index + 1}/${suites.length}] ${result.ok ? "PASS" : "FAIL"} ${suite}${result.reason ? ` — ${result.reason}` : ""}\n`);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  const failures = results.filter((result) => !result?.ok);
  const elapsedSeconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  if (failures.length) {
    process.stderr.write(`\nRegression suite completed in ${elapsedSeconds}s with ${failures.length} failure(s).\n`);
    for (const failure of failures) process.stderr.write(`- ${failure.suite}: ${failure.reason}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write(`\nAll ${suites.length} regression scripts passed in ${elapsedSeconds}s (concurrency ${workerCount}).\n`);
  }
}

main().catch((error) => {
  process.stderr.write(`Regression runner failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
