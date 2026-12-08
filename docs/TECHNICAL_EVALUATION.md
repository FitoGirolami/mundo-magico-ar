# Evaluación Técnica de Referencias y Dependencias — Mundo Mágico AR

## 1. Evaluación de repositorios de referencia

| Referencia | Estado verificado | Licencia | Evaluación técnica |
| :--- | :--- | :--- | :--- |
| `hiukim/mind-ar-js` | Público activo | **MIT** | Núcleo adoptado (`mind-ar@1.2.5`). Proporciona tracking de múltiples imágenes en cliente (TensorFlow.js/WebGL), eventos `onTargetFound`/`onTargetLost`, filtro One Euro (`filterMinCF`, `filterBeta`), tolerancia a pérdidas (`missTolerance`), y compilador `.mind` (`Compiler`). |
| `hiukim.github.io/mind-ar-js-doc/` | Documentación oficial | MIT | Referencia primaria para la integración ES Modules (`mindar-image-three.prod.js`), sistema de coordenadas normalizadas (ancho del objetivo = `1.0`, alto = `1 / aspectRatio`) y flujo de compilación offline/navegador. |
| `hiukim.github.io/mind-ar-js-doc/tools/compile/` | Herramienta oficial | MIT | Valida el formato binario `.mind`. Su lógica se replicó de forma independiente mediante la API pública `Compiler` de `mind-ar@1.2.5` dentro de `/studio/` para no depender de herramientas externas. |
| `InfinityBrainNetworks/Web-AR-Museum` | Público | **Sin licencia explícita (`None`)** | Estudiado solo a nivel conceptual (flujo MindAR + Three.js para superposición de video). **No se copió código** debido a la ausencia de licencia permisiva. |
| `InfinityBrainNetworks/web-ar-museum-guide` | Público | **Sin licencia explícita (`None`)** | Estudiado solo a nivel arquitectónico (organización museográfica). A diferencia de ese proyecto (que usa Firebase), Mundo Mágico AR funciona **sin backend** ni servicios externos en su primera versión. **No se copió código**. |
| `amcc/mind-ar-threejs-video-starter` | Público | **Sin licencia explícita (`None`)** | Estudiado solo como referencia conceptual de `THREE.VideoTexture` + `MindARThree`. **No se copió código**. |

## 2. Dependencias fijadas y autoalojadas (`/vendor/`)

Todas las dependencias de terceros están **fijadas en versión exacta**, verificadas bajo **licencia MIT** y vendoreadas en `/vendor/` para eliminar puntos únicos de fallo en CDN externos y asegurar operación consistente en GitHub Pages:

- **`mind-ar@1.2.5`** (MIT): `mindar-image-three.prod.js`, `mindar-image.prod.js`, `controller-mGt1s8dJ.js`, `ui-fBadYuor.js`. *(Se excluyó deliberadamente el chunk de face-tracking `controller-d1-OMKPY.js` de 2.2 MB para reducir transferencia móvil).*
- **`three@0.160.0`** (MIT): `three.module.js` y `addons/renderers/CSS3DRenderer.js` (requerido internamente por `mindar-image-three`).
- **`qrcode-generator@1.4.4`** (MIT): generación 100% local de códigos QR en SVG y PNG dentro de AR Studio.

## 3. Hallazgos críticos para móviles (iOS Safari y Android Chrome)

1. **Restricciones de reproducción automática (iOS Safari):**
   - Todo `<video>` usado como `THREE.VideoTexture` requiere los atributos `playsinline`, `webkit-playsinline` y `crossorigin="anonymous"`.
   - El inicio de audio sin interacción explícita es bloqueado por WebKit. El visor inicia el video en silencio (`muted`) cuando es necesario y ofrece un botón dedicado de **Activar sonido** dentro del HUD.
   - En *Modo de Bajo Consumo* (iOS Low Power Mode), Safari puede bloquear incluso la reproducción silenciada; el visor detecta el rechazo de `video.play()` y muestra un botón **Tocar para reproducir video** para garantizar recuperación inmediata.
2. **Permisos de cámara y contexto seguro (HTTPS):**
   - `navigator.mediaDevices.getUserMedia` exige HTTPS (GitHub Pages cumple de forma nativa) o `localhost`.
   - Al salir de la experiencia o cerrar la pestaña (`pagehide`), se invoca `mindarThree.stop()` y se detienen explícitamente todos los `MediaStreamTrack` activos para apagar la cámara y liberar memoria.
3. **Rendimiento en teléfonos de gama media:**
   - `maxTrack: 1` evita rastrear múltiples objetivos simultáneamente cuando el visitante observa una obra a la vez.
   - `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))` controla la carga GPU/batería.
   - **Carga diferida (lazy loading) de videos:** ningún video se descarga hasta que su `targetIndex` es reconocido; se mantiene un límite máximo de 2 videos en caché en memoria, liberando texturas y buffers antiguos al recorrer muchas estaciones.
   - Videos codificados en **MP4 H.264 Main Profile (`yuv420p`, `+faststart`) + AAC LC 44.1 kHz** para decodificación por hardware en Android e iOS.
4. **¿Por qué no WebXR obligatorio?**
   - iOS Safari carece de soporte nativo completo de WebXR Image Tracking. MindAR sobre WebGL + `getUserMedia` ofrece la mayor cobertura real en Android Chrome e iOS Safari sin instalaciones.
