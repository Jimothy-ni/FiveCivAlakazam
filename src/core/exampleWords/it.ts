import { type ExampleWords, names } from './types';

export const italian: ExampleWords = {
  code: 'it_IT',
  northPole: {
    civilization: { words: 'Polo Nord|del Polo Nord|al Polo Nord|il Polo Nord|dal Polo Nord', gender: 'masculine' },
    longName: { words: 'Polo Nord', gender: 'masculine' },
    adjective: 'polare|polare|polari|polari',
    history: 'Storia',
    article:
      "Il Polo Nord è il punto più settentrionale della Terra, quello in cui l'asse di rotazione del pianeta ne incontra la superficie. Lì non c'è terraferma. Il Polo si trova nel Mar Glaciale Artico, dove i ghiacci alla deriva coprono un mare profondo più di quattro chilometri, e il sole sorge e tramonta una sola volta all'anno.[NEWLINE][NEWLINE]Per secoli gli esploratori cercarono di raggiungerlo in nave, in slitta e in pallone. Nel 1893 Fridtjof Nansen lasciò che la sua nave, la Fram, restasse imprigionata nel ghiaccio e andasse alla deriva con esso. Quando capì che la deriva non l'avrebbe portata fino al Polo, abbandonò la nave, proseguì sul ghiaccio con un solo compagno e nel 1895 arrivò più vicino al Polo di chiunque altro prima di lui. Frederick Cook e Robert Peary dichiararono entrambi di essere giunti al Polo, nel 1908 e nel 1909, ed entrambe le affermazioni sono tuttora contestate. I primi a vederlo senza alcun dubbio furono Roald Amundsen, Umberto Nobile e il loro equipaggio, che lo sorvolarono con il dirigibile Norge nel maggio 1926. Nessuno di loro riferì di aver visto una bottega.",
    dawnOfMan:
      "Buone feste a te, Babbo Natale, custode della lista e amico dei bambini di ogni luogo. Da quando si raccontano storie d'inverno, il tuo popolo non ha mai lasciato spegnere le fucine né riposare i banchi da lavoro in cima al mondo, dove il sole tramonta in autunno e non torna fino a primavera. Sul ghiaccio alla deriva ha eretto una bottega, ha addomesticato le renne e ha insegnato loro a volare, e ogni anno, in una sola notte, ha portato doni su ogni tetto della Terra.[NEWLINE][NEWLINE]Ma il mondo si fa più vasto, buon Babbo Natale, e la tua lista si allunga. Oltre i ghiacci sorgono nuove nazioni, alcune gentili, altre per nulla. Il tuo popolo ora guarda a te, perché tu attacchi ancora una volta le renne alla slitta e faccia sì che nessun camino del mondo venga dimenticato. Ricompenserai i buoni e sarai paziente con i malvagi? Riuscirai a plasmare una civiltà la cui bottega non resti mai al buio e che sia in grado di superare la prova del tempo?",
    leader: { words: 'Babbo Natale', gender: 'masculine' },
    leaderTitle: 'Leader del Polo Nord',
    leaderLived: 'circa 270 d.C. - oggi',
    leaderArticle:
      "In gran parte del mondo Babbo Natale è l'uomo che porta i doni ai bambini a Natale. La sua storia è lunga. San Nicola fu vescovo di Myra, nell'odierna Turchia, nel IV secolo. I racconti dei suoi doni segreti e dei bambini che aveva salvato ne fecero il loro patrono, e la sua festa, a dicembre, divenne un giorno in cui si fanno regali. Le famiglie olandesi lo festeggiavano come Sinterklaas, e negli Stati Uniti quel nome diventò Santa Claus.[NEWLINE][NEWLINE]La poesia \"A Visit from St. Nicholas\" (Una visita di San Nicola), stampata per la prima volta su un giornale di Troy, nello stato di New York, il 23 dicembre 1823, diede alla sua slitta un tiro di otto renne. Nei decenni seguenti il caricaturista Thomas Nast lo disegnò per Harper's Weekly, e una tavola del dicembre 1866 ne riportava l'indirizzo: Santa Claussville, N.P., cioè \"North Pole\", il Polo Nord. Da allora lavora lì.",
    lines: [
      'Oh, oh, oh! Entra, entra, e scrollati la neve dagli stivali. Mi chiamano Babbo Natale, e questo è il Polo Nord. Non serve che tu mi dica il tuo nome. Ce l\'ho già scritto.',
      "E così nella bottega si spengono le luci. Non c'era bisogno di sfondare la porta. Non è mai stata chiusa a chiave.",
      'Ah, eccoti! La cioccolata è ancora calda.',
      'Buongiorno a te. Fai attenzione alle renne. Hanno appena mangiato.',
      'Ancora tu. Sulla mia lista la tua pagina è piena, e ho dovuto cominciarne una seconda.',
      'Vedo i tuoi soldati al mio confine. Io vedo tutti, sai? Rimandali a casa prima che qualcuno si faccia male.',
      'Agli stranieri il Nord sembra deserto, ma non lo è. Ti chiederei di costruire le tue città più lontano dalle mie.',
      'Per una volta sono io a chiedere. Potresti fare a meno di questo, per Natale?',
      'La bottega non si è mai fermata, e sulla slitta non ci sta tutto. Prendi qualcosa di nostro, e lasciami in cambio qualcosa di tuo.',
      "Attraverso già quasi tutti i confini una volta all'anno. Vogliamo renderlo ufficiale, per entrambi?",
    ],
    ability: 'Buoni o cattivi',
    abilityHelp:
      "L'[ICON_INFLUENCE] Influenza sulle città-stato cala il 25% più lentamente e, sotto zero, risale il 50% più velocemente. Le unità possono entrare liberamente nel loro territorio. Le risorse di [ICON_RES_COAL] Carbone ne forniscono una quantità doppia.",
    cities: names(
      [
        'Santa Claussville', 'Rovaniemi', 'Korvatunturi', 'Drøbak', 'Borgo Orpello', 'Christkindl', 'Vischio', 'Seiffen', 'Val Panpepato', 'Himmelpfort', 'Montegelo', 'Savukoski',
        'Baia Schiaccianoci', 'Kautokeino', 'Fiordo di Yule', 'Velikij Ustjug', 'Nevaio', 'Dimmuborgir', 'Confetto', 'Uummannaq', 'Colle Agrifoglio', 'Lauscha', 'Slittino', 'Longyearbyen', 'Borgo Castagna',
      ],
      { gender: 'feminine' },
    ),
    spies: names(['Sbirciafinestre', 'Annusaporte', 'Rubacandele', 'Leccacucchiai', 'Sbattiporte', 'Rubasalsicce', 'Raschiapentole', 'Leccaciotole', 'Agganciacarne', 'Tozzo'], { gender: 'masculine' }),
    sleigh: { words: 'Slitta con renne|una Slitta con renne|dalla tua Slitta con renne|alla tua Slitta con renne|la tua Slitta con renne|da una Slitta con renne', gender: 'feminine' },
    sleighHelp:
      "Veloce unità di epoca medievale, usata per esplorare e compiere incursioni contro il nemico. Solo il Polo Nord può costruirla. Sorvola le montagne, ma subisce danno se termina il movimento su una di esse. Sorvola le caselle di Costa fino alla scoperta dell'Ottica, poi si imbarca come le altre unità terrestri. Ignora i costi del terreno durante il movimento, ha +1 al raggio visivo e, a differenza del Cavaliere, che sostituisce, non richiede [ICON_RES_HORSE] Cavalli.",
    sleighStrategy:
      'La Slitta con renne è forte quanto il Cavaliere, che sostituisce, ma Colline, Foreste, Giungle e Paludi non la rallentano. Sorvola le montagne, ma subisce danno se termina il movimento su una di esse. Finché non scopri l\'Ottica, sorvola anche le caselle di Costa; da quel momento si imbarca come le altre unità terrestri. Quando viene aggiornata perde il Volo delle renne, quindi prima falla scendere a terra. Usala per superare i terreni che rallentano le altre unità a cavallo, colpire un Arciere o una Catapulta senza protezione e ritirarti nello stesso turno. Poiché non richiede Cavalli, il Polo Nord può schierarne quante ne può pagare, ma ognuna richiederà Cavalli per essere aggiornata a Cavalleria. Come il Cavaliere, è debole quando attacca le città e vulnerabile ai Picchieri.',
    sleighArticle:
      "I sami dell'Europa settentrionale, i nenci della Siberia e altri popoli dell'estremo nord allevano renne da molti secoli, e da molto tempo le attaccano alle slitte. Sono animali adatti a questo lavoro. Con gli zoccoli larghi distribuiscono il peso sulla neve, scavano per raggiungere i licheni di cui si nutrono e, cosa insolita tra i cervidi, le femmine hanno i palchi come i maschi.[NEWLINE][NEWLINE]Nella Siberia settentrionale sono stati trovati oggetti di circa duemila anni fa che sembrano essere parti di finimenti. Alcuni pastori nenci vi hanno riconosciuto attrezzi per insegnare alle giovani renne a tirare la slitta. Ancora oggi alcune famiglie di nenci si spostano con le loro mandrie, percorrendo talvolta fino a mille chilometri in un anno.",
    flight: { words: 'Volo delle renne', gender: 'masculine' },
    flightHelp: 'Sorvola le montagne, ma subisce danno se termina il movimento su una di esse. Sorvola le caselle di Costa fino alla scoperta dell\'Ottica, poi si imbarca come le altre unità terrestri. Ignora i costi del terreno durante il movimento. +1 al raggio visivo.',
    workshop: { words: 'Bottega di giocattoli|la Bottega di giocattoli|una Bottega di giocattoli', gender: 'feminine' },
    workshopHelp:
      "+1 [ICON_PRODUCTION] Produzione da ogni casella di Tundra e Neve sfruttata dalla città. Permette di usare le Rotte commerciali per distribuire [ICON_PRODUCTION] Produzione da questa città all'interno della tua civiltà.",
    workshopStrategy:
      'La Bottega di giocattoli sostituisce la Bottega e può essere costruita solo dal Polo Nord. Oltre a ciò che offre la Bottega, fornisce 1 [ICON_HAPPINESS_1] Felicità, e ogni casella di Tundra o Neve sfruttata dalla città produce 1 [ICON_PRODUCTION] Produzione in più. Costruiscila presto nelle città fondate in terre fredde, dove poche altre caselle meritano di essere sfruttate.',
    workshopArticle:
      "Prima delle fabbriche, nelle regioni tedesche specializzate in giocattoli, questi erano fatti a mano, in casa o in piccole botteghe. Nei villaggi dei Monti Metalliferi famiglie intere intagliavano, tornivano e dipingevano animali, bambole e soldatini di legno, soprattutto nei lunghi inverni. Quel lavoro integrava un magro guadagno, e altri si dedicarono al mestiere via via che le miniere declinavano. I mercanti, molti dei quali di Norimberga, vendevano il loro lavoro in patria e all'estero.[NEWLINE][NEWLINE]In quei villaggi si fabbricano giocattoli ancora oggi. Quello di Seiffen, dove un tempo i minatori estraevano lo stagno, è ora noto per i suoi giocattoli di legno e i suoi schiaccianoci.",
  },
  candyCanes: {
    name: { words: 'Bastoncini di zucchero', gender: 'masculine', plural: true },
    help: 'Si trovano su caselle pianeggianti di Tundra e Neve senza Foresta. Richiedono il Calendario e una Piantagione per essere collegati.',
    article:
      "I bastoncini di zucchero sono stecche di zucchero cotto, di solito bianche a strisce rosse e aromatizzate alla menta piperita, piegate a uncino a un'estremità. Finché è caldo, lo zucchero viene tirato fino a diventare bianco, arrotolato con una striscia colorata e attorcigliato, così che la striscia si avvolga intorno al bastoncino. L'uncino va fatto prima che lo zucchero si raffreddi.[NEWLINE][NEWLINE]Secondo una storia molto diffusa, nel 1670 un maestro di coro di Colonia distribuì i primi per tenere tranquilli i bambini durante una lunga funzione, ma nessun documento dell'epoca lo conferma. Si dice che nell'Ottocento si appendessero stecche di zucchero agli alberi di Natale e che le strisce rosse siano diventate comuni verso l'inizio del Novecento.",
  },
};
