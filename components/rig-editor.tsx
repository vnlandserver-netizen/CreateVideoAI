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
  onAddKeyframe, onDeleteKeyframe, onUpdatePose, onUpdateFrame, onUpdateEasing, onApplyPosePreset, onApplyWalkCycle, onSetMotionCurve,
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
            {RIG_JOINTS.slice(0, 5).map((joint) => (
              <label className="rig-slider" key={joint.key}>
                <span>{joint.label}</span>
                <input type="range" min={joint.min} max={joint.max} step={1} value={selectedKeyframe.pose[joint.key]} onChange={(event) => onUpdatePose(joint.key, Number(event.target.value))} />
                <output>{Math.round(selectedKeyframe.pose[joint.key])}{joint.unit === "deg" ? "°" : ""}</output>
              </label>
            ))}
          </div>

          <div className="rig-slider-heading"><strong>ARMS</strong><span>Shoulder / elbow</span></div>
          <div className="rig-slider-list">
            {RIG_JOINTS.slice(5, 9).map((joint) => (
              <label className="rig-slider" key={joint.key}>
                <span>{joint.label}</span>
                <input type="range" min={joint.min} max={joint.max} step={1} value={selectedKeyframe.pose[joint.key]} onChange={(event) => onUpdatePose(joint.key, Number(event.target.value))} />
                <output>{Math.round(selectedKeyframe.pose[joint.key])}°</output>
              </label>
            ))}
          </div>

          <div className="rig-slider-heading"><strong>LEGS</strong><span>Hip / knee</span></div>
          <div className="rig-slider-list">
            {RIG_JOINTS.slice(9).map((joint) => (
              <label className="rig-slider" key={joint.key}>
                <span>{joint.label}</span>
                <input type="range" min={joint.min} max={joint.max} step={1} value={selectedKeyframe.pose[joint.key]} onChange={(event) => onUpdatePose(joint.key, Number(event.target.value))} />
                <output>{Math.round(selectedKeyframe.pose[joint.key])}°</output>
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
