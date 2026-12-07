/**
 * El perfil, los camiones, el carnet, el fin del viaje y los reportes en portugués (Task 4): la cuenta
 * (`views/profile.js`), Mis camiones (`views/trucks.js`), el carnet (`views/carnet.js`), el fin del viaje
 * (`views/fin-viaje.js`), la lista de reportes (`views/reportes.js`), el nivel y las metas
 * (`perfil-piezas.js`), los logros (`logros.js`) y el nombre del tipo de camión (`rebranding.js`).
 *
 * Portugués de Brasil, con você. El carnet es la *carteirinha*; el alias, el *apelido*; *Borrar* es
 * *Apagar*, como en el GPS. Los tipos de camión van con el vocabulario de la estrada: el acoplado es el
 * *reboque* (el *romeu e julieta*) y el semirremolque es la *carreta* tirada por el *cavalo mecânico*. Los
 * nombres de nivel (Novato … Leyenda del asfalto) llegan del servidor y no están acá.
 */
export default {
  // Los países de la nacionalidad
  'Argentina': 'Argentina',
  'Uruguay': 'Uruguai',
  'Paraguay': 'Paraguai',
  'Brasil': 'Brasil',
  'Chile': 'Chile',
  'Bolivia': 'Bolívia',
  'Perú': 'Peru',

  // Tu perfil y la cuenta
  'Mis viajes': 'Minhas viagens',
  'Ver mis viajes': 'Ver minhas viagens',
  '¡Completá tu perfil!': 'Complete seu perfil!',
  'Metas': 'Metas',
  'Datos de la cuenta': 'Dados da conta',
  'Tu pase': 'Seu crachá',
  'Camión': 'Caminhão',
  'Ninguno': 'Nenhum',
  'Camión que exhibís': 'Caminhão que você exibe',
  'Identidad': 'Identidade',
  'Alias': 'Apelido',
  'Agregar': 'Adicionar',
  'Apellido': 'Sobrenome',
  'El alias es único: letras, números, punto y guion bajo.': 'O apelido é único: letras, números, ponto e sublinhado.',
  'Datos personales': 'Dados pessoais',
  'Nacimiento': 'Nascimento',
  'Nacionalidad': 'Nacionalidade',
  'Sólo los ves vos. No salen en tu pase ni en tu enlace.': 'Só você vê. Não aparecem no seu crachá nem no seu link.',
  'Cuenta': 'Conta',
  'Verificado': 'Verificado',
  'Cambiar': 'Alterar',
  'Cerrar sesión': 'Sair da conta',
  '¿Cerrás sesión?': 'Sair da conta?',
  'Tus viajes y kilómetros quedan guardados en tu cuenta.': 'Suas viagens e seus quilômetros ficam salvos na sua conta.',
  'Quedarme': 'Ficar',
  'Disponible': 'Disponível',
  'Perfil guardado.': 'Perfil salvo.',
  'Te mandamos un enlace a tu correo para cambiarla.': 'Enviamos um link para o seu e-mail para alterá-la.',

  // Tus viajes
  'Todavía no hiciste ningún viaje': 'Você ainda não fez nenhuma viagem',
  'Cuando arranques uno desde el mapa, va a quedar acá con sus kilómetros.':
    'Quando você iniciar uma pelo mapa, ela vai aparecer aqui com os quilômetros.',
  'Ir al mapa': 'Ir para o mapa',
  'Los kilómetros se acreditan al llegar, si pasó al menos la mitad del tiempo estimado.':
    'Os quilômetros são creditados na chegada, se tiver passado pelo menos metade do tempo estimado.',
  'Completado': 'Concluída',
  'Abandonado': 'Abandonada',
  'En curso': 'Em andamento',
  'Punto en el mapa': 'Ponto no mapa',
  'No sumó kilómetros: pasó menos de la mitad del tiempo estimado.': 'Não somou quilômetros: passou menos da metade do tempo estimado.',

  // El carnet
  'APELLIDO': 'SOBRENOME',
  'NOMBRE': 'NOME',
  'Carnet': 'Carteirinha',
  'Carnet de camionero. Tocá para ver el frente': 'Carteirinha de caminhoneiro. Toque para ver a frente',
  'Carnet de camionero. Tocá para ver el dorso': 'Carteirinha de caminhoneiro. Toque para ver o verso',
  'Carnet de camionero': 'Carteirinha de caminhoneiro',
  'Nivel {nivel} · {nombre}': 'Nível {nivel} · {nombre}',
  'Experiencia': 'Experiência',
  'Firma': 'Assinatura',
  'Nro. de carnet': 'Nº da carteirinha',
  'Desde {anio}': 'Desde {anio}',
  'Huella': 'Digital',
  'Tocá el carnet para darlo vuelta.': 'Toque na carteirinha para virá-la.',
  'El dorso está vacío': 'O verso está vazio',
  'Elegí en tu perfil el camión que exhibís y aparece acá, con su silueta y sus ejes.':
    'Escolha no seu perfil o caminhão que você exibe, e ele aparece aqui com a silhueta e os eixos.',
  'Ir a mi perfil': 'Ir para o meu perfil',
  'Marca': 'Marca',
  'Modelo': 'Modelo',
  'Patente': 'Placa',
  'Sin patente': 'Sem placa',
  'Ejes': 'Eixos',
  'Silueta': 'Silhueta',
  'Sin camión elegido': 'Nenhum caminhão escolhido',

  // Mis camiones
  'Chasis rígido': 'Caminhão rígido',
  'Camión simple, sin acoplado': 'Caminhão simples, sem reboque',
  'Con acoplado': 'Com reboque',
  'Camión más acoplado': 'Caminhão mais reboque (romeu e julieta)',
  'Semirremolque': 'Semirreboque',
  'Tractor más semirremolque': 'Cavalo mecânico mais carreta',
  'Editar camión': 'Editar caminhão',
  'Nuevo camión': 'Novo caminhão',
  'Todavía no cargaste ninguno': 'Você ainda não cadastrou nenhum',
  'Cargá tu camión con sus medidas reales. Es lo que hace que la ruta sea la que podés hacer, y no la del auto.':
    'Cadastre seu caminhão com as medidas reais. É isso que faz a rota ser a que você pode fazer, e não a de um carro.',
  'Cargar un camión': 'Cadastrar um caminhão',
  'Tipos de transporte': 'Tipos de veículo',
  'Medidas de referencia. Tocá uno para partir de él y ajustar las tuyas.': 'Medidas de referência. Toque em um para partir dele e ajustar as suas.',
  'Los valores del catálogo son de referencia y no representan límites legales.':
    'Os valores do catálogo são de referência e não representam limites legais.',
  'Listo, vas a rutear con ese camión.': 'Pronto, suas rotas vão usar esse caminhão.',
  'Manejando': 'Dirigindo',
  'Editar': 'Editar',
  'Editar {nombre}': 'Editar {nombre}',
  'El Scania, El de la empresa…': 'O Scania, O da empresa…',
  'Para reconocerlo cuando tengas varios.': 'Para reconhecê-lo quando você tiver vários.',
  'Opcional. Como AAA 123 o AB 123 CD; los espacios no importan.': 'Opcional. Como AAA 123 ou AB 123 CD; os espaços não importam.',
  'Tipo': 'Tipo',
  'Peso total (kg)': 'Peso bruto total (kg)',
  'Alto (m)': 'Altura (m)',
  'Ancho (m)': 'Largura (m)',
  'Largo del chasis (m)': 'Comprimento do chassi (m)',
  'Lleva acoplado': 'Com reboque',
  'Largo del acoplado (m)': 'Comprimento do reboque (m)',
  '<b>Cargá las medidas reales.</b> Con el camión cargado y con la altura del punto más alto. La ruta se calcula con estos números.':
    '<b>Cadastre as medidas reais.</b> Com o caminhão carregado e com a altura do ponto mais alto. A rota é calculada com esses números.',
  'Borrar este camión': 'Apagar este caminhão',
  'Borrarlo no borra los viajes que hiciste con él.': 'Apagá-lo não apaga as viagens que você fez com ele.',
  'Poné un nombre para reconocerlo.': 'Coloque um nome para reconhecê-lo.',
  'Camión guardado.': 'Caminhão salvo.',
  '¿Borrás este camión?': 'Apagar este caminhão?',
  'Los viajes que hiciste con él se conservan en tu historial.': 'As viagens que você fez com ele continuam no seu histórico.',
  'Borrar el camión': 'Apagar o caminhão',
  'No borrarlo': 'Não apagar',
  'Borrando': 'Apagando',
  'Camión borrado.': 'Caminhão apagado.',

  // La lista de reportes
  'Fijo': 'Fixo',
  'En discusión': 'Em discussão',
  'Cerca de tu posición': 'Perto da sua posição',
  'Vos': 'Você',
  'Alguien': 'Alguém',
  'No sé dónde estás': 'Não sei onde você está',
  'Prendé la ubicación y te muestro lo que hay reportado cerca tuyo.': 'Ative a localização e eu mostro os alertas perto de você.',
  'Por acá no hay nada reportado': 'Não há alertas por aqui',
  'Si ves un control, un bache o una calle cerrada, contámelo desde el mapa.':
    'Se você vir uma blitz, um buraco ou uma rua fechada, me conte pelo mapa.',
  'Buscando lo que hay cerca…': 'Buscando o que há por perto…',
  'No se pudieron traer los reportes: {motivo}': 'Não foi possível carregar os alertas: {motivo}',
  'No pude traerlos. Fijate si tenés conexión.': 'Não consegui carregá-los. Verifique sua conexão.',
  // Cerrar un reporte tuyo lo da por terminado: no es cerrar una ventana.
  'aviso-propio|Cerrar': 'Encerrar',

  // El fin del viaje
  'Seguir sin cuenta': 'Continuar sem conta',
  'Kilómetros': 'Quilômetros',
  'Al volante': 'Ao volante',
  'EXP ganada': 'EXP ganha',
  'Desbloqueaste': 'Você desbloqueou',
  'Escalón {escalon} · {meta}': 'Etapa {escalon} · {meta}',
  'Nivel {antes} → {despues}': 'Nível {antes} → {despues}',
  'Hiciste {km} km': 'Você fez {km} km',
  'No se guardaron. Con una cuenta, cada viaje suma kilómetros, sube tu nivel y te deja reportar.':
    'Não foram salvos. Com uma conta, cada viagem soma quilômetros, sobe o seu nível e deixa você enviar alertas.',
  '¡Subiste a {nivel}!': 'Você subiu para o nível {nivel}!',
  '¡Viaje completado!': 'Viagem concluída!',
  'No sumó kilómetros: pasó menos de la mitad del tiempo estimado. Igual llegaste.':
    'Não somou quilômetros: passou menos da metade do tempo estimado. Mesmo assim, você chegou.',

  // Los logros
  'Rey del Asfalto': 'Rei do Asfalto',
  'Viajes': 'Viagens',
  'Repartos': 'Entregas',
  'Nocturnos': 'Noturnos',
  'Repartidor Nocturno': 'Entregador da Madrugada',
  'Reportador Estrella': 'Sentinela da Estrada',
  'Correctas': 'Acertos',
  'Partidas': 'Partidas',
  'Rachas': 'Sequências',
  'Categorías': 'Categorias',

  // El nivel y las metas del perfil
  'Próximo nivel': 'Próximo nível',
  'Faltan {km} km': 'Faltam {km} km',
  'Nivel máximo': 'Nível máximo',
  'Llegaste al último nivel': 'Você chegou ao último nível',
  'NIVEL': 'NÍVEL',
  'Metas del nivel': 'Metas do nível',
  '{hechas} de {total}': '{hechas} de {total}',
  '{hechos} de {total} logrados': '{hechos} de {total} conquistados',
  'el nombre': 'o nome',
  'la nacionalidad': 'a nacionalidade',
  'la fecha de nacimiento': 'a data de nascimento',
  'elegir tu camión': 'escolher seu caminhão',
  '{primeros} y {ultimo}': '{primeros} e {ultimo}',
  'Te falta {lista}.': 'Ainda falta: {lista}.',

  // El tipo de camión del dibujo
  'Liviano': 'Leve',
  'Pesado': 'Pesado'
};
