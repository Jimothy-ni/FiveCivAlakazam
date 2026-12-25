import { type ExampleWords, names } from './types';

export const german: ExampleWords = {
  code: 'de_DE',
  northPole: {
    // Neuter, as the game's own "Keltenreich": its sentences write "vom", "dem" and "Das" before such a name, and have no form
    // for a masculine country ("Das Nordpol hat ... gestohlen!"). The capital stays Nordpol.
    civilization: { words: 'Nordpolreich', gender: 'neuter', article: 'vowel' },
    longName: { words: 'Nordpolreich', gender: 'neuter', article: 'vowel' },
    adjective: 'nordpolar|nordpolaren|nordpolare|nordpolarer|nordpolares',
    history: 'Geschichte',
    article:
      'Der Nordpol ist der nördlichste Punkt der Erde, die Stelle, an der die Drehachse des Planeten auf seine Oberfläche trifft. Land gibt es dort nicht. Der Pol liegt im Arktischen Ozean, wo Treibeis über mehr als vier Kilometer tiefem Wasser liegt, und die Sonne geht dort nur einmal im Jahr auf und einmal unter.[NEWLINE][NEWLINE]Jahrhundertelang versuchten Entdecker, ihn mit Schiffen, Schlitten und Ballons zu erreichen. Im Jahr 1893 ließ Fridtjof Nansen sein Schiff Fram im Eis festfrieren und mit ihm treiben. Als er sah, dass die Drift das Schiff nicht bis zum Pol tragen würde, verließ er es, zog mit nur einem Gefährten über das Eis weiter und kam dem Pol 1895 näher als jeder vor ihm. Frederick Cook und Robert Peary behaupteten beide, am Pol gestanden zu haben, 1908 und 1909, und beide Behauptungen sind bis heute umstritten. Die Ersten, die ihn zweifelsfrei sahen, waren Roald Amundsen, Umberto Nobile und ihre Mannschaft, die ihn im Mai 1926 mit dem Luftschiff Norge überflogen. Von einer Werkstatt hat keiner von ihnen berichtet.',
    dawnOfMan:
      'Frohe Festtage Euch, Weihnachtsmann, Hüter der Liste und Freund aller Kinder. Solange man sich vom Winter erzählt, ruhen die Schmieden und Werkbänke Eures Volkes nicht, hoch oben am Scheitel der Welt, wo die Sonne im Herbst untergeht und erst im Frühling wiederkehrt. Auf treibendem Eis errichtete es eine Werkstatt, zähmte die Rentiere und lehrte sie das Fliegen, und Jahr für Jahr trägt es in einer einzigen Nacht Geschenke auf jedes Dach der Erde.[NEWLINE][NEWLINE]Doch die Welt wird größer, guter Weihnachtsmann, und Eure Liste wird länger. Jenseits des Eises erheben sich neue Nationen, manche gütig, manche ganz und gar nicht. Euer Volk blickt nun auf Euch, damit Ihr die Rentiere noch einmal anspannt und keinen Schornstein der Welt vergesst. Werdet Ihr die Guten belohnen und mit den Bösen Geduld haben? Könnt Ihr eine Zivilisation errichten, in deren Werkstatt das Licht nie erlischt, eine Zivilisation, die die Zeit überdauern wird?',
    leader: { words: 'Weihnachtsmann', gender: 'masculine' },
    leaderTitle: 'Anführer des Nordpols',
    leaderLived: 'ca. 270 n. Chr. - heute',
    leaderArticle:
      'Der Weihnachtsmann ist in weiten Teilen der Welt als der Mann bekannt, der den Kindern zu Weihnachten Geschenke bringt. Seine Geschichte ist lang. Der heilige Nikolaus war im vierten Jahrhundert Bischof von Myra in der heutigen Türkei. Die Erzählungen von seinen heimlichen Gaben und von den Kindern, die er rettete, machten ihn zu ihrem Schutzpatron, und sein Fest im Dezember wurde zu einem Tag des Schenkens. Niederländische Familien feierten ihn als Sinterklaas, und in den Vereinigten Staaten wurde aus diesem Namen Santa Claus.[NEWLINE][NEWLINE]Das Gedicht "A Visit from St. Nicholas" (Ein Besuch vom heiligen Nikolaus), zuerst gedruckt am 23. Dezember 1823 in einer Zeitung in Troy im Staat New York, gab seinem Schlitten ein Gespann aus acht Rentieren. In den folgenden Jahrzehnten zeichnete ihn der Karikaturist Thomas Nast für Harper\'s Weekly, und ein Bild vom Dezember 1866 nannte seine Adresse: Santa Claussville, N.P., kurz für "North Pole", den Nordpol. Seither arbeitet er dort.',
    lines: [
      'Ho, ho, ho! Herein, herein, und klopft Euch den Schnee von den Stiefeln. Man nennt mich den Weihnachtsmann, und dies ist der Nordpol. Euren Namen braucht Ihr mir nicht zu nennen. Ich habe ihn aufgeschrieben.',
      'So erlischt das Licht in der Werkstatt. Ihr hättet die Tür nicht aufbrechen müssen. Sie war nie verschlossen.',
      'Ah, da seid Ihr ja! Der Kakao ist noch heiß.',
      'Guten Tag. Gebt auf die Rentiere acht. Sie wurden eben erst gefüttert.',
      'Ihr schon wieder. Eure Seite auf meiner Liste ist voll, ich musste eine zweite anfangen.',
      'Ich sehe Eure Soldaten an meiner Grenze. Ich sehe jeden, müsst Ihr wissen. Schickt sie nach Hause, bevor jemand zu Schaden kommt.',
      'Der Norden wirkt auf Fremde leer, doch er ist es nicht. Ich möchte Euch bitten, Eure Städte weiter von den meinen entfernt zu bauen.',
      'Ausnahmsweise bin ich es, der bittet. Könntet Ihr dies entbehren, Weihnachten zuliebe?',
      'Die Werkstatt war fleißig, und auf den Schlitten passt nicht alles. Nehmt etwas von uns und überlasst mir dafür etwas von dem Euren.',
      'Die meisten Grenzen überquere ich ohnehin einmal im Jahr. Wollen wir es amtlich machen, für uns beide?',
    ],
    ability: 'Artig oder unartig',
    abilityHelp:
      '[ICON_INFLUENCE] Einfluss auf Stadtstaaten sinkt 25% langsamer und erholt sich unter null 50% schneller. Einheiten dürfen deren Gebiet frei betreten. [ICON_RES_COAL] Kohle-Vorkommen liefern den doppelten Ertrag.',
    cities: names([
      'Santa Claussville', 'Rovaniemi', 'Korvatunturi', 'Drøbak', 'Lamettahausen', 'Christkindl', 'Mistelzweig', 'Seiffen', 'Lebkuchental', 'Himmelpfort', 'Frostberg', 'Savukoski',
      'Nussknackerbucht', 'Kautokeino', 'Julfjord', 'Weliki Ustjug', 'Schneewehe', 'Dimmuborgir', 'Naschwerk', 'Uummannaq', 'Stechpalmenberg', 'Lauscha', 'Rodelhang', 'Longyearbyen', 'Maronenherd',
    ]),
    spies: names(['Fenstergucker', 'Türschnüffler', 'Kerzendieb', 'Löffellecker', 'Türknaller', 'Wurststibitzer', 'Topfschaber', 'Napflecker', 'Fleischhaken', 'Knirps']),
    sleigh: { words: 'Rentierschlitten', gender: 'masculine' },
    sleighHelp:
      'Schnelle Einheit des Mittelalters zum Auskundschaften und für Überfälle auf den Feind. Nur der Nordpol kann sie bauen. Fliegt über Berge, erleidet jedoch Schaden, wenn die Einheit die Runde auf einem Berg beendet. Fliegt bis zur Erforschung der Optik auch über Küsten-Geländefelder und muss danach wie andere Landeinheiten wassern. Diese Einheit ignoriert die Geländekosten bei der Fortbewegung, hat +1 Sichtweite und benötigt keine [ICON_RES_HORSE] Pferde, im Gegensatz zum Ritter, den sie ersetzt.',
    sleighStrategy:
      'Der Rentierschlitten ist so stark wie der Ritter, den er ersetzt, aber Hügel, Wald, Dschungel und Sumpf bremsen ihn nicht. Er fliegt über Berge, erleidet jedoch Schaden, wenn er die Runde auf einem Berg beendet. Solange Ihr die Optik nicht erforscht habt, fliegt er auch über Küsten-Geländefelder; danach muss er wie andere Landeinheiten wassern. Bei der Modernisierung verliert er den Rentierflug; bringt ihn also vorher auf begehbares Land hinunter. Durchquert mit ihm Gelände, das andere berittene Einheiten aufhält, greift einen ungeschützten Bogenschützen oder ein Katapult an und zieht Euch in derselben Runde wieder zurück. Da er keine Pferde benötigt, kann der Nordpol so viele Rentierschlitten aufstellen, wie er bezahlen kann, doch jeder braucht Pferde, wenn er zur Kavallerie modernisiert werden soll. Wie der Ritter ist er beim Angriff auf Städte schwach und anfällig gegenüber Pikenieren.',
    sleighArticle:
      'Die Sámi in Nordeuropa, die Nenzen in Sibirien und andere Völker des hohen Nordens halten seit vielen Jahrhunderten Rentiere und spannen sie seit Langem vor Schlitten. Die Tiere sind für diese Arbeit gut geeignet. Ihre breiten Hufe verteilen ihr Gewicht auf dem Schnee, sie fressen Flechten, die sie darunter hervorscharren, und anders als bei den meisten Hirschen tragen auch die Weibchen ein Geweih.[NEWLINE][NEWLINE]Im Norden Sibiriens wurden Gegenstände gefunden, die rund zweitausend Jahre alt sind und anscheinend zu Zuggeschirren gehörten. Nenzische Hirten erkannten darin Hilfsmittel, mit denen man jungen Rentieren beibringt, einen Schlitten zu ziehen. Nenzische Familien wandern noch heute mit ihren Herden, manche von ihnen bis zu tausend Kilometer im Jahr.',
    flight: { words: 'Rentierflug', gender: 'masculine' },
    flightHelp: 'Fliegt über Berge, erleidet jedoch Schaden, wenn die Einheit die Runde auf einem Berg beendet. Fliegt bis zur Erforschung der Optik auch über Küsten-Geländefelder und muss danach wie andere Landeinheiten wassern. Ignoriert die Geländekosten bei der Fortbewegung. +1 Sichtweite.',
    workshop: { words: 'Spielzeugwerkstatt', gender: 'feminine' },
    workshopHelp:
      '+1 [ICON_PRODUCTION] Produktion von jedem bearbeiteten Tundra- und Schnee-Geländefeld. Ermöglicht den Transport von [ICON_PRODUCTION] Produktion aus dieser Stadt über Handelswege innerhalb Eurer Zivilisation.',
    workshopStrategy:
      'Die Spielzeugwerkstatt kann nur vom Nordpol gebaut werden und ersetzt die Werkstatt. Zusätzlich zu den Vorteilen der Werkstatt bringt sie 1 [ICON_HAPPINESS_1] Zufriedenheit, und jedes Tundra- oder Schnee-Geländefeld, das die Stadt bearbeitet, liefert 1 [ICON_PRODUCTION] Produktion mehr. Baut sie früh in Städten, die in kaltem Land gegründet wurden, wo sich kaum andere Geländefelder lohnen.',
    workshopArticle:
      'Bevor es Fabriken gab, entstand das Spielzeug der deutschen Spielzeugregionen in Handarbeit, zu Hause oder in kleinen Werkstätten. In den Dörfern des Erzgebirges schnitzten, drechselten und bemalten ganze Familien hölzerne Tiere, Puppen und Soldaten, vor allem in den langen Wintern. Das besserte ihr karges Einkommen auf, und mit dem Niedergang des Bergbaus wandten sich immer mehr Menschen diesem Gewerbe zu. Händler, viele von ihnen aus Nürnberg, verkauften ihre Arbeiten im In- und Ausland.[NEWLINE][NEWLINE]In den Dörfern des Erzgebirges wird noch immer Spielzeug hergestellt. Seiffen, wo einst Bergleute nach Zinn gruben, ist heute für sein Holzspielzeug und seine Nussknacker bekannt.',
  },
  candyCanes: {
    name: { words: 'Zuckerstangen', gender: 'feminine', plural: true },
    help: 'Kommen auf flachen Tundra- und Schnee-Geländefeldern ohne Wald vor. Für den Zugang werden der Kalender und eine Plantage benötigt.',
    article:
      'Zuckerstangen sind Stangen aus gekochtem Zucker, meist weiß mit roten Streifen und mit Pfefferminzgeschmack, die an einem Ende zu einem Haken gebogen sind. Solange der Zucker warm ist, wird er gezogen, bis er weiß wird, mit einem farbigen Strang zusammengerollt und verdreht, sodass sich der Streifen um die Stange windet. Der Haken muss gebogen werden, bevor der Zucker abkühlt.[NEWLINE][NEWLINE]Einer beliebten Geschichte zufolge verteilte ein Kölner Chorleiter im Jahr 1670 die ersten, damit die Kinder während eines langen Gottesdienstes still blieben, doch kein Zeugnis aus jener Zeit bestätigt das. Im neunzehnten Jahrhundert sollen Stangen aus Zucker an Weihnachtsbäumen gehangen haben und die roten Streifen etwa zu Beginn des zwanzigsten üblich geworden sein.',
  },
};
