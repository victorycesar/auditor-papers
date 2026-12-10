# Auditor de papers cientificos

Herramienta CLI desarrollada con Node.js y TypeScript para auditar carpetas de papers científicos. Genera un dossier individual por paper y, cuando corresponde, un resumen de la colección.

La auditoría utiliza un modelo de OpenRouter con salida estructurada en JSON Schema. El sistema limita la evidencia enviada al modelo, conserva referencias a los archivos y ubicaciones de origen y comprueba determinísticamente la integridad básica de las citas antes de generar los reportes.
## Carcterísticas

- Lectura de carpetas de papers y generación de un manifiesto con sus archivos.
- Extracción de texto de archivos PDF página por página.
- Selección de páginas relevantes mediante palabras clave, presencia de cifras y prioridad ligera para las primeras páginas.
- Lectura de archivos tabulares: XLSX, XLS, XLSM, CSV, TSV y ODS.
- Auditoría mediante OpenRouter y respuesta estructurada con JSON Schema.
- Validación de la respuesta del modelo mediante Zod.
- Verificación de las fuentes citadas y de los números de página contra los archivos disponibles.
- Uso de `Cannot be assessed` cuando no existe evidencia suficiente para evaluar una afirmación.
- Generación de un dossier Markdown por paper, un resumen de colección y un registro JSON de la ejecución.

## Requisitos

- Node.js con soporte para `fetch` global. Se recomienda Node.js 20 o superior.
- pnpm.
- Una API key de OpenRouter.
- Acceso a un modelo compatible con el formato de salida `json_schema` configurado en el proyecto.

El modelo predeterminado es `meta/muse-ember-1.1:free`.

## Instalación

Clona el repositorio y entra en su directorio:

```bash
git clone <URL_DEL_REPOSITORIO>
cd <DIRECTORIO_DEL_PROYECTO>
```

Instala las dependencias:

```bash
pnpm install
```

El código fuente utiliza las siguientes dependencias de ejecución:

```bash
pnpm add dotenv zod xlsx unpdf
```

Para ejecutar TypeScript directamente mediante `tsx`, instala las dependencias de desarrollo:

```bash
pnpm add -D tsx typescript @types/node
```

El proyecto utiliza módulos ESM. En `package.json` debe estar configurado `"type": "module"`.

Un ejemplo de configuración mínima de scripts es:

```json
{
  "type": "module",
  "scripts": {
    "auditar": "tsx src/cli.ts"
  }
}
```

Si el repositorio ya contiene un `package.json`, conserva sus dependencias y scripts existentes y comprueba que el script `audit` apunte al archivo de entrada correcto.

## Variables de entorno

Crea un archivo `.env` en la raíz del proyecto:

```env
OPENROUTER_API_KEY=tu_api_key
OPENROUTER_MODEL=meta/muse-ember-1.1:free
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

`OPENROUTER_API_KEY` es obligatoria. Las otras dos variables tienen valores predeterminados en el esquema de configuración:

- `OPENROUTER_MODEL`: modelo que se enviará a OpenRouter.
- `OPENROUTER_BASE_URL`: URL base de la API de OpenRouter.

La configuración se valida con Zod al cargar el módulo. Si falta la API key o una variable tiene un formato inválido, el programa muestra los errores de configuración y termina con código de salida `1`.

## Organización de las carpetas de entrada

El programa acepta una carpeta que contiene directamente un paper o una carpeta que contiene varias subcarpetas, una por paper.

La estructura esperada para cada paper es:

| Ruta | Uso |
|---|---|
| `paper.pdf` | Documento principal. |
| `README.md` | Información adicional que puede utilizarse como evidencia. |
| `data/` | Archivos de datos; se recorre recursivamente. |
| `supplements/` | Material suplementario; se recorre recursivamente. |

`data/` y `supplements/` son directorios opcionales. Si no existen, se registran en `missingOptionalDirs` y la lectura continúa.

El código actual no exige que `paper.pdf` esté presente en todos los casos: puede continuar si encuentra contenido legible en el README o en las tablas. Si no encuentra texto extraíble ni tablas legibles, genera un dossier con el veredicto `Cannot be assessed` y evita llamar al modelo para ese paper.

Cuando la ruta de entrada contiene directamente `paper.pdf` o `README.md`, se trata como un único paper. Si no contiene ninguno de esos archivos, el CLI considera sus subdirectorios inmediatos como los papers de una colección.

## Uso

Para auditar un paper:

```bash
pnpm auditar -- ./papers/study-001
```

Para indicar una carpeta de salida diferente:

```bash
pnpm auditar -- ./papers/study-001 --out ./reports
```

Si no se especifica `--out`, los reportes se guardan en `./out`.

El argumento de entrada debe ser una carpeta existente. Si la ruta no existe, no es un directorio o no contiene un paper ni subdirectorios que puedan procesarse, el CLI informa del error y termina con código `1`.

## Flujo de ejecución

### 1. Resolución de la entrada

`src/cli.ts` comprueba la ruta indicada y decide si debe procesar un único paper o recorrer las subcarpetas inmediatas de una colección.

### 2. Lectura de la carpeta

`src/ingest/folderReader.ts`:

- Comprueba que la ruta sea un directorio.
- Obtiene el identificador del paper a partir del nombre de la carpeta.
- Localiza `paper.pdf` y `README.md`, si existen.
- Lee el contenido del README.
- Busca recursivamente los archivos de `data/` y `supplements/`.
- Registra los directorios opcionales que no existen.
- Valida el manifiesto resultante con Zod.

Las rutas de los archivos de datos y suplementos se conservan como rutas relativas al directorio del paper.

### 3. Extracción del PDF

`src/ingest/pdfExtractor.ts` utiliza `unpdf` para extraer el texto página por página.

Cada página conserva:

- Número de página.
- Texto extraído.
- Cantidad de caracteres.
- Indicador de si contiene texto.

Esto permite asociar la evidencia con una página concreta. Si el PDF no tiene una capa de texto extraíble, el resultado registra esa condición en `hasAnyExtractableText`, en lugar de inventar contenido. El proyecto no implementa OCR.

### 4. Selección de páginas relevantes

`src/ingest/pageSelector.ts` asigna una puntuación a cada página que contiene texto.

La puntuación considera:

- Palabras clave relacionadas con métodos, experimentos, resultados, tablas, figuras, limitaciones, datos, código y conclusiones, tanto en inglés como en español.
- Presencia de cifras o métricas.
- Una prioridad ligera para las primeras páginas, que suelen contener el resumen y la introducción.

Se seleccionan páginas hasta alcanzar el límite total predeterminado de 42.000 caracteres, con un máximo de 3.500 caracteres por página. Finalmente, las páginas seleccionadas se ordenan por su número original.

La selección busca aprovechar mejor el contexto disponible sin enviar indiscriminadamente todo el documento al modelo.

### 5. Lectura de tablas

`src/ingest/tableReader.ts` procesa archivos con estas extensiones:

- `.xlsx`
- `.xls`
- `.xlsm`
- `.csv`
- `.tsv`
- `.ods`

Para cada hoja registra las columnas, el total de filas y una muestra de hasta 100 filas por defecto. Las celdas vacías se representan con `null` mediante la opción `defval: null`.

Si un archivo no se puede leer, el error se registra en `parseError`. Esto permite continuar con los demás archivos en lugar de detener toda la auditoría por un único archivo problemático.

### 6. Auditoría del paper

`src/auditor/paperAuditor.ts` construye el contexto que se enviará al modelo con el README, las páginas seleccionadas del PDF y las muestras de las tablas.

El prompt establece que el modelo debe:

- Utilizar únicamente la evidencia proporcionada.
- No inventar citas, páginas, filas ni resultados.
- No utilizar ni mencionar reseñas externas, réplicas, comentarios o correcciones de terceros.
- Utilizar `Cannot be assessed` cuando la evidencia no permita comprobar una afirmación.
- Indicar el archivo, la ubicación y una nota concreta para cada cita.
- Limitar el resumen a 150 palabras.

Si no existe contenido legible en el PDF, el README ni las tablas, se genera directamente un dossier no evaluable y se omite la llamada a OpenRouter.

### 7. Cliente de OpenRouter y salida estructurada

`src/auditor/openrouterClient.ts` envía las instrucciones y la evidencia a OpenRouter mediante el endpoint de chat completions.

La petición utiliza:

- El modelo configurado en `OPENROUTER_MODEL`.
- Temperatura `0.1` por defecto.
- Formato de respuesta `json_schema`.
- Un esquema estricto para limitar la estructura de la respuesta.

El cliente comprueba el estado HTTP, obtiene el contenido de la respuesta, lo convierte desde JSON y valida el resultado con el esquema Zod correspondiente. Si la API devuelve un error, contenido vacío, JSON inválido o una estructura que no cumple el esquema, la ejecución informa del error.

### 8. Esquema del dossier

`src/auditor/dossierSchema.ts` define y valida la estructura del dossier.

Incluye:

- Identificador del paper.
- Resumen de hasta 150 palabras.
- Afirmaciones principales.
- Evaluación de evidencia por afirmación.
- Comprobación de datos y código.
- Problemas documentados y datos faltantes.
- Preguntas para los autores.
- Recomendación, nivel de confianza y justificación.

Los veredictos permitidos son:

- `Verified`
- `Contradicted`
- `Cannot be assessed`

Las decisiones de recomendación permitidas son `Accept`, `Minor revision`, `Major revision` y `Reject`. Los niveles de confianza permitidos son `High`, `Medium` y `Low`.

El esquema JSON también utiliza `additionalProperties: false` para impedir propiedades adicionales en los objetos definidos.

### 9. Verificación determinista de citas

`src/auditor/citationVerifier.ts` comprueba las citas generadas por el modelo contra el manifiesto de archivos y el PDF extraído.

La verificación comprueba que:

- El archivo citado exista en las fuentes conocidas del manifiesto.
- Si la ubicación contiene un número de página, ese número esté dentro del rango del PDF extraído.

Si una afirmación tiene el veredicto `Verified` o `Contradicted`, pero no tiene citas válidas, su veredicto se degrada automáticamente a `Cannot be assessed`.

Las advertencias de trazabilidad también se incorporan a la justificación cuando se detectan problemas en las citas.

Esta comprobación valida la existencia de la fuente y la coherencia básica de la ubicación. No demuestra por sí sola que la interpretación de la cita sea correcta ni que una nota de evidencia represente fielmente el contenido de la fuente.

### 10. Resumen de la colección

`src/auditor/collectionSummary.ts` trabaja a partir de los dossiers generados, no vuelve a enviar los PDF completos.

Cuando hay más de un paper, prepara una versión compacta de los dossiers y solicita al modelo que identifique:

- Hallazgos contradictorios entre estudios.
- Estudios que comparten datos o recursos.
- Evidencia adicional necesaria.

Cuando no hay papers, genera un resultado local indicando que no se auditó ninguno. Cuando hay un solo paper, también genera el resumen localmente y no llama al modelo, ya que no existe una comparación entre varios estudios.

### 11. Generación de reportes

`src/report/markdownWriter.ts` crea la carpeta de salida si no existe y escribe:

```text
out/
├── <paperId>.md
├── collection-summary.md
└── report.json
```

Cada archivo `<paperId>.md` contiene el dossier del paper. `collection-summary.md` contiene el resumen de la colección.

`report.json` registra la fecha de generación, el modelo utilizado, los dossiers y el resumen de colección. Este archivo permite conservar los resultados estructurados de la ejecución.

## Dependencias

| Dependencia | Uso |
|---|---|
| `dotenv` | Carga las variables de entorno desde `.env`. |
| `zod` | Valida la configuración, los manifiestos, los datos extraídos y las respuestas del modelo. |
| `unpdf` | Extrae texto de los archivos PDF. |
| `xlsx` | Lee hojas de cálculo y archivos tabulares. |
| `tsx` | Ejecuta TypeScript directamente sin generar una carpeta `dist/`. |
| `typescript` | Proporciona el lenguaje y las herramientas de TypeScript. |
| `@types/node` | Proporciona los tipos de Node.js para TypeScript. |

Node.js también proporciona las APIs utilizadas para leer archivos, recorrer directorios, resolver rutas y realizar peticiones HTTP mediante `fetch`.

## Decisiones de arquitectura

### Ingesta separada de auditoría

La lectura de archivos y la auditoría con el modelo están separadas. La ingesta produce datos estructurados que después consume el auditor.

Esto permite probar la lectura de archivos sin realizar llamadas a la API, controlar qué evidencia se envía al modelo y mantener una trazabilidad más determinista.

### Ejecución con tsx

Se utiliza `tsx` para ejecutar TypeScript directamente durante el desarrollo y la ejecución del CLI. Así no es necesario compilar el proyecto en cada ejecución ni mantener una carpeta `dist/` para este flujo.

### Uso de pnpm

Se utiliza pnpm como gestor de paquetes. Su instalación y resolución de dependencias evita depender accidentalmente de paquetes que no estén declarados directamente en el proyecto.

### Módulos ESM

El proyecto utiliza `"type": "module"` y las importaciones del código TypeScript incluyen la extensión `.js`, de acuerdo con el patrón de resolución utilizado para ESM.

### Validación con Zod

Zod valida tanto los datos internos como la estructura recibida del modelo. En la configuración del entorno se utiliza `safeParse` para poder mostrar los errores de validación antes de terminar el proceso.

### Control del contexto enviado al modelo

La extracción por página, la selección de páginas relevantes y el límite de filas de las tablas reducen la cantidad de información enviada a la API. El resumen de colección utiliza los dossiers ya generados para evitar volver a analizar los documentos completos.

## Error encontrado

### OpenRouter error (401): Missing Authentication header

Con este error estuve investigando por todo el proyecto porque no me dejaba utilizar la herramienta debido a que siempre lanzaba este error cada vez que lo intentaba.

Intente ver si erra algun error en el archivo `env.ts` que importa las variables de entorno. Intente verficar si no se estaba importando bien desde el archivo env asi que cambie a `process.env` en el archivo `paperAuditor.ts` pero aun asi seguia dando el mismo error. Pense que no se estaban importando bien las variables pero si hubiese sido eso entonces no hubiese visitado la URL porque tambien esta incluida en las variables.

El fallo estaba en la api key en si, generé una nueva api key en la pagina de openrouter y luego la herramienta pudo funcionar correctamente.

## Estructura del código

```text
src/
├── auditor/
│   ├── citationVerifier.ts
│   ├── collectionSummary.ts
│   ├── dossierSchema.ts
│   ├── openrouterClient.ts
│   └── paperAuditor.ts
├── config/
│   └── env.ts
├── ingest/
│   ├── folderReader.ts
│   ├── pageSelector.ts
│   ├── pdfExtractor.ts
│   └── tableReader.ts
├── report/
│   └── markdownWriter.ts
└── cli.ts
```

---

 Modelo utilizado, costos y tiempo de ejecución

Modelo de inteligencia artificial

El proyecto utiliza el modelo `meta/muse-ember-1.1:free`, accedido mediante la API de OpenRouter. Este modelo se encarga de analizar la información extraída de los artículos científicos, evaluar las afirmaciones y evidencias disponibles y generar los informes de auditoría.

La integración utiliza respuestas estructuradas en formato JSON mediante un esquema definido, lo que permite validar los resultados y mantener una estructura consistente en los informes.

Costos

El acceso al modelo se realiza a través de OpenRouter y se utiliza la variante identificada como `free`. Por este motivo, el costo estimado de inferencia es de $0.00 USD, siempre que las solicitudes sean atendidas bajo las condiciones gratuitas del proveedor.

Este cálculo no incluye otros posibles costos externos, como infraestructura, almacenamiento o desarrollo. El costo real puede verificarse en el historial de actividad de OpenRouter.

Tiempo de ejecución

Se realizaron cinco ejecuciones de prueba y se registraron los siguientes tiempos:

- Ejecución 1: 47.43 segundos.
- Ejecución 2: 48.10 segundos.
- Ejecución 3: 56.24 segundos.
- Ejecución 4: 52.79 segundos.
- Ejecución 5: 89.27 segundos.

Promedio de 58.77 segundos por ejecución

El tiempo puede variar dependiendo de la cantidad de documentos, el volumen de información que se debe extraer y analizar, y la velocidad de respuesta de la API.
