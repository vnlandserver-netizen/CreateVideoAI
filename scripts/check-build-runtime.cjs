const expectedMajor = 22;
const actualVersion = process.versions.node;
const actualMajor = Number(actualVersion.split(".")[0]);

console.log(`[STICKFORGE] Build runtime: Node.js ${actualVersion} (expected ${expectedMajor}.x).`);

if (!Number.isInteger(actualMajor) || actualMajor !== expectedMajor) {
  console.error(
    `[STICKFORGE] Unsupported build runtime. Select Node.js ${expectedMajor}.x in Vercel Project Settings > Build & Deployment > Node.js Version, then redeploy.`,
  );
  process.exitCode = 1;
}
