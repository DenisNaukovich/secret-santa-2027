# 🎁 Secret Santa

A site for drawing Secret Santa names among friends. It runs on free GitHub Pages and stores data in Firebase (Firestore).

- **Home page** (`index.html`): a friend enters their name and, optionally, a wishlist, and gets a personal code like `K7QX-M3PA`. Later they use this code to find out who they're giving a gift to.
- **Organizer panel** (`admin.html`): Google sign-in that lets in only the organizer's account. It shows the list of participants with their codes and a "Draw names" button. It never shows who gives to whom.

## Running the game

1. Send your friends the link to the home page. The organizer signs up there too, like any other participant.
2. Open `admin.html` and sign in with Google. Participants appear in the list right away, no need to refresh.
3. If someone signed up twice or by mistake, delete the extra entry with "Remove".
4. When everyone has signed up, press **"Draw names"**. Sign-ups close, and everyone can use their code to see who they're giving to, along with that person's wishlist.
5. **Someone forgot their code?** Each participant in the panel has "Copy code" and "Copy link" buttons. The link opens their result directly.
6. **Need to add someone after the draw?** Press "Reset the draw". Sign-ups reopen, the person signs up, and you draw again. Everyone's matches will change.

## How the draw works

Participants are shuffled at random (with `crypto.getRandomValues`) and arranged in a single circle where everyone gives to the next person. So no one draws themselves, and with three or more participants no two people just swap gifts.

## Security

- The `apiKey` in `firebase.js` isn't a secret; that's how Firebase is designed. In Google Cloud the key is also restricted to this site's domains. The data is protected by Firestore rules:
  - anyone can sign up, but only before the draw, with a name up to 40 characters and a wishlist up to 1000;
  - only the organizer can see the list of participants with their codes;
  - a result can only be opened with the personal code (about a trillion combinations, guessing is impractical);
  - only the organizer can run or reset the draw and remove participants.
- The organizer's email lives only in the Firestore rules. It isn't in the site's code, which is why `firestore.rules` is not published in the repository.
- The panel never shows the matches. Technically the organizer knows every code and has access to the Firebase console, so the surprise for them relies on the honor system.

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
| `index.html` | home page: sign-up and "My giftee" |
| `admin.html` | organizer panel |
| `style.css` | styles |
| `firebase.js` | Firebase connection |
| `app.js` | home page logic |
| `admin.js` | organizer panel logic |
| `draw.js` | code generation and the draw |
| `ui.js`, `snow.js` | UI helpers and snowfall |
