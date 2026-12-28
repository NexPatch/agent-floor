/**
 * @nexpatch/agent-objects: the things around the agents, each on its own.
 *
 *   objects.ts  every object as data (shapes, colours, screens), no Three.js
 *   screens.ts  the programs a screen shows, drawn on a 2D canvas with demo data
 *   three.ts    an object in plain Three.js
 *   floor.ts    the floor's own things (FLOOR_OBJECTS), drawn by the floor's code
 */
export * from './objects.ts';
export * from './screens.ts';
export * from './three.ts';
