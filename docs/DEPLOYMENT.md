# Guía de Ejecución Local y Despliegue en GitHub Pages

## 1. Ejecución local (sin dependencias de compilación)

El proyecto utiliza ES Modules nativos y librerías vendoreadas en `/vendor/`, por lo que no requiere Node.js ni paso de build obligatorio.

Desde la carpeta `mundo-magico-ar`:

```bash
python -m http.server 8000
```

Luego abre en tu navegador:
- Portal principal: `http://localhost:8000/`
- Visor público AR: `http://localhost:8000/viewer/`
- Editor AR Studio: `http://localhost:8000/studio/`

> **Nota sobre pruebas desde un teléfono físico en red local:**
> `http://192.168.x.x:8000` NO es un contexto seguro (HTTPS), por lo que iOS Safari y Android Chrome bloquearán `getUserMedia`. Para probar en teléfonos reales, publica en **GitHub Pages (HTTPS)** o usa un túnel HTTPS local (como Cloudflare Tunnel o ngrok).

## 2. Publicación en GitHub Pages con GitHub Actions

El repositorio incluye `.nojekyll` y `.github/workflows/deploy-pages.yml`.

1. Crea un repositorio en GitHub (por ejemplo `mundo-magico-ar`) y sube este proyecto a la rama `main`:
   ```bash
   git init
   git add .
   git commit -m "MVP funcional Mundo Mágico AR"
   git branch -M main
   git remote add origin https://github.com/<tu-usuario>/mundo-magico-ar.git
   git push -u origin main
   ```
2. En GitHub, ve a **Settings → Pages**.
3. En **Build and deployment → Source**, selecciona **GitHub Actions**.
4. Cada `push` a `main` ejecutará automáticamente:
   - Validación de integridad del catálogo y archivos (`tests/validate_project.py`).
   - Despliegue estático con HTTPS automático en:
     - `https://<tu-usuario>.github.io/mundo-magico-ar/`
     - `https://<tu-usuario>.github.io/mundo-magico-ar/viewer/`
     - `https://<tu-usuario>.github.io/mundo-magico-ar/studio/`

Todas las rutas internas son relativas (`../assets/...`, `../data/catalog.json`, `../vendor/...`), garantizando compatibilidad total con subdirectorios de GitHub Pages.
