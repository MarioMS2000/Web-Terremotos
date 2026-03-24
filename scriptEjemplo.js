let firebaseConfig = {
    apiKey: "AIzaSyAvVFDaAQHh9lFBOwh_f6_aV4QNtWuKO_U",
    authDomain: "fir-web-20224.firebaseapp.com",
    projectId: "fir-web-20224",
    storageBucket: "fir-web-20224.firebasestorage.app",
    messagingSenderId: "13011313356",
    appId: "1:13011313356:web:4c122260c6702a07d65869"
};

firebase.initializeApp(firebaseConfig);

const db = firebase.firestore();
const auth = firebase.auth();
const provider = new firebase.auth.GoogleAuthProvider();

// URLs de la API
const TERREMOTOS_URL =
    "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson";

const TERREMOTOS_FILTRO_URL =
    "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson";

// Variables globales
let map1;
let map2;
let marcadoresCapaMap1;
let marcadoresCapaMap2;

// Esta variable nos dirá qué estamos mostrando en el mapa 1
// "api" o "favoritos"
let modoVistaMapa1 = "api";

// Usuario autenticado actualmente
let usuarioActual = null;

// Cache local de favoritos del usuario autenticado
let favoritosCache = [];

// Guardamos en memoria los terremotos de la API para poder repintarlos sin volver a pedirlos si queremos
let terremotosApiCache = [];

// ---------------------------------------------
// PUNTO DE ENTRADA
// ---------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
    initMaps();
    initFiltros();
    initAuth();
    initBotonesVista();
    initEventosPopup();
    cargarTerremotos();
});

// ---------------------------------------------
// INICIALIZAR MAPAS
// ---------------------------------------------
function initMaps() {
    map1 = L.map("map1").setView([20, 0], 2);
    map2 = L.map("map2").setView([20, 0], 2);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map1);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map2);

    marcadoresCapaMap1 = L.layerGroup().addTo(map1);
    marcadoresCapaMap2 = L.layerGroup().addTo(map2);
}

// ---------------------------------------------
// FILTROS DEL MAPA 2
// ---------------------------------------------
function initFiltros() {
    const formulario = document.getElementById("filtros-form");

    if (!formulario) {
        console.error("No se encontró el formulario de filtros");
        return;
    }

    formulario.addEventListener("submit", (event) => {
        event.preventDefault();

        const magnitud = document.getElementById("magnitud").value;
        const fechaInicio = document.getElementById("fechaInicio").value;
        const fechaFin = document.getElementById("fechaFin").value;

        if (fechaInicio && fechaFin && fechaInicio > fechaFin) {
            alert("La fecha de inicio no puede ser mayor que la fecha final");
            return;
        }

        cargarTerremotosFiltrados(magnitud, fechaInicio, fechaFin);
    });
}

// ---------------------------------------------
// CARGAR TERREMOTOS API (MAPA 1)
// ---------------------------------------------
async function cargarTerremotos() {
    try {
        const response = await fetch(TERREMOTOS_URL);

        if (!response.ok) {
            throw new Error("No se pudieron obtener los terremotos");
        }

        const data = await response.json();

        const terremotos = data.features || [];

        // Guardamos en cache para reutilizar después
        terremotosApiCache = terremotos;

        // Si en este momento estamos en modo API, lo pintamos
        if (modoVistaMapa1 === "api") {
            pintarTerremotosEnMapa(terremotosApiCache, marcadoresCapaMap1, "api");
        }

    } catch (error) {
        console.error("Error al cargar los terremotos:", error);
    }
}

// ---------------------------------------------
// CARGAR TERREMOTOS FILTRADOS (MAPA 2)
// ---------------------------------------------
async function cargarTerremotosFiltrados(magnitud, fechaInicio, fechaFin) {
    try {
        const url = construirUrlFiltros(magnitud, fechaInicio, fechaFin);
        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("No se pudieron obtener los terremotos filtrados");
        }

        const data = await response.json();
        const terremotos = data.features || [];

        // En el mapa 2 siempre mostramos resultados de API filtrados
        pintarTerremotosEnMapa(terremotos, marcadoresCapaMap2, "api");

    } catch (error) {
        console.error("Error al cargar los terremotos filtrados:", error);
    }
}

// ---------------------------------------------
// CONSTRUIR URL FILTROS
// ---------------------------------------------
function construirUrlFiltros(magnitud, fechaInicio, fechaFin) {
    const url = new URL(TERREMOTOS_FILTRO_URL);

    if (magnitud) {
        url.searchParams.set("minmagnitude", magnitud);
    }

    if (fechaInicio) {
        url.searchParams.set("starttime", fechaInicio);
    }

    if (fechaFin) {
        url.searchParams.set("endtime", fechaFin);
    }

    return url.toString();
}

// ---------------------------------------------
// PINTAR TERREMOTOS EN UN MAPA
// ---------------------------------------------
// listaTerremotos: array de terremotos
// grupoMarcadores: layerGroup donde pintar
// modoPopup: "api" o "favoritos"
function pintarTerremotosEnMapa(listaTerremotos, grupoMarcadores, modoPopup = "api") {
    grupoMarcadores.clearLayers();

    listaTerremotos.forEach((terremoto) => {
        // En los terremotos de la API el id suele venir en terremoto.id
        // En los favoritos de Firestore lo habremos guardado también en earthquakeId
        const coordenadas = obtenerCoordenadasTerremoto(terremoto);

        if (!coordenadas) return;

        const longitud = coordenadas[0];
        const latitud = coordenadas[1];

        const magnitud = obtenerMagnitudTerremoto(terremoto);
        const color = obtenerColorPorMagnitud(magnitud);

        const marcador = L.circleMarker([latitud, longitud], {
            color: color,
            fillColor: color,
            fillOpacity: 0.8,
            radius: magnitud ? magnitud * 2 : 3,
            weight: 1
        });

        marcador.bindPopup(crearPopupContent(terremoto, modoPopup));
        marcador.addTo(grupoMarcadores);
    });
}

// ---------------------------------------------
// FUNCIONES AUXILIARES PARA NORMALIZAR DATOS
// ---------------------------------------------
// Como la API y Firestore no tienen exactamente la misma forma,
// hacemos funciones auxiliares para leer los datos correctamente.

function obtenerIdTerremoto(terremoto) {
    return terremoto.id || terremoto.earthquakeId || terremoto.code;
}

function obtenerCoordenadasTerremoto(terremoto) {
    // Caso API USGS
    if (terremoto.geometry && terremoto.geometry.coordinates) {
        return terremoto.geometry.coordinates;
    }

    // Caso favorito guardado en Firestore
    if (terremoto.coordinates) {
        return terremoto.coordinates;
    }

    return null;
}

function obtenerPropiedadesTerremoto(terremoto) {
    // Caso API
    if (terremoto.properties) {
        return terremoto.properties;
    }

    // Caso Firestore
    return terremoto;
}

function obtenerMagnitudTerremoto(terremoto) {
    const props = obtenerPropiedadesTerremoto(terremoto);
    return props.mag;
}

// ---------------------------------------------
// COLOR SEGÚN MAGNITUD
// ---------------------------------------------
function obtenerColorPorMagnitud(magnitud) {
    if (magnitud === null || magnitud === undefined) {
        return "#F0F0F0";
    }

    if (magnitud < 1) {
        return "#F0F0F0";
    } else if (magnitud < 2) {
        return "#008000";
    } else if (magnitud < 3) {
        return "#808000";
    } else if (magnitud < 4) {
        return "#FFFF00";
    } else if (magnitud < 5) {
        return "#F0E130";
    } else if (magnitud < 6) {
        return "#FFA500";
    } else if (magnitud < 7) {
        return "#FF0000";
    } else {
        return "#FF00FF";
    }
}

// ---------------------------------------------
// CREAR CONTENIDO DEL POPUP
// ---------------------------------------------
function crearPopupContent(terremoto, modoPopup = "api") {
    const props = obtenerPropiedadesTerremoto(terremoto);

    const title = props.title || "Sin título";
    const time = props.time || null;
    const place = props.place || "No disponible";
    const code = props.code || obtenerIdTerremoto(terremoto) || "No disponible";
    const mag = props.mag ?? "No disponible";
    const magType = props.magType || "";

    const earthquakeId = obtenerIdTerremoto(terremoto);

    // Si el terremoto ya está en favoritos del usuario actual
    const yaEsFavorito = favoritosCache.some(fav => fav.earthquakeId === earthquakeId);

    let accionesHtml = "";

    // Si estamos viendo la API, el popup mostrará botón para añadir a favoritos
    if (modoPopup === "api") {
        accionesHtml = `
            <div class="popup-actions">
                <button 
                    type="button"
                    class="btn-favorito"
                    data-earthquake-id="${earthquakeId}">
                    ${yaEsFavorito ? "Ya está en favoritos" : "Añadir a favoritos"}
                </button>
            </div>
        `;
    }

    // Si estamos viendo favoritos, el popup mostrará botón para eliminar
    if (modoPopup === "favoritos") {
        accionesHtml = `
            <div class="popup-actions">
                <button 
                    type="button"
                    class="btn-eliminar-favorito"
                    data-earthquake-id="${earthquakeId}">
                    Eliminar de favoritos
                </button>
            </div>
        `;
    }

    return `
        <div>
            <h3>${title}</h3>
            <p><strong>Fecha:</strong> ${formatDate(time)}</p>
            <p><strong>Ubicación:</strong> ${place}</p>
            <p><strong>Código:</strong> ${code}</p>
            <p><strong>Magnitud:</strong> ${mag} ${magType}</p>
            ${accionesHtml}
        </div>
    `;
}

// ---------------------------------------------
// FORMATEAR FECHA
// ---------------------------------------------
function formatDate(marcaTiempo) {
    if (!marcaTiempo) return "No disponible";

    const date = new Date(marcaTiempo);

    return date.toLocaleString("es-ES", {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

// ---------------------------------------------
// AUTENTICACIÓN
// ---------------------------------------------
function initAuth() {
    const btnLogin = document.getElementById("btnLogin");
    const btnLogout = document.getElementById("btnLogout");
    const estadoUsuario = document.getElementById("estadoUsuario");

    btnLogin.addEventListener("click", async () => {
        try {
            await auth.signInWithPopup(provider);
        } catch (error) {
            console.error("Error al iniciar sesión:", error);
        }
    });

    btnLogout.addEventListener("click", async () => {
        try {
            await auth.signOut();
        } catch (error) {
            console.error("Error al cerrar sesión:", error);
        }
    });

    auth.onAuthStateChanged(async (user) => {
        usuarioActual = user;

        if (user) {
            estadoUsuario.textContent = "Autenticado como: " + user.displayName;

            // Cuando el usuario inicia sesión cargamos SUS favoritos
            await cargarFavoritosUsuario();

            // Si estaba en modo favoritos, repintamos
            if (modoVistaMapa1 === "favoritos") {
                mostrarFavoritosEnMapa1();
            } else {
                mostrarTerremotosApiEnMapa1();
            }

        } else {
            estadoUsuario.textContent = "No autenticado";

            // Si no hay usuario, vaciamos cache de favoritos
            favoritosCache = [];

            // Si alguien estaba en vista favoritos y cierra sesión,
            // lo lógico es volver a vista API
            if (modoVistaMapa1 === "favoritos") {
                modoVistaMapa1 = "api";
            }

            mostrarTerremotosApiEnMapa1();
        }
    });
}

// ---------------------------------------------
// BOTONES DE CAMBIO DE VISTA DEL MAPA 1
// ---------------------------------------------
function initBotonesVista() {
    const btnMostrarApi = document.getElementById("btnMostrarApi");
    const btnMostrarFavoritos = document.getElementById("btnMostrarFavoritos");

    btnMostrarApi.addEventListener("click", () => {
        modoVistaMapa1 = "api";
        mostrarTerremotosApiEnMapa1();
    });

    btnMostrarFavoritos.addEventListener("click", async () => {
        // Sólo usuarios autenticados pueden ver sus favoritos
        if (!usuarioActual) {
            alert("Debes iniciar sesión para ver tus favoritos");
            return;
        }

        modoVistaMapa1 = "favoritos";
        await cargarFavoritosUsuario();
        mostrarFavoritosEnMapa1();
    });
}

function mostrarTerremotosApiEnMapa1() {
    modoVistaMapa1 = "api";
    pintarTerremotosEnMapa(terremotosApiCache, marcadoresCapaMap1, "api");
    actualizarTextoVista("Mostrando terremotos de la API en el mapa 1.");
}

function mostrarFavoritosEnMapa1() {
    modoVistaMapa1 = "favoritos";
    pintarTerremotosEnMapa(favoritosCache, marcadoresCapaMap1, "favoritos");
    actualizarTextoVista("Mostrando tus terremotos favoritos en el mapa 1.");
}

function actualizarTextoVista(texto) {
    const elemento = document.getElementById("textoVistaMapa1");
    if (elemento) {
        elemento.textContent = texto;
    }
}

// ---------------------------------------------
// EVENTOS DE BOTONES DENTRO DEL POPUP
// ---------------------------------------------
function initEventosPopup() {
    document.addEventListener("click", async (event) => {
        // BOTÓN AÑADIR A FAVORITOS
        if (event.target.classList.contains("btn-favorito")) {
            const earthquakeId = event.target.dataset.earthquakeId;
            await guardarFavoritoDesdePopup(earthquakeId);
        }

        // BOTÓN ELIMINAR DE FAVORITOS
        if (event.target.classList.contains("btn-eliminar-favorito")) {
            const earthquakeId = event.target.dataset.earthquakeId;
            await eliminarFavorito(earthquakeId);
        }
    });
}

// ---------------------------------------------
// OBTENER TERREMOTO DE LA API POR ID
// ---------------------------------------------
function buscarTerremotoEnApiPorId(earthquakeId) {
    return terremotosApiCache.find(terremoto => obtenerIdTerremoto(terremoto) === earthquakeId);
}

// ---------------------------------------------
// GUARDAR FAVORITO
// ---------------------------------------------
async function guardarFavoritoDesdePopup(earthquakeId) {
    try {
        // 1. Comprobar autenticación
        if (!usuarioActual) {
            alert("Debes iniciar sesión para guardar favoritos");
            return;
        }

        // 2. Buscar el terremoto en la cache de la API
        const terremoto = buscarTerremotoEnApiPorId(earthquakeId);

        if (!terremoto) {
            alert("No se encontró el terremoto para guardarlo en favoritos");
            return;
        }

        const props = terremoto.properties;
        const coordinates = terremoto.geometry.coordinates;

        // 3. Construimos un ID único por usuario + terremoto
        // Esto evita duplicados en Firestore
        const docId = `${usuarioActual.uid}_${earthquakeId}`;

        // 4. Guardamos o sobrescribimos el documento
        await db.collection("favoritos").doc(docId).set({
            uid: usuarioActual.uid,
            earthquakeId: earthquakeId,
            title: props.title || "",
            place: props.place || "",
            time: props.time || null,
            code: props.code || "",
            mag: props.mag ?? null,
            magType: props.magType || "",
            coordinates: coordinates,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        // 5. Recargamos favoritos del usuario en memoria
        await cargarFavoritosUsuario();

        alert("Terremoto añadido a favoritos");

        // Si estamos en vista API, repintamos para que el popup pueda mostrar "Ya está en favoritos"
        if (modoVistaMapa1 === "api") {
            mostrarTerremotosApiEnMapa1();
        }

    } catch (error) {
        console.error("Error al guardar favorito:", error);
        alert("No se pudo guardar el favorito");
    }
}

// ---------------------------------------------
// CARGAR FAVORITOS DEL USUARIO ACTUAL
// ---------------------------------------------
async function cargarFavoritosUsuario() {
    try {
        if (!usuarioActual) {
            favoritosCache = [];
            return;
        }

        const snapshot = await db
            .collection("favoritos")
            .where("uid", "==", usuarioActual.uid)
            .get();

        favoritosCache = snapshot.docs.map(doc => doc.data());

    } catch (error) {
        console.error("Error al cargar favoritos:", error);
    }
}

// ---------------------------------------------
// ELIMINAR FAVORITO
// ---------------------------------------------
async function eliminarFavorito(earthquakeId) {
    try {
        if (!usuarioActual) {
            alert("Debes iniciar sesión");
            return;
        }

        const docId = `${usuarioActual.uid}_${earthquakeId}`;

        await db.collection("favoritos").doc(docId).delete();

        // Actualizamos cache local
        favoritosCache = favoritosCache.filter(
            fav => fav.earthquakeId !== earthquakeId
        );

        alert("Favorito eliminado");

        // Si estamos en modo favoritos, repintamos la vista favoritos
        if (modoVistaMapa1 === "favoritos") {
            mostrarFavoritosEnMapa1();
        } else {
            // Si por alguna razón estamos en la vista API, también repintamos
            // para que vuelva a aparecer el botón de añadir normalmente
            mostrarTerremotosApiEnMapa1();
        }

    } catch (error) {
        console.error("Error al eliminar favorito:", error);
        alert("No se pudo eliminar el favorito");
    }
}