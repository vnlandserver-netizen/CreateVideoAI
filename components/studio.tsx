"use client";

import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  Clock3,
  HardDrive,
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
  Settings2,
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
import { DopeSheet } from "@/components/dope-sheet";
import { AudioTimeline } from "@/components/audio-timeline";
import { SpriteSheetEditor } from "@/components/sprite-sheet-editor";
import { FrameDrawingEditor } from "@/components/frame-drawing-editor";
import { MediaGenerationPanel } from "@/components/media-generation-panel";
import { DEFAULT_STORYBOARD } from "@/lib/default-storyboard";
import type { AnimationBeat, AnimationScene, SceneEnvironment, CharacterId, CharacterProportionSet, CharacterLookSet, CharacterStyleKeyframe, EnvironmentJointType, RasterDrawingLayer, VectorStroke, FootLocks, RigKeyframe, RigPose, Storyboard } from "@/lib/types";
import { compileBeatsToKeyframes, ensureRigKeyframes, evaluateRigFootLocks, evaluateRigPose, makeRigKeyframe, updatePoseValue } from "@/lib/rig-engine";
import { DEFAULT_CHARACTER_PROPORTIONS, getRigGeometry, normalizeCharacterProportions } from "@/lib/rig-geometry";
import { DEFAULT_CHARACTER_LOOKS, evaluateCharacterStyle, normalizeCharacterLook } from "@/lib/character-design";
import { cloneRigKeyframes, findSelectedRigKeyframe, pasteRigKeyframes, retimeRigKeyframes } from "@/lib/keyframe-tools";
import { rippleDeleteSceneFrames, rippleInsertSceneFrames } from "@/lib/timeline-operations";
import { analyzeFightChoreography, getSceneOutputDurationFrames, mapOutputFrameToSourceFrame, mapSourceFrameToOutputFrame, removeHitStopOutputFrame, resolveOutputInsertSourceFrame } from "@/lib/fight-choreography";
import { MAX_PROJECT_JSON_BYTES, parseSavedProject, type SavedAudioAsset, type SavedProject } from "@/lib/project-storage";
import { audioTracksMetadata, audioTracksForPortableProject, base64ToArrayBuffer } from "@/lib/audio-project";
import { loadAudioAsset, saveAudioAsset } from "@/lib/audio-asset-storage";
import { preloadDrawingRasterCels } from "@/lib/drawing-raster";
import { resolveDrawingStrokesAtFrame, resolveRasterDrawingDataAtFrame, resolveRasterLayersAtFrame } from "@/lib/drawing-cel";
import { MAX_PROJECT_FILE_BYTES, parseProjectFile, projectFilename, serializeProjectFile } from "@/lib/project-file";
import { deleteSceneAt, duplicateSceneAt, moveSceneTo } from "@/lib/scene-tools";
import { mergeRegeneratedSceneData } from "@/lib/scene-regeneration";
import { createEnvironmentJoint, reconfigureEnvironmentJoint } from "@/lib/environment-joints";
import { findAvailableBeatSlot, updateBeatTiming } from "@/lib/beat-timeline";
import { buildAudioCueEvents } from "@/lib/audio-cues";
import { clampSceneLocalAudioFrame, getSceneFrameOffset, getUnassignedAudioTrackIds } from "@/lib/audio-track-timing";
import { getDueExportFrame } from "@/lib/video-export-timing";
import { createBezierMotionCurve, createPosePreset, createWalkCycleKeyframes, type PosePresetId } from "@/lib/animation-toolkit";
import { COMBO_LIBRARY, insertCombo } from "@/lib/combo-library";
import { buildGifFrameSchedule, quantizeRgb332 } from "@/lib/gif-encoder";
import { encodeAnimatedGifInWorker } from "@/lib/gif-worker-client";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { selectVisionSampleFrames } from "@/lib/vision-sampling";
import { normalizeGenerationDurationSeconds } from "@/lib/storyboard-normalizer";
import { isGroqApiKeyConfigured, isMediaApiKeyConfigured } from "@/lib/security";
import { createCombatAudioBus, scheduleCombatAudio, type CombatAudioBus } from "@/lib/audio-engine";
import { renderOfflineAudioMix } from "@/lib/offline-audio-mix";
import { encodeAudioBufferToWav } from "@/lib/wav-encoder";
import { createStoredZip } from "@/lib/zip-store";
import { analyzeSceneQuality, type SceneQualityReport } from "@/lib/scene-quality";
import { DIRECTOR_SKILLS, DEFAULT_DIRECTOR_SKILLS, toggleDirectorSkill, type DirectorSkillId } from "@/lib/director-skills";
import { CAMERA_ANGLES, CAMERA_MOVES, CAMERA_SHOTS, SHOT_ZOOM, evaluateCamera, type CameraKeyframe } from "@/lib/camera";
import { createAutoCinematicCameraPlan } from "@/lib/cinematic-camera";
import { estimateOpticalFlowMotion, type FrameMotionMetric } from "@/lib/motion-analysis";
import { DEFAULT_FRAME_RATE, getStoryboardFrameRate, convertStoryboardFrameRate, convertFrameIndexedEditorState, scaleAudioFrame, scaleFrameIndex } from "@/lib/frame-rate";
import type { PointerEvent as ReactPointerEvent } from "react";

const STORAGE_KEY = "stickforge-project-v4";
const GROQ_KEY_STORAGE = "stickforge-groq-api-key-v1";
const MEDIA_KEYS_STORAGE = "stickforge-media-api-keys-v1";
type MediaApiKeys = { openRouter: string; runway: string; elevenLabs: string };
const EMPTY_MEDIA_API_KEYS: MediaApiKeys = { openRouter: "", runway: "", elevenLabs: "" };
const LEGACY_STORAGE_KEY = "stickforge-project-v3";
const OLDER_STORAGE_KEY = "stickforge-project-v2";
const OLDEST_STORAGE_KEY = "stickforge-project-v1";
const MAX_FRAME_SEQUENCE_BYTES = 512 * 1024 * 1024;
const APP_VERSION = "2.7.0";
const MODELS = [
  { value: "openai/gpt-oss-20b", label: "GPT-OSS 20B", hint: "Recommended · Fast structured output" },
  { value: "openai/gpt-oss-120b", label: "GPT-OSS 120B", hint: "More capable · May be slower" },
  { value: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B", hint: "Preview · alternative structured output" },
];

function formatTime(frame: number, frameRate: number = DEFAULT_FRAME_RATE) {
  const totalSeconds = frame / frameRate;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${seconds.toFixed(1).padStart(4, "0")}`;
}

/** Resolve on the next paint, or shortly afterward if background tabs suspend RAF. */
function waitForAnimationPaint(timeoutMs = 250): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let frameId = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (frameId) window.cancelAnimationFrame(frameId);
      resolve();
    };
    const timeoutId = window.setTimeout(finish, timeoutMs);
    frameId = window.requestAnimationFrame(finish);
  });
}

function shortAction(action: string) {
  return action.length > 26 ? `${action.slice(0, 25)}…` : action;
}

type ReviewResult = {
  score: number;
  motionMetrics?: FrameMotionMetric[];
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

type ImportedAudioAsset = SavedAudioAsset & { data: ArrayBuffer; storagePersisted: boolean };
type EditorHistorySnapshot = {
  storyboard: Storyboard;
  projectName: string;
  characterProportions: CharacterProportionSet;
  characterLooks: CharacterLookSet;
  musicTrack: ImportedAudioAsset | null;
  dialogueTrack: ImportedAudioAsset | null;
  foleyTracks: ImportedAudioAsset[];
  masterSfxVolume: number;
  currentFrame: number;
};

async function restoreAudioAsset(asset: SavedAudioAsset): Promise<ImportedAudioAsset | null> {
  let data: ArrayBuffer | null = null;
  let storagePersisted = false;
  if (asset.dataBase64) {
    data = base64ToArrayBuffer(asset.dataBase64);
    try {
      await saveAudioAsset(asset.id, data);
      storagePersisted = true;
    } catch {
      // A portable project remains editable in memory, but autosave must not
      // replace its embedded audio with metadata-only references.
    }
  } else {
    data = await loadAudioAsset(asset.id);
    storagePersisted = Boolean(data?.byteLength);
  }
  if (!data?.byteLength) return null;
  return { id: asset.id, name: asset.name, data, storagePersisted, volume: asset.volume, startFrame: asset.startFrame, ...(asset.sceneId ? { sceneId: asset.sceneId } : {}) };
}

export function Studio() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);
  const [storyboard, setStoryboard] = useState<Storyboard>(DEFAULT_STORYBOARD);
  const frameRate = getStoryboardFrameRate(storyboard);
  const storyboardRef = useRef<Storyboard>(DEFAULT_STORYBOARD);
  const historyRef = useRef<{ past: EditorHistorySnapshot[]; future: EditorHistorySnapshot[] }>({ past: [], future: [] });
  const transactionRef = useRef(false);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const [directManipulation, setDirectManipulation] = useState(true);
  const [showCollisions, setShowCollisions] = useState(false);
  const [showDopeSheet, setShowDopeSheet] = useState(true);

  const refreshHistoryCounts = useCallback(() => {
    setHistoryCounts({ undo: historyRef.current.past.length, redo: historyRef.current.future.length });
  }, []);

  const setStoryboardTracked = useCallback((action: SetStateAction<Storyboard>) => {
    const previous = storyboardRef.current;
    let next = typeof action === "function" ? (action as (current: Storyboard) => Storyboard)(previous) : action;
    if (next === previous) return;
    const reviewSensitiveKeys = ["title", "summary", "durationFrames", "beats", "rigKeyframes", "cameraKeyframes", "environment", "environmentProps", "environmentJoints", "drawingCels", "characterStyleKeyframes"] as const;
    next = {
      ...next,
      scenes: next.scenes.map((scene) => {
        const before = previous.scenes.find((item) => item.id === scene.id);
        const contentChanged = Boolean(before && reviewSensitiveKeys.some((key) => before[key] !== scene[key]));
        if (before?.animaticStatus === "approved" && contentChanged) {
          return { ...scene, animaticStatus: "review" as const };
        }
        return scene;
      })
    };
    if (!transactionRef.current) {
      historyRef.current.past.push({ ...historySnapshotRef.current });
      if (historyRef.current.past.length > 100) historyRef.current.past.shift();
      historyRef.current.future = [];
    }
    storyboardRef.current = next;
    historySnapshotRef.current = { ...historySnapshotRef.current, storyboard: next };
    setStoryboard(next);
    refreshHistoryCounts();
  }, [refreshHistoryCounts]);

  const beginStoryboardTransaction = useCallback(() => {
    if (transactionRef.current) return;
    historyRef.current.past.push({ ...historySnapshotRef.current });
    if (historyRef.current.past.length > 100) historyRef.current.past.shift();
    historyRef.current.future = [];
    transactionRef.current = true;
    refreshHistoryCounts();
  }, [refreshHistoryCounts]);

  const endStoryboardTransaction = useCallback(() => {
    transactionRef.current = false;
    refreshHistoryCounts();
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
  const [groqApiKey, setGroqApiKey] = useState("");
  const [groqApiKeyDraft, setGroqApiKeyDraft] = useState("");
  const [apiKeyVisible, setApiKeyVisible] = useState(false);
  const [apiKeyBusy, setApiKeyBusy] = useState(false);
  const [apiKeyStatus, setApiKeyStatus] = useState("");
  const [mediaApiKeys, setMediaApiKeys] = useState<MediaApiKeys>(EMPTY_MEDIA_API_KEYS);
  const [mediaApiKeyDrafts, setMediaApiKeyDrafts] = useState<MediaApiKeys>(EMPTY_MEDIA_API_KEYS);
  const [mediaKeyStatus, setMediaKeyStatus] = useState("");
  const [activePanel, setActivePanel] = useState<"director" | "characters" | "assets" | "rig" | "combat" | "animatic" | "audio" | "settings">("director");
  const groqConfigured = isGroqApiKeyConfigured(groqApiKey);
  const groqRequestHeaders = () => ({
    "Content-Type": "application/json",
    ...(groqApiKey.trim() ? { "x-groq-api-key": groqApiKey.trim() } : {})
  });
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
  const [silhouetteMode, setSilhouetteMode] = useState(false);
  const [masterSfxVolume, setMasterSfxVolume] = useState(0.72);
  const [musicTrack, setMusicTrack] = useState<ImportedAudioAsset | null>(null);
  const [dialogueTrack, setDialogueTrack] = useState<ImportedAudioAsset | null>(null);
  const [foleyTracks, setFoleyTracks] = useState<ImportedAudioAsset[]>([]);

  const undo = useCallback(() => {
    const previous = historyRef.current.past.pop();
    if (!previous) return;
    historyRef.current.future.push({ ...historySnapshotRef.current });
    historySnapshotRef.current = { ...previous };
    storyboardRef.current = previous.storyboard;
    setStoryboard(previous.storyboard);
    setProjectName(previous.projectName);
    setCharacterProportions(previous.characterProportions);
    setCharacterLooks(previous.characterLooks);
    setMusicTrack(previous.musicTrack);
    setDialogueTrack(previous.dialogueTrack);
    setFoleyTracks(previous.foleyTracks);
    setMasterSfxVolume(previous.masterSfxVolume);
    setCurrentFrame(previous.currentFrame);
    setDurationSeconds(previous.storyboard.durationSeconds);
    setPlaying(false);
    refreshHistoryCounts();
    setNotice(`Undo: restored the complete editor state (${getStoryboardFrameRate(previous.storyboard)} FPS).`);
  }, []);

  const redo = useCallback(() => {
    const next = historyRef.current.future.pop();
    if (!next) return;
    historyRef.current.past.push({ ...historySnapshotRef.current });
    if (historyRef.current.past.length > 100) historyRef.current.past.shift();
    historySnapshotRef.current = { ...next };
    storyboardRef.current = next.storyboard;
    setStoryboard(next.storyboard);
    setProjectName(next.projectName);
    setCharacterProportions(next.characterProportions);
    setCharacterLooks(next.characterLooks);
    setMusicTrack(next.musicTrack);
    setDialogueTrack(next.dialogueTrack);
    setFoleyTracks(next.foleyTracks);
    setMasterSfxVolume(next.masterSfxVolume);
    setCurrentFrame(next.currentFrame);
    setDurationSeconds(next.storyboard.durationSeconds);
    setPlaying(false);
    refreshHistoryCounts();
    setNotice(`Redo: restored the complete editor state (${getStoryboardFrameRate(next.storyboard)} FPS).`);
  }, []);
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionReview, setVisionReview] = useState<{ score: number; summary: string; issues: Array<{ severity: "critical" | "major" | "minor" | "info"; frame: number; category: string; problem: string; recommendation: string }>; strengths: string[]; motionMetrics?: FrameMotionMetric[] } | null>(null);
  const [characterProportions, setCharacterProportions] = useState<CharacterProportionSet>(() => ({ vector: { ...DEFAULT_CHARACTER_PROPORTIONS.vector }, raze: { ...DEFAULT_CHARACTER_PROPORTIONS.raze } }));
  const [characterLooks, setCharacterLooks] = useState<CharacterLookSet>(() => ({ vector: { ...DEFAULT_CHARACTER_LOOKS.vector }, raze: { ...DEFAULT_CHARACTER_LOOKS.raze } }));
  const historySnapshotRef = useRef<EditorHistorySnapshot>({
    storyboard: DEFAULT_STORYBOARD,
    projectName: "Untitled animation",
    characterProportions: { vector: { ...DEFAULT_CHARACTER_PROPORTIONS.vector }, raze: { ...DEFAULT_CHARACTER_PROPORTIONS.raze } },
    characterLooks: { vector: { ...DEFAULT_CHARACTER_LOOKS.vector }, raze: { ...DEFAULT_CHARACTER_LOOKS.raze } },
    musicTrack: null, dialogueTrack: null, foleyTracks: [], masterSfxVolume: 0.72, currentFrame: 0
  });
  historySnapshotRef.current = { storyboard: storyboardRef.current, projectName, characterProportions, characterLooks, musicTrack, dialogueTrack, foleyTracks, masterSfxVolume, currentFrame };
  const pushEditorHistory = () => {
    if (transactionRef.current) return;
    historyRef.current.past.push({ ...historySnapshotRef.current });
    if (historyRef.current.past.length > 100) historyRef.current.past.shift();
    historyRef.current.future = [];
    refreshHistoryCounts();
  };
  const setMusicTrackTracked = (next: ImportedAudioAsset | null) => {
    if (next === historySnapshotRef.current.musicTrack) return;
    pushEditorHistory();
    historySnapshotRef.current = { ...historySnapshotRef.current, musicTrack: next };
    setMusicTrack(next);
  };
  const setDialogueTrackTracked = (next: ImportedAudioAsset | null) => {
    if (next === historySnapshotRef.current.dialogueTrack) return;
    pushEditorHistory();
    historySnapshotRef.current = { ...historySnapshotRef.current, dialogueTrack: next };
    setDialogueTrack(next);
  };
  const setFoleyTracksTracked = (next: ImportedAudioAsset[]) => {
    if (next === historySnapshotRef.current.foleyTracks) return;
    pushEditorHistory();
    historySnapshotRef.current = { ...historySnapshotRef.current, foleyTracks: next };
    setFoleyTracks(next);
  };
  const setMasterSfxVolumeTracked = (next: number) => {
    if (next === historySnapshotRef.current.masterSfxVolume) return;
    pushEditorHistory();
    historySnapshotRef.current = { ...historySnapshotRef.current, masterSfxVolume: next };
    setMasterSfxVolume(next);
  };
  const updateProjectNameTracked = (next: string) => {
    const safe = next.slice(0, 100);
    if (safe === historySnapshotRef.current.projectName) return;
    pushEditorHistory();
    historySnapshotRef.current = { ...historySnapshotRef.current, projectName: safe };
    setProjectName(safe);
  };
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
  const [audioHydrated, setAudioHydrated] = useState(false);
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
    setCurrentFrame(activeScene ? mapSourceFrameToOutputFrame(keyframe.frame, activeScene.beats) : keyframe.frame);
    setPlaying(false);
    setActivePanel("rig");
  };

  const activeScene = storyboard.scenes[activeSceneIndex] ?? storyboard.scenes[0];
  const sourceFrames = activeScene?.durationFrames ?? 120;
  const totalFrames = activeScene ? getSceneOutputDurationFrames(activeScene) : sourceFrames;
  const sourceFrame = activeScene ? mapOutputFrameToSourceFrame(currentFrame, activeScene.beats) : currentFrame;
  const activeRigKeyframes = useMemo(() => ensureRigKeyframes(activeScene?.rigKeyframes, activeScene?.beats ?? [], sourceFrames), [activeScene, sourceFrames]);
  const selectedRigKeyframe = useMemo(
    () => findSelectedRigKeyframe(activeRigKeyframes, selectedRigKeyframeId, rigActor),
    [activeRigKeyframes, rigActor, selectedRigKeyframeId]
  );
  const activeFootLocks = useMemo(() => evaluateRigFootLocks(activeRigKeyframes, rigActor, sourceFrame), [activeRigKeyframes, rigActor, sourceFrame]);
  const activeCharacterStyle = evaluateCharacterStyle(characterLooks[rigActor], activeScene?.characterStyleKeyframes, rigActor, sourceFrame);
  const hasCharacterStyleKeyAtFrame = Boolean(activeScene?.characterStyleKeyframes?.some((key) => key.actor === rigActor && key.frame === sourceFrame));
  const selectedBeat = useMemo(() => {
    const beat = activeScene?.beats.find((item) => item.id === selectedBeatId) ?? activeScene?.beats[0] ?? null;
    return beat ? normalizeBeatMetadata(beat) : null;
  }, [activeScene, selectedBeatId]);

  useEffect(() => {
    let audioRestorePending = false;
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
        setCharacterLooks(saved.characterLooks);
        const savedAudioTracks = saved.audioTracks;
        if (savedAudioTracks) {
          audioRestorePending = true;
          void Promise.all([
            savedAudioTracks.music ? restoreAudioAsset(savedAudioTracks.music) : Promise.resolve(null),
            savedAudioTracks.dialogue ? restoreAudioAsset(savedAudioTracks.dialogue) : Promise.resolve(null),
            Promise.all(savedAudioTracks.foley.map(restoreAudioAsset))
          ]).then(([music, dialogue, foley]) => {
            const restoredFoley = foley.filter((track): track is ImportedAudioAsset => Boolean(track));
            const missingAudio = savedAudioTracks.foley.length !== restoredFoley.length || (savedAudioTracks.music !== undefined && !music) || (savedAudioTracks.dialogue !== undefined && !dialogue);
            const persistenceFailed = [music, dialogue, ...restoredFoley].some((track) => track && !track.storagePersisted);
            setMusicTrack(music);
            setDialogueTrack(dialogue);
            setFoleyTracks(restoredFoley);
            if (missingAudio || persistenceFailed) {
              // Preserve the saved metadata until the user imports a portable backup;
              // otherwise the first autosave would erase IDs for temporarily missing blobs.
              setStorageWriteBlocked(true);
              setNotice(missingAudio
                ? "Một số audio asset chưa khôi phục được từ IndexedDB. Autosave tạm dừng để bảo toàn metadata; hãy import lại audio hoặc mở bản .stickforge có nhúng audio."
                : "Audio đã được khôi phục vào phiên hiện tại nhưng IndexedDB không lưu được. Autosave tạm dừng để không tạo liên kết audio bị hỏng; hãy export bản .stickforge portable.");
            }
          }).catch(() => {
            setStorageWriteBlocked(true);
            setNotice("Không thể khôi phục audio từ IndexedDB. Autosave tạm dừng để bảo toàn metadata của project; hãy mở bản .stickforge có nhúng audio hoặc import lại audio.");
          }).finally(() => setAudioHydrated(true));
        } else {
          setAudioHydrated(true);
        }
        if (storageKey !== STORAGE_KEY) setNotice("Đã khôi phục project cũ và sẽ lưu theo định dạng mới.");
        break;
      }
    } catch {
      setNotice("Không thể đọc project đã lưu. Demo project vẫn được giữ nguyên.");
    } finally {
      // Do not let the first autosave overwrite a project before both project and
      // IndexedDB audio metadata hydration have finished.
      setHydrated(true);
      if (!audioRestorePending) setAudioHydrated(true);
    }

    fetch("/api/health", { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Health check failed.");
        return response.json();
      })
      .then((data: { model?: string }) => {
        if (!restoredProjectRef.current && typeof data.model === "string" && MODELS.some((item) => item.value === data.model)) {
          setModel(data.model);
        }
      })
      .catch(() => undefined);
  }, [refreshHistoryCounts]);

  useEffect(() => {
    try {
      const savedKey = window.localStorage.getItem(GROQ_KEY_STORAGE) ?? "";
      setGroqApiKey(savedKey);
      setGroqApiKeyDraft(savedKey);
      const rawMediaKeys = window.localStorage.getItem(MEDIA_KEYS_STORAGE);
      if (rawMediaKeys) {
        const parsed = JSON.parse(rawMediaKeys) as Partial<MediaApiKeys>;
        const safeKeys: MediaApiKeys = {
          openRouter: typeof parsed.openRouter === "string" && isMediaApiKeyConfigured(parsed.openRouter) ? parsed.openRouter : "",
          runway: typeof parsed.runway === "string" && isMediaApiKeyConfigured(parsed.runway) ? parsed.runway : "",
          elevenLabs: typeof parsed.elevenLabs === "string" && isMediaApiKeyConfigured(parsed.elevenLabs) ? parsed.elevenLabs : ""
        };
        setMediaApiKeys(safeKeys);
        setMediaApiKeyDrafts(safeKeys);
      }
    } catch {
      setApiKeyStatus("Trình duyệt không cho phép đọc key đã lưu. Hãy kiểm tra quyền lưu dữ liệu của website này.");
    }
  }, []);

  const saveGroqApiKey = () => {
    const nextKey = groqApiKeyDraft.trim();
    if (nextKey.length > 512) {
      setApiKeyStatus("API key quá dài.");
      return;
    }
    if (nextKey && !isGroqApiKeyConfigured(nextKey)) {
      setApiKeyStatus("API key trống hoặc là giá trị mẫu. Hãy nhập key Groq thật hoặc để trống để xóa.");
      return;
    }
    try {
      if (nextKey) window.localStorage.setItem(GROQ_KEY_STORAGE, nextKey);
      else window.localStorage.removeItem(GROQ_KEY_STORAGE);
      setGroqApiKey(nextKey);
      setApiKeyStatus(nextKey ? "API key đã được lưu trên trình duyệt này." : "Đã xóa API key đã lưu.");
      setNotice(nextKey ? "Groq API key saved on this browser." : "Groq API key removed.");
    } catch {
      setApiKeyStatus("Không thể lưu API key trong localStorage của trình duyệt.");
    }
  };


  const saveMediaApiKeys = () => {
    const nextKeys: MediaApiKeys = {
      openRouter: mediaApiKeyDrafts.openRouter.trim(),
      runway: mediaApiKeyDrafts.runway.trim(),
      elevenLabs: mediaApiKeyDrafts.elevenLabs.trim()
    };
    if (Object.values(nextKeys).some((key) => key.length > 1024)) {
      setMediaKeyStatus("Một trong các API key vượt giới hạn 1024 ký tự.");
      return;
    }
    if (Object.values(nextKeys).some((key) => key && !isMediaApiKeyConfigured(key))) {
      setMediaKeyStatus("Một trong các API key đang là giá trị mẫu hoặc không hợp lệ. Hãy nhập key thật hoặc để trống để xóa.");
      return;
    }
    try {
      if (Object.values(nextKeys).some(Boolean)) window.localStorage.setItem(MEDIA_KEYS_STORAGE, JSON.stringify(nextKeys));
      else window.localStorage.removeItem(MEDIA_KEYS_STORAGE);
      setMediaApiKeys(nextKeys);
      setMediaKeyStatus("Media provider keys đã được lưu trên trình duyệt này.");
    } catch {
      setMediaKeyStatus("Không thể lưu media API keys trong localStorage.");
    }
  };

  const verifyGroqApiKey = async () => {
    const key = groqApiKeyDraft.trim();
    if (!key) { setApiKeyStatus("Nhập API key trước khi kiểm tra."); return; }
    setApiKeyBusy(true);
    setApiKeyStatus("Đang xác minh với Groq…");
    try {
      const response = await fetch("/api/health", { method: "POST", headers: { "x-groq-api-key": key }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || data.valid !== true) throw new Error(data.error ?? "Groq API key không hợp lệ.");
      setApiKeyStatus("Kết nối Groq thành công. Hãy lưu key để sử dụng.");
    } catch (caught) {
      setApiKeyStatus(caught instanceof Error ? caught.message : "Không thể xác minh API key.");
    } finally { setApiKeyBusy(false); }
  };

  useEffect(() => {
    if (!hydrated || !audioHydrated || storageWriteBlocked) return;
    try {
      const serialized = JSON.stringify({ storyboard, projectName, idea, durationSeconds, intensity, model, speed, characterProportions, characterLooks, audioTracks: audioTracksMetadata(musicTrack, dialogueTrack, foleyTracks) });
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
  }, [hydrated, audioHydrated, storageWriteBlocked, storyboard, projectName, idea, durationSeconds, intensity, model, speed, characterProportions, characterLooks, musicTrack, dialogueTrack, foleyTracks]);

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
    const sceneOutputFrames = getSceneOutputDurationFrames(scene);
    if (currentFrame >= sceneOutputFrames) {
      setCurrentFrame(Math.max(0, sceneOutputFrames - 1));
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
      fractionalFrames += (elapsed * frameRate * playbackRate) / 1000;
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
  }, [playing, totalFrames, activeScene, speed, exporting, frameRate]);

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

  const updateActiveSceneMetadata = useCallback((patch: Partial<AnimationScene>) => {
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => {
        if (index !== activeSceneIndex) return scene;
        const next = { ...scene, ...patch };
        const shotBriefChanged = (["shotType", "transition", "shotNotes"] as const).some((key) => Object.prototype.hasOwnProperty.call(patch, key) && patch[key] !== scene[key]);
        const checks = patch.animaticChecks ?? scene.animaticChecks;
        const gateFailed = Boolean(checks && Object.values(checks).some((checked) => !checked));
        if (scene.animaticStatus === "approved" && (shotBriefChanged || gateFailed)) next.animaticStatus = "review";
        return next;
      })
    }));
  }, [activeSceneIndex, setStoryboardTracked]);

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

  const applyAutoCinematicCamera = () => {
    if (!activeScene) return;
    const plan = createAutoCinematicCameraPlan({ ...activeScene, rigKeyframes: activeRigKeyframes });
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, cameraKeyframes: plan } : scene) }));
    setNotice(`Created ${plan.length} editable cinematic camera keys. Review shot size, framing and timing before export.`);
    setError("");
  };

  const updateCameraAtPlayhead = (patch: Partial<CameraKeyframe>) => {
    if (!activeScene) return;
    const editFrame = sourceFrame;
    const currentKeys = activeScene.cameraKeyframes ?? [];
    if (!currentKeys.some((key) => key.frame === editFrame) && currentKeys.length >= 8) {
      setNotice("Camera timeline supports up to 8 keyframes. Update an existing frame or remove a key before adding another.");
      return;
    }
    const base = evaluateCamera(currentKeys, editFrame);
    const nextKey: CameraKeyframe = { frame: editFrame, ...base, ...patch };
    setStoryboardTracked((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => index !== activeSceneIndex ? scene : {
        ...scene,
        cameraKeyframes: [...(scene.cameraKeyframes ?? []).filter((key) => key.frame !== editFrame), nextKey].sort((a, b) => a.frame - b.frame)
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
    if (!groqConfigured) {
      setError("Chưa có Groq API key. Mở Settings → API key để nhập key cá nhân.");
      setActivePanel("settings");
      return;
    }
    const generationDurationSeconds = normalizeGenerationDurationSeconds(durationSeconds);
    const durationAdjusted = generationDurationSeconds !== durationSeconds;
    setGenerating(true);
    setPlaying(false);
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: groqRequestHeaders(),
        body: JSON.stringify({ idea, durationSeconds: generationDurationSeconds, frameRate: frameRate === 24 ? 30 : frameRate, intensity, model, directorSkills })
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
    const current = historySnapshotRef.current.characterProportions;
    const next = { ...current, [actor]: normalizeCharacterProportions({ ...current[actor], [key]: value }, actor) };
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    pushEditorHistory();
    historySnapshotRef.current = { ...historySnapshotRef.current, characterProportions: next };
    setCharacterProportions(next);
  };

  const resetCharacterProportions = (actor: CharacterId) => {
    const current = historySnapshotRef.current.characterProportions;
    const next = { ...current, [actor]: { ...DEFAULT_CHARACTER_PROPORTIONS[actor] } };
    pushEditorHistory();
    historySnapshotRef.current = { ...historySnapshotRef.current, characterProportions: next };
    setCharacterProportions(next);
    setNotice(`${actor.toUpperCase()} proportions restored to its design defaults.`);
  };

  const updateCharacterLook = (actor: CharacterId, patch: Partial<CharacterLookSet[CharacterId]>) => {
    const current = historySnapshotRef.current.characterLooks;
    const next = { ...current, [actor]: normalizeCharacterLook({ ...current[actor], ...patch }, actor) };
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    pushEditorHistory();
    historySnapshotRef.current = { ...historySnapshotRef.current, characterLooks: next };
    setCharacterLooks(next);
  };

  const changeProjectFrameRate = (nextRate: FrameRate) => {
    const currentRate = getStoryboardFrameRate(storyboardRef.current);
    if (currentRate === nextRate) return;
    const converted = convertStoryboardFrameRate(storyboardRef.current, nextRate);
    setStoryboardTracked(converted);
    setMusicTrack((track) => track ? scaleAudioFrame(track, currentRate, nextRate) : track);
    setDialogueTrack((track) => track ? scaleAudioFrame(track, currentRate, nextRate) : track);
    setFoleyTracks((tracks) => tracks.map((track) => scaleAudioFrame(track, currentRate, nextRate)));
    setCurrentFrame((frame) => scaleFrameIndex(frame, currentRate, nextRate));
    setDurationSeconds(converted.durationSeconds);
    setPlaying(false);
    setNotice(`Project frame rate changed from ${currentRate} to ${nextRate} FPS. Scene duration, keyframes, hit-stop and audio offsets were converted to preserve real-time timing.`);
  };

  const updateFrameDrawing = (actor: CharacterId, strokes: VectorStroke[]) => {
    if (!activeScene || strokes.length > 64) return;
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => {
      if (index !== activeSceneIndex) return scene;
      const cels = [...(scene.drawingCels ?? [])];
      const celIndex = cels.findIndex((cel) => cel.frame === sourceFrame && cel.actor === actor);
      const existing = celIndex >= 0 ? cels[celIndex] : null;
      // Preserve an explicit empty vector exposure so clearing this frame also
      // blanks a drawing held from an earlier keyed cel.
      const cel = {
        id: existing?.id ?? createEditorId("cel"),
        frame: sourceFrame,
        actor,
        strokes,
        ...(existing?.rasterDataUrl ? { rasterDataUrl: existing.rasterDataUrl } : {}),
        ...(existing?.rasterLayers !== undefined ? { rasterLayers: existing.rasterLayers } : {}),
        ...(existing?.rasterCleared ? { rasterCleared: true } : {})
      };
      if (celIndex >= 0) cels[celIndex] = cel; else cels.push(cel);
      return { ...scene, drawingCels: cels.sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor)) };
    }) }));
  };

  const updateFrameRasterLayers = (actor: CharacterId, rasterLayers: RasterDrawingLayer[]) => {
    if (!activeScene || rasterLayers.length > 8) return;
    const totalPayload = rasterLayers.reduce((total, layer) => total + (layer.dataUrl?.length ?? 0), 0);
    if (totalPayload > 8_000_000) return;
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => {
      if (index !== activeSceneIndex) return scene;
      const cels = [...(scene.drawingCels ?? [])];
      const celIndex = cels.findIndex((cel) => cel.frame === sourceFrame && cel.actor === actor);
      const existing = celIndex >= 0 ? cels[celIndex] : null;
      const strokes = existing?.strokes ?? resolveDrawingStrokesAtFrame(cels, actor, sourceFrame);
      const cel = {
        id: existing?.id ?? createEditorId("cel"),
        frame: sourceFrame,
        actor,
        strokes,
        rasterLayers
      };
      if (celIndex >= 0) cels[celIndex] = cel; else cels.push(cel);
      return { ...scene, drawingCels: cels.sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor)) };
    }) }));
  };

  const updateFrameRasterDrawing = (actor: CharacterId, rasterDataUrl: string | undefined) => {
    if (!activeScene || (rasterDataUrl && rasterDataUrl.length > 1_500_000)) return;
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => {
      if (index !== activeSceneIndex) return scene;
      const cels = [...(scene.drawingCels ?? [])];
      const celIndex = cels.findIndex((cel) => cel.frame === sourceFrame && cel.actor === actor);
      const existing = celIndex >= 0 ? cels[celIndex] : null;
      const strokes = existing?.strokes ?? resolveDrawingStrokesAtFrame(cels, actor, sourceFrame);
      const previousRaster = cels
        .filter((cel) => cel.actor === actor && cel.frame <= sourceFrame && (Boolean(cel.rasterDataUrl) || cel.rasterCleared === true))
        .sort((a, b) => b.frame - a.frame)[0];
      const shouldClearRaster = !rasterDataUrl && Boolean(previousRaster?.rasterDataUrl || previousRaster?.rasterCleared);
      // An explicit blank raster exposure stops an earlier PNG cel holding.
      const cel = {
        id: existing?.id ?? createEditorId("cel"),
        frame: sourceFrame,
        actor,
        strokes,
        ...(rasterDataUrl ? { rasterDataUrl } : {}),
        ...(existing?.rasterLayers !== undefined ? { rasterLayers: existing.rasterLayers } : {}),
        ...(shouldClearRaster ? { rasterCleared: true as const } : {})
      };
      if (celIndex >= 0) cels[celIndex] = cel; else cels.push(cel);
      return { ...scene, drawingCels: cels.sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor)) };
    }) }));
  };

  const updateCharacterStyleKeyframe = (actor: CharacterId, patch: Partial<Pick<CharacterStyleKeyframe, "faceStyle" | "handStyle">>) => {
    if (!activeScene) return;
    const resolved = evaluateCharacterStyle(characterLooks[actor], activeScene.characterStyleKeyframes, actor, sourceFrame);
    const base = { ...resolved, ...patch };
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => {
      if (index !== activeSceneIndex) return scene;
      const keys = [...(scene.characterStyleKeyframes ?? [])];
      const existingIndex = keys.findIndex((key) => key.actor === actor && key.frame === sourceFrame);
      const next: CharacterStyleKeyframe = {
        id: existingIndex >= 0 ? keys[existingIndex].id : createEditorId("acting"),
        frame: sourceFrame, actor, faceStyle: base.faceStyle, handStyle: base.handStyle
      };
      if (existingIndex >= 0) keys[existingIndex] = next; else keys.push(next);
      return { ...scene, characterStyleKeyframes: keys.sort((a, b) => a.frame - b.frame || a.actor.localeCompare(b.actor)) };
    }) }));
    setNotice(`Updated ${actor.toUpperCase()} acting style at source frame ${sourceFrame}.`);
  };

  const clearCharacterStyleKeyframe = (actor: CharacterId) => {
    if (!activeScene) return;
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index !== activeSceneIndex ? scene : {
      ...scene, characterStyleKeyframes: (scene.characterStyleKeyframes ?? []).filter((key) => !(key.actor === actor && key.frame === sourceFrame))
    }) }));
    setNotice(`Removed ${actor.toUpperCase()} acting key at source frame ${sourceFrame}.`);
  };

  const applyPosePreset = (preset: PosePresetId) => {
    const keyframe = ensureEditableKeyframe(rigActor);
    const base = evaluateRigPose(activeRigKeyframes, rigActor, sourceFrame, characterProportions[rigActor]);
    const pose = createPosePreset(rigActor, preset, base);
    updateRigKeyframe(keyframe.id, { pose });
    setNotice(`Applied ${preset} pose to ${rigActor.toUpperCase()} at source frame ${sourceFrame}.`);
  };

  const applyWalkCycle = (mode: "walk" | "run") => {
    if (!activeScene) return;
    const base = evaluateRigPose(activeRigKeyframes, rigActor, sourceFrame, characterProportions[rigActor]);
    const cycle = createWalkCycleKeyframes(rigActor, sourceFrame, base, () => createEditorId("walk"), mode);
    if (cycle.some((key) => key.frame > sourceFrames)) {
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
    const result = insertCombo(comboId, rigActor, activeScene.beats, sourceFrame, activeScene.durationFrames, () => createEditorId("combo"));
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
    setCurrentFrame(mapSourceFrameToOutputFrame(result.beats[0].startFrame, [...activeScene.beats, ...result.beats]));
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
    if (!activeScene || !groqConfigured) {
      setError(!groqConfigured ? "Add your Groq API key in Settings first." : "Select a scene first.");
      if (!groqConfigured) setActivePanel("settings");
      return;
    }
    setReviewBusy(true); setError(""); setSceneReview(null);
    try {
      const context = storyboard.scenes.map((scene, index) => `${index + 1}. ${scene.title}: ${scene.summary}`).join("\n");
      const response = await fetch("/api/review-scene", {
        method: "POST",
        headers: groqRequestHeaders(),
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
    if (!activeScene || !groqConfigured) {
      setError(!groqConfigured ? "Add your Groq API key in Settings first." : "Select a scene first.");
      if (!groqConfigured) setActivePanel("settings");
      return;
    }
    setRegenerateBusy(true); setError("");
    try {
      const context = storyboard.scenes.map((scene, index) => `${index + 1}. ${scene.title}: ${scene.summary}`).join("\n");
      const response = await fetch("/api/regenerate-scene", {
        method: "POST",
        headers: groqRequestHeaders(),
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
      const withKeys = mergeRegeneratedSceneData(activeScene, {
        ...replacement,
        rigKeyframes: compileBeatsToKeyframes(replacement.beats, replacement.durationFrames)
      });
      setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? withKeys : scene) }));
      setSelectedBeatId(withKeys.beats[0]?.id ?? null);
      setCurrentFrame(0);
      setSceneReview(null);
      const droppedJointCount = (activeScene.environmentJoints?.length ?? 0) - (withKeys.environmentJoints?.length ?? 0);
      setNotice(`Scene regenerated with ${data.model ?? model}; drawings and acting keys were preserved${droppedJointCount ? `; ${droppedJointCount} physics joint(s) were removed because their props no longer exist` : ""}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Scene regeneration failed."); }
    finally { setRegenerateBusy(false); }
  };

  const importAudioTrack = async (kind: "music" | "dialogue" | "foley", file: File) => {
    const allowed = /\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(file.name) || file.type.startsWith("audio/");
    if (!allowed) { setError("Choose an MP3, WAV, OGG, M4A, AAC or browser-supported audio file."); return; }
    if (file.size > 12 * 1024 * 1024) { setError("Audio track limit is 12 MiB per file."); return; }
    if (kind === "foley" && !activeScene) { setError("Select a scene before adding Foley audio."); return; }
    if (kind === "foley" && foleyTracks.length >= 24) { setError("Foley track limit is 24 clips. Remove a clip before adding another."); return; }
    if (kind === "foley" && foleyTracks.reduce((total, track) => total + track.data.byteLength, 0) + file.size > 48 * 1024 * 1024) { setError("Combined Foley media is limited to 48 MiB per project session."); return; }
    try {
      const data = await file.arrayBuffer();
      if (!data.byteLength) throw new Error("The selected audio file is empty.");
      const asset: ImportedAudioAsset = { id: createEditorId("audio"), name: file.name.slice(0, 120), data, storagePersisted: false, volume: kind === "music" ? 0.42 : kind === "dialogue" ? 0.85 : 0.9, startFrame: kind === "foley" ? sourceFrame : 0, ...(kind === "foley" && activeScene ? { sceneId: activeScene.id } : {}) };
      let persisted = false;
      try { await saveAudioAsset(asset.id, data); persisted = true; } catch { /* The current session remains usable; portable export embeds the asset. */ }
      asset.storagePersisted = persisted;
      if (!persisted) setStorageWriteBlocked(true);
      if (kind === "music") {
        setMusicTrackTracked(asset);
      } else if (kind === "dialogue") {
        setDialogueTrackTracked(asset);
      } else setFoleyTracksTracked([...historySnapshotRef.current.foleyTracks, asset]);
      if (!persisted) setNotice("Audio đã được import cho phiên này, nhưng IndexedDB không khả dụng; hãy xuất file .stickforge để giữ audio.");
      else if (!storageWriteBlocked) setNotice(`${kind === "music" ? "Music" : kind === "dialogue" ? "Dialogue" : "Foley"} track imported and stored with this project.`);
      setError("");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to read audio file."); }
  };
  const clearAudioTrack = (kind: "music" | "dialogue") => {
    if (kind === "music") setMusicTrackTracked(null); else setDialogueTrackTracked(null);
  };
  const removeFoleyTrack = (id: string) => {
    setFoleyTracksTracked(historySnapshotRef.current.foleyTracks.filter((track) => track.id !== id));
  };
  const updateFoleyTrackVolume = (id: string, value: number) => {
    const volume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
    setFoleyTracksTracked(historySnapshotRef.current.foleyTracks.map((track) => track.id === id ? { ...track, volume } : track));
  };
  const updateAudioTrackVolume = (kind: "music" | "dialogue", value: number) => {
    const volume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
    if (kind === "music") {
      const current = historySnapshotRef.current.musicTrack;
      if (current) setMusicTrackTracked({ ...current, volume });
    } else {
      const current = historySnapshotRef.current.dialogueTrack;
      if (current) setDialogueTrackTracked({ ...current, volume });
    }
  };
  const updateFoleyStartFrame = (id: string, outputFrame: number) => setFoleyTracksTracked(historySnapshotRef.current.foleyTracks.map((track) => {
    if (track.id !== id) return track;
    const sourceFrameForTrack = activeScene && track.sceneId === activeScene.id
      ? mapOutputFrameToSourceFrame(outputFrame, activeScene.beats)
      : outputFrame;
    const safeFrame = track.sceneId
      ? clampSceneLocalAudioFrame(storyboard.scenes, track.sceneId, sourceFrameForTrack)
      : null;
    return { ...track, startFrame: safeFrame ?? 0 };
  }));
  const assignFoleyTrackToActiveScene = (id: string) => {
    if (!activeScene) return;
    const startFrame = clampSceneLocalAudioFrame(storyboardRef.current.scenes, activeScene.id, sourceFrame) ?? 0;
    setFoleyTracksTracked(historySnapshotRef.current.foleyTracks.map((track) => track.id === id
      ? { ...track, sceneId: activeScene.id, startFrame }
      : track));
    setNotice("Đã gán lại Foley clip vào scene hiện tại. Clip sẽ đi theo scene khi đổi thứ tự.");
    setError("");
  };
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
      if (!activeScene) throw new Error("Select a scene before adding generated Foley.");
      const generatedAsset: ImportedAudioAsset = { id: createEditorId("foley"), name: name.slice(0, 120), data: audioBuffer, storagePersisted: false, volume: 0.9, startFrame: selectedBeat ? selectedBeat.startFrame + Math.round((selectedBeat.endFrame - selectedBeat.startFrame) * selectedBeat.contactRatio) : sourceFrame, sceneId: activeScene.id };
      let persisted = false;
      try { await saveAudioAsset(generatedAsset.id, audioBuffer); persisted = true; } catch { /* Keep the generated audio available in the current session. */ }
      generatedAsset.storagePersisted = persisted;
      if (!persisted) setStorageWriteBlocked(true);
      setFoleyTracksTracked([...historySnapshotRef.current.foleyTracks, generatedAsset]);
      setActivePanel("audio");
      setNotice(persisted
        ? "AI Foley added to the timeline at the selected beat's impact frame."
        : "AI Foley is available in this session but could not be saved to IndexedDB. Export the .stickforge project to preserve it.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to import generated Foley."); }
  };

  const analyzeRenderedFrames = async () => {
    if (!activeScene) return;
    const openRouterKey = mediaApiKeys.openRouter.trim();
    if (!openRouterKey) {
      setError("Add your OpenRouter API key in Settings first.");
      setActivePanel("settings");
      return;
    }
    setVisionBusy(true); setError(""); setVisionReview(null);
    try {
      const source = document.createElement("canvas");
      source.width = 960; source.height = 540;
      const preview = document.createElement("canvas");
      preview.width = 640; preview.height = 360;
      const previewContext = preview.getContext("2d");
      if (!previewContext) throw new Error("Unable to prepare the frame review canvas.");
      const motionCanvas = document.createElement("canvas");
      motionCanvas.width = 640; motionCanvas.height = 360;
      const motionContext = motionCanvas.getContext("2d", { willReadFrequently: true });
      if (!motionContext) throw new Error("Unable to prepare motion diagnostics.");
      await preloadDrawingRasterCels(activeScene.drawingCels);
      const sampleFrames = selectVisionSampleFrames(getSceneOutputDurationFrames(activeScene), activeScene.beats, 8);
      const frames = sampleFrames.map((frame) => {
        renderAnimationFrameToCanvas(source, frame, activeScene.durationFrames, activeSceneIndex, activeScene.beats, activeRigKeyframes, characterProportions, activeScene.cameraKeyframes, activeScene.environment, activeScene.environmentProps, activeScene.drawingCels, characterLooks, activeScene.characterStyleKeyframes, activeScene.environmentJoints);
        previewContext.clearRect(0, 0, preview.width, preview.height);
        previewContext.drawImage(source, 0, 0, preview.width, preview.height);
        return { frame, imageDataUrl: preview.toDataURL("image/jpeg", 0.68) };
      });
      let previousMotionFrame: { frame: number; pixels: Uint8ClampedArray } | null = null;
      const motionMetrics: FrameMotionMetric[] = [];
      for (const frame of sampleFrames) {
        renderAnimationFrameToCanvas(source, frame, activeScene.durationFrames, activeSceneIndex, activeScene.beats, activeRigKeyframes, characterProportions, activeScene.cameraKeyframes, activeScene.environment, activeScene.environmentProps, activeScene.drawingCels, characterLooks, activeScene.characterStyleKeyframes, activeScene.environmentJoints);
        motionContext.clearRect(0, 0, motionCanvas.width, motionCanvas.height);
        motionContext.drawImage(source, 0, 0, motionCanvas.width, motionCanvas.height);
        const pixels = motionContext.getImageData(0, 0, motionCanvas.width, motionCanvas.height).data;
        if (previousMotionFrame) motionMetrics.push(estimateOpticalFlowMotion(previousMotionFrame.pixels, pixels, motionCanvas.width, motionCanvas.height, previousMotionFrame.frame, frame));
        previousMotionFrame = { frame, pixels: new Uint8ClampedArray(pixels) };
      }
      const response = await fetch("/api/media/vision", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-openrouter-api-key": openRouterKey
        },
        body: JSON.stringify({ title: activeScene.title, frameRate, frames, motionMetrics })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Rendered-frame visual QA failed.");
      setVisionReview({ ...data.review, motionMetrics });
      setNotice(`Vision QA analyzed ${data.framesAnalyzed} samples and ${motionMetrics.length} motion transitions with ${data.model}.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Rendered-frame visual QA failed."); }
    finally { setVisionBusy(false); }
  };

  const regenerateSelectedBeat = async () => {
    if (!activeScene || !selectedBeat || !groqConfigured) {
      setError(!groqConfigured ? "Add your Groq API key in Settings first." : "Select a shot to regenerate.");
      if (!groqConfigured) setActivePanel("settings");
      return;
    }
    setShotRegenerateBusy(true); setError("");
    try {
      const context = storyboard.scenes.map((scene, index) => `${index + 1}. ${scene.title}: ${scene.summary}`).join("\n");
      const response = await fetch("/api/regenerate-beat", {
        method: "POST",
        headers: groqRequestHeaders(),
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
      setCurrentFrame(mapSourceFrameToOutputFrame(replacement.startFrame, activeScene?.beats ?? []));
      setNotice(`Regenerated shot ${replacement.id}; original frame window and surrounding shots were preserved.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Shot regeneration failed."); }
    finally { setShotRegenerateBusy(false); }
  };

  const previewSound = async (cue: import("@/lib/types").SoundCue, impact: number) => {
    if (cue === "none") return;
    let bus: CombatAudioBus | null = null;
    try {
      bus = await createCombatAudioBus(masterSfxVolume, true);
      scheduleCombatAudio(bus, [{ frame: 0, cue, intensity: impact, beatId: "preview" }], frameRate, 0.03);
      window.setTimeout(() => {
        if (bus && bus.context.state !== "closed") void bus.context.close();
      }, 1200);
    } catch (caught) {
      if (bus && bus.context.state !== "closed") await bus.context.close();
      setError(caught instanceof Error ? caught.message : "Audio preview failed.");
    }
  };

  const exportGif = async () => {
    const exportFrames = storyboard.scenes.reduce((sum, scene) => sum + getSceneOutputDurationFrames(scene), 0);
    if (exportFrames > 10 * frameRate) { setError("GIF preview is limited to 10 seconds. Use WebM/MP4 for the full film."); return; }
    if (!exportFrames) return;
    setExporting(true); setExportProgress(0); setError("");
    try {
      await preloadDrawingRasterCels(storyboard.scenes.flatMap((scene) => scene.drawingCels ?? []));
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
        sceneOffset += getSceneOutputDurationFrames(item.scene);
      }
      const schedule = buildGifFrameSchedule(exportFrames, frameRate, Math.max(2, Math.round(frameRate / 12)));
      let sceneIndex = 0;
      for (const sample of schedule) {
        if (document.hidden) throw new Error("Keep the STICKFORGE tab visible while exporting GIF.");
        while (sceneIndex < scenes.length - 1 && sample.frame >= scenes[sceneIndex].startFrame + getSceneOutputDurationFrames(scenes[sceneIndex].scene)) {
          sceneIndex += 1;
        }
        const current = scenes[sceneIndex];
        const localFrame = sample.frame - current.startFrame;
        renderAnimationFrameToCanvas(canvas, localFrame, getSceneOutputDurationFrames(current.scene), current.index, current.scene.beats, current.keys, characterProportions, current.scene.cameraKeyframes, current.scene.environment, current.scene.environmentProps, current.scene.drawingCels, characterLooks, current.scene.characterStyleKeyframes, current.scene.environmentJoints);
        const image = context.getImageData(0, 0, canvas.width, canvas.height);
        frames.push({ pixels: quantizeRgb332(image.data), delayCentiseconds: sample.delayCentiseconds });
        const completedFrames = sample.frame + sample.sourceFrameCount;
        if (completedFrames % frameRate === 0 || completedFrames >= exportFrames) setExportProgress(Math.round(Math.min(exportFrames, completedFrames) / exportFrames * 85));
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
      durationFrames: frameRate * 5,
      summary: "A new scene. Edit the beats to define its action.",
      shotType: "wide",
      transition: "cut",
      animaticStatus: "draft",
      animaticChecks: { composition: false, screenDirection: false, timing: false, tempSound: false },
      shotNotes: "",
      beats: [{
        id: createEditorId("beat"),
        startFrame: 0,
        endFrame: frameRate * 2,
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
    setStoryboardTracked((current) => ({ ...current, durationSeconds: current.durationSeconds + newScene.durationFrames / frameRate, scenes: [...current.scenes, newScene] }));
    setDurationSeconds((current) => current + newScene.durationFrames / frameRate);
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
    const slot = findAvailableBeatSlot(activeScene.beats, activeScene.durationFrames, sourceFrame, 18, 8);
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
    const existing = activeRigKeyframes.find((keyframe) => keyframe.actor === rigActor && keyframe.frame === sourceFrame);
    if (existing) {
      selectOnlyRigKeyframe(existing.id);
      setNotice(`Đã có keyframe ${rigActor.toUpperCase()} tại source frame ${sourceFrame}; keyframe hiện có đã được chọn.`);
      setPlaying(false);
      return;
    }
    const pose = evaluateRigPose(activeRigKeyframes, rigActor, sourceFrame, characterProportions[rigActor]);
    const keyframe = makeRigKeyframe(rigActor, sourceFrame, pose, `${rigActor.toUpperCase()} frame ${sourceFrame}`);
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

  const updateSelectedEasingCurve = (curve: NonNullable<RigKeyframe["easingCurve"]>) => {
    if (!selectedRigKeyframe) return;
    const bounded = {
      x1: Math.max(0, Math.min(1, Number.isFinite(curve.x1) ? curve.x1 : 0.25)),
      y1: Math.max(-1, Math.min(2, Number.isFinite(curve.y1) ? curve.y1 : 0.1)),
      x2: Math.max(0, Math.min(1, Number.isFinite(curve.x2) ? curve.x2 : 0.75)),
      y2: Math.max(-1, Math.min(2, Number.isFinite(curve.y2) ? curve.y2 : 1))
    };
    updateRigKeyframe(selectedRigKeyframe.id, { easingCurve: bounded });
  };

  const nudgeSelectedRigKeys = (delta: number) => {
    if (!selectedRigKeyframeIds.length) return;
    const result = retimeRigKeyframes(activeRigKeyframes, selectedRigKeyframeIds, delta, sourceFrames);
    if (!result.applied) {
      setNotice(result.reason === "frame-conflict" ? "Nudge bị chặn vì actor đã có keyframe tại frame đích." : "Nudge vượt giới hạn scene hoặc không có keyframe được chọn.");
      return;
    }
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, rigKeyframes: result.keyframes } : scene) }));
    const primary = result.keyframes.find((key) => key.id === selectedRigKeyframeId);
    if (primary && activeScene) setCurrentFrame(mapSourceFrameToOutputFrame(primary.frame, activeScene.beats));
  };

  const deleteSelectedRigKeys = () => {
    const selected = new Set(selectedRigKeyframeIds);
    if (!selected.size) return;
    const remaining = activeRigKeyframes.filter((key) => !selected.has(key.id));
    for (const actor of ["vector", "raze"] as const) {
      if (!remaining.some((key) => key.actor === actor)) {
        setNotice(`Không thể xóa keyframe cuối cùng của ${actor.toUpperCase()}.`);
        return;
      }
    }
    setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, rigKeyframes: remaining } : scene) }));
    const next = remaining.find((key) => key.actor === rigActor);
    selectOnlyRigKeyframe(next?.id ?? null);
    if (next && activeScene) setCurrentFrame(mapSourceFrameToOutputFrame(next.frame, activeScene.beats));
    setNotice(`Đã xóa ${selected.size} pose keyframe.`);
  };

  const duplicateSelectedRigKeys = () => {
    if (!selectedRigKeyframeIds.length) return;
    copyRigSelection();
    pasteRigSelection();
  };

  const rippleInsertAtPlayhead = (outputAt: number, amount: number) => {
    if (!activeScene) return;
    const at = resolveOutputInsertSourceFrame(outputAt, activeScene.beats);
    const result = rippleInsertSceneFrames(activeScene, at, amount, frameRate);
    if ("error" in result) { setNotice(result.error); return; }
    setStoryboardTracked((current) => {
      const scenes = current.scenes.map((scene, index) => index === activeSceneIndex ? result.scene : scene);
      const total = scenes.reduce((sum, scene) => sum + getSceneOutputDurationFrames(scene), 0);
      return { ...current, scenes, durationSeconds: Math.max(8, Math.ceil(total / frameRate)) };
    });
    setCurrentFrame(mapSourceFrameToOutputFrame(at + amount, result.scene.beats));
    setNotice(`Đã chèn ${amount} frame và ripple tất cả track theo sau.`);
  };

  const rippleDeleteAtPlayhead = (outputStart: number, outputEnd: number) => {
    if (!activeScene) return;
    if (outputStart === outputEnd) {
      const beatsWithoutHoldFrame = removeHitStopOutputFrame(outputStart, activeScene.beats);
      if (beatsWithoutHoldFrame) {
        const nextScene = { ...activeScene, beats: beatsWithoutHoldFrame };
        setStoryboardTracked((current) => {
          const scenes = current.scenes.map((scene, index) => index === activeSceneIndex ? nextScene : scene);
          const total = scenes.reduce((sum, scene) => sum + getSceneOutputDurationFrames(scene), 0);
          return { ...current, scenes, durationSeconds: Math.max(8, Math.ceil(total / frameRate)) };
        });
        const maxFrame = getSceneOutputDurationFrames(nextScene) - 1;
        setCurrentFrame(Math.min(outputStart, maxFrame));
        setNotice("Đã xóa một frame hit-stop mà không thay đổi source animation.");
        return;
      }
    }
    const start = mapOutputFrameToSourceFrame(outputStart, activeScene.beats);
    const end = mapOutputFrameToSourceFrame(outputEnd, activeScene.beats);
    const result = rippleDeleteSceneFrames(activeScene, start, end, frameRate);
    if ("error" in result) { setNotice(result.error); return; }
    setStoryboardTracked((current) => {
      const scenes = current.scenes.map((scene, index) => index === activeSceneIndex ? result.scene : scene);
      const total = scenes.reduce((sum, scene) => sum + getSceneOutputDurationFrames(scene), 0);
      return { ...current, scenes, durationSeconds: Math.max(8, Math.ceil(total / frameRate)) };
    });
    setCurrentFrame(Math.min(mapSourceFrameToOutputFrame(start, result.scene.beats), getSceneOutputDurationFrames(result.scene) - 1));
    setNotice(`Đã xóa ${Math.abs(result.insertedFrames)} frame và ripple các track.`);
  };

  const ensureEditableKeyframe = (actor: CharacterId) => {
    const editFrame = activeScene ? mapOutputFrameToSourceFrame(currentFrame, activeScene.beats) : currentFrame;
    const existing = activeRigKeyframes.find((keyframe) => keyframe.actor === actor && keyframe.frame === editFrame);
    if (existing) {
      selectOnlyRigKeyframe(existing.id);
      setRigActor(actor);
      return existing;
    }
    const pose = evaluateRigPose(activeRigKeyframes, actor, sourceFrame, characterProportions[actor]);
    const keyframe = { ...makeRigKeyframe(actor, editFrame, pose, `${actor.toUpperCase()} frame ${editFrame}`), footLocks: activeFootLocks, footLocksMode: "automatic" as const };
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
    const editFrame = mapOutputFrameToSourceFrame(currentFrame, scene.beats);
    const keys = ensureRigKeyframes(scene.rigKeyframes, scene.beats, scene.durationFrames);
    let keyframe = keys.find((item) => item.actor === actor && item.frame === editFrame);
    if (!keyframe) keyframe = { ...makeRigKeyframe(actor, editFrame, evaluateRigPose(keys, actor, editFrame, characterProportions[actor]), `${actor.toUpperCase()} frame ${editFrame}`), footLocksMode: "automatic" };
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
    const pose = evaluateRigPose(activeRigKeyframes, actor, sourceFrame, characterProportions[actor]);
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
    const bounded = Math.max(0, Math.min(sourceFrames, Math.round(frame)));
    const duplicate = activeRigKeyframes.some((keyframe) => keyframe.actor === rigActor && keyframe.id !== selectedRigKeyframe.id && keyframe.frame === bounded);
    if (duplicate) { setNotice("Nhân vật đã có keyframe ở frame này. Hãy chọn frame khác."); return; }
    updateRigKeyframe(selectedRigKeyframe.id, { frame: bounded });
    setCurrentFrame(activeScene ? mapSourceFrameToOutputFrame(bounded, activeScene.beats) : bounded);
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
      sourceFrame,
      activeRigKeyframes,
      sourceFrames,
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
    setCurrentFrame(activeScene && result.pasted[0] ? mapSourceFrameToOutputFrame(result.pasted[0].frame, activeScene.beats) : currentFrame);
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
    setCurrentFrame(activeScene ? mapSourceFrameToOutputFrame(keyframe.frame, activeScene.beats) : keyframe.frame);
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
    const outputDelta = Math.round(((event.clientX - drag.startX) / drag.laneWidth) * totalFrames);
    const primaryOutput = activeScene ? mapSourceFrameToOutputFrame(drag.primaryFrame, activeScene.beats) : drag.primaryFrame;
    const requestedSource = activeScene ? mapOutputFrameToSourceFrame(primaryOutput + outputDelta, activeScene.beats) : drag.primaryFrame + outputDelta;
    const delta = requestedSource - drag.primaryFrame;
    if (delta === drag.lastDelta) return;
    const result = retimeRigKeyframes(drag.baseKeys, drag.selectedIds, delta, sourceFrames);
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
    setCurrentFrame(Math.max(0, Math.min(totalFrames - 1, primaryOutput + outputDelta)));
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
  }, [activePanel, selectedRigKeyframeIds, activeRigKeyframes, currentFrame, totalFrames, sourceFrames, activeScene, activeSceneIndex, rigActor]);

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
    const filmFrames = exportScenes.reduce((sum, item) => sum + getSceneOutputDurationFrames(item.scene), 0);
    if (!Number.isInteger(filmFrames) || filmFrames < 1 || filmFrames > 60 * frameRate) {
      setError("Tổng thời lượng phim phải nằm trong giới hạn 1–60 giây trước khi xuất.");
      return;
    }

    setError("");
    setNotice(`Đang xuất toàn bộ phim ${format.toUpperCase()} · 1080p · ${frameRate} FPS kèm âm thanh chiến đấu. Giữ tab mở cho đến khi hoàn tất.`);
    setPlaying(false);
    setExporting(true);
    setExportProgress(0);

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = 1920;
    exportCanvas.height = 1080;
    const exportContext = exportCanvas.getContext("2d", { alpha: false });
    const renderCanvas = document.createElement("canvas");
    renderCanvas.width = 960;
    renderCanvas.height = 540;
    if (!exportContext || !renderCanvas.getContext("2d", { alpha: false })) {
      setError("Không thể khởi tạo canvas xuất video.");
      setExporting(false);
      return;
    }
    // Run the rig/VFX renderer at its native 960×540 logical resolution, then
    // upscale the finished frame once. Rendering 4× as many pixels per frame
    // was wasting main-thread time and caused the old export to miss the selected project FPS.
    exportContext.imageSmoothingEnabled = true;
    exportContext.imageSmoothingQuality = "high";

    let videoStream: MediaStream | null = null;
    let combinedStream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let audioBus: CombatAudioBus | null = null;
    let stoppedPromise: Promise<Blob> | null = null;

    try {
      await preloadDrawingRasterCels(exportScenes.flatMap((item) => item.scene.drawingCels ?? []));
      audioBus = await createCombatAudioBus(masterSfxVolume);
      const audioEvents = buildAudioCueEvents(exportScenes.map((item) => item.scene), frameRate);
      // Prepare imported audio tracks now, then start the full score only after MediaRecorder starts.
      // Scheduling an absolute frame again from inside the frame loop would add the elapsed offset twice.
      const importedAudioWarnings: string[] = [];
      const prepareImportedTrack = async (track: ImportedAudioAsset | null, loop: boolean, sceneOffsetFrames = 0): Promise<(() => void) | null> => {
        if (!track || filmFrames <= 0) return null;
        try {
          const decoded = await audioBus!.context.decodeAudioData(track.data.slice(0));
          const source = audioBus!.context.createBufferSource();
          const gain = audioBus!.context.createGain();
          source.buffer = decoded;
          source.loop = loop;
          gain.gain.value = Math.max(0, Math.min(1, track.volume));
          source.connect(gain);
          gain.connect(audioBus!.masterGain);
          const offsetSeconds = Math.max(0, Math.min(filmFrames / frameRate, (track.startFrame + sceneOffsetFrames) / frameRate));
          const remaining = Math.max(0, filmFrames / frameRate - offsetSeconds);
          if (remaining <= 0) return null;
          return () => {
            const startAt = audioBus!.context.currentTime + 0.05 + offsetSeconds;
            source.start(startAt, 0);
            source.stop(startAt + remaining);
          };
        } catch {
          // A malformed/unsupported imported clip must not cancel the entire film export.
          importedAudioWarnings.push(track.name);
          return null;
        }
      };
      const startMusicTrack = await prepareImportedTrack(musicTrack, true);
      const startDialogueTrack = await prepareImportedTrack(dialogueTrack, false);
      const timedScenes = exportScenes.map(({ scene }) => ({ id: scene.id, durationFrames: getSceneOutputDurationFrames(scene) }));
      const sceneOffsets = new Map<string, number>(timedScenes.map((scene): [string, number] => [scene.id, getSceneFrameOffset(timedScenes, scene.id) ?? -1]));
      const startFoleyTracks = (await Promise.all(foleyTracks.map((track) => {
        if (!track.sceneId) return Promise.resolve(null);
        const sceneOffset = sceneOffsets.get(track.sceneId);
        const owner = exportScenes.find((item) => item.scene.id === track.sceneId)?.scene;
        if (sceneOffset === undefined || sceneOffset < 0 || !owner) return Promise.resolve(null);
        const outputLocalFrame = mapSourceFrameToOutputFrame(track.startFrame, owner.beats);
        return prepareImportedTrack({ ...track, startFrame: outputLocalFrame }, false, sceneOffset);
      }))).filter((start): start is () => void => Boolean(start));

      // Keep the browser's capture clock fixed to the selected project FPS. Manual frame-request
      // timestamps follow render-loop completion time; if the main thread stalls,
      // that can stretch video timestamps while audio remains on the same project-FPS clock.
      // Automatic capture may repeat/drop visual frames under load, but preserves
      // a stable media timeline so soundtrack and SFX do not drift against video.
      videoStream = exportCanvas.captureStream(frameRate);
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
      scheduleCombatAudio(audioBus, audioEvents, frameRate, 0.05);
      startMusicTrack?.();
      startDialogueTrack?.();
      startFoleyTracks.forEach((start) => start());
      const frameDurationMs = 1000 / frameRate;
      const exportClockStart = performance.now();
      let absoluteFrame = 0;
      let sceneIndex = 0;
      let sceneStartFrame = 0;
      let skippedFrames = 0;
      while (absoluteFrame < filmFrames) {
        if (document.hidden) throw new Error("Giữ STICKFORGE ở tab đang hiển thị trong lúc xuất video để tránh sai tốc độ frame.");
        // Drive the rendered pose from the same wall clock used by the project-FPS
        // capture/audio timelines. When rendering falls behind, advance to the
        // current film frame instead of stretching the recording into slow motion.
        const dueFrame = getDueExportFrame(performance.now() - exportClockStart, frameDurationMs, filmFrames);
        if (dueFrame > absoluteFrame) {
          skippedFrames += dueFrame - absoluteFrame;
          absoluteFrame = dueFrame;
        }
        while (sceneIndex < exportScenes.length - 1
          && absoluteFrame >= sceneStartFrame + getSceneOutputDurationFrames(exportScenes[sceneIndex].scene)) {
          sceneStartFrame += getSceneOutputDurationFrames(exportScenes[sceneIndex].scene);
          sceneIndex += 1;
        }
        const currentExport = exportScenes[sceneIndex];
        if (!currentExport) throw new Error("Không thể xác định cảnh tại frame xuất hiện tại.");
        const localFrame = absoluteFrame - sceneStartFrame;
        renderAnimationFrameToCanvas(renderCanvas, localFrame, getSceneOutputDurationFrames(currentExport.scene), sceneIndex, currentExport.scene.beats, currentExport.keyframes, characterProportions, currentExport.scene.cameraKeyframes, currentExport.scene.environment, currentExport.scene.environmentProps, currentExport.scene.drawingCels, characterLooks, currentExport.scene.characterStyleKeyframes, currentExport.scene.environmentJoints);
        exportContext.clearRect(0, 0, exportCanvas.width, exportCanvas.height);
        exportContext.drawImage(renderCanvas, 0, 0, exportCanvas.width, exportCanvas.height);
        absoluteFrame += 1;
        if (absoluteFrame % 24 === 0 || absoluteFrame === filmFrames) {
          setExportProgress(Math.round((absoluteFrame / filmFrames) * 100));
        }
        const nextFrameDeadline = exportClockStart + absoluteFrame * frameDurationMs;
        // Let the browser compositor observe the freshly drawn canvas before
        // the next frame. Then wait only for the remainder of this project-FPS slot.
        // If rendering is already late, do not add another full frame of delay.
        await waitForAnimationPaint();
        const waitMs = nextFrameDeadline - performance.now();
        if (waitMs > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));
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
      const frameWarning = skippedFrames > 0
        ? ` CẢNH BÁO: recorder đã bỏ ${skippedFrames}/${filmFrames} frame timeline do render trễ; file không đảm bảo giữ đủ frame ở ${frameRate} FPS. Dùng PNG sequence + WAV để có master đủ frame.`
        : " Recorder không báo bỏ frame, nhưng browser capture vẫn là real-time và chưa được giải mã hậu kiểm như CFR master.";
      const audioWarning = importedAudioWarnings.length > 0
        ? ` Bỏ qua ${importedAudioWarnings.length} audio track không giải mã được: ${importedAudioWarnings.slice(0, 3).join(", ")}${importedAudioWarnings.length > 3 ? ", …" : ""}.`
        : "";
      setNotice(`Đã xuất ${format.toUpperCase()} · 1920×1080 · lịch timeline ${filmFrames} frame / ${(filmFrames / frameRate).toFixed(2)} giây. ${frameWarning}${audioWarning}`);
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

  const exportFrameSequence = async () => {
    if (!storyboard.scenes.length) return;
    const exportScenes = storyboard.scenes.map((scene) => ({
      scene,
      keyframes: ensureRigKeyframes(scene.rigKeyframes, scene.beats, scene.durationFrames)
    }));
    const filmFrames = exportScenes.reduce((sum, item) => sum + getSceneOutputDurationFrames(item.scene), 0);
    if (!Number.isInteger(filmFrames) || filmFrames < 1 || filmFrames > 60 * frameRate) {
      setError("Tổng thời lượng phim phải nằm trong giới hạn 1–60 giây trước khi xuất.");
      return;
    }

    setError("");
    setNotice(`Đang chuẩn bị audio mix và chuỗi frame lossless 1920×1080 ở ${frameRate} FPS…`);
    setPlaying(false);
    setExporting(true);
    setExportProgress(0);
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = 1920;
    exportCanvas.height = 1080;
    const exportContext = exportCanvas.getContext("2d", { alpha: false });
    const renderCanvas = document.createElement("canvas");
    renderCanvas.width = 960;
    renderCanvas.height = 540;
    const renderContext = renderCanvas.getContext("2d", { alpha: false });
    if (!exportContext || !renderContext) {
      setError("Không thể khởi tạo canvas cho chuỗi frame.");
      setExporting(false);
      return;
    }
    exportContext.imageSmoothingEnabled = true;
    exportContext.imageSmoothingQuality = "high";

    const archiveEntries: Array<{ name: string; blob: Blob }> = [];
    let frameSequenceBytes = 0;
    try {
      await preloadDrawingRasterCels(exportScenes.flatMap((item) => item.scene.drawingCels ?? []));
      const timedScenes = exportScenes.map(({ scene }) => ({ id: scene.id, durationFrames: getSceneOutputDurationFrames(scene) }));
      const audioTracks = [
        ...(musicTrack ? [{ ...musicTrack, kind: "music" as const }] : []),
        ...(dialogueTrack ? [{ ...dialogueTrack, kind: "dialogue" as const }] : []),
        ...foleyTracks.map((track) => {
          const owner = exportScenes.find((item) => item.scene.id === track.sceneId)?.scene;
          return { ...track, startFrame: owner ? mapSourceFrameToOutputFrame(track.startFrame, owner.beats) : track.startFrame, kind: "foley" as const };
        })
      ];
      setNotice("Đang render audio WAV theo đúng frame timeline…");
      const audioMix = await renderOfflineAudioMix({
        scenes: timedScenes,
        tracks: audioTracks,
        events: buildAudioCueEvents(exportScenes.map((item) => item.scene), frameRate),
        masterSfxVolume,
        fps: frameRate,
        sampleRate: 48000,
        tailSeconds: 0.55
      });
      const wavBlob = encodeAudioBufferToWav(audioMix.buffer);
      archiveEntries.push({ name: "audio.wav", blob: wavBlob });

      let sceneIndex = 0;
      let sceneStartFrame = 0;
      setNotice(`Đang render ${filmFrames} frame theo thứ tự xác định…`);
      for (let absoluteFrame = 0; absoluteFrame < filmFrames; absoluteFrame += 1) {
        if (document.hidden) throw new Error("Giữ STICKFORGE ở tab đang hiển thị trong lúc xuất frame sequence để tránh trình duyệt tạm dừng render.");
        while (sceneIndex < exportScenes.length - 1
          && absoluteFrame >= sceneStartFrame + getSceneOutputDurationFrames(exportScenes[sceneIndex].scene)) {
          sceneStartFrame += getSceneOutputDurationFrames(exportScenes[sceneIndex].scene);
          sceneIndex += 1;
        }
        const currentExport = exportScenes[sceneIndex];
        if (!currentExport) throw new Error(`Không thể xác định scene tại frame ${absoluteFrame}.`);
        const localFrame = absoluteFrame - sceneStartFrame;
        renderAnimationFrameToCanvas(renderCanvas, localFrame, getSceneOutputDurationFrames(currentExport.scene), sceneIndex, currentExport.scene.beats, currentExport.keyframes, characterProportions, currentExport.scene.cameraKeyframes, currentExport.scene.environment, currentExport.scene.environmentProps, currentExport.scene.drawingCels, characterLooks, currentExport.scene.characterStyleKeyframes, currentExport.scene.environmentJoints);
        exportContext.clearRect(0, 0, exportCanvas.width, exportCanvas.height);
        exportContext.drawImage(renderCanvas, 0, 0, exportCanvas.width, exportCanvas.height);
        const frameBlob = await new Promise<Blob>((resolve, reject) => {
          exportCanvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error(`Không thể mã hóa PNG tại frame ${absoluteFrame + 1}.`)), "image/png");
        });
        frameSequenceBytes += frameBlob.size;
        if (frameSequenceBytes > MAX_FRAME_SEQUENCE_BYTES) {
          throw new Error("Frame sequence vượt giới hạn an toàn 512 MiB trong bộ nhớ trình duyệt. Hãy xuất từng phần ngắn hơn hoặc giảm độ phức tạp hình ảnh rồi ghép các phần ở video editor.");
        }
        archiveEntries.push({ name: `frames/frame_${String(absoluteFrame + 1).padStart(6, "0")}.png`, blob: frameBlob });
        if ((absoluteFrame + 1) % 12 === 0 || absoluteFrame + 1 === filmFrames) {
          setExportProgress(Math.round(((absoluteFrame + 1) / filmFrames) * 85));
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      }

      const sceneManifest = exportScenes.map(({ scene }, index) => {
        const startFrame = exportScenes.slice(0, index).reduce((sum, item) => sum + getSceneOutputDurationFrames(item.scene), 0);
        const durationFrames = getSceneOutputDurationFrames(scene);
        return { id: scene.id, title: scene.title, startFrame, endFrameExclusive: startFrame + durationFrames, durationFrames };
      });
      const manifest = {
        format: "stickforge-frame-sequence",
        formatVersion: 1,
        projectName,
        width: 1920,
        height: 1080,
        fps: frameRate,
        frameCount: filmFrames,
        durationSeconds: filmFrames / frameRate,
        framePattern: "frames/frame_000001.png",
        audioFile: "audio.wav",
        audioSampleRate: audioMix.buffer.sampleRate,
        audioChannels: audioMix.buffer.numberOfChannels,
        audioDurationSeconds: audioMix.durationSeconds,
        audioWarnings: audioMix.warnings,
        frameSequenceBytes,
        scenes: sceneManifest
      };
      archiveEntries.push({ name: "manifest.json", blob: new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }) });
      archiveEntries.push({ name: "README.txt", blob: new Blob([
        "STICKFORGE AI — deterministic frame sequence export\n\n",
        `Frames: ${filmFrames}\nFPS: ${frameRate}\nResolution: 1920x1080\nDuration: ${(filmFrames / frameRate).toFixed(3)} seconds\nPNG frame data: ${frameSequenceBytes} bytes\n\n`,
        `Import frames/frame_000001.png as an image sequence at ${frameRate} FPS in your video editor.\n`,
        "Place audio.wav at timeline frame 0. The manifest.json file contains scene offsets and export settings.\n"
      ], { type: "text/plain;charset=utf-8" }) });

      setNotice("Đang đóng gói frame sequence, WAV và manifest…");
      setExportProgress(92);
      const archive = await createStoredZip(archiveEntries);
      const url = URL.createObjectURL(archive);
      const anchor = document.createElement("a");
      anchor.href = url;
      const slug = (projectName || "stickforge-film").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "stickforge-film";
      anchor.download = `${slug}-${frameRate}fps-frame-sequence.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setExportProgress(100);
      const audioWarning = audioMix.warnings.length
        ? ` Audio bỏ qua ${audioMix.warnings.length} track không giải mã được: ${audioMix.warnings.slice(0, 3).join(", ")}.`
        : " Audio WAV đã mix thành công.";
      setNotice(`Đã xuất ${filmFrames} PNG frame 1920×1080 theo thứ tự chính xác ở ${frameRate} FPS (${(filmFrames / frameRate).toFixed(2)} giây), kèm WAV 48 kHz.${audioWarning}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể xuất frame sequence.");
      setNotice("");
    } finally {
      exportCanvas.width = 0;
      exportCanvas.height = 0;
      renderCanvas.width = 0;
      renderCanvas.height = 0;
      archiveEntries.length = 0;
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
      characterProportions,
      characterLooks,
      audioTracks: audioTracksForPortableProject(musicTrack, dialogueTrack, foleyTracks)
    };
    const serialized = serializeProjectFile(snapshot, APP_VERSION);
    if (!serialized) {
      setError("Không thể xuất project: dữ liệu không hợp lệ hoặc vượt giới hạn 112 MiB.");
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
      if (file.size > MAX_PROJECT_FILE_BYTES) throw new Error("Project file vượt giới hạn import 112 MiB.");
      const result = parseProjectFile(await file.text());
      if (!result.ok) throw new Error(result.error);
      const imported = result.project;
      const importedAudio = imported.audioTracks;
      // Resolve portable audio before replacing the active project. A failed
      // IndexedDB read must never leave the editor half-switched to another file.
      const [music, dialogue, foley] = importedAudio ? await Promise.all([
        importedAudio.music ? restoreAudioAsset(importedAudio.music) : Promise.resolve(null),
        importedAudio.dialogue ? restoreAudioAsset(importedAudio.dialogue) : Promise.resolve(null),
        Promise.all(importedAudio.foley.map(restoreAudioAsset))
      ]) : [null, null, [] as Array<ImportedAudioAsset | null>];
      const restoredFoley = foley.filter((track): track is ImportedAudioAsset => Boolean(track));
      const missingAudio = Boolean(importedAudio && (
        (importedAudio.music !== undefined && !music)
        || (importedAudio.dialogue !== undefined && !dialogue)
        || importedAudio.foley.length !== restoredFoley.length
      ));
      const audioPersistenceFailed = [music, dialogue, ...restoredFoley].some((track) => track && !track.storagePersisted);
      const audioNeedsRecovery = missingAudio || audioPersistenceFailed;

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
      setCharacterLooks(imported.characterLooks);
      setMusicTrack(music);
      setDialogueTrack(dialogue);
      setFoleyTracks(restoredFoley);
      setAudioHydrated(true);
      setActiveSceneIndex(0);
      setSelectedBeatId(imported.storyboard.scenes[0]?.beats[0]?.id ?? null);
      setCurrentFrame(0);
      setPlaying(false);
      selectOnlyRigKeyframe(null);
      setStorageWriteBlocked(audioNeedsRecovery);
      setNotice(audioNeedsRecovery
        ? (missingAudio
          ? "Project đã được import nhưng một số audio asset còn thiếu. Autosave tạm dừng để bảo toàn dữ liệu; hãy import lại audio hoặc mở bản backup có nhúng audio."
          : "Audio vẫn khả dụng trong phiên hiện tại nhưng IndexedDB không lưu được. Autosave tạm dừng để tránh mất audio khi tải lại; hãy export bản .stickforge portable.")
        : result.legacy
          ? "Đã import legacy project v0.x và chuyển đổi sang dữ liệu tương thích v2.7.0."
          : "Đã import project STICKFORGE thành công, bao gồm audio assets nếu có trong file.");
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
    setMusicTrack(null);
    setDialogueTrack(null);
    setFoleyTracks([]);
    setAudioHydrated(true);
    setStorageWriteBlocked(false);
    setStoryboardTracked(DEFAULT_STORYBOARD);
    setCharacterProportions({ vector: { ...DEFAULT_CHARACTER_PROPORTIONS.vector }, raze: { ...DEFAULT_CHARACTER_PROPORTIONS.raze } });
    setCharacterLooks({ vector: { ...DEFAULT_CHARACTER_LOOKS.vector }, raze: { ...DEFAULT_CHARACTER_LOOKS.raze } });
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
        <button className={`nav-item ${activePanel === "director" ? "selected" : ""}`} onClick={() => setActivePanel("director")}><WandSparkles size={17} /> AI director</button>
        <button className={`nav-item ${activePanel === "rig" ? "selected" : ""}`} onClick={() => setActivePanel("rig")}><KeyRound size={17} /> Rig & keyframes</button>
        <button className={`nav-item ${activePanel === "combat" ? "selected" : ""}`} onClick={() => setActivePanel("combat")}><Crosshair size={17} /> Combat & shots</button>
        <button className={`nav-item ${activePanel === "animatic" ? "selected" : ""}`} onClick={() => setActivePanel("animatic")}><Film size={17} /> Animatic & shot review</button>
        <button className={`nav-item ${activePanel === "characters" ? "selected" : ""}`} onClick={() => setActivePanel("characters")}><Library size={17} /> Characters <span className="nav-count">02</span></button>
        <button className={`nav-item ${activePanel === "assets" ? "selected" : ""}`} onClick={() => setActivePanel("assets")}><Layers3 size={17} /> Assets & effects</button>
        <button className={`nav-item ${activePanel === "audio" ? "selected" : ""}`} onClick={() => setActivePanel("audio")}><AudioLines size={17} /> Audio</button>
        <button className={`nav-item ${activePanel === "settings" ? "selected" : ""}`} onClick={() => setActivePanel("settings")}><Settings2 size={17} /> Settings</button>

        <div className="sidebar-divider" />
        <div className="workspace-label">PROJECT</div>
        <div className="project-card">
          <div className="project-icon"><Film size={16} /></div>
          <div className="project-meta"><strong>{projectName}</strong><span>Local project · Draft</span></div>
          <MoreHorizontal size={17} className="muted-icon" />
        </div>
        <button className="nav-item" onClick={loadDemo}><RefreshCw size={16} /> Reset demo project</button>

        <div className="sidebar-spacer" />
        <div className={`connection-card ${groqConfigured ? "connected" : "disconnected"}`}>
          <div className="connection-top"><span className="connection-led" /><strong>{groqConfigured ? "Groq connected" : "API key required"}</strong></div>
          <p>{groqApiKey ? "Using the key saved in this browser." : "Add your personal Groq key in Settings."}</p>
          <button className="connection-settings" onClick={() => setActivePanel("settings")}>Configure API <ChevronRight size={13} /></button>
        </div>
        <div className="sidebar-footer"><span>STICKFORGE v{APP_VERSION}</span><span>PERSONAL STUDIO</span></div>
      </aside>

      <main className="main-workspace">
        <header className="topbar">
          <div className="breadcrumb"><span>Projects</span><ChevronRight size={14} /><strong>{projectName}</strong><span className="draft-pill">DRAFT</span></div>
          <div className="topbar-actions">
            <span className="save-state"><HardDrive size={14} /> Saved locally · {savedAt}</span>
            <input ref={projectFileInputRef} className="sr-only" type="file" accept=".stickforge,.json,application/json" onChange={importProjectFile} />
            <button className="project-file-button" title="Import project (.stickforge / legacy JSON)" onClick={() => projectFileInputRef.current?.click()}><FileUp size={15} /><span>Open</span></button>
            <button className="project-file-button" title="Export portable project file" onClick={exportProjectFile}><FileDown size={15} /><span>Save project</span></button>
            <button className="export-button" onClick={() => void exportVideo("webm")} disabled={exporting}><Download size={15} /> {exporting ? `Exporting ${exportProgress}%…` : "Quick WebM · real-time capture"}</button><button className="project-file-button" onClick={() => void exportVideo("mp4")} disabled={exporting} title="Real-time capture; may drop or repeat frames. Use PNG sequence + WAV for an exact frame master.">MP4 · realtime</button>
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
                <div className="preview-tools"><button className="small-icon-button" title="Undo (Ctrl+Z)" onClick={undo} disabled={historyCounts.undo === 0}><Undo2 size={15} /></button><button className="small-icon-button" title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={historyCounts.redo === 0}><Redo2 size={15} /></button><span className="resolution-chip">960 × 540</span><span className="fps-chip">{frameRate} FPS</span><button className={`small-icon-button ${onionSkin ? "selected" : ""}`} title="Toggle onion skin" onClick={() => setOnionSkin((value) => !value)}>{onionSkin ? <Eye size={15} /> : <EyeOff size={15} />}</button><button className={`small-icon-button ${silhouetteMode ? "selected" : ""}`} title="Toggle silhouette / staging view" aria-label="Toggle silhouette view" aria-pressed={silhouetteMode} onClick={() => setSilhouetteMode((value) => !value)}><Eye size={15} /></button><button className={`small-icon-button ${smearFrames ? "selected" : ""}`} title="Toggle smear frames" onClick={() => setSmearFrames((value) => !value)}><WandSparkles size={15} /></button><button className={`small-icon-button ${showCombatZones ? "selected" : ""}`} title="Toggle hitbox / hurtbox overlay" onClick={() => setShowCombatZones((value) => !value)}><Crosshair size={15} /></button><button className="small-icon-button" title="Toggle rig collision overlay" onClick={() => setShowCollisions((value) => !value)}><MoreHorizontal size={17} /></button></div>
              </div>
              <div className="canvas-frame">
                <AnimationPreview frame={currentFrame} totalFrames={totalFrames} sceneIndex={activeSceneIndex} canvasRef={canvasRef} beats={activeScene?.beats ?? []} keyframes={activeRigKeyframes} showMotionPaths={showMotionPaths} editorActor={rigActor} directManipulation={activePanel === "rig" && directManipulation && !playing} showCollisions={showCollisions} showCombatZones={showCombatZones} silhouetteMode={silhouetteMode} selectedBeatId={selectedBeatId} onionSkin={onionSkin} smearFrames={smearFrames} characterProportions={characterProportions} cameraKeyframes={activeScene?.cameraKeyframes} environment={activeScene?.environment} environmentProps={activeScene?.environmentProps} drawingCels={activeScene?.drawingCels} characterLooks={characterLooks} characterStyleKeyframes={activeScene?.characterStyleKeyframes} environmentJoints={activeScene?.environmentJoints} footLocks={activeFootLocks} onEditStart={beginCanvasEdit} onPoseChange={updateCanvasPose} onEditEnd={endStoryboardTransaction} />
                <div className="canvas-corner-label"><span>SCENE {String(activeSceneIndex + 1).padStart(2, "0")}</span><span>{formatTime(currentFrame, frameRate)} / {formatTime(totalFrames, frameRate)}</span></div>
              </div>
              <div className="transport-bar">
                <div className="transport-left">
                  <button className="transport-button primary" onClick={() => setPlaying((value) => !value)} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
                  <button className="transport-button" onClick={() => { setCurrentFrame(0); setPlaying(false); }} aria-label="Stop"><Square size={13} fill="currentColor" /></button>
                  <span className="transport-time">{formatTime(currentFrame, frameRate)}</span>
                </div>
                <div className="transport-center">
                  <label htmlFor="playhead" className="sr-only">Timeline playhead</label>
                  <input id="playhead" className="playhead" type="range" min={0} max={Math.max(1, totalFrames - 1)} value={Math.min(currentFrame, totalFrames - 1)} onChange={(event) => { setCurrentFrame(Number(event.target.value)); setPlaying(false); }} />
                </div>
                <div className="transport-right">
                  <button className={`speed-button ${speed === "fast" ? "chosen" : ""}`} onClick={() => setSpeed("fast")}>1×</button>
                  <button className={`speed-button ${speed === "extreme" ? "chosen" : ""}`} onClick={() => setSpeed("extreme")}>1.35×</button>
                  <span className="transport-total">{formatTime(totalFrames, frameRate)}</span>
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
                    <span className="scene-tab-index">{String(index + 1).padStart(2, "0")}</span><span>{scene.title}</span><span className="scene-tab-duration">{(getSceneOutputDurationFrames(scene) / frameRate).toFixed(1)}s</span>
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
                        const outputStart = mapSourceFrameToOutputFrame(beat.startFrame, activeScene?.beats ?? []);
                        const outputEnd = mapSourceFrameToOutputFrame(beat.endFrame, activeScene?.beats ?? []);
                        const left = (outputStart / Math.max(1, totalFrames)) * 100;
                        const width = Math.max(5, ((outputEnd - outputStart) / Math.max(1, totalFrames)) * 100);
                        return <button key={`${lane}-${beat.id}`} className={`timeline-block ${lane} ${selectedBeatId === beat.id ? "selected" : ""}`} style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }} title={beat.action} onClick={() => { setSelectedBeatId(beat.id); setCurrentFrame(mapSourceFrameToOutputFrame(beat.startFrame, activeScene?.beats ?? [])); setPlaying(false); }}>{lane === "vfx" ? <Sparkles size={10} /> : shortAction(beat.action)}</button>;
                      })}
                    </div>
                  ))}
                  <div className="timeline-ruler"><span>00:00</span><span>{formatTime(Math.floor(totalFrames / 2), frameRate)}</span><span>{formatTime(totalFrames, frameRate)}</span></div>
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
                          style={{ left: `${(mapSourceFrameToOutputFrame(keyframe.frame, activeScene?.beats ?? []) / Math.max(1, totalFrames)) * 100}%` }}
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
              <div className="timeline-footer"><span><Clock3 size={13} /> {frameRate} FPS · drag keys to retime · Shift-click multi-select</span><button onClick={() => setShowDopeSheet((value) => !value)}>{showDopeSheet ? "Hide Dope Sheet" : "Open Dope Sheet"}</button><button onClick={addBeat}><Plus size={13} /> Add beat</button></div>
              {showDopeSheet && activeScene ? <DopeSheet
                frameRate={frameRate}
                scene={activeScene}
                keyframes={activeRigKeyframes}
                currentFrame={currentFrame}
                selectedRigKeyframeIds={selectedRigKeyframeIds}
                activeActor={rigActor}
                onFrameChange={(frame) => { setCurrentFrame(Math.max(0, Math.min(totalFrames - 1, frame))); setPlaying(false); }}
                onSelectRigKeyframe={selectRigKeyframe}
                onSelectBeat={(beat, outputFrame) => { setSelectedBeatId(beat.id); setCurrentFrame(outputFrame); setPlaying(false); }}
                onAddKeyframe={addRigKeyframe}
                onNudgeRigKeys={nudgeSelectedRigKeys}
                onDuplicateRigKeys={duplicateSelectedRigKeys}
                onDeleteRigKeys={deleteSelectedRigKeys}
                onRippleInsert={rippleInsertAtPlayhead}
                onRippleDelete={rippleDeleteAtPlayhead}
              /> : null}
            </div>

            <div className="bottom-strip">
              <div className="character-mini-card"><div className="mini-avatar vector-avatar">V</div><div><strong>VECTOR</strong><span>Speed / Precision</span></div><span className="character-status">ACTIVE</span></div>
              <div className="vs-divider">VS</div>
              <div className="character-mini-card"><div className="mini-avatar raze-avatar">R</div><div><strong>RAZE</strong><span>Power / Destruction</span></div><span className="character-status">ACTIVE</span></div>
              <div className="bottom-note"><Zap size={14} /> FAST COMBAT MODE</div>
            </div>
          </section>

          <aside className="right-column">
            {activePanel === "animatic" && (
              <div className="director-panel animatic-workspace">
                <div className="panel-title-row"><div><div className="eyebrow">FILM PRE-PRODUCTION</div><h2>Animatic & shot review</h2></div><div className="ai-orb"><Film size={17} /></div></div>
                <p className="panel-description">Duyệt từng shot trước khi chuyển sang final animation. Preview ở giữa màn hình luôn hiển thị scene đang chọn.</p>
                <div className="animatic-summary-grid">
                  <div><strong>{storyboard.scenes.length}</strong><span>SHOTS</span></div>
                  <div><strong>{storyboard.durationSeconds.toFixed(1)}s</strong><span>RUNTIME</span></div>
                  <div><strong>{storyboard.scenes.filter((scene) => scene.animaticStatus === "approved").length}/{storyboard.scenes.length}</strong><span>APPROVED</span></div>
                </div>
                <div className="subsection-heading"><strong>SHOT SEQUENCE</strong><span className="muted-counter">Select a shot to review</span></div>
                <div className="animatic-shot-list">
                  {storyboard.scenes.map((scene, index) => {
                    const status = scene.animaticStatus ?? "draft";
                    const statusLabel = status === "approved" ? "APPROVED" : status === "review" ? "IN REVIEW" : "DRAFT";
                    return <button type="button" key={scene.id} className={`animatic-shot-card ${activeSceneIndex === index ? "selected" : ""}`} onClick={() => selectScene(index)}>
                      <span className="animatic-shot-index">{String(index + 1).padStart(2, "0")}</span>
                      <span className="animatic-shot-copy"><strong>{scene.title}</strong><small>{(getSceneOutputDurationFrames(scene) / frameRate).toFixed(2)}s · {(scene.shotType ?? "wide").toUpperCase()} · {(scene.transition ?? "cut").toUpperCase()}</small></span>
                      <span className={`animatic-status ${status}`}>{statusLabel}</span>
                    </button>;
                  })}
                </div>
                {activeScene ? <>
                  <div className="panel-separator" />
                  <div className="subsection-heading"><strong>SHOT {String(activeSceneIndex + 1).padStart(2, "0")} · LAYOUT</strong><span className="muted-counter">{activeScene.durationFrames} frames</span></div>
                  <div className="field-row">
                    <label className="field-group"><span className="field-label">SHOT SIZE</span><select className="select-field" value={activeScene.shotType ?? "wide"} onChange={(event) => updateActiveSceneMetadata({ shotType: event.target.value as NonNullable<AnimationScene["shotType"]> })}><option value="establishing">Establishing</option><option value="wide">Wide</option><option value="medium">Medium</option><option value="close-up">Close-up</option><option value="insert">Insert</option><option value="reaction">Reaction</option></select></label>
                    <label className="field-group"><span className="field-label">TRANSITION OUT</span><select className="select-field" value={activeScene.transition ?? "cut"} onChange={(event) => updateActiveSceneMetadata({ transition: event.target.value as NonNullable<AnimationScene["transition"]> })}><option value="cut">Cut</option><option value="dissolve">Dissolve</option><option value="whip-pan">Whip pan</option><option value="match-cut">Match cut</option><option value="fade">Fade</option></select></label>
                  </div>
                  <div className="field-group"><span className="field-label">SHOT PURPOSE / DIRECTOR NOTES</span><textarea key={`${activeScene.id}-${activeScene.shotNotes ?? ""}`} className="text-field animatic-notes" defaultValue={activeScene.shotNotes ?? ""} maxLength={1200} rows={3} placeholder="What must the audience understand or feel in this shot?" onBlur={(event) => { const value = event.currentTarget.value.slice(0, 1200); if (value !== (activeScene.shotNotes ?? "")) updateActiveSceneMetadata({ shotNotes: value }); }} /></div>
                  <div className="panel-separator" />
                  <div className="subsection-heading"><strong>ANIMATIC APPROVAL GATES</strong><span className="muted-counter">{Object.values(activeScene.animaticChecks ?? { composition: false, screenDirection: false, timing: false, tempSound: false }).filter(Boolean).length}/4 complete</span></div>
                  <div className="animatic-check-list">
                    {([
                      ["composition", "Composition and silhouette read clearly"],
                      ["screenDirection", "Screen direction / action axis is consistent"],
                      ["timing", "Shot length and action rhythm are approved"],
                      ["tempSound", "Temporary music / dialogue / sound cues are planned"]
                    ] as const).map(([key, label]) => <label className="animatic-check" key={key}><input type="checkbox" checked={activeScene.animaticChecks?.[key] ?? false} onChange={(event) => updateActiveSceneMetadata({ animaticChecks: { composition: false, screenDirection: false, timing: false, tempSound: false, ...activeScene.animaticChecks, [key]: event.target.checked } })} /><span>{label}</span></label>)}
                  </div>
                  <div className="animatic-approval-actions">
                    <button className="rig-action" onClick={() => updateActiveSceneMetadata({ animaticStatus: "draft" })} disabled={(activeScene.animaticStatus ?? "draft") === "draft"}>Return to draft</button>
                    <button className="rig-action" onClick={() => updateActiveSceneMetadata({ animaticStatus: "review" })} disabled={(activeScene.animaticStatus ?? "draft") === "review"}>Send to review</button>
                    <button className="rig-action primary" onClick={() => updateActiveSceneMetadata({ animaticStatus: "approved" })} disabled={Object.values(activeScene.animaticChecks ?? { composition: false, screenDirection: false, timing: false, tempSound: false }).some((checked) => !checked)}>Approve shot</button>
                  </div>
                  <p className="settings-help">A shot can only be approved after all four gates are checked. Changing its layout or notes does not silently mark it as approved.</p>
                </> : <p className="empty-hint">Add a scene to start building the shot sequence.</p>}
              </div>
            )}

            {activePanel === "settings" && (
              <div className="director-panel settings-panel">
                <div className="panel-title-row"><div><div className="eyebrow">PERSONAL WORKSPACE</div><h2>Settings</h2></div><div className="ai-orb"><Settings2 size={17} /></div></div>
                <p className="panel-description">Configure the AI connection for this browser. No account, shared access code or separate login is required.</p>
                <section className="settings-card">
                  <div className="settings-card-heading"><span className="settings-provider-mark">G</span><div><strong>Groq API</strong><small>{groqConfigured ? "Key available" : "Not connected"}</small></div><span className={`settings-status ${groqConfigured ? "ready" : "missing"}`}>{groqConfigured ? "READY" : "SETUP"}</span></div>
                  <label className="field-label" htmlFor="groq-api-key">PERSONAL API KEY</label>
                  <div className="api-key-input-row">
                    <input id="groq-api-key" className="text-field" type={apiKeyVisible ? "text" : "password"} autoComplete="off" spellCheck={false} maxLength={512} value={groqApiKeyDraft} onChange={(event) => { setGroqApiKeyDraft(event.target.value); setApiKeyStatus(""); }} placeholder="gsk_…" />
                    <button className="small-icon-button" type="button" title={apiKeyVisible ? "Hide API key" : "Show API key"} onClick={() => setApiKeyVisible((value) => !value)}>{apiKeyVisible ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                  </div>
                  <div className="settings-actions">
                    <button className="rig-action" type="button" onClick={() => void verifyGroqApiKey()} disabled={apiKeyBusy || !groqApiKeyDraft.trim()}>{apiKeyBusy ? <RefreshCw size={13} className="spin" /> : <Activity size={13} />}{apiKeyBusy ? "Checking…" : "Verify key"}</button>
                    <button className="rig-action primary" type="button" onClick={saveGroqApiKey} disabled={apiKeyBusy}>{groqApiKeyDraft.trim() ? "Save key" : "Remove key"}</button>
                  </div>
                  {apiKeyStatus && <div className={`api-key-status ${/thành công|đã được lưu|đã xóa/i.test(apiKeyStatus) ? "success" : ""}`}>{apiKeyStatus}</div>}
                  <p className="settings-help">Create a key at <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">Groq Console <ChevronRight size={12} /></a>.</p>
                </section>
                <div className="settings-security-note"><ShieldCheck size={16} /><div><strong>Local browser storage</strong><p>The key is saved in this browser's localStorage and sent to your own STICKFORGE server in an HTTPS request header. It is not included in project autosaves or exported .stickforge files. Anyone with access to this browser profile can inspect it; do not use a shared computer.</p></div></div>
                <section className="settings-card">
                  <div className="subsection-heading"><strong>OPTIONAL MEDIA PROVIDERS</strong><span className="muted-counter">ONLY WHEN NEEDED</span></div>
                  <p className="settings-help">These keys are stored in this browser separately from your animation projects. They are sent only to the matching STICKFORGE API route.</p>
                  <label className="field-label" htmlFor="openrouter-key">OPENROUTER · IMAGE / VISION</label>
                  <input id="openrouter-key" className="text-field api-key-provider-input" type="password" autoComplete="off" spellCheck={false} maxLength={1024} value={mediaApiKeyDrafts.openRouter} onChange={(event) => setMediaApiKeyDrafts((current) => ({ ...current, openRouter: event.target.value }))} placeholder="sk-or-v1-…" />
                  <label className="field-label" htmlFor="runway-key">RUNWAY · VIDEO GENERATION</label>
                  <input id="runway-key" className="text-field api-key-provider-input" type="password" autoComplete="off" spellCheck={false} maxLength={1024} value={mediaApiKeyDrafts.runway} onChange={(event) => setMediaApiKeyDrafts((current) => ({ ...current, runway: event.target.value }))} placeholder="Runway API secret" />
                  <label className="field-label" htmlFor="elevenlabs-key">ELEVENLABS · FOLEY</label>
                  <input id="elevenlabs-key" className="text-field api-key-provider-input" type="password" autoComplete="off" spellCheck={false} maxLength={1024} value={mediaApiKeyDrafts.elevenLabs} onChange={(event) => setMediaApiKeyDrafts((current) => ({ ...current, elevenLabs: event.target.value }))} placeholder="ElevenLabs API key" />
                  <div className="settings-actions"><button className="rig-action primary" type="button" onClick={saveMediaApiKeys}>Save media keys</button><button className="rig-action" type="button" onClick={() => { try { window.localStorage.removeItem(MEDIA_KEYS_STORAGE); setMediaApiKeyDrafts(EMPTY_MEDIA_API_KEYS); setMediaApiKeys(EMPTY_MEDIA_API_KEYS); setMediaKeyStatus("Đã xóa media API keys đã lưu."); } catch { setMediaKeyStatus("Không thể xóa media keys khỏi localStorage của trình duyệt."); } }}>Remove all media keys</button></div>
                  {mediaKeyStatus && <div className={`api-key-status ${mediaKeyStatus.includes("đã được lưu") || mediaKeyStatus.includes("Đã xóa") ? "success" : ""}`}>{mediaKeyStatus}</div>}
                  <p className="settings-help"><a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">OpenRouter keys</a> · <a href="https://dev.runwayml.com/" target="_blank" rel="noreferrer">Runway API</a> · <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">ElevenLabs keys</a></p>
                </section>
                <button className="rig-action" type="button" onClick={() => setActivePanel("director")}>Back to AI Director</button>
              </div>
            )}

            {activePanel === "director" && (
              <div className="director-panel">
                <div className="panel-title-row"><div><div className="eyebrow">GROQ POWERED</div><h2>AI director</h2></div><div className="ai-orb"><Sparkles size={17} /></div></div>
                <p className="panel-description">Turn your idea into a structured fight sequence, ready for the animation engine.</p>
                <label className="field-label" htmlFor="project-name">PROJECT NAME</label>
                <input id="project-name" className="text-field" value={projectName} onChange={(event) => updateProjectNameTracked(event.target.value)} />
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
                  <div className="field-group"><label className="field-label" htmlFor="frame-rate-select">PROJECT FPS</label><div className="select-wrap"><select id="frame-rate-select" className="select-field" value={frameRate} onChange={(event) => changeProjectFrameRate(Number(event.target.value) as FrameRate)}><option value={27}>27 FPS · Cinematic</option><option value={30}>30 FPS · Smooth (recommended)</option>{frameRate === 24 ? <option value={24}>24 FPS · Legacy project</option> : null}</select><ChevronDown size={14} /></div></div>
                  <div className="field-group"><label className="field-label" htmlFor="intensity-select">COMBAT SPEED</label><div className="select-wrap"><select id="intensity-select" className="select-field" value={intensity} onChange={(event) => setIntensity(event.target.value as "high" | "extreme")}><option value="high">Fast</option><option value="extreme">Very fast</option></select><ChevronDown size={14} /></div></div></div>
                <label className="field-label" htmlFor="model-select">GROQ MODEL</label>
                <div className="select-wrap model-select-wrap"><select id="model-select" className="select-field" value={model} onChange={(event) => setModel(event.target.value)}>{MODELS.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select><ChevronDown size={14} /></div>
                <div className="model-hint"><ShieldCheck size={13} /> {MODELS.find((item) => item.value === model)?.hint}</div>
                {activeScene && <div className="camera-director-panel">
                  <div className="subsection-heading"><strong>CAMERA DIRECTOR</strong><span className="muted-counter">FRAME {currentFrame}</span></div>
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="scene-environment">SCENE ENVIRONMENT</label><select id="scene-environment" className="select-field" value={activeScene.environment ?? "training-arena"} onChange={(event) => { const environment = event.target.value as SceneEnvironment; setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index === activeSceneIndex ? { ...scene, environment } : scene) })); }}><option value="training-arena">TRAINING ARENA</option><option value="desktop-world">DESKTOP WORLD</option><option value="voxel-world">VOXEL WORLD</option><option value="neon-city">NEON CITY</option><option value="industrial">INDUSTRIAL</option><option value="abstract-space">ABSTRACT SPACE</option></select></div>
                    <div className="field-group"><label className="field-label" htmlFor="camera-shot">SHOT SIZE</label><select id="camera-shot" className="select-field" value={evaluateCamera(activeScene.cameraKeyframes, sourceFrame).shot} onChange={(event) => { const shot = event.target.value as CameraKeyframe["shot"]; setCameraAtPlayhead({ shot, zoom: SHOT_ZOOM[shot] }); }}>{CAMERA_SHOTS.map((value) => <option key={value} value={value}>{value.replaceAll("-", " ").toUpperCase()}</option>)}</select></div>
                    <div className="field-group"><label className="field-label" htmlFor="camera-angle">CAMERA ANGLE</label><select id="camera-angle" className="select-field" value={evaluateCamera(activeScene.cameraKeyframes, sourceFrame).angle} onChange={(event) => setCameraAtPlayhead({ angle: event.target.value as CameraKeyframe["angle"] })}>{CAMERA_ANGLES.map((value) => <option key={value} value={value}>{value.replaceAll("-", " ").toUpperCase()}</option>)}</select></div>
                  </div>
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="camera-move">CAMERA MOVE INTO KEY</label><select id="camera-move" className="select-field" value={evaluateCamera(activeScene.cameraKeyframes, sourceFrame).move} onChange={(event) => setCameraAtPlayhead({ move: event.target.value as CameraKeyframe["move"] })}>{CAMERA_MOVES.map((value) => <option key={value} value={value}>{value.replaceAll("-", " ").toUpperCase()}</option>)}</select></div>
                    <div className="field-group"><label className="field-label" htmlFor="camera-zoom">ZOOM</label><input id="camera-zoom" className="text-field compact" type="number" min={0.55} max={2.2} step={0.05} value={Number(evaluateCamera(activeScene.cameraKeyframes, sourceFrame).zoom.toFixed(2))} onChange={(event) => setCameraAtPlayhead({ zoom: Math.max(0.55, Math.min(2.2, Number(event.target.value) || 1)) })} /></div>
                  </div>
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="camera-x">FRAME CENTER X</label><input id="camera-x" className="text-field compact" type="number" min={-300} max={1260} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, sourceFrame).x)} onChange={(event) => setCameraAtPlayhead({ x: Math.max(-300, Math.min(1260, Number(event.target.value) || 480)) })} /></div>
                    <div className="field-group"><label className="field-label" htmlFor="camera-y">FRAME CENTER Y</label><input id="camera-y" className="text-field compact" type="number" min={-200} max={740} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, sourceFrame).y)} onChange={(event) => setCameraAtPlayhead({ y: Math.max(-200, Math.min(740, Number(event.target.value) || 270)) })} /></div>
                  </div>
                  <div className="field-row">
                    <label className="field-group"><span className="field-label">3D CAMERA YAW</span><input className="text-field compact" type="number" min={-70} max={70} step={1} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, sourceFrame).yaw)} onChange={(event) => setCameraAtPlayhead({ yaw: Math.max(-70, Math.min(70, Number(event.target.value) || 0)) })} /></label>
                    <label className="field-group"><span className="field-label">3D CAMERA PITCH</span><input className="text-field compact" type="number" min={-65} max={65} step={1} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, sourceFrame).pitch)} onChange={(event) => setCameraAtPlayhead({ pitch: Math.max(-65, Math.min(65, Number(event.target.value) || 0)) })} /></label>
                  </div>
                  <label className="rig-slider"><span>Lens focal length</span><input type="range" min={500} max={1800} step={25} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, sourceFrame).focalLength)} onChange={(event) => setCameraAtPlayhead({ focalLength: Number(event.target.value) })} /><output>{Math.round(evaluateCamera(activeScene.cameraKeyframes, sourceFrame).focalLength)} px</output></label>
                  <label className="rig-slider"><span>Camera roll</span><input type="range" min={-20} max={20} step={1} value={Math.round(evaluateCamera(activeScene.cameraKeyframes, sourceFrame).roll)} onChange={(event) => setCameraAtPlayhead({ roll: Number(event.target.value) })} /><output>{Math.round(evaluateCamera(activeScene.cameraKeyframes, sourceFrame).roll)}°</output></label>
                  <div className="field-row"><button className="rig-action" onClick={() => updateCameraAtPlayhead({})}>Add / update keyframe</button><button className="rig-action primary" onClick={applyAutoCinematicCamera}>Auto cinematic coverage</button><button className="rig-action" onClick={resetSceneCamera}>Reset camera</button></div>
                  <div className="panel-separator" />
                  <div className="subsection-heading"><strong>ENVIRONMENT PHYSICS JOINTS</strong><span className="muted-counter">{(activeScene.environmentJoints ?? []).length}/24</span></div>
                  {(activeScene.environmentJoints ?? []).map((joint) => <div className="field-row" key={joint.id}>
                    <div className="field-group"><label className="field-label">JOINT TYPE</label><select className="select-field" value={joint.type} onChange={(event) => { const props = activeScene.environmentProps ?? []; setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index !== activeSceneIndex ? scene : { ...scene, environmentJoints: (scene.environmentJoints ?? []).map((item) => item.id === joint.id ? reconfigureEnvironmentJoint(item, props, { type: event.target.value as EnvironmentJointType }) : item) }) })); }}><option value="distance">DISTANCE</option><option value="revolute">HINGE / REVOLUTE</option><option value="weld">WELD</option><option value="spring">SPRING</option></select></div>
                    <div className="field-group"><label className="field-label">BODY A</label><select className="select-field" value={joint.bodyA} onChange={(event) => { const props = activeScene.environmentProps ?? []; setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index !== activeSceneIndex ? scene : { ...scene, environmentJoints: (scene.environmentJoints ?? []).map((item) => item.id === joint.id ? reconfigureEnvironmentJoint(item, props, { bodyA: event.target.value }) : item) }) })); }}>{(activeScene.environmentProps ?? []).filter((prop) => prop.id !== joint.bodyB).map((prop) => <option key={prop.id} value={prop.id}>{prop.label || prop.id}</option>)}</select></div>
                    <div className="field-group"><label className="field-label">BODY B</label><select className="select-field" value={joint.bodyB} onChange={(event) => { const props = activeScene.environmentProps ?? []; setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index !== activeSceneIndex ? scene : { ...scene, environmentJoints: (scene.environmentJoints ?? []).map((item) => item.id === joint.id ? reconfigureEnvironmentJoint(item, props, { bodyB: event.target.value }) : item) }) })); }}>{(activeScene.environmentProps ?? []).filter((prop) => prop.id !== joint.bodyA).map((prop) => <option key={prop.id} value={prop.id}>{prop.label || prop.id}</option>)}</select></div>
                    <button className="small-icon-button" title="Delete physics joint" onClick={() => setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index !== activeSceneIndex ? scene : { ...scene, environmentJoints: (scene.environmentJoints ?? []).filter((item) => item.id !== joint.id) }) }))}><Trash2 size={14}/></button>
                  </div>)}
                  <button className="rig-action" disabled={(activeScene.environmentProps ?? []).length < 2 || (activeScene.environmentJoints ?? []).length >= 24} onClick={() => { const props = activeScene.environmentProps ?? []; if (props.length < 2) return; const id = globalThis.crypto?.randomUUID?.() ?? `joint-${Date.now()}`; const joint = createEnvironmentJoint(id, "distance", props[0], props[1]); setStoryboardTracked((current) => ({ ...current, scenes: current.scenes.map((scene, index) => index !== activeSceneIndex ? scene : { ...scene, environmentJoints: [...(scene.environmentJoints ?? []), joint] }) })); }}>+ Add physics joint</button>
                  <small className="skill-pack-note">Distance and spring constrain anchor spacing; hinge aligns two anchors; weld also constrains relative rotation. Physics uses deterministic 2D constraints.</small>
                  <small className="skill-pack-note">Move describes the transition into the selected keyframe. Positive roll rotates clockwise; negative roll rotates counterclockwise. Yaw/pitch use a perspective pinhole camera over the 2.5D animation stage; the characters remain 2D rigs.</small>
                </div>}
                {error && <div className="alert error-alert"><CircleHelp size={15} /><span>{error}</span></div>}
                {notice && <div className="alert success-alert"><Check size={15} /><span>{notice}</span></div>}
                <button className="generate-button" onClick={generateStoryboard} disabled={generating || !idea.trim()}>
                  {generating ? <><RefreshCw size={16} className="spin" /> Directing your fight…</> : <><Sparkles size={16} /> Generate storyboard <span>↗</span></>}
                </button>
                <div className="director-footnote"><ShieldCheck size={13} /> API key is sent only to your own STICKFORGE server over HTTPS.</div>
                <div className="ai-review-actions">
                  <button className="rig-action" onClick={() => void reviewActiveScene()} disabled={reviewBusy || generating || !activeScene}>{reviewBusy ? <RefreshCw size={13} className="spin" /> : <ShieldCheck size={13} />} {reviewBusy ? "Reviewing scene…" : "AI review · 4 passes"}</button>
                  <button className="rig-action" onClick={runEngineQualityCheck} disabled={generating || !activeScene}><Activity size={13}/> Engine QA</button>
                  <button className="rig-action primary" onClick={() => void regenerateActiveScene()} disabled={regenerateBusy || generating || !activeScene}>{regenerateBusy ? <RefreshCw size={13} className="spin" /> : <WandSparkles size={13} />} {regenerateBusy ? "Regenerating…" : "Regenerate active scene"}</button>
                </div>
                {sceneQuality ? <div className="ai-review-card engine-quality-card">
                  <div className="ai-review-score"><strong>ENGINE QA · {sceneQuality.checks.passed}/{sceneQuality.checks.total} CHECKS</strong><b>{sceneQuality.score}/100</b></div>
                  <p>Deterministic checks of beat timing, target reactions, rig poses, position continuity, VFX and SFX metadata. The craft review below checks timeline evidence against the twelve animation principles; it is not a pixel-level or human quality verdict.</p>
                  <div className="craft-review-block">
                    <div className="craft-review-heading"><strong>ANIMATION CRAFT · 12 PRINCIPLES</strong><b>{sceneQuality.animationCraft.score}/100</b></div>
                    <small>{sceneQuality.animationCraft.measurablePrinciples}/12 principles have measurable timeline signals. Solid Drawing and visual Appeal still require human review.</small>
                    <div className="craft-principle-grid">
                      {sceneQuality.animationCraft.principles.map((principle) => <div className={`craft-principle ${principle.status}`} key={principle.id}>
                        <div><strong>{principle.name}</strong><b>{principle.score === null ? (principle.status === "not-applicable" ? "N/A" : "HUMAN REVIEW") : `${principle.score}`}</b></div>
                        <p>{principle.evidence}</p>
                        <small>{principle.recommendation}</small>
                        {principle.beatIds.length ? <div className="craft-evidence-links"><small>BEATS</small>{principle.beatIds.slice(0, 4).map((beatId) => <button type="button" key={beatId} title={`Select ${beatId}`} onClick={() => { const beat = activeScene?.beats.find((item) => item.id === beatId); if (beat && activeScene) { setSelectedBeatId(beat.id); setCurrentFrame(mapSourceFrameToOutputFrame(beat.startFrame, activeScene.beats)); setPlaying(false); } }}>{beatId}</button>)}</div> : null}
                        {principle.frames.length ? <div className="craft-evidence-links"><small>FRAMES</small>{principle.frames.slice(0, 6).map((frame) => <button type="button" key={frame} title={`Jump to source frame ${frame}`} onClick={() => { setCurrentFrame(mapSourceFrameToOutputFrame(frame, activeScene?.beats ?? [])); setPlaying(false); }}>F{frame}</button>)}</div> : null}
                      </div>)}
                    </div>
                    <small className="craft-review-disclaimer">{sceneQuality.animationCraft.disclaimer}</small>
                  </div>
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
                    <div className="field-group"><label className="field-label" htmlFor="beat-environment-action">PROP ACTION</label><select id="beat-environment-action" className="select-field" value={selectedBeat.environmentAction ?? "none"} onChange={(event) => updateBeat(selectedBeat.id, { environmentAction: event.target.value as AnimationBeat["environmentAction"] })}>{["none", "break", "fracture", "build", "activate", "push", "throw", "bounce", "interact"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></div>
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
                  <div className="field-row"><div className="field-group"><label className="field-label" htmlFor="beat-start">START FRAME</label><input id="beat-start" className="text-field compact" type="number" min={0} max={sourceFrames - 1} value={selectedBeat.startFrame} onChange={(event) => updateBeat(selectedBeat.id, { startFrame: Math.max(0, Math.min(sourceFrames - 1, Number(event.target.value))) })} /></div><div className="field-group"><label className="field-label" htmlFor="beat-end">END FRAME</label><input id="beat-end" className="text-field compact" type="number" min={1} max={sourceFrames} value={selectedBeat.endFrame} onChange={(event) => updateBeat(selectedBeat.id, { endFrame: Math.max(selectedBeat.startFrame + 1, Math.min(sourceFrames, Number(event.target.value))) })} /></div></div><div className="field-row"><div className="field-group"><label className="field-label" htmlFor="beat-sound">SOUND CUE</label><select id="beat-sound" className="select-field" value={selectedBeat.sound ?? "none"} onChange={(event) => updateBeat(selectedBeat.id, { sound: event.target.value as AnimationBeat["sound"] })}>{["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></div><div className="field-group"><label className="field-label" htmlFor="beat-zones">ZONES</label><select id="beat-zones" className="select-field" value={(selectedBeat.combatZones?.enabled ?? true) ? "enabled" : "disabled"} onChange={(event) => updateBeat(selectedBeat.id, { combatZones: { enabled: event.target.value === "enabled", hitRadius: selectedBeat.combatZones?.hitRadius ?? 24, hurtRadius: selectedBeat.combatZones?.hurtRadius ?? 26 } })}><option value="enabled">ENABLED</option><option value="disabled">DISABLED</option></select></div></div>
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
                  {([{ key: "headScale", label: "Head size" }, { key: "torsoScale", label: "Torso length" }, { key: "shoulderWidth", label: "Shoulder width" }, { key: "neckScale", label: "Neck length" }, { key: "armScale", label: "Arm overall length" }, { key: "upperArmScale", label: "Upper arm" }, { key: "forearmScale", label: "Forearm" }, { key: "legScale", label: "Leg overall length" }, { key: "upperLegScale", label: "Thigh" }, { key: "lowerLegScale", label: "Lower leg" }, { key: "handScale", label: "Hand size" }, { key: "footScale", label: "Foot size" }, { key: "limbScale", label: "Limb thickness" }] as const).map(({ key, label }) => <label className="rig-slider" key={key}><span>{label}</span><input type="range" min={0.65} max={1.45} step={0.01} value={characterProportions[rigActor][key]} onChange={(event) => updateCharacterProportion(rigActor, key, Number(event.target.value))} /><output>{Math.round(characterProportions[rigActor][key] * 100)}%</output></label>)}
                </div>
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>VISUAL IDENTITY</strong><span className="muted-counter">Saved in project</span></div>
                <div className="field-row">
                  <label className="field-group"><span className="field-label">ACCENT COLOR</span><input className="text-field compact" type="color" value={characterLooks[rigActor].accentColor} onChange={(event) => updateCharacterLook(rigActor, { accentColor: event.target.value.toUpperCase() })} /></label>
                  <label className="field-group"><span className="field-label">FACE DESIGN</span><select className="select-field" value={characterLooks[rigActor].faceStyle} onChange={(event) => updateCharacterLook(rigActor, { faceStyle: event.target.value as CharacterLookSet[CharacterId]["faceStyle"] })}><option value="none">Minimal / blank</option><option value="eyes">Expressive eyes</option><option value="visor">Energy visor</option><option value="angry">Angry expression</option></select></label>
                </div>
                <label className="field-group"><span className="field-label">BODY STYLE</span><select className="select-field" value={characterLooks[rigActor].bodyStyle ?? "fluid"} onChange={(event) => updateCharacterLook(rigActor, { bodyStyle: event.target.value as CharacterLookSet[CharacterId]["bodyStyle"] })}><option value="fluid">Fluid / organic</option><option value="classic">Classic stick figure</option><option value="heavy">Heavy / muscular</option></select></label>
                <label className="field-group"><span className="field-label">HAND DESIGN</span><select className="select-field" value={characterLooks[rigActor].handStyle} onChange={(event) => updateCharacterLook(rigActor, { handStyle: event.target.value as CharacterLookSet[CharacterId]["handStyle"] })}><option value="fist">Combat fist</option><option value="open">Open hand</option><option value="blade">Blade hand</option><option value="energy">Energy palm</option></select></label>
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>ACTING KEYS</strong><span className="muted-counter">Source frame {sourceFrame} · output {currentFrame}</span></div>
                <p className="panel-description">Đặt biểu cảm và cử chỉ tay theo từng frame. Key được giữ cho đến key tiếp theo, phù hợp với nhịp chiến đấu và reaction.</p>
                <div className="field-row">
                  <label className="field-group"><span className="field-label">FACE EXPRESSION</span><select className="select-field" value={activeCharacterStyle.faceStyle} onChange={(event) => updateCharacterStyleKeyframe(rigActor, { faceStyle: event.target.value as CharacterStyleKeyframe["faceStyle"] })}><option value="none">Neutral / hidden</option><option value="eyes">Focused eyes</option><option value="visor">Energy visor</option><option value="angry">Angry</option></select></label>
                  <label className="field-group"><span className="field-label">HAND GESTURE</span><select className="select-field" value={activeCharacterStyle.handStyle} onChange={(event) => updateCharacterStyleKeyframe(rigActor, { handStyle: event.target.value as CharacterStyleKeyframe["handStyle"] })}><option value="fist">Fist</option><option value="open">Open</option><option value="blade">Blade</option><option value="energy">Energy palm</option></select></label>
                </div>
                <div className="field-row"><span className="muted-counter">{hasCharacterStyleKeyAtFrame ? "Acting key exists at this frame" : "Using held character style"}</span><button className="rig-action" onClick={() => clearCharacterStyleKeyframe(rigActor)} disabled={!hasCharacterStyleKeyAtFrame}>Clear acting key</button></div>
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>FRAME-BY-FRAME VECTOR DRAWING</strong><span className="muted-counter">Source frame {sourceFrame} · output {currentFrame}</span></div>
                <p className="panel-description">Vẽ smear, weapon trail, biểu cảm hoặc chi tiết tùy chỉnh theo từng frame. Nét vẽ được lưu cùng scene và xuất ra video.</p>
                <FrameDrawingEditor actor={rigActor} frame={sourceFrame} strokes={resolveDrawingStrokesAtFrame(activeScene?.drawingCels, rigActor, sourceFrame)} rasterDataUrl={resolveRasterDrawingDataAtFrame(activeScene?.drawingCels, rigActor, sourceFrame)} rasterLayers={resolveRasterLayersAtFrame(activeScene?.drawingCels, rigActor, sourceFrame)} accentColor={characterLooks[rigActor].accentColor} onChange={(strokes) => updateFrameDrawing(rigActor, strokes)} onRasterChange={(dataUrl) => updateFrameRasterDrawing(rigActor, dataUrl)} onRasterLayersChange={(layers) => updateFrameRasterLayers(rigActor, layers)} onEditStart={beginStoryboardTransaction} onEditEnd={endStoryboardTransaction} />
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
                frame={sourceFrame}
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
                onUpdateEasingCurve={(easingCurve) => selectedRigKeyframe && updateRigKeyframe(selectedRigKeyframe.id, { easingCurve })}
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
                <div className="subsection-heading"><strong>PHYSICAL ACTING</strong><span className="muted-counter">Contact & reaction</span></div>
                {selectedBeat ? <div className="beat-editor">
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="beat-attack-limb">ATTACK LIMB</label><select id="beat-attack-limb" className="select-field" value={selectedBeat.attackLimb ?? "right-hand"} onChange={(event) => updateBeat(selectedBeat.id, { attackLimb: event.target.value as AnimationBeat["attackLimb"] })}>{["left-hand", "right-hand", "left-foot", "right-foot", "both-hands", "weapon", "body"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></div>
                    <div className="field-group"><label className="field-label" htmlFor="beat-target-region">TARGET REGION</label><select id="beat-target-region" className="select-field" value={selectedBeat.targetRegion ?? "upper-body"} onChange={(event) => updateBeat(selectedBeat.id, { targetRegion: event.target.value as AnimationBeat["targetRegion"] })}>{["head", "upper-body", "core", "left-arm", "right-arm", "left-leg", "right-leg", "environment"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></div>
                  </div>
                  <div className="field-row">
                    <div className="field-group"><label className="field-label" htmlFor="beat-outcome">CONTACT OUTCOME</label><select id="beat-outcome" className="select-field" value={selectedBeat.contactOutcome ?? (selectedBeat.reaction === "block" ? "blocked" : selectedBeat.reaction === "dodge" ? "dodged" : "hit")} onChange={(event) => updateBeat(selectedBeat.id, { contactOutcome: event.target.value as AnimationBeat["contactOutcome"] })}>{["hit", "blocked", "glancing", "dodged", "clash", "miss"].map((value) => <option key={value} value={value}>{value.toUpperCase()}</option>)}</select></div>
                    <div className="field-group"><label className="field-label" htmlFor="beat-hitstop">HIT STOP (FRAMES)</label><input id="beat-hitstop" className="text-field compact" type="number" min={0} max={12} value={selectedBeat.hitStopFrames ?? 0} onChange={(event) => updateBeat(selectedBeat.id, { hitStopFrames: Math.max(0, Math.min(12, Math.round(Number(event.target.value) || 0))) })} /></div>
                  </div>
                  <div className="combat-phase-strip">
                    {(() => { const contact = Math.round(selectedBeat.startFrame + (selectedBeat.endFrame - selectedBeat.startFrame) * (selectedBeat.contactRatio ?? 0.68)); const labels = ["ANTICIPATION", "WIND-UP", "DRIVE", "CONTACT", "FOLLOW-THROUGH", "RECOVERY"]; const positions = [selectedBeat.startFrame, selectedBeat.startFrame + (selectedBeat.endFrame - selectedBeat.startFrame) * 0.2, contact - (selectedBeat.endFrame - selectedBeat.startFrame) * 0.08, contact, contact + (selectedBeat.endFrame - selectedBeat.startFrame) * 0.12, selectedBeat.endFrame]; return labels.map((label, index) => <button type="button" key={label} title={`${label} · F${Math.round(positions[index])}`} onClick={() => { setCurrentFrame(mapSourceFrameToOutputFrame(Math.round(positions[index]), activeScene?.beats ?? [])); setPlaying(false); }}>{label}</button>); })()}
                  </div>
                </div> : <p className="empty-hint">Select a beat to edit attack limb, target region, contact outcome and hit-stop.</p>}
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>FIGHT READABILITY REVIEW</strong><span className="muted-counter">Deterministic checks</span></div>
                <div className="choreography-review">
                  {activeScene && analyzeFightChoreography(activeScene).slice(0, 8).map((issue, index) => <button key={`${issue.beatId}-${issue.category}-${index}`} className={`choreo-issue ${issue.severity}`} onClick={() => { const beat = activeScene.beats.find((item) => item.id === issue.beatId); if (beat) { setSelectedBeatId(beat.id); setCurrentFrame(mapSourceFrameToOutputFrame(issue.frame, activeScene.beats)); } setPlaying(false); }}><b>{issue.severity.toUpperCase()} · F{issue.frame}</b><span>{issue.message}</span><small>{issue.recommendation}</small></button>)}
                  {activeScene && analyzeFightChoreography(activeScene).length === 0 ? <p className="empty-hint">No structural choreography warnings found. Human visual review is still required.</p> : null}
                </div>
                <div className="panel-separator" />
                <button className="rig-action" onClick={() => setActivePanel("director")}>Open AI Director</button>
              </div>
            )}

            {activePanel === "audio" && (
              <div className="director-panel">
                <AudioTimeline
                  frameRate={frameRate}
                  beats={activeScene?.beats ?? []}
                  durationFrames={totalFrames}
                  selectedBeatId={selectedBeatId}
                  masterVolume={masterSfxVolume}
                  onMasterVolumeChange={setMasterSfxVolumeTracked}
                  musicTrackName={musicTrack?.name ?? ""}
                  dialogueTrackName={dialogueTrack?.name ?? ""}
                  foleyTracks={foleyTracks.filter((track) => track.sceneId === activeScene?.id).map((track) => ({ id: track.id, name: track.name, volume: track.volume, startFrame: mapSourceFrameToOutputFrame(track.startFrame, activeScene?.beats ?? []) }))}
                  foleyTrackCount={foleyTracks.length}
                  unassignedFoleyTracks={foleyTracks.filter((track) => getUnassignedAudioTrackIds(storyboard.scenes, [track]).length > 0).map((track) => ({ id: track.id, name: track.name }))}
                  onRemoveFoleyTrack={removeFoleyTrack}
                  onAssignFoleyTrack={assignFoleyTrackToActiveScene}
                  onFoleyVolumeChange={updateFoleyTrackVolume}
                  musicVolume={musicTrack?.volume ?? 0.42}
                  dialogueVolume={dialogueTrack?.volume ?? 0.85}
                  onImportAudio={importAudioTrack}
                  onClearAudio={clearAudioTrack}
                  onTrackVolumeChange={updateAudioTrackVolume}
                  onFoleyStartFrameChange={updateFoleyStartFrame}
                  onSelectBeat={(beat) => { setSelectedBeatId(beat.id); setCurrentFrame(mapSourceFrameToOutputFrame(beat.startFrame, activeScene?.beats ?? [])); setPlaying(false); }}
                  onUpdateBeat={updateBeat}
                  onPreviewSound={previewSound}
                />
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>OUTPUT FORMATS</strong><span>Browser capability based</span></div>
                <button className="rig-action primary" onClick={() => void exportVideo("mp4")} disabled={exporting}>Quick MP4 · real-time capture (when supported)</button>
                <button className="rig-action" onClick={() => void exportFrameSequence()} disabled={exporting}>Export exact {frameRate} FPS · PNG sequence + WAV</button>
                <button className="rig-action" onClick={() => void exportGif()} disabled={exporting}>Export short silent GIF (max 10s)</button>
                {exporting ? <div className="export-progress"><div style={{ width: `${exportProgress}%` }} /><span>{exportProgress}%</span></div> : null}
                <p className="panel-description">Quick MP4/WebM use real-time browser capture and may drop or repeat visual frames under load; they are review copies, not guaranteed constant-frame-rate masters. PNG sequence + WAV renders every frame in order at exactly {frameRate} FPS and is the reliable master fallback. The frame archive is capped at 512 MiB to protect browser memory. GIF uses 480×270, 12 FPS, 3-3-2 palette and is limited to 10 seconds.</p>
              </div>
            )}

            {activePanel === "assets" && (
              <div className="director-panel">
                <div className="panel-title-row"><div><div className="eyebrow">PRODUCTION LIBRARY</div><h2>Assets & effects</h2></div><div className="ai-orb"><Layers3 size={17} /></div></div>
                <p className="panel-description">Generate concept images, AI video clips and Foley directly. Review actual rendered frames with a vision model. Provider keys are stored locally in this browser and sent only in request headers.</p>
                <MediaGenerationPanel
                  frameRate={frameRate}
                  mediaApiKeys={mediaApiKeys}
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
