# Chesstart website

The site now has user accounts, so it needs a host that runs Node.js (22.13 or newer) and gives you a permanent disk. A static-only host still shows the site, but accounts stay switched off there.

## Try it on your computer
1. Install Node.js from nodejs.org.
2. In this folder run `npm start`, then open http://localhost:3000

## Put it online
1. Choose a host that supports Node.js or Docker **and a persistent disk or volume**. Without permanent storage, every account is lost whenever the host restarts.
2. Upload this folder. The included Dockerfile works as it is: attach the disk at `/data`.
3. If you are not using Docker, set these settings on the host:
   - `NODE_ENV=production` (secure sign-in cookie; needs https)
   - `DATA_DIR` = the folder on the permanent disk
   - `TRUST_PROXY=1` if the host puts its own proxy in front of your app (most do)
4. Connect your domain with https. Run one copy of the app only.

## Before you launch: `public/js/config.js`
- `checkoutMonthly`, `checkoutYearly`, prices, `bookUrl`, `newsletterEndpoint`, `contactEmail`
- Set `allowPreview` to `false`, otherwise anyone can open premium for free.

## Looking after accounts
Run on the server, in this folder, with the same `DATA_DIR`:
- `node admin.js list`
- `node admin.js premium <username> on` (or `off`)
- `node admin.js code <username>` gives a new recovery code to someone who is locked out
- `node admin.js backup <file>` copies every account. Do this regularly and keep the copy private.

Premium is switched on by hand for now. The payment page is sent the username as `client_reference_id`, which Stripe payment links show next to the payment. Automatic activation needs your payment provider's webhook.
Premium lessons are hidden by the page, not locked on the server, so a technical visitor could still read them.

## How accounts are protected
Passwords are hashed with scrypt and a random salt, sign-in tokens are stored hashed, repeated wrong guesses are blocked, and changing a password signs out every other device.

Have the privacy and terms pages checked for your country, especially if children will use the site.

Fonts: Gabarito and Figtree (SIL Open Font License).
