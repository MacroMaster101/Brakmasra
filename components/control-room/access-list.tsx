"use client";

import { Check } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { roleAccess } from "@/lib/role-access";
import type { MemberRole } from "@/lib/roles";

export function AccessList({ role }: { role: MemberRole }) {
  const { t } = useLanguage();
  return <ul className="cr-access">{roleAccess(role).map((item) => <li key={item}><Check aria-hidden="true" /><span>{t[item]}</span></li>)}</ul>;
}
