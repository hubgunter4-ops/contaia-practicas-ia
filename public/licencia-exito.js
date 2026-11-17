// ContaIA · Bloque 62: página de éxito del checkout de la licencia.
//
// Lee ?session_id= de la URL y canjea la llave con
// GET /api/license/redeem. Si el pago aún se está procesando (409),
// reintenta cada 5 s hasta 2 minutos y luego pide recargar. No guarda
// nada: la llave solo se muestra en esta página para que el usuario la
// copie y la active en la app de escritorio.
(function () {
  var estado = document.getElementById("estado");
  var tarjeta = document.getElementById("licencia");
  var params = new URLSearchParams(window.location.search);
  var sessionId = params.get("session_id") || "";
  var intentos = 0;
  var MAX_INTENTOS = 24;

  function mostrarError(mensaje) {
    estado.className = "status error";
    estado.textContent = mensaje;
  }

  function mostrarLlave(datos) {
    estado.className = "status";
    estado.textContent = "Licencia activa para " + datos.email + ".";
    var caja = document.createElement("div");
    caja.className = "key-box";
    caja.style.marginTop = "14px";
    var llave = document.createElement("code");
    llave.className = "key";
    llave.id = "llave-licencia";
    llave.textContent = datos.key;
    var boton = document.createElement("button");
    boton.type = "button";
    boton.textContent = "Copiar llave";
    boton.addEventListener("click", function () {
      var hecho = function () { boton.textContent = "Copiada ✓"; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(datos.key).then(hecho, function () { boton.textContent = "No se pudo copiar; selecciónala a mano"; });
      } else {
        var rango = document.createRange();
        rango.selectNodeContents(llave);
        var seleccion = window.getSelection();
        seleccion.removeAllRanges();
        seleccion.addRange(rango);
        try { document.execCommand("copy"); hecho(); } catch (e) { boton.textContent = "No se pudo copiar; selecciónala a mano"; }
      }
    });
    caja.appendChild(llave);
    caja.appendChild(boton);
    tarjeta.appendChild(caja);
  }

  function canjear() {
    intentos += 1;
    fetch("/api/license/redeem?session_id=" + encodeURIComponent(sessionId), { cache: "no-store" })
      .then(function (respuesta) {
        return respuesta.json().then(function (datos) { return { ok: respuesta.ok, estado: respuesta.status, datos: datos }; });
      })
      .then(function (resultado) {
        if (resultado.ok) { mostrarLlave(resultado.datos); return; }
        if (resultado.estado === 409 && intentos < MAX_INTENTOS) {
          estado.innerHTML = '<span class="spinner" aria-hidden="true"></span>El pago aún se está procesando… reintentando.';
          window.setTimeout(canjear, 5000);
          return;
        }
        mostrarError(resultado.datos && resultado.datos.error
          ? resultado.datos.error
          : "No se pudo obtener tu licencia. Recarga la página o escríbenos.");
      })
      .catch(function () {
        if (intentos < MAX_INTENTOS) {
          window.setTimeout(canjear, 5000);
          return;
        }
        mostrarError("No hay conexión. Recarga la página cuando vuelva internet.");
      });
  }

  if (!sessionId) {
    mostrarError("Falta el identificador de la sesión de pago. Vuelve al checkout o escríbenos.");
    return;
  }
  canjear();
})();
