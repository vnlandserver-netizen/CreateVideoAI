"use client";

import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  Clock3,
  Cloud,
  Download,
  FileDown,
  FileUp,
  CopyPlus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Film,
  Flame,
  Layers3,
  Library,
  KeyRound,
  MessageSquareText,
  AudioLines,
  Crosshair,
  Eye,
  EyeOff,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Redo2,
  ShieldCheck,
  Sparkles,
  Undo2,
  Square,
  Swords,
  WandSparkles,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, SetStateAction } from "react";
import { AnimationPreview, renderAnimationFrameToCanvas } from "@/components/animation-preview";
import { RigEditor } from "@/components/rig-editor";
import { AudioTimeline } from "@/components/audio-timeline";
import { CloudSyncPanel } from "@/components/cloud-sync-panel";
import { SpriteSheetEditor } from "@/components/sprite-sheet-editor";
import { MediaGenerationPanel } from "@/components/media-generation-panel";
import { DEFAULT_STORYBOARD } from "@/lib/default-storyboard";
import type { AnimationBeat, AnimationScene, SceneEnvironment, CharacterId, CharacterProportionSet, FootLocks, RigKeyframe, RigPose, Storyboard } from "@/lib/types";
import { compileBeatsToKeyframes, ensureRigKeyframes, evaluateRigFootLocks, evaluateRigPose, makeRigKeyframe, updatePoseValue } from "@/lib/rig-engine";
import { DEFAULT_CHARACTER_PROPORTIONS, getRigGeometry, normalizeCharacterProportions } from "@/lib/rig-geometry";
import { cloneRigKeyframes, findSelectedRigKeyframe, pasteRigKeyframes, retimeRigKeyframes } from "@/lib/keyframe-tools";
import { MAX_PROJECT_JSON_BYTES, parseSavedProject, type SavedProject } from "@/lib/project-storage";
import { MAX_PROJECT_FILE_BYTES, parseProjectFile, projectFilename, serializeProjectFile } from "@/lib/project-file";
import { deleteSceneAt, duplicateSceneAt, moveSceneTo } from "@/lib/scene-tools";
import { findAvailableBeatSlot, updateBeatTiming } from "@/lib/beat-timeline";
import { buildAudioCueEvents } from "@/lib/audio-cues";
import { createBezierMotionCurve, createPosePreset, createWalkCycleKeyframes, type PosePresetId } from "@/lib/animation-toolkit";
import { COMBO_LIBRARY, insertCombo } from "@/lib/combo-library";
import { buildGifFrameSchedule, quantizeRgb332 } from "@/lib/gif-encoder";
import { encodeAnimatedGifInWorker } from "@/lib/gif-worker-client";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { normalizeGenerationDurationSeconds } from "@/lib/storyboard-normalizer";
import { createCombatAudioBus, scheduleCombatAudio, type CombatAudioBus } from "@/lib/audio-engine";
import { analyzeSceneQuality, type SceneQualityReport } from "@/lib/scene-quality";
import { DIRECTOR_SKILLS, DEFAULT_DIRECTOR_SKILLS, toggleDirectorSkill, type DirectorSkillId } from "@/lib/director-skills";
import { CAMERA_ANGLES, CAMERA_MOVES, CAMERA_SHOTS, SHOT_ZOOM, evaluateCamera, type CameraKeyframe } from "@/lib/camera";
import type { PointerEvent as ReactPointerEvent } from "react";

const STORAGE_KEY = "stickforge-project-v4";
const LEGACY_STORAGE_KEY = "stickforge-project-v3";
const OLDER_STORAGE_KEY = "stickforge-project-v2";
const OLDEST_STORAGE_KEY = "stickforge-project-v1";
const MODELS = [
  { value: "openai/gpt-oss-20b", label: "GPT-OSS 20B", hint: "Recommended · Fast structured output" },
  { value: "openai/gpt-oss-120b", label: "GPT-OSS 120B", hint: "More capable · May be slower" },
  { value: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B", hint: "Preview · alternative structured output" },
];

function formatTime(frame: number) {
  const totalSeconds = frame / 24;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${seconds.toFixed(1).padStart(4, "0")}`;
}

function shortAction(action: string) {
  return action.length > 26 ? `${action.slice(0, 25)}…` : action;
}

type ReviewResult = {
  score: number;
  summary: string;
  passesCompleted?: number;
  totalPasses?: number;
  perspectives?: string[];
  issues: Array<{ severity: "critical" | "major" | "minor" | "info"; beatId: string; category: string; problem: string; recommendation: string }>;
  strengths: string[];
};

function createEditorId(prefix: string) {
  const uuid = globalThis.crypto?.randomUUID?.();
  return `${prefix}-${uuid ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`;
}

/** Keep AI review/regeneration context useful without sending a full dense timeline. */
function sampleAiReviewKeyframes(keyframes: RigKeyframe[], maxPerActor = 24) {
  return (["vector", "raze"] as const).flatMap((actor) => {
    const actorKeys = keyframes.filter((keyframe) => keyframe.actor === actor).sort((a, b) => a.frame - b.frame);
    if (actorKeys.length <= maxPerActor) return actorKeys;
    const sampled = new Map<number, RigKeyframe>();
    for (let index = 0; index < maxPerActor; index += 1) {
      const sourceIndex = Math.round(index * (actorKeys.length - 1) / Math.max(1, maxPerActor - 1));
      const keyframe = actorKeys[sourceIndex];
      if (keyframe) sampled.set(sourceIndex, keyframe);
    }
    return [...sampled.values()];
  }).map(({ frame, actor, label, pose }) => ({ frame, actor, label, pose }));
}

type ImportedAudioAsset = { id?: string; name: string; data: ArrayBuffer; volume: number; startFrame: number };

export function Studio() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);
  const [storyboard, setStoryboard] = useState<Storyboard>(DEFAULT_STORYBOARD);
  const storyboardRef = useRef<Storyboard>(DEFAULT_STORYBOARD);
  const historyRef = useRef<{ past: Storyboard[]; future: Storyboard[] }>({ past: [], future: [] });
  const transactionRef = useRef(false);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const [directManipulation, setDirectManipulation] = useState(true);
  const [showCollisions, setShowCollisions] = useState(false);

  const refreshHistoryCounts = useCallback(() => {
    setHistoryCounts({ undo: historyRef.current.past.length, redo: historyRef.current.future.length });
  }, []);

  const setStoryboardTracked = useCallback((action: SetStateAction<Storyboard>) => {
    const previous = storyboardRef.current;
    const next = typeof action === "function" ? (action as (current: Storyboard) => Storyboard)(previous) : action;
    if (next === previous) return;
    if (!transactionRef.current) {
      historyRef.current.past.push(previous);
      if (historyRef.current.past.length > 100) historyRef.current.past.shift();
      historyRef.current.future = [];
    }
    storyboardRef.current = next;
    setStoryboard(next);
    refreshHistoryCounts();
  }, [refreshHistoryCounts]);

  const beginStoryboardTransaction = useCallback(() => {
    if (transactionRef.current) return;
    historyRef.current.past.push(storyboardRef.current);
    if (historyRef.current.past.length > 100) historyRef.current.past.shift();
    historyRef.current.future = [];
    transactionRef.current = true;
    refreshHistoryCounts();
  }, [refreshHistoryCounts]);

  const endStoryboardTransaction = useCallback(() => {
    transactionRef.current = false;
    refreshHistoryCounts();
  }, [refreshHistoryCounts]);

  const undo = useCallback(() => {
    const previous = historyRef.current.past.pop();
    if (!previous) return;
    historyRef.current.future.push(storyboardRef.current);
    storyboardRef.current = previous;
    setStoryboard(previous);
    refreshHistoryCounts();
    setNotice("Undo: restored the previous project state.");
  }, [refreshHistoryCounts]);

  const redo = useCallback(() => {
    const next = historyRef.current.future.pop();
    if (!next) return;
    historyRef.current.past.push(storyboardRef.current);
    if (historyRef.current.past.length > 100) historyRef.current.past.shift();
    storyboardRef.current = next;
    setStoryboard(next);
    refreshHistoryCounts();
    setNotice("Redo: restored the next project state.");
  }, [refreshHistoryCounts]);
  const [projectName, setProjectName] = useState("Untitled animation");
  const [idea, setIdea] = useState("VECTOR and RAZE clash in a digital training arena. RAZE attacks with heavy explosive punches. VECTOR uses rapid dodges, parries and precise counter-combos. The fight escalates into a fast energy clash that cracks the arena floor. End with VECTOR's Overdrive dash punch.");
  const [durationSeconds, setDurationSeconds] = useState(20);
  const [intensity, setIntensity] = useState<"high" | "extreme">("extreme");
  const [model, setModel] = useState(MODELS[0].value);
  const [directorSkills, setDirectorSkills] = useState<DirectorSkillId[]>([...DEFAULT_DIRECTOR_SKILLS]);
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(DEFAULT_STORYBOARD.scenes[0].beats[0].id);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [groqConfigured, setGroqConfigured] = useState(false);
  const [accessCodeRequired, setAccessCodeRequired] = useState(false);
  const [securityConfigured, setSecurityConfigured] = useState(true);
  const [accessCode, setAccessCode] = useState("");
  const [activePanel, setActivePanel] = useState<"director" | "characters" | "assets" | "rig" | "combat" | "audio" | "cloud">("director");
  const [rigActor, setRigActor] = useState<CharacterId>("vector");
  const [selectedRigKeyframeId, setSelectedRigKeyframeId] = useState<string | null>(null);
  const [selectedRigKeyframeIds, setSelectedRigKeyframeIds] = useState<string[]>([]);
  const [clipboardCount, setClipboardCount] = useState(0);
  const rigClipboardRef = useRef<RigKeyframe[]>([]);
  const rigDragRef = useRef<{
    pointerId: number;
    startX: number;
    laneWidth: number;
    baseKeys: RigKeyframe[];
    selectedIds: string[];
    primaryFrame: number;
    lastDelta: number;
    transactionStarted: boolean;
    blockedReason?: "out-of-bounds" | "frame-conflict" | "nothing-selected";
  } | null>(null);
  const [showMotionPaths, setShowMotionPaths] = useState(true);
  const [onionSkin, setOnionSkin] = useState(false);
  const [showCombatZones, setShowCombatZones] = useState(false);
  const [masterSfxVolume, setMasterSfxVolume] = useState(0.72);
  const [musicTrack, setMusicTrack] = useState<ImportedAudioAsset | null>(null);
  const [dialogueTrack, setDialogueTrack] = useState<ImportedAudioAsset | null>(null);
  const [foleyTracks, setFoleyTracks] = useState<ImportedAudioAsset[]>([]);
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionReview, setVisionReview] = useState<{ score: number; summary: string; issues: Array<{ severity: "critical" | "major" | "minor" | "info"; frame: number; category: string; problem: string; recommendation: string }>; strengths: string[] } | null>(null);
  const [characterProportions, setCharacterProportions] = useState<CharacterProportionSet>(() => ({ vector: { ...DEFAULT_CHARACTER_PROPORTIONS.vector }, raze: { ...DEFAULT_CHARACTER_PROPORTIONS.raze } }));
  const [smearFrames, setSmearFrames] = useState(true);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [regenerateBusy, setRegenerateBusy] = useState(false);
  const [shotRegenerateBusy, setShotRegenerateBusy] = useState(false);
  const [shotRegenerateInstruction, setShotRegenerateInstruction] = useState("Make this shot more distinct, physically readable and fast. Preserve the exact frame window and continuity.");
  const [sceneQuality, setSceneQuality] = useState<SceneQualityReport | null>(null);
  const [sceneReview, setSceneReview] = useState<{
    score: number; summary: string; passesCompleted?: number; totalPasses?: number; perspectives?: string[];
    issues: Array<{ severity: "critical" | "major" | "minor" | "info"; beatId: string; category: string; problem: string; recommendation: string }>;
    strengths: string[];
  } | null>(null);
  const [savedAt, setSavedAt] = useState("Not saved");
  const [hydrated, setHydrated] = useState(false);
  const [storageWriteBlocked, setStorageWriteBlocked] = useState(false);
  const restoredProjectRef = useRef(false);
  const playbackFrameRef = useRef(0);
  const [speed, setSpeed] = useState<"fast" | "extreme">("fast");

  const selectOnlyRigKeyframe = (id: string | null) => {
    setSelectedRigKeyframeId(id);
    setSelectedRigKeyframeIds(id ? [id] : []);
  };

  const selectRigKeyframe = (keyframe: RigKeyframe, additive = false) => {
    setRigActor(keyframe.actor);
    setSelectedRigKeyframeId(keyframe.id);
    setSelectedRigKeyframeIds((current) => additive
      ? (current.includes(keyframe.id) ? current : [...current, keyframe.id])
      : [keyframe.id]);
    setCurrentFrame(keyframe.frame);
    setPlaying(false);
    setActivePanel("rig");
  };

  const activeScene = storyboard.scenes[activeSceneIndex] ?? storyboard.scenes[0];
  const totalFrames = activeScene?.durationFrames ?? 120;
  const activeRigKeyframes = useMemo(() => ensureRigKeyframes(activeScene?.rigKeyframes, activeScene?.beats ?? [], totalFrames), [activeScene, totalFrames]);
  const selectedRigKeyframe = useMemo(
    () => findSelectedRigKeyframe(activeRigKeyframes, selectedRigKeyframeId, rigActor),
    [activeRigKeyframes, rigActor, selectedRigKeyframeId]
  );
  const activeFootLocks = useMemo(() => evaluateRigFootLocks(activeRigKeyframes, rigActor, currentFrame), [activeRigKeyframes, rigActor, currentFrame]);
  const selectedBeat = useMemo(() => {
    const beat = activeScene?.beats.find((item) => item.id === selectedBeatId) ?? activeScene?.beats[0] ?? null;
    return beat ? normalizeBeatMetadata(beat) : null;
  }, [activeScene, selectedBeatId]);

  useEffect(() => {
    try {
      const storageKeys = [STORAGE_KEY, LEGACY_STORAGE_KEY, OLDER_STORAGE_KEY, OLDEST_STORAGE_KEY];
      for (const storageKey of storageKeys) {
        let raw: string | null = null;
        try {
          raw = window.localStorage.getItem(storageKey);
        } catch {
          break;
        }
        if (!raw) continue;
        const saved = parseSavedProject(raw);
        if (!saved) {
          const recoveryKey = `${storageKey}-recovery`;
          try {
            const existingRecovery = window.localStorage.getItem(recoveryKey);
            if (existingRecovery) {
              setStorageWriteBlocked(true);
              setNotice("Một dữ liệu project không hợp lệ đã được giữ nguyên vì recovery backup đã tồn tại. Autosave tạm dừng để tránh ghi đè dữ liệu.");
            } else {
              window.localStorage.setItem(recoveryKey, raw);
              window.localStorage.removeItem(storageKey);
              setNotice("Một project cũ không hợp lệ đã được sao lưu vào localStorage recovery trước khi bỏ qua.");
            }
          } catch {
            setStorageWriteBlocked(true);
            setNotice("Không thể sao lưu project không hợp lệ. Autosave đã tạm dừng để bảo vệ dữ liệu cũ.");
          }
          continue;
        }

        restoredProjectRef.current = true;
        storyboardRef.current = saved.storyboard;
        setStoryboard(saved.storyboard);
        historyRef.current = { past: [], future: [] };
        refreshHistoryCounts();
        setActiveSceneIndex(0);
        setSelectedBeatId(saved.storyboard.scenes[0]?.beats[0]?.id ?? null);
        setProjectName(saved.projectName);
        setIdea(saved.idea);
        setDurationSeconds(saved.durationSeconds);
        setIntensity(saved.intensity);
        setModel(saved.model);
        setSpeed(saved.speed);
        setCharacterProportions(saved.characterProportions);
        if (storageKey !== STORAGE_KEY) setNotice("Đã khôi phục project cũ và sẽ lưu theo định dạng mới.");
        break;
      }
    } catch {
      setNotice("Không thể đọc project đã lưu. Demo project vẫn được giữ nguyên.");
    } finally {
      // Do not let the first autosave overwrite a project before hydration finishes.
      setHydrated(true);
    }

    fetch("/api/health", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Health check failed.");
        return response.json();
      })
      .then((data: { groqConfigured?: boolean; accessCodeRequired?: boolean; securityConfigured?: boolean; model?: string }) => {
        setGroqConfigured(Boolean(data.groqConfigured));
        setAccessCodeRequired(Boolean(data.accessCodeRequired));
        setSecurityConfigured(data.securityConfigured !== false);
        if (!restoredProjectRef.current && typeof data.model === "string" && MODELS.some((item) => item.value === data.model)) {
          setModel(data.model);
        }
      })
      .catch(() => {
        setGroqConfigured(false);
        setSecurityConfigured(false);
      });
  }, [refreshHistoryCounts]);

  useEffect(() => {
    if (!hydrated || storageWriteBlocked) return;
    try {
      const serialized = JSON.stringify({ storyboard, projectName, idea, durationSeconds, intensity, model, speed, characterProportions });
      // Keep the autosaved file within the same parser limit used during hydration.
      // Never replace a valid previous save with a project that cannot be restored.
      if (new TextEncoder().encode(serialized).byteLength > MAX_PROJECT_JSON_BYTES) {
        setSavedAt("Save blocked · project too large");
        setNotice("Autosave tạm dừng: project vượt giới hạn lưu an toàn 5 MiB UTF-8. Bản lưu trước đó vẫn được giữ nguyên; hãy giảm số keyframe hoặc scene trước khi tiếp tục.");
        return;
      }
      window.localStorage.setItem(STORAGE_KEY, serialized);
      setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    } catch {
      setSavedAt("Storage unavailable");
      setNotice("Không thể autosave vào localStorage. Bản lưu trước đó chưa bị thay thế.");
    }
  }, [hydrated, storageWriteBlocked, storyboard, projectName, idea, durationSeconds, intensity, model, speed, characterProportions]);

  useEffect(() => {
    playbackFrameRef.current = currentFrame;
  }, [currentFrame]);

  // The storyboard is authoritative after scene add/duplicate/delete, import, undo and redo.
  useEffect(() => {
    if (hydrated && Number.isFinite(storyboard.durationSeconds)) {
      setDurationSeconds(storyboard.durationSeconds);
    }
  }, [hydrated, storyboard.durationSeconds]);

  // Keep editor selection valid after scene mutations and history restoration.
  useEffect(() => {
    if (!storyboard.scenes.length) return;
    const boundedIndex = Math.max(0, Math.min(activeSceneIndex, storyboard.scenes.length - 1));
    if (boundedIndex !== activeSceneIndex) setActiveSceneIndex(boundedIndex);
    const scene = storyboard.scenes[boundedIndex];
    if (!scene.beats.some((beat) => beat.id === selectedBeatId)) {
      setSelectedBeatId(scene.beats[0]?.id ?? null);
    }
    if (currentFrame >= scene.durationFrames) {
      setCurrentFrame(Math.max(0, scene.durationFrames - 1));
      setPlaying(false);
    }
  }, [storyboard.scenes, activeSceneIndex, selectedBeatId, currentFrame]);

  useEffect(() => {
    if (!playing || !activeScene) return;
    // A boundary key may sit exactly at durationFrames to define the final pose.
    // It is not a playable frame, so starting playback from it must restart at zero.
    if (playbackFrameRef.current >= totalFrames) {
      playbackFrameRef.current = 0;
      setCurrentFrame(0);
    }
    let animationFrameId = 0;
    let previousTimestamp = 0;
    let fractionalFrames = 0;
    const playbackRate = exporting ? 1 : speed === "extreme" ? 1.35 : 1;

    const tick = (timestamp: number) => {
      if (previousTimestamp === 0) previousTimestamp = timestamp;
      const elapsed = Math.min(250, Math.max(0, timestamp - previousTimestamp));
      previousTimestamp = timestamp;
      fractionalFrames += (elapsed * 24 * playbackRate) / 1000;
      const advance = Math.floor(fractionalFrames);
      if (advance > 0) {
        fractionalFrames -= advance;
        const nextFrame = playbackFrameRef.current + advance;
        if (exporting && nextFrame >= totalFrames) {
          playbackFrameRef.current = Math.max(0, totalFrames - 1);
          setCurrentFrame(playbackFrameRef.current);
          setPlaying(false);
          return;
        }
        playbackFrameRef.current = nextFrame >= totalFrames ? nextFrame % totalFrames : nextFrame;
        setCurrentFrame(playbackFrameRef.current);
      }
      animationFrameId = window.requestAnimationFrame(tick);
    };

    animationFrameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [playing, totalFrames, activeScene, speed, exporting]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (typing || !(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "z" && event.shiftKey) { event.preventDefault(); redo(); }
      else if (event.key.toLowerCase() === "z") { event.preventDefault(); undo(); }
      else if (event.key.toLowerCase() === "y") { event.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo]);

  const selectScene = useCallback((index: number) => {
    setActiveSceneIndex(index);
    setCurrentFrame(0);
    setSelectedBeatId(storyboard.scenes[index]?.beats[0]?.id ?? null);
    selectOnlyRigKeyframe(null);
    setPlaying(false);
  }, [storyboard.scenes]);

  const updateBeat = useCallback((beatId: string, patch: Partial<AnimationBeat>) => {
    const scene = storyboardRef.current.scenes[activeSceneIndex];
    if (!scene) return;
    const timePatch = patch.startFrame !== undefined || patch.endFrame !== undefined
      ? updateBeatTiming(scene.beats, beatId, { startFrame: patch.startFrame, endFrame: patch.endFrame }, scene.durationFrames)
      : null;
    if (timePatch && !timePatch.ok) {
      setNotice(timePatch.reason === "overlap"
        ? "Beat không được chồng thời gian với beat khác. Hãy chọn một khoảng trống."
        : "Khoảng frame không hợp lệ.");
      return;
    }
    const boundedPatch: Partial<AnimationBeat> = { ...patch };
    for (const key of ["action", "move", "target", "effect"] as const) {
      if (typeof boundedPatch[key] === "string") boundedPatch[key] = boundedPatch[key]!.slice(0, 240);
    }
    if (timePatch?.beat) {
      boundedPatch.startFrame = timePatch.beat.startFrame;
      boundedPatch.endFrame = timePatch.beat.endFrame;
    }
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((item, index) => index !== activeSceneIndex ? item : {
        ...item,
        beats: item.beats.map((beat) => {
          if (beat.id !== beatId) return beat;
          const updated = { ...beat, ...boundedPatch };
          const actorChanged = Object.prototype.hasOwnProperty.call(boundedPatch, "actor") && !Object.prototype.hasOwnProperty.call(boundedPatch, "targetActor");
          if (actorChanged) {
            updated.targetActor = updated.actor === "both" ? "none" : updated.actor === "vector" ? "raze" : "vector";
          }
          const textChanged = ["action", "move", "target", "effect"].some((key) => Object.prototype.hasOwnProperty.call(boundedPatch, key));
          return textChanged
            ? normalizeBeatMetadata({ ...updated, actionType: undefined, targetActor: actorChanged ? updated.targetActor : undefined, reaction: undefined, trajectory: undefined, contactRatio: undefined, vfx: undefined, sound: undefined })
            : updated;
        }).sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame)
      })
    }));
  }, [activeSceneIndex, setStoryboardTracked]);

  const updateCameraAtPlayhead = (patch: Partial<CameraKeyframe>) => {
    if (!activeScene) return;
    const currentKeys = activeScene.cameraKeyframes ?? [];
    if (!currentKeys.some((key) => key.frame === currentFrame) && currentKeys.length >= 8) {
      setNotice("Camera timeline supports up to 8 keyframes. Update an existing frame or remove a key before adding another.");
      return;
    }
    const base = evaluateCamera(currentKeys, currentFrame);
    const nextKey: CameraKeyframe = { frame: currentFrame, ...base, ...patch };
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => index !== activeSceneIndex ? scene : {
        ...scene,
        cameraKeyframes: [...(scene.cameraKeyframes ?? []).filter((key) => key.frame !== currentFrame), nextKey].sort((a, b) => a.frame - b.frame)
      })
    }));
  };

  const resetSceneCamera = () => {
    if (!activeScene) return;
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, cameraKeyframes: [] } : scene) }));
    setNotice("Camera reset to neutral full-stage framing for this scene.");
  };

  const setCameraAtPlayhead = (patch: Partial<CameraKeyframe>) => updateCameraAtPlayhead(patch);

  const generateStoryboard = async () => {
    setError("");
    setNotice("");
    if (!securityConfigured) {
      setError("Deployment chưa được bảo vệ. Hãy cấu hình STICKFORGE_ACCESS_CODE có ít nhất 16 ký tự trong Environment Variables.");
      return;
    }
    if (!groqConfigured) {
      setError("Groq chưa được cấu hình. Thêm GROQ_API_KEY trong .env.local hoặc Vercel Environment Variables.");
      return;
    }
    if (accessCodeRequired && !accessCode.trim()) {
      setError("Nhập Studio Access Code đã cấu hình trong môi trường server.");
      return;
    }
    const generationDurationSeconds = normalizeGenerationDurationSeconds(durationSeconds);
    const durationAdjusted = generationDurationSeconds !== durationSeconds;
    setGenerating(true);
    setPlaying(false);
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessCodeRequired ? { "x-studio-access-code": accessCode } : {})
        },
        body: JSON.stringify({ idea, durationSeconds: generationDurationSeconds, intensity, model, directorSkills })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Không thể tạo storyboard.");
      const nextStoryboard = data.storyboard as Storyboard;
      if (!nextStoryboard?.scenes?.length) throw new Error("AI trả về storyboard rỗng.");
      const storyboardWithRigs: Storyboard = {
        ...nextStoryboard,
        scenes: nextStoryboard.scenes.map((scene) => ({ ...scene, rigKeyframes: compileBeatsToKeyframes(scene.beats, scene.durationFrames) }))
      };
      setStoryboardTracked(storyboardWithRigs);
      setProjectName(nextStoryboard.title);
      setActiveSceneIndex(0);
      setSelectedBeatId(storyboardWithRigs.scenes[0]?.beats[0]?.id ?? null);
      selectOnlyRigKeyframe(storyboardWithRigs.scenes[0]?.rigKeyframes?.[0]?.id ?? null);
      setCurrentFrame(0);
      const durationNote = durationAdjusted
        ? ` Độ dài timeline hiện tại là ${storyboard.durationSeconds.toFixed(2)}s; API tạo mới nhận 8–60 giây nguyên nên yêu cầu đã được chuẩn hóa thành ${generationDurationSeconds}s.`
        : "";
      setNotice(`Storyboard đã được tạo bằng ${data.model ?? model}.${durationNote}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Có lỗi không xác định khi gọi Groq.");
    } finally {
      setGenerating(false);
    }
  };

  const updateCharacterProportion = (actor: CharacterId, key: keyof CharacterProportionSet[CharacterId], value: number) => {
    if (!Number.isFinite(value)) return;
    setCharacterProportions((current) => ({
      ...current,
      [actor]: normalizeCharacterProportions({ ...current[actor], [key]: value }, actor)
    }));
  };

  const resetCharacterProportions = (actor: CharacterId) => {
    setCharacterProportions((current) => ({ ...current, [actor]: { ...DEFAULT_CHARACTER_PROPORTIONS[actor] } }));
    setNotice(`${actor.toUpperCase()} proportions restored to its design defaults.`);
  };

  const applyPosePreset = (preset: PosePresetId) => {
    const keyframe = ensureEditableKeyframe(rigActor);
    const base = evaluateRigPose(activeRigKeyframes, rigActor, currentFrame, characterProportions[rigActor]);
    const pose = createPosePreset(rigActor, preset, base);
    updateRigKeyframe(keyframe.id, { pose });
    setNotice(`Applied ${preset} pose to ${rigActor.toUpperCase()} at frame ${currentFrame}.`);
  };

  const applyWalkCycle = (mode: "walk" | "run") => {
    if (!activeScene) return;
    const base = evaluateRigPose(activeRigKeyframes, rigActor, currentFrame, characterProportions[rigActor]);
    const cycle = createWalkCycleKeyframes(rigActor, currentFrame, base, () => createEditorId("walk"), mode);
    if (cycle.some((key) => key.frame > totalFrames)) {
      setError("Không đủ thời lượng scene để chèn walk/run cycle 1 nhịp. Hãy đặt playhead sớm hơn hoặc tăng thời lượng scene.");
      return;
    }
    const occupied = new Set(activeRigKeyframes.filter((key) => key.actor === rigActor).map((key) => key.frame));
    if (cycle.some((key) => occupied.has(key.frame))) {
      setError("Walk/run cycle bị trùng frame với keyframe hiện có. Hãy chọn khoảng trống trên timeline.");
      return;
    }
    const next = [...activeRigKeyframes, ...cycle].sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, rigKeyframes: next } : scene) }));
    setSelectedRigKeyframeId(cycle[0].id);
    setSelectedRigKeyframeIds([cycle[0].id]);
    setNotice(`Inserted ${mode} cycle with ${cycle.length} editable keys for ${rigActor.toUpperCase()}.`);
    setError("");
  };

  const setSelectedMotionCurve = (style: "linear" | "arc" | "dash" | "settle") => {
    if (!selectedRigKeyframe) return;
    updateRigKeyframe(selectedRigKeyframe.id, { motionCurve: style === "linear" ? undefined : createBezierMotionCurve(rigActor, style) });
    setNotice(style === "linear" ? "Root trajectory set to linear." : `Root trajectory set to cubic Bezier ${style}.`);
  };

  const addCombo = (comboId: string) => {
    if (!activeScene) return;
    const result = insertCombo(comboId, rigActor, activeScene.beats, currentFrame, activeScene.durationFrames, () => createEditorId("combo"));
    if (!result.ok) {
      const message = result.error === "beat-limit" ? "Scene đã đạt giới hạn 32 beat." : result.error === "no-space" ? "Không còn khoảng trống cho combo này. Hãy chọn frame sớm hơn hoặc tăng thời lượng scene." : "Không tìm thấy combo preset.";
      setError(message);
      return;
    }
    const first = Math.min(...result.beats.map((beat) => beat.startFrame));
    const last = Math.max(...result.beats.map((beat) => beat.endFrame));
    const generated = compileBeatsToKeyframes(result.beats, activeScene.durationFrames).filter((key) => key.frame >= first && key.frame <= last);
    const kept = activeRigKeyframes.filter((key) => key.frame < first || key.frame > last);
    const merged = [...kept, ...generated].sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, beats: [...scene.beats, ...result.beats].sort((a, b) => a.startFrame - b.startFrame), rigKeyframes: merged } : scene) }));
    setSelectedBeatId(result.beats[0].id);
    setCurrentFrame(result.beats[0].startFrame);
    setNotice(`Inserted ${COMBO_LIBRARY.find((combo) => combo.id === comboId)?.name ?? "combo"} for ${rigActor.toUpperCase()}. Keys inside the combo window were regenerated.`);
    setError("");
  };

  const runEngineQualityCheck = () => {
    if (!activeScene) return;
    const report = analyzeSceneQuality(activeScene);
    setSceneQuality(report);
    setNotice(`Engine QA complete · ${report.checks.passed}/${report.checks.total} checks passed · score ${report.score}/100.`);
  };

  const reviewActiveScene = async () => {
    if (!activeScene || !securityConfigured || (accessCodeRequired && !accessCode.trim())) {
      setError(!securityConfigured ? "Configure STICKFORGE_ACCESS_CODE on the server first." : "Enter the Studio Access Code first.");
      return;
    }
    setReviewBusy(true); setError(""); setSceneReview(null);
    try {
      const context = storyboard.scenes.map((scene, index) => `${index + 1}. ${scene.title}: ${scene.summary}`).join("\n");
      const response = await fetch("/api/review-scene", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(accessCodeRequired ? { "x-studio-access-code": accessCode } : {}) },
        body: JSON.stringify({ scene: { id: activeScene.id, title: activeScene.title, summary: activeScene.summary, durationFrames: activeScene.durationFrames, beats: activeScene.beats, rigKeyframes: sampleAiReviewKeyframes(activeRigKeyframes), cameraKeyframes: activeScene.cameraKeyframes, environment: activeScene.environment, environmentProps: activeScene.environmentProps }, context, model })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Scene review failed.");
      setSceneReview({ ...(data.review as ReviewResult), passesCompleted: Number(data.passesCompleted ?? 1), totalPasses: Number(data.totalPasses ?? 1), perspectives: Array.isArray(data.perspectives) ? data.perspectives : [] });
      setNotice(`AI review finished · ${data.passesCompleted ?? 1}/${data.totalPasses ?? 1} passes · score ${data.review.score}/100.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Scene review failed."); }
    finally { setReviewBusy(false); }
  };

  const regenerateActiveScene = async () => {
    if (!activeScene || !securityConfigured || (accessCodeRequired && !accessCode.trim())) {
      setError(!securityConfigured ? "Configure STICKFORGE_ACCESS_CODE on the server first." : "Enter the Studio Access Code first.");
      return;
    }
    setRegenerateBusy(true); setError("");
    try {
      const context = storyboard.scenes.map((scene, index) => `${index + 1}. ${scene.title}: ${scene.summary}`).join("\n");
      const response = await fetch("/api/regenerate-scene", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(accessCodeRequired ? { "x-studio-access-code": accessCode } : {}) },
        body: JSON.stringify({
          scene: { id: activeScene.id, title: activeScene.title, summary: activeScene.summary, durationFrames: activeScene.durationFrames, beats: activeScene.beats, rigKeyframes: sampleAiReviewKeyframes(activeRigKeyframes), cameraKeyframes: activeScene.cameraKeyframes, environment: activeScene.environment, environmentProps: activeScene.environmentProps },
          context,
          instruction: "Improve combat readability, fast timing, distinct attacks, spatial continuity, contact and visible target reactions. Keep scene duration exactly the same. Do not use slow motion.",
          reviewIssues: sceneReview?.issues.map((issue) => `${issue.severity}: ${issue.problem}. Fix: ${issue.recommendation}`) ?? [],
          model
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Scene regeneration failed.");
      const replacement = data.scene as AnimationScene;
      const withKeys = { ...replacement, rigKeyframes: compileBeatsToKeyframes(replacement.beats, replacement.durationFrames) };
      setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? withKeys : scene) }));
      setSelectedBeatId(withKeys.beats[0]?.id ?? null);
      setCurrentFrame(0);
      setSceneReview(null);
      setNotice(`Scene regenerated with ${data.model ?? model}; other scenes were preserved.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Scene regeneration failed."); }
    finally { setRegenerateBusy(false); }
  };

  const importAudioTrack = async (kind: "music" | "dialogue" | "foley", file: File) => {
    const allowed = /\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(file.name) || file.type.startsWith("audio/");
    if (!allowed) { setError("Choose an MP3, WAV, OGG, M4A, AAC or browser-supported audio file."); return; }
    if (file.size > 12 * 1024 * 1024) { setError("Audio track limit is 12 MiB per file."); return; }
    if (kind === "foley" && foleyTracks.length >= 24) { setError("Foley track limit is 24 clips. Remove a clip before adding another."); return; }
    if (kind === "foley" && foleyTracks.reduce((total, track) => total + track.data.byteLength, 0) + file.size > 48 * 1024 * 1024) { setError("Combined Foley media is limited to 48 MiB per project session."); return; }
    try {
      const data = await file.arrayBuffer();
      if (!data.byteLength) throw new Error("The selected audio file is empty.");
      const asset = { id: createEditorId("foley"), name: file.name.slice(0, 120), data, volume: kind === "music" ? 0.42 : kind === "dialogue" ? 0.85 : 0.9, startFrame: kind === "foley" ? currentFrame : 0 };
      if (kind === "music") setMusicTrack(asset); else if (kind === "dialogue") setDialogueTrack(asset); else setFoleyTracks((current) => [...current, asset]);
      setNotice(`${kind === "music" ? "Music" : kind === "dialogue" ? "Dialogue" : "Foley"} track imported for this browser session.`);
      setError("");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to read audio file."); }
  };
  const clearAudioTrack = (kind: "music" | "dialogue") => { if (kind === "music") setMusicTrack(null); else setDialogueTrack(null); };
  const removeFoleyTrack = (id: string) => setFoleyTracks((current) => current.filter((track) => track.id !== id));
  const updateFoleyTrackVolume = (id: string, value: number) => {
    const volume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
    setFoleyTracks((current) => current.map((track) => track.id === id ? { ...track, volume } : track));
  };
  const updateAudioTrackVolume = (kind: "music" | "dialogue", value: number) => {
    const volume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
    if (kind === "music") setMusicTrack((current) => current ? { ...current, volume } : current);
    else if (kind === "dialogue") setDialogueTrack((current) => current ? { ...current, volume } : current);
  };
  const updateFoleyStartFrame = (id: string, startFrame: number) => setFoleyTracks((current) => current.map((track) => track.id === id ? { ...track, startFrame: Math.max(0, Math.min(totalFrames - 1, Math.round(startFrame))) } : track));
  const importGeneratedFoley = async (name: string, dataUrl: string) => {
    try {
      const comma = dataUrl.indexOf(",");
      if (comma < 0) throw new Error("Generated Foley data URL is invalid.");
      const binary = atob(dataUrl.slice(comma + 1));
      if (!binary.length || binary.length > 8 * 1024 * 1024) throw new Error("Generated Foley file is empty or too large.");
      if (foleyTracks.length >= 24) throw new Error("Foley track limit is 24 clips. Remove a clip before generating another.");
      if (foleyTracks.reduce((total, track) => total + track.data.byteLength, 0) + binary.length > 48 * 1024 * 1024) throw new Error("Combined Foley media is limited to 48 MiB per project session.");
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      const audioBuffer = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(audioBuffer).set(bytes);
      setFoleyTracks((current) => [...current, { id: createEditorId("foley"), name: name.slice(0, 120), data: audioBuffer, volume: 0.9, startFrame: selectedBeat ? selectedBeat.startFrame + Math.round((selectedBeat.endFrame - selectedBeat.startFrame) * selectedBeat.contactRatio) : currentFrame }]);
      setActivePanel("audio");
      setNotice("AI Foley added to the timeline at the selected beat's impact frame.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to import generated Foley."); }
  };

  const analyzeRenderedFrames = async () => {
    if (!activeScene) return;
    setVisionBusy(true); setError(""); setVisionReview(null);
    try {
      const source = document.createElement("canvas");
      source.width = 960; source.height = 540;
      const preview = document.createElement("canvas");
      preview.width = 640; preview.height = 360;
      const previewContext = preview.getContext("2d");
      if (!previewContext) throw new Error("Unable to prepare the frame review canvas.");
      const sampleFrames = [...new Set([0, Math.round((activeScene.durationFrames - 1) * 0.25), Math.round((activeScene.durationFrames - 1) * 0.5), Math.round((activeScene.durationFrames - 1) * 0.75), Math.max(0, activeScene.durationFrames - 1)])];
      const frames = sampleFrames.map((frame) => {
        renderAnimationFrameToCanvas(source, frame, activeScene.durationFrames, activeSceneIndex, activeScene.beats, activeRigKeyframes, characterProportions, activeScene.cameraKeyframes, activeScene.environment, activeScene.environmentProps);
        previewContext.clearRect(0, 0, preview.width, preview.height);
        previewContext.drawImage(source, 0, 0, preview.width, preview.height);
        return { frame, imageDataUrl: preview.toDataURL("image/jpeg", 0.68) };
      });
      const response = await fetch("/api/media/vision", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(accessCode.trim() ? { "x-studio-access-code": accessCode.trim() } : {}) },
        body: JSON.stringify({ title: activeScene.title, frames })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Rendered-frame visual QA failed.");
      setVisionReview(data.review);
      setNotice(`Vision QA analyzed ${data.framesAnalyzed} rendered keyframes with ${data.model}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Rendered-frame visual QA failed."); }
    finally { setVisionBusy(false); }
  };

  const regenerateSelectedBeat = async () => {
    if (!activeScene || !selectedBeat || !securityConfigured || (accessCodeRequired && !accessCode.trim())) {
      setError(!securityConfigured ? "Configure STICKFORGE_ACCESS_CODE on the server first." : accessCodeRequired && !accessCode.trim() ? "Enter the Studio Access Code first." : "Select a shot to regenerate.");
      return;
    }
    setShotRegenerateBusy(true); setError("");
    try {
      const context = storyboard.scenes.map((scene, index) => `${index + 1}. ${scene.title}: ${scene.summary}`).join("\n");
      const response = await fetch("/api/regenerate-beat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(accessCodeRequired ? { "x-studio-access-code": accessCode } : {}) },
        body: JSON.stringify({
          scene: { id: activeScene.id, title: activeScene.title, summary: activeScene.summary, durationFrames: activeScene.durationFrames, beats: activeScene.beats, rigKeyframes: sampleAiReviewKeyframes(activeRigKeyframes), cameraKeyframes: activeScene.cameraKeyframes, environment: activeScene.environment, environmentProps: activeScene.environmentProps },
          beatId: selectedBeat.id,
          instruction: shotRegenerateInstruction,
          context,
          model
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Shot regeneration failed.");
      const replacement = data.beat as AnimationBeat;
      const updatedBeats = activeScene.beats.map((beat) => beat.id === replacement.id ? replacement : beat);
      const generated = compileBeatsToKeyframes(updatedBeats, activeScene.durationFrames).filter((key) => key.frame >= replacement.startFrame && key.frame <= replacement.endFrame);
      const kept = activeRigKeyframes.filter((key) => key.frame < replacement.startFrame || key.frame > replacement.endFrame);
      const merged = [...kept, ...generated].sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
      setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, beats: updatedBeats, rigKeyframes: merged } : scene) }));
      setSelectedBeatId(replacement.id);
      setCurrentFrame(replacement.startFrame);
      setNotice(`Regenerated shot ${replacement.id}; original frame window and surrounding shots were preserved.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Shot regeneration failed."); }
    finally { setShotRegenerateBusy(false); }
  };

  const previewSound = async (cue: import("@/lib/types").SoundCue, impact: number) => {
    if (cue === "none") return;
    let bus: CombatAudioBus | null = null;
    try {
      bus = await createCombatAudioBus(masterSfxVolume, true);
      scheduleCombatAudio(bus, [{ frame: 0, cue, intensity: impact, beatId: "preview" }], 24, 0.03);
      window.setTimeout(() => {
        if (bus && bus.context.state !== "closed") void bus.context.close();
      }, 1200);
    } catch (caught) {
      if (bus && bus.context.state !== "closed") await bus.context.close();
      setError(caught instanceof Error ? caught.message : "Audio preview failed.");
    }
  };

  const exportGif = async () => {
    const exportFrames = storyboard.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0);
    if (exportFrames > 10 * 24) { setError("GIF preview is limited to 10 seconds. Use WebM/MP4 for the full film."); return; }
    if (!exportFrames) return;
    setExporting(true); setExportProgress(0); setError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 480; canvas.height = 270;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("GIF canvas could not be initialized.");
      context.setTransform(0.5, 0, 0, 0.5, 0, 0);
      const frames: Array<{ pixels: Uint8Array; delayCentiseconds: number }> = [];
      const scenes = storyboard.scenes.map((scene, index) => ({
        scene,
        index,
        startFrame: 0,
        keys: ensureRigKeyframes(scene.rigKeyframes, scene.beats, scene.durationFrames)
      }));
      let sceneOffset = 0;
      for (const item of scenes) {
        item.startFrame = sceneOffset;
        sceneOffset += item.scene.durationFrames;
      }
      const schedule = buildGifFrameSchedule(exportFrames, 24, 2);
      let sceneIndex = 0;
      for (const sample of schedule) {
        if (document.hidden) throw new Error("Keep the STICKFORGE tab visible while exporting GIF.");
        while (sceneIndex < scenes.length - 1 && sample.frame >= scenes[sceneIndex].startFrame + scenes[sceneIndex].scene.durationFrames) {
          sceneIndex += 1;
        }
        const current = scenes[sceneIndex];
        const localFrame = sample.frame - current.startFrame;
        renderAnimationFrameToCanvas(canvas, localFrame, current.scene.durationFrames, current.index, current.scene.beats, current.keys, characterProportions, current.scene.cameraKeyframes, current.scene.environment, current.scene.environmentProps);
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        frames.push({ pixels: quantizeRgb332(image.data), delayCentiseconds: sample.delayCentiseconds });
        const completedFrames = sample.frame + sample.sourceFrameCount;
        if (completedFrames % 24 === 0 || completedFrames >= exportFrames) setExportProgress(Math.round(Math.min(exportFrames, completedFrames) / exportFrames * 85));
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
      setExportProgress(92);
      const bytes = await encodeAnimatedGifInWorker(canvas.width, canvas.height, frames, 0);
      const blob = new Blob([bytes], { type: "image/gif" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const slug = (projectName || "stickforge-film").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "stickforge-film";
      anchor.href = url; anchor.download = `${slug}-preview.gif`; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
      setExportProgress(100);
      setNotice(`Animated GIF exported · ${frames.length} frames · 480×270 · 12 FPS · silent preview.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "GIF export failed."); }
    finally { setExporting(false); }
  };

  const addScene = () => {
    if (storyboard.scenes.length >= 6) {
      setError("Một project hiện hỗ trợ tối đa 6 scene. Hãy chỉnh sửa hoặc gộp scene hiện có.");
      return;
    }
    if (storyboard.durationSeconds + 5 > 60) {
      setError("Project đã đạt giới hạn 60 giây. Hãy giảm thời lượng hoặc gộp scene trước khi thêm scene mới.");
      return;
    }
    setError("");
    const newIndex = storyboard.scenes.length;
    const newScene: AnimationScene = {
      id: createEditorId("scene"),
      title: `New scene ${newIndex + 1}`,
      durationFrames: 120,
      summary: "A new scene. Edit the beats to define its action.",
      beats: [{
        id: createEditorId("beat"),
        startFrame: 0,
        endFrame: 48,
        actor: "vector",
        action: "Quick dash punch",
        move: "linear burst",
        target: "raze",
        effect: "cyan speed trail",
        impact: 3
      }],
      rigKeyframes: []
    };
    newScene.rigKeyframes = compileBeatsToKeyframes(newScene.beats, newScene.durationFrames);
    setStoryboardTracked((current) => ({ ...current, durationSeconds: current.durationSeconds + newScene.durationFrames / 24, scenes: [...current.scenes, newScene] }));
    setDurationSeconds((current) => current + newScene.durationFrames / 24);
    setActiveSceneIndex(newIndex);
    setSelectedBeatId(newScene.beats[0].id);
    selectOnlyRigKeyframe(newScene.rigKeyframes?.[0]?.id ?? null);
    setCurrentFrame(0);
    setPlaying(false);
  };

  const addBeat = () => {
    if (!activeScene) return;
    if (activeScene.beats.length >= 32) {
      setError("Một scene hỗ trợ tối đa 32 beat để giữ timeline dễ quản lý.");
      return;
    }
    setError("");
    const slot = findAvailableBeatSlot(activeScene.beats, activeScene.durationFrames, currentFrame, 18, 8);
    if (!slot) {
      setError("Không còn khoảng trống đủ dài để thêm beat. Hãy rút ngắn hoặc sắp xếp lại beat hiện có.");
      return;
    }
    const id = createEditorId("beat");
    const beat: AnimationBeat = {
      id,
      ...slot,
      actor: "vector",
      action: "New fast action",
      move: "quick burst",
      target: "opponent",
      effect: "speed lines",
      impact: 2
    };
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? {
        ...scene,
        beats: [...scene.beats, beat].sort((a, b) => a.startFrame - b.startFrame),
        // Preserve hand-edited rig keys. Use the explicit Rebuild action when the user
        // wants the new beat compiled into automatic poses.
        rigKeyframes: ensureRigKeyframes(scene.rigKeyframes, scene.beats, scene.durationFrames)
      } : scene)
    }));
    setSelectedBeatId(id);
    selectOnlyRigKeyframe(null);
    setNotice("Đã thêm beat. Keyframe thủ công được giữ nguyên; chọn ‘Rebuild Motion 2.0 from beats’ để tạo lại chuyển động tự động.");
  };

  const updateRigKeyframe = (keyframeId: string, patch: Partial<RigKeyframe>) => {
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => {
        if (index !== activeSceneIndex) return scene;
        const keyframes = ensureRigKeyframes(scene.rigKeyframes, scene.beats, scene.durationFrames);
        return { ...scene, rigKeyframes: keyframes.map((keyframe) => keyframe.id === keyframeId ? { ...keyframe, ...patch } : keyframe) };
      })
    }));
  };

  const addRigKeyframe = () => {
    if (!activeScene) return;
    const existing = activeRigKeyframes.find((keyframe) => keyframe.actor === rigActor && keyframe.frame === currentFrame);
    if (existing) {
      selectOnlyRigKeyframe(existing.id);
      setNotice(`Đã có keyframe ${rigActor.toUpperCase()} tại frame ${currentFrame}; keyframe hiện có đã được chọn.`);
      setPlaying(false);
      return;
    }
    const pose = evaluateRigPose(activeRigKeyframes, rigActor, currentFrame, characterProportions[rigActor]);
    const keyframe = makeRigKeyframe(rigActor, currentFrame, pose, `${rigActor.toUpperCase()} frame ${currentFrame}`);
    const next = [...activeRigKeyframes, keyframe].sort((a, b) => a.frame - b.frame);
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, rigKeyframes: next } : scene) }));
    selectOnlyRigKeyframe(keyframe.id);
    setPlaying(false);
  };

  const deleteRigKeyframe = () => {
    if (!selectedRigKeyframe) return;
    const actorFrames = activeRigKeyframes.filter((keyframe) => keyframe.actor === rigActor);
    if (actorFrames.length <= 1) { setNotice("Mỗi nhân vật cần giữ ít nhất một keyframe."); return; }
    const remaining = activeRigKeyframes.filter((keyframe) => keyframe.id !== selectedRigKeyframe.id);
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, rigKeyframes: remaining } : scene) }));
    selectOnlyRigKeyframe(remaining.find((keyframe) => keyframe.actor === rigActor)?.id ?? null);
  };

  const updateSelectedRigPose = (key: keyof RigPose, value: number) => {
    if (!selectedRigKeyframe) return;
    updateRigKeyframe(selectedRigKeyframe.id, { pose: updatePoseValue(selectedRigKeyframe.pose, key, value) });
  };

  const ensureEditableKeyframe = (actor: CharacterId) => {
    const existing = activeRigKeyframes.find((keyframe) => keyframe.actor === actor && keyframe.frame === currentFrame);
    if (existing) {
      selectOnlyRigKeyframe(existing.id);
      setRigActor(actor);
      return existing;
    }
    const pose = evaluateRigPose(activeRigKeyframes, actor, currentFrame, characterProportions[actor]);
    const keyframe = { ...makeRigKeyframe(actor, currentFrame, pose, `${actor.toUpperCase()} frame ${currentFrame}`), footLocks: activeFootLocks, footLocksMode: "automatic" as const };
    const next = [...activeRigKeyframes, keyframe].sort((a, b) => a.frame - b.frame);
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, rigKeyframes: next } : scene)
    }));
    selectOnlyRigKeyframe(keyframe.id);
    setRigActor(actor);
    return keyframe;
  };

  const beginCanvasEdit = () => {
    beginStoryboardTransaction();
    ensureEditableKeyframe(rigActor);
    setPlaying(false);
  };

  const updateCanvasPose = (actor: CharacterId, pose: RigPose, locks?: FootLocks) => {
    const currentProject = storyboardRef.current;
    const scene = currentProject.scenes[activeSceneIndex];
    if (!scene) return;
    const keys = ensureRigKeyframes(scene.rigKeyframes, scene.beats, scene.durationFrames);
    let keyframe = keys.find((item) => item.actor === actor && item.frame === currentFrame);
    if (!keyframe) keyframe = { ...makeRigKeyframe(actor, currentFrame, evaluateRigPose(keys, actor, currentFrame, characterProportions[actor]), `${actor.toUpperCase()} frame ${currentFrame}`), footLocksMode: "automatic" };
    const nextKeys = [...keys.filter((item) => item.id !== keyframe?.id), {
      ...keyframe,
      pose,
      footLocks: locks ?? keyframe.footLocks,
      footLocksMode: keyframe.footLocksMode ?? "automatic"
    }].sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor));
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((item, index) => index === activeSceneIndex ? { ...item, rigKeyframes: nextKeys } : item)
    }));
    selectOnlyRigKeyframe(keyframe.id);
    setRigActor(actor);
  };

  const toggleFootLock = (side: "leftFoot" | "rightFoot") => {
    const actor = rigActor;
    const keyframe = ensureEditableKeyframe(actor);
    const pose = evaluateRigPose(activeRigKeyframes, actor, currentFrame, characterProportions[actor]);
    const geometry = getRigGeometry(pose, actor, characterProportions[actor]);
    const currentLocks = activeFootLocks ?? {};
    const nextLocks: FootLocks = {
      ...currentLocks,
      [side]: currentLocks[side] ? null : geometry[side]
    };
    updateRigKeyframe(keyframe.id, { footLocks: nextLocks, footLocksMode: "manual" });
    setNotice(`${actor.toUpperCase()} ${side === "leftFoot" ? "left" : "right"} foot ${nextLocks[side] ? "pinned to world space" : "released"}.`);
  };

  const updateSelectedRigFrame = (frame: number) => {
    if (!selectedRigKeyframe) return;
    if (!Number.isFinite(frame)) {
      setNotice("Frame phải là một số hữu hạn.");
      return;
    }
    const bounded = Math.max(0, Math.min(totalFrames, Math.round(frame)));
    const duplicate = activeRigKeyframes.some((keyframe) => keyframe.actor === rigActor && keyframe.id !== selectedRigKeyframe.id && keyframe.frame === bounded);
    if (duplicate) { setNotice("Nhân vật đã có keyframe ở frame này. Hãy chọn frame khác."); return; }
    updateRigKeyframe(selectedRigKeyframe.id, { frame: bounded });
    setCurrentFrame(bounded);
  };

  const rebuildRig = () => {
    if (!activeScene) return;
    const rebuilt = compileBeatsToKeyframes(activeScene.beats, activeScene.durationFrames);
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, rigKeyframes: rebuilt } : scene) }));
    selectOnlyRigKeyframe(rebuilt.find((keyframe) => keyframe.actor === rigActor)?.id ?? null);
    setNotice("Đã dựng lại Motion 2.0: anticipation, wind-up, drive, contact, follow-through và recovery. Keyframe rig thủ công cũ của cảnh này đã được thay thế.");
  };

  const copyRigSelection = () => {
    const selected = activeRigKeyframes.filter((keyframe) => selectedRigKeyframeIds.includes(keyframe.id));
    if (!selected.length) {
      setNotice("Select keyframes first. Shift-click timeline markers to select a group.");
      return;
    }
    rigClipboardRef.current = cloneRigKeyframes(selected);
    setClipboardCount(selected.length);
    setNotice(`Copied ${selected.length} rig keyframe${selected.length === 1 ? "" : "s"}.`);
  };

  const pasteRigSelection = () => {
    if (!rigClipboardRef.current.length || !activeScene) return;
    const result = pasteRigKeyframes(
      rigClipboardRef.current,
      currentFrame,
      activeRigKeyframes,
      totalFrames,
      () => globalThis.crypto?.randomUUID?.() ?? `rig-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
    );
    if (!result) {
      setNotice("Paste failed: no free frame range remains after the playhead.");
      return;
    }
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, rigKeyframes: result.keyframes } : scene)
    }));
    setSelectedRigKeyframeId(result.pasted[0]?.id ?? null);
    setSelectedRigKeyframeIds(result.pasted.map((keyframe) => keyframe.id));
    setRigActor(result.pasted[0]?.actor ?? rigActor);
    setCurrentFrame(result.pasted[0]?.frame ?? currentFrame);
    setPlaying(false);
    setNotice(result.offset ? `Pasted ${result.pasted.length} keys ${result.offset} frames later to avoid conflicts.` : `Pasted ${result.pasted.length} keys.`);
  };

  const startRigKeyframeDrag = (event: ReactPointerEvent<HTMLButtonElement>, keyframe: RigKeyframe) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const isSelected = selectedRigKeyframeIds.includes(keyframe.id);
    if ((event.ctrlKey || event.metaKey) && isSelected) {
      const remaining = selectedRigKeyframeIds.filter((id) => id !== keyframe.id);
      setSelectedRigKeyframeIds(remaining.length ? remaining : [keyframe.id]);
      setSelectedRigKeyframeId(remaining[remaining.length - 1] ?? keyframe.id);
      return;
    }
    const ids = event.shiftKey
      ? (isSelected ? selectedRigKeyframeIds : [...selectedRigKeyframeIds, keyframe.id])
      : (isSelected ? selectedRigKeyframeIds : [keyframe.id]);
    setRigActor(keyframe.actor);
    setSelectedRigKeyframeId(keyframe.id);
    setSelectedRigKeyframeIds(ids);
    setCurrentFrame(keyframe.frame);
    setPlaying(false);
    setActivePanel("rig");
    const rect = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    rigDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      laneWidth: rect.width,
      baseKeys: cloneRigKeyframes(activeRigKeyframes),
      selectedIds: ids,
      primaryFrame: keyframe.frame,
      lastDelta: 0,
      transactionStarted: false,
      blockedReason: undefined
    };
  };

  const moveRigKeyframeDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = rigDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = Math.round(((event.clientX - drag.startX) / drag.laneWidth) * totalFrames);
    if (delta === drag.lastDelta) return;
    const result = retimeRigKeyframes(drag.baseKeys, drag.selectedIds, delta, totalFrames);
    if (!result.applied) {
      drag.blockedReason = result.reason;
      return;
    }
    drag.blockedReason = undefined;
    if (!drag.transactionStarted) {
      beginStoryboardTransaction();
      drag.transactionStarted = true;
    }
    drag.lastDelta = delta;
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, rigKeyframes: result.keyframes } : scene)
    }));
    setCurrentFrame(Math.max(0, Math.min(totalFrames, drag.primaryFrame + delta)));
  };

  const endRigKeyframeDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = rigDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (drag.transactionStarted) endStoryboardTransaction();
    if (drag.blockedReason === "frame-conflict") setNotice("Group retime blocked: a stationary keyframe already occupies that frame for the same character.");
    else if (drag.blockedReason === "out-of-bounds") setNotice("Group retime blocked: the selected keys must remain inside the scene duration.");
    rigDragRef.current = null;
  };

  useEffect(() => {
    const onClipboardShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (typing || !(event.ctrlKey || event.metaKey) || activePanel !== "rig") return;
      if (event.key.toLowerCase() === "c") { event.preventDefault(); copyRigSelection(); }
      if (event.key.toLowerCase() === "v") { event.preventDefault(); pasteRigSelection(); }
    };
    window.addEventListener("keydown", onClipboardShortcut);
    return () => window.removeEventListener("keydown", onClipboardShortcut);
  }, [activePanel, selectedRigKeyframeIds, activeRigKeyframes, currentFrame, totalFrames, activeScene, activeSceneIndex, rigActor]);

  const exportVideo = async (format: "webm" | "mp4" = "webm") => {
    if (!storyboard.scenes.length) return;
    if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
      setError("Trình duyệt này chưa hỗ trợ quay canvas. Hãy dùng Chrome hoặc Edge mới nhất.");
      return;
    }
    if (typeof window.AudioContext === "undefined") {
      setError("Trình duyệt này chưa hỗ trợ Web Audio để xuất hiệu ứng âm thanh. Hãy dùng Chrome hoặc Edge mới nhất.");
      return;
    }

    const exportScenes = storyboard.scenes.map((scene) => ({
      scene,
      keyframes: ensureRigKeyframes(scene.rigKeyframes, scene.beats, scene.durationFrames)
    }));
    const filmFrames = exportScenes.reduce((sum, item) => sum + item.scene.durationFrames, 0);
    if (!Number.isInteger(filmFrames) || filmFrames < 1 || filmFrames > 60 * 24) {
      setError("Tổng thời lượng phim phải nằm trong giới hạn 1–60 giây trước khi xuất.");
      return;
    }

    setError("");
    setNotice(`Đang xuất toàn bộ phim ${format.toUpperCase()} · 1080p · 24 FPS kèm âm thanh chiến đấu. Giữ tab mở cho đến khi hoàn tất.`);
    setPlaying(false);
    setExporting(true);
    setExportProgress(0);

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = 1920;
    exportCanvas.height = 1080;
    const exportContext = exportCanvas.getContext("2d");
    if (!exportContext) {
      setError("Không thể khởi tạo canvas xuất video.");
      setExporting(false);
      return;
    }
    // Renderer uses a 960×540 logical stage; scale the backing canvas for 1080p output.
    exportContext.setTransform(2, 0, 0, 2, 0, 0);

    let videoStream: MediaStream | null = null;
    let combinedStream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let audioBus: CombatAudioBus | null = null;
    let stoppedPromise: Promise<Blob> | null = null;

    try {
      audioBus = await createCombatAudioBus(masterSfxVolume);
      const audioEvents = buildAudioCueEvents(exportScenes.map((item) => item.scene), 24);
      // Prepare imported audio tracks now, then start the full score only after MediaRecorder starts.
      // Scheduling an absolute frame again from inside the frame loop would add the elapsed offset twice.
      const prepareImportedTrack = async (track: ImportedAudioAsset | null, loop: boolean): Promise<(() => void) | null> => {
        if (!track || filmFrames <= 0) return null;
        const decoded = await audioBus!.context.decodeAudioData(track.data.slice(0));
        const source = audioBus!.context.createBufferSource();
        const gain = audioBus!.context.createGain();
        source.buffer = decoded;
        source.loop = loop;
        gain.gain.value = Math.max(0, Math.min(1, track.volume));
        source.connect(gain);
        gain.connect(audioBus!.masterGain);
        const offsetSeconds = Math.max(0, Math.min(filmFrames / 24, track.startFrame / 24));
        const remaining = Math.max(0, filmFrames / 24 - offsetSeconds);
        if (remaining <= 0) return null;
        return () => {
          const startAt = audioBus!.context.currentTime + 0.05 + offsetSeconds;
          source.start(startAt, 0);
          source.stop(startAt + remaining);
        };
      };
      const startMusicTrack = await prepareImportedTrack(musicTrack, true);
      const startDialogueTrack = await prepareImportedTrack(dialogueTrack, false);
      const startFoleyTracks = (await Promise.all(foleyTracks.map((track) => prepareImportedTrack(track, false)))).filter((start): start is () => void => Boolean(start));

      // Keep the browser's capture clock fixed at 24 FPS. Manual frame-request
      // timestamps follow render-loop completion time; if the main thread stalls,
      // that can stretch video timestamps while audio remains on its 24 FPS clock.
      // Automatic capture may repeat/drop visual frames under load, but preserves
      // a stable media timeline so soundtrack and SFX do not drift against video.
      videoStream = exportCanvas.captureStream(24);
      const videoTrack = videoStream.getVideoTracks()[0];
      if (!videoTrack) throw new Error("Không thể tạo video track từ canvas.");

      combinedStream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...audioBus.stream.getAudioTracks()
      ]);
      const mimeTypes = format === "mp4"
        ? ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4"]
        : ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
      if (format === "mp4" && !mimeType) throw new Error("Trình duyệt này không hỗ trợ MediaRecorder MP4. Dùng Chrome/Edge có codec H.264 hoặc xuất WebM.");
      recorder = new MediaRecorder(combinedStream, mimeType ? { mimeType } : undefined);
      const chunks: BlobPart[] = [];
      stoppedPromise = new Promise<Blob>((resolve, reject) => {
        recorder!.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        recorder!.onerror = () => reject(new Error(`Trình duyệt gặp lỗi khi mã hóa ${format.toUpperCase()}.`));
        recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType || "video/webm" }));
      });
      // Attach a rejection observer immediately; an encoder error can fire before the await below.
      void stoppedPromise.catch(() => undefined);

      recorder.start(1000);
      scheduleCombatAudio(audioBus, audioEvents, 24, 0.05);
      startMusicTrack?.();
      startDialogueTrack?.();
      startFoleyTracks.forEach((start) => start());
      const frameDurationMs = 1000 / 24;
      const exportClockStart = performance.now();
      let absoluteFrame = 0;
      let sceneIndex = 0;
      let sceneStartFrame = 0;
      let skippedFrames = 0;
      while (absoluteFrame < filmFrames) {
        if (document.hidden) throw new Error("Giữ STICKFORGE ở tab đang hiển thị trong lúc xuất video để tránh sai tốc độ frame.");
        // Drive the rendered pose from the same wall clock used by the 24 FPS
        // capture/audio timelines. When rendering falls behind, advance to the
        // current film frame instead of stretching the recording into slow motion.
        const dueFrame = Math.min(filmFrames, Math.floor((performance.now() - exportClockStart) / frameDurationMs));
        if (dueFrame >= filmFrames) break;
        if (dueFrame > absoluteFrame) {
          skippedFrames += dueFrame - absoluteFrame;
          absoluteFrame = dueFrame;
        }
        while (sceneIndex < exportScenes.length - 1
          && absoluteFrame >= sceneStartFrame + exportScenes[sceneIndex].scene.durationFrames) {
          sceneStartFrame += exportScenes[sceneIndex].scene.durationFrames;
          sceneIndex += 1;
        }
        const currentExport = exportScenes[sceneIndex];
        if (!currentExport) throw new Error("Không thể xác định cảnh tại frame xuất hiện tại.");
        const localFrame = absoluteFrame - sceneStartFrame;
        renderAnimationFrameToCanvas(exportCanvas, localFrame, currentExport.scene.durationFrames, sceneIndex, currentExport.scene.beats, currentExport.keyframes, characterProportions, currentExport.scene.cameraKeyframes, currentExport.scene.environment, currentExport.scene.environmentProps);
        absoluteFrame += 1;
        if (absoluteFrame % 24 === 0 || absoluteFrame === filmFrames) {
          setExportProgress(Math.round((absoluteFrame / filmFrames) * 100));
        }
        const nextFrameDeadline = exportClockStart + absoluteFrame * frameDurationMs;
        const waitMs = nextFrameDeadline - performance.now();
        // Always yield to the browser, even when late. Without a macrotask
        // yield, a slow synchronous renderer can monopolize the main thread
        // and starve MediaRecorder capture/encoding and UI/audio callbacks.
        await new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, waitMs)));
      }

      // Keep the final frame and final audio tail in the recording before stopping.
      // The longest synthesized cue is 420ms; preserve its tail after the last video frame.
      await new Promise<void>((resolve) => window.setTimeout(resolve, 550));
      if (recorder.state !== "inactive") recorder.stop();
      const blob = await stoppedPromise;
      if (!blob.size) throw new Error("Video rỗng. Hãy thử lại trong Chrome hoặc Edge.");

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      const slug = (projectName || "stickforge-film").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "stickforge-film";
      anchor.download = `${slug}-full-film.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
      setExportProgress(100);
      const frameWarning = skippedFrames > 0 ? ` · ${skippedFrames} frame bị bỏ để giữ nhịp 24 FPS; đóng ứng dụng nặng nếu muốn chuyển động mượt hơn.` : "";
      setNotice(`Đã xuất toàn bộ phim · ${filmFrames} frame timeline · ${(filmFrames / 24).toFixed(2)} giây · 1920×1080 · 24 FPS · ${format.toUpperCase()} + synthesized combat SFX.${frameWarning}`);
    } catch (caught) {
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* Ignore a recorder already being stopped. */ }
      }
      setError(caught instanceof Error ? caught.message : "Xuất video thất bại.");
      setNotice("");
    } finally {
      combinedStream?.getTracks().forEach((track) => track.stop());
      videoStream?.getTracks().forEach((track) => track.stop());
      audioBus?.stream.getTracks().forEach((track) => track.stop());
      if (audioBus && audioBus.context.state !== "closed") {
        try { await audioBus.context.close(); } catch { /* Ignore audio context cleanup failures. */ }
      }
      setExporting(false);
      setPlaying(false);
    }
  };

  const exportProjectFile = () => {
    const snapshot: SavedProject = {
      storyboard,
      projectName,
      idea,
      durationSeconds: storyboard.durationSeconds,
      intensity,
      model,
      speed,
      characterProportions
    };
    const serialized = serializeProjectFile(snapshot, "2.1.3");
    if (!serialized) {
      setError("Không thể xuất project: dữ liệu không hợp lệ hoặc vượt giới hạn 5 MiB.");
      return;
    }
    const blob = new Blob([serialized], { type: "application/vnd.stickforge.project+json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = projectFilename(projectName);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
    setNotice("Đã xuất project file. Hãy lưu bản .stickforge cùng các bản backup của mày.");
    setError("");
  };

  const importProjectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError("");
    try {
      if (file.size > MAX_PROJECT_FILE_BYTES) throw new Error("Project file vượt giới hạn import 5 MiB.");
      const result = parseProjectFile(await file.text());
      if (!result.ok) throw new Error(result.error);
      const imported = result.project;
      storyboardRef.current = imported.storyboard;
      setStoryboard(imported.storyboard);
      historyRef.current = { past: [], future: [] };
      transactionRef.current = false;
      refreshHistoryCounts();
      setProjectName(imported.projectName);
      setIdea(imported.idea);
      setDurationSeconds(imported.durationSeconds);
      setIntensity(imported.intensity);
      setModel(imported.model);
      setSpeed(imported.speed);
      setCharacterProportions(imported.characterProportions);
      setActiveSceneIndex(0);
      setSelectedBeatId(imported.storyboard.scenes[0]?.beats[0]?.id ?? null);
      setCurrentFrame(0);
      setPlaying(false);
      selectOnlyRigKeyframe(null);
      setStorageWriteBlocked(false);
      setNotice(result.legacy
        ? "Đã import legacy project v0.x và chuyển đổi sang dữ liệu tương thích v2.1.3."
        : "Đã import project STICKFORGE thành công.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể import project file.");
    } finally {
      input.value = "";
    }
  };

  const duplicateActiveScene = () => {
    const result = duplicateSceneAt(storyboardRef.current, activeSceneIndex, createEditorId);
    if (!result.ok) {
      const messages = {
        "invalid-index": "Không tìm thấy scene cần nhân bản.",
        "scene-limit": "Project đã đạt giới hạn 6 scene.",
        "duration-limit": "Nhân bản scene sẽ vượt giới hạn phim 60 giây.",
        "last-scene": "Không thể thực hiện thao tác này."
      };
      setError(messages[result.error]);
      return;
    }
    setStoryboardTracked(result.storyboard);
    setActiveSceneIndex(result.activeIndex);
    setSelectedBeatId(result.storyboard.scenes[result.activeIndex]?.beats[0]?.id ?? null);
    selectOnlyRigKeyframe(null);
    setCurrentFrame(0);
    setDurationSeconds(result.storyboard.durationSeconds);
    setPlaying(false);
    setNotice("Đã nhân bản scene cùng beat và rig keyframes bằng ID mới.");
    setError("");
  };

  const deleteActiveScene = () => {
    if (!window.confirm(`Xóa scene “${activeScene?.title ?? "Scene"}”? Thao tác có thể Undo.`)) return;
    const result = deleteSceneAt(storyboardRef.current, activeSceneIndex);
    if (!result.ok) {
      setError(result.error === "last-scene" ? "Project phải có ít nhất một scene." : "Không tìm thấy scene cần xóa.");
      return;
    }
    setStoryboardTracked(result.storyboard);
    setActiveSceneIndex(result.activeIndex);
    setSelectedBeatId(result.storyboard.scenes[result.activeIndex]?.beats[0]?.id ?? null);
    selectOnlyRigKeyframe(null);
    setCurrentFrame(0);
    setDurationSeconds(result.storyboard.durationSeconds);
    setPlaying(false);
    setNotice("Đã xóa scene. Có thể dùng Undo để khôi phục.");
    setError("");
  };

  const shiftActiveScene = (direction: -1 | 1) => {
    const result = moveSceneTo(storyboardRef.current, activeSceneIndex, activeSceneIndex + direction);
    if (!result.ok) return;
    setStoryboardTracked(result.storyboard);
    setActiveSceneIndex(result.activeIndex);
    setCurrentFrame(0);
    setPlaying(false);
    setNotice("Đã thay đổi thứ tự scene.");
  };

  const loadDemo = () => {
    setStorageWriteBlocked(false);
    setStoryboardTracked(DEFAULT_STORYBOARD);
    setCharacterProportions({ vector: { ...DEFAULT_CHARACTER_PROPORTIONS.vector }, raze: { ...DEFAULT_CHARACTER_PROPORTIONS.raze } });
    setProjectName("VECTOR vs RAZE — First Contact");
    setDurationSeconds(DEFAULT_STORYBOARD.durationSeconds);
    setActiveSceneIndex(0);
    setSelectedBeatId(DEFAULT_STORYBOARD.scenes[0].beats[0].id);
    selectOnlyRigKeyframe(null);
    setCurrentFrame(0);
    setNotice("Đã khôi phục project demo.");
    setError("");
  };

  return (
    <div className="studio-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark"><Clapperboard size={21} strokeWidth={2.2} /></div>
          <div>
            <div className="brand-name">STICKFORGE<span> AI</span></div>
            <div className="brand-subtitle">ANIMATION STUDIO</div>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        <button className="nav-item active"><Film size={17} /> Studio <span className="nav-dot" /></button>
        <button className={`nav-item ${activePanel === "characters" ? "selected" : ""}`} onClick={() => setActivePanel("characters")}><Library size={17} /> Character library <span className="nav-count">02</span></button>
        <button className={`nav-item ${activePanel === "assets" ? "selected" : ""}`} onClick={() => setActivePanel("assets")}><Layers3 size={17} /> Assets & effects</button>
        <button className={`nav-item ${activePanel === "director" ? "selected" : ""}`} onClick={() => setActivePanel("director")}><WandSparkles size={17} /> AI director</button>
        <button className={`nav-item ${activePanel === "combat" ? "selected" : ""}`} onClick={() => setActivePanel("combat")}><Crosshair size={17} /> Combat lab</button>
        <button className={`nav-item ${activePanel === "audio" ? "selected" : ""}`} onClick={() => setActivePanel("audio")}><AudioLines size={17} /> Audio timeline</button>
        <button className={`nav-item ${activePanel === "cloud" ? "selected" : ""}`} onClick={() => setActivePanel("cloud")}><Cloud size={17} /> Cloud sync</button>

        <div className="sidebar-divider" />
        <div className="workspace-label">PROJECT</div>
        <div className="project-card">
          <div className="project-icon"><Film size={16} /></div>
          <div className="project-meta"><strong>{projectName}</strong><span>Local project · Draft</span></div>
          <MoreHorizontal size={17} className="muted-icon" />
        </div>
        <button className="nav-item" onClick={loadDemo}><RefreshCw size={16} /> Reset demo project</button>

        <div className="sidebar-spacer" />
        <div className={`connection-card ${groqConfigured && securityConfigured ? "connected" : "disconnected"}`}>
          <div className="connection-top"><span className="connection-led" /><strong>{!securityConfigured ? "Deployment security missing" : groqConfigured ? "Groq key configured" : "Groq not configured"}</strong></div>
          <p>{!securityConfigured ? "Set STICKFORGE_ACCESS_CODE (16+ characters) before public deployment." : groqConfigured ? "Server API key detected. Ready to direct." : "Add GROQ_API_KEY to enable AI generation."}</p>
          <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">Manage Groq API key <ChevronRight size={13} /></a>
        </div>
        <div className="sidebar-footer"><span>STICKFORGE v2.1.3</span><span>STUDIO RELEASE</span></div>
      </aside>

      <main className="main-workspace">
        <header className="topbar">
          <div className="breadcrumb"><span>Projects</span><ChevronRight size={14} /><strong>{projectName}</strong><span className="draft-pill">DRAFT</span></div>
          <div className="topbar-actions">
            <span className="save-state"><Cloud size={14} /> Saved locally · {savedAt}</span>
            <input ref={projectFileInputRef} className="sr-only" type="file" accept=".stickforge,.json,application/json" onChange={importProjectFile} />
            <button className="project-file-button" title="Import project (.stickforge / legacy JSON)" onClick={() => projectFileInputRef.current?.click()}><FileUp size={15} /><span>Open</span></button>
            <button className="project-file-button" title="Export portable project file" onClick={exportProjectFile}><FileDown size={15} /><span>Save project</span></button>
            <button className="export-button" onClick={() => void exportVideo("webm")} disabled={exporting}><Download size={15} /> {exporting ? `Exporting ${exportProgress}%…` : "Export full film WebM"}</button><button className="project-file-button" onClick={() => void exportVideo("mp4")} disabled={exporting} title="Export MP4 when the browser supports it">MP4</button>
          </div>
        </header>

        <div className="workspace-content">
          <section className="center-column">
            <div className="section-heading">
              <div>
                <div className="eyebrow"><span className="eyebrow-line" /> PRODUCTION WORKSPACE</div>
                <h1>Animation <span>studio</span></h1>
                <p>Direct the fight. Shape every frame. Build your sequence.</p>
              </div>
              <div className="project-stat"><span>PROJECT LENGTH</span><strong>{storyboard.durationSeconds}s</strong></div>
            </div>

            <div className="preview-card">
              <div className="preview-toolbar">
                <div className="preview-title"><span className="live-dot" /> LIVE CANVAS <span className="toolbar-separator">/</span> {activeScene?.title ?? "Scene"}</div>
                <div className="preview-tools"><button className="small-icon-button" title="Undo (Ctrl+Z)" onClick={undo} disabled={historyCounts.undo === 0}><Undo2 size={15} /></button><button className="small-icon-button" title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={historyCounts.redo === 0}><Redo2 size={15} /></button><span className="resolution-chip">960 × 540</span><span className="fps-chip">24 FPS</span><button className={`small-icon-button ${onionSkin ? "selected" : ""}`} title="Toggle onion skin" onClick={() => setOnionSkin((value) => !value)}>{onionSkin ? <Eye size={15} /> : <EyeOff size={15} />}</button><button className={`small-icon-button ${smearFrames ? "selected" : ""}`} title="Toggle smear frames" onClick={() => setSmearFrames((value) => !value)}><WandSparkles size={15} /></button><button className={`small-icon-button ${showCombatZones ? "selected" : ""}`} title="Toggle hitbox / hurtbox overlay" onClick={() => setShowCombatZones((value) => !value)}><Crosshair size={15} /></button><button className="small-icon-button" title="Toggle rig collision overlay" onClick={() => setShowCollisions((value) => !value)}><MoreHorizontal size={17} /></button></div>
              </div>
              <div className="canvas-frame">
                <AnimationPreview frame={currentFrame} totalFrames={totalFrames} sceneIndex={activeSceneIndex} canvasRef={canvasRef} beats={activeScene?.beats ?? []} keyframes={activeRigKeyframes} showMotionPaths={showMotionPaths} editorActor={rigActor} directManipulation={activePanel === "rig" && directManipulation && !playing} showCollisions={showCollisions} showCombatZones={showCombatZones} selectedBeatId={selectedBeatId} onionSkin={onionSkin} smearFrames={smearFrames} characterProportions={characterProportions} cameraKeyframes={activeScene?.cameraKeyframes} environment={activeScene?.environment} environmentProps={activeScene?.environmentProps} footLocks={activeFootLocks} onEditStart={beginCanvasEdit} onPoseChange={updateCanvasPose} onEditEnd={endStoryboardTransaction} />
                <div className="canvas-corner-label"><span>SCENE {String(activeSceneIndex + 1).padStart(2, "0")}</span><span>{formatTime(currentFrame)} / {formatTime(totalFrames)}</span></div>
              </div>
              <div className="transport-bar">
                <div className="transport-left">
                  <button className="transport-button primary" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
                  <button className="transport-button" onClick={() => { setCurrentFrame(0); setPlaying(false); }} aria-label="Stop"><Square size={13} fill="currentColor" /></button>
                  <span className="transport-time">{formatTime(currentFrame)}</span>
                </div>
                <div className="transport-center">
                  <label htmlFor="playhead" className="sr-only">Timeline playhead</label>
                  <input id="playhead" className="playhead" type="range" min={0} max={Math.max(1, totalFrames - 1)} value={Math.min(currentFrame, totalFrames - 1)} onChange={(event) => { setCurrentFrame(Number(event.target.value)); setPlaying(false); }} />
                </div>
                <div className="transport-right">
                  <button className={`speed-button ${speed === "fast" ? "chosen" : ""}`} onClick={() => setSpeed("fast")}>1×</button>
                  <button className={`speed-button ${speed === "extreme" ? "chosen" : ""}`} onClick={() => setSpeed("extreme")}>1.35×</button>
                  <span className="transport-total">{formatTime(totalFrames)}</span>
                </div>
              </div>
            </div>

            <div className="timeline-card">
              <div className="timeline-header">
                <div className="timeline-heading"><span className="panel-icon"><Activity size={15} /></span><strong>Scene timeline</strong><span className="muted-counter">{storyboard.scenes.length} scenes</span></div>
                <div className="timeline-actions">
                  <span className="timeline-saved"><Check size={13} /> Auto-saved</span>
                  <button className="scene-manage-button" title="Move scene earlier" onClick={() => shiftActiveScene(-1)} disabled={activeSceneIndex === 0}><ArrowLeft size={13} /></button>
                  <button className="scene-manage-button" title="Move scene later" onClick={() => shiftActiveScene(1)} disabled={activeSceneIndex >= storyboard.scenes.length - 1}><ArrowRight size={13} /></button>
                  <button className="scene-manage-button" title="Duplicate active scene" onClick={duplicateActiveScene}><CopyPlus size={13} /></button>
                  <button className="scene-manage-button danger" title="Delete active scene" onClick={deleteActiveScene} disabled={storyboard.scenes.length <= 1}><Trash2 size={13} /></button>
                  <button className="add-scene-button" onClick={addScene}><Plus size={14} /> Add scene</button>
                </div>
              </div>
              <div className="scene-tabs">
                {storyboard.scenes.map((scene, index) => (
                  <button key={scene.id} className={`scene-tab ${index === activeSceneIndex ? "active" : ""}`} onClick={() => selectScene(index)}>
                    <span className="scene-tab-index">{String(index + 1).padStart(2, "0")}</span><span>{scene.title}</span><span className="scene-tab-duration">{(scene.durationFrames / 24).toFixed(1)}s</span>
                  </button>
                ))}
              </div>
              <div className="tracks-area">
                <div className="track-labels">
                  <span><span className="track-dot vector-dot" /> VECTOR</span>
                  <span><span className="track-dot raze-dot" /> RAZE</span>
                  <span><span className="track-dot vfx-dot" /> VFX</span>
                </div>
                <div className="track-lanes">
                  {["vector", "raze", "vfx"].map((lane) => (
                    <div className="track-lane" key={lane}>
                      {activeScene?.beats.filter((beat) => lane === "vfx" ? beat.effect && beat.effect.toLowerCase() !== "none" : beat.actor === lane || beat.actor === "both").map((beat) => {
                        const left = (beat.startFrame / Math.max(1, totalFrames)) * 100;
                        const width = Math.max(5, ((beat.endFrame - beat.startFrame) / Math.max(1, totalFrames)) * 100);
                        return <button key={`${lane}-${beat.id}`} className={`timeline-block ${lane} ${selectedBeatId === beat.id ? "selected" : ""}`} style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }} title={beat.action} onClick={() => { setSelectedBeatId(beat.id); setCurrentFrame(beat.startFrame); setPlaying(false); }}>{lane === "vfx" ? <Sparkles size={10} /> : shortAction(beat.action)}</button>;
                      })}
                    </div>
                  ))}
                  <div className="timeline-ruler"><span>00:00</span><span>{formatTime(Math.floor(totalFrames / 2))}</span><span>{formatTime(totalFrames)}</span></div>
                </div>
              </div>
              <div className="rig-track-area">
                <div className="rig-track-labels"><span>VECTOR KEYS</span><span>RAZE KEYS</span></div>
                <div className="rig-track-lanes">
                  {(["vector", "raze"] as CharacterId[]).map((actor) => (
                    <div className={`rig-track-lane ${actor}`} key={actor}>
                      {activeRigKeyframes.filter((keyframe) => keyframe.actor === actor).map((keyframe) => (
                        <button
                          key={keyframe.id}
                          className={`rig-track-marker ${selectedRigKeyframeIds.includes(keyframe.id) ? "selected" : ""} ${selectedRigKeyframeIds.length > 1 && selectedRigKeyframeIds.includes(keyframe.id) ? "multi-selected" : ""}`}
                          style={{ left: `${(keyframe.frame / Math.max(1, totalFrames)) * 100}%` }}
                          title={`${keyframe.label} · F${keyframe.frame} · drag to retime · Shift-click to multi-select`}
                          onPointerDown={(event) => startRigKeyframeDrag(event, keyframe)}
                          onPointerMove={moveRigKeyframeDrag}
                          onPointerUp={endRigKeyframeDrag}
                          onPointerCancel={endRigKeyframeDrag}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              <div className="timeline-footer"><span><Clock3 size={13} /> 24 FPS · drag keys to retime · Shift-click multi-select</span><button onClick={addBeat}><Plus size={13} /> Add beat</button></div>
            </div>

            <div className="bottom-strip">
              <div className="character-mini-card"><div className="mini-avatar vector-avatar">V</div><div><strong>VECTOR</strong><span>Speed / Precision</span></div><span className="character-status">ACTIVE</span></div>
              <div className="vs-divider">VS</div>
              <div className="character-mini-card"><div className="mini-avatar raze-avatar">R</div><div><strong>RAZE</strong><span>Power / Destruction</span></div><span className="character-status">ACTIVE</span></div>
              <div className="bottom-note"><Zap size={14} /> FAST COMBAT MODE</div>
            </div>
          </section>

          <aside className="right-column">
            <div className="right-tabs">
              <button className={activePanel === "director" ? "active" : ""} onClick={() => setActivePanel("director")}><WandSparkles size={14} /> AI Director</button>
              <button className={activePanel === "characters" ? "active" : ""} onClick={() => setActivePanel("characters")}><Library size={14} /> Cast</button>
              <button className={activePanel === "assets" ? "active" : ""} onClick={() => setActivePanel("assets")}><Layers3 size={14} /> Assets</button>
              <button className={activePanel === "rig" ? "active" : ""} onClick={() => setActivePanel("rig")}><KeyRound size={14} /> Rig</button>
              <button className={activePanel === "combat" ? "active" : ""} onClick={() => setActivePanel("combat")}><Crosshair size={14} /> Combat</button>
              <button className={activePanel === "audio" ? "active" : ""} onClick={() => setActivePanel("audio")}><AudioLines size={14} /> Audio</button>
              <button className={activePanel === "cloud" ? "active" : ""} onClick={() => setActivePanel("cloud")}><Cloud size={14} /> Cloud</button>
            </div>

            {activePanel === "cloud" && (
              <div className="director-panel">
                <CloudSyncPanel
                  project={{ storyboard, projectName, idea, durationSeconds: storyboard.durationSeconds, intensity, model, speed, characterProportions }}
                  onLoad={(saved) => {
                    setStoryboardTracked(saved.storyboard);
                    setProjectName(saved.projectName);
                    setIdea(saved.idea);
                    setDurationSeconds(saved.durationSeconds);
                    setIntensity(saved.intensity);
                    setModel(saved.model);
                    setSpeed(saved.speed);
                    setCharacterProportions(saved.characterProportions);
                    setActiveSceneIndex(0);
                    setCurrentFrame(0);
                    setSelectedBeatId(saved.storyboard.scenes[0]?.beats[0]?.id ?? null);
                    setNotice(`Loaded ${saved.projectName} from Cloud Sync.`);
                  }}
                />
              </div>
            )}

            {activePanel === "director" && (
              <div className="director-panel">
                <div className="panel-title-row"><div><div className="eyebrow">GROQ POWERED</div><h2>AI director</h2></div><div className="ai-orb"><Sparkles size={17} /></div></div>
                <p className="panel-description">Turn your idea into a structured fight sequence, ready for the animation engine.</p>
                <label className="field-label" htmlFor="project-name">PROJECT NAME</label>
                <input id="project-name" className="text-field" value={projectName} onChange={(event) => setProjectName(event.target.value)} />
                <label className="field-label" htmlFor="idea-input">YOUR IDEA</label>
                <textarea id="idea-input" className="idea-field" value={idea} onChange={(event) => setIdea(event.target.value)} rows={6} placeholder="Describe the story, environment, action and ending…" />
                <div className="skill-pack-panel">
                  <div className="subsection-heading"><strong>DIRECTOR SKILL PACKS</strong><span className="muted-counter">{directorSkills.length}/{DIRECTOR_SKILLS.length} active</span></div>
                  <div className="skill-pack-grid">
                    {DIRECTOR_SKILLS.map((skill) => (
                      <label className="skill-pack-option" key={skill.id}>
                        <input type="checkbox" checked={directorSkills.includes(skill.id)} onChange={(event) => setDirectorSkills((current) => toggleDirectorSkill(current, skill.id, event.target.checked))} />
                        <span><strong>{skill.label}</strong><small>{skill.description}</small></span>
                      </label>
                    ))}
                  </div>
                  <small className="skill-pack-note">Skill packs become instructions for AI planning. They do not copy existing characters, scenes or assets.</small>
                </div>
                <div className="field-row"><div className="field-group"><label className="field-label" htmlFor="duration-select">DURATION</label><div className="select-wrap"><select id="duration-select" className="select-field" value={durationSeconds} onChange={(event) => setDurationSeconds(Number(event.target.value))}>{![8, 12, 20, 30, 45, 60].includes(durationSeconds) && <option value={durationSeconds}>{durationSeconds.toFixed(2)} seconds (saved project)</option>}<option value={8}>8 seconds</option><option value={12}>12 seconds</option><option value={20}>20 seconds</option><option value={30}>30 seconds</option><option value={45}>45 seconds</option><option value={60}>60 seconds</option></select><ChevronDown size={14} /></div></div>
                  <div className="field-group"><label className="field-label" htmlFor="intensity-select">COMBAT SPEED</label><div className="select-wrap"><select id="intensity-select" className="select-field" value={intensity} onChange={(event) => setIntensity(event.target.value as "high" | "extreme")}><option value="high">Fast</option><option value="extreme">Very fast</option></select><ChevronDown size={14} /></div></div></div>
                <label className="field-label" htmlFor="model-select">GROQ MODEL</label>
                <div className="select-wrap model-select-wrap"><select id="model-select" className="select-field" value={model} onChange={(event) => setModel(event.target.value)}>{MODELS.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select><ChevronDown size={14} /></div>
                <div className="model-hint"><ShieldCheck size={13} /> {MODELS.find((item) => item.value === model)?.hint}</div>
                {activeScene && <div className="camera-director-panel">
                  <div className="subsection-heading"><strong>CAMERA DIRECTOR</strong><span className="muted-counter">FRAME {currentFrame}</span></div>
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="scene-environment">SCENE ENVIRONMENT</label><select id="scene-environment" className="select-field" value={activeScene.environment ?? "training-arena"} onChange={(event) => { const environment = event.target.value as SceneEnvironment; setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, environment } : scene) })); }}><option value="training-arena">TRAINING ARENA</option><option value="desktop-world">DESKTOP WORLD</option><option value="voxel-world">VOXEL WORLD</option><option value="neon-city">NEON CITY</option><option value="industrial">INDUSTRIAL</option><option value="abstract-space">ABSTRACT SPACE</option></select></div>
                    <div className="field-group"><label className="field-label" htmlFor="camera-shot">SHOT SIZE</label><select id="camera-shot" className="select-field" value={evaluateCamera(activeScene.cameraKeyframes, currentFrame).shot} onChange={(event) => { const shot = event.target.value as CameraKeyframe["shot"]; setCameraAtPlayhead({ shot, zoom: SHOT_ZOOM[shot] }); }}>{CAMERA_SHOTS.map((value) => <option key={value} value={value}>{value.replaceAll("-", " ").toUpperCase()}</option>)}</select></div>
                    <div className="field-group"><label className="field-label" htmlFor="camera-angle">CAMERA ANGLE</label><select id="camera-angle" className="select-field" value={evaluateCamera(activeScene.cameraKeyframes, currentFrame).angle} onChange={(event) => setCameraAtPlayhead({ angle: event.target.value as CameraKeyframe["angle"] })}>{CAMERA_ANGLES.map((value) => <option key={value} value={value}>{value.replaceAll("-", " ").toUpperCase()}</option>)}</select></div>
                  </div>
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="camera-move">CAMERA MOVE INTO KEY</label><select id="camera-move" className="select-field" value={evaluateCamera(activeScene.cameraKeyframes, currentFrame).move} onChange={(event) => setCameraAtPlayhead({ move: event.target.value as CameraKeyframe["move"] })}>{CAMERA_MOVES.map((value) => <option key={value} value={value}>{value.replaceAll("-", " ").toUpperCase()}</option>)}</select></div>
                    <div className="field-group"><label className="field-label" htmlFor="camera-zoom">ZOOM</label><input id="camera-zoom" className="text-field compact" type="number" min={0.55} max={2.2} step={0.05} value={Number(evaluateCamera(activeScene.cameraKeyframes, currentFrame).zoom.toFixed(2))} onChange={(event) => setCameraAtPlayhead({ zoom: Math.max(0.55, Math.min(2.2, Number(event.target.value) || 1)) })} /></div>
                  </div>
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="camera-x">FRAME CENTER X</label><input id="camera-x" className="text-field compact" type="number" min={-300} max={1260} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, currentFrame).x)} onChange={(event) => setCameraAtPlayhead({ x: Math.max(-300, Math.min(1260, Number(event.target.value) || 480)) })} /></div>
                    <div className="field-group"><label className="field-label" htmlFor="camera-y">FRAME CENTER Y</label><input id="camera-y" className="text-field compact" type="number" min={-200} max={740} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, currentFrame).y)} onChange={(event) => setCameraAtPlayhead({ y: Math.max(-200, Math.min(740, Number(event.target.value) || 270)) })} /></div>
                  </div>
                  <div className="field-row">
                    <label className="field-group"><span className="field-label">3D CAMERA YAW</span><input className="text-field compact" type="number" min={-70} max={70} step={1} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, currentFrame).yaw)} onChange={(event) => setCameraAtPlayhead({ yaw: Math.max(-70, Math.min(70, Number(event.target.value) || 0)) })} /></label>
                    <label className="field-group"><span className="field-label">3D CAMERA PITCH</span><input className="text-field compact" type="number" min={-65} max={65} step={1} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, currentFrame).pitch)} onChange={(event) => setCameraAtPlayhead({ pitch: Math.max(-65, Math.min(65, Number(event.target.value) || 0)) })} /></label>
                  </div>
                  <label className="rig-slider"><span>Lens focal length</span><input type="range" min={500} max={1800} step={25} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, currentFrame).focalLength)} onChange={(event) => setCameraAtPlayhead({ focalLength: Number(event.target.value) })} /><output>{Math.round(evaluateCamera(activeScene.cameraKeyframes, currentFrame).focalLength)} px</output></label>
                  <label className="rig-slider"><span>Camera roll</span><input type="range" min={-20} max={20} step={1} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, currentFrame).roll)} onChange={(event) => setCameraAtPlayhead({ roll: Number(event.target.value) })} /><output>{Math.round(evaluateCamera(activeScene.cameraKeyframes, currentFrame).roll)}°</output></label>
                  <div className="field-row"><button className="rig-action" onClick={() => updateCameraAtPlayhead({})}>Add / update keyframe</button><button className="rig-action" onClick={resetSceneCamera}>Reset camera</button></div>
                  <small className="skill-pack-note">Move describes the transition into the selected keyframe. Positive roll rotates clockwise; negative roll rotates counterclockwise. Yaw/pitch use a perspective pinhole camera over the 2.5D animation stage; the characters remain 2D rigs.</small>
                </div>}
                {accessCodeRequired && <><label className="field-label" htmlFor="access-code">STUDIO ACCESS CODE</label><input id="access-code" className="text-field" type="password" autoComplete="off" maxLength={512} value={accessCode} onChange={(event) => setAccessCode(event.target.value)} placeholder="Enter your private access code" /><div className="model-hint">Shared code required by this deployment. It is kept in memory only.</div></>}
                {error && <div className="alert error-alert"><CircleHelp size={15} /><span>{error}</span></div>}
                {notice && <div className="alert success-alert"><Check size={15} /><span>{notice}</span></div>}
                <button className="generate-button" onClick={generateStoryboard} disabled={generating || !idea.trim()}>
                  {generating ? <><RefreshCw size={16} className="spin" /> Directing your fight…</> : <><Sparkles size={16} /> Generate storyboard <span>↗</span></>}
                </button>
                <div className="director-footnote"><ShieldCheck size={13} /> API key stays on the server. Never exposed to the browser.</div>
                <div className="ai-review-actions">
                  <button className="rig-action" onClick={() => void reviewActiveScene()} disabled={reviewBusy || generating || !activeScene}>{reviewBusy ? <RefreshCw size={13} className="spin" /> : <ShieldCheck size={13} />} {reviewBusy ? "Reviewing scene…" : "AI review · 4 passes"}</button>
                  <button className="rig-action" onClick={runEngineQualityCheck} disabled={generating || !activeScene}><Activity size={13}/> Engine QA</button>
                  <button className="rig-action primary" onClick={() => void regenerateActiveScene()} disabled={regenerateBusy || generating || !activeScene}>{regenerateBusy ? <RefreshCw size={13} className="spin" /> : <WandSparkles size={13} />} {regenerateBusy ? "Regenerating…" : "Regenerate active scene"}</button>
                </div>
                {sceneQuality ? <div className="ai-review-card engine-quality-card">
                  <div className="ai-review-score"><strong>ENGINE QA · {sceneQuality.checks.passed}/{sceneQuality.checks.total} CHECKS</strong><b>{sceneQuality.score}/100</b></div>
                  <p>Deterministic checks of beat timing, target reactions, rig poses, position continuity, VFX and SFX metadata. This does not inspect rendered pixels.</p>
                  {sceneQuality.strengths.map((strength, index) => <div className="ai-review-strengths" key={index}><span>✓ {strength}</span></div>)}
                  {sceneQuality.issues.map((issue, index) => <div className={`ai-review-issue ${issue.severity}`} key={`${issue.beatId}-${index}`}><strong>{issue.severity.toUpperCase()} · {issue.category} · {issue.beatId}</strong><span>{issue.problem}</span><small>{issue.recommendation}</small></div>)}
                </div> : null}
                {sceneReview ? <div className="ai-review-card">
                  <div className="ai-review-score"><strong>SCENE SCORE · {sceneReview.passesCompleted ?? 1}/{sceneReview.totalPasses ?? 1} PASSES</strong><b>{sceneReview.score}/100</b></div>
                  <p>{sceneReview.summary}</p>
                  {sceneReview.strengths.length ? <div className="ai-review-strengths">{sceneReview.strengths.map((strength, index) => <span key={index}>✓ {strength}</span>)}</div> : null}
                  {sceneReview.issues.map((issue, index) => <div className={`ai-review-issue ${issue.severity}`} key={`${issue.beatId}-${index}`}><strong>{issue.severity.toUpperCase()} · {issue.category}</strong><span>{issue.problem}</span><small>{issue.recommendation}</small></div>)}
                  <button className="rig-action primary" onClick={() => void regenerateActiveScene()} disabled={regenerateBusy}>Apply review and regenerate this scene</button>
                </div> : null}
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>Selected beat</strong><span className="muted-counter">{selectedBeat ? `F${selectedBeat.startFrame}–${selectedBeat.endFrame}` : "No beat"}</span></div>
                {selectedBeat ? <div className="beat-editor">
                  <label className="field-label" htmlFor="beat-action">ACTION</label>
                  <input id="beat-action" className="text-field compact" value={selectedBeat.action} onChange={(event) => updateBeat(selectedBeat.id, { action: event.target.value })} />
                  <label className="field-label" htmlFor="beat-move">MOVEMENT</label>
                  <input id="beat-move" className="text-field compact" value={selectedBeat.move} onChange={(event) => updateBeat(selectedBeat.id, { move: event.target.value })} />
                  <label className="field-label" htmlFor="beat-effect">EFFECT</label>
                  <input id="beat-effect" className="text-field compact" value={selectedBeat.effect} onChange={(event) => updateBeat(selectedBeat.id, { effect: event.target.value })} />
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="beat-environment-action">PROP ACTION</label><select id="beat-environment-action" className="select-field" value={selectedBeat.environmentAction ?? "none"} onChange={(event) => updateBeat(selectedBeat.id, { environmentAction: event.target.value as AnimationBeat["environmentAction"] })}>{["none", "break", "build", "activate", "push", "throw", "bounce", "interact"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></div>
                    <div className="field-group"><label className="field-label" htmlFor="beat-environment-target">PROP TARGET</label><select id="beat-environment-target" className="select-field" value={selectedBeat.environmentTargetId ?? "none"} onChange={(event) => updateBeat(selectedBeat.id, { environmentTargetId: event.target.value })}><option value="none">NONE</option>{(activeScene?.environmentProps ?? []).map((prop) => <option key={prop.id} value={prop.id}>{prop.label || prop.id}</option>)}</select></div>
                  </div>
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="beat-actor">ACTOR</label><div className="select-wrap"><select id="beat-actor" className="select-field" value={selectedBeat.actor} onChange={(event) => updateBeat(selectedBeat.id, { actor: event.target.value as AnimationBeat["actor"] })}><option value="vector">VECTOR</option><option value="raze">RAZE</option><option value="both">BOTH / CLASH</option></select><ChevronDown size={14} /></div></div>
                    <div className="field-group"><label className="field-label" htmlFor="beat-target-actor">TARGET REACTION</label><div className="select-wrap"><select id="beat-target-actor" className="select-field" value={selectedBeat.targetActor ?? "none"} onChange={(event) => updateBeat(selectedBeat.id, { targetActor: event.target.value as AnimationBeat["targetActor"] })}><option value="none">NONE</option><option value="vector">VECTOR</option><option value="raze">RAZE</option></select><ChevronDown size={14} /></div></div>
                  </div>
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="beat-action-type">ACTION TYPE</label><div className="select-wrap"><select id="beat-action-type" className="select-field" value={selectedBeat.actionType ?? "attack"} onChange={(event) => updateBeat(selectedBeat.id, { actionType: event.target.value as AnimationBeat["actionType"] })}>{["attack", "defense", "movement", "reaction", "clash", "stance", "environment"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select><ChevronDown size={14} /></div></div>
                    <div className="field-group"><label className="field-label" htmlFor="beat-reaction">REACTION</label><div className="select-wrap"><select id="beat-reaction" className="select-field" value={selectedBeat.reaction ?? "none"} onChange={(event) => updateBeat(selectedBeat.id, { reaction: event.target.value as AnimationBeat["reaction"] })}>{["none", "block", "dodge", "recoil", "heavy-recoil", "launch", "stagger", "counter"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select><ChevronDown size={14} /></div></div>
                  </div>
                  <div className="field-row"><div className="field-group"><label className="field-label" htmlFor="beat-start">START FRAME</label><input id="beat-start" className="text-field compact" type="number" min={0} max={totalFrames - 1} value={selectedBeat.startFrame} onChange={(event) => updateBeat(selectedBeat.id, { startFrame: Math.max(0, Math.min(totalFrames - 1, Number(event.target.value))) })} /></div><div className="field-group"><label className="field-label" htmlFor="beat-end">END FRAME</label><input id="beat-end" className="text-field compact" type="number" min={1} max={totalFrames} value={selectedBeat.endFrame} onChange={(event) => updateBeat(selectedBeat.id, { endFrame: Math.max(selectedBeat.startFrame + 1, Math.min(totalFrames, Number(event.target.value))) })} /></div></div><div className="field-row"><div className="field-group"><label className="field-label" htmlFor="beat-sound">SOUND CUE</label><select id="beat-sound" className="select-field" value={selectedBeat.sound ?? "none"} onChange={(event) => updateBeat(selectedBeat.id, { sound: event.target.value as AnimationBeat["sound"] })}>{["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></div><div className="field-group"><label className="field-label" htmlFor="beat-zones">ZONES</label><select id="beat-zones" className="select-field" value={(selectedBeat.combatZones?.enabled ?? true) ? "enabled" : "disabled"} onChange={(event) => updateBeat(selectedBeat.id, { combatZones: { enabled: event.target.value === "enabled", hitRadius: selectedBeat.combatZones?.hitRadius ?? 24, hurtRadius: selectedBeat.combatZones?.hurtRadius ?? 26 } })}><option value="enabled">ENABLED</option><option value="disabled">DISABLED</option></select></div></div>
                  <div className="shot-regeneration-box">
                    <label className="field-label" htmlFor="shot-regeneration-instruction">REGENERATE THIS SHOT</label>
                    <textarea id="shot-regeneration-instruction" className="text-field compact" rows={3} value={shotRegenerateInstruction} onChange={(event) => setShotRegenerateInstruction(event.target.value)} />
                    <button className="rig-action primary" onClick={() => void regenerateSelectedBeat()} disabled={shotRegenerateBusy || regenerateBusy || reviewBusy || !shotRegenerateInstruction.trim()}>{shotRegenerateBusy ? <RefreshCw size={13} className="spin"/> : <WandSparkles size={13}/>} {shotRegenerateBusy ? "Regenerating shot…" : "Regenerate selected shot only"}</button>
                    <small>AI receives the previous and next beats. This shot keeps its exact start/end frames; other shots remain unchanged.</small>
                  </div>
                </div> : <p className="empty-hint">Select a timeline block to edit its action.</p>}
              </div>
            )}

            {activePanel === "characters" && (
              <div className="director-panel">
                <div className="panel-title-row"><div><div className="eyebrow">CHARACTER WORKSHOP</div><h2>Cast library</h2></div><div className="ai-orb"><Library size={17} /></div></div>
                <p className="panel-description">Two original fighters are included in the starter project. Their visual identities are locked for scene continuity.</p>
                <div className="cast-card vector-cast"><div className="cast-silhouette vector-silhouette">V</div><div className="cast-info"><strong>VECTOR</strong><span>Speed / Precision</span><small>CYAN CORE · AGILE RIG</small></div><span className="cast-role">HERO</span></div>
                <div className="cast-card raze-cast"><div className="cast-silhouette raze-silhouette">R</div><div className="cast-info"><strong>RAZE</strong><span>Power / Destruction</span><small>EMBER CORE · POWER RIG</small></div><span className="cast-role">RIVAL</span></div>
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>CHARACTER PROPORTIONS</strong><span className="muted-counter">Saved in project</span></div>
                <div className="field-row"><div className="field-group"><label className="field-label" htmlFor="proportion-actor">CHARACTER</label><select id="proportion-actor" className="select-field" value={rigActor} onChange={(event) => setRigActor(event.target.value as CharacterId)}><option value="vector">VECTOR</option><option value="raze">RAZE</option></select></div><button className="rig-action" onClick={() => resetCharacterProportions(rigActor)}>Reset DNA</button></div>
                <div className="rig-slider-list">
                  {([{ key: "headScale", label: "Head size" }, { key: "torsoScale", label: "Torso length" }, { key: "armScale", label: "Arm length" }, { key: "legScale", label: "Leg length" }, { key: "limbScale", label: "Limb thickness" }] as const).map(({ key, label }) => <label className="rig-slider" key={key}><span>{label}</span><input type="range" min={0.65} max={1.45} step={0.01} value={characterProportions[rigActor][key]} onChange={(event) => updateCharacterProportion(rigActor, key, Number(event.target.value))} /><output>{Math.round(characterProportions[rigActor][key] * 100)}%</output></label>)}
                </div>
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>Character rules</strong><ShieldCheck size={15} className="green-icon" /></div>
                <ul className="rule-list"><li>Keep the same head and limb proportions in every scene.</li><li>VECTOR always uses cyan accents and speed-based movement.</li><li>RAZE always uses red-orange accents and heavy momentum.</li><li>Never swap colors, silhouettes or character identities.</li></ul>
                <div className="reference-box"><span>REFERENCE SHEETS</span><div><a href="/characters/vector-raze-reference.png" target="_blank">Open dual character sheet ↗</a><a href="/characters/vector-reference.png" target="_blank">Open VECTOR sheet ↗</a></div></div>
              </div>
            )}

            {activePanel === "rig" && (
              <RigEditor
                actor={rigActor}
                onActorChange={(actor) => { setRigActor(actor); selectOnlyRigKeyframe(null); }}
                frame={currentFrame}
                keyframes={activeRigKeyframes}
                selectedKeyframe={selectedRigKeyframe}
                selectedKeyframeIds={selectedRigKeyframeIds}
                clipboardCount={clipboardCount}
                onCopySelection={copyRigSelection}
                onPasteAtPlayhead={pasteRigSelection}
                onSelectKeyframe={(keyframe, additive) => selectRigKeyframe(keyframe, additive)}
                onAddKeyframe={addRigKeyframe}
                onDeleteKeyframe={deleteRigKeyframe}
                onUpdatePose={updateSelectedRigPose}
                onUpdateFrame={updateSelectedRigFrame}
                onUpdateEasing={(easing) => selectedRigKeyframe && updateRigKeyframe(selectedRigKeyframe.id, { easing })}
                onApplyPosePreset={applyPosePreset}
                onApplyWalkCycle={applyWalkCycle}
                onSetMotionCurve={setSelectedMotionCurve}
                onRebuild={rebuildRig}
                showMotionPaths={showMotionPaths}
                onToggleMotionPaths={() => setShowMotionPaths((value) => !value)}
                footLocks={activeFootLocks}
                onToggleFootLock={toggleFootLock}
                directManipulation={directManipulation}
                onToggleDirectManipulation={() => { setPlaying(false); setDirectManipulation((value) => !value); }}
                showCollisions={showCollisions}
                onToggleCollisions={() => setShowCollisions((value) => !value)}
              />
            )}

            {activePanel === "combat" && (
              <div className="director-panel">
                <div className="panel-title-row"><div><div className="eyebrow">COMBAT WORKSHOP</div><h2>Choreography & zones</h2></div><div className="ai-orb"><Crosshair size={17} /></div></div>
                <p className="panel-description">Insert tested combo patterns, tune per-beat hit/hurt radii and inspect contact on the canvas. Zones are rig-derived circles, not a full polygon collision solver.</p>
                <div className="subsection-heading"><strong>COMBO LIBRARY</strong><span className="muted-counter">Actor: {rigActor.toUpperCase()}</span></div>
                <div className="combo-library-list">{COMBO_LIBRARY.map((combo) => <div className="combo-library-card" key={combo.id}><div><strong>{combo.name}</strong><span>{combo.description}</span><small>{combo.beats.length} beats</small></div><button className="rig-action primary" onClick={() => addCombo(combo.id)}>Insert</button></div>)}</div>
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>SELECTED BEAT ZONES</strong><span className="muted-counter">{selectedBeat ? selectedBeat.action : "No beat selected"}</span></div>
                {selectedBeat ? <div className="beat-editor">
                  <label className="rig-slider"><span>Enable zones</span><input type="checkbox" checked={selectedBeat.combatZones?.enabled ?? true} onChange={(event) => updateBeat(selectedBeat.id, { combatZones: { enabled: event.target.checked, hitRadius: selectedBeat.combatZones?.hitRadius ?? 24, hurtRadius: selectedBeat.combatZones?.hurtRadius ?? 26 } })} /><output>{(selectedBeat.combatZones?.enabled ?? true) ? "ON" : "OFF"}</output></label>
                  <label className="rig-slider"><span>Hitbox radius</span><input type="range" min={6} max={80} value={selectedBeat.combatZones?.hitRadius ?? 24} onChange={(event) => updateBeat(selectedBeat.id, { combatZones: { enabled: selectedBeat.combatZones?.enabled ?? true, hitRadius: Number(event.target.value), hurtRadius: selectedBeat.combatZones?.hurtRadius ?? 26 } })} /><output>{selectedBeat.combatZones?.hitRadius ?? 24}px</output></label>
                  <label className="rig-slider"><span>Hurtbox radius</span><input type="range" min={8} max={100} value={selectedBeat.combatZones?.hurtRadius ?? 26} onChange={(event) => updateBeat(selectedBeat.id, { combatZones: { enabled: selectedBeat.combatZones?.enabled ?? true, hitRadius: selectedBeat.combatZones?.hitRadius ?? 24, hurtRadius: Number(event.target.value) } })} /><output>{selectedBeat.combatZones?.hurtRadius ?? 26}px</output></label>
                  <button className={`rig-action ${showCombatZones ? "primary" : ""}`} onClick={() => setShowCombatZones((value) => !value)}><Crosshair size={13} /> {showCombatZones ? "Hide zone overlay" : "Show hitbox / hurtbox"}</button>
                </div> : <p className="empty-hint">Select a beat in the scene timeline to edit combat zones.</p>}
                <div className="panel-separator" />
                <button className="rig-action" onClick={() => setActivePanel("director")}>Open AI Director</button>
              </div>
            )}

            {activePanel === "audio" && (
              <div className="director-panel">
                <AudioTimeline
                  beats={activeScene?.beats ?? []}
                  durationFrames={totalFrames}
                  selectedBeatId={selectedBeatId}
                  masterVolume={masterSfxVolume}
                  onMasterVolumeChange={setMasterSfxVolume}
                  musicTrackName={musicTrack?.name ?? ""}
                  dialogueTrackName={dialogueTrack?.name ?? ""}
                  foleyTracks={foleyTracks.map((track: ImportedAudioAsset) => ({ id: track.id ?? track.name, name: track.name, volume: track.volume, startFrame: track.startFrame }))}
                  onRemoveFoleyTrack={removeFoleyTrack}
                  onFoleyVolumeChange={updateFoleyTrackVolume}
                  musicVolume={musicTrack?.volume ?? 0.42}
                  dialogueVolume={dialogueTrack?.volume ?? 0.85}
                  onImportAudio={importAudioTrack}
                  onClearAudio={clearAudioTrack}
                  onTrackVolumeChange={updateAudioTrackVolume}
                  onFoleyStartFrameChange={updateFoleyStartFrame}
                  onSelectBeat={(beat) => { setSelectedBeatId(beat.id); setCurrentFrame(beat.startFrame); setPlaying(false); }}
                  onUpdateBeat={updateBeat}
                  onPreviewSound={previewSound}
                />
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>OUTPUT FORMATS</strong><span>Browser capability based</span></div>
                <button className="rig-action primary" onClick={() => void exportVideo("mp4")} disabled={exporting}>Export full film MP4 (when supported)</button>
                <button className="rig-action" onClick={() => void exportGif()} disabled={exporting}>Export short silent GIF (max 10s)</button>
                {exporting ? <div className="export-progress"><div style={{ width: `${exportProgress}%` }} /><span>{exportProgress}%</span></div> : null}
                <p className="panel-description">MP4 depends on the browser's MediaRecorder codec support. GIF uses 480×270, 12 FPS, 3-3-2 palette and is limited to 10 seconds.</p>
              </div>
            )}

            {activePanel === "assets" && (
              <div className="director-panel">
                <div className="panel-title-row"><div><div className="eyebrow">PRODUCTION LIBRARY</div><h2>Assets & effects</h2></div><div className="ai-orb"><Layers3 size={17} /></div></div>
                <p className="panel-description">Generate concept images, AI video clips and Foley directly. Review actual rendered frames with a vision model. Provider API keys stay server-side.</p>
                <MediaGenerationPanel
                  accessCode={accessCode}
                  sceneContext={activeScene ? `Scene: ${activeScene.title}. ${activeScene.summary}. Environment: ${activeScene.environment ?? "training-arena"}. Visible environment props: ${(activeScene.environmentProps ?? []).map((prop) => `${prop.type} ${prop.label}`).join(", ") || "none"}. Main actions: ${activeScene.beats.slice(0, 8).map((beat) => beat.action).join("; ")}. Character canon: VECTOR black with cyan core; RAZE black with red-orange core.` : ""}
                  foleyContext={selectedBeat ? `Action: ${selectedBeat.action}. Move: ${selectedBeat.move}. Target: ${selectedBeat.target}. Impact intensity: ${selectedBeat.impact}/5. Sound cue: ${normalizeBeatMetadata(selectedBeat).sound}. Scene: ${activeScene?.title ?? ""}.` : `Scene: ${activeScene?.title ?? ""}. ${activeScene?.summary ?? ""}`}
                  visionBusy={visionBusy}
                  visionReview={visionReview}
                  onAnalyzeRenderedFrames={analyzeRenderedFrames}
                  onFoleyGenerated={importGeneratedFoley}
                />
                <div className="panel-separator" />
                <div className="asset-group-title"><Flame size={14} /> MOTION EFFECTS</div>
                <div className="asset-grid"><div className="asset-tile cyan-tile"><Zap size={18} /><strong>Speed trail</strong><span>Vector dash</span></div><div className="asset-tile orange-tile"><Activity size={18} /><strong>Impact burst</strong><span>Strike contact</span></div><div className="asset-tile violet-tile"><Sparkles size={18} /><strong>Afterimage</strong><span>Rapid movement</span></div><div className="asset-tile slate-tile"><Layers3 size={18} /><strong>Debris</strong><span>Environment hit</span></div></div>
                <div className="panel-separator" />
                <div className="asset-group-title"><Swords size={14} /> COMBAT LIBRARY</div>
                <div className="asset-list"><span>Dash punch</span><span>High kick</span><span>Low slide</span><span>Parry / counter</span><span>Ground shockwave</span><span>Knockback recoil</span></div>
                <div className="notice-box"><MessageSquareText size={16} /><p>Procedural VFX and custom grid sprite slicing are available. Imported sprite frames can be exported as PNG assets.</p></div><div className="panel-separator" /><SpriteSheetEditor onNotice={setNotice} />
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
