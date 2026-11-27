# Etherena P2P Online

An unofficial browser port of **Etherena**, with WebRTC two-player matches, room chat and mobile controls.

## Run locally

Node.js 22.22–24 and npm are required.

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:5294>. The command starts the client and a local signalling server; no account or Cloudflare login is needed. Open a second browser window, create a room and join with its code. The guest readies up before the host starts.

```sh
npm run typecheck
npm run build
```

The static client is written to `dist/`. Separately hosting multiplayer requires the signalling Worker in `worker/`, `VITE_SIGNAL_URL` at build time and matching allowed origins. WebRTC needs HTTPS outside localhost. A public STUN server is used; restrictive networks may need a separately configured TURN server.

## Controls

- Player 1 / online: WASD to move; F/G/H and V/B/N for attacks.
- Player 2 on one keyboard: arrows, J/K/L and U/I/O.
- Touch controls and key instructions are available in-game.

## Credits and rights

Original **Etherena — © 2004 Arayh**. Original publication: <https://www.newgrounds.com/portal/view/161029>. Browser compatibility, online matches, chat and mobile additions: **hangole**.

Recovered program, artwork, typography and audio retain their original rights. Original stage-music credits name Perfect Dark (Multiplayer), Guilty Gear (Awe of She / Suck a Sage), and Mega Man X4 (Frost Walrus). This independent project does not claim official endorsement or grant a licence to reuse the original material. No project-wide open-source licence is granted.
