import AppProvider from '@/components/app/AppProvider';

/** Every signed-in screen shares one load of the account and its tasks. */
export default function SignedInLayout({ children }) {
  return <AppProvider>{children}</AppProvider>;
}
