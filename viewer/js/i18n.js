/**
 * Bilingual dictionary (ES / EN) for Mundo Mágico AR Viewer.
 */

export const MESSAGES = {
  es: {
    institution: 'Museo de Arte La Aldea Mágica · La Casa del Duende',
    welcomeLead:
      'Apunta la cámara hacia los marcadores de la colección para activar el video en realidad aumentada o en modo videoguía, directamente en tu navegador.',
    loadingCatalog: 'Cargando colección…',
    catalogReady: (count) => `${count} estaciones listas para reconocimiento`,
    catalogPreview: (count) => `Vista previa de AR Studio · ${count} estaciones`,
    collectionLabel: 'Colección activa',
    playbackModeLabel: 'Modo de reproducción',
    modeAr: 'Realidad aumentada',
    modeArDesc: 'Video anclado sobre la obra',
    modeVideoguide: 'Videoguía',
    modeVideoguideDesc: 'Pantalla completa al reconocer',
    startExperience: 'Comenzar experiencia',
    accessibleMode: 'Galería sin cámara (accesible)',
    privacyNote:
      'Sin aplicaciones ni registro. La cámara se procesa localmente en tu dispositivo y nunca se envían imágenes a servidores.',
    openStudio: 'AR Studio',
    openDemo: 'Marcadores imprimibles',
    projectPortal: 'Inicio',
    initializingCamera: 'Iniciando cámara y motor de reconocimiento…',
    scanningPrompt: 'Apunta la cámara hacia un marcador de la colección',
    artworkRecognized: 'Estación reconocida',
    tapToPlay: 'Tocar para reproducir video',
    unmute: 'Activar sonido',
    mute: 'Silenciar',
    pause: 'Pausar',
    play: 'Reproducir',
    subtitles: 'Subtítulos',
    artworkInfo: 'Ficha',
    watchAccessible: 'Abrir en galería accesible',
    vgBadge: 'Modo Videoguía',
    vgResumeScan: 'Seguir recorriendo',
    vgEnableSound: 'Activar sonido',
    accessibleEyebrow: 'Galería accesible · Sin cámara',
    accessibleHeading: 'Estaciones de la colección',
    retry: 'Intentar nuevamente',
    openAccessibleFallback: 'Abrir galería accesible',
    backToStart: 'Volver al inicio',
    errHttpsTitle: 'Se requiere conexión segura (HTTPS)',
    errHttpsMsg:
      'Los navegadores móviles bloquean la cámara si la página no se abre mediante HTTPS (o localhost).',
    errHttpsHint:
      'Abre esta experiencia desde GitHub Pages (https://) o explora la galería sin cámara.',
    errPermissionTitle: 'Permiso de cámara denegado',
    errPermissionMsg:
      'Para reconocer los marcadores necesitamos acceso temporal a la cámara trasera de tu teléfono.',
    errPermissionHint:
      'En iPhone (Safari) o Android (Chrome), permite el acceso a la cámara en los ajustes del sitio y vuelve a intentar.',
    errNoCameraTitle: 'Cámara no disponible',
    errNoCameraMsg:
      'No detectamos una cámara compatible o está siendo utilizada por otra aplicación.',
    errNoCameraHint:
      'Cierra otras aplicaciones que usen la cámara o continúa en la galería sin cámara.',
    errCatalogTitle: 'No se pudo cargar la colección',
    errCatalogMsg: 'Verifica tu conexión a internet e intenta recargar la página.',
    errCatalogHint: 'Comprueba que el catálogo JSON y el archivo .mind estén publicados.',
    errTrackingTitle: 'Error al iniciar el reconocimiento',
    errTrackingMsg: 'El motor de reconocimiento no pudo inicializarse en este dispositivo.',
    errTrackingHint: 'Recarga la página, cierra otras pestañas pesadas o usa la galería sin cámara.',
  },
  en: {
    institution: 'La Aldea Mágica Art Museum · La Casa del Duende',
    welcomeLead:
      'Point your camera at the exhibition markers to launch videos in spatial augmented reality or fullscreen video-guide mode, directly in your browser.',
    loadingCatalog: 'Loading collection…',
    catalogReady: (count) => `${count} stations ready for recognition`,
    catalogPreview: (count) => `AR Studio Preview · ${count} stations`,
    collectionLabel: 'Active collection',
    playbackModeLabel: 'Playback mode',
    modeAr: 'Augmented Reality',
    modeArDesc: 'Video anchored on artwork',
    modeVideoguide: 'Video Guide',
    modeVideoguideDesc: 'Fullscreen player on detect',
    startExperience: 'Start experience',
    accessibleMode: 'No-camera gallery (accessible)',
    privacyNote:
      'No app install or sign-up. Camera frames are processed locally on your device and never uploaded to servers.',
    openStudio: 'AR Studio',
    openDemo: 'Printable markers',
    projectPortal: 'Home',
    initializingCamera: 'Starting camera and recognition engine…',
    scanningPrompt: 'Point your camera at an exhibition marker',
    artworkRecognized: 'Station recognized',
    tapToPlay: 'Tap to play video',
    unmute: 'Enable sound',
    mute: 'Mute',
    pause: 'Pause',
    play: 'Play',
    subtitles: 'Subtitles',
    artworkInfo: 'Info',
    watchAccessible: 'Open in accessible gallery',
    vgBadge: 'Video Guide Mode',
    vgResumeScan: 'Keep exploring',
    vgEnableSound: 'Enable sound',
    accessibleEyebrow: 'Accessible gallery · No camera',
    accessibleHeading: 'Collection stations',
    retry: 'Try again',
    openAccessibleFallback: 'Open accessible gallery',
    backToStart: 'Back to start',
    errHttpsTitle: 'Secure connection (HTTPS) required',
    errHttpsMsg: 'Mobile browsers require HTTPS (or localhost) to access the camera.',
    errHttpsHint: 'Open this experience over HTTPS or continue in the no-camera gallery.',
    errPermissionTitle: 'Camera permission denied',
    errPermissionMsg: 'We need temporary access to your rear camera to recognize the markers.',
    errPermissionHint: 'In iOS Safari or Android Chrome, allow Camera access in site settings and retry.',
    errNoCameraTitle: 'Camera unavailable',
    errNoCameraMsg: 'No compatible camera was found, or another app is currently using it.',
    errNoCameraHint: 'Close other camera apps and retry, or explore the no-camera gallery.',
    errCatalogTitle: 'Could not load collection',
    errCatalogMsg: 'Please check your internet connection and try again.',
    errCatalogHint: 'Verify that the collection catalog JSON and compiled .mind file exist.',
    errTrackingTitle: 'Unable to start recognition',
    errTrackingMsg: 'The image tracking engine could not initialize on this device.',
    errTrackingHint: 'Refresh the page, close heavy tabs, or use the no-camera gallery.',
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
