// ContaIA · Lógica de la pantalla de inicio (Fase 2).
//
// Script clásico (sin Node, sin imports): solo habla con el proceso
// principal por window.contaiaInicio (start-preload.js). Pasos:
// Contador -> RFC -> Sesión. Sin sesión activa no se abre el tablero:
// el botón "Entrar" es el único camino a la ventana principal.

(function () {
  const $ = (id) => document.getElementById(id);
  const api = window.contaiaInicio;

  let contadorActivo = null;
  let rfcActivo = null;
  let contadorConPin = null;

  function showError(message) {
    const el = $('error');
    if (!message) {
      el.style.display = 'none';
      el.textContent = '';
      return;
    }
    el.style.display = 'block';
    el.textContent = message;
  }

  function showStep(name) {
    for (const step of ['step-contador', 'step-rfc', 'step-sesion', 'step-pin']) {
      $(step).classList.toggle('hidden', step !== name);
    }
  }

  function setBreadcrumb() {
    const parts = ['Inicio'];
    if (contadorActivo) parts.push(contadorActivo.nombre);
    if (rfcActivo) parts.push(rfcActivo.rfc);
    $('breadcrumb').innerHTML = parts.map((p, i) => (i === parts.length - 1 ? `<b>${p}</b>` : p)).join(' &gt; ');
  }

  function li(title, sub, buttonLabel, onClick) {
    const item = document.createElement('li');
    const text = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = title;
    text.appendChild(strong);
    if (sub) {
      const small = document.createElement('small');
      small.textContent = sub;
      text.appendChild(small);
    }
    const button = document.createElement('button');
    button.textContent = buttonLabel;
    button.addEventListener('click', onClick);
    item.appendChild(text);
    item.appendChild(button);
    return item;
  }

  async function loadContadores() {
    showError(null);
    const contadores = await api.listContadores();
    const list = $('contador-list');
    list.innerHTML = '';
    for (const contador of contadores) {
      list.appendChild(
        li(contador.nombre, contador.pin_hash ? 'Con PIN' : 'Sin PIN', 'Abrir', () => openContador(contador))
      );
    }
    showStep('step-contador');
    setBreadcrumb();
  }

  async function openContador(contador) {
    showError(null);
    if (contador.pin_hash) {
      contadorConPin = contador;
      $('pin-value').value = '';
      showStep('step-pin');
      $('pin-value').focus();
      return;
    }
    contadorActivo = contador;
    await loadRfcs();
  }

  async function loadRfcs() {
    showError(null);
    const rfcs = await api.listRfcs(contadorActivo.id);
    $('rfc-sub').textContent = `RFC de ${contadorActivo.nombre}.`;
    $('rfc-limit').textContent =
      rfcs.length >= 1
        ? 'Licencia de Pruebas: 1 RFC de 1. Para crear otro RFC, compra la licencia.'
        : '';
    const list = $('rfc-list');
    list.innerHTML = '';
    for (const rfc of rfcs) {
      list.appendChild(
        li(rfc.rfc, rfc.razon_social, 'Elegir', () => {
          rfcActivo = rfc;
          loadSesiones();
        })
      );
    }
    showStep('step-rfc');
    setBreadcrumb();
  }

  async function loadSesiones() {
    showError(null);
    const sesiones = await api.listSesiones({ contadorId: contadorActivo.id, rfc: rfcActivo.rfc });
    $('sesion-sub').textContent = `Sesiones de ${rfcActivo.rfc} (${rfcActivo.razon_social}).`;
    const list = $('sesion-list');
    list.innerHTML = '';
    for (const sesion of sesiones) {
      list.appendChild(
        li(sesion.nombre, sesion.periodo, 'Entrar', () => enterSesion(sesion))
      );
    }
    showStep('step-sesion');
    setBreadcrumb();
  }

  async function enterSesion(sesion) {
    showError(null);
    try {
      await api.enter({ contadorId: contadorActivo.id, rfc: rfcActivo.rfc, sesionId: sesion.id });
    } catch (error) {
      showError(error && error.message ? error.message : 'No se pudo entrar a la sesión.');
    }
  }

  async function loadResume() {
    try {
      const resume = await api.getResume();
      if (!resume) return false;
      $('resume-text').textContent =
        `${resume.contador.nombre} / ${resume.rfc.rfc} / ${resume.sesion.nombre} (${resume.sesion.periodo})`;
      $('resume-card').classList.remove('hidden');
      $('resume-enter').onclick = async () => {
        contadorActivo = resume.contador;
        rfcActivo = resume.rfc;
        await enterSesion(resume.sesion);
      };
      $('resume-other').onclick = () => {
        $('resume-card').classList.add('hidden');
        loadContadores();
      };
      return true;
    } catch {
      return false;
    }
  }

  $('contador-create').addEventListener('click', async () => {
    showError(null);
    try {
      const contador = await api.createContador({
        nombre: $('contador-nombre').value,
        pin: $('contador-pin').value || null,
      });
      $('contador-nombre').value = '';
      $('contador-pin').value = '';
      contadorActivo = contador;
      await loadRfcs();
    } catch (error) {
      showError(error && error.message ? error.message : 'No se pudo crear el contador.');
    }
  });

  $('pin-check').addEventListener('click', async () => {
    showError(null);
    try {
      const ok = await api.verifyPin({ contadorId: contadorConPin.id, pin: $('pin-value').value });
      if (!ok) {
        showError('PIN incorrecto.');
        return;
      }
      contadorActivo = contadorConPin;
      contadorConPin = null;
      await loadRfcs();
    } catch (error) {
      showError(error && error.message ? error.message : 'No se pudo verificar el PIN.');
    }
  });

  $('pin-cancel').addEventListener('click', () => {
    contadorConPin = null;
    loadContadores();
  });

  $('rfc-create').addEventListener('click', async () => {
    showError(null);
    try {
      const rfc = await api.createRfc({
        contadorId: contadorActivo.id,
        rfc: $('rfc-value').value,
        razonSocial: $('rfc-razon').value,
      });
      $('rfc-value').value = '';
      $('rfc-razon').value = '';
      rfcActivo = rfc;
      await loadSesiones();
    } catch (error) {
      showError(error && error.message ? error.message : 'No se pudo agregar el RFC.');
    }
  });

  $('sesion-create').addEventListener('click', async () => {
    showError(null);
    try {
      const sesion = await api.createSesion({
        contadorId: contadorActivo.id,
        rfc: rfcActivo.rfc,
        nombre: $('sesion-nombre').value,
        periodo: $('sesion-periodo').value,
      });
      $('sesion-nombre').value = '';
      $('sesion-periodo').value = '';
      await enterSesion(sesion);
    } catch (error) {
      showError(error && error.message ? error.message : 'No se pudo crear la sesión.');
    }
  });

  loadResume().then((hadResume) => {
    if (!hadResume) loadContadores();
  });
})();
