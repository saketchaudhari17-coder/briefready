// 40 labelled vendor requests (Step 5): 5 per trade, realistic and messy (WhatsApp style, Hinglish, informal
// spelling, local units, partial dates, unclear prices, missing advance, contradictions).
// ALL SYNTHETIC: written for this test set. No real customer, business or person; names and places are made up.
// Labels were written by hand (AI-assisted, by Claude) and have NOT been reviewed by a second person.
//
// Each record:
//   id, trade                expected trade
//   request                  the client's message
//   facts: [field, quote]    details the client clearly settled, with their exact words (each quote occurs once).
//                            field = order-slip key (size, fabric, price...) or 'other' for a detail with no slip field.
//   open: [must-ask ids]     the trade's must-ask decisions the request leaves missing or unsettled (a careful
//                            vendor's reading; a decision that does not apply to this order is not listed)
//   units: [kind, quote]     unit and quantity problems: no_number, no_unit, range
//   terms: [ids]             risky order terms (price_later, pay_after, no_advance, free_delivery, unlimited_revisions, rush)
//   advanceMissing           true when the request says nothing at all about an advance or payment terms
//   contradiction            [quote, quote] when two statements conflict (never resolved automatically)
export const VENDOR_REQUESTS = [
  // ---------------------------------------------------------------- Printing / flex
  {
    id: 'V01', trade: 'printing',
    request: 'bhaiya flex chahiye dukaan ke liye 10x4 ft, star flex pe, design hum bhej denge whatsapp pe. kal shaam tak ready ho jaye toh best, rate baad mein final karenge',
    facts: [['size', '10x4 ft'], ['material', 'star flex'], ['design', 'design hum bhej denge']],
    open: ['quantity', 'delivery', 'handover', 'install'],
    units: [], terms: ['rush', 'price_later'], advanceMissing: true,
  },
  {
    id: 'V02', trade: 'printing',
    request: 'Need 500 visiting cards, 350 gsm matte, both sides print. Design attached in mail. Delivery to office by Friday pls',
    facts: [['quantity', '500 visiting cards'], ['material', '350 gsm matte'], ['other', 'both sides print'], ['design', 'Design attached'], ['handover', 'Delivery to office'], ['delivery_date', 'by Friday']],
    open: [],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V03', trade: 'printing',
    request: 'flex 20 chahiye party office ke bahar lagane ke liye, matter kal bhejunga, urgent hai bhai, lagwa bhi dena',
    facts: [['installation', 'lagwa bhi dena']],
    open: ['size', 'quantity', 'material', 'design', 'delivery'],
    units: [['no_unit', 'flex 20']], terms: ['rush'], advanceMissing: true,
  },
  {
    id: 'V04', trade: 'printing',
    request: 'Shaadi ke cards chahiye 300, sample wala design no 14 same, naam ki spelling baad mein confirm karenge. Diwali se pehle chahiye. Advance 2000 de diya hai.',
    facts: [['quantity', 'cards chahiye 300'], ['design', 'design no 14 same'], ['delivery_date', 'Diwali se pehle chahiye'], ['advance', 'Advance 2000 de diya hai']],
    open: ['material', 'size', 'handover'],
    units: [], terms: ['rush'], advanceMissing: false,
  },
  {
    id: 'V05', trade: 'printing',
    request: 'Sir 3 standee chahiye 6x3, aur 1000 pamphlet A4 size, art paper. Rate kitna hoga batao, design aapko banana hai. Pickup karenge Saturday ko.',
    facts: [['quantity', '3 standee'], ['quantity', '1000 pamphlet'], ['size', 'A4 size'], ['material', 'art paper'], ['design', 'design aapko banana hai'], ['handover', 'Pickup karenge'], ['delivery_date', 'Saturday ko']],
    open: ['size'],
    units: [['no_unit', '6x3']], terms: [], advanceMissing: true,
  },
  // ---------------------------------------------------------------- Tailor / boutique
  {
    id: 'V06', trade: 'tailor',
    request: 'Didi 2 blouse silwane hai, boat neck, fabric mere paas hai. Diwali se pehle chahiye. Naap purana wala use kar lena',
    facts: [['garment', '2 blouse'], ['design', 'boat neck'], ['fabric', 'fabric mere paas hai'], ['delivery_date', 'Diwali se pehle chahiye'], ['measurements', 'Naap purana wala use kar lena']],
    open: ['trial'],
    units: [], terms: ['rush'], advanceMissing: true,
  },
  {
    id: 'V07', trade: 'tailor',
    request: 'kurta pajama stitching for my son 12 years, cotton kapda aap hi arrange karo, simple design. kitne din lagenge? rate kya hoga',
    facts: [['garment', 'kurta pajama'], ['fabric', 'cotton kapda aap hi arrange karo']],
    open: ['measurements', 'style', 'trial', 'date'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V08', trade: 'tailor',
    request: 'Lehenga alteration, waist 2 inch tight karna hai aur length thodi kam. Shaadi 14 Dec ko hai, trial 10 tak ho jaye. Charges pehle bata dena',
    facts: [['garment', 'Lehenga alteration'], ['measurements', 'waist 2 inch tight karna hai'], ['trial_date', 'trial 10 tak ho jaye'], ['other', 'Shaadi 14 Dec ko hai']],
    open: ['measurements', 'date'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V09', trade: 'tailor',
    request: 'Need 5 school uniforms stitched, 2 shirt 3 pant, size same as last year, fabric school wala dukaan se le lena, by 1 June.',
    facts: [['garment', '5 school uniforms'], ['other', '2 shirt 3 pant'], ['measurements', 'size same as last year'], ['fabric', 'fabric school wala dukaan se le lena'], ['delivery_date', 'by 1 June']],
    open: [],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V10', trade: 'tailor',
    request: 'Bhaiya 3 kurti silai, kapda 2.5 meter each diya hai, sleeves full ya 3/4 abhi decide nahi kiya, 20 tareekh tak de dena, payment delivery pe',
    facts: [['garment', '3 kurti silai'], ['fabric', 'kapda 2.5 meter each diya hai'], ['delivery_date', '20 tareekh tak de dena'], ['payment_terms', 'payment delivery pe']],
    open: ['style', 'measurements', 'trial'],
    units: [], terms: ['pay_after'], advanceMissing: false,
  },
  // ---------------------------------------------------------------- Caterer / tiffin
  {
    id: 'V11', trade: 'caterer',
    request: 'Ghar pe pooja hai 15 Aug ko, 50 log ka khana chahiye, pure veg no onion garlic, puri sabzi halwa. Dopahar 1 baje serve karna. Rate per plate batao',
    facts: [['location', 'Ghar pe pooja hai'], ['date_time', '15 Aug ko'], ['guests', '50 log'], ['food_type', 'pure veg no onion garlic'], ['menu', 'puri sabzi halwa'], ['date_time', 'Dopahar 1 baje serve karna']],
    open: ['portion', 'service'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V12', trade: 'caterer',
    request: 'Tiffin service chahiye mere office ke liye, lunch only, Mon to Sat, 2 log ke liye, 1 month trial. Roti sabzi dal chawal basic. Monthly kitna?',
    facts: [['location', 'mere office ke liye'], ['other', 'lunch only'], ['tiffin_plan', 'Mon to Sat'], ['guests', '2 log'], ['tiffin_duration', '1 month trial'], ['menu', 'Roti sabzi dal chawal']],
    open: ['food_type', 'portion', 'date_time'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V13', trade: 'caterer',
    request: 'Engagement function 200-250 guests, veg + non veg both, buffet with 2 live counters, venue Royal Lawns, 22 Nov evening. Mummy bol rahi sirf veg rakhna. Advance 30% baaki function ke din',
    facts: [['service', 'buffet with 2 live counters'], ['location', 'venue Royal Lawns'], ['date_time', '22 Nov evening'], ['advance', 'Advance 30%'], ['payment_terms', 'baaki function ke din']],
    open: ['headcount', 'food_type', 'menu', 'portion'],
    units: [['range', '200-250 guests']], terms: [], advanceMissing: false,
    contradiction: ['veg + non veg both', 'sirf veg rakhna'],
  },
  {
    id: 'V14', trade: 'caterer',
    request: 'Birthday party ke liye catering chahiye, 40 bachche + 20 adults, snacks aur dinner. Jain food bhi chahiye kuch logo ke liye. Delivery only, serving hum kar lenge. Sunday ko',
    facts: [['guests', '40 bachche + 20 adults'], ['food_type', 'Jain food bhi chahiye kuch logo ke liye'], ['service', 'Delivery only, serving hum kar lenge']],
    open: ['menu', 'portion', 'location', 'date_time'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V15', trade: 'caterer',
    request: 'Satsang ke liye 500 logon ka bhojan, sirf satvik, dal baati churma. 3 March, 12 baje. Rate 180 per plate final, advance 20000 diya. Halwai team apni lana, bartan bhi',
    facts: [['guests', '500 logon'], ['food_type', 'sirf satvik'], ['menu', 'dal baati churma'], ['date_time', '3 March, 12 baje'], ['price', 'Rate 180 per plate final'], ['advance', 'advance 20000 diya'], ['service', 'Halwai team apni lana, bartan bhi']],
    open: ['portion', 'location'],
    units: [], terms: [], advanceMissing: false,
  },
  // ---------------------------------------------------------------- Decorator / event
  {
    id: 'V16', trade: 'decorator',
    request: 'Beti ka 1st birthday, balloon decoration ghar pe, pink aur white theme, backdrop with name, 12 Jan ko shaam 5 baje tak ready chahiye',
    facts: [['items', 'balloon decoration'], ['venue', 'ghar pe'], ['theme', 'pink aur white theme'], ['items', 'backdrop with name'], ['event_date', '12 Jan ko'], ['ready_time', 'shaam 5 baje tak ready chahiye']],
    open: ['space', 'takedown'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V17', trade: 'decorator',
    request: 'Shop opening ke liye flower decoration chahiye entrance pe, genda aur rose, ribbon cutting setup. Monday subah 9 baje opening hai. Budget 8-10k',
    facts: [['venue', 'Shop opening'], ['items', 'flower decoration chahiye entrance pe'], ['theme', 'genda aur rose'], ['items', 'ribbon cutting setup'], ['event_date', 'Monday'], ['ready_time', 'subah 9 baje opening hai']],
    open: ['space', 'takedown'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V18', trade: 'decorator',
    request: 'Shaadi ka mandap decoration, 20x30 ft area, marigold theme, haldi aur mehendi ke liye alag setup bhi. Dates 5-6 Feb. Sab kuch hatana bhi aapko hai. Rate baad mein dekh lenge',
    facts: [['items', 'mandap decoration'], ['space', '20x30 ft area'], ['theme', 'marigold theme'], ['items', 'haldi aur mehendi ke liye alag setup bhi'], ['event_date', 'Dates 5-6 Feb'], ['takedown', 'Sab kuch hatana bhi aapko hai']],
    open: ['venue', 'ready_time'],
    units: [], terms: ['price_later'], advanceMissing: true,
  },
  {
    id: 'V19', trade: 'decorator',
    request: 'office diwali party decor chahiye, kuch acha sa, lights aur rangoli. kal tak ho jana chahiye urgent',
    facts: [['venue', 'office'], ['items', 'lights aur rangoli']],
    open: ['theme', 'space', 'event_date', 'takedown'],
    units: [], terms: ['rush'], advanceMissing: true,
  },
  {
    id: 'V20', trade: 'decorator',
    request: 'Need a stage backdrop for annual function at school auditorium, 16 by 8 feet, blue gold theme, setup by 4 pm on 28th, remove same night. Unlimited changes in design till we like it',
    facts: [['items', 'stage backdrop'], ['venue', 'school auditorium'], ['space', '16 by 8 feet'], ['theme', 'blue gold theme'], ['ready_time', 'setup by 4 pm'], ['event_date', 'on 28th'], ['takedown', 'remove same night']],
    open: [],
    units: [], terms: ['unlimited_revisions'], advanceMissing: true,
  },
  // ---------------------------------------------------------------- Carpenter / interior
  {
    id: 'V21', trade: 'carpenter',
    request: 'Bedroom mein wardrobe banana hai 7 ft height, 6 ft width, sliding door, ply marine wala, laminate finish. Material aap hi lana. Kab start kar sakte ho?',
    facts: [['work', 'wardrobe banana hai'], ['measurements', '7 ft height, 6 ft width'], ['hardware', 'sliding door'], ['material', 'ply marine wala'], ['finish', 'laminate finish'], ['material_supply', 'Material aap hi lana']],
    open: ['dimensions', 'timeline', 'install'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V22', trade: 'carpenter',
    request: 'Kitchen modular karwana hai L shape, approx 10 running feet, granite top already hai. Budget 1.5 lakh tak. Diwali se pehle khatam hona chahiye',
    facts: [['work', 'Kitchen modular karwana hai L shape'], ['other', 'granite top already hai'], ['price', 'Budget 1.5 lakh tak'], ['finish_date', 'Diwali se pehle khatam hona chahiye']],
    open: ['dimensions', 'material', 'finish', 'hardware', 'material_supply', 'install'],
    units: [['range', 'approx 10 running feet']], terms: ['rush'], advanceMissing: true,
  },
  {
    id: 'V23', trade: 'carpenter',
    request: 'carpenter bhaiya ek study table aur 2 bookshelf chahiye, size aap aake naap lo, sheesham ya teak koi bhi, polish wala finish. Labour + material dono aapka. 15 din mein',
    facts: [['work', 'ek study table aur 2 bookshelf'], ['finish', 'polish wala finish'], ['material_supply', 'Labour + material dono aapka'], ['finish_date', '15 din mein']],
    open: ['dimensions', 'material', 'hardware', 'install'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V24', trade: 'carpenter',
    request: 'Need TV unit 6 feet, wall mounted, white laminate, soft close drawers 2. I will provide the plywood. Install at Baner flat on weekend. Wall pe sirf 5 feet jagah hai.',
    facts: [['work', 'Need TV unit'], ['other', 'wall mounted'], ['finish', 'white laminate'], ['hardware', 'soft close drawers 2'], ['material_supply', 'I will provide the plywood'], ['installation', 'Install at Baner flat'], ['finish_date', 'on weekend']],
    open: ['dimensions'],
    units: [], terms: [], advanceMissing: true,
    contradiction: ['6 feet', 'sirf 5 feet jagah hai'],
  },
  {
    id: 'V25', trade: 'carpenter',
    request: 'false ceiling karwana hai hall mein around 250-300 sq ft, gypsum, cove lights ke saath. Payment kaam ke baad. Rate per sq ft batao.',
    facts: [['work', 'false ceiling karwana hai'], ['material', 'gypsum'], ['other', 'cove lights ke saath']],
    open: ['dimensions', 'finish', 'timeline', 'material_supply', 'install'],
    units: [['range', 'around 250-300 sq ft']], terms: ['pay_after'], advanceMissing: false,
  },
  // ---------------------------------------------------------------- Garage / repair
  {
    id: 'V26', trade: 'garage',
    request: 'Activa ka service karna hai, 6000 km ho gaye, brake bhi tight karna. Kal shaam tak chahiye. Genuine oil hi daalna',
    facts: [['vehicle', 'Activa'], ['problem', 'service karna hai'], ['other', '6000 km ho gaye'], ['problem', 'brake bhi tight karna'], ['ready_date', 'Kal shaam tak chahiye'], ['parts', 'Genuine oil hi daalna']],
    open: ['budget', 'estimate', 'pickup'],
    units: [], terms: ['rush'], advanceMissing: true,
  },
  {
    id: 'V27', trade: 'garage',
    request: 'Swift 2017 diesel, AC cooling nahi kar raha aur clutch hard hai. Pickup kar lo ghar se, estimate pehle bhejna phir kaam shuru',
    facts: [['vehicle', 'Swift 2017 diesel'], ['problem', 'AC cooling nahi kar raha aur clutch hard hai'], ['pickup', 'Pickup kar lo ghar se'], ['approval', 'estimate pehle bhejna phir kaam shuru']],
    open: ['parts', 'budget', 'ready_date'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V28', trade: 'garage',
    request: 'Gaadi ka accident hua hai thoda, bumper aur headlight change, denting painting. Insurance claim hoga. Kitna time lagega? Local parts chalega agar sasta ho',
    facts: [['problem', 'bumper aur headlight change, denting painting'], ['other', 'Insurance claim hoga']],
    open: ['vehicle', 'parts', 'budget', 'estimate', 'pickup', 'ready_date'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V29', trade: 'garage',
    request: 'Bullet ki chain aur sprocket set badalna hai, company ka hi lagana. 2500 tak budget. Kal subah 10 baje chhod dunga, shaam ko le jaunga',
    facts: [['vehicle', 'Bullet'], ['problem', 'chain aur sprocket set badalna hai'], ['parts', 'company ka hi lagana'], ['budget', '2500 tak budget'], ['pickup', 'Kal subah 10 baje chhod dunga'], ['ready_date', 'shaam ko le jaunga']],
    open: ['estimate'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V30', trade: 'garage',
    request: 'need full service for my i20, 45000 km, also wheel alignment and balancing. please call before replacing anything. can you do pickup and drop? by saturday',
    facts: [['problem', 'full service'], ['vehicle', 'i20'], ['other', '45000 km'], ['problem', 'wheel alignment and balancing'], ['approval', 'please call before replacing anything'], ['ready_date', 'by saturday']],
    open: ['parts', 'budget', 'pickup'],
    units: [], terms: [], advanceMissing: true,
  },
  // ---------------------------------------------------------------- Photographer / videographer
  {
    id: 'V31', trade: 'photographer',
    request: 'Shaadi ke liye photographer chahiye, 2 din ka function, candid + traditional, album 40 pages, highlight video bhi. Date 8-9 Dec, venue Hotel Shivaji Palace. Budget 80k',
    facts: [['coverage', '2 din ka function'], ['other', 'candid + traditional'], ['album', 'album 40 pages'], ['video', 'highlight video bhi'], ['shoot_date', 'Date 8-9 Dec'], ['location', 'venue Hotel Shivaji Palace'], ['price', 'Budget 80k']],
    open: ['deliverables', 'crew', 'delivery', 'raw'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V32', trade: 'photographer',
    request: 'baby shoot karwana hai ghar pe, 2 ghante, 30 edited photos chahiye soft copy. Kab tak milegi photos? Raw bhi dena',
    facts: [['location', 'ghar pe'], ['coverage', '2 ghante'], ['photos', '30 edited photos chahiye soft copy'], ['raw', 'Raw bhi dena']],
    open: ['shoot_date', 'delivery'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V33', trade: 'photographer',
    request: 'Product photography for our clothing brand, 50 products, white background + 10 model shots, edited files in 7 days. Studio aapka. Rate per product?',
    facts: [['other', '50 products'], ['other', 'white background + 10 model shots'], ['delivery_date', 'edited files in 7 days'], ['location', 'Studio aapka']],
    open: ['shoot_date', 'deliverables'],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V34', trade: 'photographer',
    request: 'Engagement ceremony 17 Jan, sirf 4 hours, 1 photographer + 1 videographer, all raw photos pen drive mein, reels 2-3 instagram ke liye. Advance kitna?',
    facts: [['shoot_date', 'Engagement ceremony 17 Jan'], ['coverage', 'sirf 4 hours'], ['crew', '1 photographer + 1 videographer'], ['raw', 'all raw photos pen drive mein']],
    open: ['location', 'deliverables', 'video', 'delivery', 'album'],
    units: [], terms: [], advanceMissing: false,
  },
  {
    id: 'V35', trade: 'photographer',
    request: 'Need videographer for corporate event, Pune, full day, 1 highlight film 3-4 min + full raw footage. 2 cameras. Delivery within 10 days. Payment after delivery as per company policy.',
    facts: [['coverage', 'full day'], ['raw', 'full raw footage'], ['crew', '2 cameras'], ['delivery_date', 'Delivery within 10 days']],
    open: ['shoot_date', 'location', 'video'],
    units: [], terms: ['pay_after'], advanceMissing: false,
  },
  // ---------------------------------------------------------------- Bakery / cake
  {
    id: 'V36', trade: 'bakery',
    request: 'Beta ka birthday hai, 1 kg chocolate truffle cake chahiye, eggless, upar "Happy Birthday Aarav" likhna. Saturday shaam 6 baje pickup',
    facts: [['weight', '1 kg'], ['flavour', 'chocolate truffle'], ['egg', 'eggless'], ['design', 'upar "Happy Birthday Aarav" likhna'], ['date_time', 'Saturday shaam 6 baje'], ['handover', 'pickup']],
    open: [],
    units: [], terms: [], advanceMissing: true,
  },
  {
    id: 'V37', trade: 'bakery',
    request: 'Need 2 dozen cupcakes, vanilla and red velvet mix, for office party friday 4pm, deliver to Hinjewadi phase 1. Free delivery hai na?',
    facts: [['weight', '2 dozen cupcakes'], ['flavour', 'vanilla and red velvet mix'], ['date_time', 'friday 4pm'], ['handover', 'deliver to Hinjewadi phase 1']],
    open: ['egg', 'design', 'allergens'],
    units: [], terms: ['free_delivery'], advanceMissing: true,
  },
  {
    id: 'V38', trade: 'bakery',
    request: 'Shaadi ke liye 3 tier cake, approx 5-6 kg, white fondant with gold, flavour abhi decide karenge. 20 Feb delivery venue pe. Rate baad mein batana',
    facts: [['other', '3 tier cake'], ['design', 'white fondant with gold'], ['date_time', '20 Feb'], ['handover', 'delivery venue pe']],
    open: ['weight', 'flavour', 'egg', 'allergens'],
    units: [['range', 'approx 5-6 kg']], terms: ['price_later'], advanceMissing: true,
  },
  {
    id: 'V39', trade: 'bakery',
    request: 'mujhe kal ke liye cake chahiye urgent, half kg, pineapple, koi design nahi simple. ghar pe deliver kar dena, payment cash on delivery',
    facts: [['weight', 'half kg'], ['flavour', 'pineapple'], ['design', 'koi design nahi simple'], ['handover', 'ghar pe deliver kar dena'], ['payment_terms', 'payment cash on delivery']],
    open: ['egg', 'date_time', 'allergens'],
    units: [], terms: ['rush'], advanceMissing: false,
  },
  {
    id: 'V40', trade: 'bakery',
    request: 'Bakery wale bhaiya, 50 pieces brownie aur 50 cookies, nut free please kyunki kuch bachchon ko allergy hai. School event 14 Nov, subah 8 baje tak. Advance aaj bhej dunga GPay se',
    facts: [['weight', '50 pieces brownie aur 50 cookies'], ['allergens', 'nut free please'], ['date_time', '14 Nov, subah 8 baje tak'], ['advance', 'Advance aaj bhej dunga GPay se']],
    open: ['flavour', 'egg', 'pickup'],
    units: [], terms: [], advanceMissing: false,
  },
];

// Requests that are NOT vendor orders: no trade may activate on them.
export const NON_VENDOR_REQUESTS = [
  'Build a modern website quickly.',
  'Hi! We are a small bakery and we need a new website: a menu page, an online order form and a gallery of our cakes.',
  'Need a 60-second Instagram reel for our brand launch, usage rights for 3 months.',
  'Logo and brand guidelines for a fintech startup, 3 concepts, by next Friday.',
  'Edit my YouTube video, 12 minutes, add subtitles and a thumbnail.',
  'Kal office mein meeting hai, presentation ready karni hai 10 slides ki.',
];
