import data from './phrases/data.json'
import lessons from './phrases/lessons.json'
import tour from './phrases/tour.json'
import ui from './phrases/ui.json'

/**
 * Labels written inline in the code, keyed by their English text: every button and message (ui.json), the scan, stroke
 * and layer labels (data.json), the systems and topics (here). Three lessons are in lessons.json
 * and the names of the plates in data.json; the pathways, the plates' texts and the syndromes read in Uzbek for now.
 */
export const phrases: Record<string, string> = {
  ...ui,
  ...tour,
  ...data,
  ...lessons,

  // Systems
  Telencephalon: 'Úlken yarımsharlar',
  'Cerebral cortex and the limbic structures of the two hemispheres.': 'Eki yarımshardıń qabıǵı hám limbikalıq strukturaları.',
  Sulci: 'Qarıqlar',
  'The grooves between the gyri, from the opening on the surface down to the fundus.': 'Qarıq aralıqları ortasındaǵı oyıqlar: betinen túbine shekem.',
  'Basal ganglia': 'Bazal yadrolar',
  Diencephalon: 'Aralıq miy',
  'Thalamus, hypothalamus, epithalamus and subthalamus, between the hemispheres and the brainstem.':
    'Yarımsharlar menen miy paǵanası aralıǵındaǵı talamus, gipotalamus, epitalamus hám subtalamus.',
  Brainstem: 'Miy paǵanası',
  'Midbrain, pons and medulla oblongata.': 'Orta miy, miy kópiri hám uzınsha miy.',
  Cerebellum: 'Kishi miy',
  'Cerebellar hemispheres, vermis and deep nuclei.': 'Kishi miy yarımsharları, vermis hám tereń yadrolar.',
  Ventricles: 'Miy qarınshaları',
  'The cerebrospinal-fluid spaces inside the brain.': 'Miy ishindegi, arqa miy suyıqlıǵı menen tolǵan quwıslıqlar.',
  'White matter': 'Aq zat',
  'Commissures, capsules and fibre tracts.': 'Komissuralar, kapsulalar hám nerv jolları.',
  'Cranial nerves': 'Bas súyek miy nervleri',
  'The twelve cranial nerve pairs.': 'On eki jup bas súyek miy nervleri.',
  Arteries: 'Arteriyalar',
  'Cerebral arterial supply.': 'Miydi qan menen támiyinleytuǵın arteriyalar.',
  'Veins & sinuses': 'Venalar hám sinuslar',
  'Cerebral veins and dural venous sinuses.': 'Miy venaları hám dura mater sinusları.',
  Meninges: 'Miy perdeleri',
  'Dura, arachnoid and pia mater.': 'Dura mater, arachnoidea hám pia mater.',
  Skull: 'Bas súyegi',

  // Atlas layers
  'Gross anatomy': 'Ulıwma anatomiya',
  'Julich-Brain cytoarchitecture': 'Julich-Brain — citoarxitektonika',
  'Brodmann areas': 'Brodmann maydanları',
  'JHU white-matter tracts': 'JHU — aq zat jolları',
  'Brainstem subdivisions & nuclei': 'Miy paǵanası bólimleri hám yadroları',
  'Cerebellar lobules (SUIT)': 'Kishi miy bóleksheleri (SUIT)',

  // Lobes and arteries
  'Frontal lobe': 'Mańlay bólimi',
  'Parietal lobe': 'Tóbe bólimi',
  'Temporal lobe': 'Sheke bólimi',
  'Occipital lobe': 'Jelke bólimi',
  Stroke: 'Insult',

  // Topics
  'Ventricles and CSF': 'Miy qarınshaları hám suyıqlıǵı',
  'Four cavities, where CSF is made, how it flows, where it blocks.': 'Tórt quwıslıq: suyıqlıq qay jerde payda boladı, qalay aǵadı, qay jerde irkiledi.',
  'Corpus callosum and commissures': 'Shúyel tárizli dene hám komissuralar',
  'The bridge between the hemispheres, the septum beneath it, the split brain.': 'Yarımsharlardı tutastırıwshı talshıqlar, astındaǵı septum, «bólingen miy».',
  'Limbic system and memory': 'Limbikalıq sistema hám yad',
  'Hippocampus, fornix, mammillary bodies, the Papez circuit.': 'Gippokamp, fornix, sorǵısh sıyaqlı deneler, Papez sheńberi.',
  'Striatum, pallidum, STN and SN to scale; DBS targets.': 'Striatum, pallidum, STN hám SN haqıyqıy ólsheminde; DBS nıshanaları.',
  'Thalamus and hypothalamus': 'Talamus hám gipotalamus',
  'Thalamic nuclei and hypothalamic levels and zones.': 'Talamus yadroları, gipotalamus dárejeleri hám zonaları.',
  'Long tracts and lesions': 'Uzın nerv jolları hám olardıń zıyanlanıwı',
  'Corticospinal, dorsal column and spinothalamic: where they run, where they cross, what a lesion takes.':
    'Úsh tiykarǵı jol: qay jerden ótedi, qay jerde kesisedi, zıyanlansa ne joǵaladı.',
  'Ten classic levels from the pyramidal decussation to the pretectum.': 'On dáreje: piramidalar kesisiwinen pretektumǵa shekem.',
  'Deep cerebellar nuclei and their outflow.': 'Kishi miydiń tereń yadroları hám olardan shıǵatuǵın jollar.',
}
