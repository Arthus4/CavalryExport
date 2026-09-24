export const meta = {
  title: 'Session expired',
  viewport: 'mobile',
  description: 'Session expired — écran existant avec données fictives, sans accès au compte.',
};
import SignIn from '../cavalry/sign-in';
import Toast from '../../../src/Toast';
export default function Frame() {
  return (
    <>
      <SignIn />
      <Toast message="Your session expired. Please sign in again." />
    </>
  );
}
