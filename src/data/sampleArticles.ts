import type { SegmentedArticleResponse } from '../types';

export interface CuratedSampleArticle {
  id: string;
  fileName: string;
  imageUrl: string;
  imageAlt: string;
  article: SegmentedArticleResponse;
}

export const CURATED_SAMPLES: CuratedSampleArticle[] = [
  {
    id: 'architecture-of-attention',
    fileName: 'The_Architecture_of_Slow_Attention.pdf',
    imageUrl: '/src/assets/images/editorial_study_archive_1797354901377.jpg',
    imageAlt: 'Sunlit scholarly reading room with limestone walls and oak tables',
    article: {
      title: 'The Architecture of Slow Attention',
      author: 'Clara Lindqvist',
      topic: 'Cognitive Culture',
      overview:
        'An inquiry into how physical reading spaces and deliberate pauses reshape deep comprehension in an era optimized for frictionless skimming.',
      estimatedTotalMinutes: 8,
      parts: [
        {
          index: 1,
          title: 'The Illusion of Effortless Fluency',
          subtitle: 'Why reading rapidly often disguises shallow encoding.',
          readingMinutes: 2,
          focusPrompt:
            'Why does the author argue that smooth, rapid reading can mislead us about how much we truly understood?',
          content:
            'Modern interfaces reward velocity. Every scroll gesture, endless feed, and condensed executive brief trains the eye to glide across prose as if friction were a design flaw to be engineered away. When sentences move past us smoothly, our brain mistakes that ease of recognition for mastery. Cognitive psychologists call this the fluency illusion: because a paragraph feels familiar while it is directly in front of our eyes, we quietly assume we could reconstruct its argument an hour later.\n\nYet recognition and comprehension are fundamentally different faculties. Recognition asks only whether an idea sounds plausible in the moment; comprehension requires holding a claim in working memory, testing it against prior knowledge, and noticing where the evidence actually bends. When we read without interruption or output, an author’s reasoning dissolves almost as soon as we turn the page, leaving behind a vague mood rather than a usable mental model.',
        },
        {
          index: 2,
          title: 'Productive Friction and the Marginal Pause',
          subtitle: 'How stopping to restate ideas transforms passive input into memory.',
          readingMinutes: 2,
          focusPrompt:
            'What role does writing in the margins play in transforming a reader from a spectator into an interlocutor?',
          content:
            'For centuries, serious readers built deliberate friction directly into the act of reading. Renaissance scholars carried commonplace books; nineteenth-century essayists argued back in pencil along the wide cotton margins of their folios. The physical pause was never merely decorative. Stopping after three pages to distill a claim into a single sentence forces the mind to abandon the author’s phrasing and locate the underlying structure.\n\nThis small struggle—what learning researchers describe as desirable difficulty—reveals gaps immediately. A passage that seemed crystal clear during continuous reading often exposes an unexamined leap of logic the moment you attempt to explain it to yourself. In that brief discomfort, real learning begins: the reader ceases to be a passive spectator and becomes an active interlocutor negotiating with the text.',
        },
        {
          index: 3,
          title: 'The Spatial Logic of Long-Form Thought',
          subtitle: 'Why complex arguments rely on architecture, not isolated facts.',
          readingMinutes: 2,
          focusPrompt:
            'How does the author compare a long essay to a physical building, and what gets lost when we extract isolated quotes?',
          content:
            'A substantial essay is rarely a flat list of facts; it is closer to a piece of architecture. Its opening pages establish load-bearing definitions, its middle sections introduce counterweights and historical tension, and its final pages resolve questions that would feel unearned if stated prematurely. When readers rely exclusively on bullet-point summaries generated in advance, they receive the furniture of an argument without ever walking through its rooms.\n\nPreserving that architecture requires reading sequentially while tracking how each section modifies what came before. Part two may quietly qualify the enthusiasm of part one; part three may introduce an empirical exception that narrows the entire thesis. Only by synthesizing each movement in sequence—and then measuring those local notes against the arc of the whole—can a reader tell whether they grasped the building or merely collected a few loose bricks.',
        },
        {
          index: 4,
          title: 'Returning to Deliberate Study',
          subtitle: 'Reclaiming personal archives of thought over disposable consumption.',
          readingMinutes: 2,
          focusPrompt:
            'What lasting shift does the author propose for how individuals should relate to the articles they read?',
          content:
            'To read slowly in an age of ambient information is a quiet act of independence. It asks us to read fewer pieces with greater fidelity, treating an article not as a disposable headline to be cleared from an inbox, but as a project worthy of a permanent record. When our own summaries are preserved alongside the works that provoked them, our reading history stops vanishing into forgetfulness and begins to accumulate into a personal intellectual archive.\n\nOver months of practice, the reward extends far beyond any single PDF or essay. Readers who habitually segment, summarize, and test their understanding notice their judgment sharpening elsewhere: in meetings, in writing, and in the patience they bring to complex disagreements. Comprehension ceases to be an accident of mood and becomes a cultivated craft.',
        },
      ],
    },
  },
  {
    id: 'cities-and-microclimates',
    fileName: 'Designing_Cool_Cities_Urban_Microclimates.pdf',
    imageUrl: '/src/assets/images/editorial_essay_annotations_1797354900905.jpg',
    imageAlt: 'Printed academic essay stack with blue ink margin notes and reading glasses',
    article: {
      title: 'Designing Cool Cities: The Quiet Science of Urban Microclimates',
      author: 'Dr. Matteo Ferretti',
      topic: 'Urban Architecture',
      overview:
        'How street geometry, porous stone, and nocturnal air corridors lower urban heat more sustainably than mechanical air conditioning alone.',
      estimatedTotalMinutes: 7,
      parts: [
        {
          index: 1,
          title: 'The Thermal Trap of Asphalt and Glass',
          subtitle: 'Why cities retain heat long after sunset.',
          readingMinutes: 2,
          focusPrompt:
            'What causes urban centers to remain significantly warmer at night than surrounding rural landscapes?',
          content:
            'When heat waves sweep across dense metropolitan regions, the sharpest danger rarely arrives at midday—it arrives at two in the morning. Rural fields and forests radiate accumulated solar energy back into the night sky within hours of dusk. Dense cities built from dark asphalt, sealed concrete, and heat-trapping curtain walls behave like giant thermal batteries, absorbing radiation all afternoon and releasing it sluggishly throughout the night.\n\nThis phenomenon, known as the urban heat island effect, is amplified by a perverse feedback loop. As indoor temperatures climb, millions of mechanical air-conditioning units expel waste heat directly into narrow street canyons, raising outdoor air temperatures by another one to two degrees Celsius. The harder individual buildings fight the heat privately, the harsher the shared street becomes for everyone outside.',
        },
        {
          index: 2,
          title: 'Lessons from Vernacular Shade and Wind',
          subtitle: 'Passive thermal intelligence in historic Mediterranean and desert towns.',
          readingMinutes: 2,
          focusPrompt:
            'Which passive architectural strategies from historic cities inspire contemporary climate-responsive urbanists?',
          content:
            'Long before compressors and refrigerants existed, urban builders solved thermal survival through geometry and material memory. In southern Spain, North Africa, and Persia, narrow pedestrian alleys were oriented perpendicular to the afternoon sun so opposing facades cast continuous mutual shade. Thick lime-washed masonry walls reflected harsh shortwave sunlight while buffering interior rooms from rapid temperature swings.\n\nCrucially, these districts were never designed as isolated buildings; they functioned as coupled microclimatic systems. Shaded courtyards planted with citrus trees and small stone water channels cooled air through evapotranspiration, creating subtle pressure differentials that drew gentle breezes through ground-floor loggias without consuming a watt of electricity.',
        },
        {
          index: 3,
          title: 'Blue-Green Corridors and Permeable Ground',
          subtitle: 'Restoring soil moisture and tree canopy as urban infrastructure.',
          readingMinutes: 2,
          focusPrompt:
            'Why is replacing impervious pavement with permeable soil and layered canopy more effective than planting isolated street trees?',
          content:
            'Contemporary urban climatologists are translating those vernacular insights into metropolitan-scale infrastructure. Rather than scattering isolated decorative trees inside cramped concrete cutouts—where compacted soil starves roots of water—progressive cities are carving continuous blue-green corridors along former transit rights-of-way and riverbanks. Permeable paving blocks and sunken rain gardens capture winter storms underground, keeping subsoils moist through dry summers.\n\nThat stored moisture is what gives urban canopy its true cooling power. A mature tree rooted in hydrated soil does more than cast shade; through transpiration it acts like a quiet evaporative cooler, capable of lowering localized street temperatures by four to six degrees Celsius while simultaneously filtering particulate pollution and slowing flash runoff.',
        },
        {
          index: 4,
          title: 'Thermal Equity as Civic Design',
          subtitle: 'Why cooling the public realm is ultimately a question of fairness.',
          readingMinutes: 1,
          focusPrompt:
            'Why does the author frame microclimate design as a matter of civic equity rather than merely an engineering puzzle?',
          content:
            'Heat maps of almost every major city reveal an uncomfortable correlation: the hottest neighborhoods are overwhelmingly those with the sparsest tree cover, the widest highways, and the fewest shaded public squares. Residents in these districts often spend a far higher share of household income on emergency electricity bills while facing elevated risks of heat-related illness.\n\nTreating shade, cool stone, and ventilation corridors as core civic utilities—no less essential than clean water or street lighting—reframes climate adaptation from private luxury into shared resilience. A cooler city is not built by sealing citizens behind tinted glass; it is built by making the open street habitable again.',
        },
      ],
    },
  },
];
