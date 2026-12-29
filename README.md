# MediQueue

Clinic token and queue tracker for small private clinics that still hand out paper tokens.

A receptionist registers a patient and issues the next token. The waiting-room board shows the number now being served and the upcoming tokens. A patient opens a link or scans a QR code to see their token, the number now serving, and an estimated wait. Reception can call the next patient, mark a visit served, skip a token, or recall a skipped token. A daily summary shows patients served, average wait, and peak hour.

The demo needs no login and no paid service. Sample clinic data is included.

## Requirements

- Node.js 20 or newer
- npm

## Run

```bash
cd mediqueue
npm install
npm run build
npm start
```

Open http://127.0.0.1:3002

The first start loads `data/seed.json` into `data/store.json`. The seed is **Shwe Mingalar Clinic** in Kamayut, Yangon, with tokens 1–12 already in today's queue. Token 8 is now serving. Token 6 was skipped. Tokens 9–12 are waiting.

Restore the demo day:

```bash
npm run seed
```

Development mode:

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5174

## Demo workflow

1. Open Reception. Confirm **Now serving** is 8 and the waiting list starts at 9.
2. Add a patient, for example name `Demo Patient`, and issue a token. Note the token link and QR code.
3. Open **Queue board** in another tab. The new token should appear after a live update.
4. Open the patient link, or **Sample patient** (`/patient/MQ-1009`). Check the estimated wait.
5. Click **Call next**. The board and the patient page should move forward.
6. Skip a waiting token, then **Recall** it.
7. Read the daily summary: patients served, average wait, average consult, peak hour.

Useful seeded links:

- Reception: http://127.0.0.1:3002/
- Board: http://127.0.0.1:3002/board
- Waiting patient: http://127.0.0.1:3002/patient/MQ-1009
- Now serving: http://127.0.0.1:3002/patient/MQ-1008

## Idea PDF

Round 1 of CodeDreamer asks for a short idea PDF. This zip includes:

- `idea/MediQueue-idea.pdf`
- `idea/MediQueue-idea.html` source, in case the PDF needs to be regenerated

## What is included

- `src/` React + TypeScript screens for reception, the queue board, and the patient page
- `server/` Express API with Server-Sent Events for live queue updates
- `data/seed.json` seeded clinic day
- `idea/` Round 1 idea PDF and HTML source

## Limitations

- One clinic and one consultation room.
- No staff login. That keeps the demo open for reviewers.
- Wait estimates use the average consultation time from served visits today.
- Data stays in a local JSON file on the machine that runs the app.

## GitHub Pages demo

The docs/ folder is a static copy of this app for GitHub Pages. It runs entirely in the browser. There is no Node or Python server on Pages.

The original server behavior is included in docs/static-api.js, with the seeded demo data. Requests the app would send to /api are handled in the page. Changes that the original app saved on the server are stored in this browser's localStorage, so they stay after a reload on the same browser and are not shared with anyone else. Asset paths are relative, so the demo works from https://mondaylin999-oss.github.io/mediqueue/docs/.

To publish it, set GitHub Pages to deploy from the main branch and the /docs folder. To try it locally, serve this repository folder with any static file server and open /docs/. Opening docs/index.html directly from disk may not load the scripts.

The source app at the repository root is unchanged and still runs with its own local server, as described above.
