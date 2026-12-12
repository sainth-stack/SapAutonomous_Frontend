/**
 * Keep API traffic harder to inspect from the browser.
 * Blocks common DevTools / view-source entry points and covers the page
 * when developer tools are detected.
 */
export function protectNetworkInspect() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__sapNetworkInspectProtected) return;
  window.__sapNetworkInspectProtected = true;

  const stopEvent = (event) => {
    event.preventDefault();
    event.stopPropagation();
    return false;
  };

  document.addEventListener('contextmenu', stopEvent);

  document.addEventListener(
    'keydown',
    (event) => {
      const key = String(event.key || '').toLowerCase();
      const ctrlOrMeta = event.ctrlKey || event.metaKey;
      const shift = event.shiftKey;
      const alt = event.altKey;

      if (key === 'f12') {
        stopEvent(event);
        return;
      }
      if (ctrlOrMeta && shift && ['i', 'j', 'c', 'k', 'e'].includes(key)) {
        stopEvent(event);
        return;
      }
      if (ctrlOrMeta && key === 'u') {
        stopEvent(event);
        return;
      }
      if (event.metaKey && alt && ['i', 'j', 'c', 'u'].includes(key)) {
        stopEvent(event);
      }
    },
    true
  );

  const overlayId = 'network-inspect-block';

  const showBlock = () => {
    if (document.getElementById(overlayId)) return;
    const overlay = document.createElement('div');
    overlay.id = overlayId;
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-label', 'Inspection disabled');
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'background:#0f172a',
      'color:#f8fafc',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'font:16px/1.4 sans-serif',
      'text-align:center',
      'padding:24px',
    ].join(';');
    overlay.textContent = 'Developer tools are disabled on this site.';
    document.body.appendChild(overlay);
  };

  const hideBlock = () => {
    document.getElementById(overlayId)?.remove();
  };

  const toolsLookOpen = () => {
    if (!window.outerWidth || !window.outerHeight) return false;
    const widthGap = Math.abs(window.outerWidth - window.innerWidth);
    const heightGap = Math.abs(window.outerHeight - window.innerHeight);
    return widthGap > 180 || heightGap > 180;
  };

  const debuggerPaused = () => {
    const started = performance.now();
    // When DevTools is open this pause is measurable.
    // eslint-disable-next-line no-debugger
    debugger;
    return performance.now() - started > 120;
  };

  window.setInterval(() => {
    if (debuggerPaused() || toolsLookOpen()) showBlock();
    else hideBlock();
  }, 900);
}
