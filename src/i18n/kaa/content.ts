import type { ContentText } from '../locale'

/** Sample: the texts of five structures. Terms follow glossary/kaa-names.json; one without a source stays in Latin. */
export const content: Record<string, ContentText> = {
  'precentral-gyrus': {
    description:
      'Oraylıq qarıqtıń tikkeley aldında jaylasqan qarıq aralıǵı; yarımshardıń joqarı shetinen tómenge, qaptal qarıǵına shekem sozıladı. Bul — birinshi háreket qabıǵı (Brodmannnıń 4-maydanı): onıń iri piramidalıq kletkalarınıń (Betz kletkalarınıń) aksonları tractus corticospinalis quramında arqa miyge baradı.',
    role: 'Íqtıyarlı háreketlerdi baslap beredi. Dene bul jerde tóńkerilgen halda jaylasqan (háreket gomunkulusı): ayaq — joqarıda, orta sızıqqa jaqın, qol hám bet — tómenirekte, qaptal bette.',
    clinical:
      'Bul jerdegi insult deneniń qarama-qarsı tárepinde kúshsizlik payda etedi (kontralateral gemiparez). Qaysı bólegi zıyanlanǵanına qaray (ACA yaki MCA arteriyası qan menen támiyinleytuǵın aymaq) ayaq yaki bet kóbirek zıyan kóredi.',
  },
  thalamus: {
    description:
      'Úshinshi qarınshanıń eki tárepinde jaylasqan, máyek tárizli iri kúlreń zat; aralıq miydiń kóp bólegin quraydı. Lamina medullaris interna onı aldıńǵı, medial hám lateral yadrolar toparlarına bóledi, artqı ushında pulvinar jaylasqan.',
    role: 'Miy qabıǵına kiretuǵın dárwaza: iyis seziwden basqa barlıq seziw jolları usı jerde basqa neyronǵa ótedi (VPL/VPM — dene hám bet seziwi, LGN — kóriw, MGN — esitiw). Kishi miyden hám bazal yadrolardan keletuǵın háreket signalları da usı jerden ótedi (VA/VL). Oyaqlıq hám dıqqattı basqarıwǵa qatnasadı.',
    clinical:
      'Talamus insulti deneniń qarama-qarsı yarımında seziwdiń joǵalıwına alıp keledi (kontralateral gemianesteziya), keyin geyde kúshli oraylıq awırıw qosıladı (Dejerin — Russi sindromı). Eki tárepleme paramedian infarktlar koma yaki awır amneziya payda etedi. VIM yadrosı — tremorda miydi tereń stimullastırıw (DBS) nıshanası.',
  },
  amygdala: {
    description:
      'Sheke bóliminiń aldıńǵı jaǵında, tereńde jaylasqan badam tárizli yadrolar toplamı. Gippokamptıń tikkeley aldında, uncus astında turadı. Bazolateral, oraylıq hám qabıqlıq yadrolar toparlarınan ibarat.',
    role: 'Adam bastan keshirgen waqıyalarǵa sezimlik mánis beredi, eń aldı menen qorqıw menen baylanıslı. Qaysı tásirlerdiń qáwipli ekenin este saqlaydı hám gipotalamus penen miy paǵanası arqalı deneniń qorqıw reakciyasın iske túsiredi.',
    clinical:
      'Eki tárepi de zıyanlansa, Klyuver — Byusi sindromı payda boladı (qorqıwdıń joǵalıwı, giperorallıq, giperseksuallıq). Sheke bólimi epilepsiyasında tutqanaqlar kóbinese usı jerden baslanadı; táshwish buzılıwlarında hám PTSD da iskerligi artadı.',
  },
  putamen: {
    description:
      'Nucleus lentiformistiń lateral bólegi. Globus pallidus hám capsula internadan lateral, capsula externa hám claustrumnan medial jaylasqan. Quyrıqlı yadro (nucleus caudatus) menen birge corpus striatumdı payda etedi.',
    role: 'Corpus striatumnıń háreketke tiyisli bólegi: háreket hám seziw qabıǵınan signallar aladı, kerekli háreketti tańlawǵa, onıń kólemin basqarıwǵa hám ádetke aylandırıwǵa járdem beredi.',
    clinical:
      'Gipertoniyada miy ishine qan quyılıwı eń kóp ushırasatuǵın orın (lentikulostriar arteriyalar). Dofamin jetispewi parkinsonizmdegi háreketlerdiń ástelesiwine (bradikineziya) sebep boladı. Vilson keselliginde bul jerde mıs toplanadı.',
  },
  cerebellum: {
    description:
      'Bas súyeginiń artqı shuqırında, miy kópiri menen uzınsha miydiń arqasında, tentorium cerebelli astında jaylasqan. Eki yarımsharı ortadaǵı vermis cerebellidiń eki tárepinde turadı; beti juqa japıraqshalarǵa búrmelengen, tereńinde nucleus dentatus, nuclei interpositi hám nucleus fastigii jaylasqan. Miy paǵanası menen úsh jup ayaqsha arqalı tutasadı.',
    role: 'Háreketlerdi tegis hám anıq etedi: oylanǵan háreketti seziw organlarınan kelgen maǵlıwmat penen salıstırıp, qáteni dárhal dúzetedi. Teńsalmaqlıqtı (vestibulocerebellum), dene halatın hám júristi (spinocerebellum), qol-ayaqtıń názik háreketlerin jobalastırıwdı (cerebrocerebellum) basqaradı. Háreketlerdi úyreniwge hám waqıttı shamalawǵa da qatnasadı.',
    clinical:
      'Zıyanlansa, deneniń zıyanlanǵan tárepinde ataksiya, intencion tremor hám dismetriya, sonday-aq nistagm hám bólip-bólip sóylew payda boladı, biraq bulshıq etler kúshi saqlanadı. Kishi miyge qan quyılıwı yaki isinetuǵın infarkt tórtinshi qarınshanı (gidrocefaliya) hám miy paǵanasın qısıp qoyıwı múmkin — bul shuǵıl neyroxirurgiyalıq járdemdi talap etedi.',
  },
}
