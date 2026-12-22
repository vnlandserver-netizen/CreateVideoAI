export interface StoredZipEntry {
  name: string;
  blob: Blob;
}

interface PreparedZipEntry extends StoredZipEntry {
  nameBytes: Uint8Array;
  crc32: number;
  size: number;
  offset: number;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    table[index] = value >>> 0;
  }
  return table;
})();

function updateCrc32(crc: number, bytes: Uint8Array): number {
  let value = crc >>> 0;
  for (let index = 0; index < bytes.length; index += 1) {
    value = CRC_TABLE[(value ^ bytes[index]) & 0xff] ^ (value >>> 8);
  }
  return value >>> 0;
}

export function crc32(bytes: Uint8Array): number {
  return (updateCrc32(0xffffffff, bytes) ^ 0xffffffff) >>> 0;
}

async function crc32Blob(blob: Blob): Promise<number> {
  if (typeof blob.stream !== "function") {
    return crc32(new Uint8Array(await blob.arrayBuffer()));
  }
  const reader = blob.stream().getReader();
  let value = 0xffffffff;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      value = updateCrc32(value, result.value);
    }
  } finally {
    reader.releaseLock();
  }
  return (value ^ 0xffffffff) >>> 0;
}

function dosTimestamp(date: Date): { time: number; day: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  };
}

function write16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, true);
}

function write32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true);
}

function validateEntryName(name: string): string {
  if (typeof name !== "string") throw new Error("ZIP entry name must be text.");
  const normalized = name.replace(/\\/g, "/");
  if (!normalized || normalized.startsWith("/") || /^[a-z]:/i.test(normalized)) throw new Error("ZIP entry names must be relative paths.");
  if (/[\u0000-\u001f\u007f]/.test(normalized)) throw new Error("ZIP entry name contains a control character.");
  if (normalized.split("/").some((part) => part === ".." || part === "." || part.length === 0)) throw new Error("ZIP entry path contains an unsafe segment.");
  if (new TextEncoder().encode(normalized).byteLength > 0xffff) throw new Error("ZIP entry name is too long.");
  return normalized;
}

/** Build a ZIP archive using the STORE method so already-compressed JPG/PNG files are not recompressed. */
export async function createStoredZip(entries: readonly StoredZipEntry[], modifiedAt = new Date()): Promise<Blob> {
  // 0xffff is the ZIP64 sentinel in EOCD; this STORE writer intentionally stays
  // on classic ZIP and therefore caps entries at 65,534.
  if (!Array.isArray(entries) || entries.length < 1 || entries.length >= 0xffff) throw new Error("ZIP archive must contain between 1 and 65,534 entries.");
  if (!(modifiedAt instanceof Date) || !Number.isFinite(modifiedAt.getTime())) throw new Error("ZIP modification timestamp must be a valid Date.");
  const seen = new Set<string>();
  const prepared: PreparedZipEntry[] = [];
  let offset = 0;
  let centralDirectorySize = 0;
  const stamp = dosTimestamp(modifiedAt);

  for (const entry of entries) {
    const name = validateEntryName(entry.name);
    if (seen.has(name)) throw new Error(`ZIP archive contains a duplicate entry: ${name}`);
    seen.add(name);
    if (!(entry.blob instanceof Blob)) throw new Error(`ZIP entry ${name} must contain a Blob.`);
    const size = entry.blob.size;
    if (!Number.isSafeInteger(size) || size < 0 || size > 0xffffffff) throw new Error(`ZIP entry ${name} exceeds the non-ZIP64 size limit.`);
    if (offset > 0xffffffff) throw new Error("ZIP archive exceeds the non-ZIP64 offset limit.");
    const nameBytes = new TextEncoder().encode(name);
    const checksum = await crc32Blob(entry.blob);
    const localHeader = new Uint8Array(30);
    const localView = new DataView(localHeader.buffer);
    write32(localView, 0, 0x04034b50);
    write16(localView, 4, 20);
    write16(localView, 6, 0x0800);
    write16(localView, 8, 0);
    write16(localView, 10, stamp.time);
    write16(localView, 12, stamp.day);
    write32(localView, 14, checksum);
    write32(localView, 18, size);
    write32(localView, 22, size);
    write16(localView, 26, nameBytes.length);
    write16(localView, 28, 0);

    prepared.push({
      name,
      blob: new Blob([localHeader, nameBytes, entry.blob]),
      nameBytes,
      crc32: checksum,
      size,
      offset
    });
    offset += localHeader.length + nameBytes.length + size;
    centralDirectorySize += 46 + nameBytes.length;
  }

  if (offset > 0xffffffff || centralDirectorySize > 0xffffffff || offset + centralDirectorySize + 22 > 0xffffffff) {
    throw new Error("ZIP archive exceeds the 4 GiB non-ZIP64 limit.");
  }

  const centralParts: BlobPart[] = [];
  for (const entry of prepared) {
    const header = new Uint8Array(46);
    const view = new DataView(header.buffer);
    write32(view, 0, 0x02014b50);
    write16(view, 4, 20);
    write16(view, 6, 20);
    write16(view, 8, 0x0800);
    write16(view, 10, 0);
    write16(view, 12, stamp.time);
    write16(view, 14, stamp.day);
    write32(view, 16, entry.crc32);
    write32(view, 20, entry.size);
    write32(view, 24, entry.size);
    write16(view, 28, entry.nameBytes.length);
    write16(view, 30, 0);
    write16(view, 32, 0);
    write16(view, 34, 0);
    write16(view, 36, 0);
    write32(view, 38, 0);
    write32(view, 42, entry.offset);
    centralParts.push(header, entry.nameBytes);
  }

  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  write32(endView, 0, 0x06054b50);
  write16(endView, 4, 0);
  write16(endView, 6, 0);
  write16(endView, 8, prepared.length);
  write16(endView, 10, prepared.length);
  write32(endView, 12, centralDirectorySize);
  write32(endView, 16, offset);
  write16(endView, 20, 0);

  return new Blob([
    ...prepared.map((entry) => entry.blob),
    ...centralParts,
    end
  ], { type: "application/zip" });
}
