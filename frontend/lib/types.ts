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

export type OrderEvent = {
  type:
    | "created"
    | "assessed"
    | "decided"
    | "overridden"
    | "call_started"
    | "call_ended"
    | "advance_requested"
    | "advance_paid"
    | "shipped"
    | "outcome"
    | "cancelled";
  at: string | null;
  detail: string | null;
};

export type DuplicateRef = {
  id: number;
  status: OrderStatus;
  created_at: string;
};

export type Order = {
  id: number;
  source: "paste" | "form" | "csv" | "webhook";
  status: OrderStatus;
  buyer: {
    id: number;
    name: string;
    phone_masked: string;
    prior_delivered: number;
    prior_returns: number;
    blocked_by_seller: boolean;
  };
  product: string;
  quantity: number;
  price: number;
  profit: number;
  address_raw: string;
  district: string | null;
  thana: string | null;
  is_control: boolean;
  /** The seller's first choice. Also set for control orders, whose assessment is hidden. */
  final_action: Action | null;
  /** Always null for control orders. */
  assessment: Assessment | null;
  latest_call: null | {
    mode: "web" | "phone" | "chat";
    status: string;
    outcome: "confirmed" | "cancelled" | "wrong_address" | "no_answer" | "unclear" | null;
    corrected_address: string | null;
  };
  call_count: number;
  events: OrderEvent[];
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
  duplicate_of: DuplicateRef | null;
};

export type Me = {
  user: { id: number; email: string };
  seller: { id: number; shop_name: string } | null;
  demo_mode: boolean;
  phone_calls_enabled: boolean;
};

export type SellerSettings = { shop_name: string; advance_amount: number };

export type Summary = {
  orders: number;
  delivered: number;
  returned: number;
  return_rate: number;
  control_return_rate: number | null;
  est_saved: number;
  est_saved_method: "control" | "expected";
  actions: Record<Action, number>;
  overrides: number;
  advance_by_district: { district: string; asked: number; total: number }[];
};

export type FullSettings = SellerSettings & {
  default_margin: number;
  return_cost: number;
  call_cost: number;
  p_confirm_default: number;
  p_return_after_call: number;
  p_pay_advance_default: number;
  p_return_after_adv: number;
  uncertain_band: number;
  control_share: number;
  webhook_token: string;
  learned: {
    a: number | null;
    p_c: number | null;
    b: number | null;
    p_a: number | null;
    n: { a: number; p_c: number; b: number; p_a: number };
    min_n: number;
  };
};
