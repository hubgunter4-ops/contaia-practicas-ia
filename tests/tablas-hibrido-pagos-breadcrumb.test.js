// Fase 2, Paso 3 — Breadcrumb siempre visible: Usuario, RFC, Sesión.
//
// En la cabecera del área de Pagos, un breadcrumb permanente con los
// tres niveles en orden: usuario, RFC o cliente seleccionado, y sesión
// o clasificación activa. Si falta un nivel, el breadcrumb lo muestra
// como pendiente y expone el motivo (que las pestañas del Paso 6
// usarán para quedarse vacías con ese motivo). Ningún nivel se
// inventa: sin login no hay identidad de usuario en cliente (la
// aporta el contexto interno de ContaIA, en servidor, Fase 3), y la
// sesión la crea el selector del Paso 5.
//
// Los datos de prueba se construyen aquí mismo, sin fixtures
// externos; este test no escribe ninguna cifra del video como valor
// esperado.

import test from "node:test";
import assert from "node:assert/strict";
import {
  breadcrumbPagos,
  nombreSesionPagos,
  renderBreadcrumbPagos,
  renderTablasHibridoWorkspace,
  resetTablasHibridoWorkspace,
  tablasHibridoState,
} from "../src/tablas-hibrido/workspace.js";

const PERFIL = {
  id: "p1",
  name: "Empresa Ejemplo SA de CV",
  rfc: "AAA010101AAA",
  regimen: "601",
};

test("breadcrumb: con los tres niveles está completo y sin motivo", () => {
  assert.deepEqual(
    breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" }),
    {
      niveles: [
        { clave: "usuario", etiqueta: "Usuario", valor: "manuel" },
        { clave: "rfc", etiqueta: "RFC", valor: "AAA010101AAA" },
        { clave: "sesion", etiqueta: "Sesión", valor: "Cobranza enero" },
      ],
      completo: true,
      faltantes: [],
      motivo: "",
    },
  );
});

test("breadcrumb: cada nivel que falta queda como pendiente con su motivo", () => {
  const sinUsuario = breadcrumbPagos({ usuario: null, rfc: "AAA010101AAA", sesion: "Cobranza enero" });
  assert.equal(sinUsuario.completo, false);
  assert.deepEqual(sinUsuario.faltantes, ["usuario"]);
  assert.equal(sinUsuario.motivo, "Falta identificar al usuario");
  assert.equal(sinUsuario.niveles[0].valor, null);

  const sinRfc = breadcrumbPagos({ usuario: "manuel", rfc: null, sesion: "Cobranza enero" });
  assert.deepEqual(sinRfc.faltantes, ["rfc"]);
  assert.equal(sinRfc.motivo, "Falta elegir el RFC o cliente");

  const sinSesion = breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: null });
  assert.deepEqual(sinSesion.faltantes, ["sesion"]);
  assert.equal(sinSesion.motivo, "Falta elegir o crear una sesión");
});

test("breadcrumb: el motivo es el del primer nivel que falta, en orden", () => {
  const vacio = breadcrumbPagos({});
  assert.deepEqual(vacio.faltantes, ["usuario", "rfc", "sesion"]);
  assert.equal(vacio.motivo, "Falta identificar al usuario");

  const soloSesion = breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA" });
  assert.deepEqual(soloSesion.faltantes, ["sesion"]);
  assert.equal(soloSesion.motivo, "Falta elegir o crear una sesión");
});

test("breadcrumb: un texto vacío o en blanco cuenta como nivel que falta", () => {
  const vacio = breadcrumbPagos({ usuario: "  ", rfc: "", sesion: "Cobranza enero" });
  assert.deepEqual(vacio.faltantes, ["usuario", "rfc"]);
  assert.equal(vacio.niveles[0].valor, null);
  assert.equal(vacio.niveles[1].valor, null);
  assert.equal(vacio.niveles[2].valor, "Cobranza enero");
});

test("breadcrumb: el nombre de la sesión se lee sin inventarlo", () => {
  assert.equal(nombreSesionPagos(null), null);
  assert.equal(nombreSesionPagos(undefined), null);
  assert.equal(nombreSesionPagos({ nombre: "Cobranza enero" }), "Cobranza enero");
  assert.equal(nombreSesionPagos({ name: "Cobranza febrero" }), "Cobranza febrero");
  assert.equal(nombreSesionPagos("  Cobranza marzo  "), "Cobranza marzo");
  assert.equal(nombreSesionPagos({ id: "s1" }), "s1");
  assert.equal(nombreSesionPagos({}), "Sesión activa");
  assert.equal(nombreSesionPagos(""), null);
});

test("breadcrumb: el panel muestra los tres niveles en orden, unidos por ›", () => {
  const html = renderBreadcrumbPagos(
    breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: "Cobranza enero" }),
  );
  assert.ok(html.includes("data-th-pagos-breadcrumb"), "el panel lleva su marcador");
  const orden = ["Usuario: manuel", "RFC: AAA010101AAA", "Sesión: Cobranza enero"]
    .map((texto) => html.indexOf(texto));
  assert.ok(orden.every((pos) => pos >= 0), "los tres niveles se ven con su valor");
  assert.ok(orden[0] < orden[1] && orden[1] < orden[2], "los niveles van en orden Usuario, RFC, Sesión");
  assert.ok(html.includes("›"), "los niveles se unen con ›");
  assert.ok(!html.includes("pendiente"), "completo no muestra ningún pendiente");
  assert.ok(!html.includes("th-pagos-ruta-motivo"), "completo no muestra motivo");
});

test("breadcrumb: el nivel que falta se muestra como pendiente con su motivo", () => {
  const html = renderBreadcrumbPagos(
    breadcrumbPagos({ usuario: "manuel", rfc: "AAA010101AAA", sesion: null }),
  );
  assert.ok(html.includes("Sesión: pendiente"), "la sesión que falta se muestra como pendiente");
  assert.ok(html.includes("is-pendiente"), "el nivel pendiente lleva su clase");
  assert.ok(html.includes("Falta elegir o crear una sesión"), "se muestra el motivo");
  assert.ok(html.includes("Usuario: manuel"), "los niveles que sí están se ven con su valor");
});

test("breadcrumb: los valores se escapan, nunca se inyectan como HTML", () => {
  const html = renderBreadcrumbPagos(
    breadcrumbPagos({ usuario: "<script>alert(1)</script>", rfc: "AAA010101AAA", sesion: null }),
  );
  assert.ok(!html.includes("<script>alert(1)</script>"), "el valor no se inyecta como HTML");
  assert.ok(html.includes("&lt;script&gt;"), "el valor se escapa");
});

test("breadcrumb: sin perfil ni sesión, el área de Pagos muestra los tres niveles pendientes", () => {
  resetTablasHibridoWorkspace();
  try {
    const html = renderTablasHibridoWorkspace({});
    const migas = html.match(/data-th-pagos-breadcrumb/g) || [];
    assert.equal(migas.length, 1, "el breadcrumb es uno solo y siempre visible");
    assert.ok(html.includes("Usuario: pendiente"), "sin usuario el nivel queda pendiente");
    assert.ok(html.includes("RFC: pendiente"), "sin perfil el RFC queda pendiente");
    assert.ok(html.includes("Sesión: pendiente"), "sin sesión el nivel queda pendiente");
    assert.ok(html.includes("Falta identificar al usuario"), "se muestra el motivo del primer nivel que falta");
    assert.ok(
      html.indexOf("data-th-pagos-breadcrumb") < html.indexOf("data-th-pagos-subir"),
      "el breadcrumb va en la cabecera del área de Pagos, antes del botón de subida",
    );
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("breadcrumb: con perfil y sesión, el render muestra el RFC y la sesión", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
    const html = renderTablasHibridoWorkspace({ profiles: [PERFIL] });
    assert.ok(html.includes("RFC: AAA010101AAA"), "con perfil activo el breadcrumb muestra su RFC");
    assert.ok(html.includes("Sesión: Cobranza enero"), "con sesión activa el breadcrumb muestra su nombre");
    assert.ok(html.includes("Usuario: pendiente"), "sin login el usuario sigue pendiente, no inventado");
    assert.ok(html.includes("Falta identificar al usuario"), "el motivo es el del usuario, el primer nivel que falta");
    assert.ok(!html.includes("Sesión: pendiente"), "la sesión activa ya no es pendiente");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("breadcrumb: con usuario, RFC y sesión, el render está completo y sin motivo", () => {
  resetTablasHibridoWorkspace();
  try {
    tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
    const html = renderTablasHibridoWorkspace({ profiles: [PERFIL], usuario: "manuel" });
    assert.ok(html.includes("Usuario: manuel"), "con usuario en el contexto el breadcrumb lo muestra");
    assert.ok(html.includes("RFC: AAA010101AAA"), "el RFC se muestra");
    assert.ok(html.includes("Sesión: Cobranza enero"), "la sesión se muestra");
    assert.ok(!html.includes("pendiente"), "completo no muestra ningún pendiente");
    assert.ok(!html.includes("th-pagos-ruta-motivo"), "completo no muestra motivo");
  } finally {
    resetTablasHibridoWorkspace();
  }
});

test("breadcrumb: refleja el estado vivo en cada render y vuelve a pendiente al restablecer", () => {
  resetTablasHibridoWorkspace();
  try {
    const sinSesion = renderTablasHibridoWorkspace({ profiles: [PERFIL] });
    assert.ok(sinSesion.includes("Sesión: pendiente"), "sin sesión el nivel es pendiente");
    tablasHibridoState.pagosSesion = { nombre: "Cobranza enero" };
    const conSesion = renderTablasHibridoWorkspace({ profiles: [PERFIL] });
    assert.ok(conSesion.includes("Sesión: Cobranza enero"), "al activar la sesión el breadcrumb la muestra");
    const deNuevo = renderTablasHibridoWorkspace({ profiles: [PERFIL] });
    assert.ok(deNuevo.includes("Sesión: Cobranza enero"), "en un segundo render dentro de la sesión sigue ahí");
    resetTablasHibridoWorkspace();
    const restablecido = renderTablasHibridoWorkspace({ profiles: [PERFIL] });
    assert.ok(restablecido.includes("Sesión: pendiente"), "al restablecer, la sesión vuelve a pendiente");
  } finally {
    resetTablasHibridoWorkspace();
  }
});
