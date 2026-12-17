"""Demo constants shared by seed_demo, the API and the frontend's Sample A/B/C buttons."""

DEMO_EMAIL = "demo@codguard.app"
DEMO_PASSWORD = "codguard-demo-2026"
DEMO_SHOP = "Nusrat's Closet"

# Samples A, B, C from the project document. The frontend's sample buttons must use these chats.
SAMPLES = {
    "A": {
        "phone": "01711000001",
        "chat": (
            "Buyer: আপু, নীল সালোয়ার কামিজটা ১৮০০ টাকায় নিব।\n"
            "Buyer: ঠিক আছে, অর্ডার কনফার্ম করেন।\n"
            "Buyer: নাম ফারজানা ইয়াসমিন, ফোন 01711000001।\n"
            "Buyer: ঠিকানা: বাড়ি ২৭, রোড ৪, ধানমন্ডি, ঢাকা।"
        ),
    },
    "B": {
        "phone": "01811000002",
        "chat": (
            "Buyer: bhai ei panjabi ta koto?\n"
            "Buyer: 1500 tk ektu beshi hoye jay, thik ache dekhi.\n"
            "Buyer: nam Rasel, number 01811000002.\n"
            "Buyer: address bogura, bazar er kache."
        ),
    },
    "C": {
        "phone": "01911000003",
        "chat": (
            "Buyer: I want the leather handbag for 3500 taka.\n"
            "Buyer: Okay, confirm it.\n"
            "Buyer: Name: Kamrul Islam. Phone: 01911000003.\n"
            "Buyer: Address: Agrabad, Chattogram."
        ),
    },
}

# These phones are never put in the control group while DEMO_MODE is on,
# so the live demo always shows a recommendation.
SAMPLE_PHONES = {s["phone"] for s in SAMPLES.values()}
