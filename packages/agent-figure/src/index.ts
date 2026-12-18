/**
 * @nexpatch/agent-figure (NexPatch infra plan 050, D355): one figure for the agent floor,
 * videos and portraits, built from a look and from nothing else.
 *
 *   vocabulary.ts  the names a looks.toml may use, and what they stand for
 *   figure.ts      the figure as data (shapes, colours, joints) for a look
 *   three.ts       the figure in plain Three.js (videos, portraits)
 */
export * from './vocabulary.ts';
export * from './figure.ts';
export * from './three.ts';
