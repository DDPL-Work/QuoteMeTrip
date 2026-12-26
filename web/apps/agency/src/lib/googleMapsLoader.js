/**
 * Google Maps JavaScript API Singleton Loader (Agency App).
 *
 * Ensures Google Maps JS API and Places library are loaded once
 * and shared across components.
 */

let loadPromise = null;
let authFailed = false;
const authFailureListeners = new Set();

if (typeof window !== 'undefined') {
  const originalAuthFailure = window.gm_authFailure;
  window.gm_authFailure = () => {
    authFailed = true;
    console.error(
      '[GoogleMapsLoader] Google Maps API authentication failed. Verify VITE_GOOGLE_MAPS_API_KEY in web/apps/agency/.env.',
    );
    authFailureListeners.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.error(err);
      }
    });
    if (typeof originalAuthFailure === 'function') {
      originalAuthFailure();
    }
  };
}

export function onGoogleMapsAuthFailure(callback) {
  authFailureListeners.add(callback);
  if (authFailed) {
    callback();
  }
  return () => authFailureListeners.delete(callback);
}

export function isGoogleMapsLoaded() {
  return typeof window !== 'undefined' && Boolean(window.google?.maps?.places);
}

export function loadGoogleMaps({
  apiKey = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_MAPS_API_KEY) || '',
  libraries = ['places'],
} = {}) {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Maps cannot be loaded in a non-browser environment.'));
  }

  if (isGoogleMapsLoaded()) {
    return Promise.resolve(window.google.maps);
  }

  if (!apiKey) {
    return Promise.reject(
      new Error('Google Maps API key is missing. Set VITE_GOOGLE_MAPS_API_KEY in web/apps/agency/.env.'),
    );
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise((resolve, reject) => {
    const existingScript = document.getElementById('google-maps-js-api');
    if (existingScript) {
      if (window.google?.maps?.places) {
        resolve(window.google.maps);
      } else {
        existingScript.addEventListener('load', () => resolve(window.google.maps));
        existingScript.addEventListener('error', (err) => {
          loadPromise = null;
          reject(err);
        });
      }
      return;
    }

    const script = document.createElement('script');
    script.id = 'google-maps-js-api';
    script.async = true;
    script.defer = true;

    const callbackName = '__googleMapsInitCallbackAgency';
    window[callbackName] = async () => {
      delete window[callbackName];
      try {
        if (typeof window.google?.maps?.importLibrary === 'function') {
          await window.google.maps.importLibrary('places');
        }
        resolve(window.google.maps);
      } catch (err) {
        loadPromise = null;
        reject(err);
      }
    };

    const libs = libraries.length > 0 ? `&libraries=${libraries.join(',')}` : '';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey,
    )}${libs}&loading=async&callback=${callbackName}`;

    script.onerror = () => {
      delete window[callbackName];
      loadPromise = null;
      reject(new Error('Failed to load Google Maps script.'));
    };

    document.head.appendChild(script);
  });

  return loadPromise;
}
