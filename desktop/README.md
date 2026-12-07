# ContaIA Desktop (v2.1 • Local Edition)

Suite fiscal de escritorio para Windows construida con **Java 21 + Maven + JavaFX 21**.
Procesa CFDI 4.0 (XML/ZIP) y Excel (`.xlsx`) 100% en local, sin conexión externa.

## Módulos

| Módulo | Estado | Detalle |
|---|---|---|
| Analizador CFDI 4.0 | ✅ Funcional | Drag & drop de `.xml`/`.zip`, tabla agrupada por clasificación, hallazgos (válidos, RFCs con alertas, complementos de pago), exportación a `.xlsx` con Apache POI. |
| Creador de Pagos 2.0 | ✅ Funcional | Flujo 3 pasos: carga `.xlsx` base → dictamen de RFC y montos → pólizas sugeridas (Cargo/Abono) con guardado de borrador. |
| DIOT | 🚧 En construcción | Generará el IVA por receptor desde el análisis CFDI. |
| Pólizas Sugeridas | 🚧 En construcción | Póliza por documento (cargo/abono con IVA y retenciones). |

## Requisitos

- JDK 21 (incluye `jpackage`)
- Maven 3.9+
- WiX Toolset 3.x (solo para el instalador `.exe`)

## Comandos (PowerShell, dentro de `desktop/`)

```powershell
# Verificar entorno
java -version; mvn -version; jpackage --version

# Compilar
mvn clean compile

# Pruebas unitarias (parser CFDI, ZIP, RFC, Excel, demo)
mvn test

# Ejecutar la app en desarrollo
mvn javafx:run

# Empaquetar fat-jar (perfil windows: JavaFX con DLLs nativas)
mvn -Pwindows clean package -DskipTests

# Generar el instalador ContaIA Desktop-2.1.0.exe en dist/
powershell -ExecutionPolicy Bypass -File .\build-installer.ps1
```

## Notas técnicas

- **Fat-jar + JavaFX**: el `MANIFEST` apunta a `com.contaia.Launcher` (no extiende
  `Application`) para evitar *"JavaFX runtime components are missing"*. El perfil
  Maven `windows` fija el clasificador `win` de los artefactos OpenJFX para que el
  fat-jar incluya las DLL nativas.
- **Parser CFDI**: StAX tolerante a prefijos (`cfdi:`, `tfd:`, `pago20:`); toma el
  IVA de `Impuestos/Traslados` a nivel comprobante (tasas 16% y 8%), detecta
  complementos de pago 2.0 y el UUID del TimbreFiscalDigital.
- **Demo**: el botón *Cargar muestra demo* genera 8 comprobantes realistas
  (ingresos, nota de crédito, 2 complementos de pago y 1 RFC inválido para
  probar las alertas).
