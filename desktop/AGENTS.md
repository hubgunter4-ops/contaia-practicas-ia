# AGENTS.md — Especificaciones de Diseño y Construcción: ContaIA Desktop (Java)

## 1. Visión General del Proyecto
Construir **ContaIA Desktop**, una suite contable y fiscal de escritorio para Windows (México) inspirada en la interfaz y herramientas de `contaia.site`. La aplicación debe operar de forma local, procesar archivos XML (CFDI 4.0), ZIP y hojas de cálculo Excel (`.xlsx`), y compilarse en un instalador nativo `.exe` para Windows sin requerir que el usuario final tenga Java instalado.

> Nota de integración: este subproyecto vive en `desktop/` dentro del repo
> `contaia-practicas-ia` como carpeta independiente. **No toca la app web**
> (no cambia `ASSET_VERSION` ni rutas de Vercel) y se compila con Maven aparte.

---

## 2. Stack Tecnológico y Dependencias
- **Lenguaje:** Java 21 (LTS)
- **Gestor de Proyecto y Construcción:** Apache Maven (`pom.xml`)
- **Interfaz Gráfica (UI):** JavaFX 21 (FXML + CSS personalizado)
- **Procesamiento XML / CFDI 4.0:** `javax.xml.parsers` (DOM/StAX) con soporte para namespaces `cfdi:Comprobante` v4.0, `tfd:TimbreFiscalDigital` y `pago20:Pagos`.
- **Procesamiento Excel:** Apache POI (`poi-ooxml` 5.2.5) para lectura y generación de reportes `.xlsx`.
- **Manejo de Archivos Comprimidos:** `java.util.zip` para extracción en memoria de lotes `.zip` con XMLs.
- **Empaquetado e Instalador:** `maven-shade-plugin` + `jpackage` (JDK 21) + WiX Toolset para generar `ContaIA-Desktop-Setup.exe`.

---

## 3. Guía de Diseño UI/UX (Sistema Visual ContaIA)
La interfaz debe replicar la estética limpia, ejecutiva y de alta legibilidad observada en el diseño original:

### Paleta de Colores (`styles.css`)
- **Fondo principal (Canvas):** `#F4F7F6` (Gris menta muy claro)
- **Tarjetas y Paneles:** `#FFFFFF` con borde `#E2E8F0` (`1px`) y esquinas redondeadas (`border-radius: 10px`).
- **Color Primario (Marca / Botones principales):** `#0F766E` (Verde esmeralda oscuro) / Hover: `#115E59`.
- **Acentos y Badges de Estado:**
  - *Válido / Activo:* Fondo `#DCFCE7`, Texto `#166534`
  - *Por revisar / Advertencia:* Fondo `#FEF3C7`, Texto `#92400E`
  - *Cancelado / Error:* Fondo `#FEE2E2`, Texto `#991B1B`
  - *Informativo:* Fondo `#DBEAFE`, Texto `#1E40AF`
- **Tipografía:** `Segoe UI`, `Inter` o `System`, jerarquía clara con títulos en `#0F172A` y textos secundarios en `#64748B`.

### Estructura de la Ventana Principal (`MainLayout.fxml`)
1. **Barra Superior (Topbar):**
   - Izquierda: Logo e identidad **ContaIA Desktop** (`v2.1 • Local Edition`).
   - Navegación rápida: Pestañas para `Portada / Panel`, `Analizador CFDI`, `Creador de Pagos 2.0`, `DIOT` y `Pólizas`.
   - Derecha: Indicador de estado local (`Motor XML/SAT Listo`).
2. **Distribución en 3 Columnas (Estilo Dashboard):**
   - **Columna Izquierda (25% - Panel de Herramientas):** Cuadrícula compacta con tarjetas seleccionables para las 11 herramientas fiscales:
     1. *CFDI 4.0* (Generar / Validar)
     2. *Asistente Local CFDI* (Reglas / Sugerencias)
     3. *Tablas de Complementos de Pago*
     4. *Creador de Pagos 2.0*
     5. *Conciliación Bancaria*
     6. *Pólizas Sugeridas*
     7. *Libro Diario*
     8. *DIOT*
     9. *Papeles de Trabajo*
     10. *Nómina*
     11. *Monitor Fiscal*
   - **Columna Central (50% - Área de Trabajo Activa):**
     - **Módulo 1: Analizador CFDI (Prioridad Alta):**
       - Zona de *Drag & Drop* (Arrastrar y soltar archivos `.xml` o `.zip`) + botón `Seleccionar archivos` y `Cargar muestra demo`.
       - Tabla de resultados agrupada por concepto (`CFDI Emitidos`, `CFDI Recibidos`, `Notas de crédito`) mostrando: *Folio, RFC Emisor/Receptor, Subtotal, IVA, Total y Estado*.
       - Panel de **Hallazgos**: Contador de XML válidos, RFCs con alertas, Complementos de pago detectados y botón `Exportar a Excel (.xlsx)`.
     - **Módulo 2: Creador de Pagos 2.0 (Prioridad Media):**
       - Flujo en 3 pasos: `1. Carga` (importar `.xlsx` base) -> `2. Dictamen` (validación de estructura RFC y reglas de complementos) -> `3. Vistas` (vista previa de póliza: Cuenta, Cargo, Abono, Concepto) y botones `Guardar borrador` / `Generar pólizas sugeridas`.
   - **Columna Derecha (25% - Avisos y Actividad):**
     - Tarjeta de alertas de validación (ej. errores de timbrado o RFCs faltantes).
     - Historial de últimas acciones realizadas en la sesión (archivos procesados, exportaciones a Excel).

---

## 4. Arquitectura del Proyecto Maven
Estructura implementada (bajo `desktop/`):
```text
desktop/
├── AGENTS.md
├── pom.xml
├── build-installer.ps1
├── src/
│   ├── main/
│   │   ├── java/com/contaia/
│   │   │   ├── App.java                     # Punto de entrada JavaFX
│   │   │   ├── Launcher.java                # Clase puente para Fat-JAR (evita error JavaFX runtime)
│   │   │   ├── controller/
│   │   │   │   ├── MainController.java      # Controlador principal y navegación
│   │   │   │   ├── CfdiAnalyzerController.java
│   │   │   │   └── PagosController.java
│   │   │   ├── model/
│   │   │   │   ├── CfdiDocument.java        # Modelo de datos CFDI 4.0
│   │   │   │   ├── ResumenConcepto.java
│   │   │   │   └── PolizaItem.java
│   │   │   └── service/
│   │   │       ├── XmlParserService.java    # Lectura de XML 4.0 y extracción de ZIP
│   │   │       ├── RfcValidatorService.java # Validación sintáctica de RFC (Persona Física/Moral)
│   │   │       └── ExcelExportService.java  # Generación de reportes .xlsx con Apache POI
│   │   └── resources/
│   │       └── com/contaia/
│   │           ├── fxml/
│   │           │   └── MainLayout.fxml
│   │           └── css/
│   │               └── styles.css
│   └── test/
│       └── java/com/contaia/
│           └── XmlParserServiceTest.java    # Pruebas unitarias con JUnit 5
```

---

## 5. Reglas de Comportamiento Autónomo del Agente
1. **Verificación del Entorno:** Antes de escribir código, ejecuta `java -version`, `mvn -version` y `jpackage --version` en PowerShell para confirmar las rutas del JDK y Maven.
2. **Desarrollo Iterativo y Validado:**
   - **Fase 1:** Crea `pom.xml` (con JavaFX 21, Apache POI, JUnit 5 y `maven-shade-plugin`) y la estructura base (`Launcher.java`, `App.java`, `MainLayout.fxml`, `styles.css`). Ejecuta `mvn clean compile` para validar.
   - **Fase 2:** Implementa `XmlParserService`, `RfcValidatorService` y `ExcelExportService` junto con `XmlParserServiceTest`. Ejecuta `mvn test` hasta que todas las pruebas pasen en verde.
   - **Fase 3:** Conecta la lógica del **Analizador CFDI** (incluyendo un generador de datos de demostración realista al pulsar "Procesar muestra demo") y el **Creador de Pagos 2.0**. Ejecuta `mvn javafx:run` para verificar que la ventana abre sin excepciones.
   - **Fase 4:** Crea el script `build-installer.ps1` y genera el paquete ejecutando `mvn clean package` seguido de `jpackage`.
3. **Autocorrección Estricta:** Si ocurre cualquier error de compilación, dependencia faltante en Maven o excepción de JavaFX, lee el *stack trace* completo, corrige los archivos involucrados y repite la compilación automáticamente sin detenerte a pedir intervención manual.
4. **Nota Crítica sobre JavaFX + `jpackage`:** Utiliza siempre `Launcher.java` (que no extiende de `Application` y llama a `App.main(args)`) como `Main-Class` en el `MANIFEST.MF` para evitar el error *"JavaFX runtime components are missing"* al ejecutar el `.jar` o el `.exe`.

---

## 6. Especificación del Script de Instalador (`build-installer.ps1`)
El script está implementado en `desktop/build-installer.ps1` y produce el instalador en `dist/`:

```powershell
# Limpiar y empaquetar Fat-JAR (perfil "windows": JavaFX con nativos win)
mvn -Pwindows clean package -DskipTests

# Crear carpeta de salida
New-Item -ItemType Directory -Force -Path "dist"

# Generar instalador nativo para Windows (.exe)
jpackage `
  --input target `
  --name "ContaIA Desktop" `
  --app-version "2.1.0" `
  --vendor "ContaIA Local" `
  --main-jar contaia-desktop-2.1.0.jar `
  --main-class com.contaia.Launcher `
  --type exe `
  --win-dir-chooser `
  --win-menu `
  --win-shortcut `
  --dest dist
```
