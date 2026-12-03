"use client";

import * as React from "react";

import {
  DEFAULT_APPEARANCE,
  getAppearance,
  subscribeAppearance,
} from "@/lib/appearance.mjs";

export function useAppearance() {
  const [pref, setPref] = React.useState(DEFAULT_APPEARANCE);

  React.useEffect(() => {
    setPref(getAppearance());
    const unsub = subscribeAppearance(() => setPref(getAppearance()));
    return () => {
      unsub();
    };
  }, []);

  return pref;
}
