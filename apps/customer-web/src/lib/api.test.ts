import { describe, it, expect } from 'vitest';
import {
  clearSessionAuth,
  getSessionValue,
  getStoredSessionUser,
  resolveImageUrl,
  setSessionAuth,
} from '@/lib/api';
import { FIREBASE_APP_ID, FIREBASE_PROJECT_ID } from '@/lib/firebase';

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('Customer Web Storefront Helpers', () => {
  it('keeps local static Ruchi product images on frontend origin', () => {
    const resolved = resolveImageUrl('/images/ruchi/prod-turmeric.webp');
    expect(resolved).toBe('/images/ruchi/prod-turmeric.webp');
  });

  it('resolves relative backend API asset paths against backend origin', () => {
    const resolved = resolveImageUrl('/api/catalog-image/turmeric-haldi-powder.svg');
    expect(resolved).toContain('/api/catalog-image/turmeric-haldi-powder.svg');
  });

  it('preserves absolute URLs', () => {
    const url = 'https://cdn.example.com/item.png';
    expect(resolveImageUrl(url)).toBe(url);
  });

  it('persists session credentials in both sessionStorage and localStorage and hydrates new tabs', () => {
    const origWindow = (globalThis as any).window;
    const localStorage = makeMemoryStorage();
    const sessionStorage = makeMemoryStorage();
    (globalThis as any).window = {
      localStorage,
      sessionStorage,
      dispatchEvent: () => true,
    };
    (globalThis as any).Event = class {
      constructor(public type: string) {}
    };

    try {
      setSessionAuth({
        accessToken: 'acc-123',
        refreshToken: 'ref-456',
        user: { id: 'u1', email: 'shopper@gmail.com', fullName: 'Shopper' },
      });
      expect(getSessionValue('ruchi_access_token')).toBe('acc-123');
      expect(getStoredSessionUser()?.email).toBe('shopper@gmail.com');

      // Simulate new tab where sessionStorage starts empty while localStorage remains populated
      sessionStorage.clear();
      expect(getSessionValue('ruchi_refresh_token')).toBe('ref-456');
      expect(sessionStorage.getItem('ruchi_refresh_token')).toBe('ref-456');

      clearSessionAuth();
      expect(getSessionValue('ruchi_access_token')).toBeNull();
      expect(getStoredSessionUser()).toBeNull();
    } finally {
      (globalThis as any).window = origWindow;
    }
  });

  it('handles missing/unsafe image URLs gracefully and exposes ruchifoofline Firebase config', () => {
    expect(resolveImageUrl(null)).toBe('/images/ruchi/cat-all-products.webp');
    expect(resolveImageUrl(undefined)).toBe('/images/ruchi/cat-all-products.webp');
    expect(resolveImageUrl('javascript:alert(1)')).toBe('/images/ruchi/cat-all-products.webp');
    expect(FIREBASE_PROJECT_ID).toBe('ruchifoofline');
    expect(FIREBASE_APP_ID).toBe('1:563021969481:web:3a6ebf6b9014954966a798');
  });
});
