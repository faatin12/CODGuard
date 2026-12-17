// Same text as backend/core/demo.py. The demo history depends on these phone numbers, so keep both in step.

export const SAMPLES = {
  A: `Buyer: আপু, নীল সালোয়ার কামিজটা ১৮০০ টাকায় নিব।
Buyer: ঠিক আছে, অর্ডার কনফার্ম করেন।
Buyer: নাম ফারজানা ইয়াসমিন, ফোন 01711000001।
Buyer: ঠিকানা: বাড়ি ২৭, রোড ৪, ধানমন্ডি, ঢাকা।`,
  B: `Buyer: bhai ei panjabi ta koto?
Buyer: thik ache, 1500 tk te nibo.
Buyer: nam Rasel, number 01811000002.
Buyer: address bogura, bazar er kache.`,
  C: `Buyer: I want the leather handbag for 3500 taka.
Buyer: Okay, confirm it.
Buyer: Name: Kamrul Islam. Phone: 01911000003.
Buyer: Address: Agrabad, Chattogram.`,
} as const;
