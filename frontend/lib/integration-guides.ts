// Mock content for the Integrations page. `{url}` is replaced with the seller's webhook URL.
export type L = { en: string; bn: string };
export type Guide = {
  id: string;
  name: string;
  tag: L;
  summary: L;
  minutes: number;
  chip: string; // tinted icon chip classes
  steps: { title: L; text: L }[];
  snippets?: { label: string; lang: string; code: string }[];
};

const BODY = `{
  "name": "Rahim Uddin",
  "phone": "01712345678",
  "address": "House 12, Road 4, Mirpur, Dhaka",
  "product": "Cotton panjabi",
  "price": 1200,
  "profit": 300
}`;

export const GUIDES: Guide[] = [
  {
    id: "shopify",
    name: "Shopify",
    tag: { en: "Store builder", bn: "স্টোর বিল্ডার" },
    summary: { en: "Send every new COD order from Shopify to CODGuard automatically.", bn: "Shopify-র প্রতিটি নতুন COD অর্ডার নিজে থেকেই CODGuard-এ পাঠান।" },
    minutes: 10,
    chip: "bg-emerald-500/15 text-emerald-500",
    steps: [
      { title: { en: "Open Shopify Flow", bn: "Shopify Flow খুলুন" }, text: { en: "In your Shopify admin go to Apps → Flow → Create workflow.", bn: "Shopify অ্যাডমিন থেকে Apps → Flow → Create workflow-এ যান।" } },
      { title: { en: "Pick the trigger", bn: "ট্রিগার বেছে নিন" }, text: { en: "Choose “Order created”, then add a condition: payment gateway is “Cash on Delivery”.", bn: "“Order created” বেছে নিন, তারপর শর্ত দিন: পেমেন্ট গেটওয়ে “Cash on Delivery”।" } },
      { title: { en: "Add a Send HTTP request action", bn: "Send HTTP request অ্যাকশন যোগ করুন" }, text: { en: "Method POST, paste your webhook URL, and set the body to the JSON below, filled from the order fields.", bn: "Method POST দিন, আপনার ওয়েবহুক URL বসান এবং নিচের JSON-টি অর্ডারের তথ্য দিয়ে বডিতে দিন।" } },
      { title: { en: "Turn the workflow on", bn: "ওয়ার্কফ্লো চালু করুন" }, text: { en: "Place a test order. It should appear in your Orders list within a few seconds.", bn: "একটি টেস্ট অর্ডার দিন। কয়েক সেকেন্ডের মধ্যে অর্ডার তালিকায় দেখা যাবে।" } },
    ],
    snippets: [{ label: "Request body", lang: "json", code: BODY }],
  },
  {
    id: "woocommerce",
    name: "WooCommerce",
    tag: { en: "WordPress plugin", bn: "WordPress প্লাগইন" },
    summary: { en: "Use a built-in WooCommerce webhook; no plugin to install.", bn: "WooCommerce-এর নিজস্ব ওয়েবহুক ব্যবহার করুন; আলাদা প্লাগইন লাগবে না।" },
    minutes: 5,
    chip: "bg-violet-500/15 text-violet-500",
    steps: [
      { title: { en: "Open Webhooks", bn: "Webhooks খুলুন" }, text: { en: "WooCommerce → Settings → Advanced → Webhooks → Add webhook.", bn: "WooCommerce → Settings → Advanced → Webhooks → Add webhook।" } },
      { title: { en: "Set topic and URL", bn: "টপিক ও URL দিন" }, text: { en: "Topic “Order created”, status Active, delivery URL = your webhook URL.", bn: "টপিক “Order created”, স্ট্যাটাস Active, ডেলিভারি URL = আপনার ওয়েবহুক URL।" } },
      { title: { en: "Map the fields", bn: "ফিল্ড মেলান" }, text: { en: "WooCommerce sends its own format, so use the small adapter below to forward the fields CODGuard expects.", bn: "WooCommerce নিজের ফরম্যাটে পাঠায়, তাই নিচের ছোট অ্যাডাপ্টার দিয়ে CODGuard-এর প্রয়োজনীয় ফিল্ড পাঠান।" } },
    ],
    snippets: [
      {
        label: "functions.php adapter",
        lang: "php",
        code: `add_action('woocommerce_new_order', function ($id) {
  $o = wc_get_order($id);
  if ($o->get_payment_method() !== 'cod') return;
  wp_remote_post('{url}', [
    'headers' => ['Content-Type' => 'application/json'],
    'body' => json_encode([
      'name'    => $o->get_formatted_billing_full_name(),
      'phone'   => $o->get_billing_phone(),
      'address' => $o->get_billing_address_1(),
      'product' => 'Order #' . $id,
      'price'   => (float) $o->get_total(),
      'profit'  => 0,
    ]),
  ]);
});`,
      },
    ],
  },
  {
    id: "sheets",
    name: "Google Sheets",
    tag: { en: "No-code via Zapier / Make", bn: "Zapier / Make দিয়ে, কোড ছাড়া" },
    summary: { en: "Orders typed into a sheet or form go to CODGuard on their own.", bn: "শিট বা ফর্মে তোলা অর্ডার নিজে থেকেই CODGuard-এ যায়।" },
    minutes: 8,
    chip: "bg-sky-500/15 text-sky-500",
    steps: [
      { title: { en: "Create the automation", bn: "অটোমেশন বানান" }, text: { en: "In Zapier or Make, trigger on “New spreadsheet row” in your orders sheet.", bn: "Zapier বা Make-এ আপনার অর্ডার শিটের “New spreadsheet row” কে ট্রিগার করুন।" } },
      { title: { en: "Add a Webhooks (POST) step", bn: "Webhooks (POST) ধাপ যোগ করুন" }, text: { en: "Paste your webhook URL, payload type JSON, and map each column to the fields below.", bn: "আপনার ওয়েবহুক URL বসান, পেলোড টাইপ JSON দিন এবং প্রতিটি কলাম নিচের ফিল্ডে মেলান।" } },
      { title: { en: "Keep column names stable", bn: "কলামের নাম বদলাবেন না" }, text: { en: "Renaming a column breaks the mapping, so edit the Zap if you rename one.", bn: "কলামের নাম বদলালে ম্যাপিং ভেঙে যায়, তাই বদলালে Zap-ও ঠিক করুন।" } },
    ],
    snippets: [{ label: "Fields to map", lang: "json", code: BODY }],
  },
  {
    id: "api",
    name: "Custom API",
    tag: { en: "Any website or app", bn: "যেকোনো ওয়েবসাইট বা অ্যাপ" },
    summary: { en: "One HTTP request from your own code. Works with any stack.", bn: "নিজের কোড থেকে একটি HTTP রিকোয়েস্ট। যেকোনো স্ট্যাকে চলে।" },
    minutes: 3,
    chip: "bg-amber-500/15 text-amber-500",
    steps: [
      { title: { en: "Send a POST", bn: "একটি POST পাঠান" }, text: { en: "POST JSON to your webhook URL whenever a COD order is placed. No auth header is needed; the token is in the URL.", bn: "COD অর্ডার হলেই আপনার ওয়েবহুক URL-এ JSON দিয়ে POST করুন। আলাদা auth হেডার লাগে না; টোকেন URL-এই আছে।" } },
      { title: { en: "Keep the URL secret", bn: "URL গোপন রাখুন" }, text: { en: "Anyone with the URL can add orders. Call it from your server, not from browser code.", bn: "URL যার কাছে আছে সে-ই অর্ডার যোগ করতে পারবে। সার্ভার থেকে কল করুন, ব্রাউজার কোড থেকে নয়।" } },
      { title: { en: "Read the response", bn: "রেসপন্স দেখুন" }, text: { en: "A 2xx response means the order was saved and scored. Retry on 5xx.", bn: "2xx রেসপন্স মানে অর্ডার সেভ ও স্কোর হয়েছে। 5xx হলে আবার চেষ্টা করুন।" } },
    ],
    snippets: [
      { label: "curl", lang: "bash", code: `curl -X POST '{url}' \\\n  -H 'Content-Type: application/json' \\\n  -d '${BODY.replace(/\n\s*/g, " ")}'` },
      {
        label: "Node.js",
        lang: "js",
        code: `await fetch("{url}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    name: "Rahim Uddin",
    phone: "01712345678",
    address: "House 12, Road 4, Mirpur, Dhaka",
    product: "Cotton panjabi",
    price: 1200,
    profit: 300,
  }),
});`,
      },
      {
        label: "Python",
        lang: "py",
        code: `import requests

requests.post("{url}", json={
    "name": "Rahim Uddin",
    "phone": "01712345678",
    "address": "House 12, Road 4, Mirpur, Dhaka",
    "product": "Cotton panjabi",
    "price": 1200,
    "profit": 300,
})`,
      },
    ],
  },
  {
    id: "facebook",
    name: "Facebook & WhatsApp",
    tag: { en: "Manual orders", bn: "ম্যানুয়াল অর্ডার" },
    summary: { en: "Orders that arrive in chat. Paste the message and let CODGuard read it.", bn: "চ্যাটে আসা অর্ডার। মেসেজ পেস্ট করুন, CODGuard পড়ে নেবে।" },
    minutes: 1,
    chip: "bg-rose-500/15 text-rose-500",
    steps: [
      { title: { en: "Copy the chat", bn: "চ্যাট কপি করুন" }, text: { en: "Copy the buyer’s message with their name, phone and address.", bn: "ক্রেতার নাম, ফোন ও ঠিকানাসহ মেসেজটি কপি করুন।" } },
      { title: { en: "Paste on New order", bn: "নতুন অর্ডারে পেস্ট করুন" }, text: { en: "Open New order, paste the text and CODGuard fills the fields for you to check.", bn: "নতুন অর্ডার খুলে লেখাটি পেস্ট করুন; CODGuard ফিল্ডগুলো ভরে দেবে, আপনি শুধু দেখে নেবেন।" } },
    ],
  },
];
