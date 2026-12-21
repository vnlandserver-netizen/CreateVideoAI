import type { SavedAudioAsset, SavedAudioTracks } from "@/lib/project-storage";

export interface RuntimeAudioAsset extends SavedAudioAsset {
  data: ArrayBuffer;
}

export function arrayBufferToBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + chunkSize)));
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(value: string): ArrayBuffer {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("Embedded audio data is not valid base64.");
  }
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

export function audioAssetMetadata(asset: RuntimeAudioAsset): SavedAudioAsset {
  return { id: asset.id, name: asset.name, volume: asset.volume, startFrame: asset.startFrame, ...(asset.sceneId ? { sceneId: asset.sceneId } : {}) };
}

export function audioAssetWithData(asset: RuntimeAudioAsset): SavedAudioAsset {
  return { ...audioAssetMetadata(asset), dataBase64: arrayBufferToBase64(asset.data) };
}

export function audioTracksMetadata(
  music: RuntimeAudioAsset | null,
  dialogue: RuntimeAudioAsset | null,
  foley: RuntimeAudioAsset[]
): SavedAudioTracks | undefined {
  if (!music && !dialogue && foley.length === 0) return undefined;
  return {
    ...(music ? { music: audioAssetMetadata(music) } : {}),
    ...(dialogue ? { dialogue: audioAssetMetadata(dialogue) } : {}),
    foley: foley.map(audioAssetMetadata)
  };
}

export function audioTracksForPortableProject(
  music: RuntimeAudioAsset | null,
  dialogue: RuntimeAudioAsset | null,
  foley: RuntimeAudioAsset[]
): SavedAudioTracks | undefined {
  if (!music && !dialogue && foley.length === 0) return undefined;
  return {
    ...(music ? { music: audioAssetWithData(music) } : {}),
    ...(dialogue ? { dialogue: audioAssetWithData(dialogue) } : {}),
    foley: foley.map(audioAssetWithData)
  };
}
