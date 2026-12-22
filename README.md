# NESTIIQUE

**Nestiique Cafe & Co.** A coffee house, bakery, chicken house, organic shop and
event-production studio — built as one static, multi-page site with no build step
and no third-party JavaScript runtime.

---

## Quick start

```bash
node tools/serve.mjs        # http://localhost:5173
node tools/serve.mjs 8080   # or pick a port
```

Deploy by uploading the folder — Netlify, Vercel, GitHub Pages, cPanel, S3.
There is nothing to compile.

---

## Pages

| File | Page |
| --- | --- |
| `index.html` | **01 / 10 — The Welcome** (hero emblem, intro video, headline, links) |
| `philosophy.html` | **02 / 10 — Our Philosophy** ("Built After the Noise", burgundy) |
| `houses.html` | **03 / 10 — Explore the Houses** (five-house 3+2 grid) |
| `coffee.html` | **04 / 10 — House I: Coffee House & Bakery** |
| `cakes.html` | **05 / 10 — House II: Personalized Cakes** |
| `chicken.html` | **06 / 10 — House III: Chicken House** |
| `organics.html` | **07 / 10 — House IV: Organic Shop** |
| `events.html` | **08 / 10 — House V: Events & Catering** |
| `reservations.html` | **09 / 10 — The Inquiry: Reservations** |
| `visit.html` | **10 / 10 — Visit & Connect** (burgundy three-column contact) |
| `menu.html` | Nestiique Cafe & Nestiique Fried Chicken — 88 items, 10 tabs |
| `scan.html` | Table-side Scan & Shop |
| `market.html` | Collection & Market — filters, products, working cart |
| `about.html` | The Philosophy / Blueprint (supporting detail page) |
| `account.html` | Concierge Portal demo (supporting detail page) |

Pages 1–10 are **individual standalone pages** matching the numbered mockups, linked
forward/back via their `xx / 10` folio bar and the shared top navigation.

---

## Design system

All colours and type live at the top of `css/styles.css`.

| Token | Value | Role |
| --- | --- | --- |
| `--ground` | `#FBF9F4` | warm ivory page ground (sampled from mockups) |
| `--wine` | `#401015` | deep burgundy for editorial dark sections |
| `--burgundy` | `#6B1426` | primary buttons, cards, panels, footer |
| `--gold` | `#B99768` | eyebrows, lines, prices, accents |
| `--beige` | `#F4E4CC` | warm light text on burgundy surfaces |
| `--intro-bg` | `#CCC1A5` | sampled from the intro clip's own border |

Every page sets `theme-light` on `<body>`; dark sections use the scoped
`.story--dark` treatment so text stays warm cream.

Display type is *Cormorant Garamond* / Didot / Georgia; UI type is *Inter* /
system. The only external request is the Google Fonts stylesheet.

---

## Editing content

- **Menu** — `menu.html`, the `.menu-panel` lists. Ten tabs: Hot Drinks,
  Cold Drinks, Breakfast, Fried Chicken Meals, Chicken Burger, Burger Wraps &
  Sandwiches, Pizza, Fish & Salad, Extras, Takeaway Box (88 items total).
  Deep links work, e.g. `menu.html#cold`. Pricing note: *All Price are VAT
  Inclusive & Service Charge*.
- **Contact details** — search any page for `concierge@nestiique.com`,
  `+251908545032` or `Ayat, Next to Noah Real Estate`.
- **Products** — `market.html`, the `.product` cards. Each carries
  `data-id`, `data-name`, `data-price`, `data-category`; the cart reads those.
- **Imagery** — `assets/img/Backgrounds/` holds the supplied location photos;
  `assets/img/logo.png` is the transparent header logo; `assets/img/hero-emblem.png`
  is the feathered emblem used in the hero.

### Forms

All forms are static — there is no backend. On submit they validate, show an
honest local confirmation, and reset. The cake form's reference-image field
generates a **local preview only**; nothing is uploaded. Wire the
`<form data-form>` submits and `#reserveForm` to a real endpoint when you have one.

### Table-side QR

`scan.html` ships `assets/img/qr-placeholder.svg`, a **non-functional graphic**.
Replace it with a real QR encoding your deployed market URL.

### Map pin

`account.html` embeds an OpenStreetMap frame with an **approximate** marker for
Ayat. Replace the `bbox` and `marker` values with exact coordinates.

### Intro video

`assets/video/intro.mp4` autoplays muted on the front page, plays once, then
fades out over 1.1s. A skip button, duration backstop timer, error handling and
`prefers-reduced-motion` guard ensure it can never trap a visitor.

### Cart

`market.html` has a working client-side cart: add, increment, decrement,
remove, live total, persisted in `localStorage` under `nestiique-cart-v1`.
**No payment is processed.**

---

## Before launch

- [ ] Replace the placeholder QR (`assets/img/qr-placeholder.svg`)
- [ ] Set exact map coordinates on `account.html`
- [ ] Verify the Instagram / TikTok / Telegram handles currently set to `@nestiique`
- [ ] Connect the forms to a real endpoint
- [ ] Decide on a payment provider if the Market should take money
- [ ] Enable hosting / deploy to the server
