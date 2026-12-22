"use client";

import { ClipboardPaste, Copy, CopyPlus, Eye, EyeOff, Footprints, KeyRound, MousePointer2, RotateCcw, ScanLine, Trash2 } from "lucide-react";
import type { CSSProperties } from "react";
import type { CharacterId, FootLocks, RigKeyframe, RigPose } from "@/lib/types";
import { RIG_JOINTS } from "@/lib/rig-engine";
import type { PosePresetId } from "@/lib/animation-toolkit";

interface RigEditorProps {
  actor: CharacterId;
  onActorChange: (actor: CharacterId) => void;
  frame: number;
  keyframes: RigKeyframe[];
  selectedKeyframe: RigKeyframe | null;
  selectedKeyframeIds: string[];
  clipboardCount: number;
  onCopySelection: () => void;
  onPasteAtPlayhead: () => void;
  onSelectKeyframe: (keyframe: RigKeyframe, additive?: boolean) => void;
  onAddKeyframe: () => void;
  onDeleteKeyframe: () => void;
  onUpdatePose: (key: keyof RigPose, value: number) => void;
  onUpdateFrame: (frame: number) => void;
  onUpdateEasing: (easing: RigKeyframe["easing"]) => void;
  onUpdateEasingCurve: (curve: NonNullable<RigKeyframe["easingCurve"]>) => void;
  onApplyPosePreset: (preset: PosePresetId) => void;
  onApplyWalkCycle: (mode: "walk" | "run") => void;
  onSetMotionCurve: (style: "linear" | "arc" | "dash" | "settle") => void;
  onRebuild: () => void;
  showMotionPaths: boolean;
  onToggleMotionPaths: () => void;
  footLocks?: FootLocks;
  onToggleFootLock: (side: "leftFoot" | "rightFoot") => void;
  directManipulation: boolean;
  onToggleDirectManipulation: () => void;
  showCollisions: boolean;
  onToggleCollisions: () => void;
}

export function RigEditor({
  actor, onActorChange, frame, keyframes, selectedKeyframe, selectedKeyframeIds, clipboardCount,
  onCopySelection, onPasteAtPlayhead, onSelectKeyframe,
  onAddKeyframe, onDeleteKeyframe, onUpdatePose, onUpdateFrame, onUpdateEasing, onUpdateEasingCurve, onApplyPosePreset, onApplyWalkCycle, onSetMotionCurve,
  onRebuild, showMotionPaths, onToggleMotionPaths, footLocks, onToggleFootLock, directManipulation, onToggleDirectManipulation, showCollisions, onToggleCollisions
}: RigEditorProps) {
  const actorFrames = keyframes.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame);
  const accent = actor === "vector" ? "#27C8ED" : "#FA7957";

  return (
    <div className="director-panel rig-editor-panel">
      <div className="panel-title-row">
        <div><div className="eyebrow">SKELETAL ANIMATION</div><h2>Rig & keyframes</h2></div>
        <div className="ai-orb"><KeyRound size={17} /></div>
      </div>
      <p className="panel-description">Chỉnh từng khớp ở keyframe đang chọn. Các pose giữa hai keyframe được nội suy theo easing.</p>

      <div className="rig-actor-switch">
        <button className={actor === "vector" ? "active vector" : ""} onClick={() => onActorChange("vector")}>VECTOR</button>
        <button className={actor === "raze" ? "active raze" : ""} onClick={() => onActorChange("raze")}>RAZE</button>
      </div>

      <div className="rig-v03-tools">
        <button className={`rig-tool-toggle ${directManipulation ? "enabled" : ""}`} onClick={onToggleDirectManipulation}>
          <MousePointer2 size={13} /> {directManipulation ? "Canvas edit ON" : "Edit on canvas"}
        </button>
        <button className={`rig-tool-toggle ${showCollisions ? "enabled warning" : ""}`} onClick={onToggleCollisions}>
          <ScanLine size={13} /> Collision overlay
        </button>
      </div>
      <div className="rig-foot-locks">
        <div><Footprints size={13} /><strong>FOOT PLANTING</strong><span>Pin feet in world space</span></div>
        <button className={footLocks?.leftFoot ? "locked" : ""} onClick={() => onToggleFootLock("leftFoot")}>L {footLocks?.leftFoot ? "PINNED" : "FREE"}</button>
        <button className={footLocks?.rightFoot ? "locked" : ""} onClick={() => onToggleFootLock("rightFoot")}>R {footLocks?.rightFoot ? "PINNED" : "FREE"}</button>
      </div>

      <div className="rig-keyframe-head">
        <div><strong>{actor.toUpperCase()} KEYFRAMES</strong><span>{actorFrames.length} keys · current F{frame}</span></div>
        <button className="rig-icon-button" onClick={onToggleMotionPaths} title="Toggle motion path">
          {showMotionPaths ? <Eye size={14} /> : <EyeOff size={14} />}
        </button>
      </div>
      <div className="rig-keyframe-list">
        {actorFrames.map((keyframe) => (
          <button
            key={keyframe.id}
            className={`rig-keyframe-chip ${selectedKeyframeIds.includes(keyframe.id) ? "selected" : ""} ${selectedKeyframeIds.length > 1 && selectedKeyframeIds.includes(keyframe.id) ? "multi-selected" : ""}`}
            onClick={(event) => onSelectKeyframe(keyframe, event.shiftKey)}
            style={{ "--rig-accent": accent } as CSSProperties}
            title={`${keyframe.label} · frame ${keyframe.frame}`}
          >
            <span className="rig-key-dot" />
            <span className="rig-keyframe-label">{keyframe.label}</span>
            <small>F{keyframe.frame}</small>
          </button>
        ))}
      </div>

      <div className="rig-clipboard-row">
        <div><strong>{selectedKeyframeIds.length} SELECTED</strong><span>{clipboardCount ? `${clipboardCount} copied` : "Shift-click to add keys"}</span></div>
        <button className="rig-tool-toggle" onClick={onCopySelection} disabled={!selectedKeyframeIds.length}><Copy size={12} /> Copy</button>
        <button className="rig-tool-toggle" onClick={onPasteAtPlayhead} disabled={!clipboardCount}><ClipboardPaste size={12} /> Paste at F{frame}</button>
      </div>
      <div className="rig-action-row">
        <button className="rig-action primary" onClick={onAddKeyframe}><CopyPlus size={13} /> Add at current frame</button>
        <button className="rig-action danger" onClick={onDeleteKeyframe} disabled={!selectedKeyframe || actorFrames.length <= 1} title="Delete selected keyframe"><Trash2 size={13} /></button>
      </div>

      {selectedKeyframe ? (
        <>
          <div className="field-row rig-meta-row">
            <div className="field-group">
              <label className="field-label" htmlFor="rig-frame">KEYFRAME FRAME</label>
              <input id="rig-frame" className="text-field compact" type="number" min={0} value={selectedKeyframe.frame} onChange={(event) => onUpdateFrame(Math.max(0, Number(event.target.value) || 0))} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="rig-easing">INTERPOLATION</label>
              <select id="rig-easing" className="select-field" value={selectedKeyframe.easing} onChange={(event) => onUpdateEasing(event.target.value as RigKeyframe["easing"])}>
                <option value="linear">Linear</option>
                <option value="ease-in">Ease in</option>
                <option value="ease-out">Ease out</option>
                <option value="ease-in-out">Ease in-out</option>
              </select>
            </div>
          </div>
          <div className="rig-easing-curve">
            <div className="rig-slider-heading"><strong>CUBIC EASING CURVE</strong><span>Custom temporal interpolation</span></div>
            <div className="rig-easing-grid">
              {([
                ["x1", "P1 X", 0, 1], ["y1", "P1 Y", -1, 2], ["x2", "P2 X", 0, 1], ["y2", "P2 Y", -1, 2]
              ] as const).map(([key, label, min, max]) => (
                <label className="rig-easing-control" key={key}>
                  <span>{label}</span>
                  <input type="range" min={min} max={max} step={0.01} value={selectedKeyframe.easingCurve?.[key] ?? ({ x1: 0.25, y1: 0.1, x2: 0.75, y2: 1 }[key])} onChange={(event) => onUpdateEasingCurve({ ...(selectedKeyframe.easingCurve ?? { x1: 0.25, y1: 0.1, x2: 0.75, y2: 1 }), [key]: Number(event.target.value) })} />
                  <output>{(selectedKeyframe.easingCurve?.[key] ?? ({ x1: 0.25, y1: 0.1, x2: 0.75, y2: 1 }[key])).toFixed(2)}</output>
                </label>
              ))}
            </div>
            <button className="rig-action" onClick={() => onUpdateEasingCurve({ x1: 0.25, y1: 0.1, x2: 0.75, y2: 1 })}>Reset custom curve</button>
          </div>

          <div className="rig-slider-heading"><strong>POSE LIBRARY</strong><span>Apply editable starting poses</span></div>
          <div className="pose-preset-grid">
            {(["guard", "punch", "high-kick", "crouch", "airborne", "recoil"] as PosePresetId[]).map((preset) => <button key={preset} onClick={() => onApplyPosePreset(preset)}>{preset.replace("-", " ")}</button>)}
          </div>
          <div className="rig-action-row">
            <button className="rig-action" onClick={() => onApplyWalkCycle("walk")}>Insert walk cycle</button>
            <button className="rig-action" onClick={() => onApplyWalkCycle("run")}>Insert run cycle</button>
          </div>
          <div className="field-group rig-motion-curve">
            <label className="field-label" htmlFor="rig-motion-curve">ROOT PATH TO THIS KEY</label>
            <select id="rig-motion-curve" className="select-field" value={selectedKeyframe.motionCurve?.type === "bezier" ? "bezier" : "linear"} onChange={(event) => onSetMotionCurve(event.target.value === "linear" ? "linear" : "arc")}>
              <option value="linear">Linear</option>
              <option value="bezier">Cubic Bezier arc</option>
            </select>
            {selectedKeyframe.motionCurve ? <div className="rig-curve-presets"><button onClick={() => onSetMotionCurve("arc")}>Arc</button><button onClick={() => onSetMotionCurve("dash")}>Dash</button><button onClick={() => onSetMotionCurve("settle")}>Settle</button></div> : null}
          </div>
          <div className="rig-slider-heading"><strong>ROOT & BODY</strong><span>Position / rotation</span></div>
          <div className="rig-slider-list">
            {RIG_JOINTS.filter((joint) => ["rootX", "rootY", "rootRotation", "headRotation", "torsoRotation"].includes(joint.key)).map((joint) => (
              <label className="rig-slider" key={joint.key}>
                <span>{joint.label}</span>
                <input type="range" min={joint.min} max={joint.max} step={joint.unit === "px" ? 1 : 0.5} value={selectedKeyframe.pose[joint.key] ?? 0} onChange={(event) => onUpdatePose(joint.key, Number(event.target.value))} />
                <output>{joint.unit === "deg" ? `${Math.round(selectedKeyframe.pose[joint.key] ?? 0)}°` : Math.round(selectedKeyframe.pose[joint.key] ?? 0)}</output>
              </label>
            ))}
          </div>

          <div className="rig-slider-heading"><strong>SPINE & NECK</strong><span>Body acting pivots</span></div>
          <div className="rig-slider-list">
            {RIG_JOINTS.filter((joint) => ["neckRotation", "spineRotation", "pelvisRotation"].includes(joint.key)).map((joint) => (
              <label className="rig-slider" key={joint.key}>
                <span>{joint.label}</span>
                <input type="range" min={joint.min} max={joint.max} step={0.5} value={selectedKeyframe.pose[joint.key] ?? 0} onChange={(event) => onUpdatePose(joint.key, Number(event.target.value))} />
                <output>{Math.round(selectedKeyframe.pose[joint.key] ?? 0)}°</output>
              </label>
            ))}
          </div>

          <div className="rig-slider-heading"><strong>ARMS & WRISTS</strong><span>Shoulder / elbow / wrist</span></div>
          <div className="rig-slider-list">
            {RIG_JOINTS.filter((joint) => ["leftUpperArm", "leftForearm", "rightUpperArm", "rightForearm", "leftWristRotation", "rightWristRotation"].includes(joint.key)).map((joint) => (
              <label className="rig-slider" key={joint.key}>
                <span>{joint.label}</span>
                <input type="range" min={joint.min} max={joint.max} step={0.5} value={selectedKeyframe.pose[joint.key] ?? 0} onChange={(event) => onUpdatePose(joint.key, Number(event.target.value))} />
                <output>{Math.round(selectedKeyframe.pose[joint.key] ?? 0)}°</output>
              </label>
            ))}
          </div>

          <div className="rig-slider-heading"><strong>LEGS & ANKLES</strong><span>Hip / knee / ankle</span></div>
          <div className="rig-slider-list">
            {RIG_JOINTS.filter((joint) => ["leftThigh", "leftShin", "rightThigh", "rightShin", "leftAnkleRotation", "rightAnkleRotation"].includes(joint.key)).map((joint) => (
              <label className="rig-slider" key={joint.key}>
                <span>{joint.label}</span>
                <input type="range" min={joint.min} max={joint.max} step={0.5} value={selectedKeyframe.pose[joint.key] ?? 0} onChange={(event) => onUpdatePose(joint.key, Number(event.target.value))} />
                <output>{Math.round(selectedKeyframe.pose[joint.key] ?? 0)}°</output>
              </label>
            ))}
          </div>

          <div className="rig-slider-heading"><strong>POSE SCULPT · CONTOUR & SHAPE</strong><span>Per-key organic deformation</span></div>
          <p className="panel-description">These channels deform the silhouette and limb arcs without changing the underlying joint lengths. They interpolate and persist with each rig keyframe.</p>
          <div className="rig-slider-list">
            {RIG_JOINTS.filter((joint) => ["torsoBend", "shoulderTilt", "headDeformX", "headDeformY", "leftArmCurve", "rightArmCurve", "leftLegCurve", "rightLegCurve", "leftHandSplay", "rightHandSplay"].includes(joint.key)).map((joint) => {
              const value = selectedKeyframe.pose[joint.key] ?? (joint.unit === "scale" && joint.key.includes("Hand") ? 0.5 : joint.unit === "scale" ? 1 : 0);
              const display = joint.unit === "deg" ? `${Math.round(value)}°` : joint.unit === "px" ? `${Math.round(value)}px` : `${Math.round(value * 100)}%`;
              return <label className="rig-slider" key={joint.key}>
                <span>{joint.label}</span>
                <input type="range" min={joint.min} max={joint.max} step={joint.unit === "scale" ? 0.01 : 0.5} value={value} onChange={(event) => onUpdatePose(joint.key, Number(event.target.value))} />
                <output>{display}</output>
              </label>;
            })}
          </div>

          <div className="rig-slider-heading"><strong>FOOT ROLL & TOE PIVOT</strong><span>Plant, roll and push off</span></div>
          <div className="rig-slider-list">
            {([
              ["leftFootRoll", "Left foot roll"], ["leftToeAngle", "Left toe pivot"],
              ["rightFootRoll", "Right foot roll"], ["rightToeAngle", "Right toe pivot"]
            ] as const).map(([key, label]) => (
              <label className="rig-slider" key={key}>
                <span>{label}</span>
                <input type="range" min={-70} max={70} step={1} value={selectedKeyframe.pose[key] ?? 0} onChange={(event) => onUpdatePose(key, Number(event.target.value))} />
                <output>{Math.round(selectedKeyframe.pose[key] ?? 0)}°</output>
              </label>
            ))}
          </div>
          <button className="rig-action reset" onClick={onRebuild}><RotateCcw size={13} /> Rebuild Motion 2.0 from beats</button>
        </>
      ) : (
        <p className="empty-hint">Chưa chọn keyframe. Chọn một marker trong danh sách hoặc thêm keyframe tại frame hiện tại.</p>
      )}
    </div>
  );
}
