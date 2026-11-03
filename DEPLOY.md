# Running Postara on a server (24/7, for you and other people)

A phone goes to sleep, loses signal and gets its apps stopped by Android. A small rented server does not.
It also lets several people use the app from their own phones, each with their own account.

You need:
- A small Linux server (Ubuntu 22.04 or 24.04). 1 GB of memory is enough for 1 to 3 accounts, 2 GB for 4 to 8. Every account keeps its own live WhatsApp connection.
- A web address (a domain) pointing at the server. A free one from duckdns.org works.

## 1. Set up the server (about 15 minutes)

Log in to the server (your provider shows you how), then:

    curl -fsSL https://get.docker.com | sh

## 2. Put the app on the server

Upload the `whatsapp-poster` folder, or from your GitHub:

    git clone https://github.com/YOUR-NAME/whatsapp-poster.git
    cd whatsapp-poster

## 3. Fill in your settings

    cp .env.example .env
    nano .env

Set these two lines, then save (Ctrl+O, Enter, Ctrl+X):

    ADMIN_PASSWORD=choose-a-long-password
    DOMAIN=poster.example.com

## 4. Start it

    docker compose up -d --build

Open `https://poster.example.com`, sign in as `admin` with your ADMIN_PASSWORD, and link your WhatsApp
(Home, Link your WhatsApp). It restarts by itself after a crash or a server restart.

## Adding people

Settings, **People**, Add someone: a username and a first password. Send them the web address.
Each person links their own WhatsApp and sets up their own vendors, groups, schedule, profit and AI key.
They cannot see each other's things. You (the admin) can reset a password or remove a person.

## Every day use

- See if it is running: `docker compose ps`
- See what it is doing: `docker compose logs -f app`
- Update to a new version: upload the new files (or `git pull`), then `docker compose up -d --build`
  (the in-app "App updates" button is for a phone; on a server use this instead)
- **Back up the `data` folder.** It holds the accounts, the WhatsApp links, settings and posts.

## Moving from your phone

Link WhatsApp again on the server (Home, Link your WhatsApp) and stop the app on the phone with `bash stop.sh`.
A WhatsApp link should only be running in one place at a time. Your settings do not move by themselves;
copy the phone's `data` folder into the server's `data` folder first if you want to keep them
(then stop the phone app before you start the server).

## On Render (keeps your data)

Render's free plan wipes its files every time the app restarts or is redeployed. That would delete every account,
WhatsApp link, setting and the price history. To keep them:

1. In Render, create the service from this repo (it uses the `Dockerfile` and `render.yaml`) on a **paid** plan.
2. Make sure a **disk** is attached with the mount path `/data` (`render.yaml` does this for you).
3. In **Environment**, set `ADMIN_PASSWORD` (and optionally `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`). Never put keys in GitHub.
4. Open the live address, sign in as `admin`, then link WhatsApp (Home, Link your WhatsApp).

Good to know:
- Only data inside `/data` survives. Everything else is rebuilt on each deploy.
- Render takes a snapshot of the disk every 24 hours. Adding a disk also means a short gap (a few seconds) during each redeploy.
- A service with a disk runs as a single copy. That is what Postara needs, because each WhatsApp link may only run in one place.
- Do not run the phone copy and the Render copy on the same WhatsApp number at the same time.
- Price history is kept separately from the posts, so the daily clean-up of old posts never touches it.

## Backup and restore (keeps you linked after a reset)

In **Settings, Backup**:
- **Save backup to phone** downloads one `.postara` file with your WhatsApp link, settings and price history.
- **Restore from a file** puts it all back. Posts waiting to go out are not part of a backup.
- **Keep a copy on this phone** saves a fresh copy in your browser automatically while the app is open. If the app is reset, Home offers a one-tap restore.

Good to know: the file holds your WhatsApp login and AI key, so keep it private. A backup is a snapshot: if WhatsApp changed the link after it was saved, you may still need to scan the code once. On a plan without a disk the app can also be asleep and miss vendor posts, which a backup cannot fix.

## Without Docker

    npm install
    HOST=0.0.0.0 ADMIN_PASSWORD=choose-a-long-password POSTER_SUPERVISED=1 npm start

To keep it running after you log out and after restarts: `npm i -g pm2`, then `pm2 start src/index.js --name postara`, `pm2 save`, `pm2 startup`.
You still need HTTPS in front of it (Caddy or nginx), because passwords are sent from the browser.

## Please know

- Anyone who has the address can see the sign-in page, so use long passwords. Ten wrong tries from one place block it for ten minutes.
- Posting through a linked device is not an official WhatsApp feature. Every linked number carries a small risk of being restricted, the same as before. Spacing posts out (Settings, Schedule) helps.
- Without HTTPS, passwords travel in the open. Use the domain setup above.
