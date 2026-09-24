import { AccountContext } from '../AccountContext';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Composition } from '../editor/types';

export type PublicTemplate = {
  id: string;
  name: string;
  duration: number;
  versionDate?: number;
  folder?: string;
  color?: string;
  folderColor?: string;
  compositions?: PublicTemplate[];
  fields: Composition['fields'];
};
export function composition(t: PublicTemplate): Composition {
  return {
    ...t,
    category: 'Templates',
    target: 'video',
    color: /^#[\da-f]{6}$/i.test(t.color || '') ? t.color! : '#77777f',
    imported: true,
  };
}
export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const result = await response.json().catch(() => ({ error: 'Server unavailable.' }));
  if (response.status === 401 && !url.startsWith('/api/auth/'))
    window.dispatchEvent(new Event('auth-expired'));
  if (!response.ok)
    throw Object.assign(new Error(result.error || 'The request failed.'), {
      status: response.status,
    });
  return result;
}
const Context = createContext<{
  library: Composition[];
  add: (t: PublicTemplate) => Composition;
  error: string;
  retry: () => void;
}>({
  library: [],
  add: () => {
    throw new Error('Catalog unavailable');
  },
  error: '',
  retry: () => {},
});
export function CatalogProvider({ children }: { children: ReactNode }) {
  const account = useContext(AccountContext);
  const [templates, setTemplates] = useState<Composition[]>([]);
  const [error, setError] = useState('');
  const retry = () => {
    if (!account.email) {
      setTemplates([]);
      setError('');
      return;
    }
    api<PublicTemplate[]>('/api/templates')
      .then((ts) => {
        setTemplates(ts.map(composition));
        setError('');
      })
      .catch((e) => setError(e.message));
  };
  useEffect(retry, [account.email]);
  useEffect(() => {
    window.addEventListener('focus', retry);
    return () => window.removeEventListener('focus', retry);
  }, [account.email]);
  const add = (t: PublicTemplate) => {
    const entries = (t.compositions || [t]).map(composition);
    setTemplates(entries);
    return entries.find((c) => c.id === t.id) || entries[0];
  };
  return (
    <Context.Provider value={{ library: templates, add, error, retry }}>
      {children}
    </Context.Provider>
  );
}
export function useCatalog() {
  return useContext(Context);
}
