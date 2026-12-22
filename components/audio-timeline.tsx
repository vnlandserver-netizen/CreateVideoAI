"use client";

import { AudioLines, Music2, Upload, Volume2, X } from "lucide-react";
import { useRef } from "react";
import type { AnimationBeat, FrameRate, SoundCue } from "@/lib/types";
import { normalizeBeatMetadata } from "@/lib/beat-metadata";
import { mapSourceFrameToOutputFrame } from "@/lib/fight-choreography";

interface AudioTimelineProps {
  frameRate: FrameRate;
  beats: AnimationBeat[];
  durationFrames: number;
  selectedBeatId: string | null;
  masterVolume: number;
  onMasterVolumeChange: (value: number) => void;
  onSelectBeat: (beat: AnimationBeat) => void;
  onUpdateBeat: (id: string, patch: Partial<AnimationBeat>) => void;
  onPreviewSound: (cue: SoundCue, intensity: number) => void;
  musicTrackName: string;
  dialogueTrackName: string;
  musicVolume: number;
  dialogueVolume: number;
  foleyTracks: Array<{ id: string; name: string; volume: number; startFrame: number }>;
  foleyTrackCount: number;
  unassignedFoleyTracks: Array<{ id: string; name: string }>;
  onImportAudio: (kind: "music" | "dialogue" | "foley", file: File) => void;
  onClearAudio: (kind: "music" | "dialogue") => void;
  onTrackVolumeChange: (kind: "music" | "dialogue", value: number) => void;
  onRemoveFoleyTrack: (id: string) => void;
  onAssignFoleyTrack: (id: string) => void;
  onFoleyVolumeChange: (id: string, value: number) => void;
  onFoleyStartFrameChange: (id: string, frame: number) => void;
}

const SOUNDS: SoundCue[] = ["none", "whoosh", "punch", "kick", "block", "energy", "explosion", "footstep"];

export function AudioTimeline({ frameRate, beats, durationFrames, selectedBeatId, masterVolume, onMasterVolumeChange, onSelectBeat, onUpdateBeat, onPreviewSound, musicTrackName, dialogueTrackName, foleyTracks, foleyTrackCount, unassignedFoleyTracks, musicVolume, dialogueVolume, onImportAudio, onClearAudio, onTrackVolumeChange, onRemoveFoleyTrack, onAssignFoleyTrack, onFoleyVolumeChange, onFoleyStartFrameChange }: AudioTimelineProps) {
  const musicInputRef = useRef<HTMLInputElement>(null);
  const dialogueInputRef = useRef<HTMLInputElement>(null);
  const foleyInputRef = useRef<HTMLInputElement>(null);
  const handleFile = (kind: "music" | "dialogue" | "foley", file?: File) => { if (file) onImportAudio(kind, file); };

  const soundBeats = beats.map((beat) => normalizeBeatMetadata(beat)).filter((beat) => beat.sound !== "none").sort((a, b) => a.startFrame - b.startFrame);
  const selected = beats.find((beat) => beat.id === selectedBeatId);
  return (
    <section className="tool-section audio-timeline-tool">
      <div className="panel-title-row"><div><div className="eyebrow">SOUND DESIGN</div><h2>Audio timeline</h2></div><AudioLines size={18} /></div>
      <p className="panel-description">Combat sound cues are scheduled against the film frame clock. Select a cue to edit its type and impact intensity.</p>
      <label className="audio-master-volume"><span><Volume2 size={14} /> MASTER SFX VOLUME</span><input type="range" min={0} max={1} step={0.05} value={masterVolume} onChange={(event) => onMasterVolumeChange(Number(event.target.value))} /><output>{Math.round(masterVolume * 100)}%</output></label>
      <div className="external-audio-tracks">
        <div className="subsection-heading"><strong>MUSIC & DIALOGUE TRACKS</strong><span>Project audio</span></div>
        <div className="external-audio-track">
          <input ref={musicInputRef} type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac" hidden onChange={(event) => { handleFile("music", event.target.files?.[0]); event.currentTarget.value = ""; }} />
          <div className="external-audio-track-head"><Music2 size={14}/><strong>MUSIC</strong><span title={musicTrackName || "No track"}>{musicTrackName || "No music imported"}</span><button type="button" className="icon-button" aria-label="Import music" onClick={() => musicInputRef.current?.click()}><Upload size={13}/></button>{musicTrackName ? <button type="button" className="icon-button danger" aria-label="Remove music" onClick={() => onClearAudio("music")}><X size={13}/></button> : null}</div>
          <label className="external-audio-volume"><span>Volume</span><input type="range" min={0} max={1} step={0.05} value={musicVolume} onChange={(event) => onTrackVolumeChange("music", Number(event.target.value))}/><output>{Math.round(musicVolume * 100)}%</output></label>
        </div>
        <div className="external-audio-track">
          <input ref={dialogueInputRef} type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac" hidden onChange={(event) => { handleFile("dialogue", event.target.files?.[0]); event.currentTarget.value = ""; }} />
          <div className="external-audio-track-head"><AudioLines size={14}/><strong>DIALOGUE</strong><span title={dialogueTrackName || "No track"}>{dialogueTrackName || "No dialogue imported"}</span><button type="button" className="icon-button" aria-label="Import dialogue" onClick={() => dialogueInputRef.current?.click()}><Upload size={13}/></button>{dialogueTrackName ? <button type="button" className="icon-button danger" aria-label="Remove dialogue" onClick={() => onClearAudio("dialogue")}><X size={13}/></button> : null}</div>
          <label className="external-audio-volume"><span>Volume</span><input type="range" min={0} max={1} step={0.05} value={dialogueVolume} onChange={(event) => onTrackVolumeChange("dialogue", Number(event.target.value))}/><output>{Math.round(dialogueVolume * 100)}%</output></label>
        </div>
        <div className="external-audio-track foley-track">
          <input ref={foleyInputRef} type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac" hidden onChange={(event) => { handleFile("foley", event.target.files?.[0]); event.currentTarget.value = ""; }} />
          <div className="external-audio-track-head"><AudioLines size={14}/><strong>FOLEY / SFX</strong><span>{foleyTracks.length} in scene · {foleyTrackCount}/24 session</span><button type="button" className="icon-button" aria-label="Import Foley audio" onClick={() => foleyInputRef.current?.click()}><Upload size={13}/></button></div>
          {foleyTracks.length ? foleyTracks.map((track) => <div className="foley-clip-row" key={track.id}>
            <div className="external-audio-track-head"><strong title={track.name}>{track.name}</strong><button type="button" className="icon-button danger" aria-label={`Remove ${track.name}`} onClick={() => onRemoveFoleyTrack(track.id)}><X size={13}/></button></div>
            <label className="external-audio-volume"><span>Volume</span><input type="range" min={0} max={1} step={0.05} value={track.volume} onChange={(event) => onFoleyVolumeChange(track.id, Number(event.target.value))}/><output>{Math.round(track.volume * 100)}%</output></label>
            <label className="external-audio-volume"><span>Start (output)</span><input type="range" min={0} max={Math.max(0, durationFrames - 1)} step={1} value={Math.min(track.startFrame, Math.max(0, durationFrames - 1))} onChange={(event) => onFoleyStartFrameChange(track.id, Number(event.target.value))}/><output>F{track.startFrame}</output></label>
          </div>) : <p className="empty-hint">No Foley clips yet. Generate AI Foley in the Visual Generation panel or import an audio file.</p>}
          {unassignedFoleyTracks.length ? <div className="foley-unassigned-list" role="group" aria-label="Unassigned Foley clips">
            <div className="subsection-heading"><strong>UNASSIGNED CLIPS</strong><span>Owning scene deleted or unavailable</span></div>
            {unassignedFoleyTracks.map((track) => <div className="foley-unassigned-row" key={track.id}>
              <span title={track.name}>{track.name}</span>
              <button type="button" className="rig-action" onClick={() => onAssignFoleyTrack(track.id)}>Assign to current scene</button>
              <button type="button" className="icon-button danger" aria-label={`Remove unassigned ${track.name}`} onClick={() => onRemoveFoleyTrack(track.id)}><X size={13}/></button>
            </div>)}
          </div> : null}
        </div>
        <p className="panel-description">Up to 24 Foley clips are mixed independently with individual gain and scene-local start frame. Clips follow their scene when scenes are reordered. Imported and generated audio is autosaved in this browser when IndexedDB is available. Portable .stickforge exports embed the audio files so the project can be moved to another browser or computer.</p>
      </div>
      <div className="audio-track-ruler"><span>00:00</span><span>{(durationFrames / frameRate).toFixed(1)}s</span></div>
      <div className="audio-track-lane">
        {soundBeats.map((beat) => <button key={beat.id} className={`audio-cue-marker ${selectedBeatId === beat.id ? "selected" : ""}`} style={{ left: `${(mapSourceFrameToOutputFrame(beat.startFrame, beats) / Math.max(1, durationFrames)) * 100}%` }} title={`${beat.sound} · output frame ${mapSourceFrameToOutputFrame(beat.startFrame, beats)}`} onClick={() => onSelectBeat(beat)}><span>{beat.sound}</span></button>)}
      </div>
      <div className="audio-event-list">
        {soundBeats.length ? soundBeats.map((beat) => <button key={beat.id} className={`audio-event-row ${selectedBeatId === beat.id ? "selected" : ""}`} onClick={() => onSelectBeat(beat)}><span className="audio-event-frame">F{mapSourceFrameToOutputFrame(beat.startFrame + Math.round((beat.endFrame - beat.startFrame) * beat.contactRatio), beats)}</span><strong>{beat.sound}</strong><small>{beat.action}</small><span className="audio-event-level">{beat.impact}/5</span></button>) : <p className="empty-hint">No sound cues yet. Select a beat and assign an SFX.</p>}
      </div>
      {selected ? <div className="audio-edit-card">
        <div className="subsection-heading"><strong>Selected beat audio</strong><span>F{selected.startFrame}–{selected.endFrame}</span></div>
        <div className="field-row"><label className="field-group"><span className="field-label">SOUND CUE</span><select className="select-field" value={normalizeBeatMetadata(selected).sound} onChange={(event) => onUpdateBeat(selected.id, { sound: event.target.value as SoundCue })}>{SOUNDS.map((cue) => <option key={cue} value={cue}>{cue.toUpperCase()}</option>)}</select></label><label className="field-group"><span className="field-label">INTENSITY</span><input className="text-field compact" type="number" min={1} max={5} value={selected.impact} onChange={(event) => onUpdateBeat(selected.id, { impact: Math.max(1, Math.min(5, Number(event.target.value) || 1)) })} /></label></div>
        <button className="rig-action primary" disabled={normalizeBeatMetadata(selected).sound === "none"} onClick={() => onPreviewSound(normalizeBeatMetadata(selected).sound, selected.impact)}>Preview selected SFX</button>
      </div> : null}
    </section>
  );
}
