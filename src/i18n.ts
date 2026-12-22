/**
 * The floor's own words in the installation's language (NexPatch plan 028, D194).
 * A new language needs every key of `en`.
 */
import { BRAND } from './brand';

const en = {
  // status
  'status.idle': 'Idle',
  'status.thinking': 'Thinking',
  'status.working': 'Working',
  'status.waiting': 'Needs you',
  'status.done': 'Done',
  'status.error': 'Error',
  'status.offline': 'Left',
  // connection
  'mode.live': 'Live',
  'mode.demo': 'Demo',
  'mode.connecting': 'Connecting',
  'mode.offline': 'Offline',
  'mode.replay': 'Replay',
  // top bar
  'tools.frame': 'Show everyone (F)',
  'tools.theme': 'Switch theme (T)',
  'tools.about': 'About this floor',
  'orgs.label': 'Organizations',
  'attention': 'Someone needs attention',
  // notes
  'demo.note': 'A demo floor with made-up agents.',
  'demo.about': 'About this floor',
  'replay.note': 'Replay of a recorded team run, sped up.',
  'hint.pan': 'Drag to pan',
  'hint.orbit': 'Right-drag to orbit',
  'hint.zoom': 'Scroll to zoom',
  'hint.click': 'Click anyone',
  // empty and loading
  'empty.title': 'No agent at work right now',
  'empty.text': 'When an agent starts a run, it takes its desk here.',
  'empty.demo': 'Watch a demo',
  'loading': 'Opening the floor',
  // card
  'card.in': '{role} in {team}',
  'card.nothing': 'Nothing yet',
  'card.reportsTo': 'Reports to {name}',
  'card.said': 'Said "{text}"',
  'card.close': 'Close',
  'bubble.to': 'To {name}',
  // about sheet
  'about.title': 'About this floor',
  'about.lede': 'A live view of {name}\'s AI agents: each agent has a desk, and you see at a glance who is working, who waits for an approval or an answer, and whose run failed.',
  'about.ledePlain': 'A live view of your AI agents: each agent has a desk, and you see at a glance who is working, who waits for an approval or an answer, and whose run failed.',
  'about.shows': 'What it shows',
  'about.showsText': 'Each agent\'s name, status and office, and who handed work to whom.',
  'about.never': 'What it never shows',
  'about.neverText': 'Conversations, documents, results or personal data. Those stay in the platform.',
  'about.docs': 'More in the documentation',
  'about.guide': 'Style guide',
  'about.keys': 'Keys',
  'about.keysText': 'F shows everyone · T switches light and dark · [ and ] go from agent to agent · Esc closes',
  'about.credit': 'Based on {link} (MIT licence).',
  // in the 3D world
  'screen.waiting': 'Waiting for you',
  'screen.error': 'Something broke',
  'screen.done': 'Done',
  'screen.offline': 'Signed out',
  'screen.idle': 'Idle',
  'board.title': 'Working on',
  'board.none': 'No task posted yet',
  'decal.agents': '{n} AGENTS',
  'decal.agent': '1 AGENT',
};

type Key = keyof typeof en;

const de: Record<Key, string> = {
  'status.idle': 'Frei',
  'status.thinking': 'Denkt nach',
  'status.working': 'Arbeitet',
  'status.waiting': 'Wartet auf Sie',
  'status.done': 'Fertig',
  'status.error': 'Fehler',
  'status.offline': 'Gegangen',
  'mode.live': 'Live',
  'mode.demo': 'Demo',
  'mode.connecting': 'Verbinde',
  'mode.offline': 'Offline',
  'mode.replay': 'Aufzeichnung',
  'tools.frame': 'Alle zeigen (F)',
  'tools.theme': 'Hell oder dunkel (T)',
  'tools.about': 'Über diese Etage',
  'orgs.label': 'Organisationen',
  'attention': 'Jemand braucht Aufmerksamkeit',
  'demo.note': 'Eine Demo-Etage mit erfundenen Agenten.',
  'demo.about': 'Über diese Etage',
  'replay.note': 'Aufzeichnung eines Teamlaufs, beschleunigt.',
  'hint.pan': 'Ziehen zum Verschieben',
  'hint.orbit': 'Rechts ziehen zum Drehen',
  'hint.zoom': 'Scrollen zum Zoomen',
  'hint.click': 'Jemanden anklicken',
  'empty.title': 'Gerade arbeitet kein Agent',
  'empty.text': 'Sobald ein Agent einen Lauf beginnt, setzt er sich hier an seinen Platz.',
  'empty.demo': 'Demo ansehen',
  'loading': 'Die Etage wird geöffnet',
  'card.in': '{role} in {team}',
  'card.nothing': 'Noch nichts',
  'card.reportsTo': 'Berichtet an {name}',
  'card.said': 'Sagte „{text}"',
  'card.close': 'Schließen',
  'bubble.to': 'An {name}',
  'about.title': 'Über diese Etage',
  'about.lede': 'Ein Live-Blick auf die KI-Agenten von {name}: Jeder Agent hat einen Platz, und Sie sehen auf einen Blick, wer arbeitet, wer auf eine Freigabe oder Antwort wartet und wessen Lauf fehlgeschlagen ist.',
  'about.ledePlain': 'Ein Live-Blick auf Ihre KI-Agenten: Jeder Agent hat einen Platz, und Sie sehen auf einen Blick, wer arbeitet, wer auf eine Freigabe oder Antwort wartet und wessen Lauf fehlgeschlagen ist.',
  'about.shows': 'Was sie zeigt',
  'about.showsText': 'Name, Status und Büro jedes Agenten und wer wem Arbeit übergeben hat.',
  'about.never': 'Was sie nie zeigt',
  'about.neverText': 'Gespräche, Dokumente, Ergebnisse oder personenbezogene Daten. Die bleiben in der Plattform.',
  'about.docs': 'Mehr in der Dokumentation',
  'about.guide': 'Styleguide',
  'about.keys': 'Tasten',
  'about.keysText': 'F zeigt alle · T wechselt hell und dunkel · [ und ] gehen von Agent zu Agent · Esc schließt',
  'about.credit': 'Beruht auf {link} (MIT-Lizenz).',
  'screen.waiting': 'Wartet auf Sie',
  'screen.error': 'Etwas ist schiefgegangen',
  'screen.done': 'Fertig',
  'screen.offline': 'Abgemeldet',
  'screen.idle': 'Frei',
  'board.title': 'Arbeitet an',
  'board.none': 'Noch keine Aufgabe',
  'decal.agents': '{n} AGENTEN',
  'decal.agent': '1 AGENT',
};

const WORDS: Record<string, Record<Key, string>> = { en, de };

/** The word for `key` in the floor's language, with `{name}` placeholders filled in. */
export function t(key: Key, vars: Record<string, string | number> = {}) {
  const s = (WORDS[BRAND.language] || en)[key] ?? en[key];
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
