import type { AnimationScene, FrameRate, RigKeyframe } from "@/lib/types";

export interface TimelineTrackMarker {
  id: string;
  lane: "vector-keys" | "raze-keys" | "beats" | "vector-cels" | "raze-cels" | "camera" | "acting" | "vfx" | "sound";
  frame: number;
  endFrame?: number;
  label: string;
  actor?: "vector" | "raze";
}

export interface TimelineTrack {
  id: TimelineTrackMarker["lane"];
  label: string;
  markers: TimelineTrackMarker[];
}

export function buildTimelineTracks(scene: AnimationScene, keyframes: RigKeyframe[]): TimelineTrack[] {
  const sortedByFrame = <T,>(values: T[], getFrame: (value: T) => number) =>
    [...values].sort((a, b) => getFrame(a) - getFrame(b));
  const beats = [...scene.beats].sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame || a.id.localeCompare(b.id));
  const vectorKeys = sortedByFrame(keyframes.filter((key) => key.actor === "vector"), (key) => key.frame);
  const razeKeys = sortedByFrame(keyframes.filter((key) => key.actor === "raze"), (key) => key.frame);
  const cels = sortedByFrame(scene.drawingCels ?? [], (cel) => cel.frame);
  const camera = sortedByFrame(scene.cameraKeyframes ?? [], (key) => key.frame);
  const acting = sortedByFrame(scene.characterStyleKeyframes ?? [], (key) => key.frame);
  return [
    { id: "vector-keys", label: "VECTOR · POSE", markers: vectorKeys.map((key) => ({ id: key.id, lane: "vector-keys" as const, frame: key.frame, label: key.label, actor: "vector" as const })) },
    { id: "raze-keys", label: "RAZE · POSE", markers: razeKeys.map((key) => ({ id: key.id, lane: "raze-keys" as const, frame: key.frame, label: key.label, actor: "raze" as const })) },
    { id: "beats", label: "COMBAT · BEATS", markers: beats.map((beat) => ({ id: beat.id, lane: "beats" as const, frame: beat.startFrame, endFrame: beat.endFrame, label: beat.action, actor: beat.actor === "both" ? undefined : beat.actor })) },
    { id: "vector-cels", label: "VECTOR · DRAWING CEL", markers: cels.filter((cel) => cel.actor === "vector").map((cel) => ({ id: cel.id, lane: "vector-cels" as const, frame: cel.frame, label: `Vector cel F${cel.frame}`, actor: "vector" as const })) },
    { id: "raze-cels", label: "RAZE · DRAWING CEL", markers: cels.filter((cel) => cel.actor === "raze").map((cel) => ({ id: cel.id, lane: "raze-cels" as const, frame: cel.frame, label: `Raze cel F${cel.frame}`, actor: "raze" as const })) },
    { id: "camera", label: "CAMERA · KEYS", markers: camera.map((key, index) => ({ id: `camera-${index}-${key.frame}`, lane: "camera" as const, frame: key.frame, label: `${key.shot} · ${key.move}` })) },
    { id: "acting", label: "ACTING · FACE/HANDS", markers: acting.map((key) => ({ id: key.id, lane: "acting" as const, frame: key.frame, label: `${key.actor} · ${key.faceStyle}/${key.handStyle}`, actor: key.actor })) },
    { id: "vfx", label: "VFX EVENTS", markers: beats.filter((beat) => Boolean(beat.vfx?.length) || Boolean(beat.effect && beat.effect.toLowerCase() !== "none")).map((beat) => ({ id: `vfx-${beat.id}`, lane: "vfx" as const, frame: Math.round(beat.startFrame + (beat.endFrame - beat.startFrame) * (beat.contactRatio ?? 0.68)), label: beat.vfx?.join(", ") || beat.effect })) },
    { id: "sound", label: "SOUND CUES", markers: beats.filter((beat) => beat.sound && beat.sound !== "none").map((beat) => ({ id: `sound-${beat.id}`, lane: "sound" as const, frame: Math.round(beat.startFrame + (beat.endFrame - beat.startFrame) * (beat.contactRatio ?? 0.68)), label: beat.sound ?? "sound" })) }
  ];
}

export type RippleResult = { scene: AnimationScene; insertedFrames: number } | { error: string };

/** Insert timeline space and shift every frame-anchored scene element as one transaction. */
export function rippleInsertSceneFrames(scene: AnimationScene, atFrame: number, amount: number, frameRate: FrameRate = 24): RippleResult {
  const insertAt = Math.round(atFrame);
  const count = Math.round(amount);
  if (!Number.isInteger(insertAt) || insertAt < 0 || insertAt > scene.durationFrames || !Number.isInteger(count) || count < 1 || count > 120) return { error: "Invalid insert range." };
  if (scene.durationFrames + count > 60 * frameRate) return { error: "Scene would exceed the 60-second frame limit." };
  const shift = (frame: number) => frame >= insertAt ? frame + count : frame;
  const beats = scene.beats.map((beat) => beat.startFrame >= insertAt
    ? { ...beat, startFrame: beat.startFrame + count, endFrame: beat.endFrame + count }
    : beat.endFrame > insertAt ? { ...beat, endFrame: beat.endFrame + count } : beat);
  return {
    insertedFrames: count,
    scene: {
      ...scene,
      durationFrames: scene.durationFrames + count,
      beats,
      rigKeyframes: scene.rigKeyframes?.map((key) => ({ ...key, frame: shift(key.frame) })),
      drawingCels: scene.drawingCels?.map((cel) => ({ ...cel, frame: shift(cel.frame) })),
      cameraKeyframes: scene.cameraKeyframes?.map((key) => ({ ...key, frame: shift(key.frame) })),
      characterStyleKeyframes: scene.characterStyleKeyframes?.map((key) => ({ ...key, frame: shift(key.frame) }))
    }
  };
}

/** Remove an inclusive frame range. Elements after the range shift left; overlapping beats are trimmed. */
export function rippleDeleteSceneFrames(scene: AnimationScene, startFrame: number, endFrame: number, frameRate: FrameRate = 24): RippleResult {
  const start = Math.round(startFrame);
  const end = Math.round(endFrame);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end >= scene.durationFrames) return { error: "Invalid delete range." };
  const count = end - start + 1;
  if (scene.durationFrames - count < frameRate) return { error: "A scene must remain at least one second long at the project frame rate." };
  const shift = (frame: number) => frame > end ? frame - count : frame >= start ? start : frame;
  const beats = scene.beats.flatMap((beat) => {
    const overlaps = beat.startFrame <= end && beat.endFrame - 1 >= start;
    if (!overlaps) return [{ ...beat, startFrame: shift(beat.startFrame), endFrame: shift(beat.endFrame - 1) + 1 }];
    const oldStart = beat.startFrame;
    const oldEndInclusive = beat.endFrame - 1;
    const newStart = oldStart < start ? oldStart : start;
    const newEndInclusive = oldEndInclusive > end ? oldEndInclusive - count : start - 1;
    if (newEndInclusive - newStart + 1 < 8) return [];
    return [{ ...beat, startFrame: newStart, endFrame: newEndInclusive + 1 }];
  });
  if (beats.length === 0) return { error: "Deleting this range would remove every beat. Keep at least one readable action." };
  const nextDuration = scene.durationFrames - count;
  const mapKeys = <T extends { frame: number }>(items: T[] | undefined) => items?.filter((item) => item.frame < start || item.frame > end).map((item) => ({ ...item, frame: shift(item.frame) }));
  const rigKeyframes = mapKeys(scene.rigKeyframes);
  for (const actor of ["vector", "raze"] as const) {
    if (!rigKeyframes?.some((key) => key.actor === actor)) {
      const source = scene.rigKeyframes?.filter((key) => key.actor === actor).sort((a, b) => Math.abs(a.frame - start) - Math.abs(b.frame - start))[0];
      if (source && rigKeyframes) rigKeyframes.push({ ...source, id: `${source.id}-recovered-${start}`, frame: 0, label: `${source.label} · recovered` });
    }
  }
  const cameraKeyframes = mapKeys(scene.cameraKeyframes);
  if (cameraKeyframes?.length) {
    const first = cameraKeyframes.sort((a, b) => a.frame - b.frame)[0];
    if (first.frame !== 0) cameraKeyframes.push({ ...first, frame: 0 });
    const last = cameraKeyframes.sort((a, b) => a.frame - b.frame)[cameraKeyframes.length - 1];
    if (last.frame !== nextDuration - 1) cameraKeyframes.push({ ...last, frame: nextDuration - 1 });
  }
  const drawingCels = mapKeys(scene.drawingCels);
  const characterStyleKeyframes = mapKeys(scene.characterStyleKeyframes);
  return {
    insertedFrames: -count,
    scene: {
      ...scene,
      durationFrames: nextDuration,
      beats: beats.sort((a, b) => a.startFrame - b.startFrame),
      rigKeyframes: rigKeyframes?.sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor)),
      drawingCels: drawingCels?.sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor)),
      cameraKeyframes: cameraKeyframes?.sort((a, b) => a.frame - b.frame),
      characterStyleKeyframes: characterStyleKeyframes?.sort((a, b) => a.frame - b.frame)
    }
  };
}
