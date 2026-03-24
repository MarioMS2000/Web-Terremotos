let firebaseConfig = { //objeto de configuración de Firebase
    apiKey: "AIzaSyAvVFDaAQHh9lFBOwh_f6_aV4QNtWuKO_U",
    authDomain: "fir-web-20224.firebaseapp.com",
    projectId: "fir-web-20224",
    storageBucket: "fir-web-20224.firebasestorage.app",
    messagingSenderId: "13011313356",
    appId: "1:13011313356:web:4c122260c6702a07d65869"
};

firebase.initializeApp(firebaseConfig);// Inicializaar app Firebase | abre conexión con la nube

const db = firebase.firestore();// db representa mi BBDD //inicia Firestore
const auth = firebase.auth();// Da acceso al módulo de autenticación del proyecto Firebase
const provider = new firebase.auth.GoogleAuthProvider();// Aquí le decimos que el método de autenticación será Google

// 1. Fuente de datos principal de la app
//Guardamos la dirección de la API -> la creo aqui ya que si tengo que cambiar la dirección, solo lo cambio aqui y se cambiaría en los demás lugares en los que aparece esta variable
const TERREMOTOS_URL =
    "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson";

const TERREMOTOS_FILTRO_URL =
    "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson";

// 2. Variables globales que necesitaremos en distintas funciones
//Creo las variables globales del mapa -> ya que las voy a usar en más de una función
let map1; //Primer mapa
let map2; //Segundo mapa
let marcadoresCapaMap1; //La capa donde irán los marcadores
let marcadoresCapaMap2;

// 3. Esta variable nos dirá qué estamos mostrando en el mapa 1
// "api" o "favoritos"
let modoVistaMapa1 = "api"; //Saber si el mapa 1 muestra API o favoritos
let usuarioActual = null; //Saber si el mapa 1 muestra API o favoritos
let favoritosCache = []; //Para tener los favoritos cargados en memoria
let terremotosApiCache = []; // Guarda en memoria los terremotos de la API para poder repintarlos sin volver a pedirlos si queremos



// 3. Punto de entrada de la aplicación
document.addEventListener("DOMContentLoaded", () => { // DOMContentLoaded -> Cuando el HTML ya se ha cargado y el DOM ya existe, ejecuta este código.
    //Primero creo mapas -> se prepara la interfaz
    initMaps();
    //Llamamos a la función que inicializa los filtros
    initFiltros();
    //nicializar los botones que cambian la vista del mapa
    initAuth();
    //Inicializar los botones que cambian la vista del mapa
    initBotonesVista();
    //Inicializa los eventos de los botones que aparecen dentro de los popups de Leaflet
    initEventosPopup();//sirve para que los botones del popup “funcionen” aunque hayan sido creados después dinámicamente.
    //Luego llamo a esta función que trae los datos
    cargarTerremotos();
    
});

// 4. Crear e inicializar ambos mapas
function initMaps() {
    map1 = L.map("map1").setView([20, 0], 2);//L.map("map1") -> crea un mapa dentro del elemento HTML que tenga este id y .setView([20, 0], 2) -> .setView -> establece el centro inicial del mapa y el nivel de zoom. después -> [20, 0] → coordenadas iniciales y el 2 → nivel de zoom y esto -> [20, 0] es -> 20 → latitud 0 → longitud
    map2 = L.map("map2").setView([20, 0], 2);


    //L.tileLayer -> carga las imágenes que hacen que el mapa parezca un mapa real
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map1);//Define de dónde vienen las imágenes del mapa, aquí en {z}/{x}/{y} -> Configura opciones del mapa, attribution -> exige que muestres el crédito y el .addTo(map1) Añade esa capa al mapa.

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map2);

    marcadoresCapaMap1 = L.layerGroup().addTo(map1);//Guardamos en la variable marcadoresCapaMap1 |  L.layerGroup() -> Crea un grupo de capas | .addTo(map1) -> Esto añade ese grupo al mapa.
    marcadoresCapaMap2 = L.layerGroup().addTo(map2);
}

// 5. Inicializar filtros del segundo mapa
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

// 6. Pedir terremotos de la API para el mapa 1
async function cargarTerremotos() {
    try {

        const response = await fetch(TERREMOTOS_URL);

        if (!response.ok) {
            throw new Error("No se pudieron obtener los terremotos");
        }

        const data = await response.json();
        //console.log(data); //así veo que se guarda en data un GeoJSON
        
        // Extraemos los terremotos (features es donde vienen)
        // Si por alguna razón viene undefined usamos array vacío
        const terremotos = data.features || [];

        // Guardamos los terremotos en una variable global (cache)
        // Esto permite:
        // - no volver a pedirlos si cambiamos la vista
        // - poder buscar un terremoto cuando queramos guardarlo como favorito
        // - repintar el mapa rápidamente
        terremotosApiCache = terremotos;

        // Sólo pintamos los terremotos si el mapa está en modo API
        // (porque el mapa también puede estar mostrando favoritos)
        if (modoVistaMapa1 === "api") {
            // Llamamos a la función que dibuja los marcadores
            // Le pasamos:
            // 1 → los terremotos
            // 2 → la capa donde dibujarlos
            // 3 → el modo del popup (api)
            pintarTerremotosEnMapa(terremotosApiCache, marcadoresCapaMap1, "api");
        }



    } catch (error) {
        console.error("Error al cargar los terremotos:", error);
    }

}

// 7. Pedir terremotos filtrados para el mapa 2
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

// 8. Construir URL con filtros
//Esta función crea la URL de la API según los filtros que haya puesto el usuario
function construirUrlFiltros(magnitud, fechaInicio, fechaFin) {
    const url = new URL(TERREMOTOS_FILTRO_URL);

    if (magnitud) {

        url.searchParams.set("minmagnitude", magnitud); // searchParams -> ?param=valor&param2=valor2 esto sería en este caso -> &minmagnitude=4

    } if (fechaInicio) {

        url.searchParams.set("starttime", fechaInicio); //Con .set() añadimos o actualizamos el parámetro. Si ya existe, lo reemplaza; si no existe, lo crea.

    } if (fechaFin) {

        url.searchParams.set("endtime", fechaFin);

    }
    //Esto convierte el objeto URL en un string
    return url.toString();
}

// 9. Recorrer los terremotos y dibujar marcadores
// Esta función recibe:
// listaTerremotos → array de terremotos de la API
// grupoMarcadores → la capa donde vamos a meter los marcadores
// Si nadie pasa el tercer parámetro, modoPopup valdrá "api"
function pintarTerremotosEnMapa(listaTerremotos, grupoMarcadores, modoPopup = "api") {

    // Borra todos los marcadores existentes del mapa
    // Esto evita que se dupliquen cuando volvemos a pintar resultados
    grupoMarcadores.clearLayers();

    // Recorremos todos los terremotos recibidos de la API
    listaTerremotos.forEach((terremoto) => {

        // Obtener coordenadas del terremoto
        // La API devuelve las coordenadas en este orden:
        // [longitud, latitud, profundidad]
        // En los terremotos de la API el id suele venir en terremoto.id
        // En los favoritos de Firestore lo habremos guardado también en earthquakeId
        const coordenadas = obtenerCoordenadasTerremoto(terremoto);

        if (!coordenadas) return;
        // Separar longitud y latitud
        // Importante: Leaflet usa [latitud,longitud]
        const longitud = coordenadas[0];
        const latitud = coordenadas[1];


        // Obtener la magnitud del terremoto
        const magnitud = obtenerMagnitudTerremoto(terremoto);
        // Obtener el color según la magnitud usando nuestra función
        const color = obtenerColorPorMagnitud(magnitud);

        // Crear marcador tipo círculo (circleMarker permite personalizar color)
        const marcador =
            L.circleMarker(
                [latitud, longitud], // posición del marcador
                {
                    color: color, // color del borde
                    fillColor: color, // color interior
                    fillOpacity: 0.8, // opacidad del relleno
                    radius: magnitud ? magnitud * 2 : 3, // tamaño del círculo
                    weight: 1 // grosor del borde
                }
            );

        // Añadir popup con los datos del terremoto
        // 1 → llama a la función que genera el HTML
        // 2 → vincula ese HTML al marcador
        marcador.bindPopup(crearPopupContent(terremoto, modoPopup));

        // Añadir el marcador al grupo de marcadores
        // Esto hace que aparezca visualmente en el mapa
        marcador.addTo(grupoMarcadores);

    });
}

// FUNCIONES AUXILIARES PARA NORMALIZAR DATOS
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

// 10. Función que devuelve un color según la magnitud del terremoto
// Recibe la magnitud y devuelve un color hexadecimal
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

// 11. Crear el HTML del popup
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

// 12. Función auxiliar para formatear la fecha
function formatDate(marcaTiempo) {
    if (!marcaTiempo) return "No disponible";

    const date = new Date(marcaTiempo);

    return date.toLocaleString("es-ES", {
        dateStyle: "medium",
        timeStyle: "short",
    });

}

// Función que inicializa todo el sistema de autenticación
// Aquí preparamos los botones de login/logout y escuchamos si el usuario está logueado
function initAuth() {

    // Buscamos el botón de login en el HTML
    const btnLogin = document.getElementById("btnLogin");

    // Buscamos el botón de logout en el HTML
    const btnLogout = document.getElementById("btnLogout");

    // Buscamos el elemento donde mostraremos el estado del usuario
    // (si está autenticado o no)
    const estadoUsuario = document.getElementById("estadoUsuario");

    // LOGIN CON GOOGLE
    // Añadimos un evento click al botón login
    btnLogin.addEventListener("click", async () => {

        try{

            // Firebase abre una ventana popup de Google
            // El usuario selecciona su cuenta
            // Firebase devuelve el usuario autenticado
            await auth.signInWithPopup(provider);

        }catch(error){

            // Si ocurre algún error lo mostramos en consola
            console.error(
                "Error al iniciar sesión:",
                error
            );

        }

    });

    // LOGOUT
    // Evento click para cerrar sesión
    btnLogout.addEventListener("click", async ()=>{

        try{

            // Firebase cierra la sesión del usuario actual
            await auth.signOut();

        }catch(error){

            // Si hay error lo mostramos en consola
            console.error(
                "Error al cerrar sesión:",
                error
            );

        }

    });

    // ESCUCHAR ESTADO DE AUTENTICACIÓN
    // Esta función se ejecuta automáticamente cada vez que:
    // - un usuario inicia sesión
    // - un usuario cierra sesión
    // - se recarga la página y Firebase recupera la sesión
    auth.onAuthStateChanged(async (user) => {

        // Guardamos el usuario actual en una variable global
        // Esto lo usaremos luego para guardar favoritos por usuario
        usuarioActual = user;

        // Si hay usuario significa que está logueado
        if(user){

            // Mostramos el nombre del usuario en pantalla
            estadoUsuario.textContent = "Autenticado como: " + user.displayName;

            // Cuando el usuario inicia sesión cargamos SUS favoritos
            await cargarFavoritosUsuario();

            // Si estaba en modo favoritos, repintamos
            if (modoVistaMapa1 === "favoritos") {
                mostrarFavoritosEnMapa1();
            } else {
                mostrarTerremotosApiEnMapa1();
            }

        }else{

            // Si no hay usuario mostramos que no está autenticado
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


