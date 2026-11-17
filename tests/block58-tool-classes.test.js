// Bloque 58: clases para las herramientas — inventario de videos,
// detección de host y render del aula (lista y detalle).
import test from "node:test";
import assert from "node:assert/strict";
import { courseModules } from "../src/course.js";
import { exercises } from "../src/exercises.js";
import { renderClassroom } from "../src/classroom.js";
import { getHostMode, isClassesHost, isToolsHost, normalizeHostname } from "../src/app/host.js";
import {
  PLANNED_TOOL_VIDEOS, TOOL_CLASSES, TOOL_CLASS_VIDEOS, buildVideoInventory,
  toolClassById, toolClassByToolId, toolClassVideoStatus,
} from "../src/course/tool-classes.js";
import { TOOL_DEFINITIONS } from "../src/tools/catalog.js";

test("la detección de host distingue clases, herramientas y otros", () => {
  assert.equal(getHostMode("clases.contaia.site"), "classes");
  assert.equal(getHostMode("CLASES.CONTAIA.SITE"), "classes");
  assert.equal(getHostMode("clases.contaia.site:443"), "classes");
  assert.equal(getHostMode("clases.localhost"), "classes");
  assert.equal(getHostMode("contaia.site"), "tools");
  assert.equal(getHostMode("www.contaia.site"), "tools");
  assert.equal(getHostMode("tools.localhost"), "tools");
  assert.equal(getHostMode("127.0.0.1"), "other");
  assert.equal(getHostMode("localhost"), "other");
  assert.equal(getHostMode(""), "other");
  assert.equal(getHostMode(null), "other");
  assert.equal(normalizeHostname("  ContaIA.Site. "), "contaia.site");
  assert.equal(isClassesHost("clases.contaia.site"), true);
  assert.equal(isClassesHost("contaia.site"), false);
  assert.equal(isToolsHost("contaia.site"), true);
  assert.equal(isToolsHost("clases.contaia.site"), false);
});

test("hay una clase por herramienta, en el orden del catálogo, con objetivo y pasos del catálogo", () => {
  assert.equal(TOOL_CLASSES.length, 9);
  assert.equal(TOOL_CLASSES.length, TOOL_DEFINITIONS.length);
  for (const [index, toolClass] of TOOL_CLASSES.entries()) {
    const tool = TOOL_DEFINITIONS[index];
    assert.equal(toolClass.toolId, tool.id, tool.id);
    assert.equal(toolClass.id, `clase-${tool.id}`, tool.id);
    assert.equal(toolClass.toolName, tool.title, tool.id);
    assert.equal(toolClass.toolSection, tool.section, tool.id);
    assert.equal(toolClass.toolHash, `#${tool.appHash}`, tool.id);
    assert.equal(toolClass.featureSlug, tool.descriptionSlug, tool.id);
    assert.equal(toolClass.objective, tool.description, tool.id);
    assert.deepEqual(toolClass.steps, tool.steps, tool.id);
    assert.ok(toolClass.steps.length > 0, tool.id);
    assert.equal(toolClass.availability, tool.availability, tool.id);
    assert.ok(toolClass.moduleId, tool.id);
    assert.ok(courseModules.some(({ id }) => id === toolClass.moduleId), tool.id);
  }
  // Mapeo clase → módulo del curso donde se aprende la herramienta.
  assert.deepEqual(
    Object.fromEntries(TOOL_CLASSES.map((toolClass) => [toolClass.toolId, toolClass.moduleId])),
    {
      cfdi: "modulo-04", "cfdi-ai": "modulo-10", reconciliation: "modulo-05",
      accounting: "modulo-04", ledger: "modulo-06", diot: "modulo-09",
      workpapers: "modulo-08", payroll: "modulo-03", monitor: "modulo-09",
    },
  );
});

test("cada clase tiene video real o guion planificado, nunca ambos ni ninguno, y nunca un video falso", () => {
  for (const toolClass of TOOL_CLASSES) {
    const hasVideo = Boolean(toolClass.video);
    const hasPlanned = Boolean(toolClass.planned);
    assert.notEqual(hasVideo, hasPlanned, `${toolClass.id}: video XOR planificado`);
    if (hasVideo) {
      assert.equal(toolClass.video, TOOL_CLASS_VIDEOS[toolClass.toolId]);
      assert.equal(toolClass.video.kind, "brand");
      assert.ok(toolClass.video.src.startsWith("/brand/"), toolClass.id);
      assert.ok(toolClass.video.poster.endsWith(".webp"), toolClass.id);
    } else {
      const planned = toolClass.planned;
      assert.equal(planned, PLANNED_TOOL_VIDEOS[toolClass.toolId]);
      assert.ok(planned.title.length > 0, toolClass.id);
      assert.ok(planned.durationSeconds > 0 && planned.durationSeconds <= 60, toolClass.id);
      assert.ok(planned.functions.length >= 3, toolClass.id);
      // Las funciones del guion son los pasos del catálogo, textuales:
      // el guion no inventa funciones que la herramienta no tiene.
      assert.deepEqual(planned.functions, toolClass.steps, toolClass.id);
      assert.ok(planned.beats.length >= 3, toolClass.id);
    }
    assert.equal(toolClassVideoStatus(toolClass), hasVideo ? "video" : "proximamente", toolClass.id);
  }
  assert.equal(toolClassVideoStatus(toolClassById("clase-cfdi")), "video");
  assert.equal(toolClassVideoStatus(toolClassById("clase-accounting")), "proximamente");
  assert.equal(toolClassVideoStatus(null), "proximamente");
});

test("los buscadores de clases devuelven la clase o null", () => {
  assert.equal(toolClassById("clase-cfdi")?.toolId, "cfdi");
  assert.equal(toolClassByToolId("payroll")?.id, "clase-payroll");
  assert.equal(toolClassByToolId("monitor")?.toolHash, "#monitor");
  assert.equal(toolClassById("clase-no-existe"), null);
  assert.equal(toolClassByToolId("no-existe"), null);
});

test("el inventario cuenta 30 huecos de módulo y 9 de herramienta: 13 videos existen, 26 faltan", () => {
  const inventory = buildVideoInventory();
  assert.equal(inventory.modules.length, 10);
  assert.equal(inventory.tools.length, 9);
  // M1–M3 completos (apertura, cierre, instrucciones); M4 sin cierre;
  // M5–M10 sin videos.
  for (const module of inventory.modules) {
    if (["modulo-01", "modulo-02", "modulo-03"].includes(module.moduleId)) {
      assert.deepEqual([module.apertura, module.cierre, module.instrucciones], [true, true, true], module.moduleId);
    } else if (module.moduleId === "modulo-04") {
      assert.deepEqual([module.apertura, module.cierre, module.instrucciones], [true, false, true], module.moduleId);
    } else {
      assert.deepEqual([module.apertura, module.cierre, module.instrucciones], [false, false, false], module.moduleId);
    }
  }
  assert.deepEqual(inventory.totals, {
    moduleSlots: 30, moduleExisting: 11, moduleMissing: 19,
    toolSlots: 9, toolExisting: 2, toolMissing: 7,
    existing: 13, missing: 26,
  });
  assert.deepEqual(
    inventory.tools.filter((tool) => tool.hasVideo).map((tool) => tool.toolId).sort(),
    ["cfdi", "cfdi-ai"],
  );
  assert.deepEqual(
    inventory.tools.filter((tool) => !tool.hasVideo).map((tool) => tool.toolId).sort(),
    ["accounting", "diot", "ledger", "monitor", "payroll", "reconciliation", "workpapers"],
  );
  assert.equal(inventory.tools.find((tool) => tool.toolId === "cfdi")?.source, "brand");
});

const fakeState = (activeModuleId) => ({
  activeModuleId,
  completedModules: new Set(),
  coursePhaseIndex: 0,
  practiceStepIndex: 0,
  highestUnlockedPhase: 0,
  storageWarning: "",
  tutor: { avatarState: "idle", voiceEnabled: false },
});

function renderClassroomWith(classroomUi) {
  return renderClassroom({
    modules: courseModules, exercises,
    state: fakeState("modulo-01"),
    classroomUi,
  });
}

test("el aula muestra la lista de clases para las herramientas en el panel", () => {
  const html = renderClassroomWith({ lessonId: "modulo-01-apertura" });
  assert.ok(html.includes('data-testid="classroom-tool-classes"'));
  assert.ok(html.includes("Clases para las herramientas"));
  assert.ok(html.includes('data-action="classroom-tool-class"'));
  assert.ok(html.includes('data-tool-class="clase-cfdi"'));
  assert.ok(html.includes('data-tool-class="clase-accounting"'));
  assert.ok(html.includes("Próximamente"));
  // Sin host de clases, la lista vive solo en el panel: la lección
  // del módulo sigue siendo la vista principal.
  assert.ok(html.includes("classroom-moments"));
});

test("en el host de clases la lista lidera el escenario del aula", () => {
  const html = renderClassroomWith({ lessonId: "modulo-01-apertura", classesHost: true });
  const stage = html.indexOf('data-testid="classroom-stage"');
  const list = html.indexOf('data-testid="classroom-tool-classes"');
  const heading = html.indexOf("classroom-stage-heading");
  assert.ok(stage >= 0 && list > stage && list < heading, "la lista va antes del encabezado del escenario");
});

test("la clase del CFDI muestra su video real y el enlace directo a la herramienta", () => {
  const html = renderClassroomWith({ lessonId: "modulo-01-apertura", toolClassId: "clase-cfdi" });
  assert.ok(html.includes('data-testid="tool-class-detail"'));
  assert.ok(html.includes('data-tool-class="clase-cfdi"'));
  assert.ok(html.includes("/brand/cfdi-demo-video.mp4"));
  assert.ok(html.includes("tool-class-video"));
  assert.ok(html.includes('href="#cfdi"'));
  assert.ok(html.includes('data-action="classroom-tool-class-back"'));
  assert.ok(html.includes("CLASE PARA LA HERRAMIENTA"));
  // El detalle sustituye la lección: no hay momentos ni navegación
  // entre lecciones del módulo.
  assert.ok(!html.includes("classroom-moments"));
  assert.ok(!html.includes("classroom-lesson-nav"));
});

test("la clase sin video muestra el hueco «Próximamente» con su guion y sin reproductor", () => {
  const html = renderClassroomWith({ lessonId: "modulo-01-apertura", toolClassId: "clase-accounting" });
  assert.ok(html.includes('data-testid="tool-class-detail"'));
  assert.ok(html.includes("Próximamente"));
  assert.ok(html.includes("De un CFDI a tu primera póliza"));
  assert.ok(html.includes("tool-class-soon"));
  assert.ok(!html.includes("tool-class-video"), "sin contenedor de video cuando no hay video");
  assert.ok(html.includes('href="#polizas"'));
  assert.ok(html.includes("Genera el borrador y revisa las cuentas"));
});

test("una clase de herramienta desconocida no rompe el aula: se muestra la lección", () => {
  const html = renderClassroomWith({ lessonId: "modulo-01-apertura", toolClassId: "clase-no-existe" });
  assert.ok(!html.includes('data-testid="tool-class-detail"'));
  assert.ok(html.includes("classroom-moments"));
});
