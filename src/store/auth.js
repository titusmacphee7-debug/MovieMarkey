// Signing in and out. v1 (a Claude artifact): Claude signs people in, so there's
// nothing to do here. The v2 build swaps this file for auth-v2.js (see build.mjs).
export const auth = {
  available: false,
  signIn: async () => {},
  signOut: async () => {},
  deleteAccount: async () => {},
};
