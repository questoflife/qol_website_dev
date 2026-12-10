# Quest of Life website

The Quest of Life CIC website uses plain HTML, CSS, and JavaScript and is served by GitHub Pages. The public site is [questoflife.org](https://questoflife.org). Changes can be tested on the [development site](https://questoflife.github.io/qol_website_dev/).

## Card donations

The [Support page](support_us.html) accepts one-off and monthly GBP card donations. Cloudflare Turnstile checks the request, the donation Worker verifies the token and amount, and Stripe Checkout collects the payment. Each verified request gets its own Checkout Session. This flow replaces the old permanent payment links and helps reduce automated card testing.

The website integration is intended to launch with **qol_donations v1.0.0**. The private [Worker repository](https://github.com/questoflife/qol_donations) contains the API contract, deployment instructions, and troubleshooting notes for maintainers. See its [releases](https://github.com/questoflife/qol_donations/releases) for the backend version history. The website calls the configured Worker URL, so the running version is determined by the active Cloudflare deployment.

### Where to make changes

- [`support_us.html`](support_us.html) contains the donation forms, default amounts, and field limits. The current range is £4–£500 for both donation types. If it changes, update the Worker’s limits too.
- [`js/currency-input.js`](js/currency-input.js) handles editing and formatting GBP amounts and conversion to integer pence.
- [`js/donations.js`](js/donations.js) holds the public Turnstile site key and Worker URL. It runs the security check, submits the request, and handles Checkout redirects and return messages.
- [`css/styles-support-us.css`](css/styles-support-us.css) contains the donation layout and return dialog styles.

### Testing and deployment

Use the development site and Stripe sandbox to test both donation types. For production, confirm that the Worker allows `https://questoflife.org`, expects the hostname `questoflife.org`, and uses the secret for the public Turnstile site key in the website code. Configure the live Stripe settings and these production return URLs on the Worker.

- Success — `https://questoflife.org/support_us.html?donation=success`
- Cancellation — `https://questoflife.org/support_us.html?donation=cancelled`

Stripe credentials and the Turnstile secret belong in Cloudflare Worker secrets. After publishing, check both live Checkout flows and confirm a completed donation in the Stripe Dashboard. The website’s thank-you message acknowledges the Checkout return.
