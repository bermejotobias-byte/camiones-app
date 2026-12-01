namespace TruckNavigator.Api.Idioma;

/// <summary>
/// El portugues del servidor: <c>{ texto español → texto de Brasil }</c>, como <c>js/textos/pt/*.js</c> en
/// la web (spec 2026-11-26-portugues). La clave es el texto exacto que hoy sale en español —con sus
/// faltas de tilde, que la app instalada recibe asi—, o su plantilla con marcadores.
/// </summary>
/// <remarks>
/// <para>
/// Portugues de Brasil, con você, frases cortas. El mismo glosario que la web (textos/pt/glosario.js):
/// <i>Red de Tránsito Pesado</i> y <i>Ley 2148</i> son nombres de norma y no se traducen —la explicacion
/// de alrededor si, y ahi dice <i>Rede de Trânsito Pesado</i>—; gálibo es <i>altura livre</i>, un reporte
/// de la comunidad es un <i>alerta</i> y el de un camionero una <i>denúncia</i>; el alias es el
/// <i>apelido</i>, la patente la <i>placa</i> y el pase el <i>crachá</i>; CABA nunca es "Buenos Aires".
/// </para>
/// <para>
/// <b>Los candados</b>: los marcadores de la clave y del valor son los mismos (TraductorTests), cada
/// plantilla y texto fijo del dominio tiene su entrada, y cada <c>title</c>/<c>detail</c> de la API
/// tambien (TextosDelServidorCandadoTests). Los juegos quedan en español y no estan aca.
/// </para>
/// <para>
/// <b>No se traduce "tramo sin nombre"</b>: es el nombre interno de un tramo sin calle y la web lo
/// filtra por ese texto (mapa/rutas.js).
/// </para>
/// </remarks>
public static class TextosPt
{
    /// <summary>
    /// Los marcadores cuyo valor es otro texto del servidor y se traduce tambien. Los demas —un nombre
    /// de camion, de calle, un numero— quedan como vinieron.
    /// </summary>
    public static IReadOnlySet<string> MarcadoresQueSeTraducen { get; } =
        new HashSet<string>(StringComparer.Ordinal) { "motivo", "veredicto", "tipo", "espera" };

    public static IReadOnlyDictionary<string, string> Todos { get; } = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        // ------------------------------------------------ restricciones y hallazgos de la ruta

        ["Fuera de la Red de Transito Pesado. La normativa admite circular por estos tramos solo para llegar al destino y regresar, por el recorrido mas corto desde o hacia la Red."] =
            "Fora da Rede de Trânsito Pesado. A norma permite circular por estes trechos só para chegar ao destino e voltar, pelo caminho mais curto a partir da Rede ou até ela.",
        ["Ley 2148 (Codigo de Transito y Transporte CABA), arts. 9.10.1 y 9.10.5, modificados por Ley 6.401/2020"] =
            "Ley 2148 (Código de Trânsito e Transporte de CABA), arts. 9.10.1 e 9.10.5, modificados pela Ley 6.401/2020",
        ["OpenStreetMap, etiqueta hgv=designated (transcripcion comunitaria de la Red de Transito Pesado)"] =
            "OpenStreetMap, tag hgv=designated (transcrição comunitária da Red de Tránsito Pesado)",
        ["Tramo local. Fuera de CABA no tenemos cargadas normas de tránsito pesado: respetá la señalización de cada ciudad."] =
            "Trecho local. Fora de CABA não temos normas de trânsito pesado cadastradas: respeite a sinalização de cada cidade.",
        // La web busca "Não é uma norma" en esta frase (mapa/rutas.js): es la misma de textos/pt/gps.js.
        ["Rutas nacionales y provinciales según OpenStreetMap. No es una norma."] =
            "Rodovias nacionais e provinciais segundo o OpenStreetMap. Não é uma norma.",
        ["OpenStreetMap, etiqueta highway"] = "OpenStreetMap, tag highway",
        ["Peso maxima {limite} t; el vehiculo declara {camion} t."] = "Peso máximo {limite} t; o veículo declara {camion} t.",
        ["Peso maxima {limite} t; el vehiculo declara {camion} t. Rige con excepcion declarada ({excepcion})."] =
            "Peso máximo {limite} t; o veículo declara {camion} t. Vale com exceção declarada ({excepcion}).",
        ["Altura maxima {limite} m; el vehiculo declara {camion} m."] = "Altura livre de {limite} m; o veículo declara {camion} m.",
        ["Ancho maxima {limite} m; el vehiculo declara {camion} m."] = "Largura máxima {limite} m; o veículo declara {camion} m.",
        ["Longitud maxima {limite} m; el vehiculo declara {camion} m."] = "Comprimento máximo {limite} m; o veículo declara {camion} m.",
        ["OpenStreetMap, etiqueta {etiqueta}={limite}"] = "OpenStreetMap, tag {etiqueta}={limite}",
        ["Circulacion de camiones prohibida en este tramo."] = "Circulação de caminhões proibida neste trecho.",
        ["OpenStreetMap, etiqueta hgv=no"] = "OpenStreetMap, tag hgv=no",
        ["OSM hgv=no en {tramo}"] = "OSM hgv=no em {tramo}",

        // ------------------------------------------------ rutas y viajes

        ["Datos de mapa © colaboradores de OpenStreetMap (ODbL). Restricciones regulatorias en CABA: Ley 2148."] =
            "Dados de mapa © colaboradores do OpenStreetMap (ODbL). Restrições regulatórias em CABA: Ley 2148.",
        ["El motor no encontro una ruta por la que este camion pueda circular."] =
            "O motor não encontrou uma rota por onde este caminhão possa circular.",
        ["La unica ruta posible pasa por un tramo prohibido para {camion}: {motivo}"] =
            "A única rota possível passa por um trecho proibido para {camion}: {motivo}",
        ["Ese punto queda fuera del mapa. Por ahora las rutas llegan hasta la frontera: elegí el paso de frontera como origen."] =
            "Esse ponto fica fora do mapa. Por enquanto as rotas chegam até a fronteira: escolha a passagem de fronteira como origem.",
        ["El único camino que encontramos cruza el puente {puente}, con límite de {toneladas} t."] =
            "O único caminho que encontramos cruza a ponte {puente}, com limite de {toneladas} t.",
        ["Una ruta necesita al menos un origen y un destino."] = "Uma rota precisa de pelo menos uma origem e um destino.",
        ["Un reparto necesita al menos una parada."] = "Uma entrega precisa de pelo menos uma parada.",
        ["Un reparto admite hasta 10 paradas."] = "Uma entrega aceita até 10 paradas.",
        ["Un reparto admite hasta {maximo} paradas y llegaron {llegaron}."] = "Uma entrega aceita até {maximo} paradas e chegaram {llegaron}.",
        ["El motor de ruteo no encontro ninguna ruta valida para este vehiculo."] =
            "O motor de rotas não encontrou nenhuma rota válida para este veículo.",
        ["No hay ruta apta para este camion"] = "Não há rota apta para este caminhão",
        ["No se pudo calcular la ruta"] = "Não foi possível calcular a rota",
        ["No se pudo armar el reparto"] = "Não foi possível montar a entrega",
        ["Motor de ruteo no disponible"] = "Motor de rotas indisponível",
        ["No se pudo contactar a GraphHopper: {error}"] = "Não foi possível falar com o GraphHopper: {error}",
        ["Demasiadas paradas"] = "Paradas demais",
        ["Camion inexistente"] = "Caminhão inexistente",
        ["No existe un perfil de camion con id {id}."] = "Não existe um perfil de caminhão com id {id}.",
        ["No existe un camion con id {id} que puedas usar."] = "Não existe um caminhão com id {id} que você possa usar.",
        ["Ya tenes un viaje sin terminar"] = "Você tem uma viagem sem terminar",
        ["Todavia hay un viaje abierto. Cerralo o cancelalo antes de arrancar otro."] =
            "Ainda há uma viagem aberta. Encerre ou cancele antes de iniciar outra.",
        ["El viaje ya estaba cerrado"] = "A viagem já estava encerrada",
        ["Quedo como {estado} el {fecha}."] = "Ficou como {estado} em {fecha}.",
        ["El camion con el que se arranco este viaje ya no esta disponible."] =
            "O caminhão com que esta viagem começou não está mais disponível.",

        // ------------------------------------------------ camiones y perfil

        // Las plantillas del catalogo (TruckProfileSeed), como los tipos de la web (textos/pt/perfil.js).
        ["Camion liviano"] = "Caminhão leve",
        ["Camion pesado"] = "Caminhão pesado",
        ["Semirremolque"] = "Semirreboque",

        ["Ese camion no esta disponible"] = "Esse caminhão não está disponível",
        ["Solo se puede exhibir un camion propio o del catalogo."] = "Só é possível exibir um caminhão seu ou do catálogo.",
        ["Plantilla de solo lectura"] = "Modelo somente leitura",
        ["Es un tipo de transporte del catalogo y lo comparten todas las cuentas. Carga un camion propio a partir de el para poder cambiarle las medidas."] =
            "É um tipo de transporte do catálogo e todas as contas o compartilham. Cadastre um caminhão seu a partir dele para poder mudar as medidas.",
        ["La patente tiene que ser como AAA 123 o como AB 123 CD."] = "A placa tem que ser como AAA 123 ou como AB 123 CD.",
        ["Alias en uso"] = "Apelido em uso",
        ["El alias \"{alias}\" ya lo tiene otro camionero. Elegi otro."] = "O apelido \"{alias}\" já é de outro caminhoneiro. Escolha outro.",
        ["Ese alias ya esta en uso."] = "Esse apelido já está em uso.",
        ["Elegi un alias."] = "Escolha um apelido.",
        ["El alias necesita al menos {n} caracteres."] = "O apelido precisa de pelo menos {n} caracteres.",
        ["El alias no puede pasar de {n} caracteres."] = "O apelido não pode passar de {n} caracteres.",
        ["El alias tiene que empezar con una letra."] = "O apelido tem que começar com uma letra.",
        ["El alias solo admite letras, numeros, punto y guion bajo."] = "O apelido só aceita letras, números, ponto e sublinhado.",
        ["El alias no puede terminar en punto ni en guion bajo."] = "O apelido não pode terminar em ponto nem em sublinhado.",
        ["La fecha de nacimiento no puede ser del futuro."] = "A data de nascimento não pode estar no futuro.",
        ["Revisa el año: esa fecha da una edad imposible."] = "Confira o ano: essa data dá uma idade impossível.",
        ["Esa recompensa no esta desbloqueada"] = "Essa recompensa não está desbloqueada",
        ["Solo se puede equipar lo que ya esta en el inventario."] = "Só é possível equipar o que já está no inventário.",

        // Los nombres de nivel, con el oficio del caminhoneiro.
        ["Novato"] = "Novato",
        ["Repartidor"] = "Entregador",
        ["Fletero"] = "Freteiro",
        ["Transportista"] = "Transportador",
        ["Rutero"] = "Estradeiro",
        ["Veterano"] = "Veterano",
        ["Leyenda del asfalto"] = "Lenda do asfalto",

        // ------------------------------------------------ contactos de emergencia y lugares guardados

        ["Ya tenes tres contactos"] = "Você já tem três contatos",
        ["Se pueden guardar hasta {n}. Borra uno para agregar otro."] = "Dá para salvar até {n}. Apague um para adicionar outro.",
        ["Poné un nombre para reconocerlo."] = "Coloque um nome para reconhecê-lo.",
        ["El nombre no puede pasar de {n} caracteres."] = "O nome não pode passar de {n} caracteres.",
        ["Falta el número de teléfono."] = "Falta o número de telefone.",
        ["Ese número es demasiado largo."] = "Esse número é longo demais.",
        ["El teléfono solo admite números y los signos + - ( ) . /"] = "O telefone só aceita números e os sinais + - ( ) . /",
        ["Ese número parece incompleto."] = "Esse número parece incompleto.",
        ["Ese número tiene demasiados dígitos."] = "Esse número tem dígitos demais.",
        ["El lugar tiene que ser Home o Depot."] = "O lugar tem que ser Home ou Depot.",
        ["El lugar necesita un nombre o una direccion."] = "O lugar precisa de um nome ou de um endereço.",
        ["Las coordenadas no son un punto del mapa."] = "As coordenadas não são um ponto do mapa.",
        ["No pudimos buscar ahora."] = "Não conseguimos buscar agora.",
        ["El geocoder no contesto."] = "O serviço de busca não respondeu.",
        ["Valor invalido."] = "Valor inválido.",

        // ------------------------------------------------ lugares

        ["Para filtrar por aptitud hay que indicar que camion."] = "Para filtrar por aptidão é preciso indicar qual caminhão.",
        ["Ya hay un lugar ahi"] = "Já há um lugar aí",
        ["Hay un lugar de la misma categoria a menos de 25 metros. Votalo en vez de cargarlo de nuevo."] =
            "Há um lugar da mesma categoria a menos de 25 metros. Vote nele em vez de cadastrá-lo de novo.",
        ["Vale Suitable o NotSuitable."] = "Vale Suitable ou NotSuitable.",
        ["Categoria desconocida. Valores validos: {valores}."] = "Categoria desconhecida. Valores válidos: {valores}.",
        // {codigo} es ajeno o repetido: un codigo, no un texto.
        ["Iconos invalidos para este lugar: {codigo}."] = "Ícones inválidos para este lugar: {codigo}.",
        ["El nombre tiene que tener entre {min} y {max} caracteres."] = "O nome tem que ter entre {min} e {max} caracteres.",
        ["El lugar tiene que estar dentro de CABA o de su anillo de acceso: mas alla la app todavia no tiene mapa."] =
            "O lugar tem que estar dentro de CABA ou do seu anel de acesso: mais longe o aplicativo ainda não tem mapa.",
        // Guardados en la base: se traducen al leerlos.
        ["Aporte de la comunidad ({fecha})"] = "Contribuição da comunidade ({fecha})",
        ["Confirmado {veredicto} para {tipo} por {votos} camioneros de la comunidad ({fecha})"] =
            "Confirmado {veredicto} para {tipo} por {votos} caminhoneiros da comunidade ({fecha})",
        ["apto"] = "apto",
        ["no apto"] = "não apto",
        ["camion liviano"] = "caminhão leve",
        ["camion pesado"] = "caminhão pesado",
        ["semirremolque"] = "semirreboque",
        ["camion con acoplado"] = "caminhão com reboque",

        // ------------------------------------------------ alertas de la comunidad (los reportes)

        ["El reporte tiene que estar dentro de CABA o de su anillo de acceso: mas alla la app todavia no tiene mapa."] =
            "O alerta tem que estar dentro de CABA ou do seu anel de acesso: mais longe o aplicativo ainda não tem mapa.",
        ["El galibo necesita los metros, entre {min} y {max}."] = "A altura livre precisa dos metros, entre {min} e {max}.",
        ["Espera {n} segundos antes de reportar otra cosa."] = "Espere {n} segundos antes de enviar outro alerta.",
        ["Ya reportaste muchas cosas en la ultima hora. Espera un rato."] = "Você já enviou muitos alertas na última hora. Espere um pouco.",
        ["Ya hay un reporte igual cerca. Podes confirmar que sigue ahi."] = "Já há um alerta igual por perto. Você pode confirmar que continua lá.",
        ["Ya hay un reporte igual cerca"] = "Já há um alerta igual por perto",
        ["Muy seguido"] = "Rápido demais",
        ["No se pudo crear el reporte."] = "Não foi possível criar o alerta.",
        ["Va como minLon,minLat,maxLon,maxLat, con punto decimal."] = "Vai como minLon,minLat,maxLon,maxLat, com ponto decimal.",
        ["Vale StillThere o Gone."] = "Vale StillThere ou Gone.",
        ["Tipo de reporte desconocido. Valores validos: {valores}."] = "Tipo de alerta desconhecido. Valores válidos: {valores}.",
        ["Ese reporte ya vencio"] = "Esse alerta já venceu",
        ["Es tu reporte"] = "É o seu alerta",
        ["Lo tuyo no se vota: si ya no esta, cerralo."] = "O seu não se vota: se não está mais lá, encerre-o.",
        ["Tenes que estar cerca para confirmarlo."] = "Você precisa estar perto para confirmá-lo.",

        // ------------------------------------------------ el limite de tasa

        ["hasta {n} segundo"] = "até {n} segundo",
        ["hasta {n} segundos"] = "até {n} segundos",
        ["Demasiados intentos con esta cuenta o desde esta red. Espera {espera}."] =
            "Tentativas demais com esta conta ou a partir desta rede. Espere {espera}.",
        ["Muchas busquedas seguidas. Espera {espera} y proba de nuevo."] = "Muitas buscas seguidas. Espere {espera} e tente de novo.",
        ["Estas pidiendo muy seguido. Espera {espera} y proba de nuevo."] = "Muitas solicitações seguidas. Espere {espera} e tente de novo.",

        // ------------------------------------------------ lo social

        ["Esa lista no existe"] = "Essa lista não existe",
        ["La lista va siguiendo o seguidores."] = "A lista deve ser seguindo ou seguidores.",
        ["No te podes seguir a vos mismo"] = "Você não pode seguir a si mesmo",
        ["Llegaste al maximo"] = "Você chegou ao máximo",
        ["Llegaste al maximo de camioneros que se pueden seguir."] = "Você chegou ao máximo de caminhoneiros que dá para seguir.",
        ["Ese motivo no existe"] = "Esse motivo não existe",
        ["El motivo va Ofensivo, Suplanta, Spam u Otro."] = "O motivo deve ser Ofensivo, Suplanta, Spam ou Otro.",
        ["Ya lo reportaste"] = "Você já o denunciou",
        ["Ya reportaste a este camionero por ese motivo."] = "Você já denunciou este caminhoneiro por esse motivo.",
        ["No te podes reportar a vos mismo"] = "Você não pode denunciar a si mesmo",

        // La pagina publica del enlace, /u/<n.º de socio>
        ["Sin camión"] = "Sem caminhão",
        ["{alias} · Pase de camionero"] = "{alias} · Crachá de caminhoneiro",
        ["Nivel {nivel} · {km} km"] = "Nível {nivel} · {km} km",
        ["PASE DE CAMIONERO"] = "CRACHÁ DE CAMINHONEIRO",
        ["{alias} · desde {anio}"] = "{alias} · desde {anio}",
        ["N.º {numero}"] = "N.º {numero}",
        ["Resumen"] = "Resumo",
        ["Nivel"] = "Nível",
        ["Kilómetros"] = "Quilômetros",
        ["EXP"] = "EXP",
        ["Viajes"] = "Viagens",
        ["Seguilo en la app: buscá {alias}"] = "Siga no aplicativo: busque {alias}",
        ["Pase de camionero"] = "Crachá de caminhoneiro",
        ["Este pase no existe."] = "Este crachá não existe.",
        ["No encontramos este pase de camionero."] = "Não encontramos este crachá de caminhoneiro.",
        ["Puede que el enlace esté mal o que la cuenta ya no exista."] = "Talvez o link esteja errado ou a conta não exista mais.",

        // ------------------------------------------------ el chat

        ["Ese token no sirve"] = "Esse token não serve",
        ["El token de avisos va de 1 a {n} caracteres."] = "O token de avisos vai de 1 a {n} caracteres.",
        ["El chat no pudo hacerlo"] = "O chat não conseguiu fazer isso",
        ["El archivo es demasiado pesado o llego roto."] = "O arquivo é pesado demais ou chegou corrompido.",
        ["Falta el archivo."] = "Falta o arquivo.",
        ["El archivo es demasiado pesado."] = "O arquivo é pesado demais.",
        ["Elegi tu alias para conversar."] = "Escolha seu apelido para conversar.",
        ["No hay un camionero con ese alias."] = "Não há um caminhoneiro com esse apelido.",
        ["No podes conversar con vos mismo."] = "Você não pode conversar consigo mesmo.",
        ["El saludo es demasiado largo."] = "A saudação é longa demais.",
        ["No podes conversar con alguien que bloqueaste."] = "Você não pode conversar com alguém que bloqueou.",
        ["Ya invitaste a esa persona. Podes volver a mandarsela pasados unos dias."] =
            "Você já convidou essa pessoa. Pode mandar de novo daqui a alguns dias.",
        ["Ya tenes demasiadas invitaciones sin contestar."] = "Você já tem convites demais sem resposta.",
        ["No existe esa invitacion."] = "Esse convite não existe.",
        ["Esa invitacion no se puede contestar."] = "Esse convite não pode ser respondido.",
        ["No podes escribirle a alguien que bloqueaste."] = "Você não pode escrever para alguém que bloqueou.",
        ["No existe esa conversacion."] = "Essa conversa não existe.",
        ["Ese mensaje ya se mando a otra charla."] = "Essa mensagem já foi enviada para outra conversa.",
        // Lo que dice la notificacion de un mensaje que no es de texto.
        ["\U0001F3A4 Audio ({duracion})"] = "\U0001F3A4 Áudio ({duracion})",
        ["\U0001F4F7 Foto"] = "\U0001F4F7 Foto",
        ["\U0001F4CD Ubicación"] = "\U0001F4CD Localização",

        // ------------------------------------------------ los mails de la cuenta

        ["Confirma tu cuenta"] = "Confirme sua conta",
        ["Recuperar tu contrasena"] = "Recuperar sua senha",
        ["Codigo para recuperar tu contrasena"] = "Código para recuperar sua senha",
        ["Hola,\n\nPara empezar a usar el navegador confirma tu direccion de mail entrando aca:\n\n{enlace}\n\nSi no fuiste vos, ignora este mensaje: sin confirmar, la cuenta no se activa."] =
            "Olá,\n\nPara começar a usar o navegador, confirme seu endereço de e-mail entrando aqui:\n\n{enlace}\n\nSe não foi você, ignore esta mensagem: sem confirmar, a conta não é ativada.",
        ["Hola,\n\nPara elegir una contrasena nueva entra aca:\n\n{enlace}\n\nSi no pediste cambiarla, ignora este mensaje: tu contrasena actual sigue valiendo."] =
            "Olá,\n\nPara escolher uma senha nova, entre aqui:\n\n{enlace}\n\nSe você não pediu para trocá-la, ignore esta mensagem: sua senha atual continua valendo.",
        ["Hola,\n\nTu codigo para elegir una contrasena nueva es:\n\n{codigo}\n\nSi no pediste cambiarla, ignora este mensaje."] =
            "Olá,\n\nSeu código para escolher uma senha nova é:\n\n{codigo}\n\nSe você não pediu para trocá-la, ignore esta mensagem."
    };
}
