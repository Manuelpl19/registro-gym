# Registro del gym

🔗 **App publicada:** [https://manuelpl19.github.io/registro-gym/](https://manuelpl19.github.io/registro-gym/)

> Aplicación personal, simple y eficaz a propósito: sin servidor ni cuentas, los datos se guardan en local en mi móvil y la uso a diario para registrar mi entrenamiento.

Aplicación web para registrar series y ver la evolución **por ejercicio**:
gráfica de peso máximo por día, récord personal, 1RM estimado, progreso,
volumen total e historial de series. Incluye seguimiento del peso corporal.

## Stack
- **React 19** + **Vite** (frontend, sin servidor)
- **Tailwind CSS 4** para los estilos
- Datos guardados localmente en el navegador (`localStorage`)

## Desarrollo
```bash
npm install
npm run dev
```

## Publicación (GitHub Pages)
GitHub Pages sirve la raíz del repositorio, así que el build se deja en la raíz:
```bash
./scripts/build-pages.sh
```
El código fuente vive en `src/`; `index.html` y `assets/` de la raíz son el resultado compilado.

## Instalación en iPhone
Abre la página publicada en Safari → Compartir → Añadir a pantalla de inicio.
