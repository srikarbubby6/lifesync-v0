/**
 * Web demo: there is no keystore in a browser, so the demo's sign-in is kept in localStorage.
 * The demo uses test sign-in only (no real accounts or passwords), so nothing sensitive is stored.
 */
const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

export const chunkedSecureStorage = {
  async getItem(key: string): Promise<string | null> {
    return get(`lifesync-demo:${key}`);
  },
  async setItem(key: string, value: string): Promise<void> {
    try {
      localStorage.setItem(`lifesync-demo:${key}`, value);
    } catch {}
  },
  async removeItem(key: string): Promise<void> {
    try {
      localStorage.removeItem(`lifesync-demo:${key}`);
    } catch {}
  },
};
