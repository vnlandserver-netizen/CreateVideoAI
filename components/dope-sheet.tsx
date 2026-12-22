"use client";

import { CopyPlus, Minus, Plus, SkipBack, SkipForward, Trash2 } from "lucide-react";
import { useMemo, type CSSProperties } from "react";
import type { AnimationBeat, AnimationScene, CharacterId, FrameRate, RigKeyframe } from "@/lib/types";
import { buildTimelineTracks } from "@/lib/timeline-operations";
import { getSceneOutputDurationFrames, mapSourceFrameToOutputFrame } from "@/lib/fight-choreography";

interface DopeSheetProps {
  frameRate: FrameRate;
  scene: AnimationScene;
  keyframes: RigKeyframe[];
  currentFrame: number;
  selectedRigKeyframeIds: string[];
  activeActor: CharacterId;
  onFrameChange: (frame: number) => void;
  onSelectRigKeyframe: (keyframe: RigKeyframe, additive: boolean) => void;
  onSelectBeat: (beat: AnimationBeat, outputFrame: number) => void;
  onAddKeyframe: () => void;
  onNudgeRigKeys: (delta: number) => void;
  onDuplicateRigKeys: () => void;
  onDeleteRigKeys: () => void;
  onRippleInsert: (frame: number, amount: number) => void;
  onRippleDelete: (start: number, end: number) => void;
}

const TRACK_COLORS: Record<string, string> = {
  "vector-keys": "#20c8ed", "raze-keys": "#ff7658", beats: "#9b8cff", "vector-cels": "#48d8c0",
  "raze-cels": "#e59b70", camera: "#f3c65f", acting: "#c28bff", vfx: "#ff8ad2", sound: "#8bc7ff"
};

function frameTime(frame: number, frameRate: number): string {
  const seconds = frame / frameRate;
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${(seconds % 60).toFixed(1).padStart(4, "0")}`;
}

export function DopeSheet({
  frameRate, scene, keyframes, currentFrame, selectedRigKeyframeIds, activeActor, onFrameChange, onSelectRigKeyframe, onSelectBeat,
  onAddKeyframe, onNudgeRigKeys, onDuplicateRigKeys, onDeleteRigKeys, onRippleInsert, onRippleDelete
}: DopeSheetProps) {
  const outputFrames = getSceneOutputDurationFrames(scene);
  const tracks = useMemo(() => buildTimelineTracks(scene, keyframes), [scene, keyframes]);
  const beatById = useMemo(() => new Map(scene.beats.map((beat) => [beat.id, beat])), [scene.beats]);
  const keyById = useMemo(() => new Map(keyframes.map((key) => [key.id, key])), [keyframes]);
  const rulerMarks = [0, Math.floor((outputFrames - 1) / 4), Math.floor((outputFrames - 1) / 2), Math.floor((outputFrames - 1) * 3 / 4), outputFrames - 1];
  const canNudge = selectedRigKeyframeIds.length > 0;
  return (
    <section className="dope-sheet" aria-label="Professional dope sheet">
      <div className="dope-sheet-toolbar">
        <div>
          <div className="eyebrow">FRAME-ACCURATE EDITOR</div>
          <strong>Dope Sheet</strong>
          <span className="dope-sheet-subtitle">{outputFrames} output frames · {frameRate} FPS · {scene.beats.length} action beats</span>
        </div>
        <div className="dope-sheet-tools">
          <button className="rig-tool-toggle" onClick={() => onRippleDelete(currentFrame, currentFrame)} title="Delete current output frame and ripple all tracks left"><Minus size={12}/> Ripple −1f</button>
          <button className="rig-tool-toggle" onClick={() => onRippleInsert(currentFrame, 1)} title="Insert one frame and ripple all tracks right"><Plus size={12}/> Ripple +1f</button>
          <button className="rig-tool-toggle" onClick={() => onAddKeyframe()}><Plus size={12}/> Pose key</button>
        </div>
      </div>
      <div className="dope-sheet-editbar">
        <div className="dope-sheet-selection"><b>{selectedRigKeyframeIds.length}</b> pose keys selected <span>· editing {activeActor.toUpperCase()}</span></div>
        <div className="dope-sheet-tools compact">
          <button className="rig-tool-toggle" disabled={!canNudge} onClick={() => onNudgeRigKeys(-10)} title="Nudge selected pose keys 10 frames left"><SkipBack size={12}/> 10f</button>
          <button className="rig-tool-toggle" disabled={!canNudge} onClick={() => onNudgeRigKeys(-1)}>−1f</button>
          <button className="rig-tool-toggle" disabled={!canNudge} onClick={() => onNudgeRigKeys(1)}>+1f</button>
          <button className="rig-tool-toggle" disabled={!canNudge} onClick={() => onNudgeRigKeys(10)} title="Nudge selected pose keys 10 frames right">10f <SkipForward size={12}/></button>
          <button className="rig-tool-toggle" disabled={!canNudge} onClick={onDuplicateRigKeys}><CopyPlus size={12}/> Duplicate</button>
          <button className="rig-tool-toggle danger" disabled={!canNudge} onClick={onDeleteRigKeys}><Trash2 size={12}/> Delete</button>
        </div>
      </div>
      <div className="dope-sheet-ruler">
        <div className="dope-sheet-label">TRACK / LAYER</div>
        <div className="dope-sheet-ruler-track">
          {rulerMarks.map((mark, index) => <button key={`${mark}-${index}`} style={{ left: `${(mark / Math.max(1, outputFrames - 1)) * 100}%` }} onClick={() => onFrameChange(mark)}>{frameTime(mark, frameRate)}</button>)}
        </div>
      </div>
      <div className="dope-sheet-tracks">
        {tracks.map((track) => (
          <div className="dope-sheet-row" key={track.id}>
            <div className="dope-sheet-label"><i style={{ background: TRACK_COLORS[track.id] }} />{track.label}</div>
            <div
              className={`dope-sheet-lane ${track.id}`}
              onPointerDown={(event) => {
                if ((event.target as HTMLElement).closest(".dope-marker")) return;
                const rect = event.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
                onFrameChange(Math.round(ratio * Math.max(0, outputFrames - 1)));
              }}
              role="slider"
              aria-label={`Scrub ${track.label}`}
              aria-valuemin={0}
              aria-valuemax={Math.max(0, outputFrames - 1)}
              aria-valuenow={currentFrame}
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                  event.preventDefault();
                  onFrameChange(Math.max(0, Math.min(outputFrames - 1, currentFrame + (event.key === "ArrowRight" ? 1 : -1))));
                }
              }}
            >
              {track.markers.map((marker) => {
                const outputFrame = mapSourceFrameToOutputFrame(marker.frame, scene.beats);
                const left = Math.min(100, Math.max(0, outputFrame / Math.max(1, outputFrames - 1) * 100));
                const width = marker.endFrame !== undefined
                  ? Math.max(0.8, (mapSourceFrameToOutputFrame(marker.endFrame, scene.beats) - outputFrame) / Math.max(1, outputFrames - 1) * 100)
                  : undefined;
                const selected = selectedRigKeyframeIds.includes(marker.id);
                const keyframe = keyById.get(marker.id);
                const beatId = track.id === "beats" ? marker.id : null;
                return (
                  <button
                    key={marker.id}
                    className={`dope-marker ${track.id} ${selected ? "selected" : ""} ${beatId ? "range" : "point"}`}
                    style={{ left: `${left}%`, ...(width !== undefined ? { width: `${Math.max(0.8, Math.min(width, 100 - left))}%` } : {}), "--marker-color": TRACK_COLORS[track.id] } as CSSProperties}
                    title={`${marker.label} · source F${marker.frame} · output F${outputFrame}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (keyframe) onSelectRigKeyframe(keyframe, event.shiftKey);
                      else if (beatId) {
                        const beat = beatById.get(beatId);
                        if (beat) onSelectBeat(beat, outputFrame);
                      } else onFrameChange(outputFrame);
                    }}
                  >
                    {beatId ? <span>{marker.label}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="dope-sheet-playhead" style={{ left: `calc(154px + (100% - 154px) * ${currentFrame / Math.max(1, outputFrames - 1)})` }} />
      </div>
      <div className="dope-sheet-footer">
        <span>Solid bars = action ranges · diamonds = keys/events · click any marker to inspect its frame</span>
        <span>Playhead {frameTime(currentFrame)} · output F{currentFrame}</span>
      </div>
    </section>
  );
}
