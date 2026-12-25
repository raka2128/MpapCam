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

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickSaveDirectory(): Promise<DirectoryHandleLike | null> {
  if (!isFileSystemAccessSupported()) return null;
  const picker = (
    window as unknown as {
      showDirectoryPicker: (opts?: { mode?: string }) => Promise<DirectoryHandleLike>;
    }
  ).showDirectoryPicker;
  try {
    return await picker({ mode: 'readwrite' });
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') return null;
    throw err;
  }
}

export async function writeBlobToDirectory(
  dirHandle: DirectoryHandleLike,
  fileName: string,
  blob: Blob
): Promise<boolean> {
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
}

export function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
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
