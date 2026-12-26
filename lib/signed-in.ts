"use client";

import { createContext, useContext } from "react";

/** Whether to offer what only signed-in users can do; the API still checks */
export const SignedInContext = createContext(false);

export const useSignedIn = () => useContext(SignedInContext);
