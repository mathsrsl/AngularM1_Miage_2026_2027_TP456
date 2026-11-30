import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';

if (typeof document === 'undefined') {
  const fakeElement: any = {
    setAttribute: () => {},
    getAttribute: () => null,
    appendChild: () => fakeElement,
    removeChild: () => fakeElement,
    style: {},
  };

  const fakeDoc: any = {
    createElement: () => fakeElement,
    createComment: () => fakeElement,
    createTextNode: () => fakeElement,
    querySelector: () => null,
    querySelectorAll: () => [],
    head: fakeElement,
    body: fakeElement,
    nodeType: 9,
  };

  (globalThis as any).document = fakeDoc;
  (globalThis as any).window = globalThis;
}

// Some Angular Material utilities detect browser event options during import.
// The component tests use the lightweight fake window above, so provide the two
// window methods that this feature check calls.
if (typeof (globalThis as any).addEventListener !== 'function') {
  (globalThis as any).addEventListener = () => {};
}
if (typeof (globalThis as any).removeEventListener !== 'function') {
  (globalThis as any).removeEventListener = () => {};
}

class LocalStorageMock {
  private store: Record<string, string> = {};
  getItem(key: string): string | null {
    return this.store[key] ?? null;
  }
  setItem(key: string, value: string): void {
    this.store[key] = String(value);
  }
  removeItem(key: string): void {
    delete this.store[key];
  }
  clear(): void {
    this.store = {};
  }
}

Object.defineProperty(globalThis, 'localStorage', {
  value: new LocalStorageMock(),
  writable: true,
  configurable: true,
});

try {
  getTestBed().initTestEnvironment(
    BrowserTestingModule,
    platformBrowserTesting(),
    { teardown: { destroyAfterEach: false } }
  );
} catch {
  // déjà initialisé
}
