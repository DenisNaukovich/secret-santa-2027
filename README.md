# 🎁 Secret Santa

A site for drawing Secret Santa names among friends. It runs on free GitHub Pages and stores data in Firebase (Firestore), with Google sign-in.

- **Home page** (`index.html`): a friend signs in with their Google account, enters a name and, optionally, a wishlist. After the draw they open the site and see who they're giving a gift to, and they can still update their own wishlist. No codes to remember.
- **Organizer panel** (`admin.html`): Google sign-in that lets in only the organizer's account. It shows the list of participants with their emails and a "Draw names" button. It never shows who gives to whom. The "Organizer panel" link at the bottom of the home page appears only when the organizer is signed in; everyone else doesn't see it, and opening `admin.html` directly still shows them "No access".

## Running the game

1. Send your friends the link to the home page (the panel has a "Copy invite link" button). The organizer signs up there too, like any other participant.
2. Open `admin.html` and sign in with Google. Participants appear in the list right away, no need to refresh.
3. If someone signed up by mistake, delete the entry with "Remove". Until the draw, everyone can edit their own name and wishlist. After the draw, only the wishlist, and their Santa sees the change right away.
4. In **Couples**, link partners: pick two people and press "Add couple". Partners never draw each other.
5. When everyone has signed up, press **"Draw names"**. Sign-ups close, and everyone who signs in on the home page sees who they're giving to, along with that person's current wishlist.
6. **Need to add someone after the draw?** Press "Reset the draw". Sign-ups reopen, the person signs up, and you draw again. Everyone's matches will change.

## How the draw works

Participants are shuffled at random (with `crypto.getRandomValues`) and arranged in a single circle where everyone gives to the next person. So no one draws themselves, and with three or more participants no two people just swap gifts.

Couples: a circle where partners sit side by side is thrown away and a new one is shuffled, so partners never draw each other and every circle that keeps couples apart is equally likely. With a couple in the game you need at least 4 participants: in a smaller circle everyone sits next to everyone.

Each result records whose entry the giftee is, so the Santa always sees the giftee's current wishlist. Results from older draws named the giftee only by name: the next time the organizer opens the panel, it links them to the right entries, without showing the matches.

## Security

- The `apiKey` in `firebase.js` isn't a secret; that's how Firebase is designed. In Google Cloud the key is also restricted to this site's domains. The data is protected by Firestore rules:
  - only people signed in with Google can sign up, only before the draw, only for themselves, with a name up to 40 characters and a wishlist up to 1000; after the draw only the wishlist can change;
  - everyone can read only their own entry, their own result and, after the draw, their giftee's entry (that's how the Santa sees the current wishlist);
  - only the organizer's Google account (with a verified email) can see the list of participants, see and change the couples, run or reset the draw and remove participants. Any other account that opens the panel gets "No access".
- The organizer's email lives only in the Firestore rules. It isn't in the site's code, which is why `firestore.rules` is not published in the repository.
- The panel never shows the matches. Technically the organizer has access to the Firebase console, so the surprise for them relies on the honor system.

## Setting it up again

1. Firebase console → Firestore Database → **Rules**: paste the contents of the local `firestore.rules` and press **Publish**. To change the organizer, change the email in it and publish again.
2. Authentication → Sign-in method: **Google** is enabled.
3. Authentication → Settings → **Authorized domains**: the `USERNAME.github.io` domain is added.
4. Google Cloud → APIs and services → Credentials → Browser key: **Websites** restriction with `https://USERNAME.github.io/*`, `https://PROJECT-ID.firebaseapp.com/*` and `http://localhost/*`.
5. GitHub: the repository is public, Settings → **Pages** → Deploy from a branch → `main`, `/ (root)`.

## Running it locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 (use `localhost`, not `127.0.0.1`: the API key only accepts the domains listed above).

## Files

| File | What it is |
| --- | --- |
| `index.html` | home page: Google sign-in, sign-up and the result |
| `admin.html` | organizer panel |
| `style.css` | styles |
| `firebase.js` | Firebase connection and Google sign-in |
| `app.js` | home page logic |
| `admin.js` | organizer panel logic |
| `draw.js` | the draw |
| `ui.js`, `snow.js` | UI helpers and snowfall |
