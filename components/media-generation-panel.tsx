"use client";

import { buildRunwayPrompt, RUNWAY_PROMPT_MAX_LENGTH } from "@/lib/runway-prompt";
import { useEffect, useState } from "react";
import { AudioLines, Clapperboard, Download, Eye, ImagePlus, LoaderCircle, Sparkles, Video } from "lucide-react";
import { isMediaApiKeyConfigured } from "@/lib/security";

interface VisionReview {
  score: number;
  summary: string;
  issues: Array<{ severity: "critical" | "major" | "minor" | "info"; frame: number; category: string; problem: string; recommendation: string }>;
  strengths: string[];
  motionMetrics?: Array<{ fromFrame: number; toFrame: number; dx: number; dy: number; magnitude: number; confidence: number; gridPoints: number }>;
}

interface MediaApiKeys {
  openRouter: string;
  runway: string;
  elevenLabs: string;
}

interface MediaGenerationPanelProps {
  mediaApiKeys: MediaApiKeys;
  sceneContext: string;
  foleyContext: string;
  frameRate: 24 | 27 | 30;
  visionBusy: boolean;
  visionReview: VisionReview | null;
  onAnalyzeRenderedFrames: () => void;
  onFoleyGenerated: (name: string, dataUrl: string) => void;
}

const VIDEO_TASK_STORAGE_KEY = "stickforge.media.video-task.v1";

async function prepareImageEditReference(sourceDataUrl: string): Promise<string> {
  const image = new Image();
  const decoded = new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("Reference image could not be decoded for editing.")); });
  image.src = sourceDataUrl;
  await decoded;
  const scale = Math.min(1, 1536 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to prepare the image-edit reference.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.82, 0.76, 0.70, 0.64]) {
    const compressed = canvas.toDataURL("image/webp", quality);
    if (compressed.length <= 3_450_000) return compressed;
  }
  throw new Error("Reference image is too large for the Vercel request limit after compression. Generate a smaller concept image first.");
}

async function prepareVideoReferenceImage(sourceDataUrl: string): Promise<string> {
  const image = new Image();
  const decoded = new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("Generated reference image could not be decoded.")); });
  image.src = sourceDataUrl;
  await decoded;
  const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to prepare the image-to-video reference frame.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.88, 0.8, 0.72, 0.64]) {
    const compressed = canvas.toDataURL("image/jpeg", quality);
    if (compressed.length <= 3_500_000) return compressed;
  }
  throw new Error("Reference image remains too large after compression. Generate a simpler concept frame and try again.");
}

export function MediaGenerationPanel({ mediaApiKeys, sceneContext, foleyContext, frameRate, visionBusy, visionReview, onAnalyzeRenderedFrames, onFoleyGenerated }: MediaGenerationPanelProps) {
  const authHeaders = (provider: "openRouter" | "runway" | "elevenLabs") => {
    const key = mediaApiKeys[provider].trim();
    const header = provider === "openRouter" ? "x-openrouter-api-key" : provider === "runway" ? "x-runway-api-key" : "x-elevenlabs-api-key";
    return { "Content-Type": "application/json", ...(key ? { [header]: key } : {}) };
  };
  const [imagePrompt, setImagePrompt] = useState("Create an original cinematic concept frame for a high-energy 2D stick-figure action animation: a digital arena fractured by cyan and red-orange energy, clear silhouettes, layered depth, dramatic rim lighting, wide composition, no text, no logos.");
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [imageSize, setImageSize] = useState("1536x1024");
  const [imageQuality, setImageQuality] = useState<"standard" | "high">("standard");
  const [imageBackground, setImageBackground] = useState<"opaque" | "transparent">("opaque");
  const [imageBusy, setImageBusy] = useState(false);
  const [imageEditPrompt, setImageEditPrompt] = useState("Keep the same two original fighter identities and color palette, but improve the cinematic lighting, silhouette readability, depth and environmental detail. Preserve the camera framing.");
  const [imageEditBusy, setImageEditBusy] = useState(false);
  const [videoPrompt, setVideoPrompt] = useState("The two original stick-figure fighters dash toward each other, clash at center frame, recoil with a sharp impact, and separate into clear readable silhouettes. Preserve character identity, camera direction, lighting and scene composition. Fast, decisive 2D action, no slow motion.");
  const [videoMode, setVideoMode] = useState<"image" | "text">("image");
  const [videoDuration, setVideoDuration] = useState<5 | 10>(5);
  const [videoRatio, setVideoRatio] = useState("1280:720");
  const [videoTaskId, setVideoTaskId] = useState("");
  const [videoObjectUrl, setVideoObjectUrl] = useState("");
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoVisionBusy, setVideoVisionBusy] = useState(false);
  const [videoVisionReview, setVideoVisionReview] = useState<VisionReview | null>(null);
  const [videoStatus, setVideoStatus] = useState("");
  const [videoError, setVideoError] = useState("");
  const [videoBusy, setVideoBusy] = useState(false);
  const [soundPrompt, setSoundPrompt] = useState("Layered cinematic combat Foley: a fast cloth-and-air whoosh, a heavy body impact with a tight low-end thump, brief debris rattle, and a short reverberant tail. No music, no speech.");
  const [soundBusy, setSoundBusy] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [mediaNotice, setMediaNotice] = useState("");
  const [providerAvailability, setProviderAvailability] = useState<{ imageGeneration: boolean; visualQualityAnalysis: boolean; videoGeneration: boolean; foleyGeneration: boolean } | null>(null);
  const [videoTaskRestored, setVideoTaskRestored] = useState(false);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(VIDEO_TASK_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { taskId?: unknown };
        if (typeof saved.taskId === "string" && /^[0-9a-f-]{36}$/i.test(saved.taskId)) {
          setVideoTaskId(saved.taskId);
          setVideoStatus("Saved task · check status");
        } else {
          window.sessionStorage.removeItem(VIDEO_TASK_STORAGE_KEY);
        }
      }
    } catch {
      window.sessionStorage.removeItem(VIDEO_TASK_STORAGE_KEY);
    }
    setVideoTaskRestored(true);
  }, []);

  useEffect(() => {
    if (!videoTaskRestored) return;
    try {
      if (videoTaskId) window.sessionStorage.setItem(VIDEO_TASK_STORAGE_KEY, JSON.stringify({ taskId: videoTaskId }));
      else window.sessionStorage.removeItem(VIDEO_TASK_STORAGE_KEY);
    } catch {
      // The in-memory task remains usable when browser session storage is unavailable.
    }
  }, [videoTaskId, videoTaskRestored]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/health", { cache: "no-store" }).then((response) => response.json()).then((data) => {
      if (!cancelled && data.mediaProviders) setProviderAvailability(data.mediaProviders);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => () => { if (videoObjectUrl) URL.revokeObjectURL(videoObjectUrl); }, [videoObjectUrl]);

  const generateImage = async () => {
    setImageBusy(true); setMediaError(""); setMediaNotice("");
    try {
      const response = await fetch("/api/media/image", { method: "POST", headers: authHeaders("openRouter"), body: JSON.stringify({ prompt: `${imagePrompt}\n\nScene continuity brief: ${sceneContext || "Original high-energy stick-figure animation scene."}`, size: imageSize, quality: imageQuality === "high" ? "high" : "medium", background: imageBackground }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Image generation failed.");
      if (typeof data.imageDataUrl !== "string") throw new Error("Image provider returned no image.");
      setImageDataUrl(data.imageDataUrl);
      setVideoMode("image");
      setMediaNotice(`Image generated with ${data.model} (${imageBackground} background). It is ready as an image-to-video keyframe.`);
    } catch (error) { setMediaError(error instanceof Error ? error.message : "Image generation failed."); }
    finally { setImageBusy(false); }
  };

  const editGeneratedImage = async () => {
    if (!imageDataUrl) return;
    setImageEditBusy(true); setMediaError(""); setMediaNotice("");
    try {
      const editImage = await prepareImageEditReference(imageDataUrl);
      const response = await fetch("/api/media/image/edit", { method: "POST", headers: authHeaders("openRouter"), body: JSON.stringify({ prompt: imageEditPrompt, imageDataUrl: editImage, size: imageSize, quality: imageQuality === "high" ? "high" : "medium", background: imageBackground }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Image editing failed.");
      if (typeof data.imageDataUrl !== "string") throw new Error("Image editing provider returned no image.");
      setImageDataUrl(data.imageDataUrl);
      setMediaNotice(`Reference image refined with ${data.model} (${imageBackground} background). This version is ready for image-to-video.`);
    } catch (error) { setMediaError(error instanceof Error ? error.message : "Image editing failed."); }
    finally { setImageEditBusy(false); }
  };

  const generateVideo = async () => {
    setVideoBusy(true); setVideoError(""); setVideoTaskId(""); setVideoStatus("Submitting generation task…"); setMediaError("");
    if (videoObjectUrl) { URL.revokeObjectURL(videoObjectUrl); setVideoObjectUrl(""); }
    try {
      const videoImage = videoMode === "image" ? await prepareVideoReferenceImage(imageDataUrl) : undefined;
      const response = await fetch("/api/media/video", { method: "POST", headers: authHeaders("runway"), body: JSON.stringify({ mode: videoMode, prompt: buildRunwayPrompt(videoPrompt, sceneContext), ...(videoMode === "image" && videoImage ? { imageDataUrl: videoImage } : {}), duration: videoDuration, ratio: videoRatio, model: "seedance2_5" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Video generation request failed.");
      if (typeof data.taskId !== "string") throw new Error("Video provider returned no task identifier.");
      setVideoTaskId(data.taskId);
      for (let attempt = 0; attempt < 120; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 5000));
        const poll = await fetch(`/api/media/video/${data.taskId}`, { headers: authHeaders("runway"), cache: "no-store" });
        const statusData = await poll.json();
        if (!poll.ok) throw new Error(statusData.error ?? "Unable to check video task status.");
        const status = String(statusData.status ?? "UNKNOWN").toUpperCase();
        setVideoStatus(`${status} · ${Math.min(attempt + 1, 120) * 5}s`);
        if (status === "SUCCEEDED") {
          setVideoStatus("Video ready");
          setMediaNotice("Generated video is ready. Download it now; provider delivery URLs are temporary.");
          return;
        }
        if (["FAILED", "CANCELED"].includes(status)) throw new Error(statusData.failure ?? `Video generation ${status.toLowerCase()}.`);
      }
      throw new Error("Video task is still processing. Keep the task ID and check the status again later.");
    } catch (error) { setVideoError(error instanceof Error ? error.message : "Video generation failed."); }
    finally { setVideoBusy(false); }
  };

  const refreshVideoTask = async () => {
    if (!videoTaskId) return;
    setVideoLoading(true); setVideoError("");
    try {
      const response = await fetch(`/api/media/video/${videoTaskId}`, { headers: authHeaders("runway"), cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to check video task status.");
      const status = String(data.status ?? "UNKNOWN").toUpperCase();
      if (status === "SUCCEEDED") { setVideoStatus("Video ready"); setMediaNotice("Generated video is ready to preview and download."); }
      else if (["FAILED", "CANCELED"].includes(status)) throw new Error(data.failure ?? `Video generation ${status.toLowerCase()}.`);
      else setVideoStatus(status);
    } catch (error) { setVideoError(error instanceof Error ? error.message : "Unable to check video task status."); }
    finally { setVideoLoading(false); }
  };

  const loadGeneratedVideo = async () => {
    if (!videoTaskId) return;
    setVideoLoading(true); setVideoError("");
    try {
      const response = await fetch(`/api/media/video/${videoTaskId}?download=1`, { headers: authHeaders("runway"), cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? "Unable to retrieve the generated video.");
      }
      const maxBytes = 180 * 1024 * 1024;
      const declaredBytes = Number(response.headers.get("content-length") ?? 0);
      if (declaredBytes > maxBytes) {
        await response.body?.cancel("Generated video is larger than the 180 MiB browser preview limit.").catch(() => undefined);
        throw new Error("Generated video is larger than the 180 MiB browser preview limit.");
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error("The generated video response has no readable body.");
      const chunks: BlobPart[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) { await reader.cancel(); throw new Error("Generated video exceeds the 180 MiB browser preview limit."); }
        chunks.push(value);
      }
      const blob = new Blob(chunks, { type: response.headers.get("content-type") ?? "video/mp4" });
      if (!blob.size || !blob.type.startsWith("video/")) throw new Error("The video provider returned an invalid media file.");
      const nextUrl = URL.createObjectURL(blob);
      setVideoObjectUrl((previous) => { if (previous) URL.revokeObjectURL(previous); return nextUrl; });
      setMediaNotice(`Video loaded (${(blob.size / (1024 * 1024)).toFixed(1)} MiB). Preview or download it below.`);
    } catch (error) { setVideoError(error instanceof Error ? error.message : "Unable to load generated video."); }
    finally { setVideoLoading(false); }
  };


  const analyzeGeneratedVideo = async () => {
    if (!videoObjectUrl) return;
    setVideoVisionBusy(true); setVideoError(""); setVideoVisionReview(null);
    const video = document.createElement("video");
    video.muted = true; video.preload = "auto"; video.src = videoObjectUrl;
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error("Timed out reading generated video metadata.")), 15000);
        video.onloadedmetadata = () => { window.clearTimeout(timeout); resolve(); };
        video.onerror = () => { window.clearTimeout(timeout); reject(new Error("The generated video could not be decoded for visual review.")); };
      });
      if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error("Generated video has no valid duration.");
      const canvas = document.createElement("canvas"); canvas.width = 640; canvas.height = 360;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Unable to create the video review canvas.");
      const lastSampleTime = Math.max(0, video.duration - Math.min(0.04, video.duration / 10));
      const times = [...new Set(Array.from({ length: 8 }, (_, index) => lastSampleTime * index / 7).map((time) => Math.min(lastSampleTime, Math.max(0, time))))];
      const frames: Array<{ frame: number; imageDataUrl: string }> = [];
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(() => reject(new Error("Timed out decoding the first generated video frame.")), 10000);
          video.onloadeddata = () => { window.clearTimeout(timeout); resolve(); };
          video.onerror = () => { window.clearTimeout(timeout); reject(new Error("Generated video frame could not be decoded.")); };
        });
      }
      for (const time of times) {
        if (Math.abs(video.currentTime - time) > 0.001) await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(() => reject(new Error("Timed out sampling a generated video frame.")), 10000);
          video.onseeked = () => { window.clearTimeout(timeout); resolve(); };
          video.onerror = () => { window.clearTimeout(timeout); reject(new Error("Generated video frame could not be decoded.")); };
          video.currentTime = time;
        });
        context.fillStyle = "#080b10"; context.fillRect(0, 0, canvas.width, canvas.height);
        const scale = Math.min(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
        const width = video.videoWidth * scale, height = video.videoHeight * scale;
        context.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
        frames.push({ frame: Math.round(time * frameRate), imageDataUrl: canvas.toDataURL("image/jpeg", 0.68) });
      }
      const response = await fetch("/api/media/vision", { method: "POST", headers: authHeaders("openRouter"), body: JSON.stringify({ title: "Generated video", frameRate, frames }), cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Generated video vision review failed.");
      setVideoVisionReview(data.review as VisionReview);
      setMediaNotice(`Vision QA analyzed ${data.framesAnalyzed} actual frames from the generated video.`);
    } catch (error) { setVideoError(error instanceof Error ? error.message : "Generated video vision review failed."); }
    finally { video.pause(); video.removeAttribute("src"); video.load(); setVideoVisionBusy(false); }
  };

  const generateSound = async () => {
    setSoundBusy(true); setMediaError(""); setMediaNotice("");
    try {
      const response = await fetch("/api/media/sound", { method: "POST", headers: authHeaders("elevenLabs"), body: JSON.stringify({ prompt: `${soundPrompt}\nAction context: ${foleyContext || "Short cinematic action impact."}`, duration: 2.5, influence: 0.7, loop: false }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Foley generation failed.");
      if (typeof data.audioDataUrl !== "string") throw new Error("Audio provider returned no sound data.");
      onFoleyGenerated(`AI Foley ${new Date().toLocaleTimeString()}.mp3`, data.audioDataUrl);
      setMediaNotice("AI-generated Foley has been placed on the Foley track. Adjust its volume and start frame in Audio Timeline.");
    } catch (error) { setMediaError(error instanceof Error ? error.message : "Foley generation failed."); }
    finally { setSoundBusy(false); }
  };

  const videoReady = Boolean(videoTaskId && videoStatus === "Video ready");
  const effectiveProviders = {
    imageGeneration: Boolean(providerAvailability?.imageGeneration || isMediaApiKeyConfigured(mediaApiKeys.openRouter)),
    visualQualityAnalysis: Boolean(providerAvailability?.visualQualityAnalysis || isMediaApiKeyConfigured(mediaApiKeys.openRouter)),
    videoGeneration: Boolean(providerAvailability?.videoGeneration || isMediaApiKeyConfigured(mediaApiKeys.runway)),
    foleyGeneration: Boolean(providerAvailability?.foleyGeneration || isMediaApiKeyConfigured(mediaApiKeys.elevenLabs))
  };

  return (
    <section className="media-generation-panel">
      <div className="subsection-heading"><strong><ImagePlus size={14} /> AI VISUAL GENERATION</strong><span>OpenRouter · Gemini Image</span></div>
      <p className="panel-description">Generate and edit concept art, scene backgrounds, visual references and keyframes using Gemini image models through OpenRouter. The selected Nano Banana 3 endpoint supports native transparent backgrounds. The OpenRouter key is sent from this browser in a request header.</p>
      <div className="provider-status-grid">
        {([ ["IMAGE / VISION", effectiveProviders.imageGeneration], ["VIDEO", effectiveProviders.videoGeneration], ["FOLEY", effectiveProviders.foleyGeneration] ] as const).map(([name, ready]) => <span key={name}><i className={ready ? "status-dot ready" : "status-dot"} />{name}: {ready ? "READY" : providerAvailability ? "ADD KEY" : "CHECKING"}</span>)}
      </div>
      <textarea className="text-field" rows={4} maxLength={5000} value={imagePrompt} onChange={(event) => setImagePrompt(event.target.value)} aria-label="Image generation prompt" />
      <div className="field-row">
        <label className="field-group"><span className="field-label">IMAGE SIZE</span><select className="select-field" value={imageSize} onChange={(event) => setImageSize(event.target.value)}><option value="1536x1024">Landscape 3:2</option><option value="1024x1024">Square 1:1</option><option value="1024x1536">Portrait 2:3</option></select></label>
        <label className="field-group"><span className="field-label">QUALITY</span><select className="select-field" value={imageQuality} onChange={(event) => setImageQuality(event.target.value as "standard" | "high")}><option value="standard">Standard · 1K</option><option value="high">High detail · 2K</option></select></label>
        <label className="field-group"><span className="field-label">BACKGROUND</span><select className="select-field" value={imageBackground} onChange={(event) => setImageBackground(event.target.value as "opaque" | "transparent")}><option value="opaque">Opaque</option><option value="transparent">Transparent</option></select></label>
      </div>
      <button className="rig-action primary" disabled={imageBusy || imagePrompt.trim().length < 8} onClick={() => void generateImage()}>{imageBusy ? <><LoaderCircle size={14} className="spin" /> Generating image…</> : <><Sparkles size={14} /> Generate concept image</>}</button>
      {imageDataUrl ? <div className="media-preview-card"><img src={imageDataUrl} alt="AI-generated visual concept" /><div className="field-row"><button className="rig-action" onClick={() => { const link = document.createElement("a"); link.href = imageDataUrl; link.download = `stickforge-concept.${imageDataUrl.startsWith("data:image/webp") ? "webp" : imageDataUrl.startsWith("data:image/jpeg") ? "jpg" : "png"}`; link.click(); }}><Download size={13} /> Download concept</button><button className="rig-action" onClick={() => setVideoMode("image")}>Use as video keyframe</button></div><textarea className="text-field" rows={3} maxLength={5000} value={imageEditPrompt} onChange={(event) => setImageEditPrompt(event.target.value)} aria-label="Image edit prompt" /><button className="rig-action primary" disabled={imageEditBusy || imageEditPrompt.trim().length < 8} onClick={() => void editGeneratedImage()}>{imageEditBusy ? <><LoaderCircle size={13} className="spin" /> Refining image…</> : <><Sparkles size={13} /> Refine / edit current image</>}</button></div> : null}

      <div className="panel-separator" />
      <div className="subsection-heading"><strong><Video size={14} /> GENERATIVE VIDEO</strong><span>Runway · Seedance 2.5</span></div>
      <div className="field-row">
        <label className="field-group"><span className="field-label">GENERATION MODE</span><select className="select-field" value={videoMode} onChange={(event) => setVideoMode(event.target.value as "image" | "text")}><option value="image">Image to video</option><option value="text">Text to video</option></select></label>
        <label className="field-group"><span className="field-label">DURATION</span><select className="select-field" value={videoDuration} onChange={(event) => setVideoDuration(Number(event.target.value) as 5 | 10)}><option value={5}>5 seconds</option><option value={10}>10 seconds</option></select></label>
      </div>
      <label className="field-group"><span className="field-label">ASPECT RATIO</span><select className="select-field" value={videoRatio} onChange={(event) => setVideoRatio(event.target.value)}><option value="1280:720">16:9 Landscape</option><option value="720:1280">9:16 Portrait</option><option value="960:960">1:1 Square</option></select></label>
      {videoMode === "image" ? <div className="media-image-source"><span className={imageDataUrl ? "status-dot ready" : "status-dot"} />{imageDataUrl ? "Generated image attached as the first frame." : "Generate a concept image above to provide the first frame."}</div> : null}
      <textarea className="text-field" rows={4} maxLength={RUNWAY_PROMPT_MAX_LENGTH} value={videoPrompt} onChange={(event) => setVideoPrompt(event.target.value)} aria-label="Video generation prompt" />
      <div className="field-hint">Runway prompt: {videoPrompt.length}/{RUNWAY_PROMPT_MAX_LENGTH} characters. Scene context is shortened automatically to fit the provider limit.</div>
      <button className="rig-action primary" disabled={videoBusy || (videoMode === "image" && !imageDataUrl) || videoPrompt.trim().length < 8} onClick={() => void generateVideo()}>{videoBusy ? <><LoaderCircle size={14} className="spin" /> {videoStatus || "Generating video…"}</> : <><Clapperboard size={14} /> Generate AI video</>}</button>
      {videoTaskId ? <div className="media-image-source"><span className="status-dot ready" /> Task {videoTaskId.slice(0, 8)} · {videoStatus}</div> : null}
      {videoTaskId && !videoReady && !videoBusy ? <button className="rig-action" disabled={videoLoading} onClick={() => void refreshVideoTask()}>{videoLoading ? "Checking task…" : "Check video task status again"}</button> : null}
      {videoReady ? <button className="rig-action primary media-download-link" disabled={videoLoading} onClick={() => void loadGeneratedVideo()}>{videoLoading ? <><LoaderCircle size={14} className="spin" /> Loading generated video…</> : <><Download size={14} /> Load video preview / download</>}</button> : null}
      {videoObjectUrl ? <div className="media-preview-card"><video controls playsInline preload="metadata" src={videoObjectUrl} /><a className="rig-action" href={videoObjectUrl} download={`stickforge-${videoTaskId.slice(0, 8)}.mp4`}><Download size={13} /> Save MP4</a><button className="rig-action" disabled={videoVisionBusy} onClick={() => void analyzeGeneratedVideo()}>{videoVisionBusy ? <><LoaderCircle size={13} className="spin" /> Reviewing generated video…</> : <><Eye size={13} /> Vision QA on generated video</>}</button>{videoVisionReview ? <div className="vision-report"><div className="vision-score"><strong>{videoVisionReview.score}/100</strong><span>Generated video score</span></div><p>{videoVisionReview.summary}</p>{videoVisionReview.strengths.map((item, index) => <small key={`vstrength-${index}`}>{item}</small>)}{videoVisionReview.issues.map((issue, index) => <div key={`vissue-${index}`} className={`vision-issue ${issue.severity}`}><strong>{issue.severity.toUpperCase()} · F{issue.frame} · {issue.category}</strong><span>{issue.problem}</span><small>{issue.recommendation}</small></div>)}</div> : null}</div> : null}
      {videoError ? <div className="alert error-alert">{videoError}</div> : null}

      <div className="panel-separator" />
      <div className="subsection-heading"><strong><AudioLines size={14} /> AI FOLEY & SOUND DESIGN</strong><span>ElevenLabs SFX v3</span></div>
      <textarea className="text-field" rows={3} maxLength={450} value={soundPrompt} onChange={(event) => setSoundPrompt(event.target.value)} aria-label="Foley sound prompt" />
      <button className="rig-action primary" disabled={soundBusy || soundPrompt.trim().length < 8} onClick={() => void generateSound()}>{soundBusy ? <><LoaderCircle size={14} className="spin" /> Generating Foley…</> : <><AudioLines size={14} /> Generate and add Foley track</>}</button>

      <div className="panel-separator" />
      <div className="subsection-heading"><strong><Eye size={14} /> VISION QUALITY CONTROL</strong><span>Rendered-frame review</span></div>
      <p className="panel-description">Analyze up to eight actual rendered frames from the selected scene. Motion diagnostics use 640×360 pyramidal optical flow to review movement between samples, alongside composition, pose readability, continuity, camera and render artifacts.</p>
      <button className="rig-action" disabled={visionBusy} onClick={onAnalyzeRenderedFrames}>{visionBusy ? <><LoaderCircle size={14} className="spin" /> Analyzing rendered frames…</> : "Analyze rendered frames"}</button>
      {visionReview ? <div className="vision-report"><div className="vision-score"><strong>{visionReview.score}/100</strong><span>Visual QA score</span></div><p>{visionReview.summary}</p>{visionReview.strengths.length ? <ul>{visionReview.strengths.map((item, index) => <li key={index}>{item}</li>)}</ul> : null}{visionReview.motionMetrics?.length ? <div className="motion-diagnostics"><strong>OPTICAL FLOW DIAGNOSTICS</strong>{visionReview.motionMetrics.map((metric) => <span key={`${metric.fromFrame}-${metric.toFrame}`}>F{metric.fromFrame} → F{metric.toFrame} · {metric.magnitude.toFixed(2)} grid px · confidence {(metric.confidence * 100).toFixed(0)}%</span>)}<small>Horn-Schunck optical-flow summary from downscaled frames; use confidence and visible frames together, not as ground-truth motion.</small></div> : null}{visionReview.issues.map((issue, index) => <div key={index} className={`vision-issue ${issue.severity}`}><strong>{issue.severity.toUpperCase()} · F{issue.frame} · {issue.category}</strong><span>{issue.problem}</span><small>{issue.recommendation}</small></div>)}</div> : null}
      {mediaError ? <div className="alert error-alert">{mediaError}</div> : null}
      {mediaNotice ? <div className="alert success-alert">{mediaNotice}</div> : null}
      <p className="panel-description">Image, video and Foley generation use separately billed external provider APIs. Enter each provider key in Settings. Keys remain in this browser's localStorage and are forwarded to the matching same-origin API route; do not use a shared browser profile.</p>
    </section>
  );
}
