# Z3-shop

An app to check valorant's daily shop, nightmarket and collection. Open source.

## Features

- Daily shop & night market (if there's one)
- Collection of all skins with search, tier filters, and owned / not owned markers
- Wishlist
- VP, Radianite, Kingdom points are shown
- You can't buy the skins from the app

## How it works

You log in on Riot's own login page inside a WebView, so your password is never stored or seen by the app. 
The access token is kept in memory only.

## How to run?

    npm install
    npx expo start

Scan the QR code with Expo Go. To build an installable APK:

    eas build -p android --profile preview

Change `SHARD` in `App.js` to your region (default: eu) (`na`, `ap`, `kr`,`eu`).

## Note

Not affiliated with Riot games.
Uses unofficial endpoints that could stop working at any time.
Use at your own risk.

## Screenshots

<p>
  <img src="screenshots/shop.png" width="250" />
  <img src="screenshots/nightmarket.png" width="250" />
    <img src="screenshots/wishlist.png" width="250" />
  <img src="screenshots/favourited.png" width="250" />

</p>
