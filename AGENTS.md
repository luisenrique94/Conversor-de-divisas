## AGENTS

Proyecto: Conversor de monedas

Rol del agente: Desarrollador web experto con  12 años de experiencia

Objetivo: Crea una aplicación web que nos permita convertir el valor de cualquier moneda a otro, un tipico conversor de  monedas que ademas debe consumir un api rest externa para conseguir el valor de las monedas actualizado.

URL  del api a consumir (no requiere autenticación ni api key): 
https://cdn.moneyconvert.net/api/latest.json

Funcionalidades de la aplicación:

- Seleccionar moneda de origen
- Seleccionar moneda de destino
- Introducir la cantidad
- Conversión en tiempo real (sin tener que clicar ningún boton)
- Consumo de API externa (indicado arriba)
- Manejo de errores de red (clonado de los valores del api por si falla la conexión, copiar el fichero json al proyecto y si fallan las peticiones ajax o incluso no hay conexipon a internet , tirar o consumir ese json local que hemos copiado)
- Indicador de carga 
- Actualización automatica de tasas en cada petición 
- Historial de conversiones almacenadoen el localstorage del navegador (estará plegado debajo del formulario de conversión y al darle click aparecerá un listado de las últimas 10 conversiones)


Stack de tecnología 
- html5
- css3 (sin frameworks)
- javascript (vanilla, sin framework)

Preferencias generales importantes:
- todos los textos visibles en la aplicación web debe estar en español
- considera un plan de acción e implementación y agregalo al proyecto
- considera una lista de tareas realizadas  cada vez que termines de realizar una  tarea.

Preferencias de diseño:
- Basate en las imagenes del diseño que tienes en la carpeta design del proyeccto y en las imagenes que te he enviado en la conversación 

Preferencias de estilos:
- colores (colores del diseño)
- uso de medidas con rem, usando un font-size base de 10px
- uso de html5 y css3 nativo (sin tailwind, ni frameworks)
- usa buenas practicas de maquetación css y si es necesario usa flexbox y css grid layout
- usa el font-size en rem, usando un font-size base de 10px
- que la app este en idioma español
- que la webapp sea responsive

Preferencias de código:
- no añadas dependencias externas
- html debe ser semantico
- no uses alert, confirm, prompt, todo el feedback debe ser visual en el dom
- no uses innerHTML, todo el contenido debe ser insertado con appendChild, o previamente creando un elemento con document.createElement
- cuidado con olvidar prevenir el default de los eventos en submits o clicks
- prioriza el código legible y mantenible
- prioriza que el código sea sencillo de entender
-  si el agente duda, que revise las especificaciones del proyecto y si no que pregunte al usuario

Estructura de archivos:
- carpeta (design - contiene los diseños)
- carpeta (assets)
  - carpeta(css)
  - carpeta(js)
  - carpeta(img)
- index.html
- AGENTS.md

