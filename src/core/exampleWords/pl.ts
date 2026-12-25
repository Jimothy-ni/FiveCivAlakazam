import { type ExampleWords, type NameWords, names } from './types';

const city = (words: string, gender: NameWords['gender'], plural?: true): NameWords => ({ words, gender: gender!, ...(plural ? { plural } : {}) });

export const polish: ExampleWords = {
  code: 'pl_PL',
  northPole: {
    civilization: { words: 'Biegun Północny|Bieguna Północnego|Biegunowi Północnemu|Biegun Północny|Biegunem Północnym|Biegunie Północnym', gender: 'masculine' },
    longName: { words: 'Biegun Północny|Bieguna Północnego|Biegunowi Północnemu|Biegun Północny|Biegunem Północnym|Biegunie Północnym', gender: 'masculine' },
    // In -ski, as every civilization's adjective in the game: its sentences put -ego, -ej, -e or -ch after these forms,
    // which "polarny" cannot take ("polarnyej"). No word in -ski or -cki means "North Polar", so it is Mikołaj's own:
    // "mikołajski", of Santa Claus.
    adjective: 'Mikołajski|Mikołajska|Mikołajscy|Mikołajskie|mikołajski|mikołajska|mikołajscy|mikołajskie',
    history: 'Historia',
    article:
      'Biegun północny to najdalej na północ wysunięty punkt Ziemi, miejsce, w którym oś obrotu planety przecina jej powierzchnię. Nie ma tam lądu. Biegun leży na Oceanie Arktycznym, gdzie dryfujący lód pokrywa wodę o głębokości ponad czterech kilometrów, a słońce wschodzi i zachodzi tylko raz w roku.[NEWLINE][NEWLINE]Przez stulecia odkrywcy próbowali dotrzeć do niego statkami, saniami i balonami. W 1893 roku Fridtjof Nansen pozwolił, by jego statek „Fram” wmarzł w lód i dryfował razem z nim. Gdy zrozumiał, że dryf nie zaniesie go na biegun, opuścił statek, ruszył dalej po lodzie z jednym towarzyszem i w 1895 roku znalazł się bliżej bieguna niż ktokolwiek przed nim. Frederick Cook i Robert Peary twierdzili, że stanęli na biegunie, pierwszy w 1908, a drugi w 1909 roku, ale oba te twierdzenia do dziś budzą spory. Pierwszymi, którzy bez wątpienia go zobaczyli, byli Roald Amundsen, Umberto Nobile i ich załoga, gdy przelecieli nad nim sterowcem „Norge” w maju 1926 roku. Nikt z nich nie wspominał o warsztacie.',
    dawnOfMan:
      'Wesołych Świąt, Święty Mikołaju, strażniku listy i przyjacielu dzieci na całym świecie. Odkąd ludzie snują opowieści o zimie, twój lud nie wygasza palenisk w kuźniach i nie odkłada narzędzi, na samym szczycie świata, gdzie słońce zachodzi jesienią i nie wraca aż do wiosny. Na dryfującym lodzie wzniósł warsztat, oswoił renifery i nauczył je latać, a co roku w ciągu jednej nocy roznosi prezenty po wszystkich dachach Ziemi.[NEWLINE][NEWLINE]Lecz świat staje się coraz większy, dobry Mikołaju, a twoja lista coraz dłuższa. Za lodami powstają nowe narody, jedne życzliwe, inne zupełnie nie. Twój lud liczy na to, że raz jeszcze zaprzęgniesz renifery i nie pominiesz żadnego komina na świecie. Czy nagrodzisz dobrych i okażesz cierpliwość złym? Czy zbudujesz cywilizację, w której światła warsztatu nigdy nie zgasną i która przetrwa próbę czasu?',
    leader: { words: 'Święty Mikołaj|Świętego Mikołaja|Świętemu Mikołajowi|Świętego Mikołaja|Świętym Mikołajem|Świętym Mikołaju', gender: 'masculine' },
    leaderTitle: 'Władca Bieguna Północnego',
    leaderLived: 'ok. 270 n.e. – dziś',
    leaderArticle:
      'W wielu częściach świata Święty Mikołaj jest znany jako ten, który przynosi dzieciom prezenty na Boże Narodzenie. Ma za sobą długą historię. Święty Mikołaj z Miry był w czwartym wieku biskupem tego miasta, leżącego w dzisiejszej Turcji. Opowieści o jego potajemnych darach i o dzieciach, które ocalił, uczyniły go ich patronem, a jego święto w grudniu stało się dniem obdarowywania. Holenderskie rodziny obchodziły je jako dzień Sinterklaasa, a w Stanach Zjednoczonych z tego imienia powstał Santa Claus.[NEWLINE][NEWLINE]Wiersz „A Visit from St. Nicholas” (Wizyta świętego Mikołaja), wydrukowany po raz pierwszy w gazecie w Troy w stanie Nowy Jork 23 grudnia 1823 roku, dał jego saniom zaprzęg ośmiu reniferów. W następnych dziesięcioleciach rysownik Thomas Nast przedstawiał go w „Harper\'s Weekly”, a rysunek z grudnia 1866 roku podawał jego adres: Santa Claussville, N.P., czyli „North Pole”, biegun północny. Od tamtej pory pracuje właśnie tam.',
    lines: [
      'Ho, ho, ho! Wejdź, wejdź, i otrzep buty ze śniegu. Nazywają mnie Świętym Mikołajem, a to jest Biegun Północny. Nie musisz mi mówić, jak się nazywasz. Mam to zapisane.',
      'A więc w warsztacie gasną światła. Nie trzeba było wyważać drzwi. Nigdy nie były zamknięte.',
      'Ach, jesteś! Kakao jest jeszcze gorące.',
      'Dzień dobry. Uważaj na renifery. Dopiero co dostały jeść.',
      'Znowu ty. Twoja strona na mojej liście jest pełna i musiałem zacząć drugą.',
      'Widzę twoich żołnierzy przy mojej granicy. Wiesz, ja widzę wszystkich. Odeślij ich do domu, zanim komuś stanie się krzywda.',
      'Obcym Północ wydaje się pusta, ale taka nie jest. Proszę, zakładaj swoje miasta dalej od moich.',
      'Tym razem to ja proszę. Czy możesz mi to odstąpić z okazji Bożego Narodzenia?',
      'Warsztat pracował bez wytchnienia, a wszystko na sanie się nie zmieści. Weź coś od nas, a w zamian daj mi coś swojego.',
      'I tak raz w roku przekraczam większość granic. Może ustalimy to oficjalnie, w obie strony?',
    ],
    ability: 'Grzeczni i niegrzeczni',
    abilityHelp:
      '[ICON_INFLUENCE] Wpływy w państwach-miastach maleją o 25% wolniej, a poniżej zera rosną o 50% szybciej. Jednostki mogą swobodnie wkraczać na ich terytorium. [ICON_RES_COAL] Zasoby węgla zostają podwojone.',
    cities: [
      city('Santa Claussville', 'neuter'),
      city('Rovaniemi', 'neuter'),
      city('Korvatunturi', 'neuter'),
      city('Drøbak', 'neuter'),
      city('Łańcuchowo|Łańcuchowa|Łańcuchowu|Łańcuchowo|Łańcuchowem|Łańcuchowie', 'neuter'),
      city('Christkindl', 'neuter'),
      city('Jemiołowo|Jemiołowa|Jemiołowu|Jemiołowo|Jemiołowem|Jemiołowie', 'neuter'),
      city('Seiffen', 'neuter'),
      city('Piernikowa Dolina|Piernikowej Doliny|Piernikowej Dolinie|Piernikową Dolinę|Piernikową Doliną|Piernikowej Dolinie', 'feminine'),
      city('Himmelpfort', 'neuter'),
      city('Mroźna Góra|Mroźnej Góry|Mroźnej Górze|Mroźną Górę|Mroźną Górą|Mroźnej Górze', 'feminine'),
      city('Savukoski', 'neuter'),
      city('Zatoka Łupiorzecha|Zatoki Łupiorzecha|Zatoce Łupiorzecha|Zatokę Łupiorzecha|Zatoką Łupiorzecha|Zatoce Łupiorzecha', 'feminine'),
      city('Kautokeino', 'neuter'),
      city('Fiord Godów|Fiordu Godów|Fiordowi Godów|Fiord Godów|Fiordem Godów|Fiordzie Godów', 'masculine'),
      city('Wielki Ustiug|Wielkiego Ustiugu|Wielkiemu Ustiugowi|Wielki Ustiug|Wielkim Ustiugiem|Wielkim Ustiugu', 'masculine'),
      city('Zaspa|Zaspy|Zaspie|Zaspę|Zaspą|Zaspie', 'feminine'),
      city('Dimmuborgir', 'neuter'),
      city('Cukierkowo|Cukierkowa|Cukierkowu|Cukierkowo|Cukierkowem|Cukierkowie', 'neuter'),
      city('Uummannaq', 'neuter'),
      city('Ostrokrzewowo|Ostrokrzewowa|Ostrokrzewowu|Ostrokrzewowo|Ostrokrzewowem|Ostrokrzewowie', 'neuter'),
      city('Lauscha', 'feminine'),
      city('Saneczkowo|Saneczkowa|Saneczkowu|Saneczkowo|Saneczkowem|Saneczkowie', 'neuter'),
      city('Longyearbyen', 'neuter'),
      city('Kasztanowo|Kasztanowa|Kasztanowu|Kasztanowo|Kasztanowem|Kasztanowie', 'neuter'),
    ],
    spies: names(['Oknogap', 'Drzwiowąch', 'Świecokrad', 'Łyżkoliz', 'Trzaskacz', 'Kiełbasokrad', 'Garnkoskrob', 'Miskoliz', 'Mięsny Hak', 'Knypek'], { gender: 'masculine' }),
    sleigh: { words: 'Sanie reniferowe|Sań reniferowych|Saniom reniferowym|Sanie reniferowe|Saniami reniferowymi|Saniach reniferowych', gender: 'neuter', plural: true },
    sleighHelp:
      'Szybka jednostka z epoki średniowiecza, przydatna do zwiadu i nękania wroga. Może ją budować tylko Biegun Północny. Przelatuje nad górami, ale odnosi obrażenia, jeśli zakończy turę na terenie górskim. Do czasu wynalezienia optyki przelatuje także nad polami wybrzeża, a potem musi się zaokrętować jak inne jednostki lądowe. Podczas ruchu ignoruje koszt terenu, ma +1 do zasięgu widzenia i nie wymaga [ICON_RES_HORSE] koni, w przeciwieństwie do rycerzy, których zastępuje.',
    sleighStrategy:
      'Sanie reniferowe są równie silne jak rycerze, których zastępują, ale wzgórza, lasy, dżungla i mokradła ich nie spowalniają. Przelatują nad górami, ale odnoszą obrażenia, jeśli zakończą turę na terenie górskim. Dopóki nie wynajdziesz optyki, przelatują także nad polami wybrzeża, a potem muszą się zaokrętować jak inne jednostki lądowe. Po ulepszeniu tracą Lot reniferów, więc najpierw sprowadź je z gór i znad wody na ląd. Przejeżdżaj nimi przez teren, który spowalnia inne jednostki konne, uderzaj w odsłoniętych łuczników lub katapulty i wycofuj się w tej samej turze. Ponieważ nie wymagają koni, Biegun Północny może wystawić ich tyle, na ile go stać, ale ulepszenie każdych sań do kawalerii wymaga koni. Podobnie jak rycerze, sanie są słabe w ataku na miasta i wrażliwe na ataki pikinierów.',
    sleighArticle:
      'Saamowie z północnej Europy, Nieńcy z Syberii i inne ludy dalekiej Północy hodują renifery od wielu stuleci i od dawna zaprzęgają je do sań. Zwierzęta te dobrze nadają się do takiej pracy. Szerokie kopyta rozkładają ich ciężar na śniegu, żywią się porostami, które spod niego wygrzebują, a samice, co rzadkie wśród jeleniowatych, mają poroże tak samo jak samce.[NEWLINE][NEWLINE]Na północy Syberii znaleziono liczące około dwóch tysięcy lat przedmioty, które wyglądają na części uprzęży. Nienieccy pasterze rozpoznali w nich sprzęt do uczenia młodych reniferów ciągnięcia sań. Nienieckie rodziny do dziś wędrują ze swoimi stadami, a niektóre pokonują nawet tysiąc kilometrów w ciągu roku.',
    flight: { words: 'Lot reniferów', gender: 'masculine' },
    flightHelp: 'Przelatuje nad górami, ale odnosi obrażenia, jeśli zakończy turę na terenie górskim. Do czasu wynalezienia optyki przelatuje także nad polami wybrzeża, a potem musi się zaokrętować jak inne jednostki lądowe. Podczas ruchu ignoruje koszt terenu. +1 do zasięgu widzenia.',
    workshop: { words: 'Warsztat zabawek|Warsztatu zabawek|Warsztatowi zabawek|Warsztat zabawek', gender: 'masculine' },
    workshopHelp:
      '+1 do [ICON_PRODUCTION] produkcji z każdego eksploatowanego pola tundry i śniegu. Pozwala na przenoszenie [ICON_PRODUCTION] produkcji z tego miasta wzdłuż szlaków handlowych wewnątrz twojej cywilizacji.',
    workshopStrategy:
      'Warsztat zabawek zastępuje warsztat i może go zbudować tylko Biegun Północny. Oprócz tego, co daje warsztat, zapewnia 1 pkt [ICON_HAPPINESS_1] zadowolenia, a każde pole tundry lub śniegu eksploatowane przez miasto daje o 1 pkt [ICON_PRODUCTION] produkcji więcej. Buduj go wcześnie w miastach założonych na zimnych ziemiach, gdzie niewiele innych pól warto eksploatować.',
    workshopArticle:
      'Zanim powstały fabryki, w niemieckich regionach słynących z zabawek wyrabiano je ręcznie, w domach lub małych warsztatach. W wioskach Rudaw całe rodziny rzeźbiły, toczyły i malowały drewniane zwierzęta, lalki i żołnierzyki, zwłaszcza podczas długich zim. Pozwalało to dorobić do skromnych dochodów, a w miarę upadku kopalń coraz więcej ludzi zajmowało się tym rzemiosłem. Kupcy, w dużej części z Norymbergi, sprzedawali ich wyroby w kraju i za granicą.[NEWLINE][NEWLINE]W wioskach Rudaw zabawki wytwarza się do dziś. Seiffen, gdzie górnicy wydobywali niegdyś cynę, słynie obecnie z drewnianych zabawek i dziadków do orzechów.',
  },
  candyCanes: {
    name: { words: 'Laski cukrowe|Lasek cukrowych|Laskom cukrowym|Laski cukrowe|Laskami cukrowymi|Laskach cukrowych', gender: 'neuter', plural: true },
    help: 'Występują na płaskich polach tundry i śniegu bez lasu. Dostęp wymaga kalendarza i plantacji.',
    article:
      'Laski cukrowe to pałeczki z gotowanego cukru, zwykle białe w czerwone paski i o smaku mięty pieprzowej, zagięte na jednym końcu w haczyk. Dopóki cukier jest ciepły, rozciąga się go, aż zbieleje, zwija razem z kolorowym paskiem i skręca, dzięki czemu pasek owija się wokół laski. Haczyk trzeba uformować, zanim cukier ostygnie.[NEWLINE][NEWLINE]Popularna opowieść głosi, że pierwsze laski rozdał w 1670 roku pewien chórmistrz z Kolonii, by uciszyć dzieci podczas długiego nabożeństwa, ale nie potwierdza tego żaden zapis z tamtych czasów. Podobno w dziewiętnastym wieku pałeczki z cukru wieszano na choinkach, a czerwone paski upowszechniły się mniej więcej na początku dwudziestego.',
  },
};
