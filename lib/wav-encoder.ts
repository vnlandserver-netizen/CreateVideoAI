export interface PcmAudioBufferLike {
  numberOfChannels: number;
  length: number;
  sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

/** Encode a browser AudioBuffer as interleaved 16-bit PCM WAV. */
export function encodeAudioBufferToWav(buffer: PcmAudioBufferLike): Blob {
  const channels = buffer.numberOfChannels;
  const frameCount = buffer.length;
  const sampleRate = buffer.sampleRate;
  if (!Number.isInteger(channels) || channels < 1 || channels > 2) throw new RangeError("WAV export supports one or two channels.");
  if (!Number.isInteger(frameCount) || frameCount < 1) throw new RangeError("WAV export requires at least one audio frame.");
  if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 192000) throw new RangeError("WAV sample rate is outside the supported range.");
  const dataBytes = frameCount * channels * 2;
  if (!Number.isSafeInteger(dataBytes) || dataBytes > 0xffffffff - 36) throw new RangeError("WAV output exceeds the RIFF size limit.");
  const output = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(output);
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataBytes, true);

  const channelData = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
  if (channelData.some((samples) => !(samples instanceof Float32Array) || samples.length < frameCount)) {
    throw new RangeError("WAV channel data is shorter than the declared frame count.");
  }
  let offset = 44;
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, Number.isFinite(channelData[channel][frame]) ? channelData[channel][frame] : 0));
      view.setInt16(offset, sample < 0 ? Math.round(sample * 32768) : Math.round(sample * 32767), true);
      offset += 2;
    }
  }
  return new Blob([output], { type: "audio/wav" });
}
