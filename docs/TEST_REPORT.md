# Informe de Pruebas y Limitaciones — Mundo Mágico AR

> **Estado de compatibilidad móvil:** Las pruebas automatizadas y de navegador en escritorio fueron ejecutadas con éxito. **La compatibilidad móvil NO se considera aprobada** hasta completar la matriz de pruebas en dispositivos físicos Android (Chrome) e iOS (Safari) sobre HTTPS (GitHub Pages).

---

## 1. Pruebas automatizadas y en navegador ejecutadas (Completadas)

| Prueba | Método | Resultado | Evidencia verificada |
| :--- | :--- | :--- | :--- |
| Integridad de estructura, vendoring MIT y rutas relativas GitHub Pages | `python tests/validate_project.py` | **PASS** | 28 archivos requeridos verificados; 0 rutas absolutas que rompan subdirectorios; 0 credenciales o tokens. |
| Esquema `data/catalog.json` e integridad de índices | `python tests/validate_project.py` | **PASS** | 3 obras publicadas con índices secuenciales `[0, 1, 2]`, textos bilingües ES/EN y subtítulos WebVTT válidos. |
| Validación de códecs móviles de video | `ffprobe` (en `validate_project.py`) | **PASS** | 3 MP4 verificados: `H.264 Main`, `yuv420p`, `+faststart`, `AAC LC 44.1 kHz` (`960×720`, `720×960`, `720×720`; 2.7–3.9 MB cada uno). |
| Compilación real `.mind` desde AR Studio | Navegador Chromium en `/studio/` | **PASS** | `mind-ar@1.2.5 Compiler` compiló las 3 obras en orden exacto → `assets/targets/targets.mind` (**2,520,555 bytes / 2,461.5 KB**). 0 errores de consola. |
| Reconocimiento multi-obra + pose 3D con MindAR `Controller` | `/tests/tracking-harness.html` en Chromium WebGL | **PASS** | Dimensiones leídas: `[[1024,768], [768,1024], [1024,1024]]`. Obra 01 → índice `0` (413 puntos, pose 3D válida); Obra 02 → índice `1` (416 puntos, pose 3D válida); Obra 03 → índice `2` (323 puntos, pose 3D válida); fondo vacío → `-1` (0 falsos positivos). |
| Interfaz AR Viewer, cambio ES/EN y Modo Accesible | Navegador Chromium en `/viewer/` | **PASS** | Carga catálogo (3 obras), botón «Comenzar experiencia» habilitado, cambio ES ↔ EN funcional, modal accesible carga las 3 obras con video y póster, 0 errores de consola. |
| Generación QR y previsualización espacial en AR Studio | Navegador Chromium en `/studio/` | **PASS** | Lista de 3 obras, superposición en vivo de imagen + video, QR SVG generado dinámicamente, 0 errores de consola. |
| Portal principal (`/`) | Navegador Chromium en `/` | **PASS** | Renderizado correcto con enlaces relativos a `/viewer/`, `/studio/` y las 3 obras objetivo de prueba. |

---

## 2. Pruebas en dispositivos físicos PENDIENTES (Obligatorias antes de producción)

Estas pruebas deben realizarse tras publicar el repositorio en **GitHub Pages (HTTPS)** usando las 3 obras impresas o desplegadas en una pantalla secundaria:

- [ ] **Android Chrome (gama media, Android 12+):**
  - [ ] Apertura directa desde código QR sobre HTTPS sin instalación.
  - [ ] Solicitud y concesión de permiso de cámara trasera.
  - [ ] Reconocimiento de Obra 01 (`4:3`), Obra 02 (`3:4`) y Obra 03 (`1:1`) en secuencia continua sin recargar la página.
  - [ ] Estabilidad de anclaje y perspectiva al desplazar e inclinar el teléfono (±30°).
  - [ ] Pausa automática al apartar la cámara y reanudación al volver a apuntar.
  - [ ] Activación de sonido, subtítulos ES/EN y ficha curatorial.
  - [ ] Liberación real de cámara al presionar «Finalizar» o cambiar de pestaña.
- [ ] **iOS Safari (iPhone físico, iOS 16+):**
  - [ ] Mismo flujo completo en Safari (verificando que el video permanece inline en textura WebGL y NO salta a pantalla completa nativa).
  - [ ] Comportamiento de autoplay silenciado + activación manual de audio con un toque.
  - [ ] Prueba en **Modo de Bajo Consumo (Low Power Mode)** verificando la aparición y funcionamiento del botón *Tocar para reproducir video*.
  - [ ] Verificación de que el indicador verde de cámara de iOS se apaga inmediatamente al salir.
- [ ] **Condiciones ambientales de museo (La Aldea Mágica):**
  - [ ] Prueba con iluminación cálida tenue, luz natural lateral y cuadros con/sin vidrio protector (evaluación de reflejos).
  - [ ] Medición de consumo de batería, temperatura y uso de RAM durante una sesión continua de 10–15 minutos.

---

## 3. Limitaciones reales conocidas

1. **Requisito estricto de HTTPS:** Los navegadores móviles bloquean `getUserMedia` en direcciones `http://` de red local. Las pruebas físicas requieren GitHub Pages (`https://`) o túnel HTTPS.
2. **Escala del archivo `.mind`:** Con 3 obras, `targets.mind` pesa ~2.46 MB. Al escalar a exposiciones grandes (15–30+ obras), conviene dividir por salas (un `.mind` por sala) o reducir ligeramente la resolución de compilación para mantener descargas rápidas en red móvil.
3. **Obras con vidrio reflectante o fondos lisos:** Los reflejos directos de focos sobre vidrio o pinturas minimalistas sin textura degradan la detección de puntos característicos de MindAR.
4. **Modo de Bajo Consumo en iOS:** Apple restringe el autoplay de `<video>` en Low Power Mode; el visor mitiga esto automáticamente mediante un botón explícito en pantalla.
5. **Publicación desde AR Studio:** Por seguridad (sin almacenar tokens de GitHub en código público), AR Studio exporta `targets.mind` y `catalog.json` localmente para subirlos vía Git o flujo seguro externo.
