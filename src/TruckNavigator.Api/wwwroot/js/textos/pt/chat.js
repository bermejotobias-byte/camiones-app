/**
 * El chat de a dos en portugués (Task 5): la bandeja de Charlas, la conversación con sus burbujas, el
 * casillero, las hojas de mandar, de permiso y de invitar, CONVERSAR y BLOQUEAR en el perfil de otro, la
 * invitación en *Te están esperando* y el texto de cada rechazo (`chat/*.js`, `views/chat.js` y
 * `views/charla.js`).
 *
 * Portugués de Brasil, con você. Una charla es una *conversa*; el alias, el *apelido* (Task 3); reportar a
 * un camionero es una *denúncia* (glosario). Lo que escribe la gente —el mensaje, el saludo, la etiqueta
 * de una ubicación— no pasa por acá. Los motivos del servidor (`ya-invitaste`, `no-se-puede`…) siguen
 * siendo códigos: acá está sólo lo que se lee.
 */
export default {
  // La bandeja
  '{alias} quiere conversar': '{alias} quer conversar',
  'Todavía no aceptó tu invitación': 'Ainda não aceitou seu convite',
  'Esperando': 'Aguardando',
  'Las notificaciones están apagadas: un mensaje te llega recién cuando abrís la app.':
    'As notificações estão desligadas: uma mensagem só chega quando você abre o app.',
  'Habilitar': 'Ativar',
  'No llegaron tus charlas. Revisá la conexión.': 'Suas conversas não chegaram. Verifique a conexão.',
  'Todavía no tenés charlas': 'Você ainda não tem conversas',
  'Entrá al perfil de un camionero y tocá CONVERSAR. Cuando acepte, la charla aparece acá.':
    'Entre no perfil de um caminhoneiro e toque em CONVERSAR. Quando ele aceitar, a conversa aparece aqui.',
  'Buscar camioneros': 'Buscar caminhoneiros',
  'Te quieren escribir · {n}': 'Querem falar com você · {n}',
  'Ninguna charla con «{filtro}».': 'Nenhuma conversa com «{filtro}».',
  'Todavía no tenés charlas abiertas.': 'Você ainda não tem conversas abertas.',
  'Tus charlas': 'Suas conversas',
  'Charlas': 'Conversas',
  'Buscar entre tus charlas': 'Buscar nas suas conversas',
  'Buscar por alias': 'Buscar por apelido',
  'El chat va con tu cuenta': 'O chat precisa da sua conta',
  'Del otro lado hay un camionero con su perfil: para escribirle hace falta saber quién sos.':
    'Do outro lado há um caminhoneiro com o perfil dele: para escrever, é preciso saber quem você é.',

  // La conversación
  'Ver anteriores': 'Ver anteriores',
  'Volver a Charlas': 'Voltar para Conversas',
  'Escuchar el audio': 'Ouvir o áudio',
  'Ver la foto entera': 'Ver a foto inteira',
  'Foto': 'Foto',
  'Ubicación de la charla': 'Localização da conversa',
  'Armar ruta': 'Montar rota',
  'Acá estoy parado': 'Estou parado aqui',
  'Mandar una foto o tu ubicación': 'Enviar uma foto ou sua localização',
  'Escribí un mensaje': 'Escreva uma mensagem',
  'Mantené apretado para grabar un audio': 'Mantenha pressionado para gravar um áudio',
  'Enviar': 'Enviar',
  '‹ Deslizá para cancelar': '‹ Deslize para cancelar',
  'No hay señal de GPS: no se mandó tu ubicación.': 'Sem sinal de GPS: sua localização não foi enviada.',

  // Las hojas
  'Mandar': 'Enviar',
  'Galería': 'Galeria',
  'Opciones de {alias}': 'Opções de {alias}',
  'Ver perfil': 'Ver perfil',
  'Notificaciones del chat': 'Notificações do chat',
  '¿Te aviso cuando te escriban?': 'Posso avisar quando escreverem para você?',
  'Así no te perdés ningún mensaje': 'Assim você não perde nenhuma mensagem',
  'Con las notificaciones, un mensaje te llega aunque la app esté cerrada. Durante el viaje sólo suena, sin nada en la pantalla.':
    'Com as notificações, a mensagem chega mesmo com o app fechado. Durante a viagem só toca um som, sem nada na tela.',
  'Invitar a conversar': 'Convidar para conversar',
  '{nombre} tiene que aceptar.': '{nombre} precisa aceitar.',
  'Hasta que diga que sí, no le llega ningún mensaje.': 'Até ele dizer que sim, nenhuma mensagem chega.',
  'Un saludo para presentarte (opcional)': 'Uma saudação para se apresentar (opcional)',
  '¡Hola! Te vi en el ranking de la trivia': 'Oi! Vi você no ranking da trivia',
  'Enviar invitación': 'Enviar convite',
  'La foto': 'A foto',
  'Gracias: el reporte quedó guardado.': 'Obrigado: a denúncia foi registrada.',
  'Ya lo reportaste por ese motivo.': 'Você já denunciou por esse motivo.',
  'Listo: no le llega nada': 'Pronto: nada chega para ele',

  // En el perfil de otro
  'Conversar': 'Conversar',
  'BLOQUEAR USUARIO': 'BLOQUEAR USUÁRIO',

  // La hora y el día (Buenos Aires)
  'Dom': 'Dom',
  'Lun': 'Seg',
  'Mar': 'Ter',
  'Mié': 'Qua',
  'Jue': 'Qui',
  'Vie': 'Sex',
  'Sáb': 'Sáb',
  'enero': 'janeiro',
  'febrero': 'fevereiro',
  'marzo': 'março',
  'abril': 'abril',
  'mayo': 'maio',
  'junio': 'junho',
  'julio': 'julho',
  'agosto': 'agosto',
  'septiembre': 'setembro',
  'octubre': 'outubro',
  'noviembre': 'novembro',
  'diciembre': 'dezembro',
  'Ayer': 'Ontem',
  'HOY': 'HOJE',
  'AYER': 'ONTEM',
  '{dia} de {mes}': '{dia} de {mes}',
  '{dia} de {mes} de {anio}': '{dia} de {mes} de {anio}',

  // La vista previa y la distancia
  'Audio · {duracion}': 'Áudio · {duracion}',
  'Ubicación': 'Localização',
  'Vos: {cuerpo}': 'Você: {cuerpo}',
  'a {metros} m de vos': 'a {metros} m de você',
  'a {km} km de vos': 'a {km} km de você',

  // Los rechazos
  'Elegí tu alias en tu perfil para conversar.': 'Escolha seu apelido no perfil para conversar.',
  'No hay ningún camionero con ese alias.': 'Não há nenhum caminhoneiro com esse apelido.',
  'No podés conversar con vos mismo.': 'Você não pode conversar com você mesmo.',
  'Ya tenés 20 invitaciones sin contestar. Esperá a que te respondan.':
    'Você já tem 20 convites sem resposta. Espere que respondam.',
  'Ya lo invitaste. Si no te contesta, podés volver a invitarlo pasados 7 días.':
    'Você já convidou. Se ele não responder, pode convidar de novo depois de 7 dias.',
  'Esa charla ya no está.': 'Essa conversa não existe mais.',
  'No podés escribirle a alguien que bloqueaste.': 'Você não pode escrever para alguém que bloqueou.',
  'El mensaje está vacío.': 'A mensagem está vazia.',
  'Es demasiado largo para mandarlo.': 'É longo demais para enviar.',
  'El audio es muy corto: mantené apretado el micrófono.': 'O áudio é muito curto: mantenha o microfone pressionado.',
  'Esa ubicación no se puede mandar.': 'Essa localização não pode ser enviada.',
  'Ese archivo no se puede mandar.': 'Esse arquivo não pode ser enviado.',
  'El archivo pesa demasiado para mandarlo.': 'O arquivo é pesado demais para enviar.',
  'No hay conexión. Fijate la señal y probá de nuevo.': 'Sem conexão. Verifique o sinal e tente de novo.',
  'Ese mensaje no se puede mandar.': 'Essa mensagem não pode ser enviada.',
  'Algo salió mal. Probá de nuevo.': 'Algo deu errado. Tente de novo.'
};
