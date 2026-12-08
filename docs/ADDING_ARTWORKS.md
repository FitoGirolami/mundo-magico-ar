# Guía para incorporar nuevas obras — Mundo Mágico AR

Esta guía explica cómo añadir o actualizar experiencias en el Museo de Arte La Aldea Mágica (u otros espacios culturales) utilizando **AR Studio** y el repositorio estático.

## 1. Preparar la imagen objetivo (JPG / PNG)

Para lograr un reconocimiento rápido y estable en MindAR:
- Usa buena iluminación uniforme al fotografiar la obra física (sin reflejos especulares fuertes ni marcos que distorsionen el encuadre).
- Resolución recomendada: **800 px a 1200 px** en el lado mayor (`JPG` calidad 85–90%).
- Evita obras completamente minimalistas de color plano; MindAR detecta mejor obras con textura, pinceladas, bordes nítidos y asimetría visual.
- Guarda el archivo en `assets/images/<id-obra>.jpg`.

## 2. Preparar el video aumentado (MP4 H.264 + AAC)

Mantén la misma relación de aspecto que la obra física y comprime para navegación móvil:

```bash
ffmpeg -i entrada.mov \
  -vf "scale=960:-2:flags=lanczos" \
  -c:v libx264 -profile:v main -level 3.1 -pix_fmt yuv420p -crf 24 \
  -c:a aac -b:a 96k -ar 44100 -ac 2 \
  -movflags +faststart \
  assets/videos/obra-04-ejemplo.mp4
```

- **Tamaño objetivo:** 2 MB a 6 MB por obra para carga rápida sobre datos móviles o Wi-Fi del museo.
- **Audio:** AAC LC 44.1 kHz estéreo.
- **Pixel format:** siempre `yuv420p` (obligatorio para compatibilidad con iOS Safari).

## 3. Crear y ajustar la obra en AR Studio

1. Abre `/studio/` en un navegador de escritorio (Chrome, Edge o Safari).
2. Haz clic en **+ Nueva** en la columna izquierda.
3. Completa:
   - **ID único** (ej. `obra-04-bosque-azul`).
   - Carga la imagen objetivo y el video MP4 para previsualizar la superposición en tiempo real.
   - Ajusta **escala, posición, rotación y opacidad** en la pestaña *Transformación*.
   - Redacta los textos curatoriales en **Español e Inglés**, autoría, sala y créditos.
   - Opcionalmente crea archivos `.vtt` en `assets/subtitles/` y registra sus rutas.
4. Cambia el estado de publicación a **Publicado**.

## 4. Compilar el archivo `.mind` (Integridad de índices)

> **Regla crítica:** El orden de las obras en `data/catalog.json` (`targetIndex: 0, 1, 2...`) **debe coincidir exactamente** con el orden en que se compilaron las imágenes en `assets/targets/targets.mind`.

1. En AR Studio, haz clic en **Compilar y descargar targets.mind**.
2. Espera a que la barra llegue al 100% y reemplaza `assets/targets/targets.mind`.
3. Haz clic en **Exportar catalog.json** y reemplaza `data/catalog.json`.
4. Genera y descarga el **código QR** (PNG o SVG) apuntando a tu URL HTTPS pública de `/viewer/`.

## 5. Validar antes de publicar

Ejecuta el script de pruebas automatizadas:

```bash
python tests/validate_project.py
```

Si todas las verificaciones pasan, realiza `git add`, `git commit` y `git push` a la rama `main`: GitHub Actions desplegará automáticamente los cambios en GitHub Pages.
