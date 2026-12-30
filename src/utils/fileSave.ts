export interface DirectoryHandleLike {
  name: string;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob | string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
  queryPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<string>;
  requestPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<string>;
}

const DB_NAME = 'mpapcam_fs_db';
const STORE_NAME = 'handles';
const DIR_KEY = 'save_dir_handle';

function openHandleDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function persistDirectoryHandle(handle: DirectoryHandleLike | null): Promise<void> {
  const db = await openHandleDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (handle) store.put(handle, DIR_KEY);
      else store.delete(DIR_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadPersistedDirectoryHandle(): Promise<DirectoryHandleLike | null> {
  const db = await openHandleDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DIR_KEY);
      req.onsuccess = () => resolve((req.result as DirectoryHandleLike) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function isRunningInCrossOriginIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isNativeCapacitorPlatform(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeCapacitorPlatform()) return false;
  if (isRunningInCrossOriginIframe()) return false;
  return 'showDirectoryPicker' in window;
}

export async function pickSaveDirectory(): Promise<DirectoryHandleLike | null> {
  if (isRunningInCrossOriginIframe()) {
    throw new Error(
      'Pemilih folder diblokir di dalam pratinjau/iframe. Buka aplikasi langsung di browser atau gunakan mode Unduh Otomatis.'
    );
  }
  if (!('showDirectoryPicker' in window)) {
    throw new Error(
      'Browser HP ini belum mendukung pilih folder langsung. Gunakan mode Simpan Otomatis (folder Download HP).'
    );
  }
  const picker = (
    window as unknown as {
      showDirectoryPicker: (opts?: { mode?: string }) => Promise<DirectoryHandleLike>;
    }
  ).showDirectoryPicker;
  try {
    const handle = await picker({ mode: 'readwrite' });
    await persistDirectoryHandle(handle);
    return handle;
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') return null;
    throw new Error(
      'Tidak dapat mengakses folder ini di perangkat Anda. Gunakan folder Download atau mode Simpan Otomatis.'
    );
  }
}

export async function writeBlobToDirectory(
  dirHandle: DirectoryHandleLike,
  fileName: string,
  blob: Blob
): Promise<boolean> {
  try {
    if (dirHandle.queryPermission) {
      const status = await dirHandle.queryPermission({ mode: 'readwrite' });
      if (status !== 'granted' && dirHandle.requestPermission) {
        const req = await dirHandle.requestPermission({ mode: 'readwrite' });
        if (req !== 'granted') return false;
      }
    }
    const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca data gambar.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Mencoba menyimpan file langsung ke penyimpanan HP bila plugin Capacitor Filesystem tersedia.
 */
async function tryNativeCapacitorSave(
  blob: Blob,
  fileName: string
): Promise<{ saved: boolean; locationLabel?: string }> {
  if (!isNativeCapacitorPlatform()) return { saved: false };
  try {
    const cap = (
      window as unknown as {
        Capacitor?: {
          Plugins?: {
            Filesystem?: {
              writeFile: (opts: {
                path: string;
                data: string;
                directory: string;
                recursive?: boolean;
              }) => Promise<{ uri?: string }>;
            };
          };
        };
      }
    ).Capacitor;
    const fs = cap?.Plugins?.Filesystem;
    if (!fs || typeof fs.writeFile !== 'function') return { saved: false };

    const base64 = await blobToBase64(blob);
    const targets = [
      { dir: 'EXTERNAL_STORAGE', path: `DCIM/MpapCam/${fileName}`, label: 'DCIM/MpapCam' },
      { dir: 'DOCUMENTS', path: `MpapCam/${fileName}`, label: 'Documents/MpapCam' },
    ];
    for (const t of targets) {
      try {
        await fs.writeFile({
          path: t.path,
          data: base64,
          directory: t.dir,
          recursive: true,
        });
        return { saved: true, locationLabel: t.label };
      } catch {
        // try next directory
      }
    }
    return { saved: false };
  } catch {
    return { saved: false };
  }
}

export function triggerBrowserDownload(blob: Blob, fileName: string): boolean {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 60000);
    return true;
  } catch {
    return false;
  }
}

export interface SmartSaveResult {
  method: 'native' | 'folder' | 'download' | 'failed';
  locationLabel: string;
}

export async function saveBlobSmart(
  blob: Blob,
  fileName: string,
  dirHandle: DirectoryHandleLike | null
): Promise<SmartSaveResult> {
  // 1. Native Android/iOS Capacitor Filesystem (if plugin exists)
  const nativeRes = await tryNativeCapacitorSave(blob, fileName);
  if (nativeRes.saved) {
    return { method: 'native', locationLabel: nativeRes.locationLabel || 'Memori HP' };
  }

  // 2. Selected File System Access folder (desktop Chrome/Edge)
  if (dirHandle) {
    const ok = await writeBlobToDirectory(dirHandle, fileName, blob);
    if (ok) {
      return { method: 'folder', locationLabel: dirHandle.name };
    }
  }

  // 3. Standard browser download to phone Downloads folder
  const downloaded = triggerBrowserDownload(blob, fileName);
  if (downloaded) {
    return { method: 'download', locationLabel: 'Folder Download' };
  }

  return { method: 'failed', locationLabel: '' };
}

export async function shareBlobFile(
  blob: Blob,
  fileName: string,
  title: string,
  text?: string
): Promise<'shared' | 'unsupported' | 'cancelled'> {
  if (typeof navigator === 'undefined' || !navigator.share) {
    return 'unsupported';
  }
  const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
  if (navigator.canShare && !navigator.canShare({ files: [file] })) {
    return 'unsupported';
  }
  try {
    await navigator.share({ files: [file], title, text });
    return 'shared';
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}
