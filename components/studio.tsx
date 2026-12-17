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
  Film,
  Flame,
  Layers3,
  Library,
  KeyRound,
  MessageSquareText,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Redo2,
  Settings2,
  ShieldCheck,
  Sparkles,
  Undo2,
  Square,
  Swords,
  WandSparkles,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SetStateAction } from "react";
import { AnimationPreview, renderAnimationFrameToCanvas } from "@/components/animation-preview";
import { RigEditor } from "@/components/rig-editor";
import { DEFAULT_STORYBOARD } from "@/lib/default-storyboard";
import type { AnimationBeat, AnimationScene, CharacterId, FootLocks, RigKeyframe, RigPose, Storyboard } from "@/lib/types";
import { compileBeatsToKeyframes, ensureRigKeyframes, evaluateRigFootLocks, evaluateRigPose, makeRigKeyframe, updatePoseValue } from "@/lib/rig-engine";
import { getRigGeometry } from "@/lib/rig-geometry";
import { cloneRigKeyframes, pasteRigKeyframes, retimeRigKeyframes } from "@/lib/keyframe-tools";
import { MAX_PROJECT_JSON_BYTES, parseSavedProject } from "@/lib/project-storage";
import { findAvailableBeatSlot, updateBeatTiming } from "@/lib/beat-timeline";
import type { PointerEvent as ReactPointerEvent } from "react";

const STORAGE_KEY = "stickforge-project-v3";
const LEGACY_STORAGE_KEY = "stickforge-project-v2";
const OLDER_STORAGE_KEY = "stickforge-project-v1";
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

function createEditorId(prefix: string) {
  const uuid = globalThis.crypto?.randomUUID?.();
  return `${prefix}-${uuid ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`;
}

export function Studio() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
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
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(DEFAULT_STORYBOARD.scenes[0].beats[0].id);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [groqConfigured, setGroqConfigured] = useState(false);
  const [accessCodeRequired, setAccessCodeRequired] = useState(false);
  const [securityConfigured, setSecurityConfigured] = useState(true);
  const [accessCode, setAccessCode] = useState("");
  const [activePanel, setActivePanel] = useState<"director" | "characters" | "assets" | "rig">("director");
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
  const selectedRigKeyframe = useMemo(() => {
    const actorFrames = activeRigKeyframes.filter((keyframe) => keyframe.actor === rigActor);
    return actorFrames.find((keyframe) => keyframe.id === selectedRigKeyframeId)
      ?? actorFrames.reduce<RigKeyframe | null>((closest, keyframe) => !closest || Math.abs(keyframe.frame - currentFrame) < Math.abs(closest.frame - currentFrame) ? keyframe : closest, null);
  }, [activeRigKeyframes, currentFrame, rigActor, selectedRigKeyframeId]);
  const activeFootLocks = useMemo(() => evaluateRigFootLocks(activeRigKeyframes, rigActor, currentFrame), [activeRigKeyframes, rigActor, currentFrame]);
  const selectedBeat = useMemo(
    () => activeScene?.beats.find((beat) => beat.id === selectedBeatId) ?? activeScene?.beats[0] ?? null,
    [activeScene, selectedBeatId]
  );

  useEffect(() => {
    try {
      const storageKeys = [STORAGE_KEY, LEGACY_STORAGE_KEY, OLDER_STORAGE_KEY];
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
      const serialized = JSON.stringify({ storyboard, projectName, idea, durationSeconds, intensity, model, speed });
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
  }, [hydrated, storageWriteBlocked, storyboard, projectName, idea, durationSeconds, intensity, model, speed]);

  useEffect(() => {
    playbackFrameRef.current = currentFrame;
  }, [currentFrame]);

  useEffect(() => {
    if (!playing || !activeScene) return;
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
        beats: item.beats.map((beat) => beat.id === beatId ? { ...beat, ...boundedPatch } : beat)
          .sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame)
      })
    }));
  }, [activeSceneIndex, setStoryboardTracked]);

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
    setGenerating(true);
    setPlaying(false);
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessCodeRequired ? { "x-studio-access-code": accessCode } : {})
        },
        body: JSON.stringify({ idea, durationSeconds, intensity, model })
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
      setNotice(`Storyboard đã được tạo bằng ${data.model ?? model}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Có lỗi không xác định khi gọi Groq.");
    } finally {
      setGenerating(false);
    }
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
    setNotice("Đã thêm beat. Keyframe thủ công được giữ nguyên; chọn ‘Rebuild rig keys from beats’ để tạo lại chuyển động tự động.");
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
    const pose = evaluateRigPose(activeRigKeyframes, rigActor, currentFrame);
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
    const pose = evaluateRigPose(activeRigKeyframes, actor, currentFrame);
    const keyframe = { ...makeRigKeyframe(actor, currentFrame, pose, `${actor.toUpperCase()} frame ${currentFrame}`), footLocks: activeFootLocks };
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
    if (!keyframe) keyframe = makeRigKeyframe(actor, currentFrame, evaluateRigPose(keys, actor, currentFrame), `${actor.toUpperCase()} frame ${currentFrame}`);
    const nextKeys = [...keys.filter((item) => item.id !== keyframe?.id), {
      ...keyframe,
      pose,
      footLocks: locks ?? keyframe.footLocks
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
    const pose = evaluateRigPose(activeRigKeyframes, actor, currentFrame);
    const geometry = getRigGeometry(pose, actor);
    const currentLocks = activeFootLocks ?? {};
    const nextLocks: FootLocks = {
      ...currentLocks,
      [side]: currentLocks[side] ? null : geometry[side]
    };
    updateRigKeyframe(keyframe.id, { footLocks: nextLocks });
    setNotice(`${actor.toUpperCase()} ${side === "leftFoot" ? "left" : "right"} foot ${nextLocks[side] ? "pinned to world space" : "released"}.`);
  };

  const updateSelectedRigFrame = (frame: number) => {
    if (!selectedRigKeyframe) return;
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
    setNotice("Đã dựng lại keyframe từ beat. Các chỉnh sửa rig thủ công trước đó của cảnh này đã được thay thế.");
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

  const exportWebM = async () => {
    if (!activeScene) return;
    if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
      setError("Trình duyệt này chưa hỗ trợ quay canvas. Hãy dùng Chrome hoặc Edge mới nhất.");
      return;
    }

    setError("");
    setNotice("Đang render từng frame ở 24 FPS. Giữ tab mở cho đến khi hoàn tất.");
    setPlaying(false);
    setExporting(true);

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = 960;
    exportCanvas.height = 540;
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let recorderError: Error | null = null;

    try {
      // Prefer manual frame capture so the encoded file receives one rendered image
      // for each timeline frame. Fall back to the browser's 24 FPS capture track.
      let manualStream: MediaStream | null = null;
      try { manualStream = exportCanvas.captureStream(0); } catch { /* Use automatic 24 FPS capture below. */ }
      const candidateTrack = manualStream?.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
      const manualCapture = typeof candidateTrack?.requestFrame === "function";
      if (!manualCapture) manualStream?.getTracks().forEach((track) => track.stop());
      const captureStream = manualCapture && manualStream ? manualStream : exportCanvas.captureStream(24);
      stream = captureStream;
      const frameTrack = captureStream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
      if (!frameTrack) throw new Error("Không thể tạo video track từ canvas.");

      const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(captureStream, mimeType ? { mimeType } : undefined);
      const chunks: BlobPart[] = [];
      const recordingStopped = new Promise<Blob>((resolve) => {
        recorder!.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        recorder!.onerror = () => {
          recorderError = new Error("Trình duyệt gặp lỗi khi mã hóa WebM.");
        };
        recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType || "video/webm" }));
      });

      recorder.start(500);
      const frameDurationMs = 1000 / 24;
      for (let frame = 0; frame < activeScene.durationFrames; frame += 1) {
        if (document.hidden) throw new Error("Giữ STICKFORGE ở tab đang hiển thị trong lúc xuất video để tránh sai tốc độ frame.");
        const frameStartedAt = performance.now();
        renderAnimationFrameToCanvas(exportCanvas, frame, activeScene.durationFrames, activeSceneIndex, activeScene.beats, activeRigKeyframes);
        if (manualCapture) frameTrack.requestFrame?.();
        const waitMs = frameDurationMs - (performance.now() - frameStartedAt);
        if (waitMs > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));
      }

      // Let the final manually requested canvas frame reach the capture track before stopping.
      await new Promise<void>((resolve) => window.setTimeout(resolve, Math.ceil(frameDurationMs)));
      if (recorder.state !== "inactive") recorder.stop();
      const blob = await recordingStopped;
      if (recorderError) throw recorderError;
      if (!blob.size) throw new Error("Video rỗng. Hãy thử lại trong Chrome hoặc Edge.");

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      const slug = (projectName || "stickforge-scene").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "stickforge-scene";
      anchor.download = `${slug}-scene-${activeSceneIndex + 1}.webm`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setNotice(`Đã xuất ${activeScene.durationFrames} frame (${(activeScene.durationFrames / 24).toFixed(2)} giây) · WebM 960×540 · 24 FPS.`);
    } catch (caught) {
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* Ignore a recorder already being stopped. */ }
      }
      setError(caught instanceof Error ? caught.message : "Xuất video thất bại.");
      setNotice("");
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      setExporting(false);
      setPlaying(false);
    }
  };

  const loadDemo = () => {
    setStorageWriteBlocked(false);
    setStoryboardTracked(DEFAULT_STORYBOARD);
    setProjectName("VECTOR vs RAZE — First Contact");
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
        <div className="sidebar-footer"><span>STICKFORGE v0.4.6</span><span>AUDIT PATCH</span></div>
      </aside>

      <main className="main-workspace">
        <header className="topbar">
          <div className="breadcrumb"><span>Projects</span><ChevronRight size={14} /><strong>{projectName}</strong><span className="draft-pill">DRAFT</span></div>
          <div className="topbar-actions">
            <span className="save-state"><Cloud size={14} /> Saved locally · {savedAt}</span>
            <button className="icon-button" title="Project settings (planned)" disabled><Settings2 size={17} /></button>
            <button className="export-button" onClick={exportWebM} disabled={exporting}><Download size={15} /> {exporting ? "Exporting…" : "Export scene WebM"}</button>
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
                <div className="preview-tools"><button className="small-icon-button" title="Undo (Ctrl+Z)" onClick={undo} disabled={historyCounts.undo === 0}><Undo2 size={15} /></button><button className="small-icon-button" title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={historyCounts.redo === 0}><Redo2 size={15} /></button><span className="resolution-chip">960 × 540</span><span className="fps-chip">24 FPS</span><button className="small-icon-button" title="Preview options" onClick={() => setShowCollisions((value) => !value)}><MoreHorizontal size={17} /></button></div>
              </div>
              <div className="canvas-frame">
                <AnimationPreview frame={currentFrame} totalFrames={totalFrames} sceneIndex={activeSceneIndex} canvasRef={canvasRef} beats={activeScene?.beats ?? []} keyframes={activeRigKeyframes} showMotionPaths={showMotionPaths} editorActor={rigActor} directManipulation={activePanel === "rig" && directManipulation && !playing} showCollisions={showCollisions} footLocks={activeFootLocks} onEditStart={beginCanvasEdit} onPoseChange={updateCanvasPose} onEditEnd={endStoryboardTransaction} />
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
                <div className="timeline-actions"><span className="timeline-saved"><Check size={13} /> Auto-saved</span><button className="add-scene-button" onClick={addScene}><Plus size={14} /> Add scene</button></div>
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
            </div>

            {activePanel === "director" && (
              <div className="director-panel">
                <div className="panel-title-row"><div><div className="eyebrow">GROQ POWERED</div><h2>AI director</h2></div><div className="ai-orb"><Sparkles size={17} /></div></div>
                <p className="panel-description">Turn your idea into a structured fight sequence, ready for the animation engine.</p>
                <label className="field-label" htmlFor="project-name">PROJECT NAME</label>
                <input id="project-name" className="text-field" value={projectName} onChange={(event) => setProjectName(event.target.value)} />
                <label className="field-label" htmlFor="idea-input">YOUR IDEA</label>
                <textarea id="idea-input" className="idea-field" value={idea} onChange={(event) => setIdea(event.target.value)} rows={6} placeholder="Describe the fight, characters, environment and ending…" />
                <div className="field-row"><div className="field-group"><label className="field-label" htmlFor="duration-select">DURATION</label><div className="select-wrap"><select id="duration-select" className="select-field" value={durationSeconds} onChange={(event) => setDurationSeconds(Number(event.target.value))}>{![8, 12, 20, 30, 45, 60].includes(durationSeconds) && <option value={durationSeconds}>{durationSeconds} seconds (saved project)</option>}<option value={8}>8 seconds</option><option value={12}>12 seconds</option><option value={20}>20 seconds</option><option value={30}>30 seconds</option><option value={45}>45 seconds</option><option value={60}>60 seconds</option></select><ChevronDown size={14} /></div></div>
                  <div className="field-group"><label className="field-label" htmlFor="intensity-select">COMBAT SPEED</label><div className="select-wrap"><select id="intensity-select" className="select-field" value={intensity} onChange={(event) => setIntensity(event.target.value as "high" | "extreme")}><option value="high">Fast</option><option value="extreme">Very fast</option></select><ChevronDown size={14} /></div></div></div>
                <label className="field-label" htmlFor="model-select">GROQ MODEL</label>
                <div className="select-wrap model-select-wrap"><select id="model-select" className="select-field" value={model} onChange={(event) => setModel(event.target.value)}>{MODELS.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select><ChevronDown size={14} /></div>
                <div className="model-hint"><ShieldCheck size={13} /> {MODELS.find((item) => item.value === model)?.hint}</div>
                {accessCodeRequired && <><label className="field-label" htmlFor="access-code">STUDIO ACCESS CODE</label><input id="access-code" className="text-field" type="password" autoComplete="off" value={accessCode} onChange={(event) => setAccessCode(event.target.value)} placeholder="Enter your private access code" /><div className="model-hint">Shared code required by this deployment. It is kept in memory only.</div></>}
                {error && <div className="alert error-alert"><CircleHelp size={15} /><span>{error}</span></div>}
                {notice && <div className="alert success-alert"><Check size={15} /><span>{notice}</span></div>}
                <button className="generate-button" onClick={generateStoryboard} disabled={generating || !idea.trim()}>
                  {generating ? <><RefreshCw size={16} className="spin" /> Directing your fight…</> : <><Sparkles size={16} /> Generate storyboard <span>↗</span></>}
                </button>
                <div className="director-footnote"><ShieldCheck size={13} /> API key stays on the server. Never exposed to the browser.</div>
                <div className="panel-separator" />
                <div className="subsection-heading"><strong>Selected beat</strong><span className="muted-counter">{selectedBeat ? `F${selectedBeat.startFrame}–${selectedBeat.endFrame}` : "No beat"}</span></div>
                {selectedBeat ? <div className="beat-editor">
                  <label className="field-label" htmlFor="beat-action">ACTION</label>
                  <input id="beat-action" className="text-field compact" value={selectedBeat.action} onChange={(event) => updateBeat(selectedBeat.id, { action: event.target.value })} />
                  <label className="field-label" htmlFor="beat-move">MOVEMENT</label>
                  <input id="beat-move" className="text-field compact" value={selectedBeat.move} onChange={(event) => updateBeat(selectedBeat.id, { move: event.target.value })} />
                  <label className="field-label" htmlFor="beat-effect">EFFECT</label>
                  <input id="beat-effect" className="text-field compact" value={selectedBeat.effect} onChange={(event) => updateBeat(selectedBeat.id, { effect: event.target.value })} />
                  <div className="field-row"><div className="field-group"><label className="field-label" htmlFor="beat-start">START FRAME</label><input id="beat-start" className="text-field compact" type="number" min={0} max={totalFrames - 1} value={selectedBeat.startFrame} onChange={(event) => updateBeat(selectedBeat.id, { startFrame: Math.max(0, Math.min(totalFrames - 1, Number(event.target.value))) })} /></div><div className="field-group"><label className="field-label" htmlFor="beat-end">END FRAME</label><input id="beat-end" className="text-field compact" type="number" min={1} max={totalFrames} value={selectedBeat.endFrame} onChange={(event) => updateBeat(selectedBeat.id, { endFrame: Math.max(selectedBeat.startFrame + 1, Math.min(totalFrames, Number(event.target.value))) })} /></div></div>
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

            {activePanel === "assets" && (
              <div className="director-panel">
                <div className="panel-title-row"><div><div className="eyebrow">PRODUCTION LIBRARY</div><h2>Assets & effects</h2></div><div className="ai-orb"><Layers3 size={17} /></div></div>
                <p className="panel-description">Starter effect vocabulary used by the storyboard director. The current canvas renders a procedural preview.</p>
                <div className="asset-group-title"><Flame size={14} /> MOTION EFFECTS</div>
                <div className="asset-grid"><div className="asset-tile cyan-tile"><Zap size={18} /><strong>Speed trail</strong><span>Vector dash</span></div><div className="asset-tile orange-tile"><Activity size={18} /><strong>Impact burst</strong><span>Strike contact</span></div><div className="asset-tile violet-tile"><Sparkles size={18} /><strong>Afterimage</strong><span>Rapid movement</span></div><div className="asset-tile slate-tile"><Layers3 size={18} /><strong>Debris</strong><span>Environment hit</span></div></div>
                <div className="panel-separator" />
                <div className="asset-group-title"><Swords size={14} /> COMBAT LIBRARY</div>
                <div className="asset-list"><span>Dash punch</span><span>High kick</span><span>Low slide</span><span>Parry / counter</span><span>Ground shockwave</span><span>Knockback recoil</span></div>
                <div className="notice-box"><MessageSquareText size={16} /><p>Rig editor and editable per-joint keyframes are now available in the Rig tab. Custom asset upload and frame-by-frame drawing tools remain planned.</p></div>
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
