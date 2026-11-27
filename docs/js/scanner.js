// QR scanning with the rear camera (S3, decision D24).
//
// Uses the browser's own BarcodeDetector where it reads QR codes (Chrome
// on Android), and otherwise the barcode-detector polyfill, which runs the
// ZXing decoder as WebAssembly (Safari on iPhone). The polyfill is pinned
// to an exact version. For offline working (M5) it will be served from
// this site rather than the CDN, so the service worker can cache it.

const POLYFILL_URL = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.3/dist/es/ponyfill.js';

let detectorPromise;

/**
 * Returns a QR detector and says which kind it is.
 * @returns {Promise<{ detector: { detect(source: CanvasImageSource): Promise<{rawValue: string}[]> }, kind: string }>}
 */
export function getDetector() {
  detectorPromise ??= (async () => {
    if ('BarcodeDetector' in window) {
      try {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        if (formats.includes('qr_code')) {
          return { detector: new window.BarcodeDetector({ formats: ['qr_code'] }), kind: 'built in' };
        }
      } catch {
        // Fall through to the polyfill.
      }
    }
    const { BarcodeDetector } = await import(POLYFILL_URL);
    return { detector: new BarcodeDetector({ formats: ['qr_code'] }), kind: 'polyfill' };
  })();
  return detectorPromise;
}

/**
 * Opens the rear camera into a <video> element and reports each QR code
 * read. The same code is not reported again until it has been out of view
 * for a moment, so holding a code to the camera gives one read.
 *
 * @param {HTMLVideoElement} video
 * @param {(text: string) => void} onCode
 * @returns {Promise<{ stop(): void, torchAvailable: boolean, setTorch(on: boolean): Promise<boolean>, kind: string }>}
 */
export async function startScanner(video, onCode) {
  const [{ detector, kind }, stream] = await Promise.all([
    getDetector(),
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    }),
  ]);

  video.srcObject = stream;
  video.setAttribute('playsinline', ''); // keeps iPhone from going full screen
  video.muted = true;
  await video.play();

  const track = stream.getVideoTracks()[0];
  const caps = track.getCapabilities?.() ?? {};
  const torchAvailable = 'torch' in caps;

  let running = true;
  let lastText = null;
  let lastSeen = 0;

  const loop = async () => {
    if (!running) return;
    if (video.readyState >= 2) {
      try {
        const codes = await detector.detect(video);
        const now = performance.now();
        if (codes.length) {
          const text = codes[0].rawValue;
          if (text !== lastText || now - lastSeen > 1500) onCode(text);
          lastText = text;
          lastSeen = now;
        }
      } catch {
        // A frame that cannot be read is simply skipped.
      }
    }
    if (running) setTimeout(loop, 120);
  };
  loop();

  return {
    kind,
    torchAvailable,
    // Resolves to whether the torch is now actually in the state asked for.
    async setTorch(on) {
      if (!torchAvailable) return false;
      try {
        await track.applyConstraints({ advanced: [{ torch: on }] });
      } catch {
        return false;
      }
      return track.getSettings().torch === on;
    },
    stop() {
      running = false;
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    },
  };
}
