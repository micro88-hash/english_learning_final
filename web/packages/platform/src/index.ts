/** What differs between the browser and the PC version, and where the content pack is. */

export interface DesktopBridge {
  readonly version: string;
  saveFile(name: string, bytes: Uint8Array): Promise<boolean>;
  openFile(extensions: string[]): Promise<{ name: string; bytes: Uint8Array } | null>;
}
declare global { interface Window { lolaDesktop?: DesktopBridge } }

export interface Platform {
  readonly kind: 'web' | 'desktop';
  /** Lets the user save a file. Resolves to false when it was cancelled. */
  saveFile(name: string, bytes: Uint8Array): Promise<boolean>;
  openFile(extensions: string[]): Promise<{ name: string; bytes: Uint8Array } | null>;
}

const web: Platform = {
  kind: 'web',
  async saveFile(name, bytes) {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  },
  openFile(extensions) {
    return new Promise((resolve) => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: extensions.map((e) => `.${e}`).join(',') });
      input.onchange = async () => {
        const file = input.files?.[0];
        resolve(file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null);
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  },
};

const bridge = typeof window === 'undefined' ? undefined : window.lolaDesktop;
export const platform: Platform = bridge
  ? { kind: 'desktop', saveFile: (n, b) => bridge.saveFile(n, b), openFile: (e) => bridge.openFile(e) }
  : web;

export * from './content.ts';
export * from './files.ts';
export * from './offline.ts';
