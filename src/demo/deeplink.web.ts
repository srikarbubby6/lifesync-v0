/**
 * Web demo: the demo page opens a journey with ?go=chat (or upcoming, settings, time-zone).
 * Once the visitor is signed in and set up, the app opens that screen, the same way a tap would.
 */
import { useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';

const ROUTES: Record<string, string> = { chat: '/chat', upcoming: '/upcoming', settings: '/settings', 'time-zone': '/time-zone' };
const initial = (() => {
  try {
    return new URLSearchParams(window.location.search).get('go');
  } catch {
    return null;
  }
})();

export function useDemoDeepLink(ready: boolean): void {
  const router = useRouter();
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current || !initial || !ROUTES[initial]) return;
    done.current = true;
    const target = ROUTES[initial];
    const t = setTimeout(() => {
      if (target === '/time-zone') {
        router.navigate('/settings');
        setTimeout(() => router.push('/time-zone'), 300);
      } else router.navigate(target as never);
    }, 300);
    return () => clearTimeout(t);
  }, [ready, router]);
}
