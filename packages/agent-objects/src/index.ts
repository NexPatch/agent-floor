/**
 * @nexpatch/agent-objects: the things around the agents, each on its own.
 *
 *   objects.ts  every object as data (shapes, colours, screens), no Three.js
 *   screens.ts  the programs a screen shows, drawn on a 2D canvas with demo data
 *   mail.ts     the mail program in motion: one mail at one moment
 *   work.ts     an agent's work in motion: lines checked, a draft, a person's yes
 *   paint.ts    what the moving programs share
 *   three.ts    an object in plain Three.js
 *   floor.ts    the floor's own things (FLOOR_OBJECTS), drawn by the floor's code
 */
export * from './objects.ts';
export * from './screens.ts';
export * from './mail.ts';
export * from './work.ts';
export * from './three.ts';
