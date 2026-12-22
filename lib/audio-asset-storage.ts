/** Small IndexedDB helper for keeping imported audio blobs outside localStorage. */
const DATABASE_NAME = "stickforge-audio-assets";
const DATABASE_VERSION = 1;
const STORE_NAME = "audio";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => {
      // An upgrade can be reported as blocked and later still succeed after the
      // other tab closes. Do not leak the late database connection.
      if (settled) { request.result.close(); return; }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Unable to open audio asset storage."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("Audio asset storage upgrade is blocked by another tab."));
    };
  });
}

export async function saveAudioAsset(id: string, data: ArrayBuffer): Promise<void> {
  if (!id || !data.byteLength) throw new Error("Audio asset ID and data are required.");
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put({ id, data: data.slice(0) });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to save audio asset."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Audio asset save was aborted."));
    });
  } finally { database.close(); }
}

export async function loadAudioAsset(id: string): Promise<ArrayBuffer | null> {
  if (!id) return null;
  const database = await openDatabase();
  try {
    return await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(id);
      request.onsuccess = () => {
        const result = request.result as { data?: unknown } | undefined;
        resolve(result?.data instanceof ArrayBuffer ? result.data : null);
      };
      request.onerror = () => reject(request.error ?? new Error("Unable to read audio asset."));
    });
  } finally { database.close(); }
}

export async function deleteAudioAsset(id: string): Promise<void> {
  if (!id || typeof indexedDB === "undefined") return;
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Unable to delete audio asset."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Audio asset deletion was aborted."));
    });
  } finally { database.close(); }
}
