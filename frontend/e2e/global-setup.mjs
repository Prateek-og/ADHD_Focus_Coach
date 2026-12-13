// Clerk's official Playwright setup: fetches a Testing Token for the development instance,
// so sign-ins in the tests skip Clerk's bot check.
import { clerkSetup } from '@clerk/testing/playwright';
import { loadClerkEnv } from './helpers.mjs';

export default async function globalSetup() {
  if (!loadClerkEnv()) {
    throw new Error('The browser tests need the Clerk development keys (pk_test_/sk_test_) in frontend/.env.local.');
  }
  await clerkSetup();
}
