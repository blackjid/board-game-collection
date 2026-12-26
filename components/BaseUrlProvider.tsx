"use client";

import { createContext, useContext } from "react";

const BaseUrlContext = createContext("");

export function BaseUrlProvider({
  value,
  children,
}: {
  value: string;
  children: React.ReactNode;
}) {
  return <BaseUrlContext.Provider value={value}>{children}</BaseUrlContext.Provider>;
}

/** The configured public URL, "" when there is none */
export const useBaseUrl = () => useContext(BaseUrlContext);
