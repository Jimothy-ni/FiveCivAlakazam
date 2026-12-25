import { type ExampleWords, names } from './types';

export const spanish: ExampleWords = {
  code: 'es_ES',
  northPole: {
    civilization: { words: 'Polo Norte', gender: 'masculine' },
    longName: { words: 'Polo Norte', gender: 'masculine' },
    adjective: 'polar|polar|polares|polares',
    history: 'Historia',
    article:
      'El Polo Norte es el punto más septentrional de la Tierra, el lugar donde el eje de rotación del planeta corta su superficie. Allí no hay tierra firme. El Polo está en el océano Ártico, donde el hielo a la deriva cubre un mar de más de cuatro kilómetros de profundidad, y el sol sale y se pone una sola vez al año.[NEWLINE][NEWLINE]Durante siglos, los exploradores intentaron alcanzarlo en barco, en trineo y en globo. En 1893, Fridtjof Nansen dejó que su barco, el Fram, quedara atrapado en el hielo y derivara con él. Al ver que la deriva no lo llevaría hasta el Polo, abandonó el barco, siguió por el hielo con un solo compañero y en 1895 se acercó al Polo más que nadie hasta entonces. Frederick Cook y Robert Peary afirmaron haber pisado el Polo, en 1908 y en 1909, y ambas afirmaciones siguen en disputa. Los primeros en verlo sin lugar a dudas fueron Roald Amundsen, Umberto Nobile y su tripulación, que lo sobrevolaron en el dirigible Norge en mayo de 1926. Ninguno de ellos mencionó ningún taller.',
    dawnOfMan:
      'Felices fiestas, Papá Noel, guardián de la lista y amigo de los niños del mundo entero. Desde que se cuentan historias de invierno, vuestro pueblo ha mantenido encendidas sus forjas y ocupados sus bancos de trabajo en la cima del mundo, donde el sol se pone en otoño y no regresa hasta la primavera. Sobre el hielo a la deriva levantó un taller, domó a los renos y les enseñó a volar, y cada año, en una sola noche, ha llevado regalos a todos los tejados de la Tierra.[NEWLINE][NEWLINE]Pero el mundo se ensancha, buen Papá Noel, y vuestra lista se alarga. Más allá del hielo surgen nuevas naciones, unas bondadosas y otras todo lo contrario. Vuestro pueblo confía en que enganchéis los renos una vez más y veléis por que no quede olvidada ninguna chimenea del mundo. ¿Recompensaréis a los buenos y tendréis paciencia con los malvados? ¿Levantaréis una civilización cuyo taller nunca quede a oscuras y que resista el paso del tiempo?',
    leader: { words: 'Papá Noel', gender: 'masculine', article: 'none' },
    leaderTitle: 'Líder del Polo Norte',
    leaderLived: 'C. 270 d. C. - actualidad',
    leaderArticle:
      'En buena parte del mundo, Papá Noel es el hombre que trae regalos a los niños en Navidad. Su historia es larga. San Nicolás fue obispo de Myra, en la actual Turquía, en el siglo IV. Los relatos de sus regalos secretos y de los niños a los que salvó lo convirtieron en su patrón, y su fiesta, en diciembre, pasó a ser un día de regalos. Las familias holandesas la celebraban con el nombre de Sinterklaas, que en Estados Unidos se convirtió en Santa Claus.[NEWLINE][NEWLINE]El poema "A Visit from St. Nicholas" (Una visita de San Nicolás), publicado por primera vez en un periódico de Troy, en el estado de Nueva York, el 23 de diciembre de 1823, dio a su trineo un tiro de ocho renos. En las décadas siguientes, el caricaturista Thomas Nast lo dibujó para Harper\'s Weekly, y una lámina de diciembre de 1866 daba su dirección: Santa Claussville, N.P., es decir, "North Pole", el Polo Norte. Desde entonces trabaja allí.',
    lines: [
      '¡Jo, jo, jo! Pasad, pasad, y sacudíos la nieve de las botas. Me llaman Papá Noel, y esto es el Polo Norte. No hace falta que me digáis vuestro nombre. Lo tengo apuntado.',
      'Así que el taller se queda a oscuras. No hacía falta echar la puerta abajo. Nunca estuvo cerrada con llave.',
      '¡Ah, ya estáis aquí! El chocolate aún está caliente.',
      'Buenos días. Cuidado con los renos. Acaban de comer.',
      'Otra vez vos. Vuestra página de mi lista está llena y he tenido que empezar otra.',
      'Veo a vuestros soldados en mi frontera. Yo veo a todo el mundo, ¿sabéis? Mandadlos a casa antes de que alguien salga herido.',
      'El Norte parece vacío a los forasteros, pero no lo está. Os pediría que levantarais vuestras ciudades más lejos de las mías.',
      'Por una vez soy yo quien pide. ¿Podríais prescindir de esto, por Navidad?',
      'El taller no ha parado, y en el trineo no cabe todo. Llevaos algo nuestro y dejadme a cambio algo vuestro.',
      'Ya cruzo casi todas las fronteras una vez al año. ¿Lo hacemos oficial, por ambas partes?',
    ],
    ability: 'Buenos o traviesos',
    abilityHelp:
      'La Influencia [ICON_INFLUENCE] con las ciudades-estado baja un 25% más lento y, por debajo de cero, sube un 50% más rápido. Las unidades entran libremente en su territorio. Los recursos de Carbón [ICON_RES_COAL] producen el doble.',
    cities: names(
      [
        'Santa Claussville', 'Rovaniemi', 'Korvatunturi', 'Drøbak', 'Villa Espumillón', 'Christkindl', 'Muérdago', 'Seiffen', 'Valle Jengibre', 'Himmelpfort', 'Monte Escarcha', 'Savukoski',
        'Bahía Cascanueces', 'Kautokeino', 'Fiordo Yule', 'Veliki Ústiug', 'Ventisquero', 'Dimmuborgir', 'Villaconfite', 'Uummannaq', 'Loma del Acebo', 'Lauscha', 'Tobogán', 'Longyearbyen', 'Hogar del Castaño',
      ],
      { gender: 'feminine' },
    ),
    spies: names(['Fisgaventanas', 'Huelepuertas', 'Robavelas', 'Lamecucharas', 'Portazos', 'Robasalchichas', 'Rascaollas', 'Lamecuencos', 'Enganchacarne', 'Retaco'], { gender: 'masculine', article: 'none' }),
    sleigh: { words: 'Trineo de renos', gender: 'masculine' },
    sleighHelp:
      'Unidad rápida de la Edad Media, útil para explorar y hostigar al enemigo. Solo puede construirla el Polo Norte. Sobrevuela Montañas, pero recibe daño si termina el turno en una. Sobrevuela casillas de Costa hasta que se investiga la Óptica; después se embarca como las demás unidades terrestres. Ignora los costes por terreno al moverse, tiene +1 al Alcance de la visibilidad y no necesita Caballos [ICON_RES_HORSE], a diferencia del Caballero, al que sustituye.',
    sleighStrategy:
      'El Trineo de renos es tan fuerte como el Caballero, al que sustituye, pero las Colinas, los Bosques, la Selva y las Ciénagas no lo frenan. Sobrevuela Montañas, pero recibe daño si termina el turno en una. Mientras no investigues la Óptica, también sobrevuela casillas de Costa; a partir de entonces se embarca como las demás unidades terrestres. Pierde el Vuelo de los renos cuando se moderniza, así que hazlo bajar antes a tierra firme. Úsalo para atravesar terrenos que frenan a otras unidades montadas, golpear a un Arquero o a una Catapulta sin protección y retirarte en el mismo turno. Como no necesita Caballos, el Polo Norte puede tener tantos como pueda pagar, pero cada uno necesitará Caballos para modernizarse a Caballería. Igual que el Caballero, es débil al atacar ciudades y vulnerable a los Piqueros.',
    sleighArticle:
      'Los samis del norte de Europa, los nenets de Siberia y otros pueblos del extremo norte crían renos desde hace muchos siglos y llevan mucho tiempo enganchándolos a trineos. Son animales muy aptos para ese trabajo. Con sus anchas pezuñas reparten el peso sobre la nieve, se alimentan del liquen que desentierran debajo de ella y, algo poco común entre los cérvidos, las hembras tienen cornamenta igual que los machos.[NEWLINE][NEWLINE]En el norte de Siberia se han hallado objetos de unos dos mil años de antigüedad que parecen ser piezas de arneses. Unos pastores nenets reconocieron en ellos aparejos para enseñar a los renos jóvenes a tirar de un trineo. Todavía hoy hay familias nenets que viajan con sus rebaños, algunas hasta mil kilómetros en un año.',
    flight: { words: 'Vuelo de los renos', gender: 'masculine' },
    flightHelp: 'Sobrevuela Montañas, pero recibe daño si termina el turno en una. Sobrevuela casillas de Costa hasta que se investiga la Óptica; después se embarca como las demás unidades terrestres. Ignora los costes por terreno al moverse. +1 al Alcance de la visibilidad.',
    workshop: { words: 'Taller de juguetes', gender: 'masculine' },
    workshopHelp:
      '+1 a la Producción [ICON_PRODUCTION] por cada casilla de Tundra y Nieve explotada. Permite mover Producción [ICON_PRODUCTION] de esta ciudad por las rutas comerciales que haya dentro de tu civilización.',
    workshopStrategy:
      'El Taller de juguetes solo lo puede construir el Polo Norte y sustituye al Taller. Además de lo que ofrece el Taller, proporciona 1 de Felicidad [ICON_HAPPINESS_1], y cada casilla de Tundra o Nieve que explote la ciudad produce 1 más de Producción [ICON_PRODUCTION]. Constrúyelo pronto en las ciudades fundadas en tierras frías, donde pocas casillas más merecen la pena.',
    workshopArticle:
      'Antes de que hubiera fábricas, los juguetes de las regiones jugueteras de Alemania se hacían a mano, en casa o en pequeños talleres. En los pueblos de los Montes Metálicos, familias enteras tallaban, torneaban y pintaban animales, muñecas y soldados de madera, sobre todo en los largos inviernos. Así completaban unos ingresos escasos, y más gente se dedicó al oficio a medida que decaían las minas. Los comerciantes, muchos de ellos de Núremberg, vendían su trabajo dentro y fuera del país.[NEWLINE][NEWLINE]En esos pueblos se siguen haciendo juguetes. El de Seiffen, donde en otro tiempo los mineros extraían estaño, es conocido hoy por sus juguetes de madera y sus cascanueces.',
  },
  candyCanes: {
    name: { words: 'Bastones de caramelo', gender: 'masculine', plural: true },
    help: 'Se encuentran en casillas llanas de Tundra y Nieve sin Bosque. Requieren Calendario y una Plantación para conectarse.',
    article:
      'Los bastones de caramelo son barras de azúcar cocido, normalmente blancas con rayas rojas y sabor a menta, curvadas en un extremo en forma de gancho. Mientras el azúcar sigue caliente, se estira hasta que se vuelve blanco, se enrolla con una tira de color y se retuerce, de modo que la raya da vueltas alrededor de la barra. El gancho debe formarse antes de que el caramelo se enfríe.[NEWLINE][NEWLINE]Según una historia muy popular, un maestro de coro de Colonia repartió los primeros en 1670 para que los niños estuvieran callados durante un largo oficio religioso, pero ningún documento de la época lo confirma. Se dice que en el siglo XIX se colgaban barras de azúcar en los árboles de Navidad y que las rayas rojas se hicieron habituales hacia comienzos del XX.',
  },
};
