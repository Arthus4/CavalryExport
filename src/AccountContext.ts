import { createContext } from 'react';
export const AccountContext = createContext<{
  owner: boolean;
  email: string | null;
  admin: () => void;
  settings: () => void;
  login: () => void;
  logout: () => void;
}>({
  owner: false,
  email: null,
  admin: () => {},
  settings: () => {},
  login: () => {},
  logout: () => {},
});
