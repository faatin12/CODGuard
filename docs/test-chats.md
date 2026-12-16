# Test Chats – OpenRouter Extraction & Staging

Fake chats for the OpenRouter extraction check and staging tests. All names and phone numbers are made up.

## A — Complete information

### A1 — Bangla

```
Buyer: ভাই, পাঞ্জাবিটা ভালো লাগছে। ১২০০ টাকা হলে আমি নিব।
Buyer: অর্ডার করতে যা যা লাগবে বলেন।
Buyer: নাম রাকিব হাসান, মোবাইল 01712345678।
Buyer: ঠিকানা বাড়ি ১২, রোড ৫, ধানমন্ডি, ঢাকা।
```

**Expected:** Name: Rakib Hasan | Phone: 01712345678 | Price: 1200 | Full address.

### A2 — English

```
Buyer: Hi, I'd like to order the black backpack. Can you do 1500 tk?
Buyer: Okay, I'll take it.
Buyer: Name: Tanvir Ahmed. Phone: 01912345678.
Buyer: Address: House 8, Road 3, Sector 7, Uttara, Dhaka.
```

**Expected:** Price: 1500 | Full address | Name and phone extracted.

### A3 — Banglish

```
Buyer: bhai sharee ta onek sundor, 2500 tk hole nibo.
Buyer: order confirm koren.
Buyer: Amar nam Nusrat, number 01812-345678.
Buyer: Address mirpur 10, block C, road 4, dhaka.
```

**Expected:** Phone: 01812345678 (remove dash) | Price: 2500 | Full address.

### A4 — Bangla

```
Buyer: ভাই, শার্টটা কি ৮৫০ টাকায় দেওয়া যাবে? নিলে আজকেই অর্ডার করব।
Buyer: আচ্ছা ঠিক আছে, ৮৫০ টাকাতেই দেন।
Buyer: নাম ইমরান হোসেন, নাম্বার ০১৭২২৩৩৪৪৫৫।
Buyer: ঠিকানা: বাড়ি ৫, লেন ২, বাড্ডা, ঢাকা।
```

**Expected:** Price: 850 | Accepted: yes | Full address | Bangla digits normalized.

### A5 — English

```
Buyer: Is the blue water bottle still available?
Buyer: Great, I'll take two for 600 each.
Buyer: My name is Arif Khan. You can reach me at 01612345678.
Buyer: Flat 3B, House 21, Mohammadpur, Dhaka.
```

**Expected:** Quantity: 2 | Unit price: 600 | Name and phone | Full address.

### A6 — Banglish

```
Buyer: bhai ei watch ta 1800 tk hole nibo.
Buyer: delivery charge alada naki?
Buyer: thik ache, total ja hoy dibo. Amar nam Sakib.
Buyer: number 01812345678, address: house 9, road 2, khilgaon, dhaka.
```

**Expected:** Price: 1800 | Name: Sakib | Phone: 01812345678 | Full address.

### A7 — Bangla

```
Buyer: আপু, তিনটা টি-শার্ট নিব। সব মিলিয়ে ১৫০০ টাকা হবে?
Buyer: হ্যাঁ, তাহলে অর্ডারটা দিয়ে দেন।
Buyer: নাম মেহজাবিন আক্তার, ফোন ০১৯১২৩৪৫৬৭৮।
Buyer: বাসা ১৪, রোড ৭, সেকশন ১০, মিরপুর, ঢাকা।
```

**Expected:** Quantity: 3 | Total price: 1500 | Full address.

### A8 — English

```
Buyer: Hello! I'd like to get the brown wallet for 950 taka.
Buyer: Yes, that price works for me.
Buyer: Name: Fahim Rahman. Phone: +880 1712 345678.
Buyer: Address: House 6, Road 11, Banani, Dhaka.
```

**Expected:** Price: 950 | Phone normalized: 01712345678 | Full address.

## B — Unclear or missing address

### B1 — Bangla

```
Buyer: জুতাটা নিব ভাই, ৯০০ টাকা তো ফাইনাল?
Buyer: আমি কুমিল্লায় থাকি, মেইন রোডের কাছেই।
Buyer: নাম সুমন, মোবাইল ০১৭৭৭৭৭৭৭০০।
```

**Expected:** Phone: 01777777700 | Address: Weak/incomplete | Needs clarification.

### B2 — Banglish

```
Buyer: bhai 3 ta tshirt order korbo, total 1800 tk.
Buyer: number 01611223344
Buyer: address pore dibo, ekhon order ta note kore rakhen.
```

**Expected:** Quantity: 3 | Price: 1800 | Phone: 01611223344 | Address: Missing | Seller must fill address.

### B3 — English

```
Buyer: I'll take the headphones for 2200 taka.
Buyer: My name is Rashed. Number is 01899887766.
Buyer: I live somewhere around Mirpur DOHS, near the main gate.
```

**Expected:** Price: 2200 | Address: Weak | Ask for house/road details.

### B4 — Bangla

```
Buyer: ভাই ব্যাগটা নিব। ১৩০০ টাকা হলে দেন।
Buyer: আমার নাম নাঈম, ফোন ০১৫১২৩৪৫৬৭৮।
Buyer: বাসা মোহাম্মদপুরের দিকে, বসিলা রোডের পাশে।
```

**Expected:** Price: 1300 | Address: Incomplete | Needs exact house/road.

### B5 — Banglish

```
Buyer: apu dress ta nibo, 1600 tk final?
Buyer: name Tania, phone 017 1234 5678.
Buyer: address ta pore dibo, age price confirm koren.
```

**Expected:** Price: 1600 | Phone normalized: 01712345678 | Address: Missing.

### B6 — English

```
Buyer: Okay, I'll buy the shoes for 1450.
Buyer: Name: Shuvo. Contact: +88 1911 223344.
Buyer: Location is near Chittagong University, but I don't remember the exact road name.
```

**Expected:** Price: 1450 | Phone normalized: 01911223344 | Address: Weak | Clarification needed.

## C — Hesitant buyer / delayed decision

### C1 — Bangla

```
Buyer: দামটা একটু বেশি মনে হচ্ছে ভাই, আরেকটু কমানো যাবে?
Buyer: ১২০০ হলে ভালো হতো।
Buyer: আচ্ছা আজকে আর নিচ্ছি না, পরে জানাব।
Buyer: নাম ফারহানা, 01555667788।
```

**Expected:** Hesitant: yes | Delay: yes | Accepted price: no.

### C2 — English

```
Buyer: Is 1200 your final price?
Buyer: Okay, 1200 is fine. Please send it as soon as possible.
Buyer: Rafi, 01311223344.
Buyer: Address: Sylhet, Zindabazar.
```

**Expected:** Accepted price: yes | Hesitant: no | Phone and address extracted.

### C3 — Banglish

```
Buyer: bhai 2000 tk ektu beshi hoye jacche na?
Buyer: 1700 hole ekhon e nitam.
Buyer: accha thak, family er sathe kotha bole pore janabo.
Buyer: name Rumi, number 01811223344.
```

**Expected:** Hesitant: yes | Delay: yes | Accepted price: no.

### C4 — Bangla

```
Buyer: আপু, ড্রেসটা খুব পছন্দ হয়েছে কিন্তু বাজেট একটু কম।
Buyer: ১৫০০ টাকায় হলে এখনই নিতাম।
Buyer: একটু চিন্তা করে জানাচ্ছি।
Buyer: নাম: সাদিয়া, মোবাইল: ০১৯৮৮৭৭৬৬৫৫।
```

**Expected:** Hesitant: yes | Delay: yes | Accepted price: no.

### C5 — English

```
Buyer: I really like the product, but 2800 is a little over my budget.
Buyer: Can you give me a small discount?
Buyer: Let me think about it. I'll get back to you tomorrow.
Buyer: Name: Adnan. Phone: 01799887766.
```

**Expected:** Hesitant: yes | Delay: yes | Accepted price: no.

### C6 — Banglish

```
Buyer: bhai product ta nite chai but ekhon taka ektu short.
Buyer: 1000 tk hole amar jonno easy hoto.
Buyer: ekhon confirm korte parchi na, salary pele knock dibo.
Buyer: nam Jannat, phone +880 1812 334455.
```

**Expected:** Hesitant: yes | Delay: yes | Accepted price: no | Phone: 01812334455.

## Additional edge-case chats

These are useful for checking phone-number normalization and multiple-number extraction.

### E1 — Extra spaces in phone

```
Buyer: ভাই, পাঞ্জাবিটা ১৪০০ টাকায় নিব।
Buyer: নাম: হাসান মাহমুদ।
Buyer: ফোন 017  123  45678
Buyer: ঠিকানা: বাড়ি ৮, রোড ৬, উত্তরা, ঢাকা।
```

**Expected:** Phone: 01712345678 | Price: 1400.

### E2 — +88 prefix

```
Buyer: apu bag ta 950 tk hole nibo.
Buyer: Name: Mitu Akter.
Buyer: Contact: +88 1712-998877
Buyer: address: house 4, road 9, rampura, dhaka.
```

**Expected:** Phone: 01712998877 | Price: 950.

### E3 — Two phone numbers

```
Buyer: ভাই, ঘড়িটা ১৬০০ টাকা হলে অর্ডার করব।
Buyer: নাম: তানভীর ইসলাম।
Buyer: আমার নাম্বার 01712345678, আর বিকল্প নাম্বার 01987654321।
Buyer: ঠিকানা: বাড়ি ১০, রোড ৩, মিরপুর ২, ঢাকা।
```

**Expected:** Primary phone: 01712345678 | Secondary phone: 01987654321 | Price: 1600.

### E4 — Bangla digits and two numbers

```
Buyer: ভাই, ব্যাগটা ১১০০ টাকায় দেন।
Buyer: নাম রিফাত।
Buyer: ফোন ০১৮১২৩৪৫৬৭৮, আরেকটা নাম্বার ০১৯১২৩৪৫৬৭৮।
Buyer: ঠিকানা: বাড়ি ৭, রোড ৪, যাত্রাবাড়ী, ঢাকা।
```

**Expected:** Both phones normalized | Price: 1100 | Full address.