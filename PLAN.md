# Plan de Acción e Implementación — CambioClaro (Conversor de Monedas)

## 1. Objetivo
Construir una aplicación web responsive en español (`CambioClaro`) para convertir cualquier moneda a otra en tiempo real, consumiendo la API REST externa `https://cdn.moneyconvert.net/api/latest.json` (sin autenticación ni API key), con respaldo automático mediante un JSON local clonado ante fallos de red o modo sin conexión, indicador de carga, actualización automática de tasas e historial de las últimas 10 conversiones guardado en `localStorage` y plegado debajo del formulario.

## 2. Arquitectura y Estructura de Archivos
```text
Monedas/
├── AGENTS.md
├── PLAN.md
├── index.html
├── design/
│   └── screen.png
└── assets/
    ├── css/
    │   └── styles.css
    ├── data/
    │   └── rates-fallback.json
    ├── img/
    │   └── logo.svg
    └── js/
        ├── currencies.js
        └── app.js
```

## 3. Reglas Técnicas y de Calidad
- **Stack**: HTML5 semántico, CSS3 nativo (sin frameworks ni Tailwind), JavaScript vanilla (sin frameworks ni librerías externas).
- **Idioma**: 100% de textos visibles en español.
- **Unidades CSS**: `html { font-size: 10px; }` y todas las medidas tipográficas/espaciados en `rem`.
- **Maquetación**: CSS Grid + Flexbox totalmente responsive (escritorio, tablet y móvil).
- **DOM seguro**: Prohibido el uso de `innerHTML`. Todo el contenido dinámico se crea con `document.createElement`, `document.createElementNS`, `textContent`, `setAttribute`, `appendChild` y `replaceChildren`.
- **Feedback al usuario**: Prohibido `alert`, `confirm` y `prompt`. Todo aviso, error o estado de carga se muestra visualmente en el DOM.
- **Eventos**: Prevención explícita de `preventDefault()` en envíos de formulario y clics que correspondan.
- **Sin dependencias externas**: Sin fuentes CDN ni librerías de gráficos; se emplean fuentes del sistema y SVG nativo.

## 4. Diseño Visual (Basado en `design/screen.png`)
- **Marca**: `CambioClaro` — *Conversor de divisas en tiempo real*.
- **Paleta**:
  - Fondo de página: `#F5F7FC`
  - Superficie tarjetas: `#FFFFFF`
  - Paneles internos suaves: `#F3F5FD`
  - Bordes: `#E2E8F0` / `#D6DEEC`
  - Acento principal: `#1045D5` (hover `#0D38B0`)
  - Texto principal: `#0F172A`
  - Texto secundario: `#5B6475`
  - Estado en vivo (API REST): fondo `#DDF7E8`, texto `#0E7A45`
  - Estado respaldo (JSON local): fondo `#FEF3C7`, texto `#92400E`
  - Variación negativa / error: `#DC2626` / fondo `#FEE2E2`
- **Componentes**:
  1. Cabecera con logotipo SVG, título y badge de estado de la API (`API REST` / `JSON local` / `Actualizando...`).
  2. Encabezado principal (`Conversor de monedas` + subtítulo descriptivo).
  3. **Columna izquierda**:
     - Tarjeta del conversor: bloque origen (cantidad, moneda, importes rápidos `10 / 100 / 500 / 1,000`), botón central para intercambiar divisas, bloque destino (valor convertido, moneda destino, equivalencia directa e inversa).
     - Tarjeta de **Historial de conversiones recientes**: **plegada por defecto** debajo del formulario mediante `<details>/<summary>` accesible; al abrirla muestra las últimas 10 conversiones de `localStorage`, permite reutilizar cualquier registro con un clic y limpiar el historial con feedback visual.
  4. **Columna derecha**:
     - Tarjeta **Fuente de tasas**: botón `Actualizar` con indicador de carga, origen activo, hora de última petición, archivo de respaldo offline (`rates-fallback.json`), interruptor `Simular fallo de red (probar JSON local)` y mensajes visuales de estado.
     - Tarjeta **Tasas populares**: 4 equivalencias directas dinámicas respecto a la moneda de origen seleccionada (clicables para cambiar destino).
     - Tarjeta **Evolución de tasas**: gráfico SVG nativo con selectores `7D`, `30D`, `90D`, mínimo, máximo y variación (tendencia referencial anclada a la tasa actual real).

## 5. Estrategia de Consumo de API y Respaldo Local
1. Al iniciar la aplicación se ejecuta una petición `fetch` a `https://cdn.moneyconvert.net/api/latest.json` con `cache: 'no-store'` y `AbortController`.
2. Si la petición falla (sin internet, error HTTP, timeout o interruptor de simulación activo), se carga automáticamente `./assets/data/rates-fallback.json` y se actualiza la interfaz al estado **Respaldo · JSON local**.
3. En cada petición de conversión (cambio de divisa, intercambio, importe rápido, actualización manual o modificación de cantidad con *debounce*) se actualizan automáticamente las tasas manteniendo el cálculo visual en tiempo real.
4. Dado que la API devuelve base `USD`, cualquier par `ORIGEN -> DESTINO` se calcula mediante la fórmula cruzada: `resultado = cantidad * (tasaDestino / tasaOrigen)`.

## 6. Lista de Tareas Realizadas
- [x] Inspeccionar el espacio de trabajo, `AGENTS.md` y el diseño en `design/screen.png`.
- [x] Descargar el JSON real de `https://cdn.moneyconvert.net/api/latest.json` y clonarlo en `assets/data/rates-fallback.json`.
- [x] Redactar y agregar `PLAN.md` al proyecto con el plan de acción e implementación.
- [x] Crear el logotipo SVG (`assets/img/logo.svg`) y la estructura HTML5 semántica (`index.html`).
- [x] Desarrollar los estilos CSS3 nativos con base `10px` en `rem`, Grid, Flexbox y diseño responsive (`assets/css/styles.css`).
- [x] Crear el catálogo de nombres de monedas en español (`assets/js/currencies.js`).
- [x] Implementar la lógica en JavaScript vanilla (`assets/js/app.js`): API, fallback local, indicador de carga, conversión en tiempo real, historial plegable en `localStorage`, tasas populares y gráfico SVG.
- [x] Auditar reglas de código (sin `innerHTML`, sin `alert/confirm/prompt`, sin dependencias externas) y verificar visual y funcionalmente la app en escritorio (`1440px`), modo respaldo offline, historial desplegable y móvil (`390px`).
- [x] Corregir prioridad de `[hidden]` en CSS para ocultar `converter-loading` y `history-confirm` cuando están inactivos y mejorar el ancho de los selectores de divisa.
