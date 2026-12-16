"use client";

import { useContext } from "react";

import { UserContext } from "@/app/(application)/authenticated";
import { can } from "@/lib/rights";

export function useKnowledgeWrite() {
  const user = useContext(UserContext)?.user;
  return !!user && can(user, { area: "knowledge", level: "write" });
}
