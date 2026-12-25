# Ballast

A phone-first three.js game engine with Rapier physics, breakable structures, vehicles, replays and occlusion culling.

**Status:** the TypeScript source, tests and starter template are not here yet. This first upload holds the built engine, the demo and the extras.

## What is here

- `dist/ballast.standalone.js`: the whole engine in one file, with three.js and Rapier included
- `demo/`: a small town to drive, walk and demolish
- `demo/extras.js`: hydrants with water jets, shock rings, a settle timer and painted zones, written against the engine's public interface

## Run the demo

Serve the folder with any web server, then open it in a browser:

```
npx serve demo
```

`demo/ballast.js` is a copy of `dist/ballast.standalone.js`.

## Licence

MIT, see `LICENSE`. The built file also includes three.js (MIT) and Rapier (Apache 2.0), which keep their own licences.
