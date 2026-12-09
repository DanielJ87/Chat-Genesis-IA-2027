
/* ==========================================
   GENESIS IA 4.5
   MODULO EVOLUCION
   ========================================== */

(function () {
"use strict";

const VERSION = "4.5.0";
const STORAGE = "genesis_evolucion_v45";

let proyectos = [];
let proyectoActual = null;
let archivoActual = null;

const $ = id => document.getElementById(id);

function crearId() {
  return Date.now().toString(36) +
    Math.random().toString(36).slice(2,8);
}

function leerDatos() {
  try {
    const datos = JSON.parse(
      localStorage.getItem(STORAGE) || "{}"
    );

    proyectos = Array.isArray(datos.proyectos)
      ? datos.proyectos : [];

    proyectoActual = proyectos[0]?.id || null;

  } catch(e) {
    proyectos = [];
  }
}

function guardarDatos() {
  try {
    localStorage.setItem(
      STORAGE,
      JSON.stringify({version:VERSION, proyectos})
    );

    estado("Cambios guardados correctamente.");
    return true;

  } catch(e) {
    estado("Error al guardar los datos.");
    return false;
  }
}

function estado(mensaje) {
  const elemento = $("evoEstado");
  if(elemento) elemento.textContent = mensaje;
}

function obtenerProyecto() {
  return proyectos.find(
    p => p.id === proyectoActual
  ) || null;
}

function obtenerArchivo() {
  const p = obtenerProyecto();

  return p ? p.archivos.find(
    a => a.id === archivoActual
  ) || null : null;
}

function descargar(nombre, contenido) {
  const blob = new Blob(
    [contenido],
    {type:"application/json;charset=utf-8"}
  );

  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");

  enlace.href = url;
  enlace.download = nombre;
  enlace.click();

  setTimeout(() => URL.revokeObjectURL(url),1000);
}

/* CREAR PROYECTO */

function nuevoProyecto() {
  const nombre = prompt("Nombre del proyecto:");

  if(!nombre || !nombre.trim()) return;

  const proyecto = {
    id:crearId(),
    nombre:nombre.trim(),
    fecha:new Date().toISOString(),
    archivos:[]
  };

  proyectos.push(proyecto);
  proyectoActual = proyecto.id;
  archivoActual = null;

  guardarDatos();
  mostrar();
}

/* ELIMINAR PROYECTO */

function borrarProyecto() {
  const p = obtenerProyecto();

  if(!p) return;

  if(!confirm("¿Eliminar este proyecto y sus archivos?"))
    return;

  proyectos = proyectos.filter(
    x => x.id !== p.id
  );

  proyectoActual = proyectos[0]?.id || null;
  archivoActual = null;

  guardarDatos();
  mostrar();
}

/* CREAR ARCHIVO */

function nuevoArchivo() {
  const p = obtenerProyecto();

  if(!p) {
    estado("Primero creá un proyecto.");
    return;
  }

  const nombre = prompt("Nombre del archivo:");

  if(!nombre || !nombre.trim()) return;

  const archivo = {
    id:crearId(),
    nombre:nombre.trim(),
    contenido:"",
    fecha:new Date().toISOString()
  };

  p.archivos.push(archivo);
  archivoActual = archivo.id;

  guardarDatos();
  mostrar();
}

/* EDITAR ARCHIVO */

function guardarArchivo() {
  const archivo = obtenerArchivo();

  if(!archivo) return;

  const editor = $("evoEditor");

  if(!editor) return;

  archivo.contenido = editor.value;
  archivo.fecha = new Date().toISOString();

  guardarDatos();
}

/* BORRAR ARCHIVO */

function borrarArchivo() {
  const p = obtenerProyecto();
  const a = obtenerArchivo();

  if(!p || !a) return;

  if(!confirm("¿Eliminar este archivo?")) return;

  p.archivos = p.archivos.filter(
    x => x.id !== a.id
  );

  archivoActual = null;

  guardarDatos();
  mostrar();
}

/* EXPORTAR PROYECTO */

function exportarProyecto() {
  const p = obtenerProyecto();

  if(!p) return;

  descargar(
    "GENESIS_PROYECTO.json",
    JSON.stringify(p,null,2)
  );
}

/* RESPALDO COMPLETO */

function respaldoCompleto() {
  descargar(
    "GENESIS_RESPALDO.json",
    JSON.stringify({
      version:VERSION,
      fecha:new Date().toISOString(),
      proyectos
    },null,2)
  );

  estado("Respaldo descargado.");
}

/* IMPORTAR PROYECTOS */

function importarArchivo(input) {
  const archivo = input.files[0];

  if(!archivo) return;

  const lector = new FileReader();

  lector.onload = function() {
    try {
      const datos = JSON.parse(lector.result);

      const nuevos = datos.proyectos ||
        [datos];

      if(!Array.isArray(nuevos))
        throw new Error();

      nuevos.forEach(p => {
        if(!p || typeof p.nombre !== "string")
          return;

        proyectos.push({
          id:crearId(),
          nombre:p.nombre,
          fecha:new Date().toISOString(),
          archivos:Array.isArray(p.archivos)
            ? p.archivos.map(a => ({
                id:crearId(),
                nombre:a.nombre || "archivo.txt",
                contenido:a.contenido || "",
                fecha:new Date().toISOString()
              }))
            : []
        });
      });

      proyectoActual =
        proyectos[proyectos.length-1]?.id || null;

      guardarDatos();
      mostrar();

      estado("Importación completada.");

    } catch(e) {
      estado("El archivo no es válido.");
    }
  };

  lector.readAsText(archivo);
  input.value = "";
}

/* INTERFAZ */

function boton(texto, accion) {
  const b = document.createElement("button");

  b.textContent = texto;
  b.type = "button";
  b.onclick = accion;

  return b;
}

function mostrar() {
  const raiz = $("evoContenido");

  if(!raiz) return;

  raiz.textContent = "";

  raiz.appendChild(
    boton("NUEVO PROYECTO",nuevoProyecto)
  );

  raiz.appendChild(
    boton("NUEVO ARCHIVO",nuevoArchivo)
  );

  raiz.appendChild(
    boton("RESPALDAR TODO",respaldoCompleto)
  );

  const importar = document.createElement("input");
  importar.type = "file";
  importar.accept = ".json";
  importar.onchange = () => importarArchivo(importar);

  raiz.appendChild(importar);

  const lista = document.createElement("div");

  lista.innerHTML = "<h3>MIS PROYECTOS</h3>";

  proyectos.forEach(p => {
    lista.appendChild(
      boton(p.nombre,() => {
        proyectoActual = p.id;
        archivoActual = null;
        mostrar();
      })
    );
  });

  raiz.appendChild(lista);

  const p = obtenerProyecto();

  if(!p) return;

  const titulo = document.createElement("h3");
  titulo.textContent = p.nombre;
  raiz.appendChild(titulo);

  raiz.appendChild(
    boton("ELIMINAR PROYECTO",borrarProyecto)
  );

  raiz.appendChild(
    boton("EXPORTAR PROYECTO",exportarProyecto)
  );

  p.archivos.forEach(a => {
    raiz.appendChild(
      boton(a.nombre,() => {
        archivoActual = a.id;
        mostrar();
      })
    );
  });

  const a = obtenerArchivo();

  if(a) {
    const editor = document.createElement("textarea");

    editor.id = "evoEditor";
    editor.value = a.contenido;
    editor.placeholder = "Editar archivo...";

    raiz.appendChild(editor);

    raiz.appendChild(
      boton("GUARDAR ARCHIVO",guardarArchivo)
    );

    raiz.appendChild(
      boton("BORRAR ARCHIVO",borrarArchivo)
    );
  }
}

/* INICIALIZACION */

function iniciar() {
  if(!$("genesisEvolucion")) return;

  leerDatos();
  mostrar();
}

window.GENESIS_EVOLUCION = {
  version:VERSION,
  iniciar:iniciar,
  respaldo:respaldoCompleto
};

if(document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",iniciar
  );
} else {
  iniciar();
}

})();
 
