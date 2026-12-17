// Written by hand to match docs/integration/api-contract.md.

export type Action = "ship" | "call" | "advance";
export type RiskLevel = "low" | "medium" | "high";
export type OrderStatus =
  | "new"
  | "assessed"
  | "calling"
  | "awaiting_advance"
  | "shipped"
  | "delivered"
  | "returned"
  | "cancelled";

export type Assessment = {
  p_return: number;
  risk_level: RiskLevel;
  ev: Record<Action, number>;
  recommended: Action;
  uncertain: boolean;
  reasons: { code: string; bn: string; en: string }[];
  final_action: Action | null;
  overridden: boolean;
};

export type Order = {
  id: number;
  source: "paste" | "form" | "csv" | "webhook";
  status: OrderStatus;
  buyer: { name: string; phone_masked: string; prior_delivered: number; prior_returns: number };
  product: string;
  quantity: number;
  price: number;
  profit: number;
  address_raw: string;
  district: string | null;
  thana: string | null;
  is_control: boolean;
  /** Always null for control orders. */
  assessment: Assessment | null;
  latest_call: null | {
    mode: "web" | "phone";
    status: string;
    outcome: "confirmed" | "cancelled" | "wrong_address" | "no_answer" | "unclear" | null;
    corrected_address: string | null;
  };
  advance_payment_id: string | null;
  created_at: string;
};

export type Page<T> = { count: number; next: string | null; previous: string | null; results: T[] };

export type Extracted = {
  fields: {
    name: string;
    phone: string;
    address: string;
    product: string;
    price: number | null;
    quantity: number;
  };
  missing: ("name" | "phone" | "address" | "product" | "price")[];
  other_phones: string[];
  address_quality: { score: number; weak: boolean; district: string | null; thana: string | null };
  llm_used: boolean;
};

export type Me = {
  user: { id: number; email: string };
  seller: { id: number; shop_name: string } | null;
  demo_mode: boolean;
  phone_calls_enabled: boolean;
};

export type SellerSettings = { shop_name: string; advance_amount: number };
