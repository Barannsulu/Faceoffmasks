// Face Off Masks — creates a Stripe Checkout page with the faces the customer picked.
// Needs one environment variable in Netlify: STRIPE_SECRET_KEY (sk_test_... or sk_live_...).

// Keep in sync with FACES in index.html. `code` is the photo's name in urun_foto,
// so each Stripe payment tells you exactly which mask to pack.
const FACES = {
  // The Characters
  gus:      { name: "Grumpy Gus",       code: "gri_sigara",     img: "img/gus.jpg" },
  tony:     { name: "Toothless Tony",   code: "dissiz_sakalli", img: "img/tony.jpg" },
  bigmouth: { name: "Big Mouth",        code: "buyuk_agiz",     img: "img/bigmouth.jpg" },
  pearly:   { name: "Pearly Grin",      code: "buyuk_gulus",    img: "img/pearly.jpg" },
  sam:      { name: "Smokin' Sam",      code: "cizgi_sigara",   img: "img/sam.jpg" },
  tongue:   { name: "Tongue Tina",      code: "dil_kadin",      img: "img/tongue.jpg" },
  granny:   { name: "Smooch Granny",    code: "babaanne",       img: "img/granny.jpg" },
  jack:     { name: "Lumberjack Jack",  code: "ekose_sakalli",  img: "img/jack.jpg" },
  stache:   { name: "Grandpa Stache",   code: "beyaz_biyik",    img: "img/stache.jpg" },
  willie:   { name: "Wild Willie",      code: "beyaz_favori",   img: "img/willie.jpg" },
  // Emoji Squad
  lol:      { name: "LOL Emoji",        code: "sari_gulen",     img: "img/emoji-lol.jpg" },
  cheesy:   { name: "Cheesy Emoji",     code: "sari_disler",    img: "img/emoji-cheesy.jpg" },
  goofy:    { name: "Goofy Emoji",      code: "sari_dil",       img: "img/emoji-tongue.jpg" },
  smirk:    { name: "Smirk Emoji",      code: "sari_smirk",     img: "img/emoji-smirk.jpg" },
};

const PACKS = {
  1: { label: "Single Mask", amount: 1999, ship: { amount: 499, name: "Standard Shipping" } },
  2: { label: "Duo Pack (2 masks)", amount: 2999, ship: { amount: 0, name: "Free Shipping" } },
  5: { label: "5-Pack (5 masks)", amount: 6499, ship: { amount: 0, name: "Free Shipping" } },
};
const STOCK = {}; // faces with limited stock, e.g. { jack: 4 }

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Pricing: 1 mask $19.99 (+$4.99 shipping), 2 masks $29.99, 5 masks $64.99 (free shipping on packs).
export function buildParams({ pack, faces }, site) {
  const p = PACKS[pack];
  if (!p) throw new Error("Pick a pack.");
  if (!Array.isArray(faces) || faces.length !== Number(pack) || !faces.every((x) => FACES[x]))
    throw new Error(pack == 1 ? "Pick a face." : `Pick ${pack} faces.`);
  for (const [x, left] of Object.entries(STOCK))
    if (faces.filter((y) => y === x).length > left) throw new Error(`Only ${left} ${FACES[x].name} masks left.`);

  const n = faces.length;
  const tally = {};
  faces.forEach((x) => (tally[x] = (tally[x] || 0) + 1));
  const summary = Object.entries(tally).map(([x, k]) => FACES[x].name + (k > 1 ? ` x${k}` : "")).join(" + ");
  const codes = Object.entries(tally).map(([x, k]) => FACES[x].code + (k > 1 ? ` x${k}` : "")).join(" + ");
  const images = Object.keys(tally).slice(0, 8).map((x) => `${site}/${FACES[x].img}`);
  const ship = p.ship;

  const f = new URLSearchParams();
  f.append("mode", "payment");
  f.append("success_url", `${site}/thanks.html`);
  f.append("cancel_url", `${site}/#order`);
  let i = 0;
  const addLine = (name, amount, qty) => {
    f.append(`line_items[${i}][price_data][currency]`, "usd");
    f.append(`line_items[${i}][price_data][unit_amount]`, String(amount));
    f.append(`line_items[${i}][price_data][product_data][name]`, name);
    f.append(`line_items[${i}][price_data][product_data][description]`, `Faces: ${summary}`.slice(0, 480));
    images.forEach((u, j) => f.append(`line_items[${i}][price_data][product_data][images][${j}]`, u));
    f.append(`line_items[${i}][quantity]`, String(qty));
    i++;
  };
  addLine(`Face Off ${p.label}`, p.amount, 1);

  f.append("shipping_address_collection[allowed_countries][0]", "US");
  f.append("shipping_options[0][shipping_rate_data][type]", "fixed_amount");
  f.append("shipping_options[0][shipping_rate_data][display_name]", ship.name);
  f.append("shipping_options[0][shipping_rate_data][fixed_amount][amount]", String(ship.amount));
  f.append("shipping_options[0][shipping_rate_data][fixed_amount][currency]", "usd");
  f.append("shipping_options[0][shipping_rate_data][delivery_estimate][minimum][unit]", "business_day");
  f.append("shipping_options[0][shipping_rate_data][delivery_estimate][minimum][value]", "2");
  f.append("shipping_options[0][shipping_rate_data][delivery_estimate][maximum][unit]", "business_day");
  f.append("shipping_options[0][shipping_rate_data][delivery_estimate][maximum][value]", "5");
  f.append("phone_number_collection[enabled]", "true");
  // What shows up on the payment in the Stripe dashboard:
  const title = `Face Off – ${n} mask${n > 1 ? "s" : ""}: ${summary}`.slice(0, 480);
  f.append("payment_intent_data[description]", title);
  f.append("payment_intent_data[metadata][faces]", summary.slice(0, 480));
  f.append("payment_intent_data[metadata][supplier_codes]", codes.slice(0, 480));
  f.append("payment_intent_data[metadata][mask_count]", String(n));
  f.append("metadata[faces]", summary.slice(0, 480));
  return f;
}

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Use POST." });
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return json(500, { error: "Checkout isn't set up yet." });

  let body;
  try { body = await req.json(); } catch { return json(400, { error: "Bad request." }); }

  const site = (process.env.URL || new URL(req.url).origin).replace(/\/$/, "");
  let params;
  try { params = buildParams(body, site); } catch (e) { return json(400, { error: e.message }); }

  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params,
  });
  const d = await r.json();
  if (!r.ok) {
    console.error("Stripe error:", d.error?.message);
    return json(502, { error: "Checkout is unavailable right now." });
  }
  return json(200, { url: d.url });
};
