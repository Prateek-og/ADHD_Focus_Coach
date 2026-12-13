import AppProvider from '@/components/app/AppProvider';
import SoundProvider from '@/components/sound/SoundProvider';

/** Every signed-in screen shares one load of the account and its tasks (and the child's sounds). */
export default function SignedInLayout({ children }) {
  return <AppProvider><SoundProvider>{children}</SoundProvider></AppProvider>;
}
