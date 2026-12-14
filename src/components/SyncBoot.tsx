"use client";

import { useEffect } from "react";
import { initCloudSync } from "@/lib/sync";

/** Starts cross-device sync once, on the first client render. */
export default function SyncBoot() {
  useEffect(() => {
    void initCloudSync();
  }, []);
  return null;
}
