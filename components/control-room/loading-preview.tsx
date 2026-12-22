"use client";
import { RoundedSelect } from "@/components/control-room/rounded-select";
import { useState } from "react";
import Link from "next/link";
import { AboutLoadingState, CartLoadingState, CheckoutLoadingState, ContactLoadingState, DashboardLoadingState, HomeLoadingState, JournalLoadingState, ProductLoadingState, ShopLoadingState } from "@/components/loading-states";
const previews = { "Home": HomeLoadingState, "Shop grid": ShopLoadingState, "Product details": ProductLoadingState, "Cart": CartLoadingState, "Checkout": CheckoutLoadingState, "About": AboutLoadingState, "Journal": JournalLoadingState, "Contact": ContactLoadingState, "Dashboard data": DashboardLoadingState };
export function LoadingPreview() {
  const [selected, setSelected] = useState<keyof typeof previews>("Home");
  const Preview = previews[selected];
  return <section className="panel cms-manager"><header className="cms-heading"><div><Link href="/admin/site" className="cms-link">← Site setup</Link><h2>Loading states</h2><p>Every page shows an outline of its own layout while it loads. These previews do not delay the live website.</p></div></header><label className="cms-field"><span>Preview</span><RoundedSelect value={selected} onValueChange={(value) => setSelected(value as keyof typeof previews)}>{Object.keys(previews).map((name) => <option key={name}>{name}</option>)}</RoundedSelect></label><div className="loading-preview"><Preview /></div></section>;
}
