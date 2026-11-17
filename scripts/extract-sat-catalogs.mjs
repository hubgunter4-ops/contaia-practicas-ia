// ContaIA · Bloque 60: extrae los catálogos oficiales del SAT a módulos JS.
// Uso (una sola vez por actualización del SAT):
//   node scripts/extract-sat-catalogs.mjs --package /ruta/a/@cfdi/catalogos/dist/index.mjs --xls /ruta/a/catCFDI.xls
//
// FUENTES (procedencia honesta, ver BLOCK60.md):
// - Los 12 catálogos pequeños vienen de @cfdi/catalogos v4.0.17 (npm, MIT,
//   repo MisaelMa/node-cfdi), cuyos archivos son auto-generados por
//   @cfdi/catalogos-codegen a partir de catCFDI.xsd y catCFDI.xlsx
//   OFICIALES del SAT. Publicado 2026-04-29. El portal del SAT devolvió
//   403 desde este entorno, así que no se pudo descargar el archivo
//   oficial directamente; el paquete es la mejor fuente verificable.
// - c_ClaveProdServ, c_ClaveUnidad y c_TasaOCuota (que el paquete excluye
//   por tamaño) vienen del libro oficial catCFDI.xls del SAT (versión 4,
//   revisión 0, publicación 2020-12-29), copia incluida en el repo público
//   jcruzrey/catCFDI (src/main/resources/origen/catCFDI.xls, 37 MB).
//   Verificado contra el CSV de Carta Porte con vigencia 2024-07-17:
//   0 altas de bienes entre 2021 y 2024; c_ClaveUnidad tiene 2.418
//   entradas, igual que el conteo oficial actual (oct 2026).
//
// El script NO se ejecuta en el build ni en los tests: solo genera los
// archivos de src/sat-catalogs/ que sí se commitean. Para regenerar hay
// que volver a conseguir las dos fuentes (ver BLOCK60.md).
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import XLSX from "xlsx";

const rawArgs = process.argv.slice(2);
const args = {};
for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (!arg.startsWith("--")) continue;
  const [key, inlineValue] = arg.slice(2).split("=");
  args[key] = inlineValue ?? rawArgs[i + 1];
  if (inlineValue === undefined) i += 1;
}
const packagePath = args.package;
const xlsPath = args.xls;
if (!packagePath || !xlsPath) {
  console.error("Uso: node scripts/extract-sat-catalogs.mjs --package <index.mjs de @cfdi/catalogos> --xls <catCFDI.xls>");
  process.exit(2);
}
const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "sat-catalogs");

const pkg = await import(pathToFileURL(path.resolve(packagePath)).href);

// --- Catálogos pequeños (del paquete @cfdi/catalogos) ---
// Cada lista trae { value, label|descripcion, deprecated, ...extras }.
const SMALL = [
  ["formaPago", "FormaPagoList", "c_FormaPago"],
  ["metodoPago", "MetodoPagoList", "c_MetodoPago"],
  ["tipoComprobante", "TipoComprobanteList", "c_TipoDeComprobante"],
  ["impuesto", "ImpuestoList", "c_Impuesto"],
  ["tipoFactor", "TipoFactorList", "c_TipoFactor"],
  ["moneda", "MonedaList", "c_Moneda"],
  ["pais", "PaisList", "c_Pais"],
  ["regimenFiscal", "RegimenFiscalList", "c_RegimenFiscal"],
  ["usoCfdi", "usoCFDIList", "c_UsoCFDI"],
  ["tipoRelacion", "TipoRelacionList", "c_TipoRelacion"],
  ["objetoImp", "ObjetoImpList", "c_ObjetoImp"],
  ["exportacion", "ExportacionList", "c_Exportacion"],
];
const small = {};
for (const [key, listName, satName] of SMALL) {
  const list = pkg[listName];
  if (!Array.isArray(list)) throw new Error(`Falta la lista ${listName} en el paquete`);
  small[key] = {
    sat: satName,
    entries: list.map((entry) => {
      const out = { code: String(entry.value), description: String(entry.label ?? entry.descripcion ?? "") };
      if (entry.deprecated) out.deprecated = true;
      if (entry.deprecatedReason) out.deprecatedReason = String(entry.deprecatedReason);
      if (entry.personType) out.personType = entry.personType;
      if (entry.startDate) out.startDate = String(entry.startDate);
      if (entry.endingDate) out.endingDate = String(entry.endingDate);
      return out;
    }),
  };
}

// --- Catálogos grandes (del libro oficial catCFDI.xls) ---
const workbook = XLSX.read(readFileSync(xlsPath), { type: "buffer" });
const sheetRows = (name) => XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: "" });
// Las hojas llevan título + versión + fila vacía + encabezados; los datos
// empiezan en la fila siguiente a la que contiene el nombre del catálogo.
const dataRows = (name) => {
  const rows = sheetRows(name);
  const headerIndex = rows.findIndex((row) => row.some((cell) => String(cell).trim() === name));
  if (headerIndex < 0) throw new Error(`No se encontró el encabezado de ${name}`);
  return rows.slice(headerIndex + 1).filter((row) => String(row[0]).trim() !== "");
};

const claveProdServ = dataRows("c_ClaveProdServ").map((row) => [
  String(row[0]).trim().padStart(8, "0"),
  String(row[1]).trim(),
]);
const claveUnidad = dataRows("c_ClaveUnidad").map((row) => [
  String(row[0]).trim(),
  String(row[1]).trim(),
]);
// c_TasaOCuota tiene una sub-fila de encabezado ("Valor mínimo / Valor
// máximo") antes de los datos; se salta por no tener impuesto ni factor.
// El XLS guarda el impuesto por NOMBRE ("IVA", "IVA Crédito aplicado del
// 50%", "IEPS", "ISR"); se guarda el código de c_Impuesto para validar
// contra el parser, que trae el código.
const impuestoNameToCode = { IVA: "002", "IVA Crédito aplicado del 50%": "002", IEPS: "003", ISR: "001" };
const tasaOCuota = dataRows("c_TasaOCuota")
  .filter((row) => String(row[3]).trim() !== "" && String(row[4]).trim() !== "")
  .map((row) => ({
    kind: String(row[0]).trim(),
    min: row[1] === "" ? null : Number(row[1]),
    max: row[2] === "" ? null : Number(row[2]),
    impuesto: impuestoNameToCode[String(row[3]).trim()] ?? String(row[3]).trim(),
    factor: String(row[4]).trim(),
    traslado: String(row[5]).trim() === "Sí",
    retencion: String(row[6]).trim() === "Sí",
  }));

// --- Escritura ---
const header = (source) => `// Generado por scripts/extract-sat-catalogs.mjs (Bloque 60).
// ${source}
// No editar a mano: regenerar con el script.
`;

writeFileSync(path.join(outDir, "catalogs.js"), `${header("Catálogos pequeños: @cfdi/catalogos v4.0.17 (npm, MIT), auto-generado desde catCFDI.xsd y catCFDI.xlsx oficiales del SAT; publicado 2026-04-29; consultado 2026-11-17. c_TasaOCuota: libro oficial catCFDI.xls del SAT, versión 2 rev. 2, publicación 2020-12-29.")}
export const SAT_CATALOGS_META = Object.freeze({
  smallSource: "@cfdi/catalogos v4.0.17 (npm, MIT) · auto-generado desde catCFDI.xsd y catCFDI.xlsx oficiales del SAT · publicado 2026-04-29",
  xlsSource: "catCFDI.xls oficial del SAT · c_ClaveProdServ v4 rev. 0, c_ClaveUnidad v2 rev. 0, c_TasaOCuota v2 rev. 2 · publicación 2020-12-29",
  retrieved: "2026-11-17",
  note: "El portal del SAT devolvió 403 desde este entorno; ver BLOCK60.md para la procedencia completa y las comprobaciones.",
});

export const SAT_CATALOGS = Object.freeze(${JSON.stringify(small, null, 2)});

export const TASA_O_CUOTA = Object.freeze(${JSON.stringify(tasaOCuota, null, 2)});
`);

const escapeTemplate = (text) => String(text).replaceAll("\\\\", "\\\\\\\\").replaceAll("\`", "\\\\\`").replaceAll("\${", "\\\\\${");
writeFileSync(path.join(outDir, "clave-unidad.js"), `${header("c_ClaveUnidad: 2.418 entradas del libro oficial catCFDI.xls del SAT (v2 rev. 0, publicación 2020-12-29). Formato compacto: una línea por entrada, código|nombre.")}
export const CLAVE_UNIDAD_DATA = \`${claveUnidad.map(([code, name]) => `${escapeTemplate(code)}|${escapeTemplate(name)}`).join("\\n")}\`;
`);

writeFileSync(path.join(outDir, "clave-prod-serv.js"), `${header("c_ClaveProdServ: 52.513 entradas del libro oficial catCFDI.xls del SAT (v4 rev. 0, publicación 2020-12-29). Formato compacto: una línea por entrada, código|descripción. Se carga solo bajo demanda (import dinámico) para no inflar el paquete inicial.")}
export const CLAVE_PROD_SERV_DATA = \`${claveProdServ.map(([code, description]) => `${escapeTemplate(code)}|${escapeTemplate(description)}`).join("\\n")}\`;
`);

console.log("Catálogos pequeños:");
for (const [key, value] of Object.entries(small)) console.log(`  ${value.sat}: ${value.entries.length} entradas`);
console.log(`c_TasaOCuota: ${tasaOCuota.length} filas`);
console.log(`c_ClaveUnidad: ${claveUnidad.length} entradas`);
console.log(`c_ClaveProdServ: ${claveProdServ.length} entradas`);
