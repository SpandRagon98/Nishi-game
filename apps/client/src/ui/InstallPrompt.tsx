import { useEffect, useState } from 'react';
import { TOUCH } from '../game/input';

/** Chrome on Android offers the install itself; it has to be caught as the page loads */
type InstallEvent = Event & { prompt: () => Promise<void> };
let offer: InstallEvent | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e as InstallEvent;
  dispatchEvent(new Event('nishi-installable'));
});

const installed = () =>
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * Phones, in a browser tab: once a visit, offer to put NISHI on the home screen (full screen, sideways,
 * no browser bars). Android installs with a tap; an iPhone has no install button for web apps, so it is
 * told where Safari keeps "Add to Home Screen".
 */
export function InstallPrompt() {
  const [open, setOpen] = useState(() => TOUCH && !installed() && !sessionStorage.getItem('nishi-install'));
  const [can, setCan] = useState(() => !!offer);
  useEffect(() => {
    const f = () => setCan(true);
    addEventListener('nishi-installable', f);
    return () => removeEventListener('nishi-installable', f);
  }, []);
  if (!open) return null;
  const close = () => {
    sessionStorage.setItem('nishi-install', '1');
    setOpen(false);
  };
  const install = async () => {
    await offer?.prompt();
    offer = null;
    close();
  };
  return (
    <div className="install" role="dialog" aria-modal="true" aria-label="Install NISHI">
      <div className="install-card">
        <div className="install-bn">নিশি</div>
        <h2>Play NISHI as an app</h2>
        <p>Full screen and sideways, with no browser bars in the way.</p>
        {can ? (
          <button className="install-go" onClick={() => void install()}>
            Install
          </button>
        ) : iphone ? (
          <p className="install-how">
            In Safari, tap <b>Share</b> (the square with the arrow), then <b>Add to Home Screen</b>.
          </p>
        ) : (
          <p className="install-how">
            Open the browser menu <b>⋮</b>, then <b>Install app</b> or <b>Add to Home screen</b>.
          </p>
        )}
        <button className="install-skip" onClick={close}>
          Play in the browser
        </button>
      </div>
    </div>
  );
}
