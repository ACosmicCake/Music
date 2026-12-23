/* World Woodshed — where the old tabs went. The tabs were Practice, Train, Learn and Library until the redesign;
   they are Practice (id today), Songs (id library), Skills and World. Plain functions, no DOM. */
/* Old names still work in links, bookmarks and saved routines: #train/rhythm and #ear open the skill, #learn/theory
   the theory course in Skills, #learn/styles the World tab. place() gives [tab, page in it]. */
const MOVED = {
  practice: () => ['today'], songs: () => ['library'], transcribe: () => ['library'], atlas: () => ['world'],
  ear: () => ['skills', 'ear'], rhythm: () => ['skills', 'rhythm'], play: () => ['skills', 'hands'],
  train: s => ['skills', { ear: 'ear', rhythm: 'rhythm', play: 'hands', reading: 'reading', tunes: 'improv', games: 'games' }[s]],
  learn: s => ({ theory: ['skills', 'theory'], scales: ['skills', 'scales'], tools: ['skills', 'scales'], techniques: ['skills', 'techniques'] }[s] || ['world'])
};
export const place = (tab, section) => (MOVED[tab] ? MOVED[tab](section) : [tab, section]);
