import { type ExampleWords, names } from './types';

// The space before : ; ! ? is a no-break space (U+00A0), as in the game's own French.

export const french: ExampleWords = {
  code: 'fr_FR',
  northPole: {
    civilization: { words: 'Pôle Nord', gender: 'masculine' },
    longName: { words: 'Pôle Nord', gender: 'masculine' },
    adjective: 'polaire|polaire|polaires|polaires',
    history: 'Histoire',
    article:
      "Le pôle Nord est le point le plus septentrional de la Terre, l'endroit où l'axe de rotation de la planète rencontre sa surface. On n'y trouve pas de terre ferme. Le pôle se situe dans l'océan Arctique, où la banquise dérive au-dessus de plus de quatre kilomètres d'eau, et le soleil ne s'y lève et ne s'y couche qu'une fois par an.[NEWLINE][NEWLINE]Pendant des siècles, des explorateurs tentèrent de l'atteindre en bateau, en traîneau ou en ballon. En 1893, Fridtjof Nansen laissa la glace emprisonner son navire, le Fram, et dériva avec elle. Voyant que la dérive ne le porterait pas jusqu'au pôle, il quitta le navire et poursuivit sur la glace avec un seul compagnon ; en 1895, il s'approcha du pôle plus que quiconque avant lui. Frederick Cook et Robert Peary affirmèrent l'un et l'autre avoir atteint le pôle, en 1908 et en 1909, et leurs récits sont encore contestés aujourd'hui. Les premiers à l'avoir vu sans aucun doute possible furent Roald Amundsen, Umberto Nobile et leur équipage, qui le survolèrent à bord du dirigeable Norge en mai 1926. Aucun d'eux ne signala d'atelier.",
    dawnOfMan:
      "Joyeuses fêtes à vous, Père Noël, gardien de la liste et ami des enfants du monde entier. D'aussi loin que remontent les contes d'hiver, votre peuple n'a jamais laissé s'éteindre ses forges ni se vider ses établis au sommet du monde, là où le soleil se couche en automne pour ne revenir qu'au printemps. Sur la glace à la dérive, il a bâti un atelier ; il a apprivoisé les rennes et leur a appris à voler ; et chaque année, en une seule nuit, il a déposé des cadeaux sur tous les toits de la Terre.[NEWLINE][NEWLINE]Mais le monde s'étend, bon Père Noël, et votre liste s'allonge. De nouvelles nations s'élèvent par-delà les glaces, certaines bienveillantes, d'autres pas du tout. Votre peuple compte sur vous pour atteler les rennes une fois encore et veiller à ce qu'aucune cheminée du monde ne soit oubliée. Récompenserez-vous les bons et serez-vous patient avec les méchants ? Bâtirez-vous, autour d'un atelier qui ne s'éteint jamais, une civilisation capable de résister au passage du temps ?",
    leader: { words: 'Père Noël', gender: 'masculine' },
    leaderTitle: 'Dirigeant du pôle Nord',
    leaderLived: "Vers 270 - aujourd'hui",
    leaderArticle:
      "Dans une grande partie du monde, le Père Noël est l'homme qui apporte des cadeaux aux enfants à Noël. Son histoire est longue. Saint Nicolas était évêque de Myre, dans l'actuelle Turquie, au IVe siècle. Les récits de ses dons secrets et des enfants qu'il avait sauvés firent de lui leur saint patron, et sa fête, en décembre, devint un jour où l'on offre des cadeaux. Les familles néerlandaises la célébraient sous le nom de Sinterklaas, et ce nom, aux États-Unis, se changea en Santa Claus.[NEWLINE][NEWLINE]Le poème \"A Visit from St. Nicholas\" (Une visite de saint Nicolas), publié pour la première fois dans un journal de Troy, dans l'État de New York, le 23 décembre 1823, donna à son traîneau un attelage de huit rennes. Dans les décennies suivantes, le caricaturiste Thomas Nast le dessina pour le Harper's Weekly, et une planche de décembre 1866 donnait son adresse : Santa Claussville, N.P., pour \"North Pole\", le pôle Nord. Il y travaille depuis lors.",
    lines: [
      "Ho, ho, ho ! Entrez, entrez, et secouez la neige de vos bottes. On m'appelle le Père Noël, et vous êtes ici au pôle Nord. Inutile de me dire votre nom. Je l'ai déjà noté.",
      "Ainsi, l'atelier s'éteint. Ce n'était pas la peine d'enfoncer la porte. Elle n'a jamais été fermée à clé.",
      'Ah, vous voilà ! Le cacao est encore chaud.',
      'Bonjour à vous. Prenez garde aux rennes. Ils viennent tout juste de manger.',
      "Encore vous. Sur ma liste, votre page est pleine, et j'ai dû en commencer une deuxième.",
      "Je vois vos soldats à ma frontière. Je vois tout le monde, vous savez. Renvoyez-les chez eux avant qu'il n'y ait des blessés.",
      "Le Nord paraît désert aux étrangers, mais il ne l'est pas. Je vous prierai de bâtir vos villes plus loin des miennes.",
      "Pour une fois, c'est moi qui demande. Pourriez-vous vous séparer de ceci, pour Noël ?",
      "L'atelier n'a pas chômé, et le traîneau ne peut pas tout emporter. Prenez quelque chose de chez nous, et laissez-moi quelque chose de chez vous.",
      "Je franchis déjà la plupart des frontières une fois l'an. Et si nous rendions la chose officielle, pour vous comme pour moi ?",
    ],
    ability: 'Sage ou pas sage',
    abilityHelp:
      "L'[ICON_INFLUENCE] influence auprès des cités-états diminue 25% moins vite et, sous zéro, remonte 50% plus vite. Vos unités entrent librement sur leur territoire. Les ressources de [ICON_RES_COAL] charbon fournissent une quantité double.",
    cities: [
      'Santa Claussville', 'Rovaniemi', 'Korvatunturi', 'Drøbak', 'Guirlandeville', 'Christkindl', 'Boule-de-Gui', 'Seiffen', "Val-Pain-d'Épices", 'Himmelpfort', 'Montgivre', 'Savukoski', 'Baie du Casse-Noisette',
      'Kautokeino', 'Fjord-Noël', 'Veliki Oustioug', 'Congère', 'Dimmuborgir', 'Dragée', 'Uummannaq', 'Colline-aux-Houx', 'Lauscha', 'La Luge', 'Longyearbyen', 'Âtre-aux-Marrons',
    ].map((words) => ({ words, gender: 'masculine', ...(/^[AEIOUÂ]/.test(words) ? { article: 'vowel' } : {}) })),
    spies: names(['Guette-Fenêtre', 'Renifle-Porte', 'Chipe-Bougie', 'Lèche-Cuillère', 'Claque-Porte', 'Chipe-Saucisse', 'Racle-Marmite', 'Lèche-Bol', 'Croc-à-Viande', 'Courtaud'], { gender: 'masculine', article: 'none' }),
    sleigh: { words: 'Traîneau à rennes', gender: 'masculine' },
    sleighHelp:
      "Unité rapide du Moyen Âge, utile pour partir en reconnaissance et harceler l'ennemi. Exclusive au pôle Nord. Survole les montagnes, mais reçoit des dégâts si l'unité termine son tour sur une case de ce type. Survole les cases côtières jusqu'à la découverte de l'optique, puis embarque comme les autres unités terrestres. Elle ignore le coût des terrains, bénéficie d'un champ de vision +1 et ne nécessite pas de [ICON_RES_HORSE] chevaux, contrairement au chevalier qu'elle remplace.",
    sleighStrategy:
      "Le traîneau à rennes est aussi puissant que le chevalier, qu'il remplace, mais les collines, les forêts, la jungle et les marais ne le ralentissent pas. Il survole les montagnes, mais il reçoit des dégâts s'il termine son tour sur l'une d'elles. Tant que vous n'avez pas découvert l'optique, il survole aussi les cases côtières ; ensuite, il embarque comme les autres unités terrestres. Il perd le Vol des rennes lorsqu'il est amélioré : faites-le donc d'abord redescendre sur la terre ferme. Servez-vous-en pour franchir les terrains qui ralentissent les autres unités montées, frapper un archer ou une catapulte sans protection et vous replier au cours du même tour. Comme il ne nécessite pas de chevaux, le pôle Nord peut en former autant que ses moyens le lui permettent, mais il faudra des chevaux pour améliorer chacun d'eux en cavalerie. Comme le chevalier, il est peu efficace contre les villes et vulnérable aux piquiers.",
    sleighArticle:
      "Les Samis du nord de l'Europe, les Nénètses de Sibérie et d'autres peuples du Grand Nord élèvent des rennes depuis de nombreux siècles et les attellent depuis longtemps à des traîneaux. L'animal est fait pour ce travail. Ses larges sabots répartissent son poids sur la neige, il se nourrit du lichen qu'il va chercher dessous et, chose rare chez les cervidés, les femelles portent des bois comme les mâles.[NEWLINE][NEWLINE]Des objets vieux de quelque deux mille ans, qui semblent être des pièces de harnais, ont été découverts dans le nord de la Sibérie. Des éleveurs nénètses y ont reconnu de quoi apprendre aux jeunes rennes à tirer un traîneau. Aujourd'hui encore, des familles nénètses se déplacent avec leurs troupeaux, et certaines parcourent jusqu'à mille kilomètres en une année.",
    flight: { words: 'Vol des rennes', gender: 'masculine' },
    flightHelp: 'Survole les montagnes, mais reçoit des dégâts si l\'unité termine son tour sur une case de ce type. Survole les cases côtières jusqu\'à la découverte de l\'optique, puis embarque comme les autres unités terrestres. Ignore le coût des terrains lors des déplacements. Champ de vision +1.',
    workshop: { words: 'Atelier de jouets', gender: 'masculine', article: 'vowel' },
    workshopHelp:
      '[ICON_PRODUCTION] Production +1 pour chaque case de toundra et de neige exploitée. Permet de déplacer la [ICON_PRODUCTION] production de cette ville vers vos autres villes en utilisant des routes commerciales.',
    workshopStrategy:
      "L'atelier de jouets remplace l'atelier et ne peut être construit que par le pôle Nord. En plus des effets de l'atelier, il fournit 1 [ICON_HAPPINESS_1] bonheur, et chaque case de toundra ou de neige exploitée par la ville produit 1 [ICON_PRODUCTION] production supplémentaire. Construisez-le tôt dans les villes fondées en terres froides, où peu d'autres cases valent la peine d'être exploitées.",
    workshopArticle:
      "Avant l'arrivée des usines, les régions d'Allemagne spécialisées dans le jouet le fabriquaient à la main, à domicile ou dans de petits ateliers. Dans les villages des monts Métallifères, des familles entières sculptaient, tournaient et peignaient des animaux, des poupées et des soldats de bois, surtout durant les longs hivers. Ce travail complétait un maigre revenu, et d'autres se mirent au métier à mesure que les mines déclinaient. Des marchands, dont beaucoup étaient de Nuremberg, écoulaient leur production dans le pays et à l'étranger.[NEWLINE][NEWLINE]On fabrique toujours des jouets dans ces villages. Celui de Seiffen, où des mineurs extrayaient autrefois de l'étain, est aujourd'hui connu pour ses jouets en bois et ses casse-noisettes.",
  },
  candyCanes: {
    name: { words: 'Cannes de Noël', gender: 'feminine', plural: true },
    help: 'Se trouvent sur les cases plates de toundra et de neige sans forêt. Il faut le calendrier et une plantation pour y accéder.',
    article:
      "Les cannes de Noël sont des bâtons de sucre cuit, le plus souvent blancs à rayures rouges et parfumés à la menthe poivrée, recourbés en crochet à une extrémité. Tant que le sucre est chaud, on l'étire jusqu'à ce qu'il blanchisse, on le roule avec une bande colorée, puis on le torsade, et la rayure s'enroule autour du bâton. Le crochet doit être formé avant que le sucre ne refroidisse.[NEWLINE][NEWLINE]Une histoire bien connue veut qu'un maître de chœur de Cologne ait distribué les premières en 1670 pour faire tenir les enfants tranquilles pendant un long office, mais aucun document de l'époque ne la confirme. On dit que des bâtons de sucre étaient accrochés aux sapins de Noël au XIXe siècle et que les rayures rouges se sont répandues vers le début du XXe.",
  },
};
