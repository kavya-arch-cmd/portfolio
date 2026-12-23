import { useCallback, useEffect, useRef, useState } from 'react';
import { HOME_TITLE, ROUTES, routeForPath } from '../content/routes';
import type { PanelId } from './ContentPanel';

/** Kept in each history entry: how many steps back the world is, or null if it was never opened. */
interface PageState {
  toWorld: number | null;
}

const stepsToWorld = () => (window.history.state as PageState | null)?.toWorld ?? null;
const here = () => routeForPath(window.location.pathname)?.id ?? null;

/**
 * Which full-screen page is open, kept in step with the address bar: every page has its own
 * link, and the browser's Back button returns to the world instead of leaving the site.
 */
export function usePages(onNavigate: () => void) {
  const [panel, setPanel] = useState<PanelId | null>(here);
  const panelRef = useRef(panel);
  const show = useCallback((id: PanelId | null) => {
    panelRef.current = id;
    setPanel(id);
  }, []);

  const open = useCallback(
    (id: PanelId) => {
      if (panelRef.current === id) return;
      const steps = stepsToWorld();
      const state: PageState = { toWorld: steps === null ? null : steps + 1 };
      window.history.pushState(state, '', ROUTES.find((r) => r.id === id)!.path);
      show(id);
    },
    [show],
  );

  /** Back to the world, from however many pages deep. */
  const close = useCallback(() => {
    if (panelRef.current === null) return;
    const steps = stepsToWorld();
    show(null);
    if (steps) window.history.go(-steps);
    else window.history.replaceState({ toWorld: 0 } satisfies PageState, '', '/');
  }, [show]);

  useEffect(() => {
    // Tidy the address we arrived on (trailing slash, capitals, unknown page).
    const route = routeForPath(window.location.pathname);
    const state = (window.history.state as PageState | null) ?? { toWorld: route ? null : 0 };
    window.history.replaceState(state, '', (route?.path ?? '/') + window.location.search + window.location.hash);
    const onPop = () => {
      onNavigate();
      show(here());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [onNavigate, show]);

  useEffect(() => {
    document.title = ROUTES.find((r) => r.id === panel)?.title ?? HOME_TITLE;
  }, [panel]);

  return { panel, open, close };
}
