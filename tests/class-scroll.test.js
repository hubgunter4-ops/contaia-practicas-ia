import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

// Desplazamiento al aula al abrir una clase y al revisar con Nora
// (reporte de Aurea, 2026-11-22): "Abrir" en el menú Clases de la barra
// solo cambiaba la clase actual y dejaba al alumno arriba de la página,
// y "Revisar con Nora" saltaba arriba al abrirse el chat, perdiendo el
// lugar de la práctica. Ambas rutas deben bajar a #classroom-stage.

test("Abrir clase desde la barra baja al aula, no al inicio", () => {
  const marker = main.indexOf("Bloque 43: lo mismo vale para data-class-module");
  assert.ok(marker >= 0, "falta la réplica del shell para data-class-module (Bloque 43)");
  const end = main.indexOf('const section = event.target.closest("[data-section]");', marker);
  assert.ok(end > marker, "no se encontró el fin del manejador del shell");
  const slice = main.slice(marker, end);
  assert.match(
    slice,
    /render\(\);\s*if \(!continuingCurrentClass\) narrateClassroomInstruction\(\);\s*document\.querySelector\("#classroom-stage"\)\?\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\);/,
    "el manejador del shell debe bajar a #classroom-stage tras renderizar, como el de la isla",
  );
  assert.ok(
    !/window\.scrollTo\(\{ top: 0/.test(slice),
    "el manejador del shell no debe volver arriba al abrir una clase",
  );
});

test("Revisar con Nora vuelve a la práctica tras renderizar", () => {
  const marker = main.indexOf('if (action.dataset.action === "classroom-lab-review")');
  assert.ok(marker >= 0, "falta el manejador classroom-lab-review");
  const end = main.indexOf('if (action.dataset.action === "classroom-lab-ask")', marker);
  assert.ok(end > marker, "no se encontró el fin del manejador classroom-lab-review");
  const slice = main.slice(marker, end);
  assert.match(
    slice,
    /render\(\);\s*document\.querySelector\("#classroom-stage"\)\?\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\);/,
    "Revisar con Nora debe bajar a #classroom-stage tras renderizar, como Abrir el laboratorio",
  );
});

test("Las rutas que ya bajaban al aula siguen haciéndolo", () => {
  const island = main.indexOf("function handleLearningClick(event)");
  assert.ok(island >= 0, "falta handleLearningClick");
  const islandSlice = main.slice(island, island + 2600);
  assert.match(
    islandSlice,
    /document\.querySelector\("#classroom-stage"\)\?\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\);/,
    "el manejador de la isla debe seguir bajando a #classroom-stage",
  );
  const open = main.indexOf('if (action.dataset.action === "classroom-lab-open")');
  assert.ok(open >= 0, "falta el manejador classroom-lab-open");
  const openSlice = main.slice(open, open + 900);
  assert.match(
    openSlice,
    /render\(\);\s*document\.querySelector\("#classroom-stage"\)\?\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\);/,
    "Abrir el laboratorio debe seguir bajando a #classroom-stage tras renderizar",
  );
});
