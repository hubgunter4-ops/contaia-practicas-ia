
      "use strict";
      var $ = function(s, r){ return (r||document).querySelector(s); };
      var $$ = function(s, r){ return Array.prototype.slice.call((r||document).querySelectorAll(s)); };
      var fmt = function(n){ return "$" + n.toLocaleString("es-MX",{minimumFractionDigits:2, maximumFractionDigits:2}); };

      /* ---------- Guardado del cascarón ---------- */
      var saveBox = $("#savestate"), saveText = $("#savestate-text"), saveTimer = null;
      function markDirty(what){
        saveBox.classList.add("saving");
        saveText.textContent = "Guardando " + what + "…";
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(function(){
          saveBox.classList.remove("saving");
          var d = new Date();
          var hh = ("0"+d.getHours()).slice(-2), mm = ("0"+d.getMinutes()).slice(-2);
          saveText.textContent = "Guardado · " + hh + ":" + mm;
        }, 900);
      }

      /* ---------- Toast ---------- */
      var toastEl = $("#toast"), toastTimer = null;
      function toast(msg){
        toastEl.textContent = msg;
        toastEl.classList.add("show");
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function(){ toastEl.classList.remove("show"); }, 3400);
      }

      /* ---------- Pestañas (quedan montadas) ---------- */
      function switchTab(id){
        $$(".tab").forEach(function(t){ t.setAttribute("aria-selected", t.getAttribute("data-tab")===id ? "true" : "false"); });
        $$(".panel").forEach(function(p){ p.classList.toggle("active", p.id === "panel-"+id); });
        window.scrollTo({top:0, behavior:"smooth"});
      }
      $$(".tab").forEach(function(t){ t.addEventListener("click", function(){ switchTab(t.getAttribute("data-tab")); }); });
      $$("[data-goto]").forEach(function(b){ b.addEventListener("click", function(){ switchTab(b.getAttribute("data-goto")); }); });
      function setBadge(tab, text, cls){
        var b = document.querySelector('[data-badge="'+tab+'"]');
        if (!b) return;
        b.textContent = text || "";
        b.className = "badge" + (cls ? " " + cls : "");
      }

      /* ---------- Contexto del cascarón ---------- */
      ["ctx-rfc","ctx-sesion"].forEach(function(id){
        $("#"+id).addEventListener("change", function(){
          markDirty("el contexto");
          toast("Contexto actualizado en el cascarón: todas las pestañas trabajan ya con esta selección.");
        });
      });

      /* ---------- Monitor: conteo global ---------- */
      function refreshMonitorBadge(){
        var open = 0;
        if (!$("#al-cfdi").classList.contains("resolved")) open++;
        if (!$("#al-pagos").classList.contains("resolved")) open++;
        if (!$("#al-tablas").classList.contains("resolved")) open++;
        if (!$("#al-conc").classList.contains("resolved")) open++;
        if (!$("#al-pol").classList.contains("resolved")) open++;
        if (!$("#al-diot").classList.contains("resolved")) open++;
        if (!$("#al-papeles").classList.contains("resolved")) open++;
        setBadge("monitor", open ? String(open) : "", open ? "red" : "ok");
      }

      /* ---------- CFDI: validación SAT a petición ---------- */
      $("#btn-sat").addEventListener("click", function(){
        var st = $("#sat-status");
        st.textContent = "Validando ante el SAT…";
        markDirty("la validación");
        setTimeout(function(){
          st.innerHTML = "<b>Validación SAT:</b> 5 comprobantes vigentes · <b>A-1004</b> sigue marcado porque su RFC receptor no coincide con el perfil fiscal de la sesión.";
          toast("Lote validado ante el SAT: 5 vigentes, 1 observación.");
        }, 1100);
      });

      /* ---------- Asistente ---------- */
      var chatlog = $("#chatlog"), chatInput = $("#chat-input");
      var answers = {
        alertas: "Hay <b>2 alertas</b> en el lote: <b>A-1002</b> (PPD con complemento parcial: P-0201 cubrió $15,000.00 y quedan $27,300.00 de saldo) y <b>A-1004</b> (el RFC receptor no coincide con el perfil de la sesión). Puedes verificarlas en la pestaña CFDI.",
        pagos: "Falta complementar <b>A-1002</b> por $27,300.00: ya tiene un pago de $15,000.00 (P-0201) y el resto sigue como saldo insoluto. En Tablas de complementos verás esa misma diferencia abierta.",
        total: "Los ingresos del mes suman <b>$83,430.00</b> en 4 facturas tipo I. Sin la nota de crédito E-0501 (−$2,320.00), el neto del periodo es $81,110.00."
      };
      function ask(q, label){
        var u = document.createElement("div"); u.className = "msg user"; u.textContent = label || q;
        chatlog.appendChild(u);
        var key = "total";
        var low = q.toLowerCase();
        if (low.indexOf("alerta") >= 0) key = "alertas";
        else if (low.indexOf("pago") >= 0 || low.indexOf("complement") >= 0) key = "pagos";
        else if (low.indexOf("total") >= 0 || low.indexOf("suma") >= 0 || low.indexOf("ingreso") >= 0) key = "total";
        else key = "alertas";
        setTimeout(function(){
          var b = document.createElement("div"); b.className = "msg bot"; b.innerHTML = answers[key];
          chatlog.appendChild(b);
          chatlog.scrollTop = chatlog.scrollHeight;
        }, 450);
      }
      $$(".chipbtn").forEach(function(c){ c.addEventListener("click", function(){ ask(c.getAttribute("data-q"), c.textContent); }); });
      $("#chat-send").addEventListener("click", function(){ if (chatInput.value.trim()){ ask(chatInput.value); chatInput.value = ""; } });
      chatInput.addEventListener("keydown", function(e){ if (e.key === "Enter"){ e.preventDefault(); $("#chat-send").click(); } });

      /* ---------- Tablas: diferencia en vivo ---------- */
      var totales = [29000, 42300, 11600];
      function recalcTablas(){
        var totalDif = 0;
        $$("#tablas-body tr").forEach(function(row, i){
          var pag = parseFloat($(".pago-input", row).value) || 0;
          var dif = totales[i] - pag;
          totalDif += dif;
          $(".dif", row).textContent = fmt(dif);
          $(".dif", row).style.color = dif === 0 ? "var(--ok)" : "var(--red)";
          $(".dif", row).style.fontWeight = dif === 0 ? "400" : "700";
        });
        $("#tablas-total").textContent = fmt(totalDif);
        var callout = $("#tablas-callout"), btn = $("#btn-export-tabla"), hint = $("#tablas-hint");
        if (totalDif === 0){
          callout.className = "callout teal";
          callout.innerHTML = "<b>Diferencia en 0.00.</b> La tabla cuadra contra el lote CFDI y puede exportarse.";
          btn.disabled = false; hint.textContent = "Lista para exportar.";
          setBadge("tablas", "0.00", "ok");
          $("#al-tablas").classList.add("resolved");
          $("#al-tablas-tag").textContent = "Resuelto"; $("#al-tablas-tag").className = "tag ok";
          $("#al-tablas-desc").textContent = "La diferencia cerró en 0.00 y la tabla quedó exportable.";
        } else {
          callout.className = "callout amber";
          callout.innerHTML = "<b>Diferencia abierta: " + fmt(totalDif) + ".</b> Ajusta los pagos aplicados hasta cerrarla en 0.00.";
          btn.disabled = true; hint.textContent = "La exportación se habilita cuando la diferencia total es 0.00.";
          setBadge("tablas", totalDif.toLocaleString("es-MX"), "red");
          $("#al-tablas").classList.remove("resolved");
          $("#al-tablas-tag").textContent = "Pendiente"; $("#al-tablas-tag").className = "tag warn";
          $("#al-tablas-desc").textContent = "La tabla de complementos no puede exportarse hasta cerrar la diferencia en 0.00.";
        }
        refreshMonitorBadge();
      }
      $$(".pago-input").forEach(function(inp){
        inp.addEventListener("input", function(){ recalcTablas(); markDirty("la tabla"); });
      });
      $("#btn-export-tabla").addEventListener("click", function(){
        var rows = [["Factura","Total","Pagos aplicados","Diferencia"]];
        $$("#tablas-body tr").forEach(function(row, i){
          var pag = parseFloat($(".pago-input", row).value) || 0;
          rows.push([$(".mono", row).textContent, totales[i].toFixed(2), pag.toFixed(2), (totales[i]-pag).toFixed(2)]);
        });
        download("tabla-complementos-octubre-2026.csv", rows.map(function(r){ return r.join(","); }).join("\n"), "text/csv");
        toast("Tabla exportada: la diferencia quedó en 0.00.");
      });
      recalcTablas();

      /* ---------- Descargas reales (archivos generados en la página) ---------- */
      function download(name, content, type){
        var blob = new Blob([content], {type: type + ";charset=utf-8"});
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function(){ URL.revokeObjectURL(a.href); }, 2000);
      }
      $("#btn-diot").addEventListener("click", function(){
        function f(v){ return v; }
        var lines = [
          ["PIM190823CD2","Proveedora Industrial MX","03","36465.52","5834.48"].join("|") + "|".repeat(49),
          ["SLO200517EF3","Servicios López, S.C.","06","6250.00","1000.00"].join("|") + "|".repeat(49),
          ["GAB180204GH4","Grupo Andares del Bajío","03","13206.90","2113.10"].join("|") + "|".repeat(49)
        ];
        download("diot-octubre-2026.txt", lines.join("\r\n"), "text/plain");
        markDirty("la DIOT");
        toast("Archivo DIOT de octubre descargado (54 campos por registro).");
      });

      /* ---------- Pagos 2.0: subpestañas ---------- */
      $$(".subtab").forEach(function(st){
        st.addEventListener("click", function(){
          $$(".subtab").forEach(function(x){ x.setAttribute("aria-selected", x===st ? "true" : "false"); });
          $$(".subpanel").forEach(function(p){ p.classList.toggle("active", p.id === "sub-" + st.getAttribute("data-sub")); });
        });
      });

      /* ---------- Conciliación → Pólizas ---------- */
      var concState = { pend: 4, conf: 0, rech: 0, confirmedLabels: [] };
      function refreshConc(){
        $("#conc-pend").textContent = concState.pend;
        $("#conc-conf").textContent = concState.conf;
        $("#conc-rech").textContent = concState.rech;
        setBadge("conciliacion", concState.pend ? String(concState.pend) : "", concState.pend ? "" : "ok");
        $("#btn-to-polizas").disabled = concState.conf === 0;
        $("#conc-hint").textContent = concState.conf === 0
          ? "Confirma al menos un candidato para habilitar el envío."
          : concState.conf + " confirmado(s) listos para viajar a Pólizas, sin recapturar nada.";
        $("#al-conc-n").textContent = concState.pend;
        if (concState.pend === 0){
          $("#al-conc").classList.add("resolved");
          $("#al-conc-tag").textContent = "Resuelto"; $("#al-conc-tag").className = "tag ok";
        } else {
          $("#al-conc").classList.remove("resolved");
          $("#al-conc-tag").textContent = "Pendiente"; $("#al-conc-tag").className = "tag warn";
        }
        refreshMonitorBadge();
      }
      $$("[data-decide]").forEach(function(btn){
        btn.addEventListener("click", function(){
          var cand = btn.closest(".cand");
          if (cand.classList.contains("decided")) return;
          cand.classList.add("decided");
          var isConf = btn.getAttribute("data-decide") === "confirm";
          $$("[data-decide]", cand).forEach(function(b){ b.disabled = true; });
          if (isConf){
            $(".decided-tag", cand).hidden = false;
            concState.conf++; concState.confirmedLabels.push(btn.getAttribute("data-label"));
          } else {
            $(".rejected-tag", cand).hidden = false;
            concState.rech++;
          }
          concState.pend--;
          markDirty("la conciliación");
          refreshConc();
        });
      });
      $("#btn-to-polizas").addEventListener("click", function(){
        var box = $("#pol-fuentes");
        concState.confirmedLabels.forEach(function(label){
          if (box.querySelector('[data-src="conc-' + label + '"]')) return;
          var b = document.createElement("button");
          b.className = "srcbtn"; b.setAttribute("data-src", "conc-" + label); b.setAttribute("aria-pressed", "false");
          b.innerHTML = "<span>Movimiento conciliado <b>" + label + "</b> <span class='tag ok'>desde Conciliación</span></span><span class='on'>Seleccionar</span>";
          box.appendChild(b);
          bindSrc(b);
        });
        $("#pol-fuentes-empty").style.display = "none";
        markDirty("las fuentes de Pólizas");
        toast("Confirmados enviados a Pólizas: ya aparecen como fuentes con su origen.");
        switchTab("polizas");
        refreshPolHint();
      });

      /* ---------- Pólizas: fuentes, borrador, aprobación → Libro ---------- */
      var polSeq = 0, polAprobadas = 0;
      function selectedSrcs(){ return $$("#pol-fuentes .srcbtn").filter(function(b){ return b.getAttribute("aria-pressed") === "true"; }); }
      function refreshPolHint(){
        var n = selectedSrcs().length;
        $("#btn-gen-poliza").disabled = n === 0;
        $("#pol-hint").textContent = n === 0 ? "Selecciona al menos una fuente." : n + " fuente(s) seleccionada(s).";
      }
      function bindSrc(b){
        b.addEventListener("click", function(){
          var on = b.getAttribute("aria-pressed") === "true";
          b.setAttribute("aria-pressed", on ? "false" : "true");
          $(".on", b).textContent = on ? "Seleccionar" : "Seleccionada ✓";
          markDirty("las fuentes");
          refreshPolHint();
        });
      }
      $$("#pol-fuentes .srcbtn").forEach(bindSrc);
      $("#btn-gen-poliza").addEventListener("click", function(){
        var srcs = selectedSrcs();
        var total = 0, names = [];
        srcs.forEach(function(b){
          var m = b.textContent.match(/\$([\d,]+\.\d{2})/);
          if (m) total += parseFloat(m[1].replace(/,/g, ""));
          names.push(b.getAttribute("data-src").replace(/^conc-/, ""));
        });
        var base = Math.round(total / 1.16 * 100) / 100, iva = Math.round((total - base) * 100) / 100;
        polSeq++;
        var folio = "P-00" + polSeq;
        $("#pol-folio").textContent = folio;
        $("#pol-lines").innerHTML =
          "<tr><td data-l='Cuenta'>Clientes</td><td data-l='Concepto'>Reconocimiento de la venta</td><td data-l='Debe' class='num'>" + fmt(total) + "</td><td data-l='Haber' class='num'>—</td></tr>" +
          "<tr><td data-l='Cuenta'>Ventas</td><td data-l='Concepto'>Base gravada 16%</td><td data-l='Debe' class='num'>—</td><td data-l='Haber' class='num'>" + fmt(base) + "</td></tr>" +
          "<tr><td data-l='Cuenta'>IVA trasladado</td><td data-l='Concepto'>IVA por pagar</td><td data-l='Debe' class='num'>—</td><td data-l='Haber' class='num'>" + fmt(iva) + "</td></tr>";
        $("#pol-debe").textContent = fmt(total);
        $("#pol-haber").textContent = fmt(total);
        $("#pol-origen").textContent = names.join(" · ");
        $("#pol-borrador-card").hidden = false;
        $("#btn-aprobar-poliza").disabled = false;
        $("#btn-aprobar-poliza").textContent = "Aprobar y contabilizar";
        setBadge("polizas", "1 borrador", "");
        $("#al-pol").classList.remove("resolved");
        $("#al-pol-title").textContent = "Pólizas · Borrador " + folio + " por aprobar";
        $("#al-pol-desc").textContent = "El borrador cuadra Debe = Haber y espera tu aprobación para crear el asiento en Libro.";
        $("#al-pol-tag").textContent = "Por aprobar"; $("#al-pol-tag").className = "tag warn";
        refreshMonitorBadge();
        markDirty("el borrador de póliza");
        $("#pol-borrador-card").scrollIntoView({behavior:"smooth", block:"start"});
      });
      $("#btn-aprobar-poliza").addEventListener("click", function(){
        var folio = $("#pol-folio").textContent;
        var total = parseFloat($("#pol-debe").textContent.replace(/[$,]/g, "")) || 0;
        var base = Math.round(total / 1.16 * 100) / 100, iva = Math.round((total - base) * 100) / 100;
        addAsiento("Póliza " + folio + " aprobada", [
          { cuenta: "Clientes", concepto: "Desde póliza " + folio, debe: total, haber: 0 },
          { cuenta: "Ventas", concepto: "Desde póliza " + folio, debe: 0, haber: base },
          { cuenta: "IVA trasladado", concepto: "Desde póliza " + folio, debe: 0, haber: iva }
        ]);
        polAprobadas++;
        this.disabled = true; this.textContent = "Aprobada ✓ · asiento creado en Libro";
        setBadge("polizas", polAprobadas + " aprobada(s)", "ok");
        $("#al-pol").classList.add("resolved");
        $("#al-pol-title").textContent = "Pólizas · " + folio + " contabilizada";
        $("#al-pol-desc").textContent = "Su asiento ya existe en Libro diario con el origen marcado.";
        $("#al-pol-tag").textContent = "Resuelto"; $("#al-pol-tag").className = "tag ok";
        refreshMonitorBadge();
        markDirty("la póliza aprobada");
        toast("Póliza " + folio + " aprobada: su asiento ya está en Libro diario.");
      });

      /* ---------- Libro diario ---------- */
      var libroSeq = 2, libroAsientos = 2;
      var tData = { "Bancos": {d: 50000, h: 12400}, "Capital social": {d: 0, h: 50000}, "Sueldos y salarios": {d: 12400, h: 0}, "Clientes": {d: 0, h: 0}, "Ventas": {d: 0, h: 0}, "IVA trasladado": {d: 0, h: 0} };
      function renderT(){
        var html = "";
        Object.keys(tData).forEach(function(k){
          var t = tData[k];
          if (t.d === 0 && t.h === 0) return;
          var saldo = t.d - t.h;
          html += "<div class='tacct'><div class='t-head'>" + k + "</div><div class='t-cols'><div>" + (t.d ? fmt(t.d) : "—") + "</div><div class='r'>" + (t.h ? fmt(t.h) : "—") + "</div></div>" +
            "<div class='t-saldo'><span>Saldo</span><b>" + fmt(Math.abs(saldo)) + (saldo < 0 ? " acreedor" : " deudor") + "</b></div></div>";
        });
        $("#taccounts").innerHTML = html || "<div class='empty'>Sin movimientos todavía.</div>";
      }
      function refreshLibro(){
        var D = 0, H = 0;
        Object.keys(tData).forEach(function(k){ D += tData[k].d; H += tData[k].h; });
        $("#libro-debe").textContent = fmt(D).replace(".00","");
        $("#libro-haber").textContent = fmt(H).replace(".00","");
        var ok = D === H;
        $("#libro-estado").textContent = ok ? "Cuadrada" : "Diferencia";
        $("#libro-estado").style.color = ok ? "var(--ok)" : "var(--red)";
        $("#libro-estado-note").textContent = ok ? "Debe = Haber" : "Revisa los asientos";
        $("#libro-count").textContent = libroAsientos;
        setBadge("libro", String(libroAsientos), "ok");
        renderT();
      }
      function addAsiento(concepto, lines){
        libroSeq++; libroAsientos++;
        var folio = "L-00" + libroSeq;
        var body = $("#libro-body"), html = "";
        lines.forEach(function(ln, i){
          if (!tData[ln.cuenta]) tData[ln.cuenta] = {d: 0, h: 0};
          tData[ln.cuenta].d += ln.debe; tData[ln.cuenta].h += ln.haber;
          html += "<tr>" + (i === 0 ? "<td data-l='Asiento' class='mono' rowspan='" + lines.length + "'>" + folio + "</td>" : "") +
            "<td data-l='Cuenta'>" + ln.cuenta + "</td><td data-l='Concepto'>" + ln.concepto + "</td>" +
            "<td data-l='Debe' class='num'>" + (ln.debe ? fmt(ln.debe) : "—") + "</td><td data-l='Haber' class='num'>" + (ln.haber ? fmt(ln.haber) : "—") + "</td></tr>";
        });
        body.insertAdjacentHTML("beforeend", html);
        refreshLibro();
      }
      $("#btn-add-asiento").addEventListener("click", function(){
        var concepto = $("#as-concepto").value.trim() || "Asiento manual";
        var ctaD = $("#as-debe-cta").value.trim(), ctaH = $("#as-haber-cta").value.trim();
        var monto = parseFloat($("#as-monto").value) || 0;
        if (!ctaD || !ctaH || monto <= 0){ toast("Completa cuenta al Debe, cuenta al Haber y un monto mayor a cero."); return; }
        addAsiento(concepto, [
          { cuenta: ctaD, concepto: concepto, debe: monto, haber: 0 },
          { cuenta: ctaH, concepto: concepto, debe: 0, haber: monto }
        ]);
        markDirty("el libro diario");
        toast("Asiento agregado: la balanza sigue cuadrada y las cuentas T se actualizaron.");
        $("#as-concepto").value = ""; $("#as-debe-cta").value = ""; $("#as-haber-cta").value = ""; $("#as-monto").value = "";
      });
      refreshLibro();

      /* ---------- Papeles: generar, procedencia, descargar ---------- */
      $("#btn-gen-papel").addEventListener("click", function(){
        $("#papel-card").hidden = false;
        $("#al-papeles").classList.add("resolved");
        $("#al-papeles-title").textContent = "Papeles IA · Papel de octubre generado";
        $("#al-papeles-tag").textContent = "Listo"; $("#al-papeles-tag").className = "tag ok";
        setBadge("papeles", "Listo", "ok");
        refreshMonitorBadge();
        markDirty("el papel de trabajo");
        $("#papel-card").scrollIntoView({behavior:"smooth", block:"start"});
      });
      $$(".cell-src").forEach(function(td){
        td.addEventListener("click", function(){
          var box = $("#papel-srcline");
          box.textContent = "Procedencia · " + td.getAttribute("data-src");
          box.classList.add("show");
        });
      });
      $("#btn-papel-csv").addEventListener("click", function(){
        var csv = "Cliente,Base,IVA trasladado,Total\nComercial del Centro S.A.,16000.00,2560.00,18560.00\nProveedora Industrial MX,36465.52,5834.48,42300.00\nServicios López S.C.,6250.00,1000.00,7250.00\nTotales,58715.52,9394.48,68110.00";
        download("papel-ingresos-iva-octubre-2026.csv", csv, "text/csv");
        toast("Papel descargado con la procedencia de cada cifra.");
      });
      $("#btn-papel-confirm").addEventListener("click", function(){
        markDirty("el papel confirmado");
        toast("Papel confirmado y cerrado para octubre 2026.");
      });

      /* ---------- Nómina: cálculo en vivo ---------- */
      var brackets = [
        { lim: 746.04, tasa: 0.0192, cuota: 0 },
        { lim: 6332.05, tasa: 0.064, cuota: 14.32 },
        { lim: 11128.01, tasa: 0.1088, cuota: 371.83 },
        { lim: 12935.82, tasa: 0.16, cuota: 893.63 },
        { lim: 15537.71, tasa: 0.1792, cuota: 1182.88 },
        { lim: 31366.49, tasa: 0.2136, cuota: 1716.57 },
        { lim: 49000.00, tasa: 0.2352, cuota: 5092.17 },
        { lim: Infinity, tasa: 0.30, cuota: 8242.18 }
      ];
      function calcISR(base){
        var prev = 0.01;
        for (var i = 0; i < brackets.length; i++){
          var b = brackets[i];
          if (base <= b.lim){ return (base - prev) * b.tasa + b.cuota; }
          prev = b.lim + 0.01;
        }
        return 0;
      }
      function recalcNomina(){
        var salario = parseFloat($("#nom-salario").value) || 0;
        var dias = parseFloat($("#nom-dias").value) || 0;
        var extras = parseFloat($("#nom-extras").value) || 0;
        var sueldo = salario * dias / 30;
        var gravable = sueldo + extras;
        var isr = calcISR(gravable);
        var subsidio = gravable <= 9420 ? 390 : 0;
        var sbcDiario = (salario / 30) * 1.0452;
        var imss = sbcDiario * dias * 0.02375;
        var neto = gravable - isr - imss + subsidio;
        $("#nom-sueldo").textContent = fmt(sueldo);
        $("#nom-extra-out").textContent = fmt(extras);
        $("#nom-isr").textContent = "−" + fmt(isr);
        $("#nom-subsidio").textContent = fmt(subsidio);
        $("#nom-imss").textContent = "−" + fmt(imss);
        $("#nom-neto").textContent = fmt(neto);
      }
      ["nom-salario","nom-dias","nom-extras"].forEach(function(id){
        $("#"+id).addEventListener("input", recalcNomina);
      });
      recalcNomina();
      $("#btn-nom-guardar").addEventListener("click", function(){
        markDirty("el borrador de nómina");
        $("#nom-saved-note").textContent = "Borrador guardado en la sesión Octubre 2026 · neto " + $("#nom-neto").textContent + " para «Empleado Demo 01».";
        setBadge("nomina", "Borrador", "ok");
        toast("Borrador de nómina guardado en la sesión.");
      });

      refreshMonitorBadge();
    