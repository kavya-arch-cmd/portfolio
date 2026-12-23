import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { DESTINATIONS, DESTINATION_BY_ID, type DestinationId } from './content/destinations';
import { ContentPanel, type PanelId } from './ui/ContentPanel';
import { Header } from './ui/Header';
import { Loader, SceneBoundary } from './ui/Loader';
import { Notices, NoWebGL } from './ui/Notices';
import { SoundToggle, useSound } from './ui/Sound';
import { usePages } from './ui/usePages';
import { useReducedMotion } from './ui/useReducedMotion';
import { detectWebGL } from './ui/webgl';
import type { DriveRequest } from './world/Car';
import { RESET_VIEW_EVENT } from './world/events';

// The 3D world (three.js) is its own download, so the page shell and menu appear at once.
const World = lazy(() => import('./world/World'));

const TOUCH = window.matchMedia?.('(pointer: coarse)').matches ?? false;
/** Checked once, before three.js downloads. */
const WEBGL = detectWebGL();

export default function App() {
  const reducedMotion = useReducedMotion();
  const [request, setRequest] = useState<DriveRequest | null>(null);
  const [driving, setDriving] = useState<DestinationId | null>(null);
  const [focus, setFocus] = useState<{ id: DestinationId; nonce: number } | null>(null);
  const location = useRef<DestinationId | null>(null);
  const drivingRef = useRef(false);
  const openTimer = useRef<number | undefined>(undefined);
  const cancelOpen = useCallback(() => window.clearTimeout(openTimer.current), []);
  const { panel, open: openPage, close: closePanel } = usePages(cancelOpen);
  const openPanel = useCallback(
    (id: PanelId) => {
      cancelOpen(); // a page chosen by hand wins over the one about to open on arrival
      openPage(id);
    },
    [cancelOpen, openPage],
  );
  // Someone who follows a direct link sees that page only; the 3D world downloads when they go to it.
  const [worldWanted, setWorldWanted] = useState(panel === null);
  useEffect(() => {
    if (panel === null) setWorldWanted(true);
  }, [panel]);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;
  // No 3D (unsupported, or the scene failed): destinations open directly as pages.
  const [noScene, setNoScene] = useState(WEBGL === 'none');
  const noSceneRef = useRef(noScene);
  noSceneRef.current = noScene;
  const sound = useSound();
  const onSceneFail = useCallback(() => {
    setNoScene(true);
    setReady(true);
    drivingRef.current = false;
    setDriving(null);
  }, []);
  useEffect(() => {
    if (WEBGL === 'none') setReady(true);
  }, []);

  const select = useCallback((id: DestinationId) => {
    if (noSceneRef.current) {
      openPanel(id);
      return;
    }
    if (drivingRef.current) return; // never overlap journeys
    cancelOpen();
    if (location.current === id || reducedRef.current) {
      // Already there, or no driving under reduced motion: straight to the page.
      if (location.current !== id) {
        setRequest({ id, nonce: performance.now() });
        setFocus({ id, nonce: performance.now() });
        location.current = id;
      }
      openPanel(id);
      return;
    }
    closePanel();
    drivingRef.current = true;
    setDriving(id);
    setRequest({ id, nonce: performance.now() });
  }, [cancelOpen, closePanel, openPanel]);

  const arrive = useCallback((id: DestinationId) => {
    if (!drivingRef.current) return; // reduced motion: select() has already opened the page
    drivingRef.current = false;
    location.current = id;
    setDriving(null);
    // Let the camera glide to the destination before the page opens.
    setFocus({ id, nonce: performance.now() });
    cancelOpen();
    openTimer.current = window.setTimeout(() => openPanel(id), reducedRef.current ? 0 : 1400);
  }, [cancelOpen, openPanel]);

  useEffect(() => {
    document.body.style.cursor = '';
  }, [panel]);

  const status = driving
    ? `Driving to ${DESTINATION_BY_ID[driving].title}…`
    : TOUCH
      ? 'Tap a signboard to drive there. Drag to move, pinch to zoom.'
      : 'Choose a signboard — the car will drive you there. Drag to rotate, scroll to zoom.';

  const idx = panel && panel !== 'resume' && panel !== 'contact' && panel !== 'overview'
    ? DESTINATIONS.findIndex((d) => d.id === panel)
    : -1;
  const next = idx >= 0 ? DESTINATIONS[(idx + 1) % DESTINATIONS.length] : null;

  return (
    <div className="app">
      <Header onSelect={select} onOpen={openPanel} driving={driving !== null} />
      <main className="stage" aria-label="Miniature road world">
        <div className="stage__canvas" role="img" aria-label="An isometric miniature world: a red SUV on a winding road that links five portfolio destinations. Use the Destinations menu to travel.">
          {WEBGL === 'none' ? (
            <NoWebGL onSelect={select} />
          ) : worldWanted && (
            <SceneBoundary onFail={onSceneFail} fallback={<NoWebGL onSelect={select} />}>
              <Suspense fallback={null}>
                <World
                  focusId={focus}
                  request={request}
                  reducedMotion={reducedMotion}
                  driving={driving !== null}
                  onSelect={select}
                  onArrive={arrive}
                  onReady={onReady}
                  paused={panel !== null}
                />
              </Suspense>
            </SceneBoundary>
          )}
        </div>
        <Loader done={ready} />
        <button type="button" className="quick-view-fab" onClick={() => openPanel('overview')}>
          Quick view
        </button>
        {!noScene && (
          <>
            <Notices slow={WEBGL === 'slow'} reducedMotion={reducedMotion} />
            <p className="status" aria-live="polite">
              {status}
            </p>
            <div className="stage-controls">
              <SoundToggle on={sound.on} onToggle={sound.toggle} />
              <button className="reset-view" onClick={() => window.dispatchEvent(new Event(RESET_VIEW_EVENT))}>
                Reset view
              </button>
            </div>
          </>
        )}
        {noScene && (
          <div className="stage-controls">
            <SoundToggle on={sound.on} onToggle={sound.toggle} />
          </div>
        )}
      </main>
      {panel && (
        <ContentPanel
          id={panel}
          onClose={closePanel}
          next={next}
          onNext={select}
          onOpen={openPanel}
          sound={sound}
        />
      )}
    </div>
  );
}
