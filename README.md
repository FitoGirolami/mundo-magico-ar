# Mundo Mágico AR

**Plataforma WebAR independiente para museos, artistas y espacios culturales.**
Primera implementación diseñada para el **Museo de Arte La Aldea Mágica** en Baños de Agua Santa, Ecuador.

## Características principales

- **Cero instalación y sin registro:** funciona directamente en navegadores móviles (Android Chrome e iOS Safari) vía HTTPS.
- **Procesamiento 100% local:** el reconocimiento de imágenes ocurre en el dispositivo del visitante mediante `MindAR.js` y `Three.js`, sin enviar imágenes a servidores ni usar APIs de pago.
- **Visor público (`/viewer/`):**
  - Pantalla de bienvenida museográfica bilingüe (**ES / EN**).
  - Reconocimiento multi-obra continuo (3 obras demo con formatos `4:3`, `3:4` y `1:1`) sin recargar la página.
  - Video anclado espacialmente como textura 3D (`THREE.VideoTexture`) respetando perspectiva, relación de aspecto y transformaciones.
  - Gestión de autoplay en iOS Safari (inicio silencioso cuando es necesario + botón explícito de sonido + recuperación para Modo de Bajo Consumo).
  - Carga diferida de videos (un video activo a la vez para optimizar memoria y batería).
  - Indicador de escaneo, notificación de obra reconocida, subtítulos WebVTT sincronizados, ficha curatorial y **Modo accesible** sin cámara.
  - Liberación completa de cámara (`MediaStreamTrack.stop()`) y recursos WebGL al finalizar.
- **Editor visual curatorial (`/studio/`):**
  - Gestión completa de obras (alta, edición, reordenamiento de índices, borrado).
  - Previsualización espacial interactiva (escala, posición X/Y/Z, rotación X/Y/Z, opacidad).
  - **Compilador `.mind` integrado en el navegador** (`mind-ar@1.2.5`).
  - Exportación/importación de `data/catalog.json`, vista previa en vivo en AR Viewer y **generador de códigos QR** descargables en PNG y SVG.

## Estructura del proyecto

```text
mundo-magico-ar/
├── index.html                  # Portal principal con enlace al Visor, Studio y las 3 obras de prueba
├── viewer/                     # Módulo público: AR Viewer (MindAR + Three.js)
├── studio/                     # Módulo administrativo: AR Studio (Editor + Compilador .mind + QR)
├── assets/
│   ├── images/                 # 3 imágenes objetivo de prueba (4:3, 3:4, 1:1)
│   ├── videos/                 # 3 videos MP4 H.264 Main + AAC LC optimizados para móvil
│   ├── targets/targets.mind    # Archivo .mind compilado con los 3 objetivos en orden [0, 1, 2]
│   └── subtitles/              # Subtítulos WebVTT en español e inglés
├── data/catalog.json           # Manifiesto JSON del catálogo de obras
├── vendor/                     # Dependencias MIT fijadas y autoalojadas (mind-ar 1.2.5, three 0.160.0, qrcode 1.4.4)
├── docs/                       # Evaluación técnica, guía de curaduría, despliegue e informe de pruebas
├── tests/                      # Suite de validación automatizada
└── .github/workflows/          # Despliegue automatizado en GitHub Pages
```

## Inicio rápido local

```bash
python -m http.server 8000
```

Abre `http://localhost:8000/` en tu navegador (o directamente `http://localhost:8000/viewer/` y `http://localhost:8000/studio/`).

## Validación automatizada

```bash
python tests/validate_project.py
```

## Documentación adicional

- [Evaluación técnica y licencias](./docs/TECHNICAL_EVALUATION.md)
- [Cómo añadir nuevas obras](./docs/ADDING_ARTWORKS.md)
- [Despliegue en GitHub Pages y HTTPS](./docs/DEPLOYMENT.md)
- [Informe de pruebas automatizadas y pruebas físicas pendientes](./docs/TEST_REPORT.md)
