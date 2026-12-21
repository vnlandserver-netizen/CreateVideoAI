# STICKFORGE AI 2.5.0 — Release Checklist

## Local dependency and build gates
- [ ] On a network with npm registry access, run `npm install --no-audit --no-fund`.
- [ ] Commit the real generated `package-lock.json`; never hand-author it.
- [ ] Confirm Node.js `22.x`.
- [ ] Run `npm test`.
- [ ] Run `npm run typecheck` with installed Next/React/Zod/Node types.
- [ ] Run `npm run build` and confirm the runtime guard.
- [ ] Confirm GitHub Actions is green.

## Personal API Settings
- [ ] Open Settings and paste a valid Groq API key.
- [ ] Verify the key, save it, refresh the page and confirm it is restored.
- [ ] Remove the key and confirm AI calls fail closed with a clear setup message.
- [ ] Confirm key values are absent from local project autosaves and `.stickforge` exports.
- [ ] Confirm no key is logged or returned by `/api/health`.
- [ ] Optional: save OpenRouter, Runway and ElevenLabs keys individually; confirm each route uses only its own header.
- [ ] Confirm the app works without access code or account setup.
- [ ] Confirm a missing browser key cannot trigger a billable server-environment fallback.

- [ ] Verify confirmed melee contacts create restrained, directional recoil that settles without changing authored keyframes or collision overlays.
- [ ] Confirm Vision QA selects up to eight chronologically ordered frames, prioritizes high-impact contacts and remains under the 5 MiB request bound.


- [ ] Draw freehand, line, arrow, rectangle, ellipse and Bézier vector cels on different frames and actors; test node anchors and both Bézier tangent handles, scrub, undo/redo, refresh and `.stickforge` round-trip.
- [ ] Verify eraser isolation across Vector and Raze, and confirm neither raster cels nor grid/guide overlays are erased by the vector eraser.
- [ ] Start and cancel pointer input on mouse, pen and touch; verify canceled strokes roll back and pointer capture is released.
- [ ] Paint and erase raster cels; create/reorder/hide/change opacity on multiple layers, inspect pressure response and 960×540 PNG output, then test import/export and preview/full-film compositing.
- [ ] Test compatible vector in-betweening at 25%, 50% and 75%, and raster layer cross-fades at the same points; verify incompatible vector structures hold rather than morphing unrelated silhouettes.
- [ ] Change each character's accent, face and hand design; add multiple acting keys for each actor and verify expression/gesture holds until the next key after scrubbing and round-trip.
- [ ] Generate Auto Cinematic Coverage; inspect all generated keys, verify wide opening/ending, ensure no more than eight keys, then manually retime/reframe shots.
- [ ] Run Vision QA on a fast moving shot, a static shot and a camera pan; compare 640×360 pyramidal Horn-Schunck motion summaries and confidence against visible movement without treating them as ground truth.
- [ ] Test swept translational CCD with fast props and thin obstacles in both ID orderings; test rotated OBB/SAT contacts, off-center angular response, immovable platforms and deterministic scrubbing.
- [ ] Test push/throw/bounce, fracture, build/break and distance/spring/hinge/weld constraints; confirm debris participates in simulation, inactive props are non-solid, and scrubbing is deterministic.
- [ ] Create a joint between separated props, verify no initial movement, switch between DISTANCE/SPRING/HINGE/WELD, rebind BODY A/B and verify the joint recaptures the current spacing/shared anchor without an impulse.

## Browser QA — Chrome and Edge
- [ ] Open the demo; inspect the stage, sidebar, inspector, responsive layout and Settings.
- [ ] Generate a short storyboard with Groq and inspect all poses for T-pose, repeated actions and unclear target roles.
- [ ] Scrub each beat through anticipation, wind-up, drive, generated breakdown, contact, follow-through and recovery.
- [ ] Confirm generated breakdown keys remain editable and are ordered strictly between drive and contact.
- [ ] Confirm secondary head/limb overlap and squash/stretch are subtle, reversible when motion stops, and do not alter hitbox/IK geometry.
- [ ] Confirm impact accents appear only on verified designated-limb contact; no flash on whiffs or unrelated stance beats.
- [ ] Confirm smear appears only on genuinely fast limb/head movement and does not obscure the character silhouette.
- [ ] Scrub pushed/thrown/bouncing environment props forwards and backwards; confirm motion is deterministic and props do not drift back to their launch points unexpectedly.
- [ ] Confirm root travel, hip/torso rotation, leg counterbalance, ground contact and target recoil are visible.
- [ ] Check camera shot sizes and environment interactions.
- [ ] Run deterministic Scene QA and selected-frame Vision QA.
- [ ] Confirm per-frame temporal QA catches manual teleport/keyframe discontinuities without flagging valid fast movement; treat this as a structural guard, not a visual-quality guarantee. Confirm generated breakdown, visual-only secondary dynamics and contact accents do not alter saved project data or collision results.
- [ ] Test rig editing, IK, foot locks, keyframe copy/paste, group retime and Undo/Redo.
- [ ] Test scene duplicate/reorder/delete, refresh autosave and `.stickforge` import/export.
- [ ] Import music/dialogue/Foley, refresh and confirm IndexedDB autosave restores the audio; export a `.stickforge` file and import it in a separate browser profile to verify embedded audio portability.
- [ ] Clear browser site data in a test profile and confirm the UI explains that autosave audio is missing while the portable `.stickforge` backup restores it.
- [ ] Export a 10-second and a 20-second WebM; inspect the actual decoded frame count/cadence, duration, 1920×1080 resolution, playback and A/V drift.
- [ ] Test MP4 only when MediaRecorder reports a supported codec.
- [ ] Export a short GIF and verify playback.

## Optional media-provider QA
- [ ] Confirm combined Runway prompt plus scene context never exceeds 1,000 UTF-16 code units, including emoji/surrogate-pair boundary cases.
- [ ] Add a Foley clip in scene 2 or later, reorder scenes, export, and confirm audio follows the owning scene at the correct film-global frame.
- [ ] Delete a scene containing Foley; confirm its clips remain visible as unassigned and can be reassigned or removed.
- [ ] Import an unsupported/corrupt audio file and confirm export continues with a warning instead of aborting.
- [ ] Force a delayed export-loop iteration and confirm the final valid frame is rendered before recording stops.
- [ ] OpenRouter image generation and image editing with a valid personal key.
- [ ] OpenRouter rendered-frame Vision QA.
- [ ] Runway async video submit, poll, preview and download.
- [ ] ElevenLabs Foley generation and insertion into the audio timeline.
- [ ] Check provider quotas/billing independently; STICKFORGE does not include provider credits.

## Vercel Preview
- [ ] Root Directory is `.`; framework is Next.js; Node is `22.x`.
- [ ] Install command is `npm install --no-audit --no-fund`; build is `npm run build`.
- [ ] No `STICKFORGE_ACCESS_CODE`, Supabase or billable provider secrets are configured. Only non-secret model identifier overrides may be set server-side.
- [ ] Deploy Preview and open `/api/health`.
- [ ] Enter provider keys in Settings in the browser used for the test.
- [ ] Run generation, review and a short export.
- [ ] Inspect Vercel function logs for sanitized errors and absence of credential values.

## Current caveat
The Playwright Chromium/Edge workflow is configured but must be run after dependencies install. Source regression success does not certify browser export cadence, live provider behavior or production deployment. Complete all unchecked gates before labelling the release production-ready.
