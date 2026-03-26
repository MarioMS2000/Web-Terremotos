let firebaseConfig = { //objeto de configuración de Firebase
    apiKey: "AIzaSyAvVFDaAQHh9lFBOwh_f6_aV4QNtWuKO_U",
    authDomain: "fir-web-20224.firebaseapp.com",
    projectId: "fir-web-20224",
    storageBucket: "fir-web-20224.firebasestorage.app",
    messagingSenderId: "13011313356",
    appId: "1:13011313356:web:4c122260c6702a07d65869"
};

firebase.initializeApp(firebaseConfig);//inicializaar app Firebase | abre conexión con la nube

const db = firebase.firestore();//db representa mi BBDD //inicia Firestore
const auth = firebase.auth();//da acceso al módulo de autenticación del proyecto Firebase

//fuente de datos principal de la app
//guardamos la dirección de la API -> la creo aqui ya que si tengo que cambiar la dirección, solo lo cambio aqui y se cambiaría en los demás lugares en los que aparece esta variable
const TERREMOTOS_URL =
    "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson";//Url terremotos ultima semana

const TERREMOTOS_FILTRO_URL =
    "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson";//Url API filtrada

//variables globales que necesitaremos en distintas funciones
//creo las variables globales del mapa -> ya que las voy a usar en más de una función
let map1; //primer mapa
let map2; //segundo mapa
let marcadoresCapaMap1; //la capa donde irán los marcadores
let marcadoresCapaMap2;

// esta variable nos dirá qué estamos mostrando en el mapa 1
// "api" o "favoritos"
let modoVistaMapa1 = "api"; //saber si el mapa 1 muestra API o favoritos
let usuarioActual = null; //guarda el usuario autenticado actual
let favoritosCache = []; //para tener los favoritos cargados en memoria
let terremotosApiCache = []; //guarda en memoria los terremotos de la API para poder repintarlos sin volver a pedirlos si queremos



//punto de entrada de la aplicación
document.addEventListener("DOMContentLoaded", () => { // DOMContentLoaded -> Cuando el HTML ya se ha cargado y el DOM ya existe, ejecuta este código.
    //Creo mapas -> se prepara la interfaz
    initMaps();
    //Prepara el formulario de filtros
    initFiltros();
    //Prepara toda la autenticación
    initAuth();
    //Configura botones para cambiar entre API y favoritos
    initBotonesVista();
    //Configura los clics de los botones dentro de los popups
    initEventosPopup();//sirve para que los botones del popup “funcionen” aunque hayan sido creados después dinámicamente.
    //Pide los terremotos a la API y los pinta
    cargarTerremotos();
    
});

//crear e inicializar ambos mapas
function initMaps() {
    map1 = L.map("map1").setView([20, 0], 2);//L.map("map1") -> crea un mapa dentro del elemento HTML que tenga este id y .setView([20, 0], 2) -> .setView -> establece el centro inicial del mapa y el nivel de zoom. después -> [20, 0] → coordenadas iniciales y el 2 → nivel de zoom y esto -> [20, 0] es -> 20 → latitud 0 → longitud
    map2 = L.map("map2").setView([20, 0], 2);


    //L.tileLayer -> carga las imágenes que hacen que el mapa parezca un mapa real
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map1);//define de dónde vienen las imágenes del mapa, aquí en {z}/{x}/{y} -> Configura opciones del mapa, attribution -> exige que muestres el crédito y el .addTo(map1) Añade esa capa al mapa.

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map2);

    marcadoresCapaMap1 = L.layerGroup().addTo(map1);//guardamos en la variable marcadoresCapaMap1 |  L.layerGroup() -> Crea un grupo de capas | .addTo(map1) -> Esto añade ese grupo al mapa.
    marcadoresCapaMap2 = L.layerGroup().addTo(map2);
}

//inicializar filtros del segundo mapa
function initFiltros() {
    const formulario = document.getElementById("filtros-form");

    if (!formulario) {
        console.error("No se encontró el formulario de filtros");
        return;// Aquí sales de la función si el formulario no existe
    }

    formulario.addEventListener("submit", (event) => {
        event.preventDefault();// Para evitar que se recargue por defecto, evita fallos

        const magnitud = document.getElementById("magnitud").value;
        const fechaInicio = document.getElementById("fechaInicio").value;
        const fechaFin = document.getElementById("fechaFin").value;

        // Verificamos que la fecha de inicio sea posterior a la de fin
        if (fechaInicio && fechaFin && fechaInicio > fechaFin) {
            alert("La fecha de inicio no puede ser mayor que la fecha final");
            return;
        }
        // Si todo esta bien llamamos a esta función, que hace la petición filtrada
        cargarTerremotosFiltrados(magnitud, fechaInicio, fechaFin);
    });
}

//pedir terremotos de la API para el mapa 1
async function cargarTerremotos() {
    try {

        const response = await fetch(TERREMOTOS_URL);

        if (!response.ok) {
            throw new Error("No se pudieron obtener los terremotos");
        }

        const data = await response.json();
        //console.log(data); //así veo que se guarda en data un GeoJSON
        
        //extraemos los terremotos (features es donde vienen)
        //si por alguna razón viene undefined usamos array vacío
        const terremotos = data.features || [];

        //guardamos los terremotos en una variable global (cache)
        //esto permite:
        // - no volver a pedirlos si cambiamos la vista
        // - poder buscar un terremoto cuando queramos guardarlo como favorito
        // - repintar el mapa rápidamente
        terremotosApiCache = terremotos;

        //sólo pintamos los terremotos si el mapa está en modo API
        //(porque el mapa también puede estar mostrando favoritos)
        if (modoVistaMapa1 === "api") {
            //llamamos a la función que dibuja los marcadores
            //le pasamos:
            //1 -> los terremotos
            //2 -> la capa donde dibujarlos
            //3 -> el modo del popup (api)
            pintarTerremotosEnMapa(terremotosApiCache, marcadoresCapaMap1, "api");
        }



    } catch (error) {
        console.error("Error al cargar los terremotos:", error);
    }

}

//pedir terremotos filtrados para el mapa 2
async function cargarTerremotosFiltrados(magnitud, fechaInicio, fechaFin) {
    try {
        // Primero construye la URL final con parámetros
        const url = construirUrlFiltros(magnitud, fechaInicio, fechaFin);
        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("No se pudieron obtener los terremotos filtrados");
        }

        const data = await response.json();
        const terremotos = data.features || [];

        //en el mapa 2 siempre mostramos resultados de API filtrados | modoPopup = "api" (qué tipo de botones tendrá el popup)
        pintarTerremotosEnMapa(terremotos, marcadoresCapaMap2, "api");

    } catch (error) {
        console.error("Error al cargar los terremotos filtrados:", error);
    }
}

//construir URL con filtros
//esta función crea la URL de la API según los filtros que haya puesto el usuario
function construirUrlFiltros(magnitud, fechaInicio, fechaFin) {
    const url = new URL(TERREMOTOS_FILTRO_URL);

    if (magnitud) {

        url.searchParams.set("minmagnitude", magnitud); //searchParams -> ?param=valor&param2=valor2 esto sería en este caso -> &minmagnitude=4

    } if (fechaInicio) {

        url.searchParams.set("starttime", fechaInicio); //con .set() añadimos o actualizamos el parámetro. Si ya existe, lo reemplaza; si no existe, lo crea.

    } if (fechaFin) {

        url.searchParams.set("endtime", fechaFin);

    }
    //esto convierte el objeto URL en un string
    return url.toString();
}

//recorrer los terremotos y dibujar marcadores
//esta función recibe:
//listaTerremotos -> array de terremotos de la API
//grupoMarcadores -> la capa donde vamos a meter los marcadores
//si nadie pasa el tercer parámetro, modoPopup valdrá "api"
function pintarTerremotosEnMapa(listaTerremotos, grupoMarcadores, modoPopup = "api") {

    //borra todos los marcadores existentes del mapa
    //esto evita que se dupliquen cuando volvemos a pintar resultados
    grupoMarcadores.clearLayers();

    //recorremos todos los terremotos recibidos de la API
    listaTerremotos.forEach((terremoto) => {

        //obtener coordenadas del terremoto
        //la API devuelve las coordenadas en este orden:
        //[longitud, latitud, profundidad]
        //en los terremotos de la API el id suele venir en terremoto.id
        //en los favoritos de Firestore lo habremos guardado también en earthquakeId
        const coordenadas = obtenerCoordenadasTerremoto(terremoto);

        if (!coordenadas) return;
        //separar longitud y latitud
        //la API te lo da asi [longitud, latitud, profundidad] entonces invertimos el orden
        //importante: Leaflet usa [latitud,longitud] 
        const longitud = coordenadas[0];
        const latitud = coordenadas[1];


        //obtener la magnitud del terremoto
        const magnitud = obtenerMagnitudTerremoto(terremoto);
        //obtener el color según la magnitud
        const color = obtenerColorPorMagnitud(magnitud);

        //crear marcador tipo círculo (circleMarker permite personalizar color)
        const marcador =
            L.circleMarker(
                [latitud, longitud], //posición del marcador
                {
                    color: color, //color del borde
                    fillColor: color, //color interior
                    fillOpacity: 0.8, //opacidad del relleno
                    radius: magnitud ? magnitud * 2 : 3, //tamaño del círculo
                    weight: 1 //grosor del borde
                }
            );

        //añadir popup con los datos del terremoto
        //1 -> llama a la función que genera el HTML
        //2 -> vincula ese HTML al marcador
        marcador.bindPopup(crearPopupContent(terremoto, modoPopup));

        //añadir el marcador al grupo de marcadores
        //esto hace que aparezca visualmente en el mapa
        marcador.addTo(grupoMarcadores);

    });
}

//funcion auxiliar para normalizar datos
//como la API y Firestore no tienen exactamente la misma forma,
//hacemos funciones auxiliares para leer los datos correctamente.
function obtenerIdTerremoto(terremoto) {
    return terremoto.id || terremoto.earthquakeId || terremoto.code;
}

function obtenerCoordenadasTerremoto(terremoto) {
    //caso API USGS
    if (terremoto.geometry && terremoto.geometry.coordinates) {
        return terremoto.geometry.coordinates;
    }

    //caso favorito guardado en Firestore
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

//función que devuelve un color según la magnitud del terremoto
//recibe la magnitud y devuelve un color hexadecimal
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

//crear el HTML del popup
function crearPopupContent(terremoto, modoPopup = "api") {
    const props = obtenerPropiedadesTerremoto(terremoto);

    const title = props.title || "Sin título";
    const time = props.time || null;
    const place = props.place || "No disponible";
    const code = props.code || obtenerIdTerremoto(terremoto) || "No disponible";
    const mag = props.mag ?? "No disponible";
    const magType = props.magType || "";

    //sacamos el Id del terremoto
    const earthquakeId = obtenerIdTerremoto(terremoto);

    //comprueba si el terremoto ya está en favoritos del usuario actual
    const yaEsFavorito = favoritosCache.some(fav => fav.earthquakeId === earthquakeId);

    //variable donde se pondrá el botón correspondiente
    let accionesHtml = "";

    //si estamos viendo la API, el popup mostrará botón para añadir a favoritos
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

    //si estamos viendo favoritos, el popup mostrará botón para eliminar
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
        //data-earthquake-id guarda el id dentro del botón para recuperarlo al hacer click.
    }
    //devuelve el HTML completo del popup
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

//función auxiliar para formatear la fecha
function formatDate(marcaTiempo) {
    if (!marcaTiempo) return "No disponible";

    const date = new Date(marcaTiempo);

    return date.toLocaleString("es-ES", {
        dateStyle: "medium",
        timeStyle: "short",
    });

}

//función que inicializa todo el sistema de autenticación de la aplicación
//aquí preparamos:
// - el registro con email y contraseña
// - el login con email y contraseña
// - el logout
// - la detección automática de si hay un usuario autenticado o no
function initAuth() {

    //buscamos en el HTML el input donde el usuario escribe su correo electrónico
    const emailUsuario = document.getElementById("emailUsuario");

    //buscamos en el HTML el input donde el usuario escribe su contraseña
    const passwordUsuario = document.getElementById("passwordUsuario");

    //buscamos el botón que servirá para registrar un usuario nuevo
    const btnRegistro = document.getElementById("btnRegistro");

    //buscamos el botón que servirá para iniciar sesión con email y contraseña
    const btnLoginEmail = document.getElementById("btnLoginEmail");

    //buscamos el botón que servirá para cerrar sesión
    const btnLogout = document.getElementById("btnLogout");

    //buscamos el elemento del HTML donde mostraremos el estado del usuario
    //por ejemplo:
    // - "No autenticado"
    // - "Autenticado como: usuario@email.com"
    const estadoUsuario = document.getElementById("estadoUsuario");


    //REGISTRO
    //añadimos un evento click al botón de registro
    //cuando el usuario pulse el botón, se ejecutará esta función
    btnRegistro.addEventListener("click", async () => {

        try {

            //leemos el valor escrito por el usuario en el input del email
            //trim() elimina espacios al principio y al final
            const email = emailUsuario.value.trim();

            //leemos el valor escrito por el usuario en el input de la contraseña
            const password = passwordUsuario.value.trim();

            //comprobamos que el usuario haya escrito ambos campos
            //si uno está vacío, mostramos aviso y paramos la ejecución
            if (!email || !password) {
                alert("Debes escribir un email y una contraseña");
                return;
            }

            //creamos un usuario nuevo en Firebase Auth usando email y contraseña
            //si el email no existía, Firebase lo registra correctamente
            await auth.createUserWithEmailAndPassword(email, password);

            //mostramos un mensaje indicando que el registro se ha hecho bien
            alert("Usuario registrado correctamente");

            //limpiamos los campos del formulario para dejarlos vacíos
            emailUsuario.value = "";
            passwordUsuario.value = "";

        } catch (error) {

            //si ocurre un error al registrar, lo mostramos en consola
            console.error("Error al registrar usuario:", error);

            //también mostramos el mensaje de error al usuario
            alert("Error al registrar usuario: " + error.message);
        }

    });


    //LOGIN
    //añadimos un evento click al botón de iniciar sesión
    //cuando el usuario pulse este botón, se intentará hacer login
    btnLoginEmail.addEventListener("click", async () => {

        try {

            //leemos el email escrito en el formulario
            const email = emailUsuario.value.trim();

            //leemos la contraseña escrita en el formulario
            const password = passwordUsuario.value.trim();

            //comprobamos que ambos campos tengan contenido
            //si falta alguno, avisamos y salimos
            if (!email || !password) {
                alert("Debes escribir un email y una contraseña");
                return;
            }

            //iniciamos sesión en Firebase Auth con ese email y contraseña
            //si los datos son correctos, el usuario quedará autenticado
            await auth.signInWithEmailAndPassword(email, password);

            //mostramos un mensaje informando de que el login fue correcto
            alert("Sesión iniciada correctamente");

            //limpiamos los inputs después de iniciar sesión
            emailUsuario.value = "";
            passwordUsuario.value = "";

        } catch (error) {

            //si ocurre un error en el login, lo mostramos en consola
            console.error("Error al iniciar sesión:", error);

            //también mostramos un mensaje al usuario con el detalle del error
            alert("No se pudo iniciar sesión: " + error.message);
        }

    });


    //LOGOUT
    //añadimos un evento click al botón de cerrar sesión
    btnLogout.addEventListener("click", async () => {

        try {

            //cerramos la sesión del usuario actual en Firebase Auth
            await auth.signOut();

        } catch (error) {

            //si ocurre un error al cerrar sesión, lo mostramos en consola
            console.error("Error al cerrar sesión:", error);

            //también avisamos al usuario
            alert("No se pudo cerrar sesión");
        }

    });


    //ESCUCHAR ESTADO LOGIN
    //esta función se ejecuta automáticamente con Fierbase cada vez que cambia el estado de autenticación
    //es decir:
    // - cuando alguien inicia sesión
    // - cuando alguien se registra (y Firebase lo deja autenticado)
    // - cuando alguien cierra sesión
    // - cuando se recarga la página y Firebase recupera la sesión guardada
    auth.onAuthStateChanged(async (user) => {

        //guardamos el usuario actual en una variable global
        //así el resto de funciones de la aplicación sabrán quién está autenticado
        //si no hay nadie logueado, user será null
        usuarioActual = user;

        //si user existe, significa que hay un usuario autenticado
        if (user) {

            //mostramos en la página el email del usuario autenticado
            estadoUsuario.textContent = "Autenticado como: " + user.email;

            //cargamos desde Firestore los favoritos de este usuario
            //así sólo verá sus propios favoritos
            await cargarFavoritosUsuario();

            //comprobamos qué vista estaba activa en el mapa 1
            if (modoVistaMapa1 === "favoritos") {

                //si la vista actual era favoritos, repintamos el mapa con sus favoritos
                mostrarFavoritosEnMapa1();

            } else {

                //si no estábamos en favoritos, mostramos los terremotos normales de la API
                mostrarTerremotosApiEnMapa1();

            }

        } else {

            //si user es null, significa que no hay usuario autenticado
            //mostramos en pantalla que nadie ha iniciado sesión
            estadoUsuario.textContent = "No autenticado";

            //vaciamos la cache de favoritos porque sin usuario no debemos mantener esos datos
            favoritosCache = [];

            //si el usuario estaba viendo favoritos y cierra sesión,
            //por seguridad volvemos automáticamente a la vista API
            if (modoVistaMapa1 === "favoritos") {
                modoVistaMapa1 = "api";
            }

            //mostramos los terremotos de la API en el mapa 1
            mostrarTerremotosApiEnMapa1();
        }
    });
}
//botones de cambio de vista mapa 1
function initBotonesVista() {
    const btnMostrarApi = document.getElementById("btnMostrarApi");
    const btnMostrarFavoritos = document.getElementById("btnMostrarFavoritos");

    btnMostrarApi.addEventListener("click", () => {
        modoVistaMapa1 = "api";
        mostrarTerremotosApiEnMapa1();
    });

    btnMostrarFavoritos.addEventListener("click", async () => {
        //sólo usuarios autenticados pueden ver sus favoritos
        if (!usuarioActual) {
            alert("Debes iniciar sesión para ver tus favoritos");
            return;
        }

        modoVistaMapa1 = "favoritos";
        await cargarFavoritosUsuario();
        mostrarFavoritosEnMapa1();
    });
}

/*Cambia el modo.
Pinta terremotos de la cache.
Actualiza texto de estado.*/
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

//eventos de botones dentro del popup
function initEventosPopup() {
    document.addEventListener("click", async (event) => {
        //botón añadir a favoritos
        if (event.target.classList.contains("btn-favorito")) {
            const earthquakeId = event.target.dataset.earthquakeId;//Guarda el id en el boton al clicar
            await guardarFavoritoDesdePopup(earthquakeId);
        }

        //botón eliminar de favoritos
        if (event.target.classList.contains("btn-eliminar-favorito")) {
            const earthquakeId = event.target.dataset.earthquakeId;
            await eliminarFavorito(earthquakeId);
        }
    });
}

//obtener terremoto de la api por ID
function buscarTerremotoEnApiPorId(earthquakeId) {
    return terremotosApiCache.find(terremoto => obtenerIdTerremoto(terremoto) === earthquakeId);
}

//guardar favorito
async function guardarFavoritoDesdePopup(earthquakeId) {
    try {
        //comprobar autenticación
        if (!usuarioActual) {
            alert("Debes iniciar sesión para guardar favoritos");
            return;
        }

        //buscar el terremoto en la cache de la API
        const terremoto = buscarTerremotoEnApiPorId(earthquakeId);

        if (!terremoto) {
            alert("No se encontró el terremoto para guardarlo en favoritos");
            return;
        }

        const props = terremoto.properties;
        const coordinates = terremoto.geometry.coordinates;

        //construimos un ID único por usuario + terremoto
        //esto evita duplicados en Firestore
        const docId = `${usuarioActual.uid}_${earthquakeId}`;

        //guardamos o sobrescribimos el documento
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

        //recargamos favoritos del usuario en memoria
        await cargarFavoritosUsuario();

        alert("Terremoto añadido a favoritos");

        //si estamos en vista API, repintamos para que el popup pueda mostrar "Ya está en favoritos"
        if (modoVistaMapa1 === "api") {
            mostrarTerremotosApiEnMapa1();
        }

    } catch (error) {
        console.error("Error al guardar favorito:", error);
        alert("No se pudo guardar el favorito");
    }
}

//cargar favoritos del usuario actual
async function cargarFavoritosUsuario() {
    try {
        //si no hay usuario, limpia cache y termina
        if (!usuarioActual) {
            favoritosCache = [];
            return;
        }

        //consulta Firestore
        const snapshot = await db
            .collection("favoritos")//colección favoritos
            .where("uid", "==", usuarioActual.uid)//solo documentos cuyo uid coincide con el usuario autenticado
            .get();

        favoritosCache = snapshot.docs.map(doc => doc.data());//convierte los documentos a objetos JS y los guarda en la cache

    } catch (error) {
        console.error("Error al cargar favoritos:", error);
    }
}

//eliminar favorito
async function eliminarFavorito(earthquakeId) {
    try {
        if (!usuarioActual) {
            alert("Debes iniciar sesión");
            return;
        }

        const docId = `${usuarioActual.uid}_${earthquakeId}`;//reconstruye el id del documento

        await db.collection("favoritos").doc(docId).delete();//borra el documento en Firestore

        //actualiza la cache local quitando ese favorito
        favoritosCache = favoritosCache.filter(
            fav => fav.earthquakeId !== earthquakeId
        );

        alert("Favorito eliminado");

        //si estamos en modo favoritos, repintamos la vista favoritos
        if (modoVistaMapa1 === "favoritos") {
            mostrarFavoritosEnMapa1();
        } else {
            //si por alguna razón estamos en la vista API, también repintamos
            //para que vuelva a aparecer el botón de añadir normalmente
            mostrarTerremotosApiEnMapa1();
        }

    } catch (error) {
        console.error("Error al eliminar favorito:", error);
        alert("No se pudo eliminar el favorito");
    }
}


