/**
 * La puerta de los juegos en portugués (Task 5): la pantalla de Juegos con sus tarjetas
 * (`juegos/tarjetas.js`) y lo de Competir que vive fuera de una partida —el puesto en la tarjeta, el
 * cierre de la semana con su premio, las insignias de la liga, DESAFIAR y su hoja, *Desafío enviado*,
 * *Vos y él* y *Te están esperando*— (`competir/reglas.js`, `pantallas.js`, `cierre.js`, `insignias.js` y
 * `desafiar.js`).
 *
 * Los juegos por dentro quedan en español (spec 2026-11-26-portugues, "Lo que NO entra"), y sus nombres
 * —CAMIONCITO, CRUZÁ, MONO, TRIVIA DEL CAMIONERO, ¿DÓNDE ESTOY?— son nombres propios: no pasan por acá.
 * Las ruedas de la trivia son *pneus* (son las vidas, dibujadas como neumáticos). Portugués de Brasil,
 * con você.
 */
export default {
  // La pantalla de Juegos
  'MIENTRAS DESCANSÁS': 'ENQUANTO VOCÊ DESCANSA',
  '¡Tocá uno para ver de qué se trata!': 'Toque em um para ver do que se trata!',
  'Ver mi progreso': 'Ver meu progresso',
  'EL SNAKE DEL 1100': 'O SNAKE DO 1100',
  'puntos': 'pontos',
  'El Snake del Nokia 1100, con tu camión: cada caja que levantás es un acoplado más. No te enganches la cola.':
    'O Snake do Nokia 1100, com o seu caminhão: cada caixa que você pega é mais um reboque. Não bata na própria cauda.',
  'ARCADE PORTEÑO': 'ARCADE PORTENHO',
  'Cruzá calles, avenidas y el Riachuelo con el mono. Esquivá el tránsito, subite a los troncos y juntá cajas TBF.':
    'Atravesse ruas, avenidas e o Riachuelo com o macaco. Desvie do trânsito, suba nos troncos e junte caixas TBF.',
  'Preguntas del camino y de la Argentina. <b>Escribí la respuesta y ganás el doble</b>; si no, pedí las opciones. Si te trabás, el mono te tira una pista.':
    'Perguntas da estrada e da Argentina. <b>Escreva a resposta e ganhe o dobro</b>; se não, peça as opções. Se travar, o macaco dá uma dica.',
  'RUTAS ARGENTINAS': 'ESTRADAS ARGENTINAS',
  'Una foto 360 de una ruta argentina y el mapa de su provincia: <b>tocá la ruta donde creés que estás</b>. Cuanto más cerca, más EXP. Cinco fotos por día, las mismas para todos.':
    'Uma foto 360 de uma estrada argentina e o mapa da província: <b>toque na estrada onde você acha que está</b>. Quanto mais perto, mais EXP. Cinco fotos por dia, as mesmas para todos.',
  'Entrar a {juego}': 'Entrar em {juego}',
  'Cerrar la tarjeta': 'Fechar o cartão',
  'JUGAR': 'JOGAR',
  'RANKING': 'RANKING',
  'Mirá los rankings': 'Veja os rankings',
  'Todavía sin récord': 'Ainda sem recorde',
  'TU RÉCORD': 'SEU RECORDE',
  'SE JUEGA CON': 'SE JOGA COM',
  'la cruceta': 'o direcional',
  'TU HI-SCORE': 'SEU HI-SCORE',
  'Con una cuenta, ¿DÓNDE ESTOY? guarda tu EXP y tu puesto en el ranking.':
    'Com uma conta, o ¿DÓNDE ESTOY? guarda sua EXP e sua posição no ranking.',
  'Todavía no hay fotos nuevas. Volvé pronto.': 'Ainda não há fotos novas. Volte logo.',
  'FOTOS QUEDAN': 'FOTOS RESTAM',
  'EXP HOY': 'EXP HOJE',
  'PUESTO HOY': 'POSIÇÃO HOJE',

  // La tarjeta de la trivia
  'Con una cuenta, la trivia guarda tu EXP, tus ruedas y tu puesto en el ranking.':
    'Com uma conta, a trivia guarda sua EXP, seus pneus e sua posição no ranking.',
  'Arrancar la trivia': 'Começar a trivia',
  '{rueda} VUELVE': '{rueda} VOLTA',
  'LA PRIMERA': 'O PRIMEIRO',
  'LA SEGUNDA': 'O SEGUNDO',
  'LA TERCERA': 'O TERCEIRO',
  'LA CUARTA': 'O QUARTO',
  'LA QUINTA': 'O QUINTO',
  'LA PRÓXIMA': 'O PRÓXIMO',
  'ya': 'já',
  'en menos de un minuto': 'em menos de um minuto',
  'en {minutos} min': 'em {minutos} min',
  'en {horas} h {minutos} min': 'em {horas} h {minutos} min',
  'LAS CINCO': 'OS CINCO',
  'Infladas': 'Calibrados',
  '{n} ruedas de 5': '{n} pneus de 5',
  'DIFICULTAD': 'DIFICULDADE',
  'Dificultad': 'Dificuldade',
  'CATEGORÍAS': 'CATEGORIAS',
  'Pistas del mono para hoy': 'Dicas do macaco para hoje',
  'CORRECTAS HOY': 'ACERTOS HOJE',
  'MEJOR RACHA': 'MELHOR SEQUÊNCIA',
  'PRÓXIMA META': 'PRÓXIMA META',
  'Todas completas': 'Todas completas',
  'RESPUESTAS CORRECTAS': 'RESPOSTAS CORRETAS',
  'PARTIDAS': 'PARTIDAS',
  'RACHAS': 'SEQUÊNCIAS',
  'TODAS LAS CATEGORÍAS': 'TODAS AS CATEGORIAS',
  'FÁCIL': 'FÁCIL',
  'Para arrancar tranquilo': 'Para começar tranquilo',
  'INTERMEDIO': 'INTERMEDIÁRIO',
  'Para el que ya anduvo': 'Para quem já rodou',
  'DIFÍCIL': 'DIFÍCIL',
  'Sólo para entendidos': 'Só para quem entende',
  'AZAR': 'ALEATÓRIO',
  'Que decida la ruta': 'Que a estrada decida',
  '+{a} EXP<br>+{b} escribiendo': '+{a} EXP<br>+{b} escrevendo',
  'La EXP de<br>la que toque': 'A EXP da<br>que cair',
  '¿Cómo la querés?': 'Como você quer?',
  'Elegila antes de arrancar. Después la cambiás cuando quieras.': 'Escolha antes de começar. Depois você muda quando quiser.',
  'ARRANCAR': 'COMEÇAR',
  '{n} elegidas': '{n} escolhidas',
  '¿De qué te pregunto?': 'Sobre o que eu pergunto?',
  'Una, varias, o AZAR para todas mezcladas.': 'Uma, várias, ou ALEATÓRIO para todas misturadas.',
  'Todas las categorías, mezcladas': 'Todas as categorias, misturadas',
  'LISTO': 'PRONTO',

  // El puesto en la tarjeta
  'Mirá tu liga': 'Veja sua liga',
  'Vas {puesto} en tu liga': 'Você está em {puesto} na sua liga',
  'Todavía no entraste a la liga': 'Você ainda não entrou na liga',

  // El cierre de la semana y las insignias de la liga
  'El cierre de la semana': 'O fechamento da semana',
  'LIGA DE LA SEMANA · {juego}': 'LIGA DA SEMANA · {juego}',
  '¡Quedaste {puesto}!': 'Você ficou em {puesto}!',
  'De {miembros} camioneros, con {exp} EXP': 'De {miembros} caminhoneiros, com {exp} EXP',
  'SKIN EXCLUSIVO': 'SKIN EXCLUSIVA',
  'YA LO TENÉS': 'VOCÊ JÁ TEM',
  'El skin se ve en el editor del avatar cuando esté. La insignia ya está en tu perfil.':
    'A skin vai aparecer no editor do avatar quando ele existir. A insígnia já está no seu perfil.',
  'Recibir premio': 'Receber prêmio',
  'No se pudo marcar el premio. Revisá la conexión y probá de nuevo.':
    'Não foi possível registrar o prêmio. Verifique a conexão e tente de novo.',
  'No se pudo abrir el menú de compartir. Revisá la conexión.':
    'Não foi possível abrir o menu de compartilhar. Verifique a conexão.',
  'Quedé {puesto} de {miembros} en la liga de la Trivia de esta semana en la app de camioneros. Mi perfil: {enlace}':
    'Fiquei em {puesto} de {miembros} na liga da Trivia desta semana no app de caminhoneiros. Meu perfil: {enlace}',
  'Quedé {puesto} de {miembros} en la liga de ¿Dónde estoy? de esta semana en la app de camioneros. Mi perfil: {enlace}':
    'Fiquei em {puesto} de {miembros} na liga do ¿Dónde estoy? desta semana no app de caminhoneiros. Meu perfil: {enlace}',
  'Oro': 'Ouro',
  'Plata': 'Prata',
  'Bronce': 'Bronze',
  'de oro': 'de ouro',
  'de plata': 'de prata',
  'de bronce': 'de bronze',
  'INSIGNIA DE ORO': 'INSÍGNIA DE OURO',
  'INSIGNIA DE PLATA': 'INSÍGNIA DE PRATA',
  'INSIGNIA DE BRONCE': 'INSÍGNIA DE BRONZE',
  'Insignia {metal}': 'Insígnia {metal}',

  // DESAFIAR, desde el perfil de otro camionero
  'Desafiar': 'Desafiar',
  'Desafiar a {nombre}': 'Desafiar {nombre}',
  'Le llega como invitación y juega cuando pueda.': 'Chega como convite e ele joga quando puder.',
  'Ya tienen un duelo abierto': 'Vocês já têm um duelo aberto',
  'Elegí un juego': 'Escolha um jogo',
  'Ver el duelo': 'Ver o duelo',
  'Desafiar en {juego}': 'Desafiar em {juego}',
  'Las mismas 10 preguntas para los dos': 'As mesmas 10 perguntas para os dois',
  'Las mismas 5 fotos para los dos': 'As mesmas 5 fotos para os dois',
  'Desafío enviado': 'Desafio enviado',
  '¡Desafío enviado!': 'Desafio enviado!',
  '{alias} lo ve en Te están esperando.': '{alias} vai ver em Estão esperando você.',
  'Elegí tu alias en tu perfil para desafiar.': 'Escolha seu apelido no perfil para desafiar.',
  'No te podés desafiar a vos mismo.': 'Você não pode desafiar você mesmo.',
  'Ya tienen un duelo abierto en este juego.': 'Vocês já têm um duelo aberto neste jogo.',
  'Ya tenés 10 desafíos esperando respuesta. Esperá a que jueguen o cancelá alguno.':
    'Você já tem 10 desafios esperando resposta. Espere que joguem ou cancele algum.',
  'Todavía no hay fotos nuevas para un duelo con {alias}.': 'Ainda não há fotos novas para um duelo com {alias}.',
  'Todavía no hay fotos nuevas para un duelo con tu amigo.': 'Ainda não há fotos novas para um duelo com seu amigo.',
  'No encontramos a {alias}.': 'Não encontramos {alias}.',
  'No encontramos a ese camionero.': 'Não encontramos esse caminhoneiro.',
  'No se pudo mandar el desafío. Revisá la conexión.': 'Não foi possível enviar o desafio. Verifique a conexão.',
  'No se pudo mandar el desafío. Probá de nuevo.': 'Não foi possível enviar o desafio. Tente de novo.',

  // Vos y él
  'Vos y {nombre}': 'Você e {nombre}',
  'SEMANA': 'SEMANA',
  'SIEMPRE': 'SEMPRE',
  'No llegó la comparación.': 'A comparação não chegou.',
  'EXP de la semana': 'EXP da semana',
  'EXP total': 'EXP total',
  'Duelos: {historial}': 'Duelos: {historial}',
  'Duelos ganados y perdidos': 'Duelos ganhos e perdidos',
  '{ganados} a {perdidos}': '{ganados} a {perdidos}',
  '{n} empate': '{n} empate',
  '{n} empates': '{n} empates',

  // Te están esperando
  'Te están esperando': 'Estão esperando você',
  'Desafiaste a {alias}': 'Você desafiou {alias}',
  '{alias} te desafió': '{alias} desafiou você',
  '{n} fotos': '{n} fotos',
  '{n} preguntas': '{n} perguntas',
  '{contenido} para los dos': '{contenido} para os dois',
  'Ya jugó estas {n} fotos': 'Já jogou estas {n} fotos',
  'Ya jugó estas {n} preguntas': 'Já jogou estas {n} perguntas',
  'Desafío · {juego}': 'Desafio · {juego}',
  '{ya} · vence en {cuando}': '{ya} · vence em {cuando}',
  'menos de 1 min': 'menos de 1 min',
  '{n} h': '{n} h',
  '{n} min': '{n} min',
  'Jugar el desafío': 'Jogar o desafio'
};
