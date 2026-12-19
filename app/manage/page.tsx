"use client";

import { useEffect } from "react";
import { loadAgents } from "@/lib/store";

export default function ManageRedirect() {
  useEffect(() => {
    const list = loadAgents();
    window.location.replace(list.length > 0 ? `/agents/${list[0].address}` : "/new");
  }, []);
  return null;
}
