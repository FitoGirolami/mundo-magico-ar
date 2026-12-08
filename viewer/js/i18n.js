/**
 * Bilingual dictionary (ES / EN) for Mundo Mágico AR Viewer.
 */

export const MESSAGES = {
  es: {
    institution: 'Museo de Arte La Aldea Mágica',
    welcomeLead:
      'Apunta la cámara hacia las obras de la exposición para descubrir sus capas audiovisuales en realidad aumentada, directamente en tu navegador.',
    loadingCatalog: 'Cargando catálogo de la exposición…',
    catalogReady: (count) => `${count} obras listas para reconocimiento AR`,
    catalogPreview: (count) => `Vista previa de AR Studio · ${count} obras`,
    startExperience: 'Comenzar experiencia',
    accessibleMode: 'Modo accesible (sin cámara)',
    privacyNote:
      'Sin descargas ni registro. La cámara se procesa localmente en tu teléfono y nunca se envían imágenes a servidores.',
    openStudio: 'AR Studio (Curaduría)',
    projectPortal: 'Inicio',
    initializingCamera: 'Iniciando cámara y motor de reconocimiento…',
    scanningPrompt: 'Apunta hacia una obra para activar la realidad aumentada',
    artworkRecognized: 'Obra reconocida',
    tapToPlay: 'Tocar para reproducir video',
    unmute: 'Activar sonido',
    mute: 'Silenciar',
    pause: 'Pausar',
    play: 'Reproducir',
    subtitles: 'Subtítulos',
    artworkInfo: 'Ficha',
    watchAccessible: 'Ver en modo accesible',
    accessibleEyebrow: 'Modo accesible · Reproducción convencional',
    accessibleHeading: 'Galería de obras de la exposición',
    retry: 'Intentar nuevamente',
    openAccessibleFallback: 'Abrir modo accesible',
    backToStart: 'Volver al inicio',
    errHttpsTitle: 'Se requiere conexión segura (HTTPS)',
    errHttpsMsg:
      'Los navegadores móviles bloquean el acceso a la cámara cuando el sitio no se abre mediante HTTPS (o localhost).',
    errHttpsHint:
      'Abre esta experiencia desde GitHub Pages (https://) o usa el modo accesible sin cámara.',
    errPermissionTitle: 'Permiso de cámara denegado',
    errPermissionMsg:
      'Para reconocer las obras físicas necesitamos acceso temporal a la cámara trasera de tu dispositivo.',
    errPermissionHint:
      'En Safari (iOS) o Chrome (Android), toca el ícono del candado o «aA» en la barra de dirección, permite el acceso a la cámara y vuelve a intentar.',
    errNoCameraTitle: 'Cámara no disponible',
    errNoCameraMsg:
      'No detectamos una cámara compatible o está siendo utilizada por otra aplicación.',
    errNoCameraHint:
      'Cierra otras aplicaciones que usen la cámara o continúa en el modo accesible.',
    errCatalogTitle: 'No se pudo cargar el catálogo',
    errCatalogMsg:
      'Verifica tu conexión a internet e intenta recargar la página.',
    errCatalogHint:
      'Asegúrate de que el archivo data/catalog.json y el archivo .mind estén publicados correctamente.',
    errTrackingTitle: 'Error al iniciar la realidad aumentada',
    errTrackingMsg:
      'El motor de reconocimiento no pudo inicializarse en este dispositivo.',
    errTrackingHint:
      'Prueba recargar la página, cerrar otras pestañas pesadas o utilizar el modo accesible.',
  },
  en: {
    institution: 'La Aldea Mágica Art Museum',
    welcomeLead:
      'Point your camera at the exhibition artworks to reveal their spatial audiovisual layers in augmented reality, directly in your browser.',
    loadingCatalog: 'Loading exhibition catalog…',
    catalogReady: (count) => `${count} artworks ready for AR tracking`,
    catalogPreview: (count) => `AR Studio Preview · ${count} artworks`,
    startExperience: 'Start experience',
    accessibleMode: 'Accessible mode (no camera)',
    privacyNote:
      'No app install or sign-up. Camera frames are processed locally on your device and never uploaded to servers.',
    openStudio: 'AR Studio (Curator)',
    projectPortal: 'Home',
    initializingCamera: 'Starting camera and image tracking engine…',
    scanningPrompt: 'Point your camera at an artwork to activate AR',
    artworkRecognized: 'Artwork recognized',
    tapToPlay: 'Tap to play video',
    unmute: 'Enable sound',
    mute: 'Mute',
    pause: 'Pause',
    play: 'Play',
    subtitles: 'Subtitles',
    artworkInfo: 'Info',
    watchAccessible: 'Watch in accessible mode',
    accessibleEyebrow: 'Accessible mode · Standard playback',
    accessibleHeading: 'Exhibition artwork gallery',
    retry: 'Try again',
    openAccessibleFallback: 'Open accessible mode',
    backToStart: 'Back to start',
    errHttpsTitle: 'Secure connection (HTTPS) required',
    errHttpsMsg:
      'Mobile browsers require HTTPS (or localhost) to grant camera access for WebAR.',
    errHttpsHint:
      'Open this page via GitHub Pages (https://) or continue in accessible mode without camera.',
    errPermissionTitle: 'Camera permission denied',
    errPermissionMsg:
      'We need temporary access to your rear camera to recognize the physical artworks.',
    errPermissionHint:
      'In iOS Safari or Android Chrome, open site settings from the address bar, allow Camera access, and retry.',
    errNoCameraTitle: 'Camera unavailable',
    errNoCameraMsg:
      'No compatible camera was found, or another application is currently using it.',
    errNoCameraHint:
      'Close other camera apps and retry, or explore all artworks in accessible mode.',
    errCatalogTitle: 'Could not load catalog',
    errCatalogMsg:
      'Please check your internet connection and try again.',
    errCatalogHint:
      'Verify that data/catalog.json and the compiled .mind target file are available.',
    errTrackingTitle: 'Unable to start augmented reality',
    errTrackingMsg:
      'The image tracking engine could not initialize on this device.',
    errTrackingHint:
      'Try refreshing the page, closing heavy background tabs, or opening accessible mode.',
  },
};

export function detectInitialLanguage(defaultLang = 'es') {
  const params = new URLSearchParams(window.location.search);
  const queryLang = params.get('lang');
  if (queryLang === 'es' || queryLang === 'en') return queryLang;

  const saved = localStorage.getItem('mmar_lang');
  if (saved === 'es' || saved === 'en') return saved;

  const nav = (navigator.language || '').toLowerCase();
  if (nav.startsWith('en')) return 'en';
  if (nav.startsWith('es')) return 'es';
  return defaultLang;
}

export function t(lang, key, ...args) {
  const dict = MESSAGES[lang] || MESSAGES.es;
  const val = dict[key] ?? MESSAGES.es[key] ?? key;
  return typeof val === 'function' ? val(...args) : val;
}

export function localizedText(field, lang = 'es') {
  if (!field) return '';
  if (typeof field === 'string') return field;
  return field[lang] || field.es || field.en || '';
}

export function applyStaticTranslations(lang) {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) {
      el.textContent = t(lang, key);
    }
  });
}
