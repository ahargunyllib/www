import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/react";

import { API_URL } from "./api";

export const authClient = createAuthClient({
  baseURL: API_URL,
  fetchOptions: { credentials: "include" },
  // On /connect, sends the signed OAuth request in the page's query along with sign-in and consent.
  plugins: [oauthProviderClient()],
});
