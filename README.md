# PokoFocus 🐱⏱️

**Tu mascota pixel-art motivadora de escritorio para Windows**, estilo Tamagotchi, diseñada para ayudarte a mantener el foco mientras trabajas o estudias.

Flota de forma transparente sobre tus ventanas, muestra tu objetivo activo, ejecuta bloques Pomodoro con estética LCD retro y detecta (e incluso bloquea) distracciones en tiempo real.

---

## ✨ Funciones principales

- **Mascota flotante transparente (`always-on-top`)**: siempre visible sobre tus ventanas, arrastrable a cualquier esquina de la pantalla (recuerda su posición) y transparente a los clics fuera del personaje.
- **3 compañeros pixel-art personalizables**: elige entre **Gatito**, **Zorrito** o **Espíritu**, ponle el nombre que quieras (`Mochi` por defecto) y mira cómo reacciona según tu estado (tranquilo, enfocado con bandana, alerta ante distracciones, celebrando logros o descansando).
- **Gestor de objetivos**: crea tareas, marca completadas y mantén siempre visible tu objetivo activo junto a la mascota.
- **Temporizador Pomodoro retro**: pantalla estilo LCD con bloques de enfoque, descanso corto y descanso largo configurables + estadísticas diarias (Pomodoros, minutos de enfoque, objetivos completados y distracciones resistidas).
- **Detector y bloqueador de distracciones en Windows**: monitoriza el título, proceso y URL de la ventana activa (YouTube, Twitch, Netflix, TikTok, Instagram, X/Twitter, Reddit, Steam, Discord, WhatsApp, etc. — 100 % personalizable) con 3 niveles de intensidad:
  - **Suave (`soft`)**: avisos simpáticos de la mascota.
  - **Firme (`firm`)**: recordatorios más insistentes.
  - **Estricto (`strict`)**: ventana modal retro centrada con cuenta atrás y minimizado automático de la ventana distractora si no vuelves al trabajo.
  - Configurable para funcionar **siempre**, **solo durante Pomodoro** o **desactivado**.
- **Sonidos chiptune 8-bit**: efectos retro generados con Web Audio API (silenciables con un clic).
- **Integración con la bandeja del sistema (System Tray)**: accede rápido al menú, inicia/pausa el Pomodoro, resetea la posición o minimiza a la bandeja.
- **Persistencia local**: guarda tus objetivos, preferencias y estadísticas diarias automáticamente en `%APPDATA%`.

---

## 📁 Estructura del proyecto

```text
pokofocus/
├── assets/
│   └── pokofocus.ico          # Icono de la aplicación
├── scripts/
│   └── window-monitor.ps1     # Monitor de ventana activa y URLs en Windows (PowerShell)
├── src/
│   ├── main.js                # Proceso principal de Electron, ventana flotante, modal y Tray
│   ├── preload.js             # Puente seguro IPC (contextBridge)
│   └── renderer/
│       ├── index.html         # Interfaz principal de la mascota y panel
│       ├── app.js             # Lógica de objetivos, Pomodoro, detector y estados
│       ├── sprites.js         # Sprites y animaciones pixel-art
│       ├── sound.js           # Efectos de sonido chiptune 8-bit
│       ├── styles.css         # Estilos retro/pixel-art
│       ├── blocker.html       # Modal del Modo Estricto
│       └── blocker.js         # Lógica del modal de bloqueo
├── iniciar-pokofocus.vbs      # Lanzador silencioso en Windows (sin consola)
└── package.json
```

---

## 🚀 Instalación y uso

### Requisitos
- **Windows 10 / 11** (el detector de ventanas activas usa PowerShell y APIs de Windows).
- **Node.js** 18 o superior.

### Instalación
```powershell
git clone https://github.com/sulurdo/pokofocus.git
cd pokofocus
npm install
```

### Cómo abrir PokoFocus
1. **Sin ventana negra de consola (recomendado)**: haz doble clic en `iniciar-pokofocus.vbs`.
2. **Desde la terminal**:
   ```powershell
   npm start
   ```

---

## 🔒 Privacidad y seguridad

- **100 % offline y sin telemetría**: bloquea peticiones externas desde la sesión de Electron (`onBeforeRequest`) y rechaza todos los permisos del navegador (`setPermissionRequestHandler`).
- **Aislamiento estricto**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, bloqueo de navegación/ventanas emergentes y política CSP estricta (`connect-src 'none'`).
- **Monitorización únicamente en local**: `scripts/window-monitor.ps1` se ejecuta de forma local con PowerShell (`-ExecutionPolicy Bypass`) + Win32 / UI Automation solo para comprobar la ventana activa en memoria; nunca guarda títulos ni URLs en disco ni los envía fuera del PC.

---

## 🛠️ Tecnologías

- [Electron](https://www.electronjs.org/) (`^35.0.0`)
- JavaScript, HTML5 y CSS3 vanilla (cero dependencias externas en runtime)
- PowerShell + Win32 / UI Automation para monitorización de ventanas activas en Windows
