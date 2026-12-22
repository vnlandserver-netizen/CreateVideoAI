import type { AnimationBeat, AnimationScene } from "@/lib/types";

export type AttackLimb = "left-hand" | "right-hand" | "left-foot" | "right-foot" | "both-hands" | "weapon" | "body";
export type TargetRegion = "head" | "upper-body" | "core" | "left-arm" | "right-arm" | "left-leg" | "right-leg" | "environment";
export type ContactOutcome = "hit" | "blocked" | "glancing" | "dodged" | "clash" | "miss";

export interface BeatPhaseFrames {
  anticipation: number;
  windup: number;
  drive: number;
  contact: number;
  followThrough: number;
  recovery: number;
}

export interface ChoreographyIssue {
  beatId: string;
  frame: number;
  severity: "critical" | "major" | "minor" | "info";
  category: "timing" | "readability" | "variety" | "contact" | "continuity";
  message: string;
  recommendation: string;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function getBeatContactFrame(beat: AnimationBeat): number {
  const ratio = clamp(Number.isFinite(beat.contactRatio) ? beat.contactRatio as number : 0.68, 0.35, 0.85);
  return clamp(Math.round(beat.startFrame + (beat.endFrame - beat.startFrame) * ratio), beat.startFrame, Math.max(beat.startFrame, beat.endFrame - 1));
}

export function getBeatPhaseFrames(beat: AnimationBeat): BeatPhaseFrames {
  const start = Math.max(0, Math.round(Number.isFinite(beat.startFrame) ? beat.startFrame : 0));
  const end = Math.max(start + 1, Math.round(Number.isFinite(beat.endFrame) ? beat.endFrame : start + 1));
  const contact = getBeatContactFrame({ ...beat, startFrame: start, endFrame: end });
  const span = end - start;
  const windup = Math.min(contact, start + Math.max(1, Math.round(span * 0.2)));
  const drive = Math.max(windup, contact - 1);
  const followThrough = Math.min(end, Math.max(contact + 1, contact + Math.round(span * 0.12)));
  return { anticipation: start, windup, drive, contact, followThrough, recovery: end };
}

export function getHitStopFrames(beat: AnimationBeat): number {
  return clamp(Number.isInteger(beat.hitStopFrames) ? beat.hitStopFrames as number : 0, 0, 12);
}

function getHitStopEvents(beats: readonly AnimationBeat[], sourceDuration?: number) {
  const byContact = new Map<number, { contact: number; hold: number; id: string }>();
  for (const beat of beats) {
    const contact = getBeatContactFrame(beat);
    const hold = getHitStopFrames(beat);
    if (hold <= 0 || !Number.isInteger(beat.startFrame) || !Number.isInteger(beat.endFrame)
      || beat.startFrame < 0 || beat.endFrame <= beat.startFrame || (sourceDuration !== undefined && contact >= sourceDuration)) continue;
    const previous = byContact.get(contact);
    if (!previous || hold > previous.hold) byContact.set(contact, { contact, hold, id: beat.id });
  }
  return [...byContact.values()].sort((a, b) => a.contact - b.contact || a.id.localeCompare(b.id));
}

export function getSceneOutputDurationFrames(scene: Pick<AnimationScene, "durationFrames" | "beats">): number {
  const sourceDuration = Number.isFinite(scene.durationFrames) ? Math.max(1, Math.round(scene.durationFrames)) : 1;
  const holds = getHitStopEvents(Array.isArray(scene.beats) ? scene.beats : [], sourceDuration).reduce((sum, event) => sum + event.hold, 0);
  return sourceDuration + holds;
}

/** Map the visible/output timeline to the authored source frame, inserting deterministic holds at contact. */
export function mapOutputFrameToSourceFrame(outputFrame: number, beats: readonly AnimationBeat[]): number {
  const frame = Math.max(0, Math.round(Number.isFinite(outputFrame) ? outputFrame : 0));
  const events = getHitStopEvents(beats);
  let inserted = 0;
  for (const event of events) {
    const outputContact = event.contact + inserted;
    if (frame < outputContact) return Math.max(0, frame - inserted);
    if (frame <= outputContact + event.hold) return event.contact;
    inserted += event.hold;
  }
  return Math.max(0, frame - inserted);
}

/** Map an authored source frame onto its visible/output position after earlier hit-stop holds. */
export function mapSourceFrameToOutputFrame(sourceFrame: number, beats: readonly AnimationBeat[]): number {
  const frame = Math.max(0, Math.round(Number.isFinite(sourceFrame) ? sourceFrame : 0));
  const events = getHitStopEvents(beats).filter((event) => event.contact < frame);
  return frame + events.reduce((sum, event) => sum + event.hold, 0);
}


export interface HitStopOutputRange {
  contactFrame: number;
  outputContactFrame: number;
  holdFrames: number;
  outputHoldStart: number;
  outputHoldEnd: number;
}

/** Return the authored contact whose inserted hit-stop contains this output frame. */
export function findHitStopAtOutputFrame(outputFrame: number, beats: readonly AnimationBeat[]): HitStopOutputRange | null {
  const frame = Math.max(0, Math.round(Number.isFinite(outputFrame) ? outputFrame : 0));
  for (const event of getHitStopEvents(beats)) {
    const outputContactFrame = mapSourceFrameToOutputFrame(event.contact, beats);
    const outputHoldStart = outputContactFrame + 1;
    const outputHoldEnd = outputContactFrame + event.hold;
    if (frame >= outputHoldStart && frame <= outputHoldEnd) {
      return { contactFrame: event.contact, outputContactFrame, holdFrames: event.hold, outputHoldStart, outputHoldEnd };
    }
  }
  return null;
}

/** Timeline insertion inside a freeze is placed immediately after the freeze. */
export function resolveOutputInsertSourceFrame(outputFrame: number, beats: readonly AnimationBeat[]): number {
  const frozen = findHitStopAtOutputFrame(outputFrame, beats);
  return frozen ? frozen.contactFrame + 1 : mapOutputFrameToSourceFrame(outputFrame, beats);
}

/** Reduce the shared hold at a contact by one frame without deleting authored animation. */
export function removeHitStopOutputFrame(outputFrame: number, beats: readonly AnimationBeat[]): AnimationBeat[] | null {
  const frozen = findHitStopAtOutputFrame(outputFrame, beats);
  if (!frozen) return null;
  const matching = beats.filter((beat) => getBeatContactFrame(beat) === frozen.contactFrame);
  const maxHold = Math.max(0, ...matching.map(getHitStopFrames));
  if (maxHold <= 0) return null;
  const next = beats.map((beat) => {
    if (getBeatContactFrame(beat) !== frozen.contactFrame || getHitStopFrames(beat) !== maxHold) return beat;
    return { ...beat, hitStopFrames: maxHold - 1 };
  });
  return next;
}

export function analyzeFightChoreography(scene: Pick<AnimationScene, "durationFrames" | "beats">): ChoreographyIssue[] {
  const issues: ChoreographyIssue[] = [];
  const ordered = [...scene.beats].sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame || a.id.localeCompare(b.id));
  const attacks = ordered.filter((beat) => beat.actionType === "attack" || beat.actionType === "clash" || (!beat.actionType && beat.impact >= 3));
  for (const beat of ordered) {
    const duration = beat.endFrame - beat.startFrame;
    const phase = getBeatPhaseFrames(beat);
    const isAttack = beat.actionType === "attack" || beat.actionType === "clash";
    const intentionalMiss = /miss|feint|whiff|air/i.test(`${beat.action} ${beat.move}`) || beat.contactOutcome === "miss";
    if (!Number.isInteger(beat.startFrame) || !Number.isInteger(beat.endFrame) || beat.startFrame < 0 || beat.endFrame > scene.durationFrames || duration < 1) {
      issues.push({ beatId: beat.id, frame: Math.max(0, beat.startFrame || 0), severity: "critical", category: "continuity", message: `Beat "${beat.action}" nằm ngoài thời lượng scene hoặc có khoảng frame không hợp lệ.`, recommendation: "Đặt start/end frame là số nguyên, nằm trong scene và end frame lớn hơn start frame." });
      continue;
    }
    if (duration < 8) {
      issues.push({ beatId: beat.id, frame: beat.startFrame, severity: "major", category: "timing", message: `Beat "${beat.action}" chỉ dài ${duration} frame.`, recommendation: "Kéo dài beat hoặc giảm số pha; đòn chiến đấu cần đủ chuẩn bị, di chuyển, tiếp xúc và hồi phục." });
    }
    if (isAttack && beat.actor !== "both" && (beat.targetActor === beat.actor || beat.targetActor === "none") && !intentionalMiss) {
      issues.push({ beatId: beat.id, frame: phase.contact, severity: "major", category: "contact", message: `Đòn "${beat.action}" chưa chỉ định mục tiêu đối lập hợp lệ.`, recommendation: "Chọn nhân vật đối diện làm target hoặc đánh dấu miss/feint có chủ đích." });
    }
    if (isAttack && (!beat.reaction || beat.reaction === "none") && !intentionalMiss && beat.contactOutcome !== "blocked" && beat.contactOutcome !== "dodged") {
      issues.push({ beatId: beat.id, frame: phase.contact, severity: "minor", category: "readability", message: `Đòn "${beat.action}" chưa khai báo phản ứng của mục tiêu.`, recommendation: "Thêm block, dodge, recoil, launch hoặc stagger để lực tác động được đọc rõ." });
    }
    if (isAttack && !beat.attackLimb) {
      issues.push({ beatId: beat.id, frame: phase.drive, severity: "info", category: "contact", message: `Đòn "${beat.action}" chưa chỉ rõ bộ phận tấn công.`, recommendation: "Chọn tay, chân, vũ khí hoặc toàn thân để làm rõ hitbox và hướng diễn xuất." });
    }
    if (duration >= 8 && (phase.windup <= phase.anticipation || phase.contact <= phase.drive || phase.followThrough <= phase.contact || phase.recovery <= phase.followThrough)) {
      issues.push({ beatId: beat.id, frame: phase.contact, severity: "minor", category: "timing", message: `Pha chuyển động của "${beat.action}" chưa được tách rõ.`, recommendation: "Điều chỉnh contact ratio hoặc tăng thời lượng để anticipation, drive, contact, follow-through và recovery có khoảng đọc được." });
    }
    if (beat.hitStopFrames !== undefined && (!Number.isInteger(beat.hitStopFrames) || beat.hitStopFrames < 0 || beat.hitStopFrames > 12)) {
      issues.push({ beatId: beat.id, frame: phase.contact, severity: "major", category: "timing", message: `Hit-stop của "${beat.action}" nằm ngoài giới hạn 0–12 frame.`, recommendation: "Chọn một giá trị nguyên từ 0 đến 12 frame để không làm timeline vượt giới hạn." });
    }
  }
  for (let index = 1; index < attacks.length; index += 1) {
    const previous = attacks[index - 1];
    const current = attacks[index];
    const gap = current.startFrame - previous.endFrame;
    const sameActor = previous.actor === current.actor;
    const sameAction = previous.move.trim().toLowerCase() === current.move.trim().toLowerCase();
    if (sameActor && sameAction && gap >= 0 && gap <= 12) {
      issues.push({ beatId: current.id, frame: current.startFrame, severity: "minor", category: "variety", message: `Hai đòn liên tiếp của cùng nhân vật lặp cùng kiểu di chuyển "${current.move}".`, recommendation: "Đổi độ cao, hướng, nhịp hoặc chuyển từ tấn công sang feint/parry để combo có biến hóa." });
    }
  }
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    if (current.startFrame < previous.endFrame) {
      issues.push({ beatId: current.id, frame: current.startFrame, severity: "major", category: "continuity", message: `Beat "${current.action}" chồng thời gian với "${previous.action}".`, recommendation: "Tách hai beat hoặc xác nhận rõ đây là hành động đồng thời; không để hai event ghi đè cùng thời điểm ngoài ý muốn." });
    }
  }
  const priority = { critical: 0, major: 1, minor: 2, info: 3 } as const;
  return issues.sort((a, b) => priority[a.severity] - priority[b.severity] || a.frame - b.frame || a.beatId.localeCompare(b.beatId));
}
